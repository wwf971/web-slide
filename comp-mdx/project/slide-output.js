import { slidePictureSrcIsOwn } from './slide-picture-hold.js';

// The editable diagram stays intact. A popup is a picture on that diagram,
// referenced by id, never a second copy of its bytes on the button.
export function slideOutputScene(scene, format = 'play') {
	const d = scene.diagram;
	if (!d?.nodes) return scene;
	const omit = item => item.slideVisibility === 'popup'
		|| (format !== 'play' && item.slideVisibility === 'play')
		|| (format === 'print' && item.slideVisibility === 'interactive');
	const hidden = new Set();
	const byId = new Map(d.nodes.map(node => [node.id, node]));
	function hide(id) {
		const node = byId.get(id);
		if (!node || hidden.has(id) || node.renderer?.type === 'scene-box') return;
		hidden.add(id);
		for (const child of node.group?.nodeIdList ?? []) hide(child);
		for (const child of node.contain?.nodeIdList ?? []) hide(child);
	}
	for (const node of d.nodes) if (omit(node)) hide(node.id);
	// A fitted group or frame cannot be drawn without its last member.
	// Work from the leaves up, regardless of document order.
	let count;
	do {
		count = hidden.size;
		for (const node of d.nodes) {
			const fitted = !node.size || (node.size.width === 'auto' && node.size.height === 'auto');
			const ids = node.around?.nodeIdList ?? (fitted && node.group?.nodeIdList);
			if (ids?.length && ids.every(id => hidden.has(id))) hide(node.id);
		}
	} while (hidden.size !== count);
	if (!hidden.size && !d.connections?.some(omit)) return scene;
	const nodes = d.nodes.filter(node => !hidden.has(node.id)).map(node => {
		let next = node;
		for (const key of ['group','contain','around']) {
			const ids = node[key]?.nodeIdList;
			if (ids?.some(id => hidden.has(id))) {
				next = { ...next, [key]: { ...node[key], nodeIdList: ids.filter(id => !hidden.has(id)) } };
			}
		}
		return next;
	});
	const connections = d.connections?.filter(line => !omit(line)
		&& !hidden.has(line.source?.nodeId) && !hidden.has(line.target?.nodeId));
	return { ...scene, diagram: { ...d, nodes, ...(connections ? { connections } : {}) } };
}

export function slidePopupImage(scene, link) {
	if (typeof link !== 'string' || !link.startsWith('picture:')) return null;
	const node = scene?.diagram?.nodes?.find(n => n.id === link.slice(8));
	const src = node?.data?.src;
	// a picture the project holds itself: as it is kept, or held aside while it is edited
	if (node?.renderer?.type !== 'card-image' || !slidePictureSrcIsOwn(src)) return null;
	return { src, alt: node.data.alt || node.id, caption: node.slideCaption || '' };
}

// Only images reached by surviving buttons travel with an interactive export.
export function slidePopupList(scene, visible) {
	const images = {};
	const nodes = visible?.diagram?.nodes ?? [];
	const available = new Set(nodes.map(node => node.id));
	for (const node of scene?.diagram?.nodes ?? []) {
		if (node.slideVisibility === 'popup') available.add(node.id);
	}
	for (const item of [...nodes, ...(visible?.diagram?.connections ?? [])]) {
		const image = slidePopupImage(scene, item.link);
		if (image && available.has(item.link.slice(8))) images[item.link] = image;
	}
	return images;
}
