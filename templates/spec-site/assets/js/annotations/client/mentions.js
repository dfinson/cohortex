// @ mentions. Typing @ in a note, a reply or a discussion field lists Spec Master first,
// then everyone who has written on this review; a saved mention shows as a highlighted name.
// The server records who each note mentions. Names are not checked: any typed name counts.
const PEOPLE = '/_review/people';
const NAME_KEY = 'spec-review-name';
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
let loading = null;
let serial = 0;

// The people list changes as reviewers write, so each new composer asks again.
export function loadPeople(fresh = false) {
  if (fresh || !loading) {
    loading = fetch(PEOPLE, { credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : {}))
      .catch(() => ({}))
      .then((data) => ({ people: Array.isArray(data.people) ? data.people : [], you: data.you || null }));
  }
  return loading;
}

// Who "you" are: the server's configured reviewer name, else the name typed on this browser.
export function typedName() {
  try {
    return localStorage.getItem(NAME_KEY) || '';
  } catch {
    return '';
  }
}

export const mentionsOf = (item) => (Array.isArray(item?.mentions) ? item.mentions.filter((name) => typeof name === 'string') : []);
export const mentions = (item, name) => Boolean(name) && mentionsOf(item).some((mentioned) => same(mentioned, name));

const BOT =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="2.5" y="5" width="11" height="8.5" rx="2"/><path d="M8 5V2.5"/><circle cx="8" cy="2" r="0.6" fill="currentColor"/><circle cx="5.75" cy="9" r="0.9" fill="currentColor" stroke="none"/><circle cx="10.25" cy="9" r="0.9" fill="currentColor" stroke="none"/><path d="M1 8.5v2M15 8.5v2"/></svg>';

// Adds the suggestion list to a text field. Call it before the field's own key handlers are
// attached, so Enter, Tab and Escape pick or close the list instead of saving or cancelling.
export function attachMentions(field) {
  if (!field || field.dataset.mentions) return;
  field.dataset.mentions = 'on';
  const id = `mention-list-${++serial}`;
  const list = document.createElement('ul');
  list.className = 'annot-mention-list';
  list.id = id;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'People to mention');
  list.hidden = true;
  const hint = document.createElement('p');
  hint.className = 'annot-mention-hint';
  hint.textContent = 'Arrows move, Enter or Tab picks, Esc closes.';
  hint.hidden = true;
  field.setAttribute('aria-autocomplete', 'list');
  field.setAttribute('aria-controls', id);
  field.setAttribute('aria-expanded', 'false');
  const anchor = field.closest('label') ?? field;
  // Placed in the flow under the field, so a scrolling panel never clips it.
  queueMicrotask(() => anchor.after(list, hint));
  let people = [];
  let shown = [];
  let selected = 0;
  let token = null; // { start, end } of "@query" before the caret

  loadPeople(true).then((data) => {
    people = data.people;
  });

  function close() {
    token = null;
    shown = [];
    list.hidden = true;
    hint.hidden = true;
    list.replaceChildren();
    field.setAttribute('aria-expanded', 'false');
    field.removeAttribute('aria-activedescendant');
  }

  function paint() {
    list.replaceChildren(
      ...shown.map((person, index) => {
        const option = document.createElement('li');
        option.id = `${id}-${index}`;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(index === selected));
        if (person.agent) {
          option.innerHTML = `<span class="annot-author annot-agent"><span class="annot-bot">${BOT}</span><span></span><span class="annot-agent-label">agent</span></span>`;
          option.querySelector('.annot-agent > span:nth-child(2)').textContent = person.name;
        } else option.textContent = person.name;
        option.addEventListener('mousedown', (event) => event.preventDefault());
        option.addEventListener('click', () => pick(index));
        return option;
      }),
    );
    list.hidden = false;
    hint.hidden = false;
    field.setAttribute('aria-expanded', 'true');
    field.setAttribute('aria-activedescendant', `${id}-${selected}`);
  }

  function update() {
    const caret = field.selectionStart ?? field.value.length;
    const before = field.value.slice(0, caret);
    const match = before.match(/(?:^|[^\w@])@([^@\n]{0,40})$/u);
    if (!match) return close();
    const query = match[1].toLowerCase();
    const words = (name) => name.toLowerCase().split(/\s+/);
    shown = people.filter((person) => person.name.toLowerCase().startsWith(query) || words(person.name).some((word) => word.startsWith(query)));
    if (!shown.length) return close();
    token = { start: caret - match[1].length - 1, end: caret };
    selected = Math.min(selected, shown.length - 1);
    paint();
  }

  function pick(index) {
    const person = shown[index];
    if (!person || !token) return;
    const text = `@${person.name} `;
    field.value = field.value.slice(0, token.start) + text + field.value.slice(token.end);
    const caret = token.start + text.length;
    field.setSelectionRange(caret, caret);
    close();
    field.focus();
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }

  field.addEventListener('input', () => {
    selected = 0;
    update();
  });
  field.addEventListener('click', update);
  field.addEventListener('blur', () => setTimeout(close, 150));
  field.addEventListener('keydown', (event) => {
    if (list.hidden || !shown.length) return;
    const stop = () => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      stop();
      selected = (selected + (event.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length;
      paint();
    } else if ((event.key === 'Enter' || event.key === 'Tab') && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      stop();
      pick(selected);
    } else if (event.key === 'Escape') {
      stop();
      close();
    }
  });
}

const pattern = (names) => {
  const sorted = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!sorted.length) return null;
  const escaped = sorted.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
  return new RegExp(`(^|[^\\w])@(${escaped.join('|')})(?![\\w])`, 'giu');
};

// Wraps each recorded mention in rendered text with a highlight; the reader's own name stands out more.
export function highlightMentions(element, item, you) {
  const regex = pattern(mentionsOf(item));
  if (!regex) return element;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (node.parentElement?.closest('code, pre, a, .annot-mention') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);
  for (const node of nodes) {
    regex.lastIndex = 0;
    const text = node.data;
    const parts = [];
    let last = 0;
    for (const match of text.matchAll(regex)) {
      const at = match.index + match[1].length;
      parts.push(text.slice(last, at));
      const span = document.createElement('span');
      span.className = `annot-mention${same(match[2], you) ? ' you' : ''}`;
      span.textContent = `@${match[2]}`;
      parts.push(span);
      last = at + match[2].length + 1;
    }
    if (!parts.length) continue;
    parts.push(text.slice(last));
    node.replaceWith(...parts.filter((part) => part !== ''));
  }
  return element;
}

// The same highlight for text that is already escaped HTML, as the answer threads build it.
export function highlightHtml(html, item, you, escape) {
  const regex = pattern(mentionsOf(item).map(escape));
  if (!regex) return html;
  return html.replace(regex, (_, lead, name) => `${lead}<span class="annot-mention${same(name, escape(you || '')) ? ' you' : ''}">@${name}</span>`);
}
