import { parseDocument, visit } from 'yaml';

// Pictures held aside while a project is edited (doc/slide-project.md#pictures-held-aside).
//
// A picture of a project is kept in the project itself, as text (a data: url of a card-image), so the project needs
// nothing else wherever it goes. A photograph is then millions of letters of the text of its page, and
// everything the editor does with that text (reading it, writing it again, comparing it, keeping a state of
// it for undo) cost as much as the picture is large, at every change of the page.
//
// So the editor works on the project with its large pictures HELD: in the place of each data: url, a short url
// of the browser naming the same bytes (a blob: url, which an <img> draws as it draws any url). The project as
// it is kept, taken away or given to another place has its pictures WRITTEN BACK.
//
//   kept (the library, a file, another tab)        edited (the session of an editor, a clipboard of the tab)
//   src: data:image/jpeg;base64,/9j/4AAQ… (7 MB)   src: blob:https://…/3c0e…  (60 letters)
//
//            slidePictureTextHold / ValueHold  ──►
//        ◄──  slidePictureTextRestore / ValueRestore
//
// - **One table for the tab** (url ↔ data: url, by content: the same picture twice is one url). It lives as
//   long as the tab, on globalThis, so a module loaded again while developing keeps what is held.
// - **Only what is large is held** (SLIDE_PICTURE_HOLD_MIN): an icon of a few hundred letters stays where it is.
// - **Nothing that is kept may name a held picture**: whatever keeps a project or a template writes them back
//   first (SlideLibraryStore: itemAdd, projectSave), and a url of a picture that is not held here (the tab that
//   held it is gone) refuses the writing, with its reason, where it would have written a project without its picture.

// a data: url shorter than this stays in the text (the letters of a small icon cost nothing)
export const SLIDE_PICTURE_HOLD_MIN = 4096;

const table = (globalThis.__slidePictureHeld ??= { urlByData: new Map(), dataByUrl: new Map() });

const isHoldable = value => typeof value === 'string' && value.length >= SLIDE_PICTURE_HOLD_MIN && value.startsWith('data:');
// a url of the kind this module makes (whole value): held here, or held by a tab that is gone
const isHeldLike = value => typeof value === 'string' && /^blob:\S+$/.test(value);

// the bytes a data: url says, as the browser holds them; null when it does not read
function blobOfData(dataUrl) {
	const comma = dataUrl.indexOf(',');
	if (comma < 0 || typeof Blob !== 'function') return null;
	const head = dataUrl.slice('data:'.length, comma);
	const isBase64 = /;base64$/i.test(head);
	const type = isBase64 ? head.slice(0, -';base64'.length) : head;
	const body = dataUrl.slice(comma + 1);
	try {
		if (!isBase64) return new Blob([decodeURIComponent(body)], { type });
		const binary = atob(body);
		const byteList = new Uint8Array(binary.length);
		for (let index = 0; index < binary.length; index += 1) byteList[index] = binary.charCodeAt(index);
		return new Blob([byteList], { type });
	} catch {
		return null;
	}
}

// A picture held: the url standing for a data: url from now on. What is not a large data: url, or cannot be
// held here (no bytes read from it, a place with no urls of its own), is answered as it is.
export function slidePictureHold(dataUrl) {
	if (!isHoldable(dataUrl)) return dataUrl;
	const held = table.urlByData.get(dataUrl);
	if (held) return held;
	const blob = typeof URL?.createObjectURL === 'function' ? blobOfData(dataUrl) : null;
	if (!blob) return dataUrl;
	const url = URL.createObjectURL(blob);
	table.urlByData.set(dataUrl, url);
	table.dataByUrl.set(url, dataUrl);
	return url;
}

// Each named file gets its own URL, even when two files have identical
// content. The library releases them together when leaving the account.
export function slidePicturePreviews() {
	const urls = new Set();
	let disposed = false;
	return {
		add(dataUrl) {
			if (disposed) throw new Error('The library was closed.');
			const blob = blobOfData(dataUrl);
			if (!blob) throw new Error('Invalid image preview.');
			const url = URL.createObjectURL(blob);
			urls.add(url);
			table.dataByUrl.set(url, dataUrl);
			return url;
		},
		dispose() {
			disposed = true;
			for (const url of urls) {
				URL.revokeObjectURL(url);
				table.dataByUrl.delete(url);
			}
			urls.clear();
		},
	};
}

// the data: url a held picture stands for; undefined for anything else
export function slidePictureDataGet(url) { return table.dataByUrl.get(url); }
export function slidePictureIsHeld(url) { return table.dataByUrl.has(url); }

// whether a src is a picture the project holds itself (not one of the web): as it is kept, or held
export function slidePictureSrcIsOwn(src) {
	return typeof src === 'string' && (/^data:image\//i.test(src) || slidePictureIsHeld(src));
}

// every text of a value changed by a function, the value shared where nothing changed
function valueMap(value, textMap) {
	if (typeof value === 'string') return textMap(value);
	if (Array.isArray(value)) {
		let list = null;
		value.forEach((item, index) => {
			const next = valueMap(item, textMap);
			if (next !== item) (list ??= value.slice())[index] = next;
		});
		return list ?? value;
	}
	if (value && typeof value === 'object') {
		let made = null;
		for (const key of Object.keys(value)) {
			const next = valueMap(value[key], textMap);
			if (next !== value[key]) (made ??= { ...value })[key] = next;
		}
		return made ?? value;
	}
	return value;
}

// a project, a scene, a list of nodes (any values) with every large picture held; the same value when it has none
export function slidePictureValueHold(value) { return valueMap(value, slidePictureHold); }

// the same with every held picture written back. A url held nowhere stays as it is (what draws it shows
// that the picture is missing): the kept text is what refuses it (slidePictureTextRestore)
export function slidePictureValueRestore(value) { return valueMap(value, text => table.dataByUrl.get(text) ?? text); }

// The text of a project (yaml) with every large picture held, for an editor to work on. The same text when
// it has none. A text that is JSON (a project a generator wrote, an example) is read as JSON, far faster
export function slidePictureTextHold(text) {
	const source = String(text ?? '');
	if (source.length < SLIDE_PICTURE_HOLD_MIN || !source.includes('data:')) return source;
	if (source.trimStart().startsWith('{')) {
		try {
			const value = JSON.parse(source);
			const held = slidePictureValueHold(value);
			return held === value ? source : JSON.stringify(held, null, 2);
		} catch { /* not JSON after all: read as yaml */ }
	}
	const document = parseDocument(source);
	if (document.errors.length) return source;
	let count = 0;
	visit(document, {
		Scalar(_key, node) {
			if (!isHoldable(node.value)) return;
			const url = slidePictureHold(node.value);
			if (url === node.value) return;
			node.value = url;
			count += 1;
		},
	});
	return count ? document.toString() : source;
}

// The text of a project with every held picture written back, as it is kept. The same text when it names
// none. Throws when it names a picture held nowhere (SlidePictureLostError): written as it is, the project
// would be kept without that picture. Long texts are written on one line (a picture folded every eighty
// letters is half as long again, and slow to read)
export function slidePictureTextRestore(text) {
	const source = String(text ?? '');
	if (!source.includes('blob:')) return source;
	const document = parseDocument(source);
	if (document.errors.length) throw new Error(`The project does not read: ${document.errors[0].message}`);
	let count = 0;
	let lostCount = 0;
	visit(document, {
		Scalar(_key, node) {
			if (!isHeldLike(node.value)) return;
			const data = table.dataByUrl.get(node.value);
			if (data === undefined) { lostCount += 1; return; }
			node.value = data;
			count += 1;
		},
	});
	if (lostCount) throw new SlidePictureLostError(lostCount);
	return count ? document.toString({ lineWidth: 0 }) : source;
}

export class SlidePictureLostError extends Error {
	constructor(count) {
		super(count === 1
			? 'A picture of this project is no longer held by this page, so the project was not written without it. Put the picture in again (Replace picture…), or take it away.'
			: `${count} pictures of this project are no longer held by this page, so the project was not written without them. Put them in again (Replace picture…), or take them away.`);
		this.name = 'SlidePictureLostError';
		this.count = count;
	}
}
