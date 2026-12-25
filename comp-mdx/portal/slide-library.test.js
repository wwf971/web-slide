import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { observable, runInAction } from 'mobx';
import { slideNodeCurrent, slidePageListGet } from '../project/slide-project.js';
import { slideEditSource } from './slide-edit-source.js';
import { SLIDE_EXAMPLE_LIST } from './slide-example.js';
import { SlideLibraryStore, slideTextBuild, slideTextParse } from './SlideLibraryStore.js';
import { slidePictureHold, slidePictureTextHold, slidePictureValueHold } from '../project/slide-picture-hold.js';
import { templateBuild } from '../project/slide-template.js';

// The library with nothing to write to (a page of its own, no storage), and the examples a new project is made from.

const dirExample = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'example');
const textOf = path => readFileSync(join(dirExample, path), 'utf8');

test('an offline or signed-out folder store never falls through to ordinary storage', async () => {
	let reads = 0;
	const projectStore = { list: async () => { reads++; throw new Error('Offline'); } };
	for (const access of ['none', 'full']) {
		const library = new SlideLibraryStore({ projectStore, accessGet: () => access });
		try {
			assert.equal(library.projectCreate({}), '');
			await library.foldersReady;
			assert.equal(library.isReadOnly, true);
			assert.equal(library.projectCreate({}), '');
			assert.equal(library.folderError, access === 'none' ? '' : 'Offline');
		} finally { library.dispose(); }
	}
	assert.equal(reads, 1);
});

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
		assert.ok(library.projectSave('test', next));
		return library.keepChainById.get('test');
	};
	try {
		await save();
		assert.equal(library.projectFailures.get('test'), 'Interrupted');
		service.assetWrite = async () => ({ code: 0, data: { versionId: 'b' } });
		await save();
		assert.match(library.projectFailures.get('test'), /does not match/);
		assert.equal(library.projectGet('test').text, next);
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
		assert.equal(library.projectFailures.size, 0);
		const reopened = new SlideLibraryStore({ service });
		assert.equal(reopened.projectGet('test').text, next);
		reopened.dispose();
	} finally { library.dispose(); }
});

test('old page settings reach the inspector and templates without changing authored text', () => {
	const nodes = [
		{ renderer: { type: 'slide-path' }, data: { isDeckShown: false } },
		{ renderer: { type: 'slide-toc' }, data: { scope: 'deck' } },
		{ renderer: { type: 'text' }, data: { text: 'scope: deck', isDeckShown: false } },
	];
	const source = JSON.stringify({ sceneList: [{ diagram: { nodes } }] });
	const current = slideEditSource(source);
	const edited = JSON.parse(current).sceneList[0].diagram.nodes;
	assert.deepEqual(edited, nodes.map(slideNodeCurrent));
	assert.deepEqual(edited.map(node => node.data), [{ isProjectShown: false }, { scope: 'project' }, nodes[2].data]);
	assert.equal(slideEditSource(current), current);
	const yaml = '# isDeckShown\nsceneList:\n  - diagram:\n      nodes:\n        - renderer: { type: slide-path }\n          data: { isDeckShown: false }\n';
	assert.equal(slideEditSource(yaml), yaml.replace('{ isDeckShown:', '{ "isProjectShown":'));
});

test('existing browser projects stay available when the library is saved in the new format', t => {
	const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
	const item = { id: 'kept', text: textOf('project/tour.yaml'), timeCreated: 12, timeChanged: 23 };
	let saved = JSON.stringify({ deckList: [item], templateList: [] });
	const storage = { getItem: () => saved, setItem: (_key, text) => { saved = text; } };
	Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
	t.after(() => {
		if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
		else delete globalThis.localStorage;
	});
	const library = new SlideLibraryStore();
	t.after(() => library.dispose());
	assert.equal(library.projectGet(item.id).text, item.text);
	assert.ok(library.projectCreate({ title: 'Another project' }));
	const result = JSON.parse(saved);
	assert.equal(result.projectList.length, 2);
	assert.deepEqual(result.projectList.find(one => one.id === item.id), item);
	assert.equal('deckList' in result, false);
});

test('a large browser project is saved whole or reports quota failure without dropping the last good copy', () => {
	const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
	let saved;
	const storage = { getItem: () => saved, setItem: (_key, text) => { saved = text; } };
	Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
	const library = new SlideLibraryStore();
	try {
		const id = library.projectCreate({ title: 'Photos' });
		const original = saved;
		const text = JSON.stringify({ title: 'Photos', sceneList: [], image: 'x'.repeat(2100000) });
		storage.setItem = () => { throw new Error('Storage full'); };
		assert.equal(library.projectSave(id, text), false);
		assert.equal(saved, original);
		assert.equal(library.projectFailures.get(id), 'Storage full');
		storage.setItem = (_key, value) => { saved = value; };
		assert.ok(library.projectSave(id, text));
		assert.equal(JSON.parse(saved).projectList[0].text, text);
		assert.equal(library.projectFailures.size, 0);
	} finally {
		library.dispose();
		if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
		else delete globalThis.localStorage;
	}
});

test('the examples a new project is made from are those of example/project, in their order, by their titles', () => {
	assert.deepEqual(SLIDE_EXAMPLE_LIST.map(example => example.key), parse(textOf('order.yaml')).project);
	for (const example of SLIDE_EXAMPLE_LIST) assert.equal(example.title, parse(textOf(`project/${example.key}.yaml`)).title);
});

test('a new project from the text of an example: whole, its own, its title free', () => {
	const library = new SlideLibraryStore();
	const text = textOf('project/tour.yaml');
	const idList = [library.projectCreate({ fromText: text }), library.projectCreate({ fromText: text })];
	assert.deepEqual(idList.map(id => library.projectSummaryGet(id).title), ['A tour of Slides', 'A tour of Slides 2']);
	const value = slideTextParse(library.projectGet(idList[0]).text).data;
	assert.deepEqual(value.sceneList, parse(text).sceneList);
	assert.equal(library.projectGet(idList[0]).isOwn, true);
	assert.equal(library.projectCreate({ fromText: '- a list: [' }), '');
	library.dispose();
});

test('a new project from a page template: one page, in the shape of the template', () => {
	const library = new SlideLibraryStore();
	const data = parse(textOf('template/big-number.yaml'));
	const value = slideTextParse(library.projectGet(library.projectCreate({ template: { id: 'x', name: data.label, data: { ...data, aspect: '4:3', pageWidth: 1280 } } })).text).data;
	const pageList = slidePageListGet(value);
	assert.equal(pageList.length, 1);
	assert.equal(pageList[0].label, data.scene.label);
	assert.equal(value.slide.aspect, '4:3');
	assert.equal(pageList[0].scene.diagram.nodes.length, data.scene.diagram.nodes.length);
	assert.deepEqual(pageList[0].scene.slide.from, { kind: 'template', id: 'x', name: data.label });
	library.dispose();
});

test('a mixed template is independent after reuse, moving folders and deleting the original', async () => {
	const { templateBuild, templateFolder, templateObjectsGet } = await import('../project/slide-template.js');
	const library = new SlideLibraryStore();
	const source = parse(textOf('project/last-copy.yaml'));
	const objects = templateObjectsGet(source.sceneList[0].diagram, ['node:flight']);
	const kit = templateBuild(source, { label: 'Kit', folder: '/Library / Favorites//', paths: ['/rule', '/race'], objects });
	assert.equal(kit.folder, 'Library/Favorites');
	assert.equal(templateFolder(' / / '), '');
	assert.deepEqual(kit.pageList.map(page => page.path), ['/race', '/rule']);
	assert.ok(objects.nodes.some(node => node.id === 'wing'));
	assert.ok(!objects.nodes.some(node => node.id === 'title' || node.id === 'page'));
	const id = library.templateCreate(kit);
	assert.ok(id);
	const projectId = library.projectCreate({ template: { id, name: 'Kit', data: library.templateDataGet(id) } });
	const text = library.projectGet(projectId).text;
	const pages = parse(text).sceneList;
	assert.deepEqual(pages.map(page => page.label), ['Kit', 'Two promises', 'One promise']);
	assert.equal(pages[0].diagram.nodes[0].id, 'page');
	assert.ok(library.templateEdit(id, 'Renamed', 'Work/Icons'));
	assert.equal(library.templateDataGet(id).folder, 'Work/Icons');
	assert.ok(library.templateDelete(id));
	assert.equal(library.projectGet(projectId).text, text);
	library.dispose();
});

test('an object template remaps nested members, internal lines and free endpoints without touching the source', async () => {
	const { templateObjectsGet, templateObjectsPlace } = await import('../project/slide-template.js');
	const diagram = parse(textOf('project/project-talk.yaml')).sceneList.find(scene => scene.path === '/approach/design').diagram;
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
	const { templateScenesBuild } = await import('../project/slide-template.js');
	const { slideProjectInfoGet } = await import('../project/slide-project.js');
	const data = parse(textOf('template/two-outcomes.yaml'));
	data.pageList[0].diagram.nodes[1].link = '/rule/detail';
	const placed = { nodes: [{ link: '/rule' }, { link: '/other' }] };
	const scenes = templateScenesBuild({ data }, slideProjectInfoGet({}), '/intro', ['/intro/one-promise'], { placed });
	assert.deepEqual(placed.nodes.map(node => node.link), ['/intro/one-promise-2', '/other']);
	assert.equal(scenes[1].path, '/intro/one-promise-2');
	assert.equal(scenes[0].diagram.nodes[1].link, '/intro/one-promise-2/detail');
	assert.equal(data.pageList[0].diagram.nodes[1].link, '/rule/detail');
});

test('clipboard duplicates a group in place with a fresh offset and preserves container coordinates', async () => {
	const { templateObjectsPlace } = await import('../project/slide-template.js');
	const { slideCopy, slidePaste } = await import('./slide-clipboard.js');
	const value = parse(textOf('project/last-copy.yaml'));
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
	const { templateScenesBuild } = await import('../project/slide-template.js');
	const { slideProjectInfoGet } = await import('../project/slide-project.js');
	const value = parse(textOf('project/self-jp.yaml'));
	const source = value.sceneList[1];
	const [copy] = templateScenesBuild({ data: { pageList: [source] } }, slideProjectInfoGet(value), '/self-jp', [source.path], { isCopy: true });
	assert.notEqual(copy.path, source.path);
	assert.equal(copy.slide.from, undefined);
	assert.deepEqual(copy.diagram, source.diagram);
	assert.notEqual(copy.diagram.nodes[0], source.diagram.nodes[0]);
	assert.equal(value.sceneList.length, 7);
});

test('a copy near the bottom right is offset back onto the page', async () => {
	const { templateObjectsPlace } = await import('../project/slide-template.js');
	const diagram = parse(textOf('project/last-copy.yaml')).sceneList[0].diagram;
	const objects = { nodes: [{ id: 'tile', position: { x: 1200, y: 650 }, size: { width: 80, height: 70 } }] };
	const placed = templateObjectsPlace(objects, diagram, { x: 640, y: 360 }, 20);
	assert.deepEqual(placed.nodes[0].position, { x: 1180, y: 630 });
});

test('citation stacks number across the page, support manual labels and keep URL targets safe', async () => {
	const { citationStart, citationRow, citationUrl, citationCheck } = await import('../project/slide-citation.js');
	const project = parse(textOf('project/self-jp.yaml'));
	for (const key of ['undergraduate','graduate']) {
		const scene = project.sceneList.find(page => page.path === '/self-jp/' + key);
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

// ---------- pictures held aside while a project is edited (doc/slide-project.md#pictures-held-aside) ----------

test('whatever the library takes is kept with its pictures written back, and never without one', () => {
	const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
	let saved;
	Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => saved, setItem: (_key, text) => { saved = text; } } });
	const library = new SlideLibraryStore();
	try {
		const photo = `data:image/jpeg;base64,${Buffer.from('a photograph '.repeat(4000)).toString('base64')}`;
		const project = {
			version: 1, title: 'Photos', slide: { aspect: '16:9', pageWidth: 1280 },
			sceneList: [{ path: '/a', label: 'A', diagram: { nodes: [
				{ id: 'page', renderer: { type: 'scene-box' }, position: { x: 0, y: 0 }, size: { width: 1280, height: 720 }, data: { name: 'Page', ratio: '16:9' }, handles: [] },
				{ id: 'picture', renderer: { type: 'card-image' }, position: { x: 40, y: 40 }, size: { width: 300, height: 200 }, data: { src: photo, alt: 'a photograph' }, handles: [] },
			] } }],
		};
		const text = slideTextBuild(project);
		// the project as an editor holds it: short, the photograph named by a url of the page
		const held = slidePictureTextHold(text);
		assert.ok(held.length < 2000 && held.includes('blob:'));
		// a project saved from an editor
		const id = library.projectCreate({ title: 'Photos' });
		assert.ok(library.projectSave(id, held));
		assert.deepEqual(slideTextParse(library.projectGet(id).text).data, project);
		assert.ok(!saved.includes('blob:'), 'what the browser keeps names no held picture');
		assert.ok(JSON.parse(saved).projectList[0].text.includes(photo));
		// a project given whole, as held
		const made = library.projectCreateFromText(held);
		assert.equal(made.code, 0);
		assert.deepEqual(slideTextParse(library.projectGet(made.data.id).text).data, project);
		// a template kept from a project being edited (its values as the editor holds them)
		const templateId = library.templateCreate(templateBuild(slidePictureValueHold(project), { label: 'With a photo', paths: ['/a'] }));
		assert.ok(templateId);
		assert.ok(library.templateGet(templateId).text.includes(photo));
		assert.ok(!library.templateGet(templateId).text.includes(slidePictureHold(photo)));
		// a picture held nowhere (the page that held it is gone): not kept, the project as it was, the reason said
		const kept = library.projectGet(id).text;
		const lost = held.replace(/blob:[^\s"']+/, 'blob:nodedata:00000000-0000-0000-0000-000000000000');
		assert.equal(library.projectSave(id, lost), false);
		assert.equal(library.projectGet(id).text, kept);
		assert.match(library.projectFailures.get(id), /no longer held by this page/);
		assert.equal(library.projectCreateFromText(lost).code, -1);
		assert.ok(!saved.includes('blob:'));
		// saved again as it should be: the failure is gone
		assert.ok(library.projectSave(id, held));
		assert.equal(library.projectFailures.size, 0);
	} finally {
		library.dispose();
		if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
		else delete globalThis.localStorage;
	}
});

