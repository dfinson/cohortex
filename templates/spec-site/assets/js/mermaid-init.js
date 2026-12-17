// Renders every ```mermaid block twice, once per theme, so the light/dark toggle
// and print switch instantly without re-rendering. Colours follow custom.css tokens.
import mermaid from 'mermaid';

const palettes = {
  dark: {
    darkMode: true, background: 'transparent',
    primaryColor: 'hsl(224, 14%, 15%)', primaryTextColor: 'hsl(224, 6%, 77%)', primaryBorderColor: 'hsl(224, 12%, 42%)',
    secondaryColor: 'hsl(224, 14%, 20%)', tertiaryColor: 'hsl(224, 14%, 12%)',
    lineColor: 'hsl(224, 12%, 60%)', textColor: 'hsl(224, 6%, 77%)',
    edgeLabelBackground: 'hsl(224, 14%, 12%)', noteBkgColor: 'hsl(224, 14%, 20%)', noteTextColor: 'hsl(224, 6%, 85%)', noteBorderColor: 'hsl(224, 12%, 42%)',
    actorBkg: 'hsl(224, 14%, 15%)', actorBorder: 'hsl(190, 70%, 62%)', actorTextColor: 'hsl(224, 20%, 94%)',
    signalColor: 'hsl(224, 6%, 77%)', signalTextColor: 'hsl(224, 20%, 94%)',
    pie1: 'hsl(190, 70%, 62%)', pie2: 'hsl(41, 82%, 63%)', pie3: 'hsl(339, 70%, 72%)', pie4: 'hsl(224, 6%, 56%)',
    pieStrokeColor: 'hsl(224, 14%, 15%)', pieOuterStrokeColor: 'hsl(224, 12%, 42%)',
    pieTitleTextColor: 'hsl(224, 20%, 94%)', pieSectionTextColor: 'hsl(224, 14%, 10%)', pieLegendTextColor: 'hsl(224, 6%, 77%)',
  },
  light: {
    darkMode: false, background: 'transparent',
    primaryColor: 'hsl(224, 30%, 98%)', primaryTextColor: 'hsl(224, 10%, 23%)', primaryBorderColor: 'hsl(224, 12%, 62%)',
    secondaryColor: 'hsl(224, 30%, 95%)', tertiaryColor: 'hsl(0, 0%, 100%)',
    lineColor: 'hsl(224, 10%, 40%)', textColor: 'hsl(224, 10%, 23%)',
    edgeLabelBackground: 'hsl(0, 0%, 100%)', noteBkgColor: 'hsl(41, 90%, 92%)', noteTextColor: 'hsl(224, 10%, 18%)', noteBorderColor: 'hsl(31, 90%, 30%)',
    actorBkg: 'hsl(224, 30%, 98%)', actorBorder: 'hsl(195, 90%, 26%)', actorTextColor: 'hsl(224, 10%, 10%)',
    signalColor: 'hsl(224, 10%, 30%)', signalTextColor: 'hsl(224, 10%, 10%)',
    pie1: 'hsl(195, 90%, 26%)', pie2: 'hsl(31, 90%, 30%)', pie3: 'hsl(339, 75%, 36%)', pie4: 'hsl(224, 6%, 56%)',
    pieStrokeColor: 'hsl(0, 0%, 100%)', pieOuterStrokeColor: 'hsl(224, 12%, 62%)',
    pieTitleTextColor: 'hsl(224, 10%, 10%)', pieSectionTextColor: 'hsl(0, 0%, 100%)', pieLegendTextColor: 'hsl(224, 10%, 23%)',
  },
};

// A diagram wider than its frame keeps its scroll inside the frame and offers the
// whole drawing, in the current theme, in a dialog on the same page. Hosts such as
// embedded browser panels block new windows, so nothing here depends on one.
let fullDialog;
function fullSizeDialog() {
  if (fullDialog) return fullDialog;
  fullDialog = document.createElement('dialog');
  fullDialog.className = 'mermaid-full';
  fullDialog.setAttribute('aria-label', 'Diagram at full size');
  fullDialog.innerHTML = '<div class="mermaid-full-bar"><span class="mermaid-full-title"></span>'
    + '<button type="button" class="mermaid-full-close">Close</button></div>'
    + '<div class="mermaid-full-body" tabindex="0" role="region" aria-label="Diagram, scrolls in both directions"></div>';
  fullDialog.querySelector('.mermaid-full-close').addEventListener('click', () => fullDialog.close());
  fullDialog.addEventListener('click', (e) => { if (e.target === fullDialog) fullDialog.close(); });
  fullDialog.addEventListener('close', () => {
    fullDialog.querySelector('.mermaid-full-body').replaceChildren();
    fullDialog.opener?.focus();
  });
  document.body.append(fullDialog);
  return fullDialog;
}
function addFullSizeLink(fig) {
  const shown = () => [...fig.querySelectorAll('.mermaid-svg')].find((b) => b.offsetParent !== null);
  const width = () => shown()?.querySelector('svg')?.viewBox?.baseVal?.width || 0;
  const link = document.createElement('button');
  link.type = 'button';
  link.className = 'mermaid-open';
  link.textContent = 'Open full size';
  link.setAttribute('aria-haspopup', 'dialog');
  link.addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    const source = fig.querySelector(`.mermaid-svg.mermaid-wide.mermaid-${theme} svg`) || shown()?.querySelector('svg');
    if (!source) return;
    // The copy gets its own ids, so its styles and arrow markers do not point at
    // the original, which may be hidden at this screen width.
    const id = source.id;
    const markup = id ? source.outerHTML.replace(new RegExp(`${id}(?![0-9])`, 'g'), `${id}-full`) : source.outerHTML;
    const dialog = fullSizeDialog();
    const body = dialog.querySelector('.mermaid-full-body');
    body.innerHTML = markup;
    const copy = body.querySelector('svg');
    // Some diagram types also emit ids without the diagram prefix (sequence actors).
    const loose = [...body.querySelectorAll('[id]')].map((el) => el.id).filter((v) => !v.endsWith('-full') && !v.startsWith(`${id}-full`));
    if (loose.length) {
      const rename = new Map(loose.map((v) => [v, `${v}-full`]));
      body.querySelectorAll('[id]').forEach((el) => { if (rename.has(el.id)) el.id = rename.get(el.id); });
      body.querySelectorAll('*').forEach((el) => [...el.attributes].forEach((a) => {
        const v = a.value.replace(/#([\w:.-]+)/g, (m, ref) => (rename.has(ref) ? `#${rename.get(ref)}` : m));
        if (v !== a.value) a.value = v;
      }));
    }
    const w = copy?.viewBox?.baseVal?.width;
    if (copy && w) { copy.style.width = `${Math.round(w)}px`; copy.style.maxWidth = 'none'; copy.style.height = 'auto'; }
    dialog.querySelector('.mermaid-full-title').textContent = fig.querySelector('figcaption')?.textContent?.trim() || 'Diagram';
    dialog.opener = link;
    dialog.showModal();
    body.focus();
  });
  const update = () => { const w = width(); link.hidden = !w || w <= fig.clientWidth + 1; };
  fig.insertBefore(link, fig.querySelector('figcaption'));
  update();
  window.addEventListener('resize', update);
}

// Change classes for before-and-after and mapping figures. A flowchart that uses
// :::added, :::removed, :::changed or :::excluded (or `class A removed`) without its
// own classDef gets these, in the theme being drawn. Labels still say what changed;
// the styling only reinforces them.
const changeClasses = {
  dark: {
    added: 'stroke:hsl(190, 70%, 62%),stroke-width:2.5px',
    changed: 'stroke:hsl(41, 82%, 63%),stroke-width:2.5px',
    removed: 'stroke:hsl(339, 70%, 72%),stroke-dasharray:6 4,opacity:0.6',
    excluded: 'fill:transparent,stroke:hsl(224, 6%, 46%),stroke-dasharray:3 3,color:hsl(224, 6%, 56%)',
  },
  light: {
    added: 'stroke:hsl(195, 90%, 26%),stroke-width:2.5px',
    changed: 'stroke:hsl(31, 90%, 30%),stroke-width:2.5px',
    removed: 'stroke:hsl(339, 75%, 36%),stroke-dasharray:6 4,opacity:0.6',
    excluded: 'fill:transparent,stroke:hsl(224, 6%, 62%),stroke-dasharray:3 3,color:hsl(224, 6%, 46%)',
  },
};
function withChangeClasses(code, theme) {
  if (!/^\s*(flowchart|graph)\b/m.test(code)) return code;
  const extra = Object.entries(changeClasses[theme])
    .filter(([name]) => new RegExp(`:::${name}\\b|^\\s*class\\s+\\S+\\s+${name}\\b`, 'm').test(code)
      && !new RegExp(`^\\s*classDef\\s+${name}\\b`, 'm').test(code))
    .map(([name, style]) => `  classDef ${name} ${style}`);
  return extra.length ? `${code.replace(/\s*$/, '')}\n${extra.join('\n')}\n` : code;
}
let n = 0;
async function renderAll() {
  const figs = [...document.querySelectorAll('figure.mermaid-fig:not(.is-rendered)')];
  for (const fig of figs) {
    const src = fig.querySelector('.mermaid-src')?.textContent || '';
    // Every flowchart also gets a packed top-down drawing for narrow screens, so a
    // chain of boxes stacks instead of showing one box of a wide strip.
    const sideways = /^\s*(flowchart|graph)\s+(LR|RL)\b/m;
    const layouts = [['wide', src]];
    if (/^\s*(flowchart|graph)\b/m.test(src)) {
      layouts.push(['narrow', src.replace(sideways, '$1 TB')]);
      fig.classList.add('has-narrow');
    }
    try {
      for (const [layout, code] of layouts) for (const theme of ['dark', 'light']) {
        mermaid.initialize({
          startOnLoad: false, theme: 'base', securityLevel: 'strict',
          fontFamily: 'var(--__sl-font, system-ui, sans-serif)', themeVariables: { ...palettes[theme], fontSize: layout === 'narrow' ? '13px' : '15px' },
          sequence: { width: 120, actorMargin: 36, boxMargin: 8, mirrorActors: false },
          // The phone drawing wraps labels and packs nodes so it fits a 320 px frame.
          flowchart: layout === 'narrow'
            ? { wrappingWidth: 84, nodeSpacing: 10, rankSpacing: 36, padding: 6, diagramPadding: 4 }
            : { wrappingWidth: 200 },
        });
        const { svg } = await mermaid.render(`mmd-${++n}`, withChangeClasses(code, theme));
        const box = document.createElement('div');
        box.className = `mermaid-svg mermaid-${theme} mermaid-${layout}`;
        box.innerHTML = svg;
        const vb = box.querySelector('svg')?.viewBox?.baseVal;
        if (vb?.width) box.style.setProperty('--mmd-w', Math.round(vb.width) + 'px');
        box.tabIndex = 0; box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Diagram, scrolls sideways on narrow screens');
        fig.insertBefore(box, fig.querySelector('figcaption'));
      }
      addFullSizeLink(fig);
      fig.classList.add('is-rendered');
    } catch (err) {
      fig.classList.add('is-failed');
      console.error('Mermaid could not render this diagram', err);
    }
  }
}
renderAll();
