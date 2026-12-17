// Segmented toggle for the states shortcode. Every state stays in the document;
// only the screen view hides the ones not chosen, and print shows all of them.
for (const box of document.querySelectorAll('.states')) {
  const panels = [...box.querySelectorAll(':scope > .state-panel')];
  if (panels.length < 2) continue;
  const seg = document.createElement('div');
  seg.className = 'seg';
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', box.dataset.label);
  const buttons = panels.map((panel, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = panel.getAttribute('aria-label');
    b.addEventListener('click', () => choose(i, true));
    b.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const next = (i + (e.key === 'ArrowRight' ? 1 : panels.length - 1)) % panels.length;
      choose(next, true);
      buttons[next].focus();
    });
    seg.append(b);
    return b;
  });
  function choose(i, link) {
    panels.forEach((p, k) => p.classList.toggle('current', k === i));
    buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    if (link) history.replaceState(null, '', `#${box.id}-${panels[i].dataset.state}`);
    // Mermaid sizes hidden drawings poorly, so ask it to recheck the shown one.
    dispatchEvent(new Event('resize'));
  }
  box.prepend(seg);
  box.classList.add('states-js');
  const hash = decodeURIComponent(location.hash.slice(1));
  const start = panels.findIndex((p) => hash === `${box.id}-${p.dataset.state}`);
  choose(start < 0 ? 0 : start, false);
  if (start >= 0) box.scrollIntoView();
}