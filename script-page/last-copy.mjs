// Regenerate example/project/last-copy.yaml with node script-page/last-copy.mjs.
// Coordinates are in page pixels. A tile follows its shared edges at half the
// gutter, measured perpendicular to the edge, even on the diagonal folds.
import { SLIDE_ICON_INK as ink, slideIconBuild, slidePolygonBuild, slideShapeBuild } from '../comp-mdx/project/slide-icon.js';
import { templateBuild, templateObjectsGet } from '../comp-mdx/project/slide-template.js';
import { writeFileSync } from 'node:fs';

// 72% opacity on white paper. Keep the rose mark opaque across the gutter.
const violet = '#DFD5F5B8', lemon = '#FAE9BDB8', sky = '#CEE4F6B8', mint = '#CBE9DEB8', coral = '#FAD9D9';
const sceneList = [];
let nodes;
function page(path, label, note) {
	nodes = [{ id: 'page', renderer: { type: 'scene-box' }, position: { x: 0, y: 0 }, size: { width: 1280, height: 720 }, isPositionLocked: true, data: { name: 'Page', ratio: '16:9' }, handles: [] }];
	sceneList.push({ path, label, isTitleHidden: true, slide: { note }, diagram: { nodes } });
}
function group(id, name, nodeIdList) {
	nodes.push({ id, renderer: { type: 'group' }, data: { name }, group: { nodeIdList }, handles: [] });
	return id;
}
function words(id, text, x, y, width, textPx, weight = 'normal', align = 'left') {
	nodes.push({ id, renderer: { type: 'text' }, position: { x, y }, size: { width, height: 'auto' }, depth: 3, data: { text, textPx, weight, align, textColor: ink }, handles: [] });
	return id;
}
function inset(points, distance) {
	const normals = points.map(([x, y], i) => {
		const [u, v] = points[(i + 1) % points.length];
		const length = Math.hypot(u - x, v - y);
		return [(y - v) / length, (u - x) / length];
	});
	return points.map(([x, y], i) => {
		const [a, b] = normals.at(i - 1);
		const [c, d] = normals[i];
		const scale = distance / (1 + a*c + b*d);
		return [x + scale*(a+c), y + scale*(b+d)];
	});
}
function shape(...args) {
	const node = slideShapeBuild(...args);
	nodes.push(node);
	return node.id;
}
function polygon(...args) {
	const node = slidePolygonBuild(...args);
	nodes.push(node);
	return node.id;
}
const tile = (id, fill, points) => polygon(id, fill, inset(points, 6), -1);
function heading(number, title) {
	group('heading', 'Heading', [
		words('edition', 'LIBRARY   /   DESIGN NOTES', 52, 38, 460, 17, 'bold'),
		words('folio', number + '    /    04', 1020, 38, 202, 17, 'bold', 'right'),
		words('title', title, 49, 91, 1180, 52, 'bold'),
	]);
}

const iconIds = {};
function icon(kind, name, x, y) {
	const list = slideIconBuild(kind, name, x, y, nodes);
	nodes.push(...list);
	iconIds[kind] = list[0].id;
	return list[0].id;
}

page('/cover', 'The last copy', 'Two readers ask for the same book. This fictional case follows a library team testing the hold button.');
group('cover-type', 'Cover text', [
	words('edition', 'LIBRARY   /   DESIGN NOTES                                    01    /    04', 58, 54, 590, 17, 'bold'),
	words('title', 'The last\ncopy', 48, 150, 548, 109, 'bold'),
	words('subtitle', 'Two readers tap “Hold” at once.\nWho gets the book?', 58, 507, 550, 31),
]);
// One large paper plane. The mint fold ends short of the outer wing.
group('flight', 'Paper in flight', [
	group('plane', 'Paper plane', [
		tile('wing', sky, [[555,286],[1225,100],[825,363]]),
		tile('wing-fold', violet, [[825,363],[1225,100],[990,493]]),
		tile('tail', mint, [[825,363],[932,447.3],[817,560]]),
	]),
	group('sparks', 'Light', [
		polygon('spark-a', lemon, [[633,162],[657,117],[681,162],[657,207]]),
		polygon('spark-b', mint, [[731,119],[741,101],[751,119],[741,137]]),
		polygon('spark-c', violet, [[1107,527],[1120,504],[1133,527],[1120,550]]),
		polygon('spark-d', lemon, [[1144,454],[1165,416],[1186,454],[1165,492]]),
	]),
]);

page('/team', 'Three roles', 'In Structure, expand a role and save its icon group as a template. The head, shoulders, laptop and robot parts are editable shapes.');
heading('02', 'Who tests the hold button?');
for (const [key, label, x, color, points, copy] of [
	['user', 'User', 247, violet, [[46,196],[484,196],[411,668],[46,668]], 'Taps “Hold” for the\nlast available copy.'],
	['developer', 'Developer', 640, sky, [[484,196],[789,196],[862,668],[411,668]], 'Sets the rule for who\ngets the book.'],
	['agent', 'AI agent', 1033, mint, [[789,196],[1234,196],[1234,668],[862,668]], 'Simulates two readers\ntapping at once.'],
]) {
	group(key+'-role', label+' role', [
		tile(key+'-tile', color, points),
		icon(key, label+' icon', x-100, 273),
		words(key+'-name', label, x-154, 480, 308, 34, 'bold', 'center'),
		words(key+'-task', copy, x-160, 542, 320, 23, 'normal', 'center'),
	]);
}
page('/race', 'Two promises', 'In this test both requests read the same availability before either writes a hold.');
heading('03', 'One book, two confirmations');
group('trace', 'The two requests', [
	group('first', 'First reader', [
		tile('first-tile', sky, [[46,196],[840,196],[730,432],[46,432]]),
		words('first-id', 'READER   A     /     10:00:00.101', 87, 240, 580, 18, 'bold'),
		words('first-check', 'One copy available', 85, 303, 640, 43, 'bold'),
	]),
	group('second', 'Second reader', [
		tile('second-tile', violet, [[46,432],[730,432],[840,668],[46,668]]),
		words('second-id', 'READER   B     /     10:00:00.102', 87, 473, 580, 18, 'bold'),
		words('second-check', 'One copy available', 85, 536, 640, 43, 'bold'),
	]),
]);
group('conflict', 'Conflicting holds', [
	tile('end-top', lemon, [[840,196],[1234,196],[1234,432],[730,432]]),
	tile('end-bottom', mint, [[730,432],[1234,432],[1234,668],[840,668]]),
	words('one', 'Hold confirmed', 836, 281, 382, 36, 'bold', 'center'),
	words('two', 'Hold confirmed', 836, 516, 382, 36, 'bold', 'center'),
	shape('warning', coral, 927, 396, 202, 72, 'rect', 1),
	words('error', 'OVERBOOKED', 927, 416, 202, 19, 'bold', 'center'),
]);

page('/rule', 'One promise', 'The server accepts a hold only while the copy is still free. The availability check and change happen in one operation.');
heading('04', 'Reserve first, then confirm');
group('rule', 'Reservation rule', [
	tile('rule-tile', violet, [[46,196],[697,196],[557,668],[46,668]]),
	words('rule-tag', 'THE RULE', 88, 254, 390, 18, 'bold'),
	words('rule-head', 'Check and reserve\nin one step.', 83, 314, 503, 46, 'bold'),
	words('rule-explain', 'Only the request that reserves\nthe copy gets a confirmation.', 87, 498, 450, 25),
]);
group('outcomes', 'What each reader sees', [
	group('winner', 'First request', [
		tile('accept', mint, [[697,196],[1234,196],[1234,451],[635,405]]),
		words('accept-tag', 'READER   A', 729, 243, 450, 18, 'bold'),
		words('accept-message', '“It’s on hold for you.”', 726, 294, 490, 36, 'bold'),
	]),
	group('next', 'Second request', [
		tile('wait', sky, [[635,405],[1234,451],[1234,668],[557,668]]),
		words('wait-tag', 'READER   B', 663, 494, 450, 18, 'bold'),
		words('wait-message', '“Join the waiting list?”', 660, 546, 549, 36, 'bold'),
	]),
]);
const lines = ['# Generated by script-page/last-copy.mjs', 'version: 1', 'title: The last copy', 'featureList: [parametric-canvas]', "slide: { formatVersion: 1, aspect: '16:9', pageWidth: 1280 }", 'sceneList:'];
for (const scene of sceneList) {
	lines.push('  - path: '+scene.path, '    label: '+scene.label, '    isTitleHidden: true', '    slide: '+JSON.stringify(scene.slide), '    diagram:', '      nodes:');
	for (const node of scene.diagram.nodes) lines.push('        - '+JSON.stringify(node));
}
writeFileSync(new URL('../example/project/last-copy.yaml', import.meta.url), lines.join('\n')+'\n');

// The same shapes are available to insert individually or with a page sequence.
const value = { slide: { aspect: '16:9', pageWidth: 1280 }, sceneList };
function example(key, label, folder, paths, pageIndex, groupId) {
	const objects = groupId ? templateObjectsGet(sceneList[pageIndex].diagram, ['node:' + (iconIds[groupId] ?? groupId)]) : null;
	const data = templateBuild(value, { label, folder, paths, objects });
	for (const scene of data.pageList) {
		scene.diagram.nodes = scene.diagram.nodes.filter(node => node.id !== 'folio');
		for (const node of scene.diagram.nodes) if (node.group) node.group.nodeIdList = node.group.nodeIdList.filter(id => id !== 'folio');
	}
	writeFileSync(new URL('../example/template/' + key + '.yaml', import.meta.url), JSON.stringify(data, null, 2) + '\n');
}
for (const [id, name] of [['user', 'User'], ['developer', 'Developer'], ['agent', 'AI agent']]) {
	example('icon-' + id, name + ' icon', 'Library / Icons', [], 1, id);
}
example('paper-flight', 'Paper in flight', 'Library / Illustrations', [], 0, 'flight');
example('two-outcomes', 'Problem and resolution', 'Library / Sequences', ['/race', '/rule']);
example('team-kit', 'Team and robot', 'Library / Kits', ['/team'], 1, 'agent');
