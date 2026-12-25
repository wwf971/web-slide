import test from 'node:test';
import assert from 'node:assert/strict';
import {
	slideAnimationListGet, slideAspectRead, slideProjectInfoGet, slideProjectNew, slideProjectProblemListGet, slideLinkResolve, slideOutlineGet, slidePageBoxBuild, slidePageFromTemplate, slidePageListGet,
	slidePathNormalize, slidePathParent, slidePlaceRead, slideSectionListGet, slideSegmentFree, slideSegmentOf, slideStateListGet, slideStatePathOf, slideTemplateOfPage, slideTemplateRead,
} from './slide-project.js';
import { slideNumberFormatFill, slideNumberTextGet } from './slide-number.js';

const box = (id, x = 0, y = 0, width = 1280, name) => ({ id, renderer: { type: 'scene-box' }, position: { x, y }, size: { width, height: width * 9 / 16 }, data: { name, ratio: '16:9' }, handles: [] });
const page = (path, label, extra = {}, nodeList = []) => ({ path, label, slide: extra, diagram: { nodes: [box('page', 0, 0, 1280, 'Page'), ...nodeList] } });

const project = {
	version: 1, title: 'A talk',
	slide: { aspect: '16:9', numbering: { start: 1, format: '{page} / {pageCount}', ruleList: [{ section: '/appendix', format: 'A-{pageInSection}' }] }, sectionList: [{ path: '/intro', label: 'Introduction' }, { path: '/empty', label: 'Nothing yet' }] },
	sceneList: [
		page('/cover', 'Cover', { number: { isCounted: false } }),
		page('/intro/why', 'Why'),
		page('/intro/how', 'How', { animationList: [{ id: 'walk', start: 'next', stepList: [{ state: 'zoom', second: 0.4 }, { state: 'gone' }, ''] }] }, [box('zoom', 100, 100, 640, 'The detail')]),
		page('/appendix/data', 'Data'),
		page('/appendix/more', 'More', { number: { text: 'Z' } }),
		{ path: '/views', label: 'No page', viewList: [] },
	],
};

test('paths', () => {
	assert.equal(slidePathNormalize('a//b/'), '/a/b');
	assert.equal(slidePathParent('/a/b'), '/a');
	assert.equal(slidePathParent('/a'), '');
	assert.equal(slideSegmentOf('Hello, World!'), 'hello-world');
	assert.equal(slideSegmentOf('  '), 'page');
	assert.equal(slideSegmentFree('/a', 'p', ['/a/p', '/a/p-2']), 'p-3');
});

test('the shape of a project', () => {
	assert.equal(slideAspectRead('16:9'), 16 / 9);
	assert.equal(slideAspectRead('4/3'), 4 / 3);
	assert.equal(slideAspectRead('wide'), null);
	assert.deepEqual(slideProjectInfoGet(project).pageSize, { width: 1280, height: 720 });
	assert.deepEqual(slideProjectInfoGet({ slide: { aspect: '4:3', pageWidth: 1000 } }).pageSize, { width: 1000, height: 750 });
});

test('pages, sections, numbers', () => {
	const pageList = slidePageListGet(project);
	assert.deepEqual(pageList.map(one => one.path), ['/cover', '/intro/why', '/intro/how', '/appendix/data', '/appendix/more']);
	assert.deepEqual(pageList.map(one => one.number), [null, 1, 2, 3, 4]);
	assert.deepEqual(pageList.map(one => one.numberInSection), [null, 1, 2, 1, 2]);
	assert.deepEqual(pageList.map(one => one.indexInSection), [0, 0, 1, 0, 1]);
	assert.equal(pageList[1].sectionLabel, 'Introduction');
	assert.deepEqual(slideSectionListGet(project).map(one => [one.path, one.label, one.pageCount]), [['', '', 1], ['/intro', 'Introduction', 2], ['/appendix', 'appendix', 2], ['/empty', 'Nothing yet', 0]]);
});

test('states and their paths', () => {
	const how = slidePageListGet(project)[2];
	assert.deepEqual(slideStateListGet(how.scene).map(one => [one.id, one.label, one.isDefault]), [['page', 'Page', true], ['zoom', 'The detail', false]]);
	assert.equal(slideStatePathOf('/intro/how', 'zoom', how.scene), '/intro/how/zoom');
	assert.equal(slideStatePathOf('/intro/how', 'page', how.scene), '/intro/how');
	assert.equal(slideStatePathOf('/intro/how', ''), '/intro/how');
	assert.deepEqual([slidePlaceRead(project, '/intro/how/zoom').kind, slidePlaceRead(project, '/intro/how/zoom').stateId], ['state', 'zoom']);
	assert.equal(slidePlaceRead(project, '/intro/how').kind, 'page');
	assert.equal(slidePlaceRead(project, '/intro').kind, 'section');
	assert.equal(slidePlaceRead(project, '/intro/how/page').kind, 'none');
	assert.equal(slidePlaceRead(project, '/nowhere').kind, 'none');
});

test('animations keep the steps naming a state of the page', () => {
	const [walk] = slideAnimationListGet(slidePageListGet(project)[2].scene);
	assert.equal(walk.start, 'next');
	assert.deepEqual(walk.stepList.map(step => [step.state, step.second]), [['zoom', 0.4], ['', 0.6]]);
	assert.equal(slideProjectProblemListGet(project).filter(one => one.kind === 'animation-state').length, 1);
});

test('links', () => {
	assert.deepEqual(slideLinkResolve(project, '/intro/why', 'page:next'), { kind: 'path', path: '/intro/how' });
	assert.deepEqual(slideLinkResolve(project, '/cover', 'page:prev'), { kind: 'none' });
	assert.deepEqual(slideLinkResolve(project, '/intro/how/zoom', 'page:last'), { kind: 'path', path: '/appendix/more' });
	assert.deepEqual(slideLinkResolve(project, '/cover', 'page:2'), { kind: 'path', path: '/intro/how' });
	assert.deepEqual(slideLinkResolve(project, '/intro/how', 'state:zoom'), { kind: 'path', path: '/intro/how/zoom' });
	assert.deepEqual(slideLinkResolve(project, '/intro/how/zoom', 'state:'), { kind: 'path', path: '/intro/how' });
	assert.deepEqual(slideLinkResolve(project, '/intro/how', 'state:next'), { kind: 'path', path: '/intro/how/zoom' });
	assert.deepEqual(slideLinkResolve(project, '/intro/how/zoom', 'state:next'), { kind: 'path', path: '/intro/how' });
	assert.deepEqual(slideLinkResolve(project, '/intro/how', 'animation:walk'), { kind: 'animation', pagePath: '/intro/how', id: 'walk' });
	assert.deepEqual(slideLinkResolve(project, '/intro/how', 'overview:'), { kind: 'overview' });
	assert.deepEqual(slideLinkResolve(project, '/intro/how', '/appendix/data'), { kind: 'path', path: '/appendix/data' });
	assert.equal(slideLinkResolve(project, '/intro/how', '/nowhere'), null);
	assert.deepEqual(slideLinkResolve(project, '/intro/how', 'https://example.com'), { kind: 'url', url: 'https://example.com' });
	assert.equal(slideLinkResolve(project, '/intro/how', 'javascript:alert(1)'), null);
});

test('page numbers as words', () => {
	assert.equal(slideNumberFormatFill('{page:03} {page:roman} {page:ALPHA} {other}', { page: 4 }), '004 iv D {other}');
	assert.equal(slideNumberTextGet(project, '/intro/how'), '2 / 4');
	assert.equal(slideNumberTextGet(project, '/cover'), '');
	assert.equal(slideNumberTextGet({ ...project, slide: { numbering: { ruleList: [{ isCounted: false, format: 'cover' }] } } }, '/cover'), 'cover');
	assert.equal(slideNumberTextGet(project, '/appendix/data'), 'A-1');
	assert.equal(slideNumberTextGet(project, '/appendix/more'), 'Z');
	assert.equal(slideNumberTextGet(project, '/intro/how/zoom', '{section}.{pageInSection} {state}'), '1.2 The detail');
	assert.equal(slideNumberTextGet(project, '/intro/why', '{sectionLabel} · {index}/{sectionCount}'), 'Introduction · 2/2');
});

test('a box of another shape is a problem said, not repaired', () => {
	const bad = { ...project, sceneList: [{ path: '/p', label: 'P', diagram: { nodes: [{ id: 'page', renderer: { type: 'scene-box' }, position: { x: 0, y: 0 }, size: { width: 800, height: 600 }, data: {} }] } }, { path: '/q', label: 'Q', diagram: { nodes: [] } }] };
	assert.deepEqual(slideProjectProblemListGet(bad).map(one => one.kind), ['box-ratio', 'box-missing']);
	assert.deepEqual(slideProjectProblemListGet(slideProjectNew()), []);
});

test('a new project, a template of a page, a page made from it', () => {
	const made = slideProjectNew({ title: 'New', aspect: '4:3' });
	const info = slideProjectInfoGet(made);
	assert.deepEqual(info.pageSize, { width: 1280, height: 960 });
	assert.deepEqual(slidePageBoxBuild(info.pageSize, info.aspect).size, { width: 1280, height: 960 });
	const template = slideTemplateOfPage(project, '/intro/how', { label: 'Zoomed' });
	assert.equal(slideTemplateRead(template).code, 0);
	assert.equal(template.scene.slide.number, undefined);
	const scene = slidePageFromTemplate(template, info, { path: '/b/new', from: { kind: 'template', name: 'Zoomed' } });
	assert.equal(scene.path, '/b/new');
	assert.equal(scene.slide.from.name, 'Zoomed');
	const [pageBox, zoom] = scene.diagram.nodes;
	assert.deepEqual(pageBox.size, { width: 1280, height: 960 });
	assert.equal(pageBox.data.ratio, '4:3');
	// 720 high became 960 high: what stood at y 100 stands at 133.33, and the box keeps the shape of the project
	assert.deepEqual(zoom.position, { x: 100, y: 133.33 });
	assert.deepEqual(zoom.size, { width: 640, height: 480 });
	assert.equal(slideTemplateRead({ scene: {} }).code, -1);
});

test('the outline', () => {
	const outline = slideOutlineGet(project);
	assert.equal(outline.pageCount, 5);
	assert.deepEqual(outline.sectionList[1].pageList[1].stateList, [{ id: 'zoom', label: 'The detail' }]);
	assert.equal(outline.sectionList[1].pageList[1].animationList[0].stepCount, 2);
});

test('each icon insertion keeps its own editable shapes together, even when ids are taken', async () => {
	const { slideIconBuild } = await import('./slide-icon.js');
	const nodes = [{ id: 'agent-head' }];
	for (const kind of ['agent', 'agent', 'developer', 'user']) {
		const [group, ...parts] = slideIconBuild(kind, kind, 100, 200, nodes);
		assert.deepEqual(group.group.nodeIdList, parts.map(part => part.id));
		assert.ok(parts.length >= 2 && parts.every(part => part.renderer.type === 'shape' && part.size.width >= 12 && part.size.height >= 12));
		nodes.push(group, ...parts);
	}
	assert.equal(new Set(nodes.map(node => node.id)).size, nodes.length);
});

test('a focus link uses two objects of the current page and toggles without navigating', async () => {
	const { SlidePlayStore } = await import('../view/SlidePlayStore.js');
	const frame = { id: 'diagram', renderer: { type: 'shape' } };
	const detail = { id: 'api', renderer: { type: 'shape' } };
	const value = { sceneList: [page('/here', 'Here', {}, [frame, detail]), page('/there', 'There')] };
	const link = 'focus:diagram/api';
	assert.deepEqual(slideLinkResolve(value, '/here', link), { kind: 'focus', focus: { frame: 'diagram', part: 'api' } });
	for (const bad of ['focus:diagram', 'focus:/api', 'focus:diagram/gone', 'focus:diagram/api/other']) {
		assert.equal(slideLinkResolve(value, '/here', bad).kind, 'none');
	}
	assert.equal(slideLinkResolve(value, '/there', link).kind, 'none');
	const store = { pathCurrent: '/here', pathSet(path) { this.pathCurrent = path; return true; } };
	const play = new SlidePlayStore({ value, store, transitionRef: { current: null } });
	assert.equal(play.linkOpen(link), true);
	assert.equal(play.focus.part, 'api');
	assert.equal(play.path, '/here');
	play.linkOpen(link);
	assert.equal(play.focus, null);
	play.linkOpen(link);
	play.linkOpen('focus:');
	assert.equal(play.focus, null);
	play.linkOpen(link);
	await play.go('/there');
	assert.equal(play.focus, null);
	play.dispose();
});

test('local zoom fits the measured bounds of nested groups within a stationary frame', async () => {
	const { slideFocusLayout } = await import('./slide-focus.js');
	const nodes = [{ id: 'inner', group: { nodeIdList: ['a', 'b'] } }, { id: 'outer', group: { nodeIdList: ['inner'] } }];
	const boxes = {
		frame: { x: 100, y: 200, width: 400, height: 300 },
		a: { x: 140, y: 270, width: 120, height: 20 },
		b: { x: 230, y: 300, width: 110, height: 70 },
	};
	const layout = () => slideFocusLayout(nodes, { frame: 'frame', part: 'outer' }, id => boxes[id]);
	assert.deepEqual(layout(), {
		box: boxes.frame, detail: { x: 140, y: 270, width: 200, height: 100 },
		zoom: 2, dx: -80, dy: -90, inset: [70, 160, 130, 40],
	});
	boxes.b.x = 490;
	assert.equal(layout(), null);
	delete boxes.frame;
	assert.equal(layout(), null);
});
