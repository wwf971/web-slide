import { slidePopupImage } from './slide-output.js';

// A slide project, as data (doc/slide-project.md). Pure: no page, no canvas, no library.
//
// A project is a DOCUMENT OF SCENES of the card diagram framework (its switch layer) with one mapping of
// its own, `slide`. Whatever draws scenes draws a project; what a project adds is said here.
//
//   version: 1
//   title: The talk
//   featureList: [parametric-canvas]        the drawing tools, offered while a page is edited
//   slide:
//     formatVersion: 1
//     aspect: '16:9'                        the shape of EVERY page of the project (width:height)
//     pageWidth: 1280                       how wide the box of a new page is, in the units of a diagram
//     numbering: { start, format, ruleList }                                   (slide-number.js)
//     sectionList: [{ path: /intro, label: Introduction }]                     the words of the folders
//   sceneList:
//     - path: /intro/title                  a PAGE: one scene. its folders are its sections
//       label: Title
//       isTitleHidden: true                 a page says its own title
//       slide: { number: { isCounted, text }, note, animationList, from }
//       diagram:
//         nodes:
//           - { id: page, renderer: { type: scene-box }, position, size, data: { name: Page, ratio: '16:9' } }
//           - { id: zoom, renderer: { type: scene-box }, ..., data: { name: The detail, ratio: '16:9' } }
//           - ... what the page shows
//
// THE PATHS
//   /{section}/{page}            a page (a scene of the document). A page may stand at the top (/{page})
//                                or deeper (/{part}/{section}/{page}): its section is the folder above it
//   /{section}/{page}/{state}    a state of a page: the same page seen through another of its boxes
//   /{section}                   a section: a folder, no scene of its own
//
// A STATE is a bounding box (scene-box) of the page's diagram: what the camera shows there. The first one
// is the page itself, the DEFAULT STATE; every other one is a state named by its id, reached by its path.
// All of them have the shape of the project, so a state is a translation and a zoom of the page, no more.
//
// An ANIMATION of a page is a way through its states, said beforehand: [{ state, second, hold }].

export const SLIDE_FORMAT_VERSION = 1;
export const SLIDE_PAGE_WIDTH = 1280;
export const SLIDE_ASPECT_DEFAULT = '16:9';
export const SLIDE_ASPECT_LIST = [
	{ id: '16:9', label: '16:9 (widescreen)' },
	{ id: '4:3', label: '4:3 (standard)' },
	{ id: '16:10', label: '16:10' },
	{ id: '297:210', label: 'A4 landscape' },
	{ id: '1:1', label: 'Square' },
];
export const SLIDE_BOX_TYPE = 'scene-box';
export const SLIDE_PAGE_BOX_ID = 'page';
export const SLIDE_ANIMATION_START_LIST = ['link', 'next', 'enter'];
export const SLIDE_SECOND_DEFAULT = 0.6;

// ---------------------------------------------------------------- paths

export function slidePathNormalize(path) {
	const segmentList = String(path ?? '').split('/').map(segment => segment.trim()).filter(Boolean);
	return `/${segmentList.join('/')}`;
}

export function slidePathParent(path) {
	const normalized = slidePathNormalize(path);
	const at = normalized.lastIndexOf('/');
	return at <= 0 ? '' : normalized.slice(0, at);
}

export function slidePathLast(path) {
	const normalized = slidePathNormalize(path);
	return normalized.slice(normalized.lastIndexOf('/') + 1);
}

export function slidePathJoin(parent, segment) {
	return slidePathNormalize(`${parent ?? ''}/${segment}`);
}

// a word made a segment of a path: lower case, letters and digits of any language, - between them
export function slideSegmentOf(text, fallback = 'page') {
	const segment = String(text ?? '').trim().toLowerCase().replace(/[\s_/\\@#:?&%"'`<>|*.,;!()[\]{}]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
	return segment || fallback;
}

// a segment no path of the list has below parent: the segment itself, else the segment and a number
export function slideSegmentFree(parent, segment, pathTakenList) {
	const taken = new Set(pathTakenList.map(slidePathNormalize));
	if (!taken.has(slidePathJoin(parent, segment))) return segment;
	for (let number = 2; ; number += 1) if (!taken.has(slidePathJoin(parent, `${segment}-${number}`))) return `${segment}-${number}`;
}

// ---------------------------------------------------------------- the shape of a page

// a ratio as written (16:9, 4/3, 1.6): width over height; null for anything else
export function slideAspectRead(value) {
	if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
	const text = String(value ?? '').trim();
	const match = /^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/.exec(text);
	if (match) {
		const ratio = Number(match[1]) / Number(match[2]);
		return Number.isFinite(ratio) && ratio > 0 ? ratio : null;
	}
	const number = Number(text);
	return text !== '' && Number.isFinite(number) && number > 0 ? number : null;
}

const sceneListOf = value => (Array.isArray(value?.sceneList) ? value.sceneList.filter(scene => scene && typeof scene.path === 'string') : []);
const nodeListOf = scene => (Array.isArray(scene?.diagram?.nodes) ? scene.diagram.nodes : []);
const isBox = node => node?.renderer?.type === SLIDE_BOX_TYPE;
const round = number => Math.round(number * 100) / 100;

// what a project says of itself: { title, aspect, ratio, pageSize: { width, height }, numbering }
export function slideProjectInfoGet(value) {
	const slide = value?.slide && typeof value.slide === 'object' ? value.slide : {};
	const aspect = slideAspectRead(slide.aspect) ? String(slide.aspect) : SLIDE_ASPECT_DEFAULT;
	const ratio = slideAspectRead(aspect);
	const width = Number.isFinite(slide.pageWidth) && slide.pageWidth >= 200 ? slide.pageWidth : SLIDE_PAGE_WIDTH;
	return {
		title: String(value?.title ?? ''),
		aspect,
		ratio,
		pageSize: { width, height: round(width / ratio) },
		numbering: slide.numbering && typeof slide.numbering === 'object' ? slide.numbering : {},
	};
}

// ---------------------------------------------------------------- states

// the states of a page: its bounding boxes, the first the page itself
//   [{ id, label, isDefault, rect: { x, y, width, height } | null }]
export function slideStateListGet(scene) {
	return nodeListOf(scene).filter(isBox).map((node, index) => ({
		id: String(node.id),
		label: String(node.data?.name || (index === 0 ? 'Page' : node.id)),
		isDefault: index === 0,
		rect: Number.isFinite(node.size?.width) && Number.isFinite(node.size?.height)
			? { x: Number(node.position?.x) || 0, y: Number(node.position?.y) || 0, width: node.size.width, height: node.size.height }
			: null,
	}));
}

// the path of a state of a page: the page itself for its default state (or none)
export function slideStatePathOf(pagePath, stateId, scene) {
	const page = slidePathNormalize(pagePath);
	if (!stateId) return page;
	const state = scene ? slideStateListGet(scene).find(one => one.id === stateId) : { isDefault: false };
	return !state || state.isDefault ? page : `${page}/${stateId}`;
}

// the animations of a page, as they are read: every step naming a state the page has ('' its default one)
//   [{ id, label, start: link | next | enter, isLoop, stepList: [{ state, second, hold }] }]
export function slideAnimationListGet(scene) {
	const stateIdSet = new Set(slideStateListGet(scene).filter(state => !state.isDefault).map(state => state.id));
	const list = Array.isArray(scene?.slide?.animationList) ? scene.slide.animationList : [];
	return list.filter(animation => animation && typeof animation.id === 'string' && animation.id).map(animation => ({
		id: animation.id,
		label: String(animation.label || animation.id),
		start: SLIDE_ANIMATION_START_LIST.includes(animation.start) ? animation.start : 'link',
		isLoop: animation.isLoop === true,
		stepList: (Array.isArray(animation.stepList) ? animation.stepList : []).map(step => ({
			state: typeof step === 'string' ? step : String(step?.state ?? ''),
			second: Number.isFinite(step?.second) && step.second >= 0 ? step.second : SLIDE_SECOND_DEFAULT,
			hold: Number.isFinite(step?.hold) && step.hold >= 0 ? step.hold : 1,
		})).filter(step => step.state === '' || stateIdSet.has(step.state)),
	}));
}

// ---------------------------------------------------------------- pages and sections

// the label of a section: what the project says of that folder, else its segment
function sectionLabelOf(value, path) {
	const list = Array.isArray(value?.slide?.sectionList) ? value.slide.sectionList : [];
	const found = list.find(section => section && slidePathNormalize(section.path) === path);
	return String(found?.label || slidePathLast(path));
}

// The pages of a project, in the order of the document, each with where it stands:
//   { path, label, scene, sectionPath ('' at the top), sectionLabel, index, sectionIndex, indexInSection,
//     isCounted, number (null when not counted), numberInSection, text (a number of its own, '' without one) }
// A scene without a diagram of its own (views, tabs) is no page.
export function slidePageListGet(value) {
	const numbering = slideProjectInfoGet(value).numbering;
	const start = Number.isInteger(numbering.start) ? numbering.start : 1;
	const sectionIndexByPath = new Map();
	const countBySection = new Map();
	let counter = start;
	return sceneListOf(value).filter(scene => scene.diagram && typeof scene.diagram === 'object').map((scene, index) => {
		const path = slidePathNormalize(scene.path);
		const sectionPath = slidePathParent(path);
		if (!sectionIndexByPath.has(sectionPath)) sectionIndexByPath.set(sectionPath, sectionIndexByPath.size);
		const numberOwn = scene.slide?.number && typeof scene.slide.number === 'object' ? scene.slide.number : {};
		const isCounted = numberOwn.isCounted !== false;
		const numberInSection = isCounted ? (countBySection.get(sectionPath) ?? 0) + 1 : null;
		if (isCounted) countBySection.set(sectionPath, numberInSection);
		const number = isCounted ? counter : null;
		if (isCounted) counter += 1;
		return {
			path, label: String(scene.label || slidePathLast(path)), scene,
			sectionPath, sectionLabel: sectionPath ? sectionLabelOf(value, sectionPath) : '',
			index, sectionIndex: sectionIndexByPath.get(sectionPath), indexInSection: 0,
			isCounted, number, numberInSection, text: typeof numberOwn.text === 'string' ? numberOwn.text : '',
		};
	}).map((page, _index, list) => ({ ...page, indexInSection: list.filter(other => other.sectionPath === page.sectionPath && other.index < page.index).length }));
}

// the sections of a project, in the order their first page stands: [{ path, label, pagePathList, pageCount }];
// pages at the top are a section of path ''
export function slideSectionListGet(value) {
	const sectionByPath = new Map();
	for (const page of slidePageListGet(value)) {
		if (!sectionByPath.has(page.sectionPath)) sectionByPath.set(page.sectionPath, { path: page.sectionPath, label: page.sectionLabel, pagePathList: [] });
		sectionByPath.get(page.sectionPath).pagePathList.push(page.path);
	}
	// a section the project names that holds no page yet is one too (made first, filled after)
	for (const section of Array.isArray(value?.slide?.sectionList) ? value.slide.sectionList : []) {
		const path = section && typeof section.path === 'string' ? slidePathNormalize(section.path) : '';
		if (path && path !== '/' && !sectionByPath.has(path)) sectionByPath.set(path, { path, label: String(section.label || slidePathLast(path)), pagePathList: [] });
	}
	// Include unnamed ancestors too, including parents of empty folders.
	for (const path of [...sectionByPath.keys()]) {
		for (let folder = slidePathParent(path); folder; folder = slidePathParent(folder)) {
			if (!sectionByPath.has(folder)) sectionByPath.set(folder, { path: folder, label: slidePathLast(folder), pagePathList: [] });
		}
	}
	return [...sectionByPath.values()].map(section => ({ ...section, pageCount: section.pagePathList.length }));
}

export function slidePageGet(value, pagePath) {
	const path = slidePathNormalize(pagePath);
	return slidePageListGet(value).find(page => page.path === path) ?? null;
}

// what a path names in a project: { kind: page | state | section | none, pagePath, stateId, page }
export function slidePlaceRead(value, pathInput) {
	const path = slidePathNormalize(String(pathInput ?? '').split('#')[0].split('@')[0]);
	const pageList = slidePageListGet(value);
	const page = pageList.find(one => one.path === path);
	if (page) return { kind: 'page', pagePath: path, stateId: '', page };
	const parent = pageList.find(one => one.path === slidePathParent(path));
	if (parent) {
		const state = slideStateListGet(parent.scene).find(one => !one.isDefault && one.id === slidePathLast(path));
		if (state) return { kind: 'state', pagePath: parent.path, stateId: state.id, page: parent };
	}
	if (pageList.some(one => one.sectionPath === path || one.sectionPath.startsWith(`${path}/`))) return { kind: 'section', pagePath: '', stateId: '', page: null };
	return { kind: 'none', pagePath: '', stateId: '', page: null };
}

// ---------------------------------------------------------------- links

// What a link of a page means, from where the reader is (a page path, or a state path of it):
//   /a/path            { kind: path, path }            a page or a state, anywhere
//   page:next | prev | first | last | {number}         { kind: path, path } (null at the end)
//   state:{id} | state: (the page itself) | state:next | state:prev
//   animation:{id}     { kind: animation, pagePath, id }
//   focus:frame/part   enlarge part within frame on this page. focus: returns to the whole frame
//   overview:          { kind: overview }
//   https://… mailto:… { kind: url, url }             an address outside the project
// null: nothing of a project (the link is somebody else's)
export function slideLinkResolve(value, pathCurrent, link) {
	const text = String(link ?? '').trim();
	const here = slidePlaceRead(value, pathCurrent);
	const pageList = slidePageListGet(value);
	const at = here.page ? pageList.findIndex(page => page.path === here.pagePath) : -1;
	const pathOf = page => (page ? { kind: 'path', path: page.path } : { kind: 'none' });
	if (text.startsWith('/')) return slidePlaceRead(value, text).kind === 'none' ? null : { kind: 'path', path: text };
	if (text.startsWith('page:')) {
		const word = text.slice(5).trim();
		if (word === 'next') return pathOf(pageList[at + 1]);
		if (word === 'prev' || word === 'previous') return pathOf(at > 0 ? pageList[at - 1] : null);
		if (word === 'first') return pathOf(pageList[0]);
		if (word === 'last') return pathOf(pageList.at(-1));
		const number = Number(word);
		if (Number.isInteger(number)) return pathOf(pageList.find(page => page.number === number) ?? null);
		return { kind: 'none' };
	}
	if (text.startsWith('state:')) {
		if (!here.page) return { kind: 'none' };
		const word = text.slice(6).trim();
		const stateList = slideStateListGet(here.page.scene);
		const stateAt = Math.max(0, stateList.findIndex(state => (here.stateId ? state.id === here.stateId : state.isDefault)));
		const state = word === '' ? stateList[0]
			: word === 'next' ? stateList[(stateAt + 1) % stateList.length]
				: word === 'prev' ? stateList[(stateAt - 1 + stateList.length) % stateList.length]
					: stateList.find(one => one.id === word);
		return state ? { kind: 'path', path: slideStatePathOf(here.pagePath, state.isDefault ? '' : state.id) } : { kind: 'none' };
	}
	if (text.startsWith('animation:')) {
		const id = text.slice(10).trim();
		return here.page && slideAnimationListGet(here.page.scene).some(animation => animation.id === id) ? { kind: 'animation', pagePath: here.pagePath, id } : { kind: 'none' };
	}
	if (text.startsWith('picture:')) {
		const image = slidePopupImage(here.page?.scene, text);
		return image ? { kind: 'picture', image } : { kind: 'none' };
	}
	if (text === 'focus:') return { kind: 'focus', focus: null };
	if (text.startsWith('focus:')) {
		const ids = text.slice(6).split('/');
		const nodes = nodeListOf(here.page?.scene);
		if (ids.length !== 2 || ids.some(id => !id || !nodes.some(n => n.id === id))) return { kind: 'none' };
		return { kind: 'focus', focus: { frame: ids[0], part: ids[1] } };
	}
	if (text === 'overview:' || text === 'overview') return { kind: 'overview' };
	if (/^(https?:\/\/|mailto:)/i.test(text)) return { kind: 'url', url: text };
	return null;
}

// the links a project answers itself, for whoever offers them (a menu of the editor, the assistant)
export const SLIDE_LINK_WORD_LIST = [
	{ link: 'page:next', label: 'The next page' },
	{ link: 'page:prev', label: 'The page before' },
	{ link: 'page:first', label: 'The first page' },
	{ link: 'page:last', label: 'The last page' },
	{ link: 'state:', label: 'This page, whole (its default state)' },
	{ link: 'state:next', label: 'The next state of this page' },
	{ link: 'overview:', label: 'Every page at once' },
];

// ---------------------------------------------------------------- making

// the box of a page, at the origin: the first bounding box of its diagram
export function slidePageBoxBuild(pageSize, aspect, { id = SLIDE_PAGE_BOX_ID, name = 'Page', x = 0, y = 0, width = pageSize.width, isLocked = id === SLIDE_PAGE_BOX_ID } = {}) {
	const ratio = pageSize.width / pageSize.height;
	// the box of the page itself stays where it is (what stands on a page is placed from it); a state is moved freely
	return { id, renderer: { type: SLIDE_BOX_TYPE }, position: { x: round(x), y: round(y) }, size: { width: round(width), height: round(width / ratio) }, ...(isLocked ? { isPositionLocked: true } : {}), data: { name, ratio: aspect }, handles: [] };
}

// Saved templates and pasted nodes can predate the current project fields.
export function slideNodeDataCurrent(type, data) {
	if (type === 'slide-path' && data?.isDeckShown !== undefined) {
		const { isDeckShown, ...current } = data;
		return { ...current, isProjectShown: current.isProjectShown ?? isDeckShown };
	}
	if (type === 'slide-toc' && data?.scope === 'deck') {
		return { ...data, scope: 'project' };
	}
	return data;
}

export function slideNodeCurrent(node) {
	const data = slideNodeDataCurrent(node?.renderer?.type, node?.data);
	return data === node?.data ? node : { ...node, data };
}

// the diagram of a new page: its box alone, or its box and what is given
export function slidePageDiagramBuild(info, nodeList = []) {
	return { nodes: [slidePageBoxBuild(info.pageSize, info.aspect), ...nodeList.map(slideNodeCurrent)] };
}

// what a page made blank starts with: its title at its top left, to be typed over
export function slidePageBlankNodeListBuild(info, label) {
	const { width, height } = info.pageSize;
	return [{ id: 'title', renderer: { type: 'text' }, position: { x: round(width * 0.06), y: round(height * 0.08) }, size: { width: round(width * 0.88), height: 'auto' }, data: { text: String(label || 'Title'), textPx: 40, weight: 'bold' }, handles: [] }];
}

// a new project: one page, with a title
export function slideProjectNew({ title = 'Untitled project', aspect = SLIDE_ASPECT_DEFAULT } = {}) {
	const value = { version: 1, title, featureList: ['parametric-canvas'], slide: { formatVersion: SLIDE_FORMAT_VERSION, aspect, pageWidth: SLIDE_PAGE_WIDTH, numbering: { start: 1, format: '{page}' } }, sceneList: [] };
	const info = slideProjectInfoGet(value);
	const { width, height } = info.pageSize;
	value.sceneList.push({
		path: '/title', label: 'Title', isTitleHidden: true, slide: { number: { isCounted: false } },
		diagram: slidePageDiagramBuild(info, [
			{ id: 'title', renderer: { type: 'text' }, position: { x: round(width * 0.1), y: round(height * 0.36) }, size: { width: round(width * 0.8), height: 'auto' }, data: { text: title, textPx: 64, weight: 'bold', align: 'center' }, handles: [] },
			{ id: 'subtitle', renderer: { type: 'text' }, position: { x: round(width * 0.1), y: round(height * 0.56) }, size: { width: round(width * 0.8), height: 'auto' }, data: { text: 'A subtitle', textPx: 28, align: 'center', tone: 'slate' }, handles: [] },
		]),
	});
	return value;
}

// ---------------------------------------------------------------- templates of a page

// A PAGE TEMPLATE (an item of kind template): a page kept to make others from.
//   { formatVersion, label, description, aspect, pageWidth, scene: { label, slide?, diagram } }
// A page made from one is whole, and says where it came from (slide.from), which nothing reads again.
export function slideTemplateOfPage(value, pagePath, { label, description = '' } = {}) {
	const page = slidePageGet(value, pagePath);
	if (!page) return null;
	const info = slideProjectInfoGet(value);
	const { number: _number, from: _from, pageId: _id, ...slide } = page.scene.slide ?? {};
	return {
		formatVersion: SLIDE_FORMAT_VERSION, label: String(label || page.label), description: String(description),
		aspect: info.aspect, pageWidth: info.pageSize.width,
		scene: { label: page.label, ...(Object.keys(slide).length ? { slide } : {}), diagram: JSON.parse(JSON.stringify(page.scene.diagram)) },
	};
}

// a template read: { code, message, data: template }
export function slideTemplateRead(template) {
	if (!template || typeof template !== 'object') return { code: -1, message: 'A page template is a mapping.' };
	const pages = template.pageList ?? (template.scene ? [template.scene] : []);
	const objects = template.objects;
	const invalid = message => ({ code: -1, message });
	if (!Array.isArray(pages) || pages.some(page => !Array.isArray(page?.diagram?.nodes))) return invalid('Each page needs a diagram with nodes.');
	if (objects) {
		if (!Array.isArray(objects.nodes) || !Array.isArray(objects.connections ?? [])) return invalid('Invalid object selection.');
		const ids = new Set(objects.nodes.map(node => node?.id));
		if (ids.size !== objects.nodes.length || objects.nodes.some(node => !node?.id || !node.renderer?.type || node.renderer.type === 'scene-box')) return invalid('Invalid template node.');
		for (const node of objects.nodes) {
			for (const part of [node.group, node.contain, node.around]) if (part && (!Array.isArray(part.nodeIdList) || part.nodeIdList.some(id => !ids.has(id)))) return invalid('Missing template member.');
		}
		for (const line of objects.connections ?? []) if (!line?.id || [line.source, line.target].some(end => !end || (end.nodeId ? !ids.has(end.nodeId) : !end.position))) return invalid('Missing template endpoint.');
	}
	if (!pages.length && !objects?.nodes.length && !objects?.connections?.length) return invalid('Choose pages or objects.');
	const ratio = slideAspectRead(template.aspect ?? SLIDE_ASPECT_DEFAULT);
	if (!ratio) return { code: -1, message: `The shape of a page template is like 16:9 (aspect): ${template.aspect}.` };
	return { code: 0, message: '', data: template };
}

// The scene of a page made from a template, for a project of this shape: where the template has another shape
// or width, what it places is moved and sized in proportion (its words keep their sizes), and every box of
// it takes the shape of the project.
export function slidePageFromTemplate(template, info, { path, label, from = null } = {}) {
	const ratioFrom = slideAspectRead(template.aspect ?? SLIDE_ASPECT_DEFAULT) ?? info.ratio;
	const widthFrom = Number.isFinite(template.pageWidth) ? template.pageWidth : SLIDE_PAGE_WIDTH;
	const scaleX = info.pageSize.width / widthFrom;
	const scaleY = info.pageSize.height / (widthFrom / ratioFrom);
	const nodeList = JSON.parse(JSON.stringify(template.scene.diagram.nodes)).map(slideNodeCurrent).map((node) => {
		const isScaled = scaleX !== 1 || scaleY !== 1;
		const position = node.position && node.position !== 'auto' && isScaled ? { x: round((Number(node.position.x) || 0) * scaleX), y: round((Number(node.position.y) || 0) * scaleY) } : node.position;
		if (isBox(node)) {
			const width = round((Number(node.size?.width) || widthFrom) * scaleX);
			return { ...node, position, size: { width, height: round(width / info.ratio) }, data: { ...(node.data ?? {}), ratio: info.aspect } };
		}
		if (!isScaled || !node.size) return { ...node, ...(position ? { position } : {}) };
		const size = { ...node.size };
		if (Number.isFinite(size.width)) size.width = round(size.width * scaleX);
		if (Number.isFinite(size.height)) size.height = round(size.height * scaleY);
		return { ...node, position, size };
	});
	const { diagram: _diagram, label: labelFrom, slide, ...rest } = template.scene;
	const { pageId: _id, ...content } = slide ?? {};
	return {
		path: slidePathNormalize(path), label: String(label || labelFrom || slidePathLast(path)), isTitleHidden: true, ...rest,
		slide: { ...content, ...(from ? { from } : {}) },
		diagram: { ...template.scene.diagram, nodes: nodeList },
	};
}

// ---------------------------------------------------------------- checks

// What of a project does not fit its own rules: [{ pagePath, nodeId?, kind, message }]. Nothing is repaired
// unasked: the editor says these where the page is, and offers to fix a box (slideBoxFitGet).
export function slideProjectProblemListGet(value) {
	const info = slideProjectInfoGet(value);
	const problemList = [];
	for (const page of slidePageListGet(value)) {
		const stateList = slideStateListGet(page.scene);
		if (stateList.length === 0) problemList.push({ pagePath: page.path, kind: 'box-missing', message: 'This page has no box: what a camera shows of it is whatever it draws.' });
		for (const state of stateList) {
			if (!state.rect) problemList.push({ pagePath: page.path, nodeId: state.id, kind: 'box-size', message: `The box ${state.label} has no size of its own.` });
			else if (Math.abs(state.rect.width / state.rect.height - info.ratio) > 0.005) problemList.push({ pagePath: page.path, nodeId: state.id, kind: 'box-ratio', message: `The box ${state.label} is not ${info.aspect}.` });
		}
		const idSet = new Set(stateList.filter(state => !state.isDefault).map(state => state.id));
		for (const animation of Array.isArray(page.scene.slide?.animationList) ? page.scene.slide.animationList : []) {
			for (const step of Array.isArray(animation?.stepList) ? animation.stepList : []) {
				const id = typeof step === 'string' ? step : step?.state ?? '';
				if (id && !idSet.has(id)) problemList.push({ pagePath: page.path, kind: 'animation-state', message: `The animation ${animation.label || animation.id} names a state this page has not: ${id}.` });
			}
		}
	}
	return problemList;
}

// the size a box takes to have the shape of the project: its width kept, its height made of it
export function slideBoxFitGet(rect, ratio) {
	return { width: round(rect.width), height: round(rect.width / ratio) };
}

// ---------------------------------------------------------------- an outline

// A project said in few words (the tree of the editor, the assistant): its sections, each with its pages,
// each page with its states, its animations and what stands on it.
export function slideOutlineGet(value) {
	const info = slideProjectInfoGet(value);
	const pageList = slidePageListGet(value);
	return {
		title: info.title, aspect: info.aspect, pageSize: info.pageSize, pageCount: pageList.length,
		sectionList: slideSectionListGet(value).map(section => ({
			path: section.path, label: section.label,
			pageList: pageList.filter(page => page.sectionPath === section.path).map(page => ({
				path: page.path, label: page.label, number: page.number,
				stateList: slideStateListGet(page.scene).filter(state => !state.isDefault).map(state => ({ id: state.id, label: state.label })),
				animationList: slideAnimationListGet(page.scene).map(animation => ({ id: animation.id, label: animation.label, start: animation.start, stepCount: animation.stepList.length })),
				nodeCount: nodeListOf(page.scene).filter(node => !isBox(node)).length,
			})),
		})),
	};
}
