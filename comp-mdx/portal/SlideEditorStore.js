import { makeAutoObservable, observable, reaction, runInAction } from 'mobx';
import { templateBuild, templateObjectsGet, templateObjectsPlace, templateScenesBuild } from '../project/slide-template.js';
import { buildDraftApply, buildEntriesAdd, buildId, buildResolve, buildTargets, inFolder } from '../project/slide-build.js';
import { sceneKeyOf, switchDocPathMove, SwitchSceneEditStore } from '../slide-external.js';
import { slideEditSource } from './slide-edit-source.js';
import { slidePictureTextRestore, slidePictureValueHold, slidePictureValueRestore } from '../project/slide-picture-hold.js';
import {
	SLIDE_BOX_TYPE, slideAnimationListGet, slideBoxFitGet, slideNodeCurrent, slideProjectInfoGet, slideProjectProblemListGet, slidePageBlankNodeListBuild, slidePageBoxBuild, slidePageDiagramBuild, slidePageGet, slidePageListGet, slidePathJoin,
	slidePathLast, slidePathNormalize, slidePathParent, slideSectionListGet, slideSegmentFree, slideSegmentOf, slideStateListGet,
} from '../project/slide-project.js';

// One project being edited (doc/slide-portal.md#the-editor): the SESSION of the card diagram framework over
// its document (SwitchSceneEditStore: the document, the page on the canvas, the history of the block, the
// panel of the editor), and over it what is a project's own: pages made (blank, from a template, a copy),
// moved and removed, sections, states, animations, the numbers of pages, saving.
//
// Every change of the document goes through the session's docChange, so one history takes them all back,
// whatever was done on the canvas between them; a change is the editor's until it is saved (Save, Ctrl/⌘ +
// S): the library keeps the project as last saved.
//
// **The session works on the project with its large pictures held aside** (project/slide-picture-hold.js,
// doc/slide-project.md#pictures-held-aside): a photograph is millions of letters of the text of its page, and
// the session reads, writes and keeps states of that text at every change. So what is of the session
// (value, text, the history) names a held picture by a short url, which draws wherever this page draws it
// (the canvas, the play, a still); what leaves the page has its pictures written back (save: the library
// does it for every text it takes; a file taken away: valueWhole, buildValueWhole), and what comes in from
// where projects are kept has them held (a project opened or read again, a template inserted, nodes given).
//
//   new SlideEditorStore({ library, projectId })
export class SlideEditorStore {
	// the project as last saved: as the library keeps it, and as the session holds it (its pictures held aside)
	textSaved = '';
	textSavedHeld = '';
	message = '';
	// what is being typed in place in the tree: { path, kind: page | section }
	naming = null;
	buildId = '';
	buildSteps = [];
	buildAt = 0;
	// which of the dialogs of the editor is open: '' | play | export | template | templateSave | confirm
	dialog = '';
	dialogParam = null;

	constructor({ library, projectId }) {
		this.library = library;
		this.projectId = projectId;
		const project = library.projectGet(projectId);
		this.textSaved = project?.text ?? '';
		this.textSavedHeld = slideEditSource(this.textSaved);
		this.isOwn = Boolean(project?.isOwn);
		this.session = new SwitchSceneEditStore(this.textSavedHeld);
		makeAutoObservable(this, { library: false, projectId: false, isOwn: false, session: false, buildSteps: observable.ref, dialogParam: observable.ref, dispose: false }, { autoBind: true });
		// the project written elsewhere (another tab, another device of the account) while it is open here: taken
		// in where nothing was changed here; where something was, said, and the changes here stay
		this.dispose = reaction(() => library.projectGet(projectId)?.text, text => this.savedTake(text));
	}

	savedTake(text) {
		if (typeof text !== 'string' || text === this.textSaved) return;
		const isDirty = this.isDirty;
		this.textSaved = text;
		this.textSavedHeld = slideEditSource(text);
		if (isDirty) { this.message = 'This project was saved somewhere else meanwhile: saving here replaces that.'; return; }
		this.buildReset();
		this.session.canvasCommit();
		this.session.sourceSet(this.textSavedHeld);
	}

	// ------------------------------------------------------------ read

	get isReadable() { return this.session.isReadable; }
	// the project as the session holds it (large pictures held aside): what this page draws and changes
	get value() { return this.session.value; }
	// its text as the session holds it: what tells one state of the project from another (never what is kept)
	get text() { return this.session.sourceDraft; }
	// the project with its pictures written back, for what leaves the page (a file taken away)
	get valueWhole() { return slidePictureValueRestore(this.value); }
	get info() { return slideProjectInfoGet(this.value); }
	get pageList() { return slidePageListGet(this.value); }
	get sectionList() { return slideSectionListGet(this.value); }
	get problemList() { return slideProjectProblemListGet(this.value); }
	get isSaving() { return Boolean(this.library.writingCountById.get(this.projectId)); }
	get saveError() {
		return this.library.projectFailures.get(this.projectId) || (this.library.keepProblem?.id === this.projectId ? this.library.keepProblem.message : '');
	}
	get saveFailed() { return Boolean(this.saveError) && !this.isSaving; }
	// Whether the project has changes not saved: something of the canvas not committed (the session keeps a
	// draft only of a page that differs from the document), or a document other than the one saved. Asked
	// at every change, so it never writes the text of the project (this.text does, for Save and the play)
	get isDirty() { return this.buildDirty || this.session.isDraftPending || this.session.sourceBase !== this.textSavedHeld || this.saveFailed; }
	// why the project is not changed here ('' when it is)
	get readOnlyReason() { return this.library.projectChangeReasonGet(this.projectId); }
	get isEditable() { return this.isReadable && this.readOnlyReason === ''; }

	// the page on the canvas
	get pagePath() { return this.session.target?.path ?? ''; }
	get page() { return this.pageList.find(page => page.path === this.pagePath) ?? null; }
	// yes or no, for what only asks that (the page, the list of targets and the target open are made anew at
	// every change of the project: who reads them is drawn again at every change)
	get hasPage() { return Boolean(this.page); }
	get hasBuildTarget() { return this.buildList.length > 0; }
	get hasBuildOpen() { return Boolean(this.buildSource); }
	get stateList() { return this.page ? slideStateListGet(this.page.scene) : []; }
	get animationList() { return this.page ? slideAnimationListGet(this.page.scene) : []; }

	pageOpen(path) {
		const normalized = slidePathNormalize(path);
		if (!this.pageList.some(page => page.path === normalized)) return false;
		if (!this.buildCommit()) return false;
		this.buildId = '';
		this.session.focusSet(sceneKeyOf(normalized), { isOpen: true });
		return true;
	}

	// a state of a page: the page opened, its box selected on the canvas once the page is there
	stateOpen(pagePath, stateId) {
		if (!this.pageOpen(pagePath)) return false;
		requestAnimationFrame(() => requestAnimationFrame(() => this.session.canvasApi?.select?.({ nodeId: stateId })));
		return true;
	}

	messageSet(message) { this.message = String(message ?? ''); }
	dialogOpen(dialog, param = null) { this.dialog = dialog; this.dialogParam = param; }
	dialogClose() { this.dialog = ''; this.dialogParam = null; }
	namingSet(naming) { this.naming = naming; }

	// a command of the session: its refusal said here
	run(command) {
		if (!this.buildCommit()) return false;
		const made = command();
		this.message = made === null || made === false ? this.session.message || 'That was not done.' : '';
		return made;
	}

	// ------------------------------------------------------------ saving

	save() {
		if (!this.isEditable) { this.message = this.readOnlyReason; return false; }
		if (!this.isDirty) return true;
		if (!this.buildCommit()) return false;
		// what was drawn on the canvas since its last commit becomes a step of the project: the document saved is
		// then the document of the session, and the canvas goes on from it
		this.session.canvasCommit();
		const textHeld = this.session.sourceBase;
		// Folder storage can take the held preview directly. Only single
		// documents require the complete image data back in the text.
		let text;
		try { text = this.library.projectStore && this.isOwn ? textHeld : slidePictureTextRestore(textHeld); } catch (error) { this.message = String(error?.message ?? error); return false; }
		if (!this.library.projectSave(this.projectId, text)) { this.message = this.library.projectFailures.get(this.projectId) || 'The project was not saved.'; return false; }
		this.textSaved = text;
		this.textSavedHeld = textHeld;
		this.message = '';
		return true;
	}

	// back to the project as last saved: one step of the history, so it can be taken back too
	revert() {
		if (!this.isDirty) return;
		this.buildReset();
		this.session.canvasCommit();
		const before = this.session.sourceBase;
		this.session.history.record({ source: before, label: 'Revert to the project as saved' }, { source: this.textSavedHeld, label: 'Revert to the project as saved' });
		this.session.sourceSet(this.textSavedHeld);
	}

	get canUndo() { return this.buildAt > 0 || this.session.isUndoAvailable; }
	get canRedo() { return this.buildAt < this.buildSteps.length || (!this.buildAt && this.session.isRedoAvailable); }
	undo() {
		if (this.buildAt) { --this.buildAt; return true; }
		this.buildReset();
		return this.session.undo();
	}
	redo() {
		if (this.buildAt < this.buildSteps.length) { ++this.buildAt; return true; }
		return !this.buildAt && this.session.redo();
	}

	// ------------------------------------------------------------ the project

	// a value of the project by its path of keys (title; slide.aspect; slide.numbering.format …); '' takes it away
	projectSet(keyPath, value, { groupKey = null } = {}) {
		const path = keyPath.split('.');
		return this.run(() => this.session.docChange((document) => {
			if (value === '' || value === null || value === undefined) { if (document.hasIn(path)) document.deleteIn(path); } else document.setIn(path, document.createNode(value));
		}, { label: `Project: ${keyPath}`, groupKey }));
	}

	// the shape of every page: every box of every page takes it (its width kept)
	aspectSet(aspect) {
		return this.run(() => this.session.docChange((document, value) => {
			document.setIn(['slide', 'aspect'], aspect);
			const ratio = slideProjectInfoGet({ slide: { aspect } }).ratio;
			(value.sceneList ?? []).forEach((scene, sceneIndex) => (scene?.diagram?.nodes ?? []).forEach((node, nodeIndex) => {
				if (node?.renderer?.type !== SLIDE_BOX_TYPE || !Number.isFinite(node.size?.width)) return;
				const at = ['sceneList', sceneIndex, 'diagram', 'nodes', nodeIndex];
				document.setIn([...at, 'size', 'height'], slideBoxFitGet({ width: node.size.width }, ratio).height);
				document.setIn([...at, 'data', 'ratio'], aspect);
			}));
		}, { label: `Every page ${aspect}` }));
	}

	// ------------------------------------------------------------ sections

	// the index of a scene in the document, by its path
	sceneIndexOf(value, path) {
		return (value.sceneList ?? []).findIndex(scene => scene && slidePathNormalize(scene.path) === path);
	}

	// a section named: the words of a folder (slide.sectionList)
	sectionLabelSet(path, label) {
		const normalized = slidePathNormalize(path);
		return this.run(() => this.session.docChange((document, value) => {
			const list = Array.isArray(value.slide?.sectionList) ? value.slide.sectionList : [];
			const index = list.findIndex(section => section && slidePathNormalize(section.path) === normalized);
			if (index >= 0) document.setIn(['slide', 'sectionList', index, 'label'], label);
			else if (document.hasIn(['slide', 'sectionList'])) document.addIn(['slide', 'sectionList'], document.createNode({ path: normalized, label }));
			else document.setIn(['slide', 'sectionList'], document.createNode([{ path: normalized, label }]));
		}, { label: `Folder ${normalized}: ${label}`, groupKey: `section:${normalized}` }));
	}

	// Create an empty folder by default. An optional first page is opened on request.
	sectionCreate(label = 'New folder', { parent = '', isPageMade = false } = {}) {
		if (parent && !this.sectionList.some(item => item.path === parent)) return null;
		const pathTakenList = [...this.pageList.map(page => page.path), ...this.sectionList.map(section => section.path)];
		const sectionPath = slidePathJoin(parent, slideSegmentFree(parent, slideSegmentOf(label, 'folder'), pathTakenList));
		const made = this.run(() => this.session.docChange((document) => {
			const section = { path: sectionPath, label };
			if (document.hasIn(['slide', 'sectionList'])) document.addIn(['slide', 'sectionList'], document.createNode(section));
			else document.setIn(['slide', 'sectionList'], document.createNode([section]));
			return sectionPath;
		}, { label: `New folder ${label}` }));
		if (!made) return null;
		if (!isPageMade) return sectionPath;
		return this.pageCreate({ sectionPath, afterPath: '' });
	}

	// a section taken away with its pages
	sectionRemove(path) {
		const normalized = slidePathNormalize(path);
		return this.run(() => this.session.docChange((document, value) => {
			const indexList = (value.sceneList ?? []).map((scene, index) => [slidePathNormalize(scene.path), index]).filter(([item]) => item.startsWith(`${normalized}/`)).map(([, index]) => index);
			if (indexList.length >= (value.sceneList ?? []).length) throw new Error('A project keeps at least one page.');
			for (const index of indexList.reverse()) document.deleteIn(['sceneList', index]);
			if (value.root && inFolder(value.root, normalized)) document.delete('root');
			for (const [keys, field] of [[['sectionList'], 'path'], [['buildTargetList'], 'folderPath'], [['numbering', 'ruleList'], 'section']]) {
				const location = ['slide', ...keys];
				const list = keys.reduce((obj, k) => obj?.[k], value.slide) ?? [];
				for (let i = list.length - 1; i >= 0; --i) {
					if (list[i][field] && inFolder(list[i][field], normalized)) document.deleteIn([...location, i]);
				}
			}
		}, { label: `Remove folder ${normalized}` }));
	}

	// Each target and its page IDs live in the project, so a change participates
	// in the same save, undo and redo as an edit to a page.
	get buildList() { return buildTargets(this.value); }
	get buildSource() { return this.buildList.find(item => item.id === this.buildId); }
	get buildEntries() { return this.buildSteps[this.buildAt - 1] ?? this.buildSource?.entries; }
	get buildDirty() {
		const base = this.buildSource?.entries;
		return Boolean(base && this.buildAt && (base.length !== this.buildEntries.length || base.some((e,i) => e.pageId !== this.buildEntries[i].pageId)));
	}
	get buildValue() { return this.buildDirty ? buildDraftApply(this.value, this.buildId, this.buildEntries) : this.value; }
	get buildValueWhole() { return slidePictureValueRestore(this.buildValue); }
	get build() { return this.buildSource ? buildResolve(this.buildValue, this.buildId) : null; }
	buildReset() { this.buildSteps = []; this.buildAt = 0; }

	// Dragging and picking pages only change small immutable arrays. Fold them
	// into the project once on Save or before the next document command. Only
	// save() writes the project to storage.
	buildCommit() {
		if (this.buildDirty && !this.session.docChange((document, value) => {
			buildDraftApply(value, this.buildId, this.buildEntries, document);
		}, { label: 'Edit build target' })) {
			this.message = this.session.message || 'That was not done.';
			return false;
		}
		if (this.buildSteps.length) this.buildReset();
		return true;
	}

	buildOpen(id) {
		if (id === this.buildId || !this.buildCommit()) return;
		this.session.canvasCommit();
		this.buildId = id;
	}

	buildCreate(label, folderPath, paths) {
		const id = buildId();
		const made = this.run(() => this.session.docChange((document, value) => {
			const entries = buildEntriesAdd(document, value, [], paths);
			const target = { id, label, folderPath, entries };
			const at = ['slide', 'buildTargetList'];
			if (document.hasIn(at)) document.addIn(at, document.createNode(target));
			else document.setIn(at, document.createNode([target]));
			return id;
		}, { label: 'New build target' }));
		if (made) this.buildOpen(id);
		return made;
	}

	buildChange(id, change) {
		return this.run(() => this.session.docChange((document, value) => {
			const list = buildTargets(value);
			const index = list.findIndex(one => one.id === id);
			if (index < 0) throw new Error('Build target not found.');
			const at = ['slide', 'buildTargetList', index];
			const target = change(list[index], document, value);
			if (target) document.setIn(at, document.createNode(target));
			else document.deleteIn(at);
		}, { label: 'Edit build target' }));
	}

	buildMove(id, folderPath, beforePath, beforeId) {
		const list = this.buildList.filter(target => target.id !== id);
		const target = this.buildList.find(item => item.id === id);
		const at = list.findIndex(item => item.id === beforeId);
		list.splice(at < 0 ? list.length : at, 0, { ...target, folderPath, beforePath });
		return this.projectSet('slide.buildTargetList', list);
	}

	buildAdd(id, paths) {
		if (id === this.buildId && this.buildSource) {
			const existing = new Set(this.build.rows.map(row => row.page?.path));
			return this.buildEntriesSet(buildEntriesAdd(null, this.value, this.buildEntries, paths.filter(path => !existing.has(path))));
		}
		return this.buildChange(id, (target, doc, value) => ({
			...target, entries: buildEntriesAdd(doc, value, target.entries, paths),
		}));
	}

	buildEntriesSet(entries) {
		if (!this.buildSource || !this.isEditable) return false;
		const previous = this.buildEntries;
		if (entries.length === previous.length && entries.every((e,i) => e.pageId === previous[i].pageId)) return true;
		this.buildSteps = [...this.buildSteps.slice(0, this.buildAt), entries];
		this.buildAt++;
		return true;
	}

	// Move the whole subtree in one history step, including empty folders,
	// numbering rules, target locations and the framework's references.
	resourceMove(path, folderPath, beforePath = '') {
		const from = slidePathNormalize(path);
		const parent = folderPath ? slidePathNormalize(folderPath) : '';
		const paths = [...this.sectionList, ...this.pageList].map(item => item.path);
		if (from === '/' || !paths.includes(from) || inFolder(parent, from)
			|| (parent && !this.sectionList.some(folder => folder.path === parent))) return null;
		const to = slidePathParent(from) === parent ? from
			: slidePathJoin(parent, slideSegmentFree(parent, slidePathLast(from), paths));
		const remap = item => item && inFolder(item, from) ? to + item.slice(from.length) : item;
		return this.run(() => this.session.docChange((document, value) => {
			if (to !== from) {
				switchDocPathMove(document, value, from, to);
				const update = (keys, old) => {
					if (remap(old) !== old) document.setIn(keys, remap(old));
				};
				(value.slide?.sectionList ?? []).forEach((folder, index) => {
					update(['slide', 'sectionList', index, 'path'], folder.path);
				});
				(value.slide?.numbering?.ruleList ?? []).forEach((rule, index) => {
					update(['slide', 'numbering', 'ruleList', index, 'section'], rule.section);
				});
				buildTargets(value).forEach((target, index) => {
					for (const key of ['folderPath', 'beforePath']) update(['slide', 'buildTargetList', index, key], target[key]);
				});
			}
			const list = document.get('sceneList');
			const moved = [], rest = [];
			list.items.forEach((node, i) => {
				const old = slidePathNormalize(value.sceneList[i].path);
				if (inFolder(old, from)) moved.push(node);
				else rest.push({ node, path: old });
			});
			const at = beforePath ? rest.findIndex(item => inFolder(item.path, beforePath)) : -1;
			const last = rest.findLastIndex(item => inFolder(item.path, parent));
			const nodes = rest.map(item => item.node);
			nodes.splice(at >= 0 ? at : last < 0 ? nodes.length : last + 1, 0, ...moved);
			list.items = nodes;
			return to;
		}, { label: 'Move ' + from, targetKeyOf: remap }));
	}

	// ------------------------------------------------------------ pages

	// where a new page goes in the document: after the page given, else after the last page of the section
	pageInsertIndexOf(value, sectionPath, afterPath) {
		const list = value.sceneList ?? [];
		if (afterPath) {
			const at = this.sceneIndexOf(value, slidePathNormalize(afterPath));
			if (at >= 0) return at + 1;
		}
		let at = -1;
		list.forEach((scene, index) => { if (scene && inFolder(slidePathNormalize(scene.path), sectionPath)) at = index; });
		return at >= 0 ? at + 1 : list.length;
	}

	// A new page: blank, from a template ({ data, name, id }), or with a diagram given (nodeList: what stands
	// on it beside its box). In a section (sectionPath, '' the top), after a page (afterPath) or last there.
	// -> its path, opened
	pageCreate({ sectionPath = this.page?.sectionPath ?? '', afterPath = this.page?.sectionPath === sectionPath ? this.pagePath : '', label = '', template = null, nodeList = null, slide = null } = {}) {
		const section = sectionPath ? slidePathNormalize(sectionPath) : '';
		if (template) return this.templateInsert(template, { sectionPath, afterPath, label, objectsPage: true });
		const labelUsed = String(label || 'New page');
		const pathTakenList = [...this.pageList.map(page => page.path), ...this.sectionList.map(one => one.path)];
		const path = slidePathJoin(section, slideSegmentFree(section, slideSegmentOf(labelUsed), pathTakenList));
		const info = this.info;
		const { pageId: _id, ...pageOptions } = slide ?? {};
		const scene = { path, label: labelUsed, isTitleHidden: true, ...(slide ? { slide: pageOptions } : {}), diagram: slidePageDiagramBuild(info, nodeList ? slidePictureValueHold(nodeList) : slidePageBlankNodeListBuild(info, labelUsed)) };
		const made = this.run(() => this.session.docChange((document, value) => {
			document.get('sceneList').items.splice(this.pageInsertIndexOf(value, section, afterPath), 0, document.createNode(scene));
			return path;
		}, { label: `New page ${path}` }));
		if (!made) return null;
		this.pageOpen(path);
		return path;
	}

	// a copy of a page, right after it
	pageDuplicate(pagePath) {
		const page = slidePageGet(this.value, pagePath);
		if (!page) return null;
		const pathTakenList = [...this.pageList.map(one => one.path), ...this.sectionList.map(one => one.path)];
		const path = slidePathJoin(page.sectionPath, slideSegmentFree(page.sectionPath, slidePathLast(page.path), pathTakenList));
		const scene = { ...JSON.parse(JSON.stringify(page.scene)), path, label: `${page.label} (copy)` };
		if (scene.slide) delete scene.slide.pageId;
		const made = this.run(() => this.session.docChange((document, value) => {
			document.get('sceneList').items.splice(this.sceneIndexOf(value, page.path) + 1, 0, document.createNode(scene));
			return path;
		}, { label: `Copy of ${page.path}` }));
		if (made) this.pageOpen(path);
		return made;
	}

	pageRemove(pagePath) { return this.run(() => this.session.sceneRemove(pagePath)); }
	pageLabelSet(pagePath, label) {
		const name = String(label ?? '').trim() || slidePathLast(pagePath);
		return this.run(() => this.session.docChange((document, value) => {
			const index = this.sceneIndexOf(value, pagePath);
			document.setIn(['sceneList', index, 'label'], name);
			const id = value.sceneList[index].slide?.pageId;
			if (id) buildTargets(value).forEach((target, i) => target.entries.forEach((entry, j) => {
				if (entry.pageId === id) document.setIn(['slide', 'buildTargetList', i, 'entries', j, 'label'], name);
			}));
		}, { label: 'Rename page', groupKey: 'label:' + pagePath }));
	}
	// among the pages beside it: one place up or down
	pageMove(pagePath, step) { return this.run(() => this.session.sceneMove(pagePath, step)); }

	// A page put elsewhere: into a section (sectionPath, '' the top) before a page of it (beforePath), or last
	// there. Its path follows its section (what names it is written again); its place in the document is
	// where it is shown.
	pageMoveTo(pagePath, sectionPath, beforePath = '') {
		return this.resourceMove(pagePath, sectionPath, beforePath);
	}

	// a value of what a page says as a slide (slide.number.isCounted, slide.number.text, slide.note): '' takes it away
	pageSlideSet(pagePath, keyPath, value, { groupKey = null } = {}) {
		const normalized = slidePathNormalize(pagePath);
		return this.run(() => this.session.docChange((document, doc) => {
			const index = this.sceneIndexOf(doc, normalized);
			if (index < 0) throw new Error(`${normalized} is no page.`);
			const at = ['sceneList', index, 'slide', ...keyPath.split('.')];
			if (value === '' || value === null || value === undefined) { if (document.hasIn(at)) document.deleteIn(at); } else document.setIn(at, document.createNode(value));
		}, { label: `${normalized}: ${keyPath}`, groupKey }));
	}

	// ------------------------------------------------------------ states

	// the nodes of a page changed: fn(nodeList) answers the new list
	pageNodesChange(pagePath, change, label) {
		const normalized = slidePathNormalize(pagePath);
		return this.run(() => this.session.docChange((document, value) => {
			const index = this.sceneIndexOf(value, normalized);
			if (index < 0) throw new Error(`${normalized} is no page.`);
			// what is given may hold pictures as they are kept (the assistant's, a file's): held as the rest
			const nodeList = slidePictureValueHold(change(JSON.parse(JSON.stringify(value.sceneList[index].diagram?.nodes ?? []))));
			document.setIn(['sceneList', index, 'diagram', 'nodes'], document.createNode(nodeList.map(slideNodeCurrent)));
		}, { label }));
	}

	// A new state of a page: a box of the shape of the project, half as wide as the page, in its middle (the page
	// seen closer), named. -> its id. A page without a box gets its box first.
	stateAdd(pagePath = this.pagePath, { name = '' } = {}) {
		const page = slidePageGet(this.value, pagePath);
		if (!page) return null;
		const info = this.info;
		const stateList = slideStateListGet(page.scene);
		const pageRect = stateList[0]?.rect ?? { x: 0, y: 0, width: info.pageSize.width, height: info.pageSize.height };
		const idTaken = new Set((page.scene.diagram?.nodes ?? []).map(node => String(node.id)));
		let number = stateList.length || 1;
		while (idTaken.has(`state-${number}`)) number += 1;
		const id = `state-${number}`;
		const width = pageRect.width / 2;
		const box = slidePageBoxBuild(info.pageSize, info.aspect, { id, name: name || `State ${number}`, x: pageRect.x + pageRect.width / 4, y: pageRect.y + pageRect.height / 4, width });
		const made = this.pageNodesChange(page.path, (nodeList) => {
			const list = stateList.length ? nodeList : [slidePageBoxBuild(info.pageSize, info.aspect), ...nodeList];
			// after the boxes there are: the first box stays the page
			const at = list.reduce((last, node, index) => (node?.renderer?.type === SLIDE_BOX_TYPE ? index : last), -1);
			list.splice(at + 1, 0, box);
			return list;
		}, `New state of ${page.path}`);
		return made ? id : null;
	}

	stateRemove(pagePath, stateId) {
		return this.pageNodesChange(pagePath, nodeList => nodeList.filter(node => String(node.id) !== stateId), `Remove the state ${stateId}`);
	}

	stateLabelSet(pagePath, stateId, name) {
		return this.pageNodesChange(pagePath, nodeList => nodeList.map(node => (String(node.id) === stateId ? { ...node, data: { ...(node.data ?? {}), name } } : node)), `State ${stateId}: ${name}`);
	}

	// a box of a page given the shape of the project again (its width kept)
	boxFit(pagePath, nodeId) {
		const info = this.info;
		return this.pageNodesChange(pagePath, nodeList => nodeList.map(node => (String(node.id) === nodeId && Number.isFinite(node.size?.width)
			? { ...node, size: { ...node.size, ...slideBoxFitGet({ width: node.size.width }, info.ratio) }, data: { ...(node.data ?? {}), ratio: info.aspect } } : node)), `The box ${nodeId} made ${info.aspect}`);
	}

	// a page that has no box given one, around the origin
	boxAdd(pagePath) {
		const info = this.info;
		return this.pageNodesChange(pagePath, nodeList => [slidePageBoxBuild(info.pageSize, info.aspect), ...nodeList], `A box for ${pagePath}`);
	}

	// ------------------------------------------------------------ animations

	animationListSet(pagePath, list) {
		return this.pageSlideSet(pagePath, 'animationList', list.length ? list : '');
	}

	animationAdd(pagePath = this.pagePath) {
		const page = slidePageGet(this.value, pagePath);
		if (!page) return null;
		const list = Array.isArray(page.scene.slide?.animationList) ? page.scene.slide.animationList : [];
		const idTaken = new Set(list.map(animation => animation?.id));
		let number = list.length + 1;
		while (idTaken.has(`animation-${number}`)) number += 1;
		const id = `animation-${number}`;
		// a walk through every state of the page, and back to the page
		const stepList = [...slideStateListGet(page.scene).filter(state => !state.isDefault).map(state => ({ state: state.id, second: 0.6, hold: 1.5 })), { state: '', second: 0.6, hold: 0 }];
		return this.animationListSet(pagePath, [...list, { id, label: `Animation ${number}`, start: 'link', stepList }]) ? id : null;
	}

	animationChange(pagePath, animationId, change) {
		const page = slidePageGet(this.value, pagePath);
		const list = Array.isArray(page?.scene.slide?.animationList) ? page.scene.slide.animationList : [];
		return this.animationListSet(pagePath, list.map(animation => (animation?.id === animationId ? change(JSON.parse(JSON.stringify(animation))) : animation)).filter(Boolean));
	}

	animationRemove(pagePath, animationId) { return this.animationChange(pagePath, animationId, () => null); }

	// ------------------------------------------------------------ templates

	selectionSnapshot(canvas = this.session.panel.card?.editor) {
		return this.page && canvas ? templateObjectsGet(this.page.scene.diagram, canvas.store.selectKeyList, canvas) : null;
	}

	templateSave(pagePath = this.pagePath, options = {}) {
		const template = templateBuild(this.value, { label: this.page?.label || 'Template', paths: [pagePath], ...options });
		if (!template) return '';
		const id = this.library.templateCreate(template);
		runInAction(() => { this.message = id ? '' : this.library.readOnlyReason || 'The template was not kept.'; });
		return id;
	}

	templateInsert(templateGiven, { sectionPath = this.page?.sectionPath ?? '', afterPath = this.pagePath, position, label, objectsPage = false, offset, isCopy = false } = {}) {
		if (!this.isEditable) return null;
		// a template comes as it is kept: its pictures held, as those of the project it goes into
		const template = { ...templateGiven, data: slidePictureValueHold(templateGiven.data) };
		const taken = [...this.pageList, ...this.sectionList].map(item => item.path);
		const objects = !objectsPage && template.data.objects;
		const path = this.pagePath;
		const diagram = this.page?.scene.diagram;
		const box = diagram?.nodes.find(node => node.renderer.type === SLIDE_BOX_TYPE);
		const center = position ?? { x: (box?.position?.x ?? 0) + (box?.size?.width ?? this.info.pageSize.width) / 2, y: (box?.position?.y ?? 0) + (box?.size?.height ?? this.info.pageSize.height) / 2 };
		const placed = objects && templateObjectsPlace(objects, diagram, center, offset);
		const scenes = templateScenesBuild(template, this.info, sectionPath, taken, { objectsPage, label, placed, isCopy });
		const append = (doc, base) => {
			for (const kind of ['nodes', 'connections']) {
				if (!placed[kind].length) continue;
				const location = [...base, kind];
				if (!doc.hasIn(location)) doc.setIn(location, doc.createNode([]));
				for (const item of placed[kind]) doc.addIn(location, doc.createNode(item));
			}
		};
		// An insertion on just this page uses its normal canvas history and selection.
		const canvas = this.session.panel.card?.editor;
		if (placed && !scenes.length && canvas) {
			let changed = false;
			canvas.change(() => {
				changed = canvas.store.changeApply(doc => append(doc, []));
				if (changed) canvas.store.selectKeyListSet(placed.keys);
			});
			this.message = changed ? '' : canvas.store.message || 'Could not insert the selection.';
			return changed ? path : null;
		}
		// A series and its optional objects are a single document history step.
		const made = this.run(() => this.session.docChange((doc, value) => {
			if (placed) append(doc, ['sceneList', this.sceneIndexOf(value, path), 'diagram']);
			const index = this.pageInsertIndexOf(value, sectionPath, afterPath);
			doc.get('sceneList').items.splice(index, 0, ...scenes.map(scene => doc.createNode(scene)));
			return scenes[0]?.path ?? path;
		}, { label: isCopy ? 'Paste' : 'Insert template' }));
		if (made && !placed) this.pageOpen(made);
		return made;
	}
}
