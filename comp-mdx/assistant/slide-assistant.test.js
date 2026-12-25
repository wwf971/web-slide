import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	SLIDE_BOX_TYPE, slideProjectInfoGet, slideProjectNew, slideProjectProblemListGet, slidePageBlankNodeListBuild, slidePageDiagramBuild, slidePageFromTemplate, slidePageGet, slidePageListGet, slidePathJoin, slidePathLast, slidePathNormalize,
	slidePathParent, slideSectionListGet, slideSegmentFree, slideSegmentOf, slideStateListGet, slideTemplateOfPage,
} from '../project/slide-project.js';
import {
	slideAssistantAnimationListRead, slideAssistantChangeApply, slideAssistantLayoutProblemListGet, slideAssistantNodeListRead, slideAssistantPageRectGet,
} from './slide-assistant-change.js';
import { slideAssistantConfirmModeRead, slideAssistantParamRead } from './slide-assistant-confirm.js';
import { SLIDE_ASSISTANT_KIND_LIST, SLIDE_ASSISTANT_RESUME_HINT, SLIDE_ASSISTANT_SYSTEM_TEXT, slideAssistantContextTextGet, slideAssistantToolListBuild } from './slide-assistant-tool.js';

const clone = value => JSON.parse(JSON.stringify(value));
const TYPE_LIST = [SLIDE_BOX_TYPE, 'text', 'shape', 'color-block', 'card-image', 'card-comp', 'table', 'card-note', 'scene-link', 'slide-number', 'slide-path', 'slide-nav', 'slide-progress', 'slide-toc', 'slide-state', 'slide-citations'];
const PICTURE = `data:image/png;base64,${'A'.repeat(900)}`;

// ---------- an app that is no page: projects in memory, each with an editor of plain values ----------

// the editor of a project as the tools use it (portal/SlideEditorStore.js), over a value and a list of steps
function editorMake(app, projectId, valueFirst, isOwn) {
	const editor = {
		projectId, value: clone(valueFirst), valueSaved: clone(valueFirst), message: '', pagePath: slidePageListGet(valueFirst)[0]?.path ?? '', past: [], future: [],
		get info() { return slideProjectInfoGet(editor.value); },
		get pageList() { return slidePageListGet(editor.value); },
		get sectionList() { return slideSectionListGet(editor.value); },
		get page() { return editor.pageList.find(page => page.path === editor.pagePath) ?? null; },
		get isReadable() { return true; },
		get readOnlyReason() { return app.projectChangeReasonGet(projectId); },
		get isEditable() { return editor.readOnlyReason === ''; },
		get isDirty() { return JSON.stringify(editor.value) !== JSON.stringify(editor.valueSaved); },
		session: {
			get isUndoAvailable() { return editor.past.length > 0; },
			get isRedoAvailable() { return editor.future.length > 0; },
			get undoLabel() { return editor.past.at(-1)?.label ?? ''; },
			get redoLabel() { return editor.future.at(-1)?.label ?? ''; },
		},
		// one step: all of it or, when it throws, none, its reason said
		change(label, run) {
			const next = clone(editor.value);
			let made;
			try {
				made = run(next);
			} catch (error) {
				editor.message = String(error.message);
				return null;
			}
			editor.message = '';
			editor.past.push({ value: editor.value, label });
			editor.future = [];
			editor.value = next;
			return made ?? true;
		},
		sceneIndexOf: (value, path) => value.sceneList.findIndex(scene => slidePathNormalize(scene.path) === path),
		pageOpen(path) {
			if (!editor.pageList.some(page => page.path === slidePathNormalize(path))) return false;
			editor.pagePath = slidePathNormalize(path);
			return true;
		},
		save() {
			if (!editor.isEditable) { editor.message = editor.readOnlyReason; return false; }
			editor.valueSaved = clone(editor.value);
			app.savedList.push(projectId);
			return true;
		},
		undo() {
			const step = editor.past.pop();
			if (!step) return false;
			editor.future.push({ value: editor.value, label: step.label });
			editor.value = step.value;
			if (!editor.page) editor.pagePath = editor.pageList[0]?.path ?? '';
			return true;
		},
		redo() {
			const step = editor.future.pop();
			if (!step) return false;
			editor.past.push({ value: editor.value, label: step.label });
			editor.value = step.value;
			return true;
		},
		projectSet(keyPath, valueGiven) {
			return editor.change(`Project: ${keyPath}`, (value) => {
				const keyList = keyPath.split('.');
				let at = value;
				for (const key of keyList.slice(0, -1)) { at[key] ??= {}; at = at[key]; }
				if (valueGiven === '' || valueGiven === null || valueGiven === undefined) delete at[keyList.at(-1)]; else at[keyList.at(-1)] = valueGiven;
			});
		},
		aspectSet(aspect) {
			return editor.change(`Every page ${aspect}`, (value) => {
				value.slide.aspect = aspect;
				const ratio = slideProjectInfoGet(value).ratio;
				for (const scene of value.sceneList) for (const node of scene.diagram?.nodes ?? []) if (node.renderer?.type === SLIDE_BOX_TYPE) { node.size.height = Math.round((node.size.width / ratio) * 100) / 100; node.data.ratio = aspect; }
			});
		},
		sectionLabelSet(path, label) {
			return editor.change(`Section ${path}`, (value) => {
				value.slide.sectionList ??= [];
				const found = value.slide.sectionList.find(section => slidePathNormalize(section.path) === slidePathNormalize(path));
				if (found) found.label = label; else value.slide.sectionList.push({ path: slidePathNormalize(path), label });
			});
		},
		sectionCreate(label = 'New section', { isPageMade = true } = {}) {
			const pathTakenList = [...editor.pageList.map(page => page.path), ...editor.sectionList.map(section => section.path)];
			const sectionPath = slidePathJoin('', slideSegmentFree('', slideSegmentOf(label, 'section'), pathTakenList));
			const made = editor.change(`New section ${label}`, (value) => { value.slide.sectionList ??= []; value.slide.sectionList.push({ path: sectionPath, label }); return sectionPath; });
			if (!made) return null;
			return isPageMade ? editor.pageCreate({ sectionPath, afterPath: '' }) : sectionPath;
		},
		sectionRemove(path) {
			const normalized = slidePathNormalize(path);
			return editor.change(`Remove the section ${normalized}`, (value) => {
				const kept = value.sceneList.filter(scene => !slidePathNormalize(scene.path).startsWith(`${normalized}/`));
				if (kept.length === 0) throw new Error('A project keeps at least one page.');
				value.sceneList = kept;
				value.slide.sectionList = (value.slide.sectionList ?? []).filter(section => slidePathNormalize(section.path) !== normalized);
			});
		},
		pageInsertIndexOf(value, sectionPath, afterPath) {
			if (afterPath) {
				const at = editor.sceneIndexOf(value, slidePathNormalize(afterPath));
				if (at >= 0) return at + 1;
			}
			let at = -1;
			value.sceneList.forEach((scene, index) => { if (slidePathParent(slidePathNormalize(scene.path)) === sectionPath) at = index; });
			return at >= 0 ? at + 1 : value.sceneList.length;
		},
		pageCreate({ sectionPath = editor.page?.sectionPath ?? '', afterPath = '', label = '', template = null, nodeList = null, slide = null } = {}) {
			const section = sectionPath ? slidePathNormalize(sectionPath) : '';
			const labelUsed = String(label || template?.data?.scene?.label || 'New page');
			const pathTakenList = [...editor.pageList.map(page => page.path), ...editor.sectionList.map(one => one.path)];
			const path = slidePathJoin(section, slideSegmentFree(section, slideSegmentOf(labelUsed), pathTakenList));
			const info = editor.info;
			const scene = template
				? slidePageFromTemplate(template.data, info, { path, label: label || template.data.scene.label, from: { kind: 'template', id: template.id ?? '', name: template.name ?? '' } })
				: { path, label: labelUsed, isTitleHidden: true, ...(slide ? { slide } : {}), diagram: slidePageDiagramBuild(info, nodeList ?? slidePageBlankNodeListBuild(info, labelUsed)) };
			const made = editor.change(`New page ${path}`, (value) => { value.sceneList.splice(editor.pageInsertIndexOf(value, section, afterPath), 0, scene); return path; });
			if (!made) return null;
			editor.pageOpen(path);
			return path;
		},
		pageDuplicate(pagePath) {
			const page = slidePageGet(editor.value, pagePath);
			if (!page) return null;
			const path = slidePathJoin(page.sectionPath, slideSegmentFree(page.sectionPath, slidePathLast(page.path), editor.pageList.map(one => one.path)));
			const scene = { ...clone(page.scene), path, label: `${page.label} (copy)` };
			const made = editor.change(`Copy of ${page.path}`, (value) => { value.sceneList.splice(editor.sceneIndexOf(value, page.path) + 1, 0, scene); return path; });
			if (made) editor.pageOpen(path);
			return made;
		},
		pageRemove(pagePath) {
			const made = editor.change(`Remove ${pagePath}`, (value) => {
				const at = editor.sceneIndexOf(value, slidePathNormalize(pagePath));
				if (at < 0) throw new Error(`${pagePath} is no page.`);
				value.sceneList.splice(at, 1);
			});
			if (made && !editor.page) editor.pagePath = editor.pageList[0]?.path ?? '';
			return made;
		},
		pageLabelSet(pagePath, label) {
			return editor.change(`Label of ${pagePath}`, (value) => { value.sceneList[editor.sceneIndexOf(value, slidePathNormalize(pagePath))].label = label; });
		},
		pageMoveTo(pagePath, sectionPath, beforePath = '') {
			const from = slidePathNormalize(pagePath);
			const section = sectionPath ? slidePathNormalize(sectionPath) : '';
			const isMoved = slidePathParent(from) !== section;
			const path = isMoved ? slidePathJoin(section, slideSegmentFree(section, slidePathLast(from), [...editor.pageList.map(page => page.path), ...editor.sectionList.map(one => one.path)])) : from;
			const made = editor.change(`Move ${from}`, (value) => {
				const [scene] = value.sceneList.splice(editor.sceneIndexOf(value, from), 1);
				scene.path = path;
				const before = beforePath ? editor.sceneIndexOf(value, slidePathNormalize(beforePath)) : -1;
				value.sceneList.splice(before >= 0 ? before : editor.pageInsertIndexOf(value, section, ''), 0, scene);
				return path;
			});
			if (made && editor.pagePath === from) editor.pagePath = path;
			return made;
		},
		pageSlideSet(pagePath, keyPath, valueGiven) {
			return editor.change(`${pagePath}: ${keyPath}`, (value) => {
				const index = editor.sceneIndexOf(value, slidePathNormalize(pagePath));
				if (index < 0) throw new Error(`${pagePath} is no page.`);
				const keyList = ['slide', ...keyPath.split('.')];
				let at = value.sceneList[index];
				for (const key of keyList.slice(0, -1)) { at[key] ??= {}; at = at[key]; }
				if (valueGiven === '' || valueGiven === null || valueGiven === undefined) delete at[keyList.at(-1)]; else at[keyList.at(-1)] = valueGiven;
			});
		},
		pageNodesChange(pagePath, change, label) {
			return editor.change(label, (value) => {
				const index = editor.sceneIndexOf(value, slidePathNormalize(pagePath));
				if (index < 0) throw new Error(`${pagePath} is no page.`);
				value.sceneList[index].diagram.nodes = change(clone(value.sceneList[index].diagram?.nodes ?? []));
			});
		},
		animationListSet(pagePath, list) { return editor.pageSlideSet(pagePath, 'animationList', list.length ? list : ''); },
		templateSave(pagePath, { label = '', description = '' } = {}) {
			const template = slideTemplateOfPage(editor.value, pagePath, { label, description });
			if (!template) return '';
			return app.templateAdd(template);
		},
	};
	return editor;
}

function appMake() {
	const app = {
		here: { place: 'home', projectId: '', path: '' }, projectList: [], templateList: [], editorById: new Map(), count: 0, savedList: [], deletedList: [], waitCount: 0, makeRefusedReason: '',
		projectAdd(value, isOwn = true) {
			app.count += 1;
			const project = { id: `d${app.count}`, value, isOwn };
			app.projectList.push(project);
			return project.id;
		},
		templateAdd(data) {
			app.count += 1;
			app.templateList.push({ id: `t${app.count}`, isOwn: true, data });
			return `t${app.count}`;
		},
		projectChangeReasonGet(id) {
			const project = app.projectList.find(one => one.id === id);
			if (!project) return 'There is no such project.';
			return project.isOwn ? '' : 'This project comes with the app: start from a copy of it to change it.';
		},
	};
	const projectGet = id => app.projectList.find(project => project.id === id) ?? null;
	const editorGet = (id) => {
		const project = projectGet(id);
		if (!project) return null;
		if (!app.editorById.has(id)) app.editorById.set(id, editorMake(app, id, project.value, project.isOwn));
		return app.editorById.get(id);
	};
	app.host = {
		hereGet: () => ({ ...app.here }),
		projectListGet: () => app.projectList.map((project) => {
			const value = project.isOwn ? editorGet(project.id).value : project.value;
			return { id: project.id, title: slideProjectInfoGet(value).title, pageCount: slidePageListGet(value).length, aspect: slideProjectInfoGet(value).aspect, isOwn: project.isOwn, timeChanged: 0 };
		}),
		projectValueGet: (id) => {
			const project = projectGet(id);
			return project ? (project.isOwn ? editorGet(id).value : project.value) : null;
		},
		projectChangeReasonGet: id => app.projectChangeReasonGet(id),
		makeRefusedReasonGet: () => app.makeRefusedReason,
		templateListGet: () => app.templateList.map(template => ({ id: template.id, label: template.data.label, description: template.data.description, aspect: template.data.aspect, isOwn: template.isOwn, nodeCount: template.data.scene.diagram.nodes.length - 1 })),
		templateGet: (id) => {
			const template = app.templateList.find(one => one.id === id);
			return template ? { id, name: template.data.label, data: template.data } : null;
		},
		editorGet,
		projectOpen: async (id) => {
			if (!projectGet(id)) return { code: -3, message: `there is no project with the id ${id}` };
			app.here = { place: 'project', projectId: id, path: '' };
			return { code: 0, message: '' };
		},
		homeOpen: async () => { app.here = { place: 'home', projectId: '', path: '' }; return { code: 0, message: '' }; },
		projectPlay: async (id, path) => { app.here = { place: 'play', projectId: id, path }; return { code: 0, message: '' }; },
		projectCreate: ({ title, aspect, fromId }) => {
			const from = fromId ? app.host.projectValueGet(fromId) : null;
			if (fromId && !from) return { code: -1, message: 'the project to copy does not read' };
			const id = app.projectAdd(from ? { ...clone(from), title } : slideProjectNew({ title, aspect }));
			return { code: 0, message: '', data: { id } };
		},
		projectDelete: (id) => {
			if (!projectGet(id)?.isOwn) return { code: -3, message: 'none' };
			app.deletedList.push(id);
			app.projectList = app.projectList.filter(project => project.id !== id);
			return { code: 0, message: '' };
		},
		canvasWait: async () => { app.waitCount += 1; return true; },
	};
	return app;
}

// the tools over an app, what each is asked about first, and the pictures they answer
function toolsMake({ askedSet = new Set(['delete', 'create']), diagramCheck = null } = {}) {
	const app = appMake();
	const shotList = [];
	const shot = { boxList: [], isFitted: false, isWhole: true };
	const toolList = slideAssistantToolListBuild({
		host: app.host,
		confirm: { isAsked: kind => askedSet.has(kind) },
		pictureAnswer: (value, imageList) => ({ value, imageList }),
		shotTake: async (option) => { shotList.push(option); return { url: 'data:image/png;base64,AAAA', width: 1280, height: 720, ...shot }; },
		typeList: TYPE_LIST,
		diagramCheck,
	});
	const tool = name => toolList.find(one => one.name === name);
	const run = (name, args = {}) => tool(name).run(args);
	return { app, host: app.host, toolList, tool, run, shotList, shot, askedSet };
}

const text = (id, x, y, words, more = {}) => ({ id, renderer: { type: 'text' }, position: { x, y }, size: { width: 800, height: 'auto' }, data: { text: words, textPx: 24, ...more } });

// ---------- what stands on a page changed by operations ----------

test('a page changed by operations: one step, all or none, with a report', () => {
	const pageNodeList = slidePageDiagramBuild(slideProjectInfoGet(slideProjectNew()), [{ id: 'title', renderer: { type: 'text' }, position: { x: 76.8, y: 57.6 }, data: { text: 'Title', textPx: 40 }, handles: [] }]).nodes;
	const changed = slideAssistantChangeApply(pageNodeList, [
		{ op: 'nodeSet', id: 'title', data: { text: 'What we measured', weight: 'bold' }, size: { width: 1120, height: 'auto' } },
		{ op: 'nodeAdd', node: text('body', 80, 180, '• one\n• two') },
		{ op: 'nodeAdd', node: { renderer: { type: 'shape' }, position: { x: 0, y: 0 }, size: { width: 1280, height: 140 }, depth: 1, data: { shape: 'rect', strokeWidth: 0 }, style: { fill: '#0f172a' } }, beforeId: 'title' },
		{ op: 'nodeAdd', node: { id: 'number', renderer: { type: 'slide-number' }, position: { x: 1040, y: 668 }, size: { width: 160, height: 28 }, data: { format: '{page} / {pageCount}' } } },
		{ op: 'nodeSet', id: 'body', position: { x: 80, y: 200 }, link: 'page:next' },
		{ op: 'nodeRemove', id: 'number' },
	], { typeList: TYPE_LIST });
	assert.equal(changed.code, 0, changed.message);
	const { nodeList, report } = changed.data;
	assert.deepEqual(nodeList.map(node => node.id), ['page', 'shape-1', 'title', 'body']);
	assert.deepEqual(report.idMadeList, ['shape-1']);
	assert.equal(report.nodeCount, 3);
	const byId = new Map(nodeList.map(node => [node.id, node]));
	// data is merged, the size given, the place kept
	assert.deepEqual(byId.get('title'), { id: 'title', renderer: { type: 'text' }, position: { x: 76.8, y: 57.6 }, size: { width: 1120, height: 'auto' }, data: { text: 'What we measured', textPx: 40, weight: 'bold' }, handles: [] });
	assert.deepEqual(byId.get('body').position, { x: 80, y: 200 });
	assert.equal(byId.get('body').link, 'page:next');
	assert.equal(byId.get('shape-1').depth, 1);
	assert.deepEqual(report.warningList, []);
	assert.deepEqual(byId.get('shape-1').style, { fill: '#0f172a' });
	assert.deepEqual(byId.get('shape-1').handles, []);
	// the box of the page is as it was
	assert.deepEqual(nodeList[0], pageNodeList[0]);
	// what was given is not changed
	assert.equal(pageNodeList.length, 2);
});

test('a scale is written, taken away by null, and asked for where the words of a card are small', () => {
	const note = { id: 'n', renderer: { type: 'card-note' }, position: { x: 80, y: 80 }, size: { width: 300, height: 'auto' }, data: { title: 'A', text: 'b', tone: 'blue' } };
	const small = slideAssistantChangeApply([], [{ op: 'nodeAdd', node: note }]).data;
	assert.match(small.report.warningList.join(' '), /n: the words of a card-note are about 12 px.*scale/);
	const large = slideAssistantChangeApply(small.nodeList, [{ op: 'nodeSet', id: 'n', scale: 1.6 }]).data;
	assert.equal(large.nodeList.find(node => node.id === 'n').scale, 1.6);
	assert.deepEqual(large.report.warningList, []);
	assert.equal('scale' in slideAssistantChangeApply(large.nodeList, [{ op: 'nodeSet', id: 'n', scale: null }]).data.nodeList.find(node => node.id === 'n'), false);
	assert.notEqual(slideAssistantChangeApply(large.nodeList, [{ op: 'nodeSet', id: 'n', scale: 'big' }]).code, 0);
});

test('a key set to null is taken away, a link and a depth too', () => {
	const base = slideAssistantChangeApply([], [{ op: 'nodeAdd', node: { ...text('a', 10, 10, 'A', { weight: 'bold', tone: 'blue' }), link: '/x', depth: 2, style: { fill: 'blue' } } }]).data.nodeList;
	const changed = slideAssistantChangeApply(base, [{ op: 'nodeSet', id: 'a', data: { tone: null }, link: '', depth: null, style: { fill: null }, size: { height: null } }]);
	assert.equal(changed.code, 0, changed.message);
	assert.deepEqual(changed.data.nodeList[0], { id: 'a', renderer: { type: 'text' }, position: { x: 10, y: 10 }, size: { width: 800 }, data: { text: 'A', textPx: 24, weight: 'bold' }, handles: [] });
});

test('an operation that is wrong changes nothing, and says which and why', () => {
	const base = slidePageDiagramBuild(slideProjectInfoGet(slideProjectNew()), [text('a', 80, 80, 'A')]).nodes;
	const refused = (operationList, pattern) => {
		const changed = slideAssistantChangeApply(base, operationList, { typeList: TYPE_LIST });
		assert.equal(changed.code, -1);
		assert.match(changed.message, pattern);
		assert.match(changed.message, /Nothing was changed/);
	};
	refused([{ op: 'nodeAdd', node: text('b', 0, 0, 'B') }, { op: 'nodeAdd', node: { id: 'c', renderer: { type: 'poster' }, position: { x: 0, y: 0 } } }], /^operation 2 \(nodeAdd\): c: there is no kind "poster"/);
	refused([{ op: 'nodeAdd', node: text('a', 0, 0, 'again') }], /a node a is on the page already/);
	refused([{ op: 'nodeAdd', node: { id: 'b', renderer: { type: 'text' }, data: { text: 'no place' } } }], /say where it stands/);
	refused([{ op: 'nodeAdd', node: { id: 'b', renderer: { type: 'text' }, position: { x: 0, y: Number.NaN } } }], /say where it stands/);
	refused([{ op: 'nodeAdd', node: { id: 'b', renderer: { type: 'text' }, position: { x: 0, y: 0 }, size: { width: -4 } } }], /size\.width is a number of px above 0/);
	refused([{ op: 'nodeAdd', node: { id: 'b', renderer: { component: 'Code' }, position: { x: 0, y: 0 } } }], /held by a card: renderer \{ type: "card-comp" \}/);
	refused([{ op: 'nodeAdd', node: { id: 'b', renderer: { type: 'text' }, position: { x: 0, y: 0 }, color: 'red' } }], /a node has no key color/);
	refused([{ op: 'nodeAdd', node: { id: 'b', renderer: { type: 'text' }, position: { x: 0, y: 0 }, style: { background: 'red' } } }], /style has fill/);
	refused([{ op: 'nodeAdd', node: { id: 'has space', renderer: { type: 'text' }, position: { x: 0, y: 0 } } }], /letters, digits/);
	refused([{ op: 'nodeSet', id: 'zz', data: {} }], /there is no node zz on this page/);
	refused([{ op: 'nodeSet', id: 'a', renderer: { type: 'shape' } }], /nodeSet changes .*: it has no renderer/);
	refused([{ op: 'nodeMove', id: 'a' }], /an operation is \{ "op": one of nodeAdd, nodeSet, nodeRemove, nodeListSet/);
	// the boxes of the page are not the operations'
	refused([{ op: 'nodeRemove', id: 'page' }], /page is a bounding box of the page/);
	refused([{ op: 'nodeSet', id: 'page', size: { width: 900 } }], /bounding box/);
	refused([{ op: 'nodeAdd', node: { id: 'zoom', renderer: { type: SLIDE_BOX_TYPE }, position: { x: 0, y: 0 } } }], /states have their own tools/);
	refused([{ op: 'nodeListSet', nodeList: [text('x', 0, 0, 'X'), text('x', 0, 40, 'X again')] }], /node 2: the id x is used twice/);
	refused([{ op: 'nodeListSet', nodeList: [text('page', 0, 0, 'X')] }], /the id of a bounding box/);
	assert.match(slideAssistantChangeApply(base, []).message, /one at least/);
});

test('the whole content replaced: the boxes kept, first', () => {
	const info = slideProjectInfoGet(slideProjectNew());
	const base = [...slidePageDiagramBuild(info, [text('a', 80, 80, 'A')]).nodes, { id: 'zoom', renderer: { type: SLIDE_BOX_TYPE }, position: { x: 100, y: 100 }, size: { width: 640, height: 360 }, data: { name: 'Zoom', ratio: '16:9' }, handles: [] }];
	const changed = slideAssistantChangeApply(base, [{ op: 'nodeListSet', nodeList: [text('title', 80, 60, 'New'), { renderer: { type: 'text' }, position: { x: 80, y: 160 }, data: { text: 'no id' } }] }], { typeList: TYPE_LIST });
	assert.equal(changed.code, 0, changed.message);
	assert.deepEqual(changed.data.nodeList.map(node => node.id), ['page', 'zoom', 'title', 'text-1']);
	assert.deepEqual(changed.data.report.idMadeList, ['text-1']);
});

test('places are from the top left of the page, wherever its box stands in the diagram', () => {
	const box = { id: 'page', renderer: { type: SLIDE_BOX_TYPE }, position: { x: 200, y: -100 }, size: { width: 1280, height: 720 }, data: { name: 'Page', ratio: '16:9' }, handles: [] };
	const changed = slideAssistantChangeApply([box], [{ op: 'nodeAdd', node: text('a', 80, 60, 'A') }]);
	assert.deepEqual(changed.data.nodeList[1].position, { x: 280, y: -40 });
	assert.deepEqual(slideAssistantPageRectGet(changed.data.nodeList), { x: 200, y: -100, width: 1280, height: 720 });
	assert.deepEqual(slideAssistantNodeListRead(changed.data.nodeList), [{ id: 'a', renderer: { type: 'text' }, position: { x: 80, y: 60 }, size: { width: 800, height: 'auto' }, data: { text: 'A', textPx: 24 } }]);
	const moved = slideAssistantChangeApply(changed.data.nodeList, [{ op: 'nodeSet', id: 'a', data: { text: 'B' } }]);
	assert.deepEqual(moved.data.nodeList[1].position, { x: 280, y: -40 });
});

test('what looks wrong on a slide is said: outside the page, words too small, words that never wrap', () => {
	const base = slidePageDiagramBuild(slideProjectInfoGet(slideProjectNew()), []).nodes;
	const changed = slideAssistantChangeApply(base, [
		{ op: 'nodeAdd', node: { id: 'wide', renderer: { type: 'shape' }, position: { x: 900, y: 600 }, size: { width: 500, height: 200 }, data: { shape: 'rect' } } },
		{ op: 'nodeAdd', node: { id: 'small', renderer: { type: 'text' }, position: { x: 80, y: 80 }, size: { width: 400, height: 'auto' }, data: { text: 'tiny', textPx: 11 } } },
		{ op: 'nodeAdd', node: { id: 'long', renderer: { type: 'text' }, position: { x: 80, y: 200 }, data: { text: 'x'.repeat(200), textPx: 24 } } },
		{ op: 'nodeAdd', node: text('fine', 80, 400, 'fine') },
		{ op: 'nodeAdd', node: { ...text('under', 80, 460, 'under'), depth: -1 } },
		{ op: 'nodeAdd', node: text('styled', 80, 520, 'a [[bold|b]] word') },
	]);
	assert.equal(changed.code, 0);
	const warningList = changed.data.report.warningList;
	assert.equal(warningList.length, 5);
	assert.match(warningList[3], /^under has a depth under 0/);
	assert.match(warningList[4], /^styled: its words hold \[\[…\|…\]\], which is drawn as written/);
	assert.match(warningList[0], /^wide reaches outside the page \(1280 × 720\)/);
	assert.match(warningList[1], /^small: words of 11 px/);
	assert.match(warningList[2], /^long has no width/);
});

test('a long picture is cut when read, and put back when its cut text is written under the same id', () => {
	const base = slidePageDiagramBuild(slideProjectInfoGet(slideProjectNew()), [{ id: 'photo', renderer: { type: 'card-image' }, position: { x: 80, y: 80 }, size: { width: 400, height: 300 }, data: { src: PICTURE, alt: 'Me' }, handles: [] }]).nodes;
	const read = slideAssistantNodeListRead(base);
	assert.match(read[0].data.src, /^data:image\/png;base64,\[cut: 922 characters/);
	assert.ok(read[0].data.src.length < 200);
	// the page written back as it was read keeps the picture
	const back = slideAssistantChangeApply(base, [{ op: 'nodeListSet', nodeList: [{ ...read[0], position: { x: 600, y: 80 } }] }]);
	assert.equal(back.code, 0, back.message);
	assert.equal(back.data.nodeList[1].data.src, PICTURE);
	assert.deepEqual(back.data.nodeList[1].position, { x: 600, y: 80 });
	// a change of something else of the node keeps it too
	const set = slideAssistantChangeApply(base, [{ op: 'nodeSet', id: 'photo', data: { alt: 'A portrait' } }]);
	assert.equal(set.data.nodeList[1].data.src, PICTURE);
	// the cut text under an id that had no picture is no picture
	const lost = slideAssistantChangeApply(base, [{ op: 'nodeAdd', node: { ...read[0], id: 'other' } }]);
	assert.equal(lost.code, -1);
	assert.match(lost.message, /cut text pageRead gave in place of a picture/);
});

test('what a picture shows wrong: things on each other, things outside the page', () => {
	const problemList = slideAssistantLayoutProblemListGet([
		{ id: 'band', type: 'shape', x: 0, y: 0, width: 1280, height: 140 },
		{ id: 'title', type: 'text', x: 80, y: 40, width: 800, height: 60 },
		{ id: 'body', type: 'text', x: 80, y: 90, width: 800, height: 300 },
		{ id: 'aside', type: 'text', x: 900, y: 600, width: 500, height: 80 },
		{ id: 'far', type: 'text', x: 80, y: 500, width: 300, height: 40 },
		{ id: 'page', type: SLIDE_BOX_TYPE, x: 0, y: 0, width: 1280, height: 720 },
	], { width: 1280, height: 720 });
	assert.deepEqual(problemList.map(problem => [problem.kind, problem.idList]), [['outside', ['aside']], ['overlap', ['title', 'body']]]);
	assert.match(problemList[0].message, /aside reaches outside the page: 120 px past the right edge/);
});

test('the animations of a page are read: every step a state of the page', () => {
	const read = slideAssistantAnimationListRead([{ id: 'walk', start: 'next', stepList: [{ state: 'detail', second: 0.4 }, 'chart', { state: '' , hold: 0 }] }], ['detail', 'chart']);
	assert.equal(read.code, 0, read.message);
	assert.deepEqual(read.data, [{ id: 'walk', label: 'walk', start: 'next', stepList: [{ state: 'detail', second: 0.4, hold: 1 }, { state: 'chart', second: 0.6, hold: 1 }, { state: '', second: 0.6, hold: 0 }] }]);
	assert.match(slideAssistantAnimationListRead([{ id: 'walk', stepList: [{ state: 'gone' }] }], ['detail']).message, /this page has no state gone \(its states: detail/);
	assert.match(slideAssistantAnimationListRead([{ id: 'walk', start: 'click', stepList: [{ state: '' }] }], []).message, /start is one of link, next, enter/);
	assert.match(slideAssistantAnimationListRead([{ id: 'walk', stepList: [] }], []).message, /one step at least/);
	assert.match(slideAssistantAnimationListRead([{ id: 'a', stepList: [''] }, { id: 'a', stepList: [''] }], []).message, /used twice/);
	assert.deepEqual(slideAssistantAnimationListRead([], []).data, []);
});

// ---------- what is asked about first ----------

test('the modes of what is asked about first, as a page gives them', () => {
	assert.deepEqual(slideAssistantConfirmModeRead(undefined), { modeByKind: { delete: 'enforced', create: 'asked', edit: 'free' }, problemList: [] });
	const read = slideAssistantConfirmModeRead({ delete: 'free', edit: 'asked', create: 'always', save: 'asked' });
	assert.deepEqual(read.modeByKind, { delete: 'free', create: 'asked', edit: 'asked' });
	assert.equal(read.problemList.length, 2);
	assert.equal(slideAssistantParamRead({ assistant: false }).isOff, true);
	assert.equal(slideAssistantParamRead(undefined).isOff, false);
	assert.deepEqual(slideAssistantParamRead({ assistant: { confirm: { edit: 'enforced' } } }).modeByKind, { delete: 'enforced', create: 'asked', edit: 'enforced' });
});

// ---------- the tools ----------

test('every tool has a name, words, a schema and a kind', () => {
	const { toolList } = toolsMake();
	const nameSet = new Set();
	for (const tool of toolList) {
		assert.match(tool.name, /^[a-zA-Z][a-zA-Z0-9_]*$/);
		assert.ok(!nameSet.has(tool.name), tool.name);
		nameSet.add(tool.name);
		assert.ok(tool.description.length > 40, tool.name);
		assert.equal(tool.parameters.type, 'object', tool.name);
		assert.ok(['look', 'show', 'edit', 'save', 'create', 'delete'].includes(tool.kind), tool.name);
		for (const required of tool.parameters.required ?? []) assert.ok(tool.parameters.properties[required], `${tool.name}.${required}`);
	}
	// what the instructions and the hint of a conversation taken up again name is a tool
	for (const name of `${SLIDE_ASSISTANT_SYSTEM_TEXT} ${SLIDE_ASSISTANT_RESUME_HINT}`.match(/\b(state|project|page|section|template|animation|kind|home)[A-Z]?[a-z]*(Get|List|Outline|Read|Catalog|Screenshot|Open|Play|Create|Set|Rename|Edit|Move|Duplicate|Add|Remove|Save|Undo|Redo|Delete)\b/g) ?? []) assert.ok(nameSet.has(name), `the instructions name ${name}, which is no tool`);
	// only what makes or removes something kept, and a change where asked, asks first
	assert.deepEqual(toolList.filter(tool => tool.confirmGet).map(tool => tool.name).sort(), ['pageCreate', 'pageDelete', 'pageEdit', 'projectCreate', 'projectDelete', 'projectSet', 'sectionDelete', 'templateSave']);
});

test('the catalog: every kind is one a page takes, with an example that is written as it stands', async () => {
	const { run } = toolsMake();
	const catalog = await run('kindCatalog');
	assert.deepEqual(catalog.kindList.map(kind => kind.type), SLIDE_ASSISTANT_KIND_LIST.map(kind => kind.type));
	for (const kind of SLIDE_ASSISTANT_KIND_LIST) {
		assert.ok(TYPE_LIST.includes(kind.type), kind.type);
		const changed = slideAssistantChangeApply(slidePageDiagramBuild(slideProjectInfoGet(slideProjectNew()), []).nodes, [{ op: 'nodeAdd', node: kind.example }], { typeList: TYPE_LIST });
		assert.equal(changed.code, 0, `${kind.type}: ${changed.message}`);
		assert.deepEqual(changed.data.report.warningList, [], kind.type);
		assert.ok(SLIDE_ASSISTANT_SYSTEM_TEXT.includes(kind.type), `the instructions do not say ${kind.type}`);
	}
	assert.deepEqual(catalog.typeOtherList, []);
	assert.equal((await run('kindCatalog', { type: 'text' })).kindList.length, 1);
	await assert.rejects(async () => run('kindCatalog', { type: 'poster' }), /the catalog has no kind poster/);
});

test('looking: where the person is, the projects, a project in few words, a page', async () => {
	const { app, run } = toolsMake();
	assert.deepEqual(await run('stateGet'), { place: 'home', projectOwnCount: 0, projectExampleCount: 0 });
	await assert.rejects(async () => run('projectOutline'), /no project is open/);
	const exampleId = app.projectAdd(slideProjectNew({ title: 'Example' }), false);
	const ownId = app.projectAdd(slideProjectNew({ title: 'Mine' }));
	assert.deepEqual((await run('projectList')).projectList, [
		{ id: exampleId, title: 'Example', pageCount: 1, aspect: '16:9', isOwn: false, isOpen: false },
		{ id: ownId, title: 'Mine', pageCount: 1, aspect: '16:9', isOwn: true, isOpen: false },
	]);
	await run('projectOpen', { projectId: ownId });
	const state = await run('stateGet');
	assert.equal(state.place, 'project');
	assert.deepEqual(state.project, { id: ownId, title: 'Mine', pageCount: 1, aspect: '16:9', pageSize: { width: 1280, height: 720 }, isOwn: true, isEditable: true, isDirty: false, isUndoAvailable: false, isRedoAvailable: false });
	assert.deepEqual(state.pageOnCanvas, { path: '/title', label: 'Title', number: '', isCounted: false, stateList: [] });
	const outline = await run('projectOutline');
	assert.equal(outline.id, ownId);
	assert.deepEqual(outline.pageSize, { width: 1280, height: 720 });
	assert.deepEqual(outline.sectionList[0].pageList.map(page => page.path), ['/title']);
	const page = await run('pageRead');
	assert.equal(page.path, '/title');
	assert.deepEqual(page.nodeList.map(node => node.id), ['title', 'subtitle']);
	assert.deepEqual(page.nodeList[0].position, { x: 128, y: 259.2 });
	assert.equal(page.nodeList.some(node => node.renderer.type === SLIDE_BOX_TYPE), false);
	// a project that is only read is looked at by its id, never changed
	assert.equal((await run('projectOutline', { projectId: exampleId })).title, 'Example');
	await assert.rejects(async () => run('pageRead', { pagePath: '/nowhere' }), /there is no page \/nowhere in this project/);
	await assert.rejects(async () => run('projectOpen', { projectId: 'zz' }), /there is no project with the id zz/);
});

test('a project is made after the person said yes, opened, and filled', async () => {
	const { app, run, tool } = toolsMake();
	const confirm = tool('projectCreate').confirmGet({ title: 'Demo' });
	assert.equal(confirm.kind, 'create');
	assert.match(confirm.title, /Make a new project\?/);
	assert.match(confirm.text, /Demo/);
	const created = await run('projectCreate', { title: 'Demo' });
	assert.equal(created.title, 'Demo');
	assert.deepEqual(created.pageList, [{ path: '/title', label: 'Title' }]);
	assert.deepEqual(app.here, { place: 'project', projectId: created.id, path: '' });
	const editor = app.host.editorGet(created.id);
	// its first page, written anew
	const edited = await run('pageEdit', { pagePath: '/title', operationList: [{ op: 'nodeSet', id: 'subtitle', data: { text: 'A project made by the assistant' } }] });
	assert.equal(edited.nodeCount, 2);
	assert.equal(edited.isDirty, true);
	// a section, and a page in it with what it shows
	const section = await run('sectionCreate', { label: 'Main points' });
	assert.deepEqual(section.section, { path: '/main-points', label: 'Main points' });
	assert.equal(slidePageListGet(editor.value).length, 1);
	const page = await run('pageCreate', { label: 'Three points', sectionPath: '/main-points', nodeList: [
		{ id: 'title', renderer: { type: 'text' }, position: { x: 80, y: 60 }, size: { width: 1120, height: 'auto' }, data: { text: 'Three points', textPx: 40, weight: 'bold' } },
		{ renderer: { type: 'text' }, position: { x: 80, y: 180 }, size: { width: 1120, height: 'auto' }, data: { text: '• One\n• Two\n• Three', textPx: 28 } },
		{ id: 'number', renderer: { type: 'slide-number' }, position: { x: 1040, y: 668 }, size: { width: 160, height: 28 }, data: { align: 'right' } },
	], note: 'Say each slowly.' });
	assert.deepEqual(page.page, { path: '/main-points/three-points', label: 'Three points', number: '1', isCounted: true });
	assert.deepEqual(page.idMadeList, ['text-1']);
	assert.deepEqual(page.warningList, []);
	assert.equal(page.pageCount, 2);
	assert.equal(editor.pagePath, '/main-points/three-points');
	const scene = slidePageGet(editor.value, '/main-points/three-points').scene;
	assert.equal(scene.diagram.nodes[0].renderer.type, SLIDE_BOX_TYPE);
	assert.equal(scene.slide.note, 'Say each slowly.');
	assert.deepEqual(slideProjectProblemListGet(editor.value), []);
	const read = await run('pageRead');
	assert.equal(read.note, 'Say each slowly.');
	assert.deepEqual(read.nodeList.map(node => node.id), ['title', 'text-1', 'number']);
	// a page after another, blank; one put before another; a copy
	const second = await run('pageCreate', { label: 'Closing', afterPath: '/main-points/three-points', isCounted: false });
	assert.equal(second.page.path, '/main-points/closing');
	assert.equal(second.page.isCounted, false);
	assert.deepEqual((await run('pageMove', { pagePath: '/main-points/closing', beforePath: '/main-points/three-points' })).pageOrder, ['/title', '/main-points/closing', '/main-points/three-points']);
	assert.deepEqual((await run('pageMove', { pagePath: '/main-points/closing', sectionPath: '' })).moved, { from: '/main-points/closing', path: '/closing' });
	const copy = await run('pageDuplicate', { pagePath: '/main-points/three-points' });
	assert.equal(copy.page.path, '/main-points/three-points-2');
	// what a page says of itself
	const set = await run('pageSet', { pagePath: '/main-points/three-points-2', label: 'Three more', numberText: 'A-1', note: '' });
	assert.deepEqual(set.changedList, ['label', 'numberText', 'note']);
	assert.deepEqual(set.page, { path: '/main-points/three-points-2', label: 'Three more', number: 'A-1', isCounted: true });
	// the project
	const project = await run('projectSet', { title: 'Demo, second', numberingFormat: '{page} / {pageCount}' });
	assert.equal(project.title, 'Demo, second');
	assert.equal((await run('pageRead', { pagePath: '/main-points/three-points' })).number, '1 / 2');
	// every change is a step: one taken back, and done again
	assert.equal((await run('projectUndo')).step, 'Project: slide.numbering.format');
	assert.equal((await run('pageRead', { pagePath: '/main-points/three-points' })).number, '1');
	assert.equal((await run('projectRedo')).isUndoAvailable, true);
	// saved when asked
	assert.equal((await run('stateGet')).project.isDirty, true);
	assert.deepEqual(await run('projectSave'), { code: 0, id: created.id, isDirty: false });
	assert.deepEqual(app.savedList, [created.id]);
});

test('what is wrong is refused before anything is written', async () => {
	const { app, run } = toolsMake({ diagramCheck: diagram => (diagram.nodes.some(node => node.data?.textPx > 400) ? 'body.data: the size of the words of a text in px is 6 to 400 (textPx).' : '') });
	await assert.rejects(async () => run('pageEdit', { operationList: [{ op: 'nodeRemove', id: 'title' }] }), /no project is open/);
	const created = await run('projectCreate', { title: 'Checks' });
	const editor = app.host.editorGet(created.id);
	const before = JSON.stringify(editor.value);
	await assert.rejects(async () => run('pageEdit', { operationList: [{ op: 'nodeRemove', id: 'subtitle' }, { op: 'nodeRemove', id: 'nothing' }] }), /operation 2 \(nodeRemove\): there is no node nothing/);
	await assert.rejects(async () => run('pageEdit', { operationList: [{ op: 'nodeSet', id: 'title', data: { textPx: 900 } }] }), /the page would not draw: body\.data: the size of the words/);
	await assert.rejects(async () => run('pageCreate', { label: 'Bad', nodeList: [{ id: 'x', renderer: { type: 'poster' }, position: { x: 0, y: 0 } }] }), /node 1: x: there is no kind "poster"/);
	await assert.rejects(async () => run('pageCreate', { label: 'Bad', sectionPath: '/nowhere' }), /there is no section \/nowhere/);
	await assert.rejects(async () => run('pageCreate', { label: 'Bad', templateId: 'none' }), /there is no page template none/);
	await assert.rejects(async () => run('pageCreate', { label: '' }), /label is a text, not empty/);
	await assert.rejects(async () => run('projectSet', { aspect: 'wide' }), /aspect is a shape like 16:9/);
	await assert.rejects(async () => run('projectSet', {}), /say what to change/);
	await assert.rejects(async () => run('pageSet', { pagePath: '/title' }), /say what to change/);
	await assert.rejects(async () => run('pageMove', { pagePath: '/title', beforePath: '/title' }), /not put before itself/);
	await assert.rejects(async () => run('projectUndo'), /there is nothing to undo/);
	assert.equal(JSON.stringify(editor.value), before);
	assert.equal(editor.isDirty, false);
});

test('states and animations: a region of the page, of the shape of the project', async () => {
	const { app, run } = toolsMake();
	const created = await run('projectCreate', { title: 'States' });
	const editor = app.host.editorGet(created.id);
	const added = await run('stateAdd', { name: 'The detail', x: 640, y: 360, width: 480 });
	assert.deepEqual(added.state, { id: 'the-detail', name: 'The detail', path: '/title/the-detail', x: 640, y: 360, width: 480, height: 270 });
	assert.deepEqual(added.warningList, []);
	const half = await run('stateAdd', { name: 'The detail' });
	assert.deepEqual(half.state, { id: 'the-detail-2', name: 'The detail', path: '/title/the-detail-2', x: 320, y: 180, width: 640, height: 360 });
	// the boxes stand first, the page the first of them
	assert.deepEqual(slidePageGet(editor.value, '/title').scene.diagram.nodes.map(node => node.id), ['page', 'the-detail', 'the-detail-2', 'title', 'subtitle']);
	assert.deepEqual(slideProjectProblemListGet(editor.value), []);
	const set = await run('stateSet', { stateId: 'the-detail-2', name: 'Left', x: 0, width: 800 });
	assert.deepEqual(set.state, { id: 'the-detail-2', name: 'Left', path: '/title/the-detail-2', x: 0, y: 180, width: 800, height: 450 });
	assert.match((await run('stateSet', { stateId: 'the-detail-2', y: 400 })).warningList[0], /reaches outside the page/);
	assert.deepEqual((await run('pageRead')).stateList.map(state => [state.id, state.name]), [['the-detail', 'The detail'], ['the-detail-2', 'Left']]);
	await assert.rejects(async () => run('stateSet', { stateId: 'page', width: 900 }), /the box of the page itself/);
	await assert.rejects(async () => run('stateRemove', { stateId: 'page' }), /the box of the page itself/);
	await assert.rejects(async () => run('stateSet', { stateId: 'gone', width: 900 }), /has no state gone \(its states: the-detail, the-detail-2\)/);
	// an animation through them
	await assert.rejects(async () => run('animationSet', { animationList: [{ id: 'walk', stepList: [{ state: 'gone' }] }] }), /this page has no state gone/);
	const animated = await run('animationSet', { animationList: [{ id: 'walk', label: 'Walk', start: 'next', stepList: [{ state: 'the-detail', second: 0.5, hold: 2 }, { state: 'the-detail-2' }, { state: '' }] }] });
	assert.deepEqual(animated.animationList[0].stepList.map(step => step.state), ['the-detail', 'the-detail-2', '']);
	assert.deepEqual((await run('projectOutline')).sectionList[0].pageList[0].animationList, [{ id: 'walk', label: 'Walk', start: 'next', stepCount: 3 }]);
	// a state taken away leaves no animation naming it
	await run('pageEdit', { operationList: [{ op: 'nodeSet', id: 'subtitle', link: 'state:the-detail' }] });
	const removed = await run('stateRemove', { stateId: 'the-detail' });
	assert.deepEqual(removed.animationList, [{ id: 'walk', stepCount: 2 }]);
	assert.deepEqual(removed.linkDeadIdList, ['subtitle']);
	assert.deepEqual(slideProjectProblemListGet(editor.value), []);
	assert.deepEqual((await run('animationSet', { animationList: [] })).animationList, []);
});

test('a page kept as a template, and a page made from one', async () => {
	const { run, tool } = toolsMake();
	await run('projectCreate', { title: 'Templates' });
	assert.equal(tool('templateSave').confirmGet({ label: 'Cover' }).kind, 'create');
	const kept = await run('templateSave', { label: 'Cover', description: 'A title and a subtitle' });
	assert.deepEqual((await run('templateList')).templateList, [{ id: kept.template.id, label: 'Cover', description: 'A title and a subtitle', aspect: '16:9', isOwn: true, nodeCount: 2 }]);
	const page = await run('pageCreate', { label: 'Part two', templateId: kept.template.id, note: 'Pause here.' });
	assert.equal(page.page.path, '/part-two');
	assert.equal(page.nodeCount, 2);
	assert.equal((await run('pageRead')).note, 'Pause here.');
	await assert.rejects(async () => run('pageCreate', { label: 'Both', templateId: kept.template.id, nodeList: [] }), /nodeList or templateId, not both/);
});

test('a project that comes with the app is only read, and says the way out', async () => {
	const { app, run } = toolsMake();
	const exampleId = app.projectAdd(slideProjectNew({ title: 'Example' }), false);
	await run('projectOpen', { projectId: exampleId });
	assert.equal((await run('stateGet')).project.isEditable, false);
	await assert.rejects(async () => run('pageEdit', { operationList: [{ op: 'nodeRemove', id: 'subtitle' }] }), new RegExp(`This project comes with the app.*projectCreate with fromProjectId "${exampleId}"`));
	await assert.rejects(async () => run('pageScreenshot'), /this project is only read here/);
	await assert.rejects(async () => run('projectDelete', { projectId: exampleId }), /comes with the app: it is not deleted/);
	const copy = await run('projectCreate', { title: 'My copy', fromProjectId: exampleId });
	assert.equal(app.here.projectId, copy.id);
	assert.equal((await run('pageEdit', { operationList: [{ op: 'nodeRemove', id: 'subtitle' }] })).nodeCount, 1);
	// where nothing is kept, nothing is made
	app.makeRefusedReason = 'This link only reads';
	await assert.rejects(async () => run('projectCreate', { title: 'No' }), /no project is made here: This link only reads/);
});

test('deleting is asked about, and refused where it makes no sense', async () => {
	const { app, run, tool, askedSet } = toolsMake();
	const created = await run('projectCreate', { title: 'To go' });
	// its only page stays
	assert.equal(tool('pageDelete').confirmGet({ pagePath: '/title' }).isDanger, true);
	await assert.rejects(async () => run('pageDelete', { pagePath: '/title' }), /a project keeps at least one page/);
	await run('sectionCreate', { label: 'Body' });
	await run('pageCreate', { label: 'One', sectionPath: '/body' });
	await run('pageCreate', { label: 'Two', sectionPath: '/body' });
	const confirm = tool('pageDelete').confirmGet({ pagePath: '/body/two' });
	assert.equal(confirm.kind, 'delete');
	assert.match(confirm.title, /Delete the page “Two”\?/);
	// a page that is not there asks nobody: run refuses it
	assert.equal(tool('pageDelete').confirmGet({ pagePath: '/body/none' }), null);
	assert.deepEqual((await run('pageDelete', { pagePath: '/body/two' })).deleted, { path: '/body/two', label: 'Two' });
	assert.match(tool('sectionDelete').confirmGet({ sectionPath: '/body' }).text, /Its 1 pages go with it/);
	assert.deepEqual((await run('sectionDelete', { sectionPath: '/body' })).deleted, { path: '/body', label: 'Body', pageCount: 1 });
	assert.equal((await run('projectOutline')).pageCount, 1);
	// the project itself
	const ask = tool('projectDelete').confirmGet({ projectId: created.id });
	assert.equal(ask.kind, 'delete');
	assert.equal(ask.isDanger, true);
	assert.match(ask.title, /Delete the project “To go”\?/);
	assert.equal(tool('projectDelete').confirmGet({ projectId: 'zz' }), null);
	const deleted = await run('projectDelete', { projectId: created.id });
	assert.deepEqual(deleted, { code: 0, deleted: { id: created.id, title: 'To go' }, projectOwnCount: 0, place: 'home' });
	assert.deepEqual(app.deletedList, [created.id]);
	// asked about nothing: no tool asks
	askedSet.clear();
	assert.equal(tool('projectDelete').confirmGet({ projectId: created.id }), null);
	assert.equal(tool('projectCreate').confirmGet({ title: 'x' }), null);
	// a change is asked about where the page says so
	askedSet.add('edit');
	assert.match(tool('pageEdit').confirmGet({ pagePath: '/title', operationList: [{ op: 'nodeAdd' }, { op: 'nodeAdd' }, { op: 'nodeRemove' }] }).text, /3 operations: nodeAdd × 2, nodeRemove × 1/);
});

test('a picture of the page, with where its things stand and what stands wrong', async () => {
	const { app, run, shot, shotList } = toolsMake();
	await assert.rejects(async () => run('pageScreenshot'), /no project is open, so no page is on the canvas/);
	const created = await run('projectCreate', { title: 'Shot' });
	await run('pageCreate', { label: 'Second' });
	shot.boxList = [
		{ id: 'page', x: 0, y: 0, width: 1280, height: 720 },
		{ id: 'title', x: 128, y: 259.2, width: 1024, height: 77 },
		{ id: 'subtitle', x: 128, y: 300.4, width: 1024, height: 500 },
		{ id: 'not-a-node', x: 0, y: 0, width: 10, height: 10 },
	];
	const answer = await run('pageScreenshot', { pagePath: '/title' });
	assert.equal(app.host.editorGet(created.id).pagePath, '/title');
	assert.equal(app.waitCount, 1);
	assert.deepEqual(shotList, [{ boxId: 'page', pageSize: { width: 1280, height: 720 }, isStateShown: false }]);
	assert.deepEqual(answer.imageList, [{ url: 'data:image/png;base64,AAAA', name: 'title.png' }]);
	assert.deepEqual(answer.value.nodeBoxById, { title: [128, 259, 1024, 77], subtitle: [128, 300, 1024, 500] });
	assert.deepEqual(answer.value.problemList, ['subtitle reaches outside the page: 80.4 px past the bottom edge', 'title and subtitle lie on each other (1024 × 35.8 px)']);
	assert.match(answer.value.note, /^the whole page, as drawn/);
	shot.isWhole = false;
	assert.match((await run('pageScreenshot')).value.note, /^ONLY A PART of the page/);
});

test('showing: a page, Home, the play', async () => {
	const { app, run } = toolsMake();
	await assert.rejects(async () => run('pageOpen', { pagePath: '/title' }), /no project is open/);
	const created = await run('projectCreate', { title: 'Show' });
	await run('pageCreate', { label: 'Second' });
	assert.deepEqual((await run('pageOpen', { pagePath: '/title' })).pageOnCanvas, { path: '/title', label: 'Title', number: '', isCounted: false });
	await run('stateAdd', { name: 'Zoom' });
	assert.deepEqual((await run('projectPlay', { pagePath: '/title/zoom' })).playing, { id: created.id, path: '/title/zoom' });
	assert.deepEqual(app.here, { place: 'play', projectId: created.id, path: '/title/zoom' });
	await assert.rejects(async () => run('projectPlay', { pagePath: '/nowhere' }), /there is no page or state \/nowhere/);
	// a change while the project plays takes the person to its editor
	await run('pageSet', { pagePath: '/second', label: 'Two' });
	assert.equal(app.here.place, 'project');
	assert.deepEqual(await run('homeOpen'), { code: 0, place: 'home' });
	assert.equal((await run('stateGet')).place, 'home');
});

test('what is said with each message: where the person is, what is asked about first', async () => {
	const { app, run, askedSet } = toolsMake();
	const confirm = { isAsked: kind => askedSet.has(kind) };
	assert.equal(slideAssistantContextTextGet({ host: app.host, confirm }), '[The app now: Home is shown (the projects of the person, the examples, the page templates); no project is open; the person is asked before: deleting a project, a page or a section; making a new project or a template.]');
	const created = await run('projectCreate', { title: 'Context' });
	assert.equal(slideAssistantContextTextGet({ host: app.host, confirm }), `[The app now: the project "Context" (id ${created.id}, 1 pages, 16:9) is open in the editor; the page on the canvas is /title; it has no unsaved changes; the person is asked before: deleting a project, a page or a section; making a new project or a template.]`);
	await run('pageSet', { label: 'Cover' });
	assert.match(slideAssistantContextTextGet({ host: app.host, confirm }), /it has changes that are not saved/);
	const exampleId = app.projectAdd(slideProjectNew({ title: 'Example' }), false);
	await run('projectOpen', { projectId: exampleId });
	askedSet.clear();
	assert.match(slideAssistantContextTextGet({ host: app.host, confirm }), /is open, only read; it cannot be changed here: This project comes with the app.*; the person is asked about nothing first\.\]$/);
});
