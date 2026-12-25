import { SLIDE_ANIMATION_START_LIST, SLIDE_BOX_TYPE, SLIDE_SECOND_DEFAULT } from '../project/slide-project.js';

// What stands on a page changed by a list of operations (doc/slide-assistant.md#changing-a-page): what
// the assistant writes a page with. Pure: the nodes of a page's diagram in, its nodes out, and a report of
// what was done and what looks wrong; the editor takes the nodes out as ONE change, which undo takes back
// (SlideEditorStore.pageNodesChange).
//
//   slideAssistantChangeApply(nodeList, operationList, { typeList?, pageSize? })
//     -> { code, message, data: { nodeList, report } }
//     code 0    every operation was applied: nodeList is the nodes of the diagram after them
//     code -1   an operation is wrong: NOTHING is applied, message names the operation (by its place in
//               the list, from 1) and what is wrong with it
//     typeList  the kinds a page may hold (the types of the node registry of the slide series); absent:
//               any kind is taken
//     report    { operationCount, idMadeList, nodeCount, warningList }
//
// TWO KINDS OF NODES stand in the diagram of a page, and the operations touch one of them only:
//   its bounding boxes (scene-box)   the page itself (the first one) and its states: never added, changed
//                                    or removed here. They have tools of their own (stateAdd, …)
//   what the page shows              every other node: text, shapes, pictures, cards
//
// PLACES ARE IN PX FROM THE TOP LEFT OF THE PAGE, whatever place the box of the page has in its diagram
// (its origin): a node is read with its position less the origin, and written with the origin added.
//
// THE OPERATIONS (each { op, … })
//   nodeAdd      { node, beforeId? }   a node added: over everything, or under the node beforeId. One
//                                      without an id gets one
//   nodeSet      { id, position?, size?, data?, style?, link?, depth?, scale? }
//                                      some of a node changed: data and style are MERGED (a key set to null
//                                      is taken away), size too; link '' and depth, scale null take theirs away.
//                                      Its kind and its id never change
//   nodeRemove   { id }
//   nodeListSet  { nodeList }          everything the page shows replaced by these nodes, in their order;
//                                      its boxes kept
//
// A long data: url of a picture is cut when a page is read (slideAssistantNodeListRead), and what was cut
// is put back when the cut text is written under the same node id, so a page read and written back keeps
// its pictures.

export const SLIDE_ASSISTANT_OPERATION_LIST = ['nodeAdd', 'nodeSet', 'nodeRemove', 'nodeListSet'];
// the keys of a node the operations write; a node read may hold others, which are kept as they are
export const SLIDE_ASSISTANT_NODE_KEY_LIST = ['id', 'renderer', 'position', 'size', 'data', 'style', 'link', 'depth', 'scale', 'handles'];
const NODE_SET_KEY_LIST = ['op', 'id', 'position', 'size', 'data', 'style', 'link', 'depth', 'scale'];
const DATA_URL_MAX = 240;
const CUT_MARK = '[cut:';
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
// kinds that lie under others on purpose: they overlap what stands on them
const BACKGROUND_TYPE_LIST = ['color-block', 'shape', 'card-image', SLIDE_BOX_TYPE];
const TEXT_PX_READABLE = 16;
// the kinds drawn as a card of the framework, and about how large their words are at scale 1
const CARD_TYPE_LIST = ['table', 'card-comp', 'card-note', 'card-brief', 'card-label', 'operator', 'card-matrix', 'card-sheet'];
const CARD_TEXT_PX = 12;

const isMapping = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isBox = node => node?.renderer?.type === SLIDE_BOX_TYPE;
const round = number => Math.round(number * 100) / 100;
const clone = value => JSON.parse(JSON.stringify(value));

// where the page is in its diagram: the rect of its first box ({ x: 0, y: 0 } and no size without one)
export function slideAssistantPageRectGet(nodeList) {
	const box = (Array.isArray(nodeList) ? nodeList : []).find(isBox);
	return {
		x: Number(box?.position?.x) || 0, y: Number(box?.position?.y) || 0,
		width: Number.isFinite(box?.size?.width) ? box.size.width : null, height: Number.isFinite(box?.size?.height) ? box.size.height : null,
	};
}

// ---------------------------------------------------------------- reading

// a value as a model reads it: a long data: url cut to its head and how long it is
function valueCut(value) {
	if (typeof value === 'string') {
		if (!value.startsWith('data:') || value.length <= DATA_URL_MAX) return value;
		const head = value.slice(0, Math.min(value.indexOf(',') + 1 || 32, 64));
		return `${head}${CUT_MARK} ${value.length} characters of a picture; write this text back under the same node id and it stays the picture]`;
	}
	if (Array.isArray(value)) return value.map(valueCut);
	if (isMapping(value)) return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, valueCut(one)]));
	return value;
}

// a value written: a text that was cut is what it was before (valueBefore, at the same place)
function valueRestore(value, valueBefore, where) {
	if (typeof value === 'string') {
		if (!value.includes(CUT_MARK)) return value;
		if (typeof valueBefore === 'string' && valueBefore.startsWith('data:')) return valueBefore;
		throw new Error(`${where} is the cut text pageRead gave in place of a picture, and no picture stood there before: give the picture itself (a data:image/… url or an https url)`);
	}
	if (Array.isArray(value)) return value.map((one, index) => valueRestore(one, Array.isArray(valueBefore) ? valueBefore[index] : undefined, `${where}[${index}]`));
	if (isMapping(value)) return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, valueRestore(one, isMapping(valueBefore) ? valueBefore[key] : undefined, `${where}.${key}`)]));
	return value;
}

// a node as the tools say it: its place from the top left of the page, its long pictures cut, no empty
// list of handles
function nodeSay(node, origin, { isCut = true } = {}) {
	const { position, data, handles, ...rest } = node;
	return {
		...rest,
		...(isMapping(position) ? { position: { x: round((Number(position.x) || 0) - origin.x), y: round((Number(position.y) || 0) - origin.y) } } : {}),
		data: isCut ? valueCut(data ?? {}) : data ?? {},
		...(Array.isArray(handles) && handles.length ? { handles } : {}),
	};
}

// What a page shows, as a model reads it: every node but its boxes, in the order drawn (a later one over
// an earlier one), places in px from the top left of the page.
export function slideAssistantNodeListRead(nodeList) {
	const list = Array.isArray(nodeList) ? nodeList : [];
	const origin = slideAssistantPageRectGet(list);
	return list.filter(node => isMapping(node) && !isBox(node)).map(node => nodeSay(node, origin));
}

// ---------------------------------------------------------------- writing

function dimensionCheck(value, where) {
	if (value === 'auto') return value;
	if (typeof value === 'number' && Number.isFinite(value) && value > 0) return round(value);
	throw new Error(`${where} is a number of px above 0, or "auto" (${JSON.stringify(value)})`);
}

// a node as the tools say it, made a node of the diagram: checked, its place moved by the origin
//   nodeBefore   the node of the same id on the page now (its other keys are kept, its cut pictures put back)
function nodeBuild(input, { nodeBefore = null, typeList = null, origin, typeFixed = '' }) {
	if (!isMapping(input)) throw new Error('a node is a mapping { id?, renderer: { type }, position: { x, y }, size?, data?, style?, link?, depth?, scale? }');
	const id = input.id === undefined || input.id === null || input.id === '' ? '' : String(input.id);
	const name = id || 'the node';
	for (const key of Object.keys(input)) {
		if (!SLIDE_ASSISTANT_NODE_KEY_LIST.includes(key) && !(nodeBefore && Object.prototype.hasOwnProperty.call(nodeBefore, key))) throw new Error(`${name}: a node has no key ${key} here (${SLIDE_ASSISTANT_NODE_KEY_LIST.join(', ')})`);
	}
	if (id && !nodeBefore && !ID_RE.test(id)) throw new Error(`the id ${JSON.stringify(id)} is letters, digits, - _ . (64 at most, starting with a letter or a digit)`);
	if (!isMapping(input.renderer) || typeof input.renderer.type !== 'string' || !input.renderer.type) {
		if (isMapping(input.renderer) && input.renderer.component !== undefined) throw new Error(`${name}: a component of the page is held by a card: renderer { type: "card-comp" } with data { comp, lang, raw } (kindCatalog shows one)`);
		throw new Error(`${name}: a node says its kind: renderer { type } (kindCatalog lists the kinds)`);
	}
	const type = input.renderer.type;
	if (type === SLIDE_BOX_TYPE) throw new Error(`${name}: a bounding box (scene-box) is the page or a state of it, never put here: states have their own tools (stateAdd, stateSet, stateRemove)`);
	if (typeFixed && type !== typeFixed) throw new Error(`${name} is a ${typeFixed}: the kind of a node never changes (remove it and add a ${type})`);
	if (typeList && !typeList.includes(type)) throw new Error(`${name}: there is no kind ${JSON.stringify(type)} (kindCatalog lists the kinds a page may hold: text, shape, card-image, card-comp, color-block, …)`);
	if (!isMapping(input.position) || !Number.isFinite(input.position.x) || !Number.isFinite(input.position.y)) throw new Error(`${name}: say where it stands: position { x, y }, numbers of px from the top left of the page`);
	const node = { ...(nodeBefore ? clone(nodeBefore) : {}), ...(id ? { id } : {}), renderer: { type }, position: { x: round(input.position.x + origin.x), y: round(input.position.y + origin.y) } };
	delete node.size;
	if (input.size !== undefined && input.size !== null) {
		if (!isMapping(input.size)) throw new Error(`${name}: size is { width?, height? }, each a number of px or "auto"`);
		const size = {};
		for (const axis of ['width', 'height']) if (input.size[axis] !== undefined && input.size[axis] !== null) size[axis] = dimensionCheck(input.size[axis], `${name}: size.${axis}`);
		for (const key of Object.keys(input.size)) if (key !== 'width' && key !== 'height') throw new Error(`${name}: size has width and height, no ${key}`);
		if (Object.keys(size).length) node.size = size;
	}
	if (input.data !== undefined && input.data !== null && !isMapping(input.data)) throw new Error(`${name}: data is a mapping of what its kind reads (kindCatalog says which keys)`);
	node.data = valueRestore(clone(input.data ?? {}), nodeBefore?.data, `${name}: data`);
	delete node.style;
	if (input.style !== undefined && input.style !== null) {
		if (!isMapping(input.style)) throw new Error(`${name}: style is { fill?, stroke? }`);
		const style = {};
		for (const [key, value] of Object.entries(input.style)) {
			if (key !== 'fill' && key !== 'stroke') throw new Error(`${name}: style has fill (its background) and stroke (its edge), no ${key}`);
			if (value === null || value === '') continue;
			if (typeof value !== 'string') throw new Error(`${name}: style.${key} is a tone (slate, blue, teal, green, amber, red, violet), "none", or a color like #1f2937`);
			style[key] = value;
		}
		if (Object.keys(style).length) node.style = style;
	}
	delete node.link;
	if (input.link !== undefined && input.link !== null && input.link !== '') {
		if (typeof input.link !== 'string') throw new Error(`${name}: link is a text: a path (/section/page), or page:next, page:prev, state:{id}, animation:{id}, overview:`);
		node.link = input.link;
	}
	delete node.depth;
	if (input.depth !== undefined && input.depth !== null) {
		if (!Number.isFinite(input.depth)) throw new Error(`${name}: depth is a number (0 when absent; a higher one is drawn over a lower one)`);
		node.depth = input.depth;
	}
	delete node.scale;
	if (input.scale !== undefined && input.scale !== null && input.scale !== 1) {
		if (!Number.isFinite(input.scale) || input.scale <= 0) throw new Error(`${name}: scale is how many times larger what the card holds is drawn (1 when absent)`);
		node.scale = input.scale;
	}
	if (input.handles !== undefined && !Array.isArray(input.handles)) throw new Error(`${name}: handles is a list (leave it out: a slide's nodes have none unless a line ends on them)`);
	node.handles = input.handles !== undefined ? clone(input.handles) : Array.isArray(nodeBefore?.handles) ? nodeBefore.handles : [];
	return node;
}

// an id for a node of a kind, none of the page has: text-1, shape-2, picture-1
function idMake(type, idTaken) {
	const word = type === 'card-image' ? 'picture' : type.replace(/^(card|slide|scene)-/, '') || 'node';
	for (let number = 1; ; number += 1) if (!idTaken.has(`${word}-${number}`)) return `${word}-${number}`;
}

// what is applied but looks wrong on a slide
function warningListGet(nodeList, pageSize) {
	const warningList = [];
	const page = slideAssistantPageRectGet(nodeList);
	const width = page.width ?? pageSize?.width ?? null;
	const height = page.height ?? pageSize?.height ?? null;
	for (const node of nodeList) {
		if (isBox(node) || !isMapping(node.position)) continue;
		const x = node.position.x - page.x;
		const y = node.position.y - page.y;
		const right = Number.isFinite(node.size?.width) ? x + node.size.width : x;
		const bottom = Number.isFinite(node.size?.height) ? y + node.size.height : y;
		if (width !== null && height !== null && (x < 0 || y < 0 || right > width || bottom > height)) warningList.push(`${node.id} reaches outside the page (${width} × ${height}): x ${round(x)} to ${round(right)}, y ${round(y)} to ${round(bottom)}`);
		// the paper of a page is drawn at depth 0 while it is edited: what lies under it is not seen there
		if (Number.isFinite(node.depth) && node.depth < 0) warningList.push(`${node.id} has a depth under 0, which puts it under the paper of the page in the editor: for a background, leave depth out and put the node first in the list`);
		if ((node.renderer?.type === 'text' || node.renderer?.type === 'shape') && /\[\[[^\]]*\|[^\]]*\]\]/.test(String(node.data?.text ?? ''))) warningList.push(`${node.id}: its words hold [[…|…]], which is drawn as written here: a text has one size, weight and color (data.weight, data.textColor); words in another weight or color are a text node of their own`);
		if (CARD_TYPE_LIST.includes(node.renderer?.type) && (node.scale ?? 1) * CARD_TEXT_PX < TEXT_PX_READABLE) warningList.push(`${node.id}: the words of a ${node.renderer.type} are about ${round((node.scale ?? 1) * CARD_TEXT_PX)} px, small on a slide: give it scale ${round(TEXT_PX_READABLE / CARD_TEXT_PX + 0.1)} or more, and the width it then needs`);
		if (node.renderer?.type === 'text') {
			const textPx = node.data?.textPx;
			if (Number.isFinite(textPx) && textPx < TEXT_PX_READABLE) warningList.push(`${node.id}: words of ${textPx} px are hard to read on a slide (${TEXT_PX_READABLE} at least)`);
			// words without a width stand on one line each: a long line runs off the page
			const lineLongest = Math.max(0, ...String(node.data?.text ?? '').split('\n').map(line => line.length));
			if (width !== null && !Number.isFinite(node.size?.width) && x + lineLongest * (Number.isFinite(textPx) ? textPx : 16) * 0.5 > width) warningList.push(`${node.id} has no width, so its words never wrap and may run off the page: give it size { width, height: "auto" }`);
		}
	}
	return warningList;
}

export function slideAssistantChangeApply(nodeListInput, operationList, { typeList = null, pageSize = null } = {}) {
	if (!Array.isArray(operationList) || operationList.length === 0) return { code: -1, message: 'operationList is a list of operations, one at least: nodeAdd, nodeSet, nodeRemove, nodeListSet' };
	let nodeList = clone(Array.isArray(nodeListInput) ? nodeListInput : []);
	const origin = slideAssistantPageRectGet(nodeList);
	const idMadeList = [];
	const context = { typeList: Array.isArray(typeList) && typeList.length ? typeList : null, origin };
	for (const [index, operation] of operationList.entries()) {
		const op = isMapping(operation) ? operation.op : undefined;
		try {
			if (!SLIDE_ASSISTANT_OPERATION_LIST.includes(op)) throw new Error(`an operation is { "op": one of ${SLIDE_ASSISTANT_OPERATION_LIST.join(', ')}, … }`);
			const indexOf = id => nodeList.findIndex(node => String(node?.id) === String(id));
			const found = (id) => {
				if (id === undefined || id === null || id === '') throw new Error('name the node by its id (pageRead lists the nodes of the page)');
				const at = indexOf(id);
				if (at < 0) throw new Error(`there is no node ${id} on this page (pageRead lists them)`);
				if (isBox(nodeList[at])) throw new Error(`${id} is a bounding box of the page (the page itself, or a state): it is not changed here; states have their own tools (stateSet, stateRemove)`);
				return at;
			};
			const idGive = (node) => {
				if (node.id) return node;
				const id = idMake(node.renderer.type, new Set(nodeList.map(one => String(one.id))));
				idMadeList.push(id);
				return { ...node, id };
			};
			if (op === 'nodeAdd') {
				const node = idGive(nodeBuild(operation.node, context));
				if (indexOf(node.id) >= 0) throw new Error(`a node ${node.id} is on the page already: change it with nodeSet, or give the new one another id`);
				// first the id, as every node of the page has it
				const ordered = { id: node.id, ...node };
				if (operation.beforeId !== undefined && operation.beforeId !== null && operation.beforeId !== '') nodeList.splice(found(operation.beforeId), 0, ordered);
				else nodeList.push(ordered);
			} else if (op === 'nodeSet') {
				for (const key of Object.keys(operation)) if (!NODE_SET_KEY_LIST.includes(key)) throw new Error(`nodeSet changes ${NODE_SET_KEY_LIST.slice(2).join(', ')}: it has no ${key}`);
				const at = found(operation.id);
				const before = nodeList[at];
				const said = nodeSay(before, origin, { isCut: false });
				const merge = (base, patch, what) => {
					if (patch === undefined) return base;
					if (patch === null) return undefined;
					if (!isMapping(patch)) throw new Error(`${operation.id}: ${what} is a mapping`);
					const merged = { ...(isMapping(base) ? base : {}) };
					for (const [key, value] of Object.entries(patch)) { if (value === null) delete merged[key]; else merged[key] = value; }
					return merged;
				};
				const input = {
					id: String(before.id), renderer: before.renderer,
					position: operation.position !== undefined ? operation.position : said.position,
					size: merge(before.size, operation.size, 'size'),
					data: merge(said.data, operation.data, 'data') ?? {},
					style: merge(before.style, operation.style, 'style'),
					link: operation.link !== undefined ? operation.link : before.link,
					depth: operation.depth !== undefined ? operation.depth : before.depth,
					scale: operation.scale !== undefined ? operation.scale : before.scale,
				};
				nodeList[at] = nodeBuild(input, { ...context, nodeBefore: before, typeFixed: before.renderer?.type ?? '', typeList: null });
			} else if (op === 'nodeRemove') {
				nodeList.splice(found(operation.id), 1);
			} else {
				if (!Array.isArray(operation.nodeList)) throw new Error('nodeListSet takes nodeList: every node the page shows, in the order drawn');
				const beforeById = new Map(nodeList.filter(node => !isBox(node)).map(node => [String(node.id), node]));
				const boxList = nodeList.filter(isBox);
				const idTaken = new Set(boxList.map(node => String(node.id)));
				const madeList = [];
				for (const [nodeIndex, nodeInput] of operation.nodeList.entries()) {
					let node;
					try {
						const before = isMapping(nodeInput) && nodeInput.id !== undefined ? beforeById.get(String(nodeInput.id)) ?? null : null;
						// a node of before that is of another kind now is a new node under its id
						node = nodeBuild(nodeInput, { ...context, nodeBefore: before && before.renderer?.type === nodeInput.renderer?.type ? before : null });
					} catch (error) {
						throw new Error(`node ${nodeIndex + 1}: ${error.message}`);
					}
					if (!node.id) {
						node = { id: idMake(node.renderer.type, idTaken), ...node };
						idMadeList.push(node.id);
					}
					if (idTaken.has(String(node.id))) throw new Error(`node ${nodeIndex + 1}: the id ${node.id} is used twice on the page (an id is unique; ${boxList.some(box => String(box.id) === String(node.id)) ? 'it is the id of a bounding box of the page' : 'give one of them another'})`);
					idTaken.add(String(node.id));
					madeList.push({ id: node.id, ...node });
				}
				nodeList = [...boxList, ...madeList];
			}
		} catch (error) {
			return { code: -1, message: `operation ${index + 1}${op ? ` (${op})` : ''}: ${error.message}. Nothing was changed.` };
		}
	}
	const shownList = nodeList.filter(node => !isBox(node));
	return { code: 0, message: '', data: { nodeList, report: { operationCount: operationList.length, idMadeList, nodeCount: shownList.length, warningList: warningListGet(nodeList, pageSize) } } };
}

// ---------------------------------------------------------------- what a picture shows wrong

// What stands wrong on a page as it is drawn (the boxes measured on the canvas, in px of the page):
//   boxList   [{ id, type, x, y, width, height }]
//   -> [{ kind: outside | overlap, idList, message }]
// outside: a node reaching past an edge of the page. overlap: two nodes lying on each other of which
// neither is one meant to lie under others (a color block, a shape, a picture).
export function slideAssistantLayoutProblemListGet(boxList, pageSize) {
	const problemList = [];
	const list = (Array.isArray(boxList) ? boxList : []).filter(box => box && box.type !== SLIDE_BOX_TYPE);
	const slack = 1.5;
	for (const box of list) {
		const overList = [];
		if (box.x < -slack) overList.push(`${round(-box.x)} px past the left edge`);
		if (box.y < -slack) overList.push(`${round(-box.y)} px past the top edge`);
		if (box.x + box.width > pageSize.width + slack) overList.push(`${round(box.x + box.width - pageSize.width)} px past the right edge`);
		if (box.y + box.height > pageSize.height + slack) overList.push(`${round(box.y + box.height - pageSize.height)} px past the bottom edge`);
		if (overList.length) problemList.push({ kind: 'outside', idList: [box.id], message: `${box.id} reaches outside the page: ${overList.join(', ')}` });
	}
	const frontList = list.filter(box => !BACKGROUND_TYPE_LIST.includes(box.type));
	for (let first = 0; first < frontList.length; first += 1) {
		for (let second = first + 1; second < frontList.length; second += 1) {
			const a = frontList[first];
			const b = frontList[second];
			const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
			const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
			if (width <= 2 || height <= 2) continue;
			if (width * height < 0.04 * Math.min(a.width * a.height, b.width * b.height)) continue;
			problemList.push({ kind: 'overlap', idList: [a.id, b.id], message: `${a.id} and ${b.id} lie on each other (${round(width)} × ${round(height)} px)` });
		}
	}
	return problemList;
}

// ---------------------------------------------------------------- animations

// The animations of a page as a model gives them, read -> { code, message, data: animationList }: every
// step names a state the page has ('' : the page itself), times are numbers of seconds.
//   stateIdList   the ids of the states of the page (its default one left out)
export function slideAssistantAnimationListRead(animationListInput, stateIdList) {
	if (!Array.isArray(animationListInput)) return { code: -1, message: 'animationList is a list of { id, label?, start?, isLoop?, stepList } (an empty list: no animation)' };
	const idTaken = new Set();
	const animationList = [];
	for (const [index, animation] of animationListInput.entries()) {
		const where = `animation ${index + 1}`;
		if (!isMapping(animation)) return { code: -1, message: `${where} is a mapping { id, label?, start?, isLoop?, stepList }` };
		const id = String(animation.id ?? '');
		if (!ID_RE.test(id)) return { code: -1, message: `${where}: its id is letters, digits, - _ . (it is what a link names: animation:{id})` };
		if (idTaken.has(id)) return { code: -1, message: `${where}: the id ${id} is used twice` };
		idTaken.add(id);
		const start = animation.start ?? 'link';
		if (!SLIDE_ANIMATION_START_LIST.includes(start)) return { code: -1, message: `${where} (${id}): start is one of ${SLIDE_ANIMATION_START_LIST.join(', ')}` };
		if (!Array.isArray(animation.stepList) || animation.stepList.length === 0) return { code: -1, message: `${where} (${id}): stepList is a list of { state, second?, hold? }, one step at least` };
		const stepList = [];
		for (const [stepIndex, step] of animation.stepList.entries()) {
			const state = typeof step === 'string' ? step : isMapping(step) ? String(step.state ?? '') : null;
			if (state === null) return { code: -1, message: `${where} (${id}), step ${stepIndex + 1}: a step is { state, second?, hold? }` };
			if (state !== '' && !stateIdList.includes(state)) return { code: -1, message: `${where} (${id}), step ${stepIndex + 1}: this page has no state ${state} (${stateIdList.length ? `its states: ${stateIdList.join(', ')}; "" is the page itself` : 'it has no state yet: stateAdd makes one'})` };
			const second = isMapping(step) && step.second !== undefined ? step.second : SLIDE_SECOND_DEFAULT;
			const hold = isMapping(step) && step.hold !== undefined ? step.hold : 1;
			if (!Number.isFinite(second) || second < 0 || second > 60) return { code: -1, message: `${where} (${id}), step ${stepIndex + 1}: second is how long the camera takes to get there, 0 to 60` };
			if (!Number.isFinite(hold) || hold < 0 || hold > 600) return { code: -1, message: `${where} (${id}), step ${stepIndex + 1}: hold is how long it stays there in seconds, 0 to 600` };
			stepList.push({ state, second, hold });
		}
		animationList.push({ id, label: String(animation.label || id), start, ...(animation.isLoop === true ? { isLoop: true } : {}), stepList });
	}
	return { code: 0, message: '', data: animationList };
}
