for (const fig of document.querySelectorAll('[data-build]')) {
		const stage = fig.querySelector('.bd-stage');
		const controls = fig.querySelector('.anim-controls');
		const playBtn = fig.querySelector('.op-play');
		const replayBtn = fig.querySelector('.op-replay');
		const scrub = fig.querySelector('.op-scrub');
		const dots = [...fig.querySelectorAll('.op-dot')];
		const caps = [...fig.querySelectorAll('.scene-captions li')];
		const aVal = fig.querySelector('.bd-a-val');
		const amVal = fig.querySelector('.bd-am-val');
		const hVal = fig.querySelector('.bd-h-val');
		const hmVal = fig.querySelector('.bd-hm-val');
		const scenes = JSON.parse(fig.dataset.scenes || '[]');
		const end = Number(fig.dataset.end || 10);
		const scale = Number(fig.dataset.scale || 600);
		let t = end;
		let playing = false;
		let last = 0;

		const clamp = (n) => Math.max(0, Math.min(1, n));
		const sceneAt = (time) => {
			let id = scenes[0][0];
			for (const [sid, start] of scenes) if (time >= start) id = sid;
			return id;
		};
		const renderAt = (time) => {
			t = Math.max(0, Math.min(end, time));
			const id = sceneAt(t);
			// Astro climbs for four seconds, then holds where the reported stall leaves it.
			const ap = clamp(t / 4);
			const a = 0.72 * ap;
			const amMb = 581 * Math.min(1, ap * 1.1);
			// Hugo starts with its scene and completes in 1.8 seconds of animation time.
			const hp = clamp((t - 5) / 1.8);
			const hmMb = hp > 0 ? 151 * Math.min(1, hp * 1.6) : 0;
			stage.style.setProperty('--a', String(a));
			stage.style.setProperty('--am', String(amMb / scale));
			stage.style.setProperty('--h', String(hp));
			stage.style.setProperty('--hm', String(hmMb / scale));
			aVal.textContent = ap >= 1 ? 'stalled' : `${Math.round(a * 100)}%`;
			amVal.textContent = `${Math.round(amMb)} MB`;
			hVal.textContent = hp >= 1 ? '1.8 s' : hp > 0 ? `${Math.round(hp * 100)}%` : 'waiting';
			hmVal.textContent = `${Math.round(hmMb)} MB`;
			stage.dataset.scene = id;
			stage.classList.toggle('bd-stalled', ap >= 1);
			stage.classList.toggle('bd-built', hp >= 1);
			for (const li of caps) li.classList.toggle('current', li.dataset.scene === id);
			for (const d of dots) {
				if (d.dataset.scene === id) d.setAttribute('aria-current', 'step');
				else d.removeAttribute('aria-current');
			}
			scrub.value = String(Math.round(t * 10) / 10);
			scrub.style.setProperty('--fill', `${(t / end) * 100}%`);
		};
		const setPlaying = (on) => {
			playing = on;
			playBtn.textContent = on ? 'Pause' : 'Play';
			playBtn.setAttribute('aria-label', on ? 'Pause' : 'Play');
			fig.classList.toggle('is-playing', on);
		};
		const tick = (now) => {
			if (!playing) return;
			renderAt(t + (now - last) / 1000);
			last = now;
			if (t >= end) setPlaying(false);
			else requestAnimationFrame(tick);
		};
		const play = () => {
			if (t >= end) renderAt(0);
			setPlaying(true);
			last = performance.now();
			requestAnimationFrame(tick);
		};
		const pause = () => setPlaying(false);

		playBtn.addEventListener('click', () => (playing ? pause() : play()));
		replayBtn.addEventListener('click', () => {
			renderAt(0);
			play();
		});
		scrub.addEventListener('input', () => {
			pause();
			renderAt(Number(scrub.value));
		});
		dots.forEach((d, i) => {
			d.addEventListener('click', () => {
				pause();
				renderAt(scenes[i][2]);
			});
		});
		stage.addEventListener('pointerdown', pause);

		const toEnd = () => {
			pause();
			renderAt(end);
		};
		window.addEventListener('beforeprint', toEnd);
		matchMedia('print').addEventListener?.('change', (e) => e.matches && toEnd());

		controls.hidden = false;
		fig.classList.add('op-js');
		renderAt(end);
		setPlaying(false);
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!reduced && 'IntersectionObserver' in window) {
			const io = new IntersectionObserver(
				(entries) => {
					if (entries.some((e) => e.isIntersecting)) {
						io.disconnect();
						renderAt(0);
						play();
					}
				},
				{ threshold: 0.25 },
			);
			io.observe(fig);
		}
	}

