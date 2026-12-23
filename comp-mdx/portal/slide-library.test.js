import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { observable, runInAction } from 'mobx';
import { slidePageListGet } from '../deck/slide-deck.js';
import { SLIDE_EXAMPLE_LIST } from './slide-example.js';
import { SlideLibraryStore, slideTextParse } from './SlideLibraryStore.js';

// The library with nothing to write to (a page of its own, no storage), and the examples a new deck is made from.

const dirExample = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'example');
const textOf = path => readFileSync(join(dirExample, path), 'utf8');

test('replacement pictures survive failed or stale account saves and wait for the new head on retry', async () => {
	const picture = src => JSON.stringify({ version: 1, title: 'Test', sceneList: [{ diagram: { nodes: [
		{ renderer: { type: 'card-image' }, data: { src } },
	] } }] });
	const old = picture('data:image/svg+xml,original');
	const next = picture('data:image/png;base64,AAAA');
	const head = observable.box({ status: 'done', text: old, versionId: 'a' });
	const service = {
		object: { status: 'found' }, partitionList: [{ id: 'real', storage: { driverPlace: 'page' } }],
		assetList: kind => kind === 'deck' ? [{ key: 'test', partition: 'real' }] : [],
		assetTextGet: () => head.get(),
		assetWrite: async () => { throw new Error('Interrupted'); },
	};
	const library = new SlideLibraryStore({ service });
	const save = () => {
		assert.ok(library.deckSave('test', next));
		return library.keepChainById.get('test');
	};
	try {
		await save();
		assert.equal(library.deckFailures.get('test'), 'Interrupted');
		service.assetWrite = async () => ({ code: 0, data: { versionId: 'b' } });
		await save();
		assert.match(library.deckFailures.get('test'), /does not match/);
		assert.equal(library.deckGet('test').text, next);
		service.assetWrite = async (id, text, opts) => {
			assert.equal(text, next);
			assert.equal(opts.mode, 'newVersion');
			runInAction(() => head.set({ status: 'loading' }));
			return { code: 0, data: { versionId: 'b' } };
		};
		const writing = save();
		await new Promise(resolve => setTimeout(resolve, 0));
		assert.equal(library.writingCountById.get('test'), 1);
		runInAction(() => head.set({ status: 'done', text: next, versionId: 'b' }));
		assert.equal((await writing).code, 0);
		assert.equal(library.writingCountById.get('test'), 0);
		assert.equal(library.deckFailures.size, 0);
		const reopened = new SlideLibraryStore({ service });
		assert.equal(reopened.deckGet('test').text, next);
		reopened.dispose();
	} finally { library.dispose(); }
});

test('a large browser deck is saved whole or reports quota failure without dropping the last good copy', () => {
	const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
	let saved;
	const storage = { getItem: () => saved, setItem: (_key, text) => { saved = text; } };
	Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
	const library = new SlideLibraryStore();
	try {
		const id = library.deckCreate({ title: 'Photos' });
		const original = saved;
		const text = JSON.stringify({ title: 'Photos', sceneList: [], image: 'x'.repeat(2100000) });
		storage.setItem = () => { throw new Error('Storage full'); };
		assert.equal(library.deckSave(id, text), false);
		assert.equal(saved, original);
		assert.equal(library.deckFailures.get(id), 'Storage full');
		storage.setItem = (_key, value) => { saved = value; };
		assert.ok(library.deckSave(id, text));
		assert.equal(JSON.parse(saved).deckList[0].text, text);
		assert.equal(library.deckFailures.size, 0);
	} finally {
		library.dispose();
		if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
		else delete globalThis.localStorage;
	}
});

test('the examples a new deck is made from are those of example/deck, in their order, by their titles', () => {
	assert.deepEqual(SLIDE_EXAMPLE_LIST.map(example => example.key), parse(textOf('order.yaml')).deck);
	for (const example of SLIDE_EXAMPLE_LIST) assert.equal(example.title, parse(textOf(`deck/${example.key}.yaml`)).title);
});

test('a new deck from the text of an example: whole, its own, its title free', () => {
	const library = new SlideLibraryStore();
	const text = textOf('deck/tour.yaml');
	const idList = [library.deckCreate({ fromText: text }), library.deckCreate({ fromText: text })];
	assert.deepEqual(idList.map(id => library.deckSummaryGet(id).title), ['A tour of Slides', 'A tour of Slides 2']);
	const value = slideTextParse(library.deckGet(idList[0]).text).data;
	assert.deepEqual(value.sceneList, parse(text).sceneList);
	assert.equal(library.deckGet(idList[0]).isOwn, true);
	assert.equal(library.deckCreate({ fromText: '- a list: [' }), '');
	library.dispose();
});

test('a new deck from a page template: one page, in the shape of the template', () => {
	const library = new SlideLibraryStore();
	const data = parse(textOf('template/big-number.yaml'));
	const value = slideTextParse(library.deckGet(library.deckCreate({ template: { id: 'x', name: data.label, data: { ...data, aspect: '4:3', pageWidth: 1280 } } })).text).data;
	const pageList = slidePageListGet(value);
	assert.equal(pageList.length, 1);
	assert.equal(pageList[0].label, data.scene.label);
	assert.equal(value.slide.aspect, '4:3');
	assert.equal(pageList[0].scene.diagram.nodes.length, data.scene.diagram.nodes.length);
	assert.deepEqual(pageList[0].scene.slide.from, { kind: 'template', id: 'x', name: data.label });
	library.dispose();
});

test('a mixed template is independent after reuse, moving folders and deleting the original', async () => {
	const { templateBuild, templateFolder, templateObjectsGet } = await import('../deck/slide-template.js');
	const library = new SlideLibraryStore();
	const source = parse(textOf('deck/last-copy.yaml'));
	const objects = templateObjectsGet(source.sceneList[0].diagram, ['node:flight']);
	const kit = templateBuild(source, { label: 'Kit', folder: '/Library / Favorites//', paths: ['/rule', '/race'], objects });
	assert.equal(kit.folder, 'Library/Favorites');
	assert.equal(templateFolder(' / / '), '');
	assert.deepEqual(kit.pageList.map(page => page.path), ['/race', '/rule']);
	assert.ok(objects.nodes.some(node => node.id === 'wing'));
	assert.ok(!objects.nodes.some(node => node.id === 'title' || node.id === 'page'));
	const id = library.templateCreate(kit);
	assert.ok(id);
	const deckId = library.deckCreate({ template: { id, name: 'Kit', data: library.templateDataGet(id) } });
	const text = library.deckGet(deckId).text;
	const pages = parse(text).sceneList;
	assert.deepEqual(pages.map(page => page.label), ['Kit', 'Two promises', 'One promise']);
	assert.equal(pages[0].diagram.nodes[0].id, 'page');
	assert.ok(library.templateEdit(id, 'Renamed', 'Work/Icons'));
	assert.equal(library.templateDataGet(id).folder, 'Work/Icons');
	assert.ok(library.templateDelete(id));
	assert.equal(library.deckGet(deckId).text, text);
	library.dispose();
});

test('an object template remaps nested members, internal lines and free endpoints without touching the source', async () => {
	const { templateObjectsGet, templateObjectsPlace } = await import('../deck/slide-template.js');
	const diagram = parse(textOf('deck/project-talk.yaml')).sceneList.find(scene => scene.path === '/approach/design').diagram;
	const objects = templateObjectsGet(diagram, ['node:set-search-system']);
	assert.ok(objects.connections.length > 0);
	const placed = templateObjectsPlace(objects, diagram, { x: 500, y: 300 });
	const ids = new Set(placed.nodes.map(node => node.id));
	assert.ok(placed.nodes.every(node => node.id.endsWith('-2')));
	assert.ok(placed.connections.every(line => ids.has(line.source.nodeId) && ids.has(line.target.nodeId)));
	assert.ok(placed.nodes.find(n => n.group).group.nodeIdList.every(id => ids.has(id)));
	assert.deepEqual(placed.keys, ['node:set-search-system-2']);
	assert.equal(templateObjectsGet(diagram, ['node:page']), null);
	const snap = { nodes: [], connections: [{ id: 'link', source: { position: { x: 0, y: 0 } }, target: { position: { x: 50, y: 20 } } }] };
	const line = templateObjectsPlace(snap, snap, { x: 100, y: 100 }).connections[0];
	assert.equal(line.id, 'link-2');
	assert.deepEqual(line.source.position, { x: 75, y: 90 });
	assert.equal(snap.connections[0].source.position.x, 0);
});

test('page series get collision-free paths and their internal links follow the copies', async () => {
	const { templateScenesBuild } = await import('../deck/slide-template.js');
	const { slideDeckInfoGet } = await import('../deck/slide-deck.js');
	const data = parse(textOf('template/two-outcomes.yaml'));
	data.pageList[0].diagram.nodes[1].link = '/rule/detail';
	const placed = { nodes: [{ link: '/rule' }, { link: '/other' }] };
	const scenes = templateScenesBuild({ data }, slideDeckInfoGet({}), '/intro', ['/intro/one-promise'], { placed });
	assert.deepEqual(placed.nodes.map(node => node.link), ['/intro/one-promise-2', '/other']);
	assert.equal(scenes[1].path, '/intro/one-promise-2');
	assert.equal(scenes[0].diagram.nodes[1].link, '/intro/one-promise-2/detail');
	assert.equal(data.pageList[0].diagram.nodes[1].link, '/rule/detail');
});

test('clipboard duplicates a group in place with a fresh offset and preserves container coordinates', async () => {
	const { templateObjectsPlace } = await import('../deck/slide-template.js');
	const { slideCopy, slidePaste } = await import('./slide-clipboard.js');
	const value = parse(textOf('deck/last-copy.yaml'));
	const objects = { nodes: [
		{ id: 'parent', position: { x: 200, y: 100 }, contain: { nodeIdList: ['label'] } },
		{ id: 'label', position: { x: 3, y: 4 }, data: { text: 'Words' } },
	], connections: [] };
	const editor = { library: {}, value, pageList: slidePageListGet(value), pagePath: '/cover', isEditable: true,
		selectionSnapshot: () => objects, templateInsert: ({ data }, { offset }) => {
			const copy = templateObjectsPlace(data.objects, objects, { x: 0, y: 0 }, offset);
			assert.deepEqual(copy.nodes[0].contain.nodeIdList, ['label-2']);
			assert.deepEqual(copy.nodes[1].position, { x: 3, y: 4 });
			assert.equal(copy.nodes[1].data.text, 'Words');
			positions.push(copy.nodes[0].position);
			return true;
		} };
	const positions = [];
	assert.ok(slideCopy(editor, '', { setData() {} }));
	objects.nodes[1].data.text = 'Changed';
	assert.ok(slidePaste(editor));
	assert.ok(slidePaste(editor));
	assert.deepEqual(positions, [{ x: 220, y: 120 }, { x: 240, y: 140 }]);
	assert.equal(slidePaste({ ...editor, library: {} }), false);
	assert.equal(slidePaste(editor, { types: ['text/plain'], getData: () => 'other text' }), false);
});

test('page clipboard keeps the scene and targets a new path with no template dependency', async () => {
	const { templateScenesBuild } = await import('../deck/slide-template.js');
	const { slideDeckInfoGet } = await import('../deck/slide-deck.js');
	const value = parse(textOf('deck/self-jp.yaml'));
	const source = value.sceneList[1];
	const [copy] = templateScenesBuild({ data: { pageList: [source] } }, slideDeckInfoGet(value), '/self-jp', [source.path], { isCopy: true });
	assert.notEqual(copy.path, source.path);
	assert.equal(copy.slide.from, undefined);
	assert.deepEqual(copy.diagram, source.diagram);
	assert.notEqual(copy.diagram.nodes[0], source.diagram.nodes[0]);
	assert.equal(value.sceneList.length, 7);
});

test('a copy near the bottom right is offset back onto the page', async () => {
	const { templateObjectsPlace } = await import('../deck/slide-template.js');
	const diagram = parse(textOf('deck/last-copy.yaml')).sceneList[0].diagram;
	const objects = { nodes: [{ id: 'tile', position: { x: 1200, y: 650 }, size: { width: 80, height: 70 } }] };
	const placed = templateObjectsPlace(objects, diagram, { x: 640, y: 360 }, 20);
	assert.deepEqual(placed.nodes[0].position, { x: 1180, y: 630 });
});

test('citation stacks number across the page, support manual labels and keep URL targets safe', async () => {
	const { citationStart, citationRow, citationUrl, citationCheck } = await import('../deck/slide-citation.js');
	const deck = parse(textOf('deck/self-jp.yaml'));
	for (const key of ['undergraduate','graduate']) {
		const scene = deck.sceneList.find(page => page.path === '/self-jp/' + key);
		assert.ok(scene.diagram.nodes.some(n => n.renderer.type === 'card-image'));
		const refs = scene.diagram.nodes.find(n => n.renderer.type === 'slide-citations');
		assert.equal(citationCheck(refs.data).entries.length, 2);
		const next = { ...refs, id:'second', data: { ...refs.data } };
		const nodes = [...scene.diagram.nodes, next];
		assert.equal(citationStart(nodes, next.id), 3);
		refs.data.start = 7;
		assert.equal(citationStart(nodes, next.id), 9);
	}
	assert.equal(citationRow({ text:'https://www.openstreetmap.org/' }, 3, 'type').label, '[W3]');
	assert.equal(citationRow({ kind:'data', index:'※' }, 1, 'numbers').label, '※');
	assert.equal(citationRow({ url:'10.3390/app14177814' }, 27, 'letters').label, '[AA]');
	assert.equal(citationUrl('10.3390/app14177814'),'https://doi.org/10.3390/app14177814');
	for (const unsafe of ['javascript:alert(1)', 'data:text/html,hello', 'text']) assert.equal(citationUrl(unsafe), '');
	assert.throws(() => citationCheck({ entries:[] }));
});
