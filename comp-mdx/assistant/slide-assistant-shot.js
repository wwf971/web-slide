import { domShotBoxListGet, domShotCanvasBuild, domShotCut } from './slide-assistant-external.js';

// Pictures of the page on the canvas of the editor (doc/slide-assistant.md#pictures): what the model
// takes with its tool (pageScreenshot), and what the person puts into their message with the camera of
// the box. The page is elements of the window (the canvas of the card diagram framework), so a picture is
// taken of the window (ai-utils: dom-shot.js): the canvas drawn once, then cut to the box of the page,
// without what only the person editing needs (the controls of the canvas, the frames of the states, the
// names of the boxes, handles).
//
//   slideAssistantCanvasWait()   a promise: the canvas has drawn what the editor holds (its nodes stand
//                                still), or the time is up
//   slideAssistantShotTake({ boxId, pageSize, isStateShown?, width? })
//     boxId          the id of the box of the page (the first bounding box of its diagram)
//     pageSize       { width, height } of the page in its own px
//     isStateShown   the frames of the other boxes (the states) are drawn too
//     width          the width of the picture in px; absent: the page at its own size, 1568 at most
//   -> { url, width, height, boxList: [{ id, x, y, width, height }], isFitted, isWhole }
//       boxList: where every node of the canvas stands, in px of the page from its top left
//       isFitted: the canvas was fitted first (the page was not whole in view)
//       isWhole: false when a part of the page still was out of view, and is empty in the picture

const CANVAS_SELECTOR = '.slide-editor-canvas .react-flow';
const NODE_SELECTOR = '.react-flow__node[data-id]';
const FIT_SELECTOR = '.react-flow__controls-fitview';
// what only the person editing needs
const SKIP_SELECTOR_LIST = [
	'.react-flow__controls', '.react-flow__panel', '.react-flow__background', '.react-flow__minimap', '.react-flow__handle', '.react-flow__resize-control', '.react-flow__nodesselection', '.react-flow__selection',
	'.doc-vis-no-capture', '.doc-vis-scene-box-label', '.doc-vis-resize-layer', '.doc-vis-resize-handle', '.doc-param-toolbar', '.doc-edit-popup', '.doc-edit-button-group',
];
const WAIT_MS = 4000;
const STILL_MS = 90;
const PICTURE_WIDTH_MAX = 1568;
const PIXEL_RATIO_MAX = 4;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
const idEscape = id => (globalThis.CSS?.escape ? CSS.escape(String(id)) : String(id).replace(/["\\]/g, '\\$&'));

export function slideAssistantCanvasGet() {
	return typeof document === 'undefined' ? null : document.querySelector(CANVAS_SELECTOR);
}

// where the nodes of the canvas stand now, as one text: the same twice in a row is a canvas standing still
function canvasSignatureGet(canvas) {
	return [...canvas.querySelectorAll(NODE_SELECTOR)].map((node) => {
		const rect = node.getBoundingClientRect();
		return `${node.dataset.id}:${Math.round(rect.left)},${Math.round(rect.top)},${Math.round(rect.width)},${Math.round(rect.height)},${getComputedStyle(node).visibility}`;
	}).join('|');
}

export async function slideAssistantCanvasWait({ timeoutMs = WAIT_MS } = {}) {
	if (typeof document === 'undefined') return false;
	const until = Date.now() + timeoutMs;
	// what the editor was just handed is drawn by the page first
	await frame();
	await frame();
	try { await Promise.race([document.fonts?.ready, sleep(1500)]); } catch { /* the fonts there are */ }
	let signatureBefore = null;
	while (Date.now() < until) {
		const canvas = slideAssistantCanvasGet();
		const signature = canvas ? canvasSignatureGet(canvas) : '';
		if (signature && !signature.includes('hidden') && signature === signatureBefore) return true;
		signatureBefore = signature;
		await sleep(STILL_MS);
	}
	return false;
}

const rectIsWithin = (inner, outer) => inner.left >= outer.left - 1 && inner.top >= outer.top - 1 && inner.right <= outer.right + 1 && inner.bottom <= outer.bottom + 1;

export async function slideAssistantShotTake({ boxId, pageSize, isStateShown = false, width } = {}) {
	const canvas = slideAssistantCanvasGet();
	if (!canvas) throw new Error('no page is on a canvas now: a picture is taken of a page shown in the editor of a project');
	const pageSelector = `.react-flow__node[data-id="${idEscape(boxId)}"]`;
	let pageElement = canvas.querySelector(pageSelector);
	if (!pageElement) throw new Error('the page is not drawn on the canvas yet: try again in a moment');
	// a page the person moved or zoomed out of view is shown whole first, by the canvas's own control
	let isFitted = false;
	if (!rectIsWithin(pageElement.getBoundingClientRect(), canvas.getBoundingClientRect())) {
		const fit = canvas.querySelector(FIT_SELECTOR);
		if (fit) {
			fit.click();
			isFitted = true;
			await slideAssistantCanvasWait({ timeoutMs: 1500 });
			pageElement = canvas.querySelector(pageSelector) ?? pageElement;
		}
	}
	const isWhole = rectIsWithin(pageElement.getBoundingClientRect(), canvas.getBoundingClientRect());
	const boxAllList = domShotBoxListGet(canvas, NODE_SELECTOR, node => node.dataset.id);
	const pageBox = boxAllList.find(box => box.id === String(boxId));
	if (!pageBox || pageBox.width < 2) throw new Error('the page has no size on the canvas yet: try again in a moment');
	// how many px of the window a px of the page is, on the canvas as it is zoomed now
	const zoom = pageBox.width / pageSize.width;
	const widthAsked = Math.round(Math.min(PICTURE_WIDTH_MAX, PICTURE_WIDTH_MAX * (pageSize.width / Math.max(pageSize.width, pageSize.height)), width ?? pageSize.width));
	const skipSelector = [...SKIP_SELECTOR_LIST, ...(isStateShown ? [] : [`.react-flow__node:has(.doc-vis-scene-box):not([data-id="${idEscape(boxId)}"])`])].join(', ');
	// the box of the page is not drawn (a frame of the editor): its paper is the ground of the picture
	const paper = getComputedStyle(pageElement.querySelector('.doc-vis-scene-box') ?? pageElement).backgroundColor;
	const backgroundColor = paper && paper !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(paper) ? paper : '#ffffff';
	// the canvas is drawn dense enough for the page to have the width asked
	const drawn = await domShotCanvasBuild(canvas, { pixelRatio: Math.min(PIXEL_RATIO_MAX, Math.max(1, widthAsked / pageBox.width)), skipSelector, backgroundColor });
	const shot = domShotCut(drawn, { rect: { x: pageBox.x, y: pageBox.y, width: pageBox.width, height: pageBox.height }, widthAsked });
	const boxList = boxAllList.map(box => ({ id: box.id, x: (box.x - pageBox.x) / zoom, y: (box.y - pageBox.y) / zoom, width: box.width / zoom, height: box.height / zoom }));
	return { url: shot.url, width: shot.width, height: shot.height, boxList, isFitted, isWhole };
}
