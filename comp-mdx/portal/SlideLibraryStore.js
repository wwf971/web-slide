import { comparer, makeAutoObservable, reaction, runInAction, when } from 'mobx';
import { parse as yamlParse, stringify as yamlStringify } from 'yaml';
import { SLIDE_KIND_PROJECT, SLIDE_KIND_TEMPLATE, SLIDE_PARTITION_EXAMPLE, SLIDE_PARTITION_OWN } from '../slide-app.js';
import { templateFolder, templateScenesBuild } from '../project/slide-template.js';
import { slideProjectInfoGet, slideProjectNew, slidePageListGet, slideTemplateRead } from '../project/slide-project.js';
import { slidePictureTextRestore } from '../project/slide-picture-hold.js';
import { SLIDE_REASON } from './slide-reason.js';

// The projects and the page templates there are (doc/slide-portal.md#what-is-kept): those the package brings
// (the partition example of the object providing the portal: read, and copied to start from), and those of
// the person (theirs to change).
//
//   project       { id, text (the project, yaml), isOwn, timeCreated, timeChanged }
//   template   { id, text (a page template, yaml), isOwn, ... }
//
// WHERE A PERSON'S OWN ARE KEPT (place) is the page's, never the person's choice:
//   object    as data items of the partition `real` of the object: files of this machine where the page is
//             served by its development server, or, where the page keeps that partition at a storage point
//             it reaches itself (the product), for the account signed in, on every device
//   browser   in this browser only (its local storage): a page with nothing to write to (a static site)
//
// What is written is written one thing after another for each project (keepRun), and what fails is said
// (keepProblem), the project staying as it is here.

const STORAGE_KEY = 'slide.library';
const DRIVER_PLACE_PAGE = 'page';

export const LIBRARY_PLACE_BROWSER = 'browser';
export const LIBRARY_PLACE_OBJECT = 'object';

const idNew = () => {
	for (;;) {
		const id = Math.random().toString(36).slice(2, 13);
		if (/^[a-z]/.test(id) && id.length >= 10) return id;
	}
};

export function slideTextParse(text) {
	try {
		const value = yamlParse(String(text ?? ''));
		return value && typeof value === 'object' ? { code: 0, message: '', data: value } : { code: -1, message: 'not a mapping' };
	} catch (error) {
		return { code: -1, message: String(error?.message ?? error) };
	}
}

export const slideTextBuild = value => yamlStringify(value, { aliasDuplicateObjects: false, lineWidth: 0 });

// Compare the actual image sources, independent of YAML wrapping and node order.
// Only saves introducing new pictures need an explicit recovery version.
function picturesOf(project) {
	return (project?.sceneList ?? []).flatMap(scene => (scene.diagram?.nodes ?? [])
		.filter(node => node.renderer?.type === 'card-image')
		.map(node => node.data?.src).filter(Boolean));
}

async function confirmWrite(service, id, text, result) {
	if (result?.code !== 0) return result;
	// Larger writes can return just the new head. Reading it schedules the
	// fetch, and the observable asset store reports when the bytes arrive.
	const head = () => service.assetTextGet(id);
	if (head().status === 'loading') {
		try { await when(() => head().status !== 'loading', { timeout: 30000 }); }
		catch { return { code: -1, message: 'Timed out checking the saved project.' }; }
	}
	const read = head();
	const version = result.data?.versionId;
	if (read.status !== 'done' || read.text !== text || (version && read.versionId && version !== read.versionId)) {
		return { code: -1, message: read.message || 'The saved project does not match the editor.' };
	}
	return result;
}

function storageRead() {
	try {
		const stored = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? 'null');
		const listOf = list => (Array.isArray(list) ? list : []).filter(one => typeof one?.id === 'string' && typeof one.text === 'string').map(one => ({ id: one.id, text: one.text, isOwn: true, timeCreated: Number(one.timeCreated) || Date.now(), timeChanged: Number(one.timeChanged) || Date.now() }));
		return { projectList: listOf(stored?.projectList ?? stored?.deckList), templateList: listOf(stored?.templateList), isAvailable: Boolean(globalThis.localStorage) };
	} catch {
		return { projectList: [], templateList: [], isAvailable: false };
	}
}

const itemTimeGet = (item) => {
	const timeOf = text => (text ? Date.parse(text) || 0 : 0);
	return { timeCreated: timeOf(item?.timeCreated ?? item?.createdAt), timeChanged: timeOf(item?.timeUpdated ?? item?.updatedAt ?? item?.timeCreated) };
};

// a label none of the list has yet: the label itself, else the label and a number
export function slideLabelFree(label, labelList) {
	const taken = new Set(labelList);
	if (!taken.has(label)) return label;
	for (let number = 2; ; number += 1) if (!taken.has(`${label} ${number}`)) return `${label} ${number}`;
}

export class SlideLibraryStore {
	place = '';
	projectList = [];
	templateList = [];
	isLoading = false;
	isStorageAvailable = true;
	isReadingFolders = false;
	folderError = '';
	// { id, message }: what was not kept, said where the project is
	keepProblem = null;
	// Remember failures per project. Saving a different project or renaming a
	// resource must never clear a failed picture write.
	projectFailures = new Map();

	// service: the api of the object providing the portal (config.objectFrontend); accessGet: () -> full |
	// edit | read | none, what the reader may do as the account they act as
	constructor({ service = null, accessGet, projectStore = null } = {}) {
		this.service = service;
		this.projectStore = projectStore;
		this.accessGet = typeof accessGet === 'function' ? accessGet : () => 'full';
		this.makingIdSet = new Set();
		this.writingCountById = new Map();
		this.keepChainById = new Map();
		this.disposeList = [];
		makeAutoObservable(this, { service: false, projectStore: false, accessGet: false, makingIdSet: false, keepChainById: false, disposeList: false }, { autoBind: true });
		this.disposeList.push(reaction(() => this.placeAsked, place => this.placeTake(place), { fireImmediately: true }));
		if (projectStore && this.accessGet() !== 'none') this.foldersReady = this.foldersRead();
	}

	async foldersRead() {
		this.isReadingFolders = true;
		try {
			const items = await this.projectStore.list();
			runInAction(() => { this.projectList = [...this.projectExampleList, ...items]; });
		} catch (error) {
			runInAction(() => { this.folderError = String(error.message ?? error); });
		} finally {
			runInAction(() => { this.isReadingFolders = false; });
		}
	}

	dispose() {
		for (const dispose of this.disposeList) dispose();
		this.disposeList = [];
		this.projectStore?.dispose?.();
	}

	// ------------------------------------------------------------ where things are kept

	get placeAsked() {
		const service = this.service;
		if (!service) return LIBRARY_PLACE_BROWSER;
		const status = service.object?.status;
		if (status !== 'found') return status === 'missing' || status === 'error' ? LIBRARY_PLACE_BROWSER : '';
		const partition = (service.partitionList ?? []).find(one => one.id === SLIDE_PARTITION_OWN);
		if (!partition) return LIBRARY_PLACE_BROWSER;
		// kept at a storage point the page reaches itself (an account), or in the files of the page where
		// it writes them (its development server)
		return partition.storage?.driverPlace === DRIVER_PLACE_PAGE || service.isWritable ? LIBRARY_PLACE_OBJECT : LIBRARY_PLACE_BROWSER;
	}

	get isObject() { return this.place === LIBRARY_PLACE_OBJECT; }

	// whether what is kept is kept for an account (and not in files of this machine)
	get isAccount() {
		if (this.projectStore) return true;
		const partition = (this.service?.partitionList ?? []).find(one => one.id === SLIDE_PARTITION_OWN);
		return this.isObject && partition?.storage?.driverPlace === DRIVER_PLACE_PAGE;
	}

	// why nothing of the person's is kept now ('' when it is)
	get readOnlyReason() {
		if (this.projectStore) {
			if (this.accessGet() === 'none') return SLIDE_REASON.signIn;
			if (this.accessGet() === 'read') return SLIDE_REASON.linkReads;
			if (this.isReadingFolders || this.folderError) return SLIDE_REASON.folderUnavailable;
			return '';
		}
		if (!this.isObject) return this.isStorageAvailable ? '' : SLIDE_REASON.browserKeepsNothing;
		if (this.accessGet() === 'read') return SLIDE_REASON.linkReads;
		return this.service?.partitionWriteUnavailableReasonGet?.(SLIDE_PARTITION_OWN) || '';
	}

	get isReadOnly() { return (this.isObject || !!this.projectStore) && this.readOnlyReason !== ''; }

	placeTake(place) {
		if (!place || place === this.place) return;
		this.place = place;
		this.keepProblem = null;
		this.projectFailures.clear();
		if (place === LIBRARY_PLACE_BROWSER) {
			const stored = storageRead();
			this.isStorageAvailable = stored.isAvailable;
			this.ownTake(this.projectStore ? this.projectOwnList : stored.projectList, stored.templateList);
		}
		this.isLoading = true;
		this.disposeList.push(reaction(() => this.objectAssetListGet(), list => this.objectTake(list), { fireImmediately: true, equals: comparer.structural }));
	}

	// ------------------------------------------------------------ read

	// what the object holds now: the projects and templates of the two partitions read here, each with its
	// text as far as it is read. In the browser place only what the package brings is read from it
	objectAssetListGet() {
		const service = this.service;
		if (!service) return [];
		const partitionList = this.isObject ? [SLIDE_PARTITION_EXAMPLE, SLIDE_PARTITION_OWN] : [SLIDE_PARTITION_EXAMPLE];
		return [SLIDE_KIND_PROJECT, SLIDE_KIND_TEMPLATE].flatMap(kind => (service.assetList(kind) ?? [])
			.filter(asset => !this.projectStore || kind !== SLIDE_KIND_PROJECT || asset.partition === SLIDE_PARTITION_EXAMPLE)
			.filter(asset => asset.status !== 'deleted' && partitionList.includes(asset.partition))
			.map((asset) => {
				const read = service.assetTextGet(asset.key);
				return { id: asset.key, kind, isOwn: asset.partition === SLIDE_PARTITION_OWN, status: read.status, text: read.status === 'done' ? read.text : '', ...itemTimeGet(asset.item) };
			}));
	}

	objectTake(assetList) {
		const takeOf = (kind, listNow) => {
			const assetById = new Map(assetList.filter(asset => asset.kind === kind).map(asset => [asset.id, asset]));
			const list = [];
			for (const one of listNow) {
				// in the browser place, what is own is not in the object
				if (one.isOwn && (!this.isObject || (this.projectStore && kind === SLIDE_KIND_PROJECT))) { list.push(one); continue; }
				const asset = assetById.get(one.id);
				if (!asset) { if (this.makingIdSet.has(one.id)) list.push(one); continue; }
				assetById.delete(one.id);
				const isWritingHere = (this.writingCountById.get(one.id) ?? 0) > 0 || this.projectFailures.has(one.id);
				// written elsewhere (another page of the account): taken in, unless it is being written here
				if (asset.status === 'done' && !isWritingHere && asset.text !== one.text) { one.text = asset.text; one.timeChanged = asset.timeChanged || one.timeChanged; }
				list.push(one);
			}
			const addList = [...assetById.values()].filter(asset => asset.status === 'done' && slideTextParse(asset.text).code === 0)
				.map(asset => ({ id: asset.id, text: asset.text, isOwn: asset.isOwn, timeCreated: asset.timeCreated || 0, timeChanged: asset.timeChanged || 0 }));
			return [...list, ...addList];
		};
		this.projectList = takeOf(SLIDE_KIND_PROJECT, this.projectList);
		this.templateList = takeOf(SLIDE_KIND_TEMPLATE, this.templateList);
		this.isLoading = assetList.some(asset => asset.status === 'loading');
	}

	ownTake(projectList, templateList) {
		this.projectList = [...this.projectList.filter(project => !project.isOwn), ...projectList];
		this.templateList = [...this.templateList.filter(template => !template.isOwn), ...templateList];
	}

	// the projects of the person, the latest changed first; what the package brings, in its order
	get projectOwnList() { return this.projectList.filter(project => project.isOwn).slice().sort((a, b) => b.timeChanged - a.timeChanged); }
	get projectExampleList() { return this.projectList.filter(project => !project.isOwn); }
	get templateOwnList() { return this.templateList.filter(template => template.isOwn); }
	get templateExampleList() { return this.templateList.filter(template => !template.isOwn); }

	projectGet(id) { return this.projectList.find(project => project.id === id) ?? null; }
	templateGet(id) { return this.templateList.find(template => template.id === id) ?? null; }

	// what a project is called, and how many pages it has: read from its text
	projectSummaryGet(id) {
		const project = this.projectGet(id);
		const read = project ? slideTextParse(project.text) : { code: -1 };
		if (read.code !== 0) return { title: id, pageCount: 0, aspect: '' };
		const info = slideProjectInfoGet(read.data);
		return { title: info.title || 'Untitled project', pageCount: slidePageListGet(read.data).length, aspect: info.aspect };
	}

	templateDataGet(id) {
		const template = this.templateGet(id);
		const read = template ? slideTextParse(template.text) : { code: -1 };
		return read.code === 0 && slideTemplateRead(read.data).code === 0 ? read.data : null;
	}

	// every template that reads, what the package brings first: [{ id, isOwn, data }]
	get templateReadList() {
		return [...this.templateExampleList, ...this.templateOwnList].map(template => ({ id: template.id, isOwn: template.isOwn, data: this.templateDataGet(template.id) })).filter(one => one.data);
	}

	// ------------------------------------------------------------ written

	// one thing kept for an id, after what was asked for it before
	keepRun(id, run, { isMaking = false, isProjectSave = false } = {}) {
		if (isMaking) this.makingIdSet.add(id);
		this.writingCountById.set(id, (this.writingCountById.get(id) ?? 0) + 1);
		const step = async () => {
			let result;
			try {
				result = await run(this.service);
			} catch (error) {
				result = { code: -1, message: String(error?.message ?? error) };
			}
			runInAction(() => {
				if (isMaking) this.makingIdSet.delete(id);
				if (isProjectSave) {
					if (result?.code === 0) this.projectFailures.delete(id);
					else this.projectFailures.set(id, result?.message || 'The project was not saved.');
				}
				this.writingCountById.set(id, Math.max(0, (this.writingCountById.get(id) ?? 1) - 1));
				if (result?.code === 0) { if (this.keepProblem?.id === id) this.keepProblem = null; } else this.keepProblem = { id, message: result?.message || 'it was not kept' };
			});
			return result;
		};
		const next = (this.keepChainById.get(id) ?? Promise.resolve()).then(step, step);
		this.keepChainById.set(id, next);
		return next;
	}

	persist(changedId) {
		if (this.isObject) return true;
		// setItem is atomic. Never overwrite the browser's last good library
		// with a filtered list missing the project that just grew.
		const keepOf = list => list.filter(one => one.isOwn).map(({ id, text, timeCreated, timeChanged }) => ({ id, text, timeCreated, timeChanged }));
		try {
			const projectList = this.projectStore ? storageRead().projectList : keepOf(this.projectList);
			globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify({ projectList, templateList: keepOf(this.templateList) }));
			this.isStorageAvailable = true;
			if (!this.projectStore) this.projectFailures.clear();
			this.keepProblem = null;
			return true;
		} catch (error) {
			this.isStorageAvailable = false;
			if (changedId) {
				this.keepProblem = { id: changedId, message: String(error.message || error) };
				if (this.projectGet(changedId)) this.projectFailures.set(changedId, this.keepProblem.message);
			}
			return false;
		}
	}

	// Single documents and templates embed the bytes. The folder writer
	// resolves held pictures to files directly from the editor's draft.
	textKeptOf(text) {
		try { return { text: slidePictureTextRestore(text) }; } catch (error) { return { message: String(error?.message ?? error) }; }
	}

	itemAdd(kind, textGiven, name, fromId) {
		if (this.isReadOnly) return '';
		const kept = this.projectStore && kind === SLIDE_KIND_PROJECT ? { text: textGiven } : this.textKeptOf(textGiven);
		if (kept.text === undefined) { this.keepProblem = { id: '', message: kept.message }; return ''; }
		const { text } = kept;
		const id = idNew();
		const item = { id, text, isOwn: true, timeCreated: Date.now(), timeChanged: Date.now() };
		if (kind === SLIDE_KIND_PROJECT) this.projectList.push(item); else this.templateList.push(item);
		if (this.projectStore && kind === SLIDE_KIND_PROJECT) {
			this.folderWrite(id, text, fromId, true);
			return id;
		}
		this.persist(id);
		if (this.isObject) {
			void this.keepRun(id, service => service.assetCreate({
				key: id, kind, name: name || id, pathList: [`/${SLIDE_PARTITION_OWN}/${kind}/${id}`], lang: 'yaml', text, partition: SLIDE_PARTITION_OWN,
			}), { isMaking: true });
		}
		return id;
	}

	// a new project of the person: blank, a copy of a project (fromId) or of a text (fromText: an example as the app
	// brings it), its title said anew, or one page made from a page template ({ id, name, data }).
	// -> its id ('' when none is made)
	projectCreate({ title = '', aspect, fromId = '', fromText = '', template = null } = {}) {
		const titleList = this.projectOwnList.map(project => this.projectSummaryGet(project.id).title);
		let value;
		if (fromId || fromText) {
			const read = slideTextParse(fromId ? this.projectGet(fromId)?.text ?? '' : fromText);
			if (read.code !== 0) return '';
			value = { ...read.data, title: slideLabelFree(title || slideProjectInfoGet(read.data).title || 'Untitled project', titleList) };
		} else if (template) {
			value = slideProjectNew({ title: slideLabelFree(title || 'Untitled project', titleList), aspect: template.data.aspect });
			value.sceneList = templateScenesBuild(template, slideProjectInfoGet(value), '', [], { objectsPage: true });
		} else value = slideProjectNew({ title: slideLabelFree(title || 'Untitled project', titleList), aspect });
		return this.itemAdd(SLIDE_KIND_PROJECT, slideTextBuild(value), value.title, fromId);
	}

	// a project given whole (a file taken in, the assistant's): { code, message, data: { id } }
	projectCreateFromText(text) {
		const read = slideTextParse(text);
		if (read.code !== 0) return { code: -1, message: `The project does not read: ${read.message}` };
		if (!Array.isArray(read.data.sceneList) || read.data.version !== 1) return { code: -1, message: 'A project is a document of scenes: version: 1 and a sceneList.' };
		const id = this.itemAdd(SLIDE_KIND_PROJECT, text, String(read.data.title ?? ''));
		return id ? { code: 0, message: '', data: { id } } : { code: -1, message: this.readOnlyReason || 'Nothing is made here.' };
	}

	// why a project is not changed here ('' when it is): a project of the person where what is theirs is kept; a project
	// the app brings only where the page writes its own files (the package served alone, to work on its examples)
	projectChangeReasonGet(id) {
		const project = this.projectGet(id);
		if (!project) return 'There is no such project.';
		if (project.isOwn) return this.isReadOnly ? this.readOnlyReason : '';
		if (this.service?.isWritable && !this.service.partitionWriteUnavailableReasonGet?.(SLIDE_PARTITION_EXAMPLE)) return '';
		return SLIDE_REASON.projectOfApp;
	}

	folderWrite(id, text, fromId, isMaking = false) {
		void this.keepRun(id, async () => {
			await this.projectStore.write(id, text, fromId);
			return { code: 0 };
		}, { isMaking, isProjectSave: true });
	}

	projectSave(id, textGiven) {
		const project = this.projectGet(id);
		if (!project || this.projectChangeReasonGet(id)) return false;
		const inFolder = this.projectStore && project.isOwn;
		const kept = inFolder ? { text: textGiven } : this.textKeptOf(textGiven);
		if (kept.text === undefined) { this.projectFailures.set(id, kept.message); return false; }
		const { text } = kept;
		// A failed remote write leaves the local copy available for a retry.
		const retry = this.projectFailures.has(id) || this.keepProblem?.id === id;
		if (project.text === text && !retry) return true;
		project.text = text;
		project.timeChanged = Date.now();
		if (inFolder) this.folderWrite(id, text);
		else if (this.isObject || !project.isOwn) {
			void this.keepRun(id, async service => {
				const previous = service.assetTextGet(id);
				const before = slideTextParse(previous.text).data;
				const after = slideTextParse(text).data;
				const known = new Set(picturesOf(before));
				const versioned = this.isAccount && project.isOwn && picturesOf(after).some(src => !known.has(src));
				const write = await service.assetWrite(id, text, { note: 'saved in the editor', ...(versioned ? { mode: 'newVersion' } : {}) });
				const result = await confirmWrite(service, id, text, write);
				if (result?.code !== 0) return result;
				if (after?.title && (after.title !== before?.title || (retry && previous.asset?.name && previous.asset.name !== after.title))) {
					return service.assetMetaSet(id, { name: after.title });
				}
				return result;
			}, { isProjectSave: true });
		} else if (!this.persist(id)) return false;
		return true;
	}

	projectRename(id, title) {
		const project = this.projectGet(id);
		const read = project ? slideTextParse(project.text) : { code: -1 };
		const text = String(title ?? '').trim();
		if (read.code !== 0 || !text) return false;
		return this.projectSave(id, slideTextBuild({ ...read.data, title: text }));
	}

	itemRemove(kind, id) {
		if (this.isReadOnly) return false;
		const list = kind === SLIDE_KIND_PROJECT ? this.projectList : this.templateList;
		const index = list.findIndex(one => one.id === id && one.isOwn);
		if (index < 0) return false;
		if (this.projectStore && kind === SLIDE_KIND_PROJECT) {
			void this.keepRun(id, async () => {
				await this.projectStore.remove(id);
				runInAction(() => {
					this.projectList = this.projectList.filter(one => one.id !== id);
					this.projectFailures.delete(id);
				});
				return { code: 0 };
			});
			return true;
		}
		list.splice(index, 1);
		this.persist(id);
		if (this.isObject) void this.keepRun(id, service => service.assetRemove(id));
		return true;
	}

	projectDelete(id) { return this.itemRemove(SLIDE_KIND_PROJECT, id); }
	templateEdit(id, label, folder) {
		const item = this.templateGet(id);
		const data = this.templateDataGet(id);
		if (!item?.isOwn || this.isReadOnly || !data || !label.trim()) return false;
		const name = label.trim();
		const text = slideTextBuild({ ...data, label: name, folder: templateFolder(folder) });
		item.text = text;
		item.timeChanged = Date.now();
		this.persist(id);
		if (this.isObject) {
			void this.keepRun(id, service => service.assetWrite(id, text, { note: 'Template details' }));
			if (data.label !== name) void this.keepRun(id, service => service.assetMetaSet(id, { name }));
		}
		return true;
	}

	templateDelete(id) { return this.itemRemove(SLIDE_KIND_TEMPLATE, id); }

	// a page template of the person: -> its id
	templateCreate(templateValue) {
		if (slideTemplateRead(templateValue).code !== 0) return '';
		return this.itemAdd(SLIDE_KIND_TEMPLATE, slideTextBuild(templateValue), String(templateValue.label ?? ''));
	}
}
