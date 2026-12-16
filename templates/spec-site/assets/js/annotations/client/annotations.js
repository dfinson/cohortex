// starlight-annotations client. Select text in a page, write a note, and the
// note goes to the configured backend. Highlights use the CSS Custom Highlight
// API, so the page DOM is never rewritten: Mermaid, Expressive Code and other
// plugins keep working on the same nodes.
//
// Notes are written in Markdown (GitHub flavour) and stored as typed.
// micromark escapes raw HTML and drops javascript: links by default, so a
// note cannot inject markup into the page.
import config from './config.js';
import { createBackend } from './backend.js';
import { strings } from './i18n.js';
import { authorLabel, authorName, h, loadMarkdown, quoteText, renderMarkdown } from './shared.js';
import { attachMentions, highlightMentions, loadPeople, mentions, typedName } from './mentions.js';

const BASE = "/".replace(/\/$/, '');
// Text the reader does not see as content: diagrams (rendered late), heading
// anchor links ("Section titled …"), buttons, and the selectors you add.
const SKIP = ['pre.mermaid', 'svg', 'script', 'style', 'button', '.sl-anchor-link', '.annot-ui', ...config.exclude].join(', ');
const CONTEXT = 32;
const NAME_KEY = 'spec-review-name';
const T = strings(document.documentElement.lang, config.translations);
const backend = createBackend(config, BASE, T);

const mac = /Mac|iPhone|iPad/.test(navigator.platform);

const root = document.querySelector(config.content);
// The overview page lists notes; it is not annotated itself.
if (root instanceof HTMLElement && !document.querySelector('.annot-overview')) start(root);

function pageKey() {
  let path = decodeURIComponent(location.pathname);
  if (BASE && path.startsWith(BASE)) path = path.slice(BASE.length);
  path = path.replace(/\/index\.html$|\.html$/, '').replace(/^\/+|\/+$/g, '');
  return path || 'index';
}

// ---- Text index: the page text as one string, mapped back to DOM nodes ----

function buildIndex(root) {
  const nodes = [];
  const byNode = new Map();
  let text = '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement && !node.parentElement.closest(SKIP) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const entry = { node, start: text.length };
    nodes.push(entry);
    byNode.set(node, entry);
    text += node.data;
  }
  return { text, nodes, byNode };
}

function offsetOf(index, container, offset) {
  const entry = container.nodeType === Node.TEXT_NODE && index.byNode.get(container);
  if (entry) return entry.start + offset;
  const point = document.createRange();
  point.setStart(container, offset);
  for (const item of index.nodes) if (point.comparePoint(item.node, 0) >= 0) return item.start;
  return index.text.length;
}

function pointAt(index, offset, isEnd) {
  let found = index.nodes[0];
  for (const item of index.nodes) {
    if (isEnd ? item.start < offset : item.start <= offset) found = item;
    else break;
  }
  return [found.node, Math.min(offset - found.start, found.node.data.length)];
}

function rangeFor(index, start, end) {
  const range = document.createRange();
  range.setStart(...pointAt(index, start, false));
  range.setEnd(...pointAt(index, end, true));
  return range;
}

function shared(a, b, fromEnd) {
  let n = 0;
  const max = Math.min(a.length, b.length);
  while (n < max && (fromEnd ? a[a.length - 1 - n] === b[b.length - 1 - n] : a[n] === b[n])) n++;
  return n;
}

// Finds a quote in the page, at or after `from`. Among several matches, the
// one whose surrounding text agrees best with the stored context wins; on a
// tie, the first one.
function anchorQuote(index, { exact, prefix = '', suffix = '' }, from = 0) {
  const text = index.text;
  const matches = [];
  for (let at = text.indexOf(exact, from); at !== -1; at = text.indexOf(exact, at + 1)) matches.push([at, at + exact.length]);
  if (matches.length === 0) {
    // Whitespace may differ after an edit or a rebuild.
    const pattern = exact.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    if (!pattern) return null;
    for (const match of text.matchAll(new RegExp(pattern, 'g'))) {
      if (match.index >= from) matches.push([match.index, match.index + match[0].length]);
    }
  }
  let best = null;
  let bestScore = -1;
  for (const [start, end] of matches) {
    const score =
      shared(text.slice(Math.max(0, start - prefix.length), start), prefix, true) +
      shared(text.slice(end, end + suffix.length), suffix, false);
    if (score > bestScore) [best, bestScore] = [[start, end], score];
  }
  return best;
}

// A long passage is stored as its start and its end: find the start, then
// the end after it.
function anchor(index, selector) {
  if (selector.type !== 'RangeSelector') return anchorQuote(index, selector);
  const start = anchorQuote(index, selector.startSelector);
  if (!start) return null;
  const end = anchorQuote(index, selector.endSelector, start[1]);
  return end ? [start[0], end[1]] : null;
}

// Selections longer than LONG keep only their first and last EDGE characters.
const LONG = config.longQuote;
const EDGE = 80;

function selectorFor(text, start, end) {
  const exact = text.slice(start, end);
  const prefix = text.slice(Math.max(0, start - CONTEXT), start);
  const suffix = text.slice(end, end + CONTEXT);
  if (exact.length <= LONG) return { type: 'TextQuoteSelector', exact, prefix, suffix };
  return {
    type: 'RangeSelector',
    startSelector: { type: 'TextQuoteSelector', exact: exact.slice(0, EDGE), prefix },
    endSelector: { type: 'TextQuoteSelector', exact: exact.slice(-EDGE), suffix },
  };
}

// ---- The feature ----

async function start(root) {
  const page = pageKey();
  const initial = await backend.load(page);
  if (!initial) return; // No backend here: stay invisible.

  const state = {
    annotations: initial.annotations,
    user: initial.user,
    mode: initial.mode,
    index: null,
    anchors: new Map(), // id -> { start, end, range }
    pending: null, // the selector of the selection being annotated
    showResolved: false,
    active: null,
    error: '',
    mentionsOnly: false,
    serverYou: null,
  };
  // A name the reviewer gave on an earlier visit, when the server has none.
  if (state.user && !state.user.name) {
    try {
      const stored = localStorage.getItem(NAME_KEY);
      if (stored) state.user = { ...state.user, name: stored };
    } catch {}
  }
  const supportsHighlights = 'highlights' in CSS && typeof Highlight === 'function';

  const ui = h('div', { class: 'annot-ui' });
  const selectButton = h(
    'button',
    {
      type: 'button',
      class: 'annot-select-button',
      hidden: true,
      onmousedown: (event) => event.preventDefault(),
      onclick: () => compose(),
    },
    T.annotate,
  );
  const count = h('span', { class: 'annot-count' });
  const toggleIcon = h('span', { class: 'annot-toggle-icon', 'aria-hidden': 'true' });
  toggleIcon.innerHTML =
    '<svg viewBox="0 0 16 16" focusable="false"><path d="M2.75 3.75a1.5 1.5 0 0 1 1.5-1.5h7.5a1.5 1.5 0 0 1 1.5 1.5v5.5a1.5 1.5 0 0 1-1.5 1.5H7.2l-2.9 2.4a.35.35 0 0 1-.57-.27v-2.13h.52a1.5 1.5 0 0 1-1.5-1.5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  // A dot on the button while a note mentions the reader and they have not opened the panel since.
  const cue = h('span', { class: 'annot-cue', hidden: true, title: T.mentionsYou });
  const toggle = h(
    'button',
    { type: 'button', class: 'annot-toggle', onclick: () => setOpen(!drawer.classList.contains('open')) },
    toggleIcon,
    h('span', { class: 'annot-toggle-label' }, T.notes),
    count,
    cue,
  );
  const body = h('div', { class: 'annot-body' });
  // The page with every note on the site, when the plugin adds it.
  // In the reader's locale, like the rest of the page.
  const locale = page.split('/')[0];
  const overviewUrl = config.overview
    ? `${BASE}/${config.locales && locale in config.locales ? `${locale}/` : ''}${config.overview}/`
    : null;
  // A one-word toggle, so the drawer header stays on one line at any width.
  const resolvedBox = h(
    'button',
    {
      type: 'button',
      class: 'annot-resolved-toggle',
      'aria-pressed': 'false',
      title: T.showResolved,
      onclick: () => setShowResolved(!state.showResolved),
    },
    T.resolved,
  );
  function setShowResolved(on) {
    state.showResolved = on;
    resolvedBox.setAttribute('aria-pressed', String(on));
    paint();
    render();
  }
  // "Mentions you N": shows only the threads that name the reader.
  const mentionCount = h('b', {});
  const mentionBox = h(
    'button',
    {
      type: 'button',
      class: 'annot-mention-filter',
      'aria-pressed': 'false',
      hidden: true,
      onclick: () => {
        state.mentionsOnly = !state.mentionsOnly;
        mentionBox.setAttribute('aria-pressed', String(state.mentionsOnly));
        paint();
        render();
      },
    },
    `${T.mentionsYou} `,
    mentionCount,
  );
  // Whether the review's agent is watching, from the local server. Hidden where there is none.
  const presence = h('div', { class: 'annot-presence', role: 'status', hidden: true }, h('span', { class: 'annot-presence-dot', 'aria-hidden': 'true' }), h('span', {}));
  // "<agent> replied", for a reply that arrives while the reader is on the page.
  const notice = h('div', { class: 'annot-notice', role: 'status', hidden: true });
  const drawer = h(
    'aside',
    { class: 'annot-drawer', 'aria-label': T.notes },
    h(
      'header',
      {},
      h('strong', {}, T.notes),
      overviewUrl ? h('a', { class: 'annot-all', href: overviewUrl }, T.allNotes) : null,
      mentionBox,
      resolvedBox,
      h('button', { type: 'button', class: 'annot-close', 'aria-label': T.close, onclick: () => setOpen(false) }, '×'),
    ),
    presence,
    body,
    notice,
  );
  ui.append(selectButton, toggle, drawer);
  document.body.append(ui);
  // A floating button would cover the page on a narrow screen, so there it docks in the header beside Share.
  const narrow = matchMedia('(max-width: 50rem)');
  const dock = () => {
    const bar = document.querySelector('header .header > .title-wrapper + div');
    if (narrow.matches && bar) bar.append(toggle);
    else if (toggle.parentElement !== ui) ui.insertBefore(toggle, drawer);
    toggle.classList.toggle('annot-toggle-docked', narrow.matches && !!bar);
  };
  narrow.addEventListener('change', dock);
  dock();

  // Resolves once the drawer can take focus. While it slides in it is still
  // visibility:hidden, and a focus() call in that window is ignored.
  let opened = Promise.resolve();
  function setOpen(open) {
    const was = drawer.classList.contains('open');
    drawer.classList.toggle('open', open);
    // The page makes room for the panel instead of sitting under it.
    document.documentElement.classList.toggle('annot-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      markMentionsSeen();
      cue.hidden = true;
    }
    if (!open || was) return;
    opened = new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        drawer.removeEventListener('transitionend', onEnd);
        resolve();
      };
      const onEnd = (event) => event.target === drawer && getComputedStyle(drawer).visibility === 'visible' && done();
      const timer = setTimeout(done, 250);
      drawer.addEventListener('transitionend', onEnd);
    });
  }

  // Brings a whole composer (field and its buttons) into view, then focuses
  // the field without a second, competing scroll.
  async function reveal(block, field) {
    await opened;
    if (!block.isConnected) return;
    block.scrollIntoView({ block: 'center', behavior: 'smooth' });
    field.focus({ preventScroll: true });
  }
  const composerOf = (el) => el.closest('.annot-new, .annot-reply-box') || el;

  const threads = () => state.annotations.filter((item) => !item.replyTo);
  const repliesOf = (id) => state.annotations.filter((item) => item.replyTo === id);
  const visible = (thread) => state.showResolved || !thread.resolved;

  function reanchor() {
    state.index = buildIndex(root);
    state.anchors.clear();
    for (const thread of threads()) {
      const found = anchor(state.index, thread.target.selector);
      if (found) state.anchors.set(thread.id, { start: found[0], end: found[1], range: rangeFor(state.index, ...found) });
    }
  }

  function paint() {
    if (!supportsHighlights) return;
    // Resolved notes are highlighted only while "Show resolved" is on,
    // and then like the others. The active note follows the same rule.
    const shown = threads().filter((thread) => visible(thread) && (!state.mentionsOnly || threadMentionsYou(thread)) && state.anchors.has(thread.id));
    CSS.highlights.set('annot', new Highlight(...shown.map((thread) => state.anchors.get(thread.id).range)));
    const active = shown.find((thread) => thread.id === state.active);
    if (active) CSS.highlights.set('annot-active', new Highlight(state.anchors.get(active.id).range));
    else CSS.highlights.delete('annot-active');
  }

  async function send(change) {
    state.error = '';
    const data = await backend.send(page, change);
    // With the server stopped, leave the open editor in place so its text stays editable.
    if (data.unreachable) {
      showPresence('stopped');
      return null;
    }
    if (!data.ok) {
      state.error = data.error;
      // Not signed in, or the session ended because access was removed.
      if (data.status === 401 || data.signedOut) state.user = null;
      render();
      return null;
    }
    state.annotations = data.annotations;
    reanchor();
    paint();
    render();
    return data.annotation;
  }

  // With no name from the server, ask once, inline, before the first note,
  // and keep the answer in this browser. Never a menu.
  function needsName() {
    return state.mode !== 'browser' && Boolean(state.user) && !state.user.name;
  }

  function nameForm(onDone) {
    const label = 'Your name, shown on your notes';
    const input = h('input', { type: 'text', maxlength: 120, autocomplete: 'name', 'aria-label': label });
    const save = h('button', { type: 'button', class: 'annot-primary' }, T.save);
    const submit = () => {
      const name = input.value.trim();
      if (!name) return input.focus();
      try {
        localStorage.setItem(NAME_KEY, name);
      } catch {}
      state.user = { ...state.user, name };
      onDone();
    };
    save.addEventListener('click', submit);
    input.addEventListener('keydown', (event) => event.key === 'Enter' && submit());
    const form = h('div', { class: 'annot-name' }, h('label', {}, label, ' ', input), h('div', { class: 'annot-actions' }, save));
    queueMicrotask(() => reveal(composerOf(form), input));
    return form;
  }

  function loginLink() {
    return backend.loginUrl && initial.canSignIn !== false ? h('a', { class: 'annot-login', href: backend.loginUrl() }, T.login) : null;
  }

  function userLine() {
    if (state.mode === 'browser') return h('div', { class: 'annot-user' }, T.browserOnly);
    return h(
      'div',
      { class: 'annot-user' },
      authorName(state.user),
      state.mode === 'local' || !backend.logoutUrl ? ` (${T.local})` : h('a', { href: backend.logoutUrl() }, T.logout),
    );
  }

  function meta(item, tool) {
    const when = new Date(item.created).toLocaleString(document.documentElement.lang || undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    return h('div', { class: 'annot-meta' }, authorLabel(item.author, T.agent || 'agent'), ' · ', when, tool ?? null);
  }

  // Who the reader is, for "Mentions you": the server's reviewer name, else the name typed here.
  const you = () => state.serverYou || typedName() || state.user?.name || '';
  const isAgent = (item) => item.author?.agent === true;
  const threadMentionsYou = (thread) => {
    const name = you();
    return Boolean(name) && [thread, ...repliesOf(thread.id)].some((item) => mentions(item, name));
  };
  const shown = (thread) => visible(thread) && (!state.mentionsOnly || threadMentionsYou(thread));

  // A message body with its mentions highlighted, also after Markdown arrives and redraws it.
  function text(item) {
    const target = renderMarkdown(h('div', { class: 'annot-text annot-md' }), item.body);
    highlightMentions(target, item, you());
    if (target.classList.contains('annot-md-pending')) loadMarkdown()?.then(() => target.isConnected && highlightMentions(target, item, you()));
    return target;
  }

  // Mentions of the reader already seen in the open panel, kept per page in this browser.
  const SEEN_KEY = `spec-review-seen-mentions:${page}`;
  const seen = new Set();
  try {
    for (const id of JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')) seen.add(id);
  } catch {}
  const mentionIds = () => {
    const name = you();
    return name ? state.annotations.filter((item) => mentions(item, name) && item.author?.name !== name).map((item) => item.id) : [];
  };
  function markMentionsSeen() {
    for (const id of mentionIds()) seen.add(id);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
    } catch {}
  }

  // The Notes button counts every message in open threads, so a new reply raises it.
  const openCount = (list) => {
    const open = new Set(list.filter((item) => !item.replyTo && !item.resolved).map((item) => item.id));
    return list.filter((item) => open.has(item.replyTo ?? item.id)).length;
  };

  // The parts of the panel that change without a full redraw: counts, the filter and the dot.
  function chrome() {
    count.textContent = String(openCount(state.annotations));
    const mine = threads().filter((thread) => visible(thread) && threadMentionsYou(thread)).length;
    mentionCount.textContent = String(mine);
    mentionBox.hidden = mine === 0 && !state.mentionsOnly;
    if (drawer.classList.contains('open')) markMentionsSeen();
    cue.hidden = !mentionIds().some((id) => !seen.has(id));
  }

  // Touch screens have no hover, so a tap on a message reveals its tools.
  const revealTools = (event) => {
    if (!event.target.closest('a, button')) event.currentTarget.classList.toggle('annot-tools');
  };

  function editor(placeholder, onSave, onCancel) {
    // A plain field that grows with its text. Markdown typed here still renders in the note.
    const area = h('textarea', { rows: 2, placeholder, maxlength: 5000, 'aria-label': placeholder });
    const grow = () => {
      area.style.height = 'auto';
      area.style.height = `${area.scrollHeight + 2}px`;
    };
    area.addEventListener('input', grow);
    const save = h('button', { type: 'button', class: 'annot-primary' }, T.save);
    const busy = (on) => {
      save.disabled = on;
      area.disabled = on;
    };
    save.addEventListener('click', async () => {
      if (!area.value.trim()) return area.focus();
      busy(true);
      const ok = await onSave(area.value);
      if (!ok) busy(false);
    });
    attachMentions(area);
    area.addEventListener('keydown', (event) => {
      const command = mac ? event.metaKey : event.ctrlKey;
      if (event.key === 'Enter' && command) return save.click();
      if (event.key === 'Escape') return onCancel();
    });
    const block = h(
      'div',
      { class: 'annot-editor' },
      area,
      h('div', { class: 'annot-actions' }, save, h('button', { type: 'button', onclick: onCancel }, T.cancel)),
    );
    // Callers insert the editor synchronously, so by now it is in its composer.
    queueMicrotask(() => reveal(composerOf(block), area));
    return block;
  }

  // One line of the passage; the full text is on the page, highlighted.
  function quote(selector) {
    const text = quoteText(selector);
    return h('blockquote', { class: 'annot-quote', title: text }, text);
  }

  // A short plain-text preview of a Markdown message.
  function snippet(body) {
    const plain = body
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[*_~`>#|]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return plain.length > 80 ? `${plain.slice(0, 80).trimEnd()}…` : plain;
  }

  // Scrolls the panel to a message and lights it up for a moment.
  function flash(id) {
    const target = body.querySelector(`[data-msg="${id}"]`);
    if (!target) return;
    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    target.classList.remove('annot-flash');
    void target.offsetWidth; // restart the animation
    target.classList.add('annot-flash');
  }

  function threadCard(thread, anchored) {
    // Only the thread being read is open; the rest show one line each.
    const collapsed = state.active !== thread.id;
    const card = h('article', {
      class: `annot-thread${thread.resolved ? ' resolved' : ''}${collapsed ? ' collapsed' : ' active'}`,
      'data-id': thread.id,
    });
    if (collapsed) {
      const replies = repliesOf(thread.id).length;
      card.append(
        h(
          'button',
          { type: 'button', class: 'annot-summary', 'aria-expanded': 'false', onclick: () => focusThread(thread.id, anchored) },
          h('span', { class: 'annot-summary-who' }, authorLabel(thread.author, T.agent || 'agent')),
          h('span', { class: 'annot-summary-text' }, snippet(thread.body)),
          replies ? h('span', { class: 'annot-summary-count', 'aria-label': `${replies} ${T.reply}` }, `+${replies}`) : null,
          thread.resolved ? h('span', { class: 'annot-badge' }, T.resolved) : null,
        ),
      );
      return card;
    }
    const replyBox = h('div', { class: 'annot-reply-box' });
    const byId = new Map(state.annotations.map((item) => [item.id, item]));
    let openBox = null;

    // One editor at a time, directly under the message being answered.
    // `replyTo` is always the thread root; `inReplyTo` names the parent
    // message, so replies nest at any depth.
    function openReply(answered, box) {
      if (openBox && openBox !== box) openBox.replaceChildren();
      openBox = box;
      box.replaceChildren(
        needsName()
          ? nameForm(() => openReply(answered, box))
          : editor(
          T.replyPlaceholder,
          (text) => send({ action: 'reply', replyTo: thread.id, inReplyTo: answered?.id, body: text }),
          () => box.replaceChildren(),
        ),
      );
    }

    // Children grouped by parent. A reply whose parent is missing or was
    // deleted attaches to the root and keeps a "deleted message" marker.
    const children = new Map();
    for (const reply of repliesOf(thread.id)) {
      const parentId = reply.inReplyTo && reply.inReplyTo !== reply.id && byId.get(reply.inReplyTo)?.replyTo === thread.id ? reply.inReplyTo : thread.id;
      if (!children.has(parentId)) children.set(parentId, []);
      children.get(parentId).push(reply);
    }

    function replyTree(parentId, depth, seen) {
      const kids = (children.get(parentId) ?? []).filter((reply) => !seen.has(reply.id));
      if (!kids.length) return null;
      return h(
        'div',
        { class: `annot-children${depth > 5 ? ' annot-children-flat' : ''}` },
        ...kids.map((reply) => {
          seen.add(reply.id);
          const orphan = reply.inReplyTo && !byId.has(reply.inReplyTo);
          return h(
            'div',
            { class: 'annot-reply annot-message', 'data-msg': reply.id, onclick: revealTools },
            orphan ? reference(reply.inReplyTo, T.inReplyTo) : null,
            meta(reply, ownDelete(reply, T.confirmDeleteReply)),
            text(reply),
            replyTree(reply.id, depth + 1, seen),
          );
        }),
      );
    }

    // "↪ in reply to Mario: «first words…»", a link to that message.
    function reference(id, label) {
      const target = byId.get(id);
      if (!target) return h('div', { class: 'annot-ref deleted' }, `↪ ${T.deletedMessage}`);
      return h(
        'button',
        { type: 'button', class: 'annot-ref', onclick: () => flash(id) },
        `↪ ${label} `,
        h('strong', {}, authorLabel(target.author, T.agent || 'agent')),
        `: «${snippet(target.body)}»`,
      );
    }

    // Quiet and out of the way: it appears on hover, focus or a tap on its message.
    const ownDelete = (item, question) => {
      if (!state.user || item.author.login !== state.user.login) return null;
      const button = h('button', {
        type: 'button',
        class: 'annot-msg-delete',
        title: T.delete,
        'aria-label': T.delete,
        onclick: () => confirm(question) && send({ action: 'delete', id: item.id }),
      });
      button.innerHTML = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      return button;
    };

    // A thread without replies has no reply tree; append() would print it as "null".
    const fold = h('button', {
      type: 'button',
      class: 'annot-fold',
      'aria-expanded': 'true',
      'aria-label': T.close,
      onclick: () => {
        state.active = null;
        paint();
        render();
      },
    });
    fold.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m4 10 4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    card.append(...[
      h(
        'div',
        { class: 'annot-thread-head' },
        h(
          'button',
          { type: 'button', class: 'annot-quote-button', disabled: !anchored, onclick: () => focusThread(thread.id, true) },
          quote(thread.target.selector),
        ),
        fold,
      ),
      ...(thread.resolved ? [h('span', { class: 'annot-badge' }, T.resolved)] : []),
      h('div', { class: 'annot-message', 'data-msg': thread.id, onclick: revealTools }, meta(thread, ownDelete(thread, T.confirmDelete)), text(thread)),
      replyTree(thread.id, 0, new Set()),
      replyBox,
    ].filter((child) => child != null && child !== false));
    if (state.user) {
      card.append(
        h(
          'div',
          { class: 'annot-actions' },
          h('button', { type: 'button', onclick: () => openReply(null, replyBox) }, T.reply),
          h('button', { type: 'button', onclick: () => send({ action: 'resolve', id: thread.id, resolved: !thread.resolved }) }, thread.resolved ? T.reopen : T.resolve),
        ),
      );
    }
    return card;
  }

  function render() {
    const all = threads();
    chrome();
    const parts = [];
    if (state.user) parts.push(userLine());
    else parts.push(loginLink());
    if (state.error) parts.push(h('p', { class: 'annot-error', role: 'alert' }, state.error));
    if (state.pending) {
      parts.push(
        h(
          'section',
          { class: 'annot-new' },
          quote(state.pending),
          state.user && needsName()
            ? nameForm(render)
            : state.user
            ? editor(
                T.placeholder,
                async (text) => {
                  const created = await send({ action: 'create', target: state.pending, body: text });
                  if (!created) return false;
                  state.pending = null;
                  focusThread(created.id, false);
                  return true;
                },
                () => {
                  state.pending = null;
                  render();
                },
              )
            : loginLink(),
        ),
      );
    }
    const anchored = all
      .filter((thread) => shown(thread) && state.anchors.has(thread.id))
      .sort((a, b) => state.anchors.get(a.id).start - state.anchors.get(b.id).start);
    const orphans = all.filter((thread) => shown(thread) && !state.anchors.has(thread.id));
    if (all.length === 0 && !state.pending)
      parts.push(h('p', { class: 'annot-empty' }, T.empty, overviewUrl ? [' ', h('a', { href: overviewUrl }, T.seeAll)] : null));
    parts.push(...anchored.map((thread) => threadCard(thread, true)));
    if (orphans.length) parts.push(h('h3', { class: 'annot-orphans' }, T.orphans), ...orphans.map((thread) => threadCard(thread, false)));
    body.replaceChildren(...parts.filter(Boolean));
  }

  function focusThread(id, scroll) {
    state.active = id;
    paint();
    render();
    setOpen(true);
    body.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' });
    const at = state.anchors.get(id);
    if (scroll && at) {
      const rect = at.range.getBoundingClientRect();
      window.scrollTo({ top: window.scrollY + rect.top - window.innerHeight / 3, behavior: 'smooth' });
    }
  }

  // ---- Selection ----

  function currentSelection() {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return null;
    state.index = buildIndex(root);
    const text = state.index.text;
    let start = offsetOf(state.index, range.startContainer, range.startOffset);
    let end = offsetOf(state.index, range.endContainer, range.endOffset);
    // Leading and trailing blanks only make the quote harder to find later.
    while (start < end && /\s/.test(text[start])) start++;
    while (end > start && /\s/.test(text[end - 1])) end--;
    if (start === end) return null;
    return { range, selector: selectorFor(text, start, end) };
  }

  let selected = null;
  function onSelection() {
    selected = currentSelection();
    if (!selected) {
      selectButton.hidden = true;
      return;
    }
    const rect = selected.range.getBoundingClientRect();
    selectButton.hidden = false;
    selectButton.style.top = `${window.scrollY + rect.bottom + 6}px`;
    selectButton.style.left = `${Math.min(window.scrollX + rect.right - selectButton.offsetWidth, window.scrollX + document.documentElement.clientWidth - selectButton.offsetWidth - 8)}px`;
  }

  function compose() {
    if (!selected) return;
    loadMarkdown();
    state.pending = selected.selector;
    selectButton.hidden = true;
    window.getSelection()?.removeAllRanges();
    render();
    // The editor reveals and focuses itself once the drawer is visible.
    setOpen(true);
  }

  document.addEventListener('mouseup', () => setTimeout(onSelection));
  document.addEventListener('keyup', (event) => {
    if (event.shiftKey || event.key === 'Shift') onSelection();
  });
  document.addEventListener('selectionchange', () => {
    if (window.getSelection()?.isCollapsed) selectButton.hidden = true;
  });

  // A click on highlighted text opens its thread.
  root.addEventListener('click', (event) => {
    if (!window.getSelection()?.isCollapsed) return;
    let node;
    let offset;
    if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(event.clientX, event.clientY);
      [node, offset] = pos ? [pos.offsetNode, pos.offset] : [];
    } else if (document.caretRangeFromPoint) {
      const range = document.caretRangeFromPoint(event.clientX, event.clientY);
      [node, offset] = range ? [range.startContainer, range.startOffset] : [];
    }
    if (!node) return;
    for (const thread of threads()) {
      const at = state.anchors.get(thread.id);
      if (!at || !visible(thread)) continue;
      // isPointInRange is inclusive at both ends; skip a click just past the end.
      if (at.range.isPointInRange(node, offset) && at.range.comparePoint(node, offset) === 0 && !(node === at.range.endContainer && offset === at.range.endOffset)) {
        focusThread(thread.id, false);
        return;
      }
    }
  });

  // "#annotation-<id>", from the overview page or a shared link: open that
  // note, showing resolved notes if it is one, and scroll to its text.
  function openFromHash() {
    const id = decodeURIComponent(location.hash.match(/^#annotation-(.+)$/)?.[1] ?? '');
    const item = id && state.annotations.find((annotation) => annotation.id === id);
    if (!item) return;
    const thread = (item.replyTo && state.annotations.find((annotation) => annotation.id === item.replyTo)) || item;
    if (thread.resolved && !state.showResolved) setShowResolved(true);
    focusThread(thread.id, true);
    if (item !== thread) flash(item.id);
  }
  window.addEventListener('hashchange', openFromHash);

  reanchor();
  paint();
  render();
  openFromHash();
  // Fonts and late layout do not move text nodes, but a late script might.
  window.addEventListener('load', () => {
    reanchor();
    paint();
    render();
  });
  // A page whose content is drawn by a script after load (an app page) re-anchors when that content changes.
  // A link to a note that arrived before its text opens once the text is there.
  let hashPending = /^#annotation-/.test(location.hash);
  let redraw = 0;
  new MutationObserver((mutations) => {
    if (mutations.every((m) => (m.target instanceof Element ? m.target : m.target.parentElement)?.closest('.annot-ui'))) return;
    clearTimeout(redraw);
    redraw = setTimeout(() => {
      reanchor();
      paint();
      render();
      if (hashPending && state.annotations.some((item) => state.anchors.has(item.id))) {
        hashPending = false;
        openFromHash();
      }
    }, 120);
  }).observe(root, { childList: true, subtree: true, characterData: true });

  if (state.mode === 'browser') return;

  // Who the server says the reader is, and a warm list for the @ suggestions.
  loadPeople().then((result) => {
    if (result.you && result.you !== state.serverYou) {
      state.serverYou = result.you;
      paint();
      render();
    }
  });

  // Whether the review's agent is watching, replying or away, or that the page
  // cannot reach its server at all. The server names the agent.
  let agentName = 'Spec Master';
  const named = (text) => text.replaceAll('{agent}', agentName);
  async function checkPresence() {
    let current = null;
    try {
      const response = await fetch('/_review/presence', { credentials: 'same-origin', cache: 'no-store' });
      if (response.ok) {
        const body = await response.json();
        current = body.state;
        if (typeof body.agent === 'string' && body.agent.trim()) agentName = body.agent.trim();
      }
    } catch {
      current = 'stopped';
    }
    showPresence(current);
  }
  function showPresence(current) {
    const known = { watching: named(T.watching), replying: named(T.replying), away: named(T.away), stopped: T.serverStopped };
    presence.hidden = !known[current];
    if (presence.hidden) return;
    const [dot, label] = presence.children;
    dot.className = `annot-presence-dot${current === 'watching' ? '' : current === 'replying' ? ' replying' : ' away'}`;
    label.textContent = known[current];
  }

  // A short notice when the agent replies while the reader is on the page.
  function announce(item) {
    notice.replaceChildren(
      h('span', {}, named(T.agentReplied)),
      h(
        'button',
        {
          type: 'button',
          onclick: () => {
            notice.hidden = true;
            setOpen(true);
            focusThread(item.replyTo || item.id, true);
            if (item.replyTo) flash(item.id);
          },
        },
        T.show,
      ),
    );
    notice.hidden = false;
  }

  // Redrawing would discard a half-written note or reply, so wait until the reader is done.
  const writing = () =>
    Boolean(state.pending) ||
    Boolean(drawer.querySelector('.annot-editor')) ||
    [...drawer.querySelectorAll('textarea, input')].some((field) => field === document.activeElement || field.value.trim());

  let waiting = null;
  async function refresh() {
    checkPresence();
    const data = await backend.load(page);
    if (!data || !Array.isArray(data.annotations)) return;
    const before = new Set(state.annotations.map((item) => item.id));
    const arrivals = data.annotations.filter((item) => !before.has(item.id));
    const changed = arrivals.length > 0 || JSON.stringify(data.annotations) !== JSON.stringify(state.annotations);
    if (!changed) return;
    const reply = arrivals.filter(isAgent).at(-1);
    if (writing()) {
      waiting = data;
      count.textContent = String(openCount(data.annotations));
    } else {
      waiting = null;
      state.annotations = data.annotations;
      reanchor();
      paint();
      render();
    }
    if (reply) announce(reply);
  }
  // Apply a refresh held back while the reader was writing, once they finish.
  drawer.addEventListener('focusout', () =>
    setTimeout(() => {
      if (!waiting || writing()) return;
      state.annotations = waiting.annotations;
      waiting = null;
      reanchor();
      paint();
      render();
    }, 0),
  );

  checkPresence();
  setInterval(() => {
    if (document.visibilityState === 'visible') refresh();
  }, 5000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
}
