// Pieces shared by the notes panel and the overview page.
//
// Notes are written in Markdown (GitHub flavour) and stored as typed.
// micromark escapes raw HTML and drops javascript: links by default, so a
// note cannot inject markup into the page.

// ---- Markdown ----

// The Markdown parser is most of the client's weight, so it loads on demand:
// when the page has notes, or when the reader starts to write one. Until it
// arrives a note shows as plain text, then it is filled in.
let markdown = null;
let markdownLoading = null;
const waitingForMarkdown = new Map(); // element -> source

export function loadMarkdown() {
  markdownLoading ??= Promise.all([import('micromark'), import('micromark-extension-gfm')]).then(([{ micromark }, { gfm, gfmHtml }]) => {
    markdown = (source) => micromark(source, { extensions: [gfm()], htmlExtensions: [gfmHtml()] });
    for (const [target, source] of waitingForMarkdown) if (target.isConnected) renderMarkdown(target, source);
    waitingForMarkdown.clear();
  }).catch(() => {
    // Offline or blocked: notes stay as plain text, and the next note retries.
    markdownLoading = null;
  });
  return markdownLoading;
}

export function renderMarkdown(target, source) {
  if (!markdown) {
    target.textContent = source;
    target.classList.add('annot-md-pending');
    waitingForMarkdown.set(target, source);
    loadMarkdown();
    return target;
  }
  target.classList.remove('annot-md-pending');
  target.innerHTML = markdown(source);
  for (const link of target.querySelectorAll('a[href]')) {
    // micromark empties unsafe URLs (javascript: and the like): show plain text.
    if (!link.getAttribute('href')) {
      link.replaceWith(...link.childNodes);
      continue;
    }
    link.target = '_blank';
    link.rel = 'noopener noreferrer nofollow';
  }
  return target;
}

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) if (child != null && child !== false) el.append(child);
  return el;
}

// The name shown for a message's author. Never a placeholder: the name, else
// the login. An agent author gets a bot icon and an "agent" label so a reply
// from Spec Master can never be read as the reviewer's own.
const BOT =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="2.5" y="5" width="11" height="8.5" rx="2"/><path d="M8 5V2.5"/><circle cx="8" cy="2" r="0.6" fill="currentColor"/><circle cx="5.75" cy="9" r="0.9" fill="currentColor" stroke="none"/><circle cx="10.25" cy="9" r="0.9" fill="currentColor" stroke="none"/><path d="M1 8.5v2M15 8.5v2"/></svg>';

export function authorName(author) {
  return (author && (author.name || author.login)) || '';
}

export function authorLabel(author, agentText = 'agent') {
  const name = authorName(author);
  if (!author?.agent) return h('span', { class: 'annot-author', title: author?.login || undefined }, name);
  const icon = h('span', { class: 'annot-bot' });
  icon.innerHTML = BOT;
  return h('span', { class: 'annot-author annot-agent', title: `${name} (${agentText})` }, icon, name, h('span', { class: 'annot-agent-label' }, agentText));
}

// What the panel shows: a long quote is cut in the middle.
export function quoteText(selector) {
  const squash = (value) => value.replace(/\s+/g, ' ').trim();
  if (selector.type === 'RangeSelector') {
    // The stored edges are cut by length: drop the half words at the cut.
    const head = squash(selector.startSelector.exact).replace(/\s+\S*$/, '');
    const tail = squash(selector.endSelector.exact).replace(/^\S*\s+/, '');
    return `${head} … ${tail}`;
  }
  const exact = squash(selector.exact);
  return exact.length > 220 ? `${exact.slice(0, 130).trimEnd()} … ${exact.slice(-70).trimStart()}` : exact;
}
