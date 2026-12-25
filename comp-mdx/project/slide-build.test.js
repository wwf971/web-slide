import { linkIconSource, linkSelection, linkSelectionSet, slideGroupLinks } from './slide-link.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDocument } from 'yaml';
import { buildDraftApply, buildEntriesAdd, buildEntryMove, buildResolve } from './slide-build.js';
import { slideProjectInfoGet, slideLinkResolve, slidePageListGet, slideSectionListGet, slideTemplateOfPage } from './slide-project.js';
import { templateBuild, templateScenesBuild } from './slide-template.js';

function fixture() {
	const box = id => ({ id, renderer: { type: 'scene-box' }, size: { width: 1280, height: 720 } });
	const doc = parseDocument(JSON.stringify({
		version: 1, root: '/a', slide: { sectionList: [{ path: '/one/two/empty', label: 'Empty' }] },
		sceneList: [
			{ path: '/a', label: 'A', diagram: { nodes: [box('page')] } },
			{ path: '/b', label: 'B', diagram: { nodes: [box('page'), box('zoom')] } },
			{ path: '/c', label: 'C', diagram: {
				nodes: [box('page'), { id: 'go', link: '/b/zoom#item', data: { items: [{ link: '/a' }, { link: 'page:2' }, { link: 'page:next' }, { link: 'https://example.org' }] } }],
				connections: [{ link: '/a' }, { link: '/missing' }],
			} },
		],
	}));
	const short = buildEntriesAdd(doc, doc.toJS(), [], ['/c', '/b', '/c']);
	const full = buildEntriesAdd(doc, doc.toJS(), [], ['/a', '/b', '/c']);
	doc.setIn(['slide', 'buildTargetList'], doc.createNode([{ id: 'short', entries: short }, { id: 'full', entries: full }]));
	return parseDocument(doc.toString()).toJS();
}

test('targets share page IDs but have independent order, root, totals and links', () => {
	const project = fixture();
	const old = structuredClone(project);
	const { output, warnings } = buildResolve(project, 'short');
	assert.equal(output.root, '/c');
	assert.equal(output.slide.buildTargetList, undefined);
	assert.deepEqual(slidePageListGet(output).map(p => [p.label, p.number]), [['C', 1], ['B', 2]]);
	assert.equal(slideLinkResolve(output, '/c', 'page:next').path, '/b');
	const { nodes, connections } = output.sceneList[0].diagram;
	assert.equal(nodes[1].link, '/b/zoom#item');
	assert.equal(slideLinkResolve(output, '/c', nodes[1].link).path, '/b/zoom#item');
	assert.deepEqual(nodes[1].data.items.map(i => i.link), [undefined, '/b', 'page:next', 'https://example.org']);
	assert.deepEqual(connections, [{}, {}]);
	assert.deepEqual(warnings.map(w => w.destination), ['/a', '/missing']);
	assert.deepEqual(project, old);
	const [short, full] = project.slide.buildTargetList;
	assert.equal(short.entries[0].pageId, full.entries[2].pageId);
	short.entries = buildEntryMove(short.entries, 0, 1);
	assert.equal(buildResolve(project, 'short').output.root, '/b');
	assert.equal(buildResolve(project, 'full').output.root, '/a');
});

test('renames and moves keep target membership, deletion leaves a restorable entry even after path reuse', () => {
	const project = fixture();
	const page = project.sceneList[1];
	page.path = '/one/b';
	page.label = 'Renamed';
	assert.equal(buildResolve(project, 'short').rows[1].page.label, 'Renamed');
	project.sceneList[1] = { path: '/one/b', diagram: { nodes: [] } };
	for (const id of ['short', 'full']) {
		const build = buildResolve(project, id);
		assert.equal(build.deleted, 1);
		assert.equal(build.rows[1].page, undefined);
		assert.equal(build.rows[1].entry.label, 'B');
		assert.equal(build.output.sceneList.some(p => p.path === '/one/b'), false);
	}
	project.sceneList[1] = page;
	assert.equal(buildResolve(project, 'short').deleted, 0);
});

test('empty folders have parents, and copying a page never copies its target identity', () => {
	const project = fixture();
	const folders = slideSectionListGet(project).map(f => f.path);
	for (const path of ['/one', '/one/two', '/one/two/empty']) assert(folders.includes(path));
	const template = templateBuild(project, { label: 'Copy', paths: ['/a'] });
	assert.equal(template.pageList[0].slide?.pageId, undefined);
	assert.equal(slideTemplateOfPage(project, '/a').scene.slide?.pageId, undefined);
	template.pageList[0].slide = { pageId: 'legacy', note: 'keep' };
	const [copy] = templateScenesBuild({ data: template }, slideProjectInfoGet(project), '', ['/a'], { isCopy: true });
	assert.deepEqual(copy.slide, { note: 'keep' });
	assert(project.sceneList[0].slide.pageId);
});

test('preview a changed target without modifying the document, then commit its IDs once', () => {
	const value = fixture();
	value.sceneList.push({ path: '/new', label: 'New', diagram: { nodes: [] } });
	const original = structuredClone(value);
	const entries = buildEntriesAdd(null, value, value.slide.buildTargetList[0].entries, ['/new', '/new']);
	const order = buildEntryMove(entries, 2, 0);
	const preview = buildDraftApply(value, 'short', order);
	assert.deepEqual(value, original);
	assert.equal(buildResolve(preview, 'short').output.root, '/new');
	assert.deepEqual(preview.slide.buildTargetList[1], value.slide.buildTargetList[1]);
	const document = parseDocument(JSON.stringify(value));
	buildDraftApply(value, 'short', order, document);
	assert.deepEqual(document.toJS(), preview);
	assert.equal(preview.slide.buildTargetList[0].entries[0].sourcePath, undefined);
	assert.equal(preview.sceneList.at(-1).slide.pageId, order[0].pageId);
});

test('group links are inherited through nested groups, leaving explicit links and the editable scene intact', () => {
	const scene = { diagram: { nodes: [
		{ id: 'outer', group: { nodeIdList: ['inner'] }, link: '/a' },
		{ id: 'inner', group: { nodeIdList: ['image', 'shape'] } },
		{ id: 'image', data: { src: linkIconSource('back') } },
		{ id: 'shape', link: '/b' },
	] } };
	const rendered = slideGroupLinks(scene);
	assert.equal(rendered.diagram.nodes[2].link, '/a');
	assert.equal(rendered.diagram.nodes[3].link, '/b');
	assert.equal(scene.diagram.nodes[2].link, undefined);
	for (const kind of ['external', 'back', 'next', 'reset']) assert.match(decodeURIComponent(linkIconSource(kind)), /<svg .*<path /);
});

test('one link edit covers pictures, shapes and lines and can be removed cleanly', () => {
	const store = { nodes: [{ id: 'image' }, { id: 'shape' }], connections: [{ id: 'line' }],
		selectKeyList: ['node:image', 'node:shape', 'connection:line'] };
	const doc = parseDocument(JSON.stringify(store));
	const canvas = { change: fn => fn(), store: { changeApply: fn => fn(doc) } };
	const items = linkSelection(store);
	assert.equal(items.length, 3);
	linkSelectionSet(canvas, items, '/p');
	for (const { path } of items) assert.equal(doc.getIn([...path, 'link']), '/p');
	linkSelectionSet(canvas, items, '');
	assert.deepEqual(doc.toJS(), store);
});
