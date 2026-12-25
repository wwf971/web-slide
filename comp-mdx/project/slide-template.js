// Templates are snapshots. A folder is a library path, independent of any project's sections.
// Legacy items use scene. New items may hold both an ordered pageList and one object selection.
import { slideNodeCurrent, slideProjectInfoGet, slidePageDiagramBuild, slidePageFromTemplate, slidePageListGet, slidePathJoin, slideSegmentFree, slideSegmentOf } from './slide-project.js';

const copy = value => JSON.parse(JSON.stringify(value));
export const templatePages = data => data.pageList ?? (data.scene ? [data.scene] : []);
export const templateFolder = path => String(path ?? '').split('/').map(part => part.trim()).filter(part => part && part !== '.' && part !== '..').join('/');
const heldIds = node => [...(node.group?.nodeIdList ?? []), ...(node.contain?.nodeIdList ?? []), ...(node.around?.nodeIdList ?? [])];
const isPoint = point => Number.isFinite(point?.x) && Number.isFinite(point?.y);

// A group carries its descendants. Include internal lines automatically, and leave
// external lines on the source page. A selected child can stand alone.
export function templateObjectsGet(diagram, keys, canvas = {}) {
	const byId = new Map(diagram.nodes.map(node => [node.id, node]));
	const ids = new Set();
	function takePopup(item) {
		const id = item.link?.startsWith('picture:') ? item.link.slice(8) : null;
		if (id && byId.get(id)?.slideVisibility === 'popup') take(id);
	}
	function take(id) {
		const node = byId.get(id);
		if (!node || ids.has(id) || node.renderer.type === 'scene-box') return;
		ids.add(id);
		heldIds(node).forEach(take);
		takePopup(node);
	}
	const selected = new Set(keys);
	for (const key of keys) if (key.startsWith('node:')) take(key.slice(5));
	for (const line of diagram.connections ?? []) {
		if (!selected.has('connection:' + line.id)) continue;
		take(line.source.nodeId);
		take(line.target.nodeId);
	}
	const lines = (diagram.connections ?? []).filter(line => selected.has('connection:' + line.id)
		|| (ids.has(line.source.nodeId) && ids.has(line.target.nodeId)));
	lines.forEach(takePopup);
	if (!ids.size && !lines.length) return null;
	const nodes = copy(diagram.nodes.filter(node => ids.has(node.id)));
	const held = new Set(nodes.flatMap(node => node.contain?.nodeIdList ?? []));
	const measured = {};
	for (const node of nodes) {
		if (heldIds(node).some(id => !ids.has(id))) return null;
		if (held.has(node.id) || node.around || (node.group && !node.size)) continue;
		const size = canvas.nodeSizeGet?.(node.id);
		if (size) measured[node.id] = { width: size.width, height: size.height };
		const point = canvas.nodePositionGet?.(node.id) ?? node.position;
		if (isPoint(point)) node.position = { x: Math.round(point.x), y: Math.round(point.y) };
	}
	if (lines.some(line => [line.source, line.target].some(end => end.nodeId && !ids.has(end.nodeId)))) return null;
	return { nodes, connections: copy(lines), ...(Object.keys(measured).length ? { measured } : {}) };
}

export function templateBuild(value, { label, description = '', folder = '', paths = [], objects }) {
	const info = slideProjectInfoGet(value);
	const pageList = slidePageListGet(value).filter(page => paths.includes(page.path)).map(page => {
		const scene = copy(page.scene);
		if (scene.slide) { delete scene.slide.from; delete scene.slide.pageId; }
		return scene;
	});
	if (!pageList.length && !objects) return null;
	return { formatVersion: 2, label: label.trim(), description, folder: templateFolder(folder), aspect: info.aspect, pageWidth: info.pageSize.width,
		pageList, ...(objects ? { objects: copy(objects) } : {}) };
}

function nextId(id, taken) {
	let result = id;
	for (let index = 2; taken.has(result); index++) result = id + '-' + index;
	taken.add(result);
	return result;
}

// Insert once, remapping the ids of both ends and all membership lists. Free
// endpoints translate with the nodes. Route anchors are relative to the ends.
export function templateObjectsPlace(objects, diagram, center, offset) {
	const { nodes: originals, connections = [] } = copy(objects);
	const nodes = originals.map(slideNodeCurrent);
	const taken = new Set([...(diagram.nodes ?? []), ...(diagram.connections ?? [])].map(item => item.id));
	const idMap = new Map(nodes.map(node => [node.id, nextId(node.id, taken)]));
	const held = new Set(nodes.flatMap(node => node.contain?.nodeIdList ?? []));
	const points = nodes.filter(node => !held.has(node.id) && isPoint(node.position)).map(node => ({
		point: node.position, size: objects.measured?.[node.id] ?? node.size, popup: node.slideVisibility === 'popup',
	}));
	for (const line of connections) for (const end of [line.source, line.target]) if (isPoint(end.position)) points.push({ point: end.position });
	const bounds = {};
	if (center && points.length) {
		const visible = points.some(p => !p.popup) ? points.filter(p => !p.popup) : points;
		const box = offset && diagram.nodes?.find(node => node.renderer?.type === 'scene-box');
		for (const [axis, dim] of [['x', 'width'], ['y', 'height']]) {
			const min = Math.min(...visible.map(({ point }) => point[axis]));
			const max = Math.max(...visible.map(({ point, size }) => point[axis] + (Number(size?.[dim]) || 0)));
			bounds[dim] = max - min;
			let delta = offset ?? Math.round(center[axis] - (min + max) / 2);
			// Paste toward the inside at the bottom or right edge of the page.
			if (box && Number.isFinite(box.size?.[dim])) {
				const start = box.position?.[axis] ?? 0;
				const end = start + box.size[dim];
				if (max + delta > end) delta = -offset;
				if (bounds[dim] <= box.size[dim]) delta = Math.max(start - min, Math.min(end - max, delta));
			}
			for (const { point } of points) point[axis] += delta;
		}
	}
	for (const node of nodes) {
		node.id = idMap.get(node.id);
		for (const holder of [node.group, node.contain, node.around]) {
			if (holder?.nodeIdList) holder.nodeIdList = holder.nodeIdList.map(id => idMap.get(id));
		}
	}
	for (const line of connections) {
		line.id = nextId(line.id, taken);
		for (const end of [line.source, line.target]) if (end.nodeId) end.nodeId = idMap.get(end.nodeId);
	}
	for (const item of [...nodes, ...connections]) {
		if (item.link?.startsWith('picture:') && idMap.has(item.link.slice(8))) item.link = 'picture:' + idMap.get(item.link.slice(8));
	}
	const children = new Set(nodes.flatMap(node => [...(node.group?.nodeIdList ?? []), ...(node.contain?.nodeIdList ?? [])]));
	return { nodes, connections, bounds, keys: nodes.filter(node => !children.has(node.id)).map(node => 'node:' + node.id).concat(nodes.length ? [] : connections.map(line => 'connection:' + line.id)) };
}

export function templateObjectsPage(data, info, preview = false) {
	const diagram = slidePageDiagramBuild(info);
	const { width, height } = info.pageSize;
	const placed = templateObjectsPlace(data.objects, diagram, { x: width / 2, y: height / 2 });
	// Zoom the preview camera without rescaling the reusable drawing.
	if (preview && placed.bounds.width && placed.bounds.height) {
		const factor = Math.max(placed.bounds.width / width, placed.bounds.height / height) * 1.25;
		const w = Math.max(80, Math.round(width * factor));
		const h = Math.round(w / info.ratio);
		diagram.nodes[0].position = { x: (width - w) / 2, y: (height - h) / 2 };
		diagram.nodes[0].size = { width: w, height: h };
	}
	diagram.nodes.push(...placed.nodes);
	diagram.connections = placed.connections;
	return { label: data.label, diagram };
}

// Allocate every new path before rewriting links, including links to later pages.
export function templateScenesBuild(template, info, section = '', taken = [], { objectsPage = false, label = '', placed = null, isCopy = false } = {}) {
	const data = template.data;
	const pages = [...templatePages(data)];
	if (objectsPage && data.objects) pages.unshift(templateObjectsPage(data, info));
	const used = [...taken];
	const paths = new Map();
	const scenes = pages.map((source, index) => {
		const name = (index === 0 && label) || source.label || data.label || 'Page';
		const path = slidePathJoin(section, slideSegmentFree(section, slideSegmentOf(name), used));
		used.push(path);
		const { path: original, ...scene } = copy(source);
		if (original) paths.set(original, path);
		if (objectsPage && data.objects && !index) return { ...scene, path, isTitleHidden: true };
		return slidePageFromTemplate({ ...data, scene }, info, { path, label: name,
			from: isCopy ? null : { kind: 'template', id: template.id ?? '', name: template.name ?? data.label ?? '' } });
	});
	const diagrams = scenes.map(scene => scene.diagram);
	if (placed) diagrams.push(placed);
	for (const diagram of diagrams) {
		for (const item of [...diagram.nodes, ...(diagram.connections ?? [])]) {
			const link = item.link;
			if (typeof link !== 'string' || !link.startsWith('/')) continue;
			const parent = link.slice(0, link.lastIndexOf('/'));
			if (paths.has(link)) item.link = paths.get(link);
			else if (paths.has(parent)) item.link = paths.get(parent) + link.slice(parent.length);
		}
	}
	return scenes;
}
