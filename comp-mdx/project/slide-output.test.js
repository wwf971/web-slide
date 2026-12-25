import test from 'node:test';
import assert from 'node:assert/strict';
import { slideOutputScene, slidePopupList, slidePopupImage } from './slide-output.js';
import { slideLinkResolve } from './slide-project.js';
import { templateObjectsGet, templateObjectsPlace } from './slide-template.js';

function page() {
	const group = (id, ...members) => ({ id, renderer: { type: 'group' }, group: { nodeIdList: members } });
	return { path: '/test', diagram: {
		nodes: [
			{ id: 'page', renderer: { type: 'scene-box' }, size: { width: 1280, height: 720 } },
			group('outer', 'screens', 'button'),
			group('screens', 'photo'),
			{ id: 'photo', renderer: { type: 'card-image' }, slideVisibility: 'popup', slideCaption: 'Sample', data: { src: 'data:image/png;base64,AAAA' }, position: { x: 1300, y: 120 }, size: { width: 400, height: 300 } },
			{ ...group('button', 'label'), slideVisibility: 'interactive', link: 'picture:photo' },
			{ id: 'label', renderer: { type: 'text' }, position: { x: 150, y: 100 }, size: { width: 100, height: 20 } },
			{ id: 'reset', renderer: { type: 'text' }, slideVisibility: 'play' },
		],
		connections: [
			{ id: 'in', source: { nodeId: 'label' }, target: { position: { x: 10, y: 20 } } },
			{ id: 'play', slideVisibility: 'play', source: { nodeId: 'reset' } },
		],
	} };
}

test('displays, export and print each get a complete diagram with the right controls', () => {
	const scene = page();
	const original = structuredClone(scene);
	const ids = s => s.diagram.nodes.map(n => n.id);
	const play = slideOutputScene(scene);
	assert.deepEqual(ids(play), ['page', 'outer', 'button', 'label', 'reset']);
	assert.deepEqual(play.diagram.nodes[1].group.nodeIdList, ['button']);
	const html = slideOutputScene(scene, 'html');
	assert.deepEqual(ids(html), ['page', 'outer', 'button', 'label']);
	assert.deepEqual(html.diagram.connections.map(c => c.id), ['in']);
	assert.equal(slidePopupList(scene, html)['picture:photo'].caption, 'Sample');
	const print = slideOutputScene(scene, 'print');
	assert.deepEqual(ids(print), ['page']);
	assert.deepEqual(print.diagram.connections, []);
	assert.deepEqual(slidePopupList(scene, print), {});
	assert.deepEqual(scene, original);
});

test('a popup follows the embedded picture and only travels with its visible trigger', () => {
	const scene = page();
	const doc = { version: 1, root: scene.path, sceneList: [scene] };
	const resolve = () => slideLinkResolve(doc, scene.path, 'picture:photo');
	assert.equal(resolve().kind, 'picture');
	scene.diagram.nodes[3].data.src = 'data:image/jpeg;base64,BBBB';
	assert.equal(resolve().image.src, scene.diagram.nodes[3].data.src);
	scene.diagram.nodes[4].slideVisibility = 'play';
	assert.deepEqual(slidePopupList(scene, slideOutputScene(scene, 'html')), {});
	scene.diagram.nodes[3].data.src = 'https://example.org';
	assert.equal(resolve().kind, 'none');
	assert.equal(slidePopupImage(scene, 'picture:missing'), null);
});

test('copying a button includes its popup and centers the visible artwork', () => {
	const { diagram } = page();
	const objects = templateObjectsGet(diagram, ['node:button']);
	const copy = templateObjectsPlace(objects, diagram, { x: 300, y: 200 });
	assert.equal(copy.nodes.length, 3);
	const picture = copy.nodes.find(node => node.slideVisibility === 'popup');
	assert.notEqual(picture.id, 'photo');
	assert.equal(copy.nodes.find(node => node.group).link, 'picture:' + picture.id);
	assert.deepEqual(copy.bounds, { width: 100, height: 20 });
});
