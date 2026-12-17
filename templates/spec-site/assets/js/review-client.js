import { initCommentRail } from './comment-rail.js';
import { attachMentions, highlightHtml, loadPeople, typedName } from './annotations/client/mentions.js';
const ANSWERS = '/_review/answers';
// The same words as the comment panel when the page cannot reach its server.
const SERVER_STOPPED = 'The review server has stopped. Your typed note stays in this tab. Send a chat message and the page comes back.';
const post = (body) =>
	fetch(ANSWERS, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {
		throw Object.assign(new Error(SERVER_STOPPED), { stopped: true });
	});
const labels = JSON.parse(document.getElementById('review-labels')?.dataset.labels || '{}');
const store = {
	get(key) {
		try { return localStorage.getItem(key); } catch { return null; }
	},
	set(key, value) {
		try { localStorage.setItem(key, value); } catch { /* storage unavailable */ }
	},
};
let clientId = store.get('spec-review-client');
if (!clientId) {
	clientId = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2);
	store.set('spec-review-client', clientId);
}

// Stepped diagram: every step is visible without JavaScript; with it, the reader may step through.
for (const root of document.querySelectorAll('[data-stepped]')) {
	const controls = root.querySelector('.stepped-controls');
	const status = root.querySelector('.step-status');
	const nodes = [...root.querySelectorAll('.step-node')];
	const cards = [...root.querySelectorAll('.step-card')];
	const total = cards.length;
	let current = 0;
	const show = (n) => {
		current = n ?? 0;
		root.classList.toggle('is-stepping', n !== null);
		for (const el of [...nodes, ...cards]) {
			const on = n !== null && Number(el.dataset.step) === n;
			el.classList.toggle('is-current', on);
			if (el.classList.contains('step-node')) {
				const link = el.querySelector('a');
				if (on) link?.setAttribute('aria-current', 'step');
				else link?.removeAttribute('aria-current');
			}
		}
		status.textContent = n === null ? `Showing all ${total} steps` : `Step ${n} of ${total}`;
	};
	controls.hidden = false;
	controls.addEventListener('click', (event) => {
		const act = event.target.closest('button')?.dataset.act;
		if (act === 'next') show(Math.min(total, (current || 0) + 1));
		if (act === 'prev') show(Math.max(1, (current || 2) - 1));
		if (act === 'all') show(null);
		if (act === 'reset') show(1);
	});
	for (const node of nodes) {
		node.querySelector('a')?.addEventListener('click', () => {
			if (root.classList.contains('is-stepping')) show(Number(node.dataset.step));
		});
	}
	show(null);
}

// How-to panel and discussion are interactive only, so they appear only when scripts run.
const howto = document.querySelector('.howto');
if (howto && store.get('spec-review-howto-hidden') !== '1') howto.hidden = false;
howto?.querySelector('.howto-dismiss')?.addEventListener('click', () => {
	howto.hidden = true;
	store.set('spec-review-howto-hidden', '1');
});

// Comment buttons beside each paragraph hand the paragraph to the annotation tool.
const content = document.querySelector('.sl-markdown-content');
const skip = [
	'.review-ui', '.stepped-controls', '.annot-ui', '.anim-controls', '.tablist', '.option-buttons',
	'.matrix-controls', '.mock-nav', '.mock-page', '.ac-links', '.matrix-grid', '.badge-row',
	'.op-stage', '.scn-frame', '.seg', '.step-track', '.review-tabs', '.finding-include',
].join(', ');
if (content) {
	const blocks = [...content.querySelectorAll('p, li, figure, figcaption, .finding-card')].filter((el) => {
		if (el.closest(skip)) return false;
		// A finding card takes comments as one block, not one per line inside it.
		if (el.closest('.finding-card') && !el.matches('.finding-card')) return false;
		if (el.matches('li') && el.querySelector(':scope > p, :scope > .card-title')) return false;
		if (el.matches('.scene-captions > li')) return false;
		if (el.matches('figure') && el.querySelector('figcaption, p.state-caption')) return false;
		if (el.matches('figcaption') && el.querySelector('p.state-caption, .scene-captions')) return false;
		if (el.matches('p') && el.closest('figure') && !el.matches('.state-caption')) return false;
		if (el.closest('.step-card') && el.matches('li.step-card')) return false;
		return (el.textContent || '').trim().length > 0;
	});
	initCommentRail({ blocks });
}

// Decision answers and general discussion.
const forms = [...document.querySelectorAll('form.answer-form')];
const nameKey = 'spec-review-name';
// The answers last drawn, so a check that finds nothing new leaves the page alone.
let last = '';
const escape = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const label = (q, pick) => (pick === 'other' ? 'Other' : labels[q]?.[pick] || pick);

// Who "you" are for highlighting: the server's reviewer name, else the name typed on this browser.
let you = typedName();
loadPeople().then((data) => {
	if (data.you) you = data.you;
});

function entryText(q, e) {
	if (e.inReplyTo || q === 'discussion') return highlightHtml(escape(e.other || ''), e, you, escape);
	const pick = e.picks.map((p) => label(q, p)).join(', ');
	const other = e.other ? `: ${escape(e.other)}` : '';
	const why = e.explanation ? `. Reason: ${escape(e.explanation)}` : '';
	return highlightHtml(`chose ${escape(pick)}${other}${why}`, e, you, escape);
}

// Every entry can be answered; replies nest under the entry they answer, at any depth.
function thread(q, e, children, depth) {
	const kids = children.get(e.id) || [];
	const nested = kids.length
		? `<ul class="thread-children${depth > 5 ? ' thread-flat' : ''}">${kids.map((k) => thread(q, k, children, depth + 1)).join('')}</ul>`
		: '';
	return `<li class="thread-entry" data-entry="${escape(e.id)}"><div class="thread-body"><strong>${author(e)}</strong> <span class="thread-text">${entryText(q, e)}</span></div><button type="button" class="thread-reply">Reply</button><div class="reply-slot"></div>${nested}</li>`;
}

// The author is never a placeholder: the name, else the login, else "Reviewer".
// An agent entry carries the same bot icon and "agent" label as annotation replies.
const BOT =
	'<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="2.5" y="5" width="11" height="8.5" rx="2"/><path d="M8 5V2.5"/><circle cx="8" cy="2" r="0.6" fill="currentColor"/><circle cx="5.75" cy="9" r="0.9" fill="currentColor" stroke="none"/><circle cx="10.25" cy="9" r="0.9" fill="currentColor" stroke="none"/><path d="M1 8.5v2M15 8.5v2"/></svg>';
function author(e) {
	const name = escape(e.name || e.login || 'Reviewer');
	if (!e.agent) return `<span class="annot-author">${name}</span>`;
	return `<span class="annot-author annot-agent" title="${name} (agent)"><span class="annot-bot">${BOT}</span>${name}<span class="annot-agent-label">agent</span></span>`;
}

function render(entries) {
	last = JSON.stringify(entries);
	const ids = new Set(entries.map((e) => e.id));
	const children = new Map();
	for (const e of entries) {
		if (!e.inReplyTo || !ids.has(e.inReplyTo)) continue;
		if (!children.has(e.inReplyTo)) children.set(e.inReplyTo, []);
		children.get(e.inReplyTo).push(e);
	}
	for (const form of forms) {
		const q = form.dataset.question;
		const target = form.querySelector('.picks');
		const roots = entries.filter((e) => e.questionId === q && (!e.inReplyTo || !ids.has(e.inReplyTo)));
		if (q === 'discussion') {
			target.innerHTML = roots.length
				? `<p>${roots.length} comment${roots.length === 1 ? '' : 's'} so far:</p><ul class="thread">${roots.map((e) => thread(q, e, children, 0)).join('')}</ul>`
				: '<p>No comments yet.</p>';
			continue;
		}
		const latest = new Map();
		for (const e of roots) if (!e.inReplyTo) latest.set(e.clientId, e);
		// A superseded answer stays visible while it has replies, so no conversation disappears.
		const shown = roots.filter((e) => latest.get(e.clientId) === e || children.has(e.id) || e.inReplyTo);
		target.innerHTML = shown.length
			? `<p>Answers so far (latest per reviewer):</p><ul class="thread">${shown.map((e) => thread(q, e, children, 0)).join('')}</ul>`
			: '<p>No answers yet.</p>';
		const own = latest.get(clientId);
		if (own && !form.dataset.touched) {
			const radio = form.querySelector(`input[type=radio][value="${own.picks[0]}"]`);
			if (radio) radio.checked = true;
			syncOther(form);
		}
	}
}

function openReply(form, entry) {
	for (const slot of form.querySelectorAll('.reply-slot')) slot.replaceChildren();
	const slot = entry.querySelector(':scope > .reply-slot');
	slot.innerHTML = '<label class="field"><span>Your reply</span><textarea rows="3" maxlength="4000"></textarea></label><div class="actions"><button type="button" class="primary reply-send">Post reply</button><button type="button" class="reply-cancel">Cancel</button><span class="reply-status" role="status" aria-live="polite"></span></div>';
	attachMentions(slot.querySelector('textarea'));
	slot.querySelector('textarea').focus();
}

async function sendReply(form, entry) {
	const slot = entry.querySelector(':scope > .reply-slot');
	const text = slot.querySelector('textarea').value.trim();
	const status = slot.querySelector('.reply-status');
	if (!text) {
		status.textContent = 'Write a reply first.';
		return;
	}
	const name = String(store.get(nameKey) || '').trim();
	status.textContent = 'Saving...';
	try {
		const response = await post({ inReplyTo: entry.dataset.entry, other: text, picks: [], name, clientId });
		const result = await response.json().catch(() => ({}));
		if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
		render(result.entries || []);
		setStatus(form, 'Reply saved.');
	} catch (error) {
		status.textContent = error.stopped ? SERVER_STOPPED : `Not saved: ${error.message}. Your text is still here.`;
	}
}

function setStatus(form, text, error = false) {
	const status = form.querySelector('.status');
	status.textContent = text;
	status.classList.toggle('error', error);
	form.querySelector('.retry').hidden = !error;
}

function syncOther(form) {
	const field = form.querySelector('.other-field');
	if (!field) return;
	const checked = form.querySelector('input[type=radio]:checked');
	field.hidden = checked?.value !== 'other';
}

async function load() {
	for (const form of forms) setStatus(form, 'Loading answers...');
	try {
		const response = await fetch(ANSWERS);
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		const data = await response.json();
		render(data.entries || []);
		for (const form of forms) setStatus(form, '');
	} catch (error) {
		for (const form of forms) setStatus(form, `Could not load saved answers (${error.message}).`, true);
	}
}

async function save(form) {
	const q = form.dataset.question;
	const data = new FormData(form);
	const pick = q === 'discussion' ? null : form.querySelector('input[type=radio]:checked')?.value;
	const other = String(data.get('other') || '').trim();
	if (q !== 'discussion' && !pick) return setStatus(form, 'Choose an option first.', true);
	if ((q === 'discussion' || pick === 'other') && !other) return setStatus(form, 'Write your answer in the text box first.', true);
	const name = String(store.get(nameKey) || '').trim();
	const body = {
		questionId: q,
		picks: pick ? [pick] : [],
		other: other || undefined,
		explanation: String(data.get('explanation') || '').trim() || undefined,
		name,
		clientId,
	};
	setStatus(form, 'Saving...');
	try {
		const response = await post(body);
		const result = await response.json().catch(() => ({}));
		if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
		render(result.entries || []);
		if (q === 'discussion') form.querySelector('textarea').value = '';
		setStatus(form, 'Saved. This is feedback, not approval.');
	} catch (error) {
		setStatus(form, error.stopped ? SERVER_STOPPED : `Not saved: ${error.message}. Your text is still here.`, true);
	}
}

for (const form of forms) {
	form.hidden = false;
	form.closest('.discussion')?.removeAttribute('hidden');
	for (const field of form.querySelectorAll('textarea, input[name=other]')) attachMentions(field);
	form.addEventListener('change', () => {
		form.dataset.touched = '1';
		syncOther(form);
	});
	form.addEventListener('submit', (event) => {
		event.preventDefault();
		save(form);
	});
	form.addEventListener('click', (event) => {
		const button = event.target.closest('button');
		const entry = button?.closest('.thread-entry');
		if (!entry) return;
		if (button.classList.contains('thread-reply')) openReply(form, entry);
		if (button.classList.contains('reply-cancel')) entry.querySelector(':scope > .reply-slot').replaceChildren();
		if (button.classList.contains('reply-send')) sendReply(form, entry);
	});
	form.querySelector('.retry')?.addEventListener('click', () => {
		const status = form.querySelector('.status')?.textContent || '';
		if (status.startsWith('Could not load')) load();
		else save(form);
	});
}
if (forms.length) load();

// New answers and replies, including Spec Master's, appear without a reload. The check runs every
// 5 seconds while the tab is visible and waits while a reply box is open, so nothing typed is lost.
async function refresh() {
	if (forms.some((form) => form.querySelector('.reply-slot:not(:empty)'))) return;
	try {
		const response = await fetch(ANSWERS);
		if (!response.ok) return;
		const entries = (await response.json()).entries || [];
		if (JSON.stringify(entries) !== last) render(entries);
	} catch {
		/* the next check tries again */
	}
}
if (forms.length) {
	setInterval(() => document.visibilityState === 'visible' && refresh(), 5000);
	document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh());
}
