// Following a link to a journey opens it; printing opens them all.
const open = () => {
	const id = decodeURIComponent(location.hash.slice(1));
	const el = id ? document.getElementById(id) : null;
	if (el instanceof HTMLDetailsElement) el.open = true;
};
addEventListener('hashchange', open);
open();
addEventListener('beforeprint', () => {
	for (const d of document.querySelectorAll('details')) d.open = true;
});
