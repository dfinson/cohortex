// What-if slider for the line shortcode. Without this script the rendered readout
// shows the default point, which is also what print shows.
for (const fig of document.querySelectorAll('.chart-line.has-whatif')) {
  const data = JSON.parse(fig.dataset.whatif);
  const label = fig.querySelector('.whatif-input');
  const input = label.querySelector('input');
  const out = fig.querySelector('.whatif-readout');
  const marker = fig.querySelector('.line-marker');
  const last = data.x.length - 1;
  const unit = data.unit ? ` ${data.unit}` : '';
  const ceiling = data.ceiling === '' || data.ceiling == null ? null : Number(data.ceiling);
  function show(i) {
    const parts = data.series.map((s) => `${s.label} ${s.values[i]}${unit}`);
    let text = parts.join(', ');
    if (ceiling !== null) {
      const over = data.series.some((s) => Number(s.values[i]) > ceiling);
      text += `, ${over ? 'over' : 'within'} the ${String(data.ceilingLabel).toLowerCase()}`;
      fig.classList.toggle('is-over', over);
    }
    out.replaceChildren();
    const strong = document.createElement('strong');
    strong.textContent = data.x[i];
    out.append(strong, `: ${text}`);
    const x = last > 0 ? ((100 * i) / last).toFixed(2) : '0';
    marker?.setAttribute('x1', x);
    marker?.setAttribute('x2', x);
  }
  label.hidden = false;
  input.addEventListener('input', () => show(Number(input.value)));
  addEventListener('beforeprint', () => { input.value = String(data.at); show(data.at); });
  show(Number(input.value));
}