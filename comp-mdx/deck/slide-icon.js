// Shared by the create menu and the example generator. Shapes remain editable
// after insertion. New instances keep a separate id prefix for the whole group.
// Opaque details keep their color over any of the translucent tiles.
export const SLIDE_ICON_INK = '#393651';
const ink = SLIDE_ICON_INK, lemon = '#FFF2CF', white = '#FFFFFF';
const round = v => Math.round(v * 1000) / 1000;
export function slideShapeBuild(id, fill, x, y, width, height, shape, depth, pointList) {
	return { id, renderer: { type: 'shape' }, position: { x, y }, size: { width, height }, depth, style: { fill, stroke: 'none' },
		data: { shape, strokeWidth: 0, ...(pointList ? { pointList } : shape === 'rect' ? { radius: 0 } : {}) }, handles: [] };
}
export function slidePolygonBuild(id, fill, points, depth = 0) {
	const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
	const x = Math.floor(Math.min(...xs)), y = Math.floor(Math.min(...ys));
	const w = Math.ceil(Math.max(...xs)) - x, h = Math.ceil(Math.max(...ys)) - y;
	return slideShapeBuild(id, fill, x, y, w, h, 'hexagon', depth, points.map(([u, v]) => [round(100*(u-x)/w), round(100*(v-y)/h)]));
}

// Each icon has its own coordinate system. All parts remain ordinary shapes.
export function slideIconBuild(kind, name, x, y, nodes = []) {
	const taken = new Set(nodes.map(node => node.id));
	let id = kind;
	for (let n = 2; [...taken].some(key => key === id || key.startsWith(id + '-')); n++) id = kind + '-' + n;
	const parts = [];
	const box = (key, color, u, v, w, h, kind = 'rect', depth = 1) => parts.push(slideShapeBuild(id+'-'+key, color, x+u, y+v, w, h, kind, depth));
	const cut = (key, color, points, depth = 1) => parts.push(slidePolygonBuild(id+'-'+key, color, points.map(([u,v]) => [x+u,y+v]), depth));
	if (kind === 'agent') {
		box('aerial', ink, 94, 28, 12, 40);
		box('signal', ink, 83, 4, 34, 34, 'diamond');
		box('ear-left', ink, 6, 86, 18, 38);
		box('ear-right', ink, 176, 86, 18, 38);
		cut('head', ink, [[50,54],[150,54],[169,73],[169,143],[150,162],[50,162],[31,143],[31,73]]);
		box('eye-left', lemon, 64, 88, 21, 37, 'rect', 2);
		box('eye-right', lemon, 115, 88, 21, 37, 'rect', 2);
	} else {
		box('head', ink, 58, 6, 84, 84, 'ellipse');
		cut('shoulders', ink, [[18,172],[18,148],[50,106],[150,106],[182,148],[182,172]]);
		if (kind === 'developer') {
			cut('computer', white, [[21,96],[179,96],[164,164],[36,164]], 2);
			box('key', ink, 86, 117, 28, 28, 'diamond', 3);
			box('base', ink, 9, 171, 182, 13, 'rect', 2);
		}
	}
	const group = { id, renderer: { type: 'group' }, data: { name }, group: { nodeIdList: parts.map(part => part.id) }, handles: [] };
	return [group, ...parts];
}
