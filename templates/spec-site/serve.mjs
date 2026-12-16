// Local review server for the specification. Serves the built site from public/,
// the comment API (starlight-annotations) and the decision answers API.
// Binds to 127.0.0.1 only. Run from this folder after npm ci and npx hugo:
//   SPEC_PORT=<port> SPEC_STORE=<feedback store> SPEC_REVIEWER_LOGIN=<login> SPEC_REVIEWER_NAME=<name> node serve.mjs
// The Share server listens on SPEC_PORT + 1, or on SPEC_SHARE_PORT when that is set
// (set params.sharePort in hugo.yaml to the same value so the Share button finds it).
// That owner port is your own copy: it serves the whole site as well, plus Share, Approve and,
// on code-review sites, Include and Post (/posting, /include, /post).
// On start it writes <store>/server-recipe.json, which review-watcher.mjs uses to start it again
// exactly the same way when it stops answering, and appends its output to <store>/server.log.
// A site built elsewhere with this folder's layouts (a module mount overlay) sets SPEC_DIST to its
// public/ folder and SPEC_DATA to its data/ folder (default: the data/ folder beside SPEC_DIST).
// SPEC_EXTENSION names a module whose createExtension() serves extra routes under its own prefix,
// such as the creative direction pages; SPEC_EXTENSION_CONFIG is passed to it unchanged.
import http from 'node:http';
import { appendFileSync, createReadStream, existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, readdir, rename as fsRename, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createAnnotationsHandler, staticAuth } from 'starlight-annotations/server';
import { fsStorage, toNodeMiddleware } from 'starlight-annotations/server/node';

// On Windows a rename onto a file another reader holds open fails with EPERM, EBUSY or EACCES
// for a moment. Retry with backoff instead of failing the write.
const TRANSIENT_FS = new Set(['EPERM', 'EBUSY', 'EACCES']);
async function retryTransient(action) {
	for (let attempt = 0; ; attempt += 1) {
		try {
			return await action();
		} catch (error) {
			if (!TRANSIENT_FS.has(error?.code) || attempt >= 9) throw error;
			await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
		}
	}
}
const rename = (from, to) => retryTransient(() => fsRename(from, to));

const HOST = '127.0.0.1';
const PORT = Number(process.env.SPEC_PORT ?? 4793);
const ORIGIN = `http://${HOST}:${PORT}`;
// Owner-only port on loopback that a tunnel never hosts. It serves the whole site too, so the
// owner's authenticated copy is a full page. The review port always records collaborator feedback.
const SHARE_PORT = Number(process.env.SPEC_SHARE_PORT ?? (PORT + 1));
const OWNER_ORIGIN = `http://${HOST}:${SHARE_PORT}`;
// Cookies are shared across ports. Each site's owner session needs its own name.
const OWNER_COOKIE = `spec-owner-${SHARE_PORT}`;
const pageOrigin = (origin) => origin === ORIGIN || origin === OWNER_ORIGIN;
if (PORT === SHARE_PORT) throw new Error('The owner port must differ from the shared review port.');
const root = path.dirname(fileURLToPath(import.meta.url));
const dist = process.env.SPEC_DIST ? path.resolve(process.env.SPEC_DIST) : path.join(root, 'public');
const dataDir = process.env.SPEC_DATA ? path.resolve(process.env.SPEC_DATA) : process.env.SPEC_DIST ? path.join(path.dirname(dist), 'data') : path.join(root, 'data');
const store = process.env.SPEC_STORE;
if (!store) throw new Error('Set SPEC_STORE to the feedback store path recorded for this specification.');
const answersFile = path.join(store, 'answers', 'index.json');
const versionFile = path.join(store, 'reviewed-version.json');
const questionsFile = path.join(dataDir, 'review-questions.json');
// Read on every request, like the version file: a server kept across rebuilds must see the questions built now.
function questionsDoc() {
	return JSON.parse(readFileSync(questionsFile, 'utf8'));
}
questionsDoc();
const MAX_BODY = 64 * 1024;

// Read on every stamp: a server kept across rebuilds must stamp the revision frozen now, not at startup.
function currentVersion() {
	return frozenRevision()?.version ?? 'unfrozen';
}
function frozenRevision() {
	try {
		const frozen = JSON.parse(readFileSync(versionFile, 'utf8'));
		return typeof frozen.version === 'string' ? frozen : null;
	} catch {
		return null;
	}
}

// Approval checks the live source, not only the freeze record: an edit saved before the rebuild
// must already refuse. Every file the freeze recorded must still have its recorded SHA-256, and
// the source folder must hold no file the freeze did not record.
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
function freezeIncomplete(frozen) {
	const { sourceRoot, files } = frozen.sourceToBuild ?? {};
	if (typeof sourceRoot !== 'string' || !path.isAbsolute(sourceRoot)) return 'it does not record sourceToBuild.sourceRoot as an absolute path';
	if (!files || typeof files !== 'object' || !Object.keys(files).length) return 'it does not record sourceToBuild.files';
	if (Object.values(files).some((info) => !/^[0-9a-f]{64}$/i.test(String(info?.sha256 ?? '')))) return 'a file in sourceToBuild.files has no SHA-256';
	if (!existsSync(sourceRoot)) return 'its sourceToBuild.sourceRoot folder does not exist';
	return null;
}
async function sourceUnchanged(frozen) {
	const { sourceRoot, files } = frozen.sourceToBuild ?? {};
	if (!sourceRoot || !files || !Object.keys(files).length) return false;
	const key = (file) => path.relative(sourceRoot, file).split(path.sep).join('\\').toLowerCase();
	const recorded = new Map(Object.entries(files).map(([rel, info]) => [rel.split('/').join('\\').toLowerCase(), String(info?.sha256 ?? '').toLowerCase()]));
	let entries;
	try {
		entries = await readdir(sourceRoot, { withFileTypes: true, recursive: true });
	} catch {
		return false;
	}
	const present = entries.filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath ?? entry.path, entry.name));
	if (present.length !== recorded.size) return false;
	for (const file of present) {
		const expected = recorded.get(key(file));
		if (!expected || sha256(await readFile(file)) !== expected) return false;
	}
	return true;
}

// Mentions: "@" plus a known name (Spec Master and everyone who has written on this review),
// longest name first and case-insensitive, otherwise "@" plus one word. Names are not checked.
// The agent that answers on this review: Spec Master for a specification, The Nitcracker for a code review.
const AGENT_NAME = process.env.SPEC_AGENT_NAME?.trim() || 'Spec Master';
async function knownNames() {
	const names = new Set([AGENT_NAME]);
	if (OWNER.name) names.add(OWNER.name);
	for (const { annotations } of await notes.list()) for (const item of annotations) if (item.author?.name) names.add(item.author.name);
	for (const entry of (await loadAnswers()).entries) if (entry.name) names.add(entry.name);
	return [...names];
}
function parseMentions(text, known) {
	if (typeof text !== 'string' || !text.includes('@')) return [];
	const sorted = [...known].sort((a, b) => b.length - a.length);
	const found = new Map();
	const pattern = /(^|[^\p{L}\p{N}_])@/gu;
	for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
		const rest = text.slice(match.index + match[0].length);
		const name = sorted.find((candidate) => rest.slice(0, candidate.length).toLowerCase() === candidate.toLowerCase() && !/^[\p{L}\p{N}_]/u.test(rest.slice(candidate.length)));
		const word = name ? null : /^[\p{L}\p{N}][\p{L}\p{N}._-]*/u.exec(rest)?.[0].replace(/[._-]+$/, '');
		const chosen = name ?? word;
		if (chosen && !found.has(chosen.toLowerCase())) found.set(chosen.toLowerCase(), chosen);
	}
	return [...found.values()];
}

// Stamp every new or changed note with the draft version it was made against, and record
// who a new note or reply mentions.
const notes = fsStorage({ dir: path.join(store, 'notes') });
const storage = {
	...notes,
	async update(page, mutate, user) {
		const known = await knownNames();
		// The library's own rename has no retry. A failed attempt persists nothing, so rerunning
		// the whole update on a fresh load is safe.
		return retryTransient(() => notes.update(
			page,
			(doc) => {
				const before = new Map(doc.annotations.map((item) => [item.id, verifiedPrincipal('notes', item)]));
				const result = mutate(doc);
				if (result.annotation && !before.has(result.annotation.id)) result.annotation.mentions = parseMentions(result.annotation.body, known);
				if (result.annotation && !result.annotation.reviewedVersion) result.annotation.reviewedVersion = currentVersion();
				// The library rebuilds authors as {login, name}; keep the agent marker here, in
				// template-owned code, so a fresh npm ci cannot drop it.
				if (user?.agent && result.annotation?.author?.login === user.login) result.annotation.author.agent = true;
				if (result.annotation) {
					const principal = before.has(result.annotation.id) ? before.get(result.annotation.id) : user?.agent ? 'agent' : user?.owner ? 'owner' : 'collaborator';
					stampAccess('notes', result.annotation, principal ?? 'collaborator');
				}
				return result;
			},
			user,
		));
	},
};
// Agent credentials and the owner cookie are accepted only on the private owner port.
// Public reviewers get separate signed identities, regardless of typed names.
const OWNER = { login: process.env.SPEC_REVIEWER_LOGIN ?? 'reviewer', name: process.env.SPEC_REVIEWER_NAME ?? '' };
const AGENT = { login: AGENT_NAME.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), name: AGENT_NAME, agent: true };
await mkdir(store, { recursive: true });
// Every line of output also goes to the store's log: a server the watcher restarts has no console.
const logFile = path.join(store, 'server.log');
for (const level of ['log', 'error']) {
	const write = console[level].bind(console);
	console[level] = (...parts) => {
		try {
			appendFileSync(logFile, `${new Date().toISOString()} ${parts.map(String).join(' ')}\n`);
		} catch {}
		write(...parts);
	};
}
process.on('uncaughtException', (error) => {
	console.error(`Review server stopped: ${error?.stack ?? error}`);
	process.exit(1);
});
// The recipe starts this server again unchanged: same folder, script, arguments and settings.
const recipeEnv = Object.fromEntries(
	['SPEC_PORT', 'SPEC_STORE', 'SPEC_REVIEWER_LOGIN', 'SPEC_REVIEWER_NAME', 'SPEC_SHARE_PORT', 'SPEC_AGENT_NAME', 'SPEC_DIST', 'SPEC_DATA', 'SPEC_EXTENSION', 'SPEC_EXTENSION_CONFIG'].filter((key) => process.env[key] !== undefined).map((key) => [key, process.env[key]]),
);
await writeFile(
	path.join(store, 'server-recipe.json'),
	JSON.stringify({ cwd: root, execPath: process.execPath, args: [fileURLToPath(import.meta.url), ...process.argv.slice(2)], env: { ...recipeEnv, SPEC_PORT: String(PORT), SPEC_STORE: store }, port: PORT, log: logFile }, null, 2),
);
// Keep the store's token across restarts, so a reply request the watcher printed before this
// server started still carries the token it checks.
async function loadAgentToken(file) {
	try {
		const kept = (await readFile(file, 'utf8')).trim();
		if (/^[0-9a-f]{48}$/.test(kept)) return kept;
	} catch (error) {
		if (error.code !== 'ENOENT') throw error;
	}
	const fresh = randomBytes(24).toString('hex');
	await writeFile(file, fresh, 'utf8');
	return fresh;
}
const agentToken = await loadAgentToken(path.join(store, 'agent-token'));
const ownerToken = await loadAgentToken(path.join(store, 'owner-token'));
const ownerUrl = `${OWNER_ORIGIN}/_review/owner?token=${ownerToken}`;
await writeFile(path.join(store, 'owner-url'), `${ownerUrl}\n`, 'utf8');
const ownerMarker = randomBytes(24).toString('hex');

// An extension serves its own routes under its prefix with the identity this server decided.
// Paths it authenticates itself (sandboxed previews, which send no cookie) skip the owner gate.
const extension = process.env.SPEC_EXTENSION
	? await (await import(pathToFileURL(path.resolve(process.env.SPEC_EXTENSION)).href)).createExtension({ store, dist, dataDir, config: process.env.SPEC_EXTENSION_CONFIG ?? null })
	: null;

function canonical(value) {
	if (Array.isArray(value)) return value.map(canonical);
	if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
	return value;
}
function accessSignature(channel, record, principal) {
	const { agentAccess, ...content } = record;
	return createHmac('sha256', agentToken).update(JSON.stringify(canonical({ channel, content, principal, schemaVersion: 1 }))).digest('hex');
}
function sameSecret(actual, expected) {
	if (typeof actual !== 'string') return false;
	const supplied = Buffer.from(actual);
	const wanted = Buffer.from(expected);
	return supplied.length === wanted.length && timingSafeEqual(supplied, wanted);
}
function stampAccess(channel, record, principal) {
	record.agentAccess = { schemaVersion: 1, principal, signature: accessSignature(channel, record, principal) };
	return record;
}
function verifiedPrincipal(channel, record) {
	const access = record?.agentAccess;
	if (access?.schemaVersion !== 1 || !['owner', 'collaborator', 'agent'].includes(access.principal)) return null;
	return sameSecret(access.signature, accessSignature(channel, record, access.principal)) ? access.principal : null;
}
function cookie(req, name) {
	const prefix = `${name}=`;
	return String(req.headers.cookie ?? '').split(';').map((part) => part.trim()).find((part) => part.startsWith(prefix))?.slice(prefix.length);
}
function ownerRequest(req) {
	return req.socket.localPort === SHARE_PORT && req.headers.host === `${HOST}:${SHARE_PORT}` && sameSecret(cookie(req, OWNER_COOKIE), ownerToken);
}
function reviewer(req, res) {
	let identity = cookie(req, 'spec-reviewer');
	const [login, signature] = String(identity ?? '').split('.');
	if (!/^reviewer-[0-9a-f-]{36}$/.test(login ?? '') || !sameSecret(signature, createHmac('sha256', agentToken).update(login ?? '').digest('hex'))) {
		const fresh = `reviewer-${randomUUID()}`;
		identity = `${fresh}.${createHmac('sha256', agentToken).update(fresh).digest('hex')}`;
		res.setHeader('Set-Cookie', `spec-reviewer=${identity}; HttpOnly; SameSite=Strict; Path=/`);
	}
	return identity.split('.')[0];
}
const ownerAuth = staticAuth(OWNER);
function typedName(request) {
	try {
		return decodeURIComponent(request?.headers?.get?.('x-spec-reviewer-name') ?? '').trim().slice(0, 120);
	} catch {
		return '';
	}
}
const auth = {
	...ownerAuth,
	user: async (request) => {
		if (request?.headers?.get?.('x-spec-local-owner') === ownerMarker) return { ...OWNER, name: OWNER.name || typedName(request), owner: true };
		if (request?.headers?.get?.('x-spec-local-agent') === ownerMarker) return AGENT;
		return { login: request.headers.get('x-spec-local-reviewer'), name: typedName(request) || 'Reviewer' };
	},
};
const annotations = toNodeMiddleware(createAnnotationsHandler({ storage, auth }));

let answersQueue = Promise.resolve();
async function loadAnswers() {
	try {
		return JSON.parse(await readFile(answersFile, 'utf8'));
	} catch (error) {
		if (error.code === 'ENOENT') return { schemaVersion: 1, specSlug: questionsDoc().specSlug, entries: [] };
		throw error;
	}
}
async function saveAnswers(doc) {
	await mkdir(path.dirname(answersFile), { recursive: true });
	const temporary = `${answersFile}.${process.pid}.tmp`;
	await writeFile(temporary, JSON.stringify(doc, null, 2));
	await rename(temporary, answersFile);
}

function validate(input) {
	const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
	const questionId = str(input.questionId, 80);
	const picks = Array.isArray(input.picks) ? input.picks.filter((p) => typeof p === 'string') : [];
	const other = str(input.other, 4000);
	const explanation = str(input.explanation, 4000);
	// The page has no name field: the server's reviewer name wins, then the name the page asked for once.
	const name = str(input.name, 120);
	const clientId = str(input.clientId, 80);
	const inReplyTo = str(input.inReplyTo, 80);
	if (!clientId) return { error: 'Missing client id.' };
	// A reply answers any earlier entry; the server fills in its question and thread root.
	if (inReplyTo) {
		if (picks.length) return { error: 'A reply takes text only.' };
		if (!other) return { error: 'Write a reply before posting.' };
		return { entry: { questionId: '', picks: [], other, explanation: '', name, clientId, inReplyTo } };
	}
	if (questionId === 'discussion') {
		if (picks.length) return { error: 'The discussion takes text only.' };
		if (!other) return { error: 'Write a comment before posting.' };
	} else {
		const question = questionsDoc().questions[questionId];
		if (!question) return { error: 'Unknown question.' };
		if (picks.length !== 1) return { error: 'Choose exactly one option.' };
		const [pick] = picks;
		if (pick === 'other') {
			if (!other) return { error: 'Describe your other option.' };
		} else if (!Object.hasOwn(question.options, pick)) {
			return { error: 'That option is not one of the choices.' };
		}
	}
	return { entry: { questionId, picks, other, explanation, name, clientId } };
}

function send(res, status, body) {
	res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
	res.end(JSON.stringify(body));
}

async function readJson(req) {
	const chunks = [];
	let size = 0;
	for await (const chunk of req) {
		size += chunk.length;
		if (size > MAX_BODY) throw Object.assign(new Error('Too large.'), { status: 413 });
		chunks.push(chunk);
	}
	try {
		return JSON.parse(Buffer.concat(chunks).toString('utf8'));
	} catch {
		throw Object.assign(new Error('Invalid JSON.'), { status: 400 });
	}
}

// The same rule as review-watcher.mjs. The review is open from Spec Master's first wait (review.json)
// until an approval of the frozen revision or a close note (closed.json) recorded after it. While it
// is open the panel says watching when a wait runs (live process, beat under 20 s) and replying at
// every other moment, with no time limit. Away only before the review opens or after it closes.
const markerFile = path.join(store, 'watcher.json');
function isAlive(pid) {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return error.code === 'EPERM';
	}
}
async function readStoreJson(file) {
	try {
		return JSON.parse(await readFile(path.join(store, file), 'utf8'));
	} catch {
		return undefined;
	}
}
const after = (time, since) => Number.isFinite(Date.parse(time)) && Date.parse(time) > Date.parse(since);
async function reviewOpen() {
	const review = await readStoreJson('review.json');
	if (!review?.opened) return false;
	const frozen = frozenRevision();
	const approvals = await readStoreJson(path.join('approvals', 'index.json'));
	const approved = (Array.isArray(approvals?.entries) ? approvals.entries : []).some((entry) => verifiedPrincipal('approvals', entry) === 'owner' && frozen?.version && entry?.version === frozen.version && after(entry.time, review.opened));
	const note = await readStoreJson('closed.json');
	return !approved && !after(note?.time, review.opened);
}
async function presence() {
	if (!(await reviewOpen())) return 'away';
	const marker = await readStoreJson('watcher.json');
	const age = (time) => (time ? Date.now() - Date.parse(time) : Infinity);
	const watching = marker && (marker.state ?? 'watching') === 'watching' && Number.isInteger(marker.pid) && isAlive(marker.pid) && age(marker.beat ?? marker.started) < 20000;
	return watching ? 'watching' : 'replying';
}

// server.json tells the watcher and the coordinator this server is up and when an open page last
// asked for news. pageSeen is information only: a quiet page never ends a review.
const serverFile = path.join(store, 'server.json');
const serverInfo = { pid: process.pid, port: PORT, started: new Date().toISOString(), pageSeen: null };
let serverWrite = Promise.resolve();
function writeServerInfo() {
	const run = async () => {
		const temporary = `${serverFile}.${process.pid}.tmp`;
		await writeFile(temporary, JSON.stringify(serverInfo, null, 2));
		await rename(temporary, serverFile);
	};
	serverWrite = serverWrite.then(run, run).catch(() => {});
	return serverWrite;
}

async function people() {
	const names = await knownNames();
	return [{ name: AGENT_NAME, agent: true }, ...names.filter((name) => name !== AGENT_NAME).sort((a, b) => a.localeCompare(b)).map((name) => ({ name }))];
}

async function review(req, res, url) {
	// Approval is owner-only and lives on the share port; a tunnel can reach this port, so it never approves.
	if (url.pathname === '/_review/approve') return send(res, 403, { error: 'Not approved. Only the owner can approve, from the page on this computer.' });
	if (url.pathname === '/_review/version' && req.method === 'GET') {
		return send(res, 200, { version: currentVersion() });
	}
	// `you` is the configured reviewer name; without one the page uses the name typed on this browser.
	if (url.pathname === '/_review/people' && req.method === 'GET') return send(res, 200, { people: await people(), you: req.reviewUser.owner ? OWNER.name || null : null });
	if (url.pathname === '/_review/presence' && req.method === 'GET') {
		// Only a visible page polls, so this request is the page asking for news.
		if (Date.now() - Date.parse(serverInfo.pageSeen ?? 0) >= 5000) {
			serverInfo.pageSeen = new Date().toISOString();
			writeServerInfo();
		}
		return send(res, 200, { state: await presence(), agent: AGENT_NAME });
	}
	if (url.pathname !== '/_review/answers') return send(res, 404, { error: 'Not found.' });
	if (req.method === 'GET') return send(res, 200, { entries: (await loadAnswers()).entries });
	if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
	const origin = req.headers.origin;
	if (!origin && !req.reviewUser.agent) return send(res, 403, { error: 'A served page origin is required.' });
	if (origin && !pageOrigin(origin)) return send(res, 403, { error: 'Cross-origin writes are refused.' });
	if (!String(req.headers['content-type'] ?? '').includes('application/json')) {
		return send(res, 415, { error: 'Send JSON.' });
	}
	let input;
	try {
		input = await readJson(req);
	} catch (error) {
		return send(res, error.status ?? 400, { error: error.message });
	}
	const { entry, error } = validate(input ?? {});
	if (error) return send(res, 400, { error });
	// The agent token makes the entry Spec Master's, shown with a bot marker, never the reviewer's name.
	Object.assign(entry, { login: req.reviewUser.login, name: req.reviewUser.name || entry.name, clientId: req.reviewUser.agent ? 'agent' : req.reviewUser.login });
	if (req.reviewUser.agent) entry.agent = true;
	const run = async () => {
		const doc = await loadAnswers();
		if (entry.inReplyTo) {
			const parent = doc.entries.find((e) => e.id === entry.inReplyTo);
			if (!parent) throw Object.assign(new Error('The message you replied to no longer exists.'), { status: 400 });
			entry.questionId = parent.questionId;
			entry.replyTo = parent.replyTo ?? parent.id;
		}
		doc.entries.push(stampAccess('answers', {
			id: randomUUID(),
			reviewedVersion: currentVersion(),
			time: new Date().toISOString(),
			...entry,
			mentions: parseMentions([entry.other, entry.explanation].filter(Boolean).join('\n'), await knownNames()),
		}, req.reviewUser.agent ? 'agent' : req.reviewUser.owner ? 'owner' : 'collaborator'));
		await saveAnswers(doc);
		return doc.entries;
	};
	const next = answersQueue.then(run, run);
	answersQueue = next.catch(() => {});
	try {
		return send(res, 200, { entries: await next });
	} catch (err) {
		return send(res, err.status ?? 500, { error: err.status ? err.message : `Could not save: ${err.message}` });
	}
}

const types = {
	'.html': 'text/html; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.mjs': 'text/javascript; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.webp': 'image/webp',
	'.jpeg': 'image/jpeg',
	'.gif': 'image/gif',
	'.mp4': 'video/mp4',
	'.webm': 'video/webm',
	'.mp3': 'audio/mpeg',
	'.wav': 'audio/wav',
	'.m4a': 'audio/mp4',
	'.ogg': 'audio/ogg',
	'.ico': 'image/x-icon',
	'.woff2': 'font/woff2',
	'.txt': 'text/plain; charset=utf-8',
	'.xml': 'application/xml',
};

async function serveStatic(req, res, url) {
	let rel;
	try {
		rel = decodeURIComponent(url.pathname);
	} catch {
		res.writeHead(400).end();
		return;
	}
	let file = path.join(dist, path.normalize(rel));
	if (!file.startsWith(dist)) {
		res.writeHead(403).end();
		return;
	}
	try {
		if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
		await stat(file);
	} catch {
		const notFound = path.join(dist, '404.html');
		res.writeHead(404, { 'content-type': types['.html'] });
		createReadStream(notFound).on('error', () => res.end('Not found')).pipe(res);
		return;
	}
	res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
	if (req.method === 'HEAD') return res.end();
	createReadStream(file).pipe(res);
}

// The whole site: annotations, review answers and static files. Both ports serve it.
function site(req, res, url) {
	for (const header of ['x-spec-local-owner', 'x-spec-local-agent', 'x-spec-local-reviewer']) delete req.headers[header];
	if (extension?.selfAuthenticated(url)) return extension.handle(req, res, url, { owner: false, write: false });
	const agent = sameSecret(req.headers['x-spec-agent'], agentToken);
	if (agent && (req.socket.localPort !== SHARE_PORT || req.headers.host !== `${HOST}:${SHARE_PORT}`)) return send(res, 403, { error: 'Agent replies use the private owner port only.' });
	if (req.socket.localPort === SHARE_PORT && !agent && !ownerRequest(req)) return send(res, 403, { error: 'Open the private owner link on this computer.' });
	if (req.headers.origin && !pageOrigin(req.headers.origin)) return send(res, 403, { error: 'Cross-origin requests are refused.' });
	if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !req.headers.origin && !agent) return send(res, 403, { error: 'A served page origin is required.' });
	if (req.socket.localPort === SHARE_PORT && req.headers.origin && req.headers.origin !== OWNER_ORIGIN) return send(res, 403, { error: 'Owner requests come from your private copy only.' });
	req.reviewUser = agent ? AGENT : ownerRequest(req) ? { ...OWNER, owner: true } : { login: reviewer(req, res), name: typedName({ headers: { get: (name) => req.headers[name] } }) };
	req.headers[agent ? 'x-spec-local-agent' : req.reviewUser.owner ? 'x-spec-local-owner' : 'x-spec-local-reviewer'] = agent || req.reviewUser.owner ? ownerMarker : req.reviewUser.login;
	// The annotations middleware reads every request body, so only hand it its own paths.
	if (url.pathname.startsWith('/_annotations/')) {
		return annotations(req, res, (error) => send(res, error ? 500 : 404, { error: error?.message ?? 'Not found.' }));
	}
	// Only the owner (and an agent on the owner port) change an extension's state. Reviewers read and comment.
	if (extension && url.pathname.startsWith(extension.prefix)) {
		return extension.handle(req, res, url, { owner: Boolean(req.reviewUser.owner || req.reviewUser.agent), write: Boolean(req.reviewUser.owner || req.reviewUser.agent) });
	}
	(async () => {
		try {
			if (url.pathname.startsWith('/_review/')) return await review(req, res, url);
			if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed.' });
			return await serveStatic(req, res, url);
		} catch (err) {
			if (!res.headersSent) send(res, 500, { error: err.message });
		}
	})();
}

const server = http.createServer((req, res) => site(req, res, new URL(req.url, ORIGIN)));

server.listen(PORT, HOST, () => {
	writeServerInfo();
	console.log(`Review server on ${ORIGIN}/ (pid ${process.pid}), draft version ${currentVersion()}`);
	console.log(`Feedback is stored in ${store}`);
});

// Owner-only share control on a second loopback port that a tunnel never hosts. The tunnel rewrites
// Host and Origin to localhost, so the review port cannot tell a remote reviewer from the owner.
const shareDir = path.join(store, 'share');
const shareStatusFile = path.join(shareDir, 'status.json');
const tunnel = await new Promise((resolve) => {
	execFile('devtunnel', ['user', 'show'], { timeout: 15000, windowsHide: true }, (error, stdout) => {
		if (error) {
			const missing = error.code === 'ENOENT';
			return resolve({
				available: false,
				reason: missing ? 'Install the devtunnel CLI to share.' : 'Sign in with `devtunnel user login` to share.',
			});
		}
		const account = /Logged in as (\S+)/.exec(stdout)?.[1];
		resolve(account ? { available: true, account } : { available: false, reason: 'Sign in with `devtunnel user login` to share.' });
	});
});

async function shareStatus() {
	try {
		return JSON.parse(await readFile(shareStatusFile, 'utf8'));
	} catch {
		return { state: 'idle' };
	}
}

// Page approvals: one entry per approved revision, kept in the store so Spec Master and Factory can cite it.
const approvalsFile = path.join(store, 'approvals', 'index.json');
let approvalsQueue = Promise.resolve();
async function loadApprovals() {
	try {
		return JSON.parse(await readFile(approvalsFile, 'utf8'));
	} catch (error) {
		if (error.code === 'ENOENT') return { schemaVersion: 1, entries: [] };
		throw error;
	}
}
async function saveApprovals(doc) {
	await mkdir(path.dirname(approvalsFile), { recursive: true });
	const temporary = `${approvalsFile}.${process.pid}.tmp`;
	await writeFile(temporary, JSON.stringify(doc, null, 2));
	await rename(temporary, approvalsFile);
}
const revisionLabel = (label) => (typeof label === 'string' && label.trim() ? label.trim().slice(0, 40).replace(/^\p{Lu}/u, (c) => c.toLowerCase()) : 'an earlier revision');
async function approve(input) {
	if (await reviewedHead()) return { status: 409, body: { error: 'This is a code review, not a delivery approval. Leave feedback in the review; it stays open until explicitly closed.' } };
	const frozen = frozenRevision();
	if (!frozen) return { status: 409, body: { error: 'Not approved. No revision of this specification is frozen for review.' } };
	const incomplete = freezeIncomplete(frozen);
	if (incomplete) return { status: 409, body: { error: `Not approved. The review freeze is incomplete: ${incomplete}. Ask ${AGENT_NAME} to freeze this revision again.` } };
	const shown = typeof input.version === 'string' ? input.version : '';
	if (shown !== frozen.version || !(await sourceUnchanged(frozen))) {
		return {
			status: 409,
			body: {
				error: `Not approved. This page shows ${revisionLabel(input.displayRevision)}, but the specification has changed since it was built. Reload when the new revision is served, then approve that one.`,
			},
		};
	}
	const name = OWNER.name || (typeof input.name === 'string' ? input.name.trim().slice(0, 120) : '') || OWNER.login;
	const run = async () => {
		const doc = await loadApprovals();
		const existing = doc.entries.find((entry) => entry.version === frozen.version && verifiedPrincipal('approvals', entry) === 'owner');
		if (existing) return { status: 200, body: { approval: existing, alreadyApproved: true } };
		const approval = {
			id: randomUUID(),
			version: frozen.version,
			displayRevision: frozen.displayRevision ?? null,
			reviewRound: frozen.reviewRound ?? null,
			time: new Date().toISOString(),
			name,
			login: OWNER.login,
			source: 'page',
		};
		doc.entries.push(stampAccess('approvals', approval, 'owner'));
		await saveApprovals(doc);
		return { status: 201, body: { approval } };
	};
	const next = approvalsQueue.then(run, run);
	approvalsQueue = next.catch(() => {});
	return next;
}

async function writeShareStatus(status) {
	await mkdir(shareDir, { recursive: true });
	const temporary = `${shareStatusFile}.${process.pid}.tmp`;
	await writeFile(temporary, JSON.stringify(status, null, 2));
	await rename(temporary, shareStatusFile);
}

function shareSend(res, status, body) {
	res.writeHead(status, {
		'content-type': 'application/json; charset=utf-8',
		'cache-control': 'no-store',
		'access-control-allow-origin': allowOrigin(res.req),
		vary: 'Origin',
	});
	res.end(JSON.stringify(body));
}
const allowOrigin = (req) => (req?.headers.origin === OWNER_ORIGIN ? OWNER_ORIGIN : 'null');

// Include and Post on a code-review site. The page only records choices and requests; an agent posts.
const postingDir = path.join(store, 'posting');
const includedFile = path.join(postingDir, 'included.json');
const postingStatusFile = path.join(postingDir, 'status.json');
const POST_EVENTS = ['COMMENT', 'REQUEST_CHANGES'];
const isSha = (value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
async function readJsonFile(file, fallback) {
	try {
		return JSON.parse(await readFile(file, 'utf8'));
	} catch (error) {
		if (error.code === 'ENOENT') return fallback;
		throw error;
	}
}
async function writeJsonFile(file, doc) {
	await mkdir(path.dirname(file), { recursive: true });
	const temporary = `${file}.${process.pid}.tmp`;
	await writeFile(temporary, JSON.stringify(doc, null, 2));
	await rename(temporary, file);
}
// Read on every request: the agent rebuilds the site with a new record while the server keeps running.
async function reviewedHead() {
	const record = await readJsonFile(path.join(dataDir, 'record.json'), null);
	return typeof record?.reviewedHead === 'string' ? record.reviewedHead : null;
}
let postingQueue = Promise.resolve();
function postingRun(run) {
	const next = postingQueue.then(run, run);
	postingQueue = next.catch(() => {});
	return next;
}
async function posting(req, res, url) {
	if (url.pathname === '/posting') {
		if (req.method !== 'GET') return shareSend(res, 405, { error: 'Method not allowed.' });
		return shareSend(res, 200, { included: await readJsonFile(includedFile, {}), status: await readJsonFile(postingStatusFile, null) });
	}
	if (req.method !== 'POST') return shareSend(res, 405, { error: 'Method not allowed.' });
	if (req.headers.origin !== OWNER_ORIGIN) return shareSend(res, 403, { error: 'Include and Post come from your own copy only.' });
	if (!String(req.headers['content-type'] ?? '').includes('application/json')) return shareSend(res, 415, { error: 'Send JSON.' });
	const input = (await readJson(req)) ?? {};
	if (url.pathname === '/include') {
		const id = typeof input.id === 'string' ? input.id.trim() : '';
		if (!id || id.length > 200) return shareSend(res, 400, { error: 'Missing finding.' });
		if (typeof input.included !== 'boolean') return shareSend(res, 400, { error: 'Say whether the finding is included.' });
		if (!isSha(input.bodySha256)) return shareSend(res, 400, { error: 'Missing comment hash.' });
		const included = await postingRun(async () => {
			const doc = await readJsonFile(includedFile, {});
			doc[id] = { included: input.included, bodySha256: input.bodySha256, time: new Date().toISOString() };
			await writeJsonFile(includedFile, doc);
			return doc;
		});
		return shareSend(res, 200, { included });
	}
	if (!POST_EVENTS.includes(input.event)) return shareSend(res, 400, { error: 'Choose Comment or Request changes.' });
	if (!Array.isArray(input.findings) || !input.findings.length) return shareSend(res, 400, { error: 'Include at least one finding.' });
	const findings = input.findings.map((f) => ({ id: typeof f?.id === 'string' ? f.id : '', bodySha256: f?.bodySha256 }));
	const result = await postingRun(async () => {
		const included = await readJsonFile(includedFile, {});
		const unmatched = findings.filter((f) => !f.id || !isSha(f.bodySha256) || included[f.id]?.included !== true || included[f.id].bodySha256 !== f.bodySha256);
		if (unmatched.length) return { status: 400, body: { error: 'A finding is not included, or its text changed after you included it. Reload and include it again.' } };
		const id = randomUUID();
		const time = new Date().toISOString();
		const request = stampAccess('share', { id, action: 'post', event: input.event, findings, reviewedHead: await reviewedHead(), time, draftVersion: currentVersion() }, 'owner');
		await mkdir(shareDir, { recursive: true });
		await writeFile(path.join(shareDir, `request-${id}.json`), JSON.stringify(request, null, 2));
		const status = { state: 'requested', requestId: id, time };
		await writeJsonFile(postingStatusFile, status);
		return { status: 202, body: status };
	});
	return shareSend(res, result.status, result.body);
}

const OWNER_ROUTES = new Set(['/share.js', '/status', '/approve', '/request', '/posting', '/include', '/post']);
const shareServer = http.createServer((req, res) => {
	const url = new URL(req.url, OWNER_ORIGIN);
	res.setHeader('Referrer-Policy', 'no-referrer');
	if (req.headers.host !== `${HOST}:${SHARE_PORT}`) return send(res, 403, { error: 'The owner port is never shared.' });
	if (extension?.selfAuthenticated(url)) return site(req, res, url);
	if (url.pathname === '/_review/owner' && req.method === 'GET') {
		if (!sameSecret(url.searchParams.get('token'), ownerToken)) return send(res, 403, { error: 'Invalid private owner link.' });
		// Lax also sends the cookie on the top-level redirect from an external launch link.
		res.writeHead(303, { 'Set-Cookie': `${OWNER_COOKIE}=${ownerToken}; HttpOnly; SameSite=Lax; Path=/`, Location: '/', 'Cache-Control': 'no-store' });
		return res.end();
	}
	const agent = sameSecret(req.headers['x-spec-agent'], agentToken);
	if (!ownerRequest(req) && !(agent && req.method === 'POST' && ['/_annotations/api', '/_review/answers'].includes(url.pathname))) {
		if (req.method === 'GET' && String(req.headers.accept ?? '').includes('text/html')) {
			res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
			return res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Open your private review link</title><h1>Open your private review link</h1><p>This address needs the owner session for this review. Ask the agent to reopen your private review link in this browser.</p><p>If this browser cannot keep the session, the agent can keep the reading copy available and continue the review in chat.</p><p>Opening this page did not approve or post anything.</p></html>');
		}
		return send(res, 403, { error: 'Open the private owner link on this computer.' });
	}
	if (req.headers.origin && req.headers.origin !== OWNER_ORIGIN) return send(res, 403, { error: 'Owner requests come from your private copy only.' });
	if (!OWNER_ROUTES.has(url.pathname) && req.method !== 'OPTIONS') return site(req, res, url);
	(async () => {
		try {
			if (req.method === 'OPTIONS') {
				res.writeHead(204, {
					'access-control-allow-origin': allowOrigin(req),
					'access-control-allow-methods': 'GET, POST',
					'access-control-allow-headers': 'content-type',
					vary: 'Origin',
				});
				return res.end();
			}
			if (['/posting', '/include', '/post'].includes(url.pathname)) return await posting(req, res, url);
			if (url.pathname === '/share.js' && req.method === 'GET') {
				// The approval note names whoever acts on an approval: Spec Master with Factory, or this review's own agent.
				const approvers = AGENT_NAME === 'Spec Master' ? 'Spec Master and Factory' : AGENT_NAME;
				const script = (await readFile(path.join(root, 'share-client.js'), 'utf8')).replace('__SPEC_APPROVERS__', approvers);
				res.writeHead(200, { 'content-type': types['.js'], 'cache-control': 'no-cache' });
				return res.end(script);
			}
			if (url.pathname === '/status' && req.method === 'GET') {
				const frozen = frozenRevision();
				const approvals = (await loadApprovals()).entries.filter((entry) => verifiedPrincipal('approvals', entry) === 'owner').map(({ version, displayRevision, time }) => ({ version, displayRevision, time }));
				return shareSend(res, 200, { ...tunnel, kind: extension?.kind ?? ((await reviewedHead()) ? 'code-review' : 'specification'), share: await shareStatus(), revision: frozen ? { version: frozen.version, displayRevision: frozen.displayRevision ?? null } : null, approvals });
			}
			if (url.pathname === '/approve') {
				if (req.method !== 'POST') return shareSend(res, 405, { error: 'Method not allowed.' });
				if (req.headers.origin !== OWNER_ORIGIN) return shareSend(res, 403, { error: 'Approvals come from your private copy only.' });
				if (!String(req.headers['content-type'] ?? '').includes('application/json')) return shareSend(res, 415, { error: 'Send JSON.' });
				const { status, body } = await approve((await readJson(req)) ?? {});
				return shareSend(res, status, body);
			}
			if (url.pathname !== '/request') return shareSend(res, 404, { error: 'Not found.' });
			if (req.method !== 'POST') return shareSend(res, 405, { error: 'Method not allowed.' });
			if (req.headers.origin !== OWNER_ORIGIN) return shareSend(res, 403, { error: 'Requests come from your private copy only.' });
			if (!String(req.headers['content-type'] ?? '').includes('application/json')) return shareSend(res, 415, { error: 'Send JSON.' });
			if (!tunnel.available) return shareSend(res, 409, { error: tunnel.reason });
			const input = (await readJson(req)) ?? {};
			const current = await shareStatus();
			let request;
			if (input.action === 'stop') {
				if (current.state !== 'live') return shareSend(res, 409, { error: 'No link is open.' });
				request = { action: 'stop' };
			} else if (input.action === 'share') {
				if (current.state === 'requested' || current.state === 'live') return shareSend(res, 409, { error: 'A link is already requested or open.' });
				if (!['tenant', 'anonymous'].includes(input.audience)) return shareSend(res, 400, { error: 'Choose who can open the link.' });
				const hours = Number(input.hours);
				if (!Number.isInteger(hours) || hours < 1 || hours > 72) return shareSend(res, 400, { error: 'Expiry must be 1 to 72 hours.' });
				request = { action: 'share', audience: input.audience, hours };
			} else {
				return shareSend(res, 400, { error: 'Unknown action.' });
			}
			const id = randomUUID();
			const record = stampAccess('share', { id, ...request, time: new Date().toISOString(), draftVersion: currentVersion(), account: tunnel.account }, 'owner');
			await mkdir(shareDir, { recursive: true });
			await writeFile(path.join(shareDir, `request-${id}.json`), JSON.stringify(record, null, 2));
			const next = request.action === 'stop' ? { ...current, state: 'stopping', requestId: id } : { state: 'requested', requestId: id, audience: request.audience, hours: request.hours };
			await writeShareStatus(next);
			return shareSend(res, 202, next);
		} catch (err) {
			if (!res.headersSent) shareSend(res, err.status ?? 500, { error: err.message });
		}
	})();
});

shareServer.listen(SHARE_PORT, HOST, () => {
	console.log(`Private owner link recorded in ${path.join(store, 'owner-url')}. Share only ${ORIGIN}/, never the owner link or owner port.`);
});
