// A build target is an ordered list of references. A path is an address in the
// editor, never the identity of a page. A deleted entry keeps its last label.
import { slidePageListGet, slidePathNormalize, slidePathParent, slideStateListGet } from './slide-project.js';

export const buildTargets = value => Array.isArray(value?.slide?.buildTargetList) ? value.slide.buildTargetList : [];
export const buildId = () => globalThis.crypto.randomUUID();
export const inFolder = (path, folder) => !folder || path === folder || path.startsWith(folder + '/');

// Assign IDs only when a page first joins a target, in the same history step.
// A project without targets needs no migration. IDs survive a move or a rename.
export function buildEntriesAdd(document, value, entries, paths) {
	const byPath = new Map(value.sceneList.map((scene, i) => [slidePathNormalize(scene.path), i]));
	const used = new Set(entries.map(entry => entry.pageId));
	const result = [...entries];
	for (const path of new Set(paths)) {
		const i = byPath.get(path);
		const scene = value.sceneList[i];
		if (!scene?.diagram) continue;
		const pageId = scene.slide?.pageId || buildId();
		if (used.has(pageId)) continue;
		if (!scene.slide?.pageId && document) document.setIn(['sceneList', i, 'slide', 'pageId'], pageId);
		result.push({ pageId, label: scene.label || path, ...(!document && !scene.slide?.pageId ? { sourcePath: path } : {}) });
		used.add(pageId);
	}
	return result;
}

// Only an unsaved addition can use a temporary path. It is resolved before any
// other document command, so a deleted page can never be retargeted by path.
export function buildDraftApply(value, id, entries, document = null) {
	const index = buildTargets(value).findIndex(target => target.id === id);
	if (index < 0) throw new Error('Build target not found.');
	const assigned = new Map(entries.filter(e => e.sourcePath).map(e => [e.sourcePath, e.pageId]));
	const sceneList = value.sceneList.map((scene, i) => {
		const pageId = assigned.get(slidePathNormalize(scene.path));
		if (!pageId) return scene;
		document?.setIn(['sceneList', i, 'slide', 'pageId'], pageId);
		return { ...scene, slide: { ...scene.slide, pageId } };
	});
	const clean = entries.map(({ pageId, label }) => ({ pageId, label }));
	document?.setIn(['slide', 'buildTargetList', index, 'entries'], document.createNode(clean));
	const buildTargetList = [...buildTargets(value)];
	buildTargetList[index] = { ...buildTargetList[index], entries: clean };
	return { ...value, sceneList, slide: { ...value.slide, buildTargetList } };
}

// Page numbers in authored links refer to the original page. Resolve those
// before renumbering. Relative navigation (next, previous, first, last) stays
// relative to this build. Walk cell and connection links as well as node links.
function mapLinks(object, resolve) {
	if (!object || typeof object !== 'object') return object;
	let result = object;
	for (const [key, item] of Object.entries(object)) {
		const next = key === 'link' && typeof item === 'string' ? resolve(item) : mapLinks(item, resolve);
		if (item === next) continue;
		if (result === object) result = Array.isArray(object) ? [...object] : { ...object };
		if (next === undefined) delete result[key]; else result[key] = next;
	}
	return result;
}

export function buildResolve(value, id) {
	const target = buildTargets(value).find(one => one.id === id);
	if (!target) return null;
	const pages = slidePageListGet(value);
	const byId = new Map(pages.map(page => [page.scene.slide?.pageId, page]));
	const byPath = new Map(pages.map(page => [page.path, page]));
	const rows = target.entries.map(entry => ({ entry, page: entry.pageId && byId.get(entry.pageId) }));
	const included = rows.flatMap(row => row.page ? [row.page] : []);
	const paths = new Set(included.map(page => page.path));
	const warnings = new Map();
	const sceneList = included.map(page => {
		const diagram = mapLinks(page.scene.diagram, link => {
			const text = link.trim();
			const numeric = /^page:\s*(\d+)$/.exec(text);
			if (!numeric && !text.startsWith('/')) return link;
			const path = numeric ? pages.find(one => one.number === Number(numeric[1]))?.path : slidePathNormalize(text.split(/[@#]/)[0]);
			let dest = byPath.get(path);
			if (!dest && path) {
				const parent = byPath.get(slidePathParent(path));
				if (parent && slideStateListGet(parent.scene).some(s => !s.isDefault && parent.path + '/' + s.id === path)) dest = parent;
				// Folder links open the first included page in that folder.
				if (!dest && !parent) {
					const first = included.find(one => inFolder(one.path, path));
					if (first) return first.path;
				}
			}
			if (dest && paths.has(dest.path)) return numeric ? dest.path : link;
			const destination = dest?.path || path || text;
			warnings.set(JSON.stringify([page.path, destination]), { page, destination, label: dest?.label || destination });
			// An omitted page cannot be followed, including in offline HTML.
			return undefined;
		});
		return { ...page.scene, diagram };
	});
	const slide = { ...value.slide };
	delete slide.buildTargetList;
	if (slide.sectionList) slide.sectionList = slide.sectionList.filter(folder => included.some(page => inFolder(page.path, folder.path)));
	const output = { ...value, slide, sceneList, root: sceneList[0]?.path };
	return { target, rows, warnings: [...warnings.values()], deleted: rows.length - included.length, output };
}

// Move an entry without changing a page or any other sequence.
export function buildEntryMove(entries, from, to) {
	const result = [...entries];
	if (from >= 0 && from < entries.length && to >= 0 && to < entries.length) result.splice(to, 0, ...result.splice(from, 1));
	return result;
}
