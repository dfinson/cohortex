for (const root of document.querySelectorAll('[data-scenarios]')) {
	const seg = root.querySelector('.seg');
	const buttons = [...seg.querySelectorAll('button')];
	const panels = [...root.querySelectorAll('.scn-panel')];
	const show = (slug) => {
		for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.target === slug));
		for (const p of panels) p.classList.toggle('current', p.dataset.slug === slug);
	};
	buttons.forEach((b, i) => {
		b.addEventListener('click', () => show(b.dataset.target));
		b.addEventListener('keydown', (e) => {
			const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
			if (!step) return;
			e.preventDefault();
			const next = buttons[(i + step + buttons.length) % buttons.length];
			next.focus();
			show(next.dataset.target);
		});
	});
	const fromHash = () => {
		const slug = location.hash.replace('#situation-', '');
		if (panels.some((p) => p.dataset.slug === slug)) show(slug);
	};
	window.addEventListener('hashchange', fromHash);
	seg.hidden = false;
	root.classList.add('scn-js');
	fromHash();
}
