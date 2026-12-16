// Share control for the owner. Served only from the owner port (the review port plus one, on 127.0.0.1).
// It mounts itself in the Starlight header and carries its own styles, so a site needs only the
// share-slot element and this script.
(function () {
	var slot = document.querySelector('.share-slot');
	if (!slot) return;
	var origin = slot.getAttribute('data-share-origin');
	if (location.origin !== origin) return;
	var uid = 0;

	function el(tag, attrs, text) {
		var node = document.createElement(tag);
		for (var key in attrs || {}) {
			if (key === 'class') node.className = attrs[key];
			else node.setAttribute(key, attrs[key]);
		}
		if (text) node.textContent = text;
		return node;
	}
	function id(name) {
		uid += 1;
		return 'share-' + name + '-' + uid;
	}

	var css = [
		'.share-ui{--share-fg:var(--sl-color-white,#fff);--share-muted:var(--sl-color-gray-2,#c0c2c7);--share-border:var(--sl-color-gray-5,#353841);--share-surface:var(--sl-color-bg-nav,#23262f);--share-field:var(--sl-color-bg,#17181c);--share-accent:var(--sl-color-text-accent,#c0d3ff);--share-on-accent:var(--sl-color-black,#17181c);--share-focus:var(--spec-focus,var(--sl-color-text-accent,#c0d3ff));--share-radius:0.5rem;font-family:var(--sl-font,system-ui,sans-serif);color-scheme:dark}',
		':root[data-theme="light"] .share-ui{color-scheme:light}',
		'.share-ui[hidden],.share-ui [hidden]{display:none!important}',
		'.share-ui.share-slot{position:relative;display:inline-flex;flex-wrap:nowrap;align-items:center;gap:0.5rem;margin-inline-start:auto;flex:none;font-size:var(--sl-text-sm,0.875rem);line-height:1.2}',
		'.share-ui.share-slot:empty{display:none}',
		'.share-ui .share-btn,.share-ui .share-copy,.share-ui .share-action{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:0.4rem;min-height:2.25rem;padding:0.4rem 0.85rem;border:1px solid var(--share-border);border-radius:var(--share-radius);background:transparent;color:var(--share-muted);font:inherit;font-size:var(--sl-text-sm,0.875rem);font-weight:500;line-height:1.2;white-space:nowrap;cursor:pointer;transition:color .15s ease,border-color .15s ease,background-color .15s ease}',
		'.share-ui .share-btn svg,.share-ui .share-copy svg{width:1em;height:1em;flex:none}',
		'.share-ui .share-btn:hover,.share-ui .share-copy:hover,.share-ui .share-action:hover{color:var(--share-fg);border-color:var(--share-muted)}',
		'.share-ui .share-btn:focus-visible,.share-ui .share-copy:focus-visible,.share-ui .share-action:focus-visible,.share-ui .share-live a:focus-visible,.share-ui .share-field select:focus-visible,.share-ui .share-field input:focus-visible{outline:2px solid var(--share-focus);outline-offset:2px}',
		'.share-ui .share-btn[aria-disabled="true"]{opacity:0.55;cursor:not-allowed;color:var(--share-muted);border-color:var(--share-border)}',
		'.share-ui .share-btn.is-live{color:var(--share-fg)}',
		'.share-ui .share-reason{display:none;position:absolute;inset-block-start:calc(100% + 0.4rem);inset-inline-end:0;z-index:20;width:max-content;max-width:min(20rem,calc(100vw - 2rem));white-space:normal;padding:0.5rem 0.75rem;border:1px solid var(--share-border);border-radius:var(--share-radius);background:var(--share-surface);color:var(--share-fg);box-shadow:0 8px 24px rgb(0 0 0 / 0.3);line-height:1.45}',
		'.share-ui .share-reason.is-open:not(:empty){display:block}',
		'.share-ui .share-reason code{padding:0.05rem 0.3rem;border-radius:0.25rem;background:var(--share-field);font-family:var(--sl-font-mono,ui-monospace,monospace);font-size:0.92em;white-space:nowrap}',
		'.share-ui .share-btn.is-unavailable{color:var(--share-muted)}',
		'.share-ui .share-reason.is-error{color:var(--spec-remove,#ff8a8a)}',
		'.share-ui .share-btn,.share-ui .share-copy{flex:none}',
		'.share-ui .share-live{display:inline-flex;flex-wrap:nowrap;align-items:center;gap:0.5rem;min-width:0}',
		'.share-ui .share-live a{min-width:0;max-width:16rem;margin:0;overflow:hidden;overflow-wrap:normal;text-overflow:ellipsis;white-space:nowrap;color:var(--share-accent);text-decoration:underline;text-underline-offset:2px;border-radius:0.25rem}',
		'.share-ui .share-live a svg{display:none;width:1.1em;height:1.1em}',
		'@media (max-width:50rem){.share-ui.share-slot,.share-ui .share-live{gap:0.25rem}.share-ui .share-btn .share-label-text,.share-ui .share-copy .share-label-text,.share-ui .share-live a .share-label-text{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}.share-ui .share-btn,.share-ui .share-copy{padding-inline:0.5rem}.share-ui .share-live a{display:inline-flex;flex:none;max-width:none;padding:0.35rem}.share-ui .share-live a svg{display:block}.share-ui .share-reason{position:fixed;inset-inline:1rem;inset-block-start:calc(var(--sl-nav-height,3.5rem) + 0.4rem);width:auto;max-width:none}}',
		'.share-ui.share-dialog{box-sizing:border-box;width:min(28rem,calc(100vw - 2rem));max-width:none;margin:auto;padding:0;border:1px solid var(--share-border);border-radius:0.75rem;background:var(--share-surface);color:var(--sl-color-gray-1,var(--share-fg));box-shadow:0 20px 50px rgb(0 0 0 / 0.45)}',
		'.share-ui.share-dialog::backdrop{background:var(--sl-color-backdrop-overlay,rgb(0 0 0 / 0.55))}',
		'.share-ui .share-form{display:grid;gap:1rem;margin:0;padding:1.25rem 1.25rem 1rem}',
		'.share-ui .share-title{margin:0;font-size:var(--sl-text-lg,1.125rem);font-weight:600;line-height:1.3;color:var(--share-fg)}',
		'.share-ui .share-field{display:grid;gap:0.35rem;margin:0}',
		'.share-ui .share-field label{display:block;margin:0;font-size:var(--sl-text-sm,0.875rem);font-weight:600;color:var(--share-fg)}',
		'.share-ui .share-field select,.share-ui .share-field input{box-sizing:border-box;display:block;width:100%;min-height:2.5rem;margin:0;padding:0.45rem 0.65rem;border:1px solid var(--share-border);border-radius:var(--share-radius);background:var(--share-field);color:var(--share-fg);font:inherit;font-size:var(--sl-text-sm,0.875rem)}',
		'.share-ui .share-field select:hover,.share-ui .share-field input:hover{border-color:var(--share-muted)}',
		'.share-ui .share-hint,.share-ui .share-note{margin:0;font-size:var(--sl-text-xs,0.8125rem);line-height:1.5;color:var(--share-muted);overflow-wrap:anywhere}',
		'.share-ui .share-error{margin:0;padding:0.5rem 0.75rem;border-radius:var(--share-radius);border:1px solid currentColor;font-size:var(--sl-text-sm,0.875rem);color:var(--spec-remove,#ff8a8a)}',
		'.share-ui .share-error:empty{display:none}',
		'.share-ui .share-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:0.5rem;margin:0;padding-top:0.25rem}',
		'.share-ui .share-action.share-primary{background:var(--share-accent);border-color:var(--share-accent);color:var(--share-on-accent);font-weight:600}',
		'.share-ui .share-action.share-primary:hover{color:var(--share-on-accent);border-color:var(--share-accent);filter:brightness(1.08)}',
		'.share-ui .approve-btn.is-approved{color:var(--share-fg);border-color:var(--share-muted);cursor:default}',
		'@media print{.share-ui{display:none!important}}'
	].join('\n');
	if (!document.getElementById('share-ui-style')) {
		var style = el('style', { id: 'share-ui-style' });
		style.textContent = css;
		document.head.appendChild(style);
	}

	// Mount at the end of the header's middle column, beside the theme control.
	var headerMiddle = document.querySelector('header .header > .title-wrapper + div');
	if (headerMiddle) headerMiddle.appendChild(slot);
	slot.classList.remove('review-ui');
	slot.classList.add('share-ui');
	slot.hidden = true;

	var reasonId = id('reason');
	var button = el('button', { type: 'button', class: 'share-btn', 'aria-haspopup': 'dialog' });
	var svgOpen = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">';
	var shareIcon = svgOpen + '<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/></svg>';
	var stopIcon = svgOpen + '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6"/><path d="M15 9l-6 6"/></svg>';
	var copyIcon = svgOpen + '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
	var linkIcon = svgOpen + '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
	var copiedIcon = svgOpen + '<path d="M20 6L9 17l-5-5"/></svg>';
	var copyFailedIcon = svgOpen + '<circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16h.01"/></svg>';
	button.innerHTML = shareIcon;
	var label = el('span', { class: 'share-label-text' }, 'Share');
	button.appendChild(label);
	var reason = el('span', { class: 'share-reason', id: reasonId, role: 'status' });
	slot.appendChild(button);
	slot.appendChild(reason);

	var titleId = id('title');
	var audienceId = id('audience');
	var hoursId = id('hours');
	var hoursHintId = id('hours-hint');
	var noteId = id('note');
	var dialog = el('dialog', { class: 'share-ui share-dialog', 'aria-labelledby': titleId, 'aria-describedby': noteId });
	var form = el('form', { method: 'dialog', class: 'share-form' });
	form.appendChild(el('h2', { class: 'share-title', id: titleId }, 'Share this draft'));

	var audienceField = el('div', { class: 'share-field' });
	audienceField.appendChild(el('label', { for: audienceId }, 'Who can open the link'));
	var audience = el('select', { id: audienceId, name: 'audience' });
	var tenant = el('option', { value: 'tenant' }, 'People signed in to your organization');
	tenant.selected = true;
	audience.appendChild(tenant);
	audience.appendChild(el('option', { value: 'anonymous' }, 'Anyone with the link'));
	audienceField.appendChild(audience);
	form.appendChild(audienceField);

	var hoursField = el('div', { class: 'share-field' });
	hoursField.appendChild(el('label', { for: hoursId }, 'Link expires after (hours)'));
	var hours = el('input', {
		id: hoursId,
		name: 'hours',
		type: 'number',
		min: '1',
		max: '72',
		step: '1',
		value: '8',
		inputmode: 'numeric',
		required: '',
		'aria-describedby': hoursHintId
	});
	hoursField.appendChild(hours);
	hoursField.appendChild(el('p', { class: 'share-hint', id: hoursHintId }, 'From 1 to 72 hours.'));
	form.appendChild(hoursField);

	form.appendChild(
		el(
			'p',
			{ class: 'share-note', id: noteId },
			'The agent opens the link after you confirm here, and asks you again in conversation before any link that needs no sign-in.'
		)
	);
	var error = el('p', { class: 'share-error', role: 'alert' });
	form.appendChild(error);

	var actions = el('div', { class: 'share-actions' });
	actions.appendChild(el('button', { type: 'submit', value: 'cancel', formnovalidate: '', class: 'share-action' }, 'Cancel'));
	actions.appendChild(el('button', { type: 'submit', value: 'confirm', class: 'share-action share-primary' }, 'Request link'));
	form.appendChild(actions);
	dialog.appendChild(form);
	document.body.appendChild(dialog);

	var live = el('span', { class: 'share-live', hidden: '' });
	var link = el('a', { target: '_blank', rel: 'noopener' });
	var linkText = el('span', { class: 'share-label-text' });
	link.innerHTML = linkIcon;
	link.appendChild(linkText);
	var copy = el('button', { type: 'button', class: 'share-copy' });
	var copyLabel = el('span', { class: 'share-label-text' });
	function setCopy(icon, text) {
		copy.innerHTML = icon;
		copyLabel.textContent = text;
		copy.appendChild(copyLabel);
	}
	setCopy(copyIcon, 'Copy link');
	live.appendChild(link);
	live.appendChild(copy);
	slot.insertBefore(live, button);

	// Approve: approves exactly the revision this page was loaded with, never a newer one.
	var approveReasonId = id('approve-reason');
	var approveBtn = el('button', { type: 'button', class: 'share-btn approve-btn', 'aria-haspopup': 'dialog', hidden: '' });
	var approveIcon = svgOpen + '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/></svg>';
	approveBtn.innerHTML = approveIcon;
	var approveLabel = el('span', { class: 'share-label-text' });
	approveBtn.appendChild(approveLabel);
	var approveReason = el('span', { class: 'share-reason is-error', id: approveReasonId, role: 'alert' });
	slot.insertBefore(approveBtn, live);
	slot.appendChild(approveReason);

	var approveTitleId = id('approve-title');
	var approveNoteId = id('approve-note');
	var approveDialog = el('dialog', { class: 'share-ui share-dialog', 'aria-labelledby': approveTitleId, 'aria-describedby': approveNoteId });
	var approveForm = el('form', { method: 'dialog', class: 'share-form' });
	var approveTitle = el('h2', { class: 'share-title', id: approveTitleId });
	approveForm.appendChild(approveTitle);
	approveForm.appendChild(
		el(
			'p',
			{ class: 'share-note', id: approveNoteId },
			'__SPEC_APPROVERS__ will treat this as your approval of exactly the revision on this page. Comments stay feedback.'
		)
	);
	var approveActions = el('div', { class: 'share-actions' });
	approveActions.appendChild(el('button', { type: 'submit', value: 'cancel', class: 'share-action' }, 'Cancel'));
	approveActions.appendChild(el('button', { type: 'submit', value: 'confirm', class: 'share-action share-primary' }, 'Approve'));
	approveForm.appendChild(approveActions);
	approveDialog.appendChild(approveForm);
	document.body.appendChild(approveDialog);

	var pageRevision = null;
	var approveOpen = false;
	function revisionName() {
		var label = (pageRevision && pageRevision.displayRevision) || 'this revision';
		return label.charAt(0).toLowerCase() + label.slice(1);
	}
	function showApproveReason(text) {
		approveReason.textContent = text || '';
		approveOpen = !!text;
		approveReason.classList.toggle('is-open', approveOpen);
		if (approveOpen) showReason(false);
	}
	function approvedEntry() {
		var list = state.approvals || [];
		for (var i = 0; i < list.length; i++) if (pageRevision && list[i].version === pageRevision.version) return list[i];
		return null;
	}
	function renderApprove() {
		if (!pageRevision && state.revision && state.revision.version) pageRevision = state.revision;
		approveBtn.hidden = !pageRevision || state.kind === 'code-review' || state.kind === 'creative-brief';
		if (approveBtn.hidden) return;
		var approved = !!approvedEntry();
		approveBtn.classList.toggle('is-approved', approved);
		approveLabel.textContent = (approved ? 'Approved ' : 'Approve ') + revisionName();
		approveBtn.setAttribute('aria-haspopup', approved ? 'false' : 'dialog');
		approveBtn.title = approved ? 'You approved this revision' : 'Approve this revision for delivery';
		if (approveOpen) approveBtn.setAttribute('aria-describedby', approveReasonId);
		else approveBtn.removeAttribute('aria-describedby');
	}

	// An approved revision needs no second confirmation, but the click still asks the server,
	// so a page left open while the specification changed shows the refusal instead of nothing.
	approveBtn.addEventListener('click', function () {
		showApproveReason('');
		if (!pageRevision) return;
		if (approvedEntry()) {
			sendApproval();
			return;
		}
		var name = revisionName();
		approveTitle.textContent = 'Approve ' + name + ' for delivery?';
		approveDialog.returnValue = '';
		approveDialog.showModal();
	});

	approveDialog.addEventListener('close', function () {
		if (approveDialog.returnValue !== 'confirm') {
			approveBtn.focus();
			return;
		}
		approveDialog.returnValue = '';
		sendApproval();
	});

	function sendApproval() {
		var reviewer = '';
		try {
			reviewer = localStorage.getItem('spec-review-name') || '';
		} catch (e) {}
		fetch(origin + '/approve', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ version: pageRevision.version, displayRevision: pageRevision.displayRevision, name: reviewer })
		})
			.then(function (r) {
				return r.json().then(function (j) {
					if (!r.ok) throw new Error(j.error || 'Not approved.');
					return j;
				});
			})
			.then(function () {
				approveBtn.focus();
				return refresh();
			})
			.catch(function (e) {
				showApproveReason(e.message);
				approveBtn.focus();
			});
	}

	var state = { available: false, share: null, reason: '' };
	var notice = '';
	var copyTimer = 0;
	var reasonOpen = false;

	// Backticks in a server message mark a command; show it as code without parsing HTML.
	function setReason(text) {
		reason.textContent = '';
		text.split('`').forEach(function (part, index) {
			if (!part) return;
			reason.appendChild(index % 2 ? el('code', {}, part) : document.createTextNode(part));
		});
		reason.setAttribute('data-text', text);
	}
	function showReason(open) {
		reasonOpen = open;
		reason.classList.toggle('is-open', open);
		button.setAttribute('aria-expanded', String(open));
	}

	function render() {
		var share = state.share || {};
		var isLive = share.state === 'live' && !!share.url;
		var busy = share.state === 'requested' || share.state === 'stopping';
		live.hidden = !isLive;
		if (isLive && link.getAttribute('href') !== share.url) {
			link.href = share.url;
			linkText.textContent = share.url;
			link.title = share.url;
		}
		var text = notice;
		if (!text && !state.available) text = state.reason || 'Sharing is unavailable.';
		else if (!text && share.state === 'requested') text = 'Waiting for the agent to open the link.';
		else if (!text && share.state === 'stopping') text = 'Waiting for the agent to close the link.';
		// Rewrite only on change so the polled status region is not re-announced.
		if (reason.getAttribute('data-text') !== text) setReason(text);
		if (!text && reasonOpen) showReason(false);
		reason.classList.toggle('is-error', !!notice);
		button.classList.toggle('is-unavailable', !state.available && !isLive);
		var disabled = busy;
		if (disabled) button.setAttribute('aria-disabled', 'true');
		else button.removeAttribute('aria-disabled');
		if (text) button.setAttribute('aria-describedby', reasonId);
		else button.removeAttribute('aria-describedby');
		if (button.classList.contains('is-live') !== isLive) {
			button.firstChild.outerHTML = isLive ? stopIcon : shareIcon;
			button.classList.toggle('is-live', isLive);
		}
		label.textContent = isLive ? 'Stop sharing' : 'Share';
		button.setAttribute('aria-haspopup', isLive ? 'false' : 'dialog');
		button.title = isLive ? 'Close the shared link' : 'Share this draft through a dev tunnel';
		renderApprove();
	}

	function refresh() {
		return fetch(origin + '/status', { cache: 'no-store' })
			.then(function (r) {
				return r.json();
			})
			.then(function (j) {
				state = j;
				slot.hidden = false;
				render();
			})
			.catch(function () {
				slot.hidden = true;
			});
	}

	function post(body) {
		return fetch(origin + '/request', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body)
		}).then(function (r) {
			return r.json().then(function (j) {
				if (!r.ok) throw new Error(j.error || 'Request failed.');
				return j;
			});
		});
	}

	function openDialog(message) {
		error.textContent = message || '';
		dialog.returnValue = '';
		dialog.showModal();
		audience.focus();
	}

	button.addEventListener('click', function () {
		if (button.getAttribute('aria-disabled') === 'true') return showReason(!reasonOpen);
		notice = '';
		var share = state.share || {};
		if (!state.available && share.state !== 'live') {
			render();
			return showReason(!reasonOpen);
		}
		showReason(false);
		if (share.state === 'live') {
			post({ action: 'stop' })
				.then(refresh)
				.catch(function (e) {
					notice = e.message;
					render();
					showReason(true);
				});
			return;
		}
		openDialog('');
	});

	dialog.addEventListener('close', function () {
		if (dialog.returnValue !== 'confirm') {
			button.focus();
			return;
		}
		dialog.returnValue = '';
		var body = { action: 'share', audience: audience.value, hours: Number(hours.value) };
		post(body)
			.then(function () {
				button.focus();
				return refresh();
			})
			.catch(function (e) {
				openDialog(e.message);
			});
	});

	copy.addEventListener('click', function () {
		var done = function (icon, text) {
			setCopy(icon, text);
			clearTimeout(copyTimer);
			copyTimer = setTimeout(function () {
				setCopy(copyIcon, 'Copy link');
			}, 2000);
		};
		if (!navigator.clipboard) return done(copyFailedIcon, 'Copy failed');
		navigator.clipboard.writeText(link.href).then(
			function () {
				done(copiedIcon, 'Copied');
			},
			function () {
				done(copyFailedIcon, 'Copy failed');
			}
		);
	});

	document.addEventListener('click', function (event) {
		if (reasonOpen && !slot.contains(event.target)) showReason(false);
		if (approveOpen && !slot.contains(event.target)) showApproveReason('');
	});
	document.addEventListener('keydown', function (event) {
		if (event.key === 'Escape' && approveOpen) {
			showApproveReason('');
			approveBtn.focus();
		}
		if (event.key === 'Escape' && reasonOpen) {
			showReason(false);
			button.focus();
		}
	});

	// Include and Post on a code-review site. Drawn only on the owner's own copy (this script's origin) and only
	// when the page has finding cards, so the review port and any shared link never show them.
	var findingCards = document.querySelectorAll('.finding-card[data-finding]');
	if (location.origin === origin && findingCards.length) setupPosting(findingCards);

	function setupPosting(cards) {
		var postingCss = [
			'.finding-include{display:inline-flex;align-items:center;gap:0.4rem;margin-inline-start:auto;padding:0.2rem 0.6rem;border:1px solid var(--sl-color-gray-5,#353841);border-radius:999px;font-size:var(--sl-text-xs,0.8125rem);font-weight:600;color:var(--sl-color-white,#fff);cursor:pointer;user-select:none}',
			'.finding-include input{width:1rem;height:1rem;margin:0;accent-color:var(--sl-color-text-accent,#c0d3ff);cursor:pointer}',
			'.finding-include:has(input:checked){border-color:var(--sl-color-text-accent,#c0d3ff);color:var(--sl-color-text-accent,#c0d3ff)}',
			'.finding-include:has(input:focus-visible){outline:2px solid var(--spec-focus,var(--sl-color-text-accent,#c0d3ff));outline-offset:2px}',
			'.posting-status{margin:1rem 0 0;padding:0.6rem 0.85rem;border:1px solid var(--sl-color-gray-5,#353841);border-radius:0.5rem;font-size:var(--sl-text-sm,0.875rem);overflow-wrap:anywhere}',
			'.posting-status.is-bad{border-color:var(--spec-remove,#ff8a8a)}',
			'.share-ui.share-dialog.post-dialog{width:min(44rem,calc(100vw - 2rem));max-height:calc(100dvh - 2rem)}',
			'.share-ui .post-list{display:grid;gap:0.75rem;margin:0;padding:0;list-style:none}',
			'.share-ui .post-entry{display:grid;gap:0.35rem;margin:0;padding:0.75rem;border:1px solid var(--share-border);border-radius:var(--share-radius);background:var(--share-field)}',
			'.share-ui .post-entry-title{margin:0;font-weight:600;color:var(--share-fg);overflow-wrap:anywhere}',
			'.share-ui .post-entry-line{margin:0;font-family:var(--sl-font-mono,ui-monospace,monospace);font-size:var(--sl-text-xs,0.8125rem);color:var(--share-muted);overflow-wrap:anywhere}',
			'.share-ui .post-entry-comment{margin:0;padding:0;background:none;border:0;white-space:pre-wrap;overflow-wrap:anywhere;font-family:inherit;font-size:var(--sl-text-sm,0.875rem);line-height:1.5;color:var(--share-fg)}',
			'.share-ui .post-event{display:flex;flex-wrap:wrap;gap:0.5rem 1.25rem;margin:0;padding:0;border:0}',
			'.share-ui .post-event legend{margin:0 0 0.35rem;padding:0;font-size:var(--sl-text-sm,0.875rem);font-weight:600;color:var(--share-fg)}',
			'.share-ui .post-event label{display:inline-flex;align-items:center;gap:0.4rem;margin:0;font-size:var(--sl-text-sm,0.875rem);font-weight:400;color:var(--share-fg);overflow-wrap:normal;cursor:pointer}',
			'.share-ui .post-event input{flex:none;width:auto;margin:0;accent-color:var(--share-accent)}',
			'.share-ui .post-event input:focus-visible{outline:2px solid var(--share-focus);outline-offset:2px}',
			'.share-ui .post-head{margin:0;font-size:var(--sl-text-sm,0.875rem);line-height:1.5;color:var(--share-fg)}',
			'@media print{.finding-include,.posting-status{display:none!important}}'
		].join('\n');
		var postingStyle = el('style', { id: 'posting-ui-style' });
		postingStyle.textContent = postingCss;
		document.head.appendChild(postingStyle);

		var record = document.getElementById('review-record');
		var headText = (record && record.getAttribute('data-head-text')) || 'The head on GitHub matches the reviewed head.';
		var included = {};
		var postingStatus = null;
		var pollTimer = 0;
		var toggles = [];

		function cardSha(card) {
			return card.getAttribute('data-body-sha256') || '';
		}
		function isIncluded(card) {
			var entry = included[card.getAttribute('data-finding')];
			return !!entry && entry.included === true && entry.bodySha256 === cardSha(card);
		}

		// Posted and stale findings are not offered: a stale one needs another review before it can be posted.
		Array.prototype.forEach.call(cards, function (card) {
			var state = card.getAttribute('data-state');
			if (state === 'posted' || state === 'held') return;
			var toggle = el('label', { class: 'finding-include' });
			var box = el('input', { type: 'checkbox' });
			toggle.appendChild(box);
			toggle.appendChild(el('span', {}, 'Include'));
			var chips = card.querySelector('.finding-chips');
			(chips || card).appendChild(toggle);
			toggles.push({ card: card, box: box });
			box.addEventListener('change', function () {
				var want = box.checked;
				box.disabled = true;
				fetch(origin + '/include', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ id: card.getAttribute('data-finding'), included: want, bodySha256: cardSha(card) })
				})
					.then(function (r) {
						return r.json().then(function (j) {
							if (!r.ok) throw new Error(j.error || 'Not saved.');
							return j;
						});
					})
					.then(function (j) {
						included = j.included || {};
						renderPosting();
					})
					.catch(function (e) {
						box.checked = !want;
						showStatus('Include was not saved. ' + e.message, true);
					})
					.then(function () {
						box.disabled = false;
					});
			});
		});

		var postBtn = el('button', { type: 'button', class: 'share-btn post-btn', 'aria-haspopup': 'dialog' });
		postBtn.innerHTML = svgOpen + '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>';
		var postLabel = el('span', { class: 'share-label-text' }, 'Post');
		postBtn.appendChild(postLabel);
		slot.insertBefore(postBtn, slot.firstChild);

		var statusBox = el('p', { class: 'posting-status', role: 'status', hidden: '' });
		var tabs = document.querySelector('.review-tabs');
		if (tabs) tabs.insertAdjacentElement('afterend', statusBox);
		else {
			var main = document.querySelector('main') || document.body;
			main.insertBefore(statusBox, main.firstChild);
		}
		function showStatus(text, bad) {
			statusBox.textContent = text || '';
			statusBox.hidden = !text;
			statusBox.classList.toggle('is-bad', !!bad);
		}

		var postTitleId = id('post-title');
		var postDialog = el('dialog', { class: 'share-ui share-dialog post-dialog', 'aria-labelledby': postTitleId });
		var postForm = el('form', { method: 'dialog', class: 'share-form' });
		var postTitle = el('h2', { class: 'share-title', id: postTitleId });
		postForm.appendChild(postTitle);
		var postList = el('ul', { class: 'post-list' });
		postForm.appendChild(postList);
		var eventField = el('fieldset', { class: 'post-event' });
		eventField.appendChild(el('legend', {}, 'Post as'));
		[
			['COMMENT', 'Comment'],
			['REQUEST_CHANGES', 'Request changes']
		].forEach(function (pair, index) {
			var radioLabel = el('label');
			var radio = el('input', { type: 'radio', name: 'event', value: pair[0] });
			if (index === 0) radio.checked = true;
			radioLabel.appendChild(radio);
			radioLabel.appendChild(document.createTextNode(pair[1]));
			eventField.appendChild(radioLabel);
		});
		postForm.appendChild(eventField);
		postForm.appendChild(el('p', { class: 'post-head' }, headText));
		var postError = el('p', { class: 'share-error', role: 'alert' });
		postForm.appendChild(postError);
		var postActions = el('div', { class: 'share-actions' });
		postActions.appendChild(el('button', { type: 'submit', value: 'cancel', formnovalidate: '', class: 'share-action' }, 'Cancel'));
		postActions.appendChild(el('button', { type: 'submit', value: 'confirm', class: 'share-action share-primary' }, 'Ask agent to post'));
		postForm.appendChild(postActions);
		postDialog.appendChild(postForm);
		document.body.appendChild(postDialog);

		// Every postable finding in the record, so one Post covers what is included on every tab.
		var allFindings = [];
		var findingsNode = document.getElementById('review-findings');
		try {
			allFindings = JSON.parse((findingsNode && findingsNode.textContent) || '[]');
		} catch (e) {
			allFindings = [];
		}
		if (!allFindings.length) {
			allFindings = Array.prototype.map.call(cards, function (card) {
				var title = card.querySelector('.finding-title');
				var comment = card.querySelector('.finding-comment');
				return {
					id: card.getAttribute('data-finding'),
					title: title ? title.textContent : '',
					line: lineText(card),
					comment: comment ? comment.textContent : '',
					bodySha256: cardSha(card),
					state: card.getAttribute('data-state')
				};
			});
		}
		allFindings = allFindings.filter(function (f) {
			return f.state !== 'posted' && f.state !== 'held';
		});

		function includedCards() {
			return allFindings.filter(function (f) {
				var entry = included[f.id];
				return !!entry && entry.included === true && entry.bodySha256 === f.bodySha256;
			});
		}

		function renderPosting() {
			toggles.forEach(function (t) {
				if (!t.box.disabled) t.box.checked = isIncluded(t.card);
			});
			var count = includedCards().length;
			var pending = postingStatus && postingStatus.state === 'requested';
			postLabel.textContent = count ? 'Post ' + count : 'Post';
			postBtn.title = count ? 'Post the included findings' : 'Include a finding to post it';
			if (!count || pending) postBtn.setAttribute('aria-disabled', 'true');
			else postBtn.removeAttribute('aria-disabled');
			var status = postingStatus;
			if (!status) return showStatus('');
			var message = status.message ? ' ' + status.message : '';
			if (status.state === 'requested') showStatus('Waiting for the agent to post the review.');
			else if (status.state === 'posted') showStatus('Posted.' + message);
			else if (status.state === 'partial') showStatus('Partly posted.' + message, true);
			else if (status.state === 'refused') showStatus('Not posted.' + message, true);
			else showStatus('');
		}

		function loadPosting() {
			return fetch(origin + '/posting', { cache: 'no-store' })
				.then(function (r) {
					return r.json();
				})
				.then(function (j) {
					included = j.included || {};
					postingStatus = j.status || null;
					renderPosting();
					clearTimeout(pollTimer);
					if (postingStatus && postingStatus.state === 'requested') pollTimer = setTimeout(loadPosting, 3000);
				})
				.catch(function () {});
		}

		function lineText(card) {
			var line = card.querySelector('.finding-line');
			return line ? line.textContent : '';
		}

		function openPost(message) {
			var chosen = includedCards();
			postList.textContent = '';
			chosen.forEach(function (f) {
				var entry = el('li', { class: 'post-entry' });
				entry.appendChild(el('p', { class: 'post-entry-title' }, f.title || ''));
				entry.appendChild(el('p', { class: 'post-entry-line' }, f.line || ''));
				entry.appendChild(el('pre', { class: 'post-entry-comment' }, f.comment || ''));
				postList.appendChild(entry);
			});
			postTitle.textContent = chosen.length === 1 ? 'Post 1 finding' : 'Post ' + chosen.length + ' findings';
			postError.textContent = message || '';
			postDialog.returnValue = '';
			postDialog.showModal();
		}

		postBtn.addEventListener('click', function () {
			if (postBtn.getAttribute('aria-disabled') === 'true') {
				if (!(postingStatus && postingStatus.state === 'requested')) showStatus('Include a finding to post it.');
				return;
			}
			openPost('');
		});

		postDialog.addEventListener('close', function () {
			if (postDialog.returnValue !== 'confirm') {
				postBtn.focus();
				return;
			}
			postDialog.returnValue = '';
			var picked = postForm.querySelector('input[name="event"]:checked');
			var body = {
				event: picked ? picked.value : 'COMMENT',
				findings: includedCards().map(function (f) {
					return { id: f.id, bodySha256: f.bodySha256 };
				})
			};
			fetch(origin + '/post', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			})
				.then(function (r) {
					return r.json().then(function (j) {
						if (!r.ok) throw new Error(j.error || 'Not requested.');
						return j;
					});
				})
				.then(function (j) {
					postingStatus = j;
					renderPosting();
					postBtn.focus();
					return loadPosting();
				})
				.catch(function (e) {
					openPost(e.message);
				});
		});

		renderPosting();
		loadPosting();
	}

	render();
	refresh();
	setInterval(refresh, 5000);
})();
