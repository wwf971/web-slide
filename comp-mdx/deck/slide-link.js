// Keep the original artwork and the destination independent. Icons are ordinary
// image nodes and can be replaced just like any other picture.
const icons = {
	next: 'M4 12h16m-7-7 7 7-7 7',
	external: 'M6 18 18 6M6 6h12v12',
	back: 'M9 4 3 10l6 6M3 10h12a6 6 0 0 1 0 12h-3',
	reset: 'M3 4v6h6M3 10a9 9 0 1 1 1.5 7',
};
export function linkIconSource(kind, color = '#646281') {
	const stroke = /^#[0-9a-f]{6}$/i.test(color) ? color : '#646281';
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24"><path fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="${icons[kind] ?? icons.external}"/></svg>`;
	return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// Groups need no clickable bounding rectangle. Resolve their links through
// visible descendants, giving an explicit child destination priority.
export function slideGroupLinks(scene) {
	const nodes = scene.diagram?.nodes;
	if (!nodes?.some(node => node.group && node.link)) return scene;
	const parents = new Map();
	for (const node of nodes) for (const id of node.group?.nodeIdList ?? []) parents.set(id, node);
	return { ...scene, diagram: { ...scene.diagram, nodes: nodes.map(node => {
		if (node.link || node.group) return node;
		const seen = new Set();
		let parent = parents.get(node.id);
		while (parent && !seen.has(parent)) {
			if (parent.link) return { ...node, link: parent.link };
			seen.add(parent);
			parent = parents.get(parent.id);
		}
		return node;
	}) } };
}

export function linkSelection(store) {
	const keys = new Set(store.selectKeyList);
	const out = [];
	for (const [list, prefix] of [['nodes', 'node:'], ['connections', 'connection:']]) {
		store[list].forEach((item, i) => {
			if (keys.has(prefix + item.id)) out.push({ path: [list, i], id: item.id, link: item.link ?? '' });
		});
	}
	return out;
}

export function linkSelectionSet(canvas, items, link) {
	const { store } = canvas;
	if (!items.length || canvas.isLocked || store.isStructureFixed) return false;
	return canvas.change(() => store.changeApply(doc => {
		for (const item of items) {
			if (doc.getIn([...item.path, 'id']) !== item.id) throw new Error('Selection changed');
			const path = [...item.path, 'link'];
			if (link) doc.setIn(path, link);
			else if (doc.hasIn(path)) doc.deleteIn(path);
		}
	}));
}
