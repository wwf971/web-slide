import { templatePages } from '../deck/slide-template.js';
import { slideDeckInfoGet, slidePageListGet } from '../deck/slide-deck.js';
import { slideTextParse } from '../portal/SlideLibraryStore.js';
import { slideAssistantCanvasWait } from './slide-assistant-shot.js';

// The portal Slides as its assistant works in it (doc/slide-assistant.md#the-host): the host the tools
// are built over (slide-assistant-tool.js). What is kept is the library of the portal
// (portal/SlideLibraryStore.js); where the person is, is the address of the portal; a deck is changed
// through its editor (portal/SlideEditorStore.js), which the portal keeps one of per deck opened.
//
//   slideAssistantHostPortalBuild(pageGet) -> host
//     pageGet   () -> the page of the portal as it is now: { library, editor, go, here, editorGet }
//                 library     SlideLibraryStore
//                 here        { place: home | deck | play, deckId, path }: what the address says
//                 go(at, historyMode)   the address set: '' Home, /deck/{id}, /play/{id}{/path}
//                 editorGet(deckId)     the SlideEditorStore of a deck, made when absent

// how long a place asked for is waited for: the address is the portal's, drawn again by the page
const PLACE_WAIT_MS = 2500;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function slideAssistantHostPortalBuild(pageGet) {
	const libraryGet = () => pageGet().library;
	// the app shows a place once the page was drawn again with its address
	const placeWait = async (isThere) => {
		const until = Date.now() + PLACE_WAIT_MS;
		while (!isThere(pageGet().here)) {
			if (Date.now() > until) return { code: -4, message: 'the app did not go there in time: look where it is (stateGet) and try again' };
			await sleep(30);
		}
		return { code: 0, message: '' };
	};
	const host = {
		hereGet: () => {
			const { here } = pageGet();
			return { place: here.place, deckId: here.deckId || '', path: here.path || '' };
		},
		deckListGet: () => {
			const library = libraryGet();
			return [...library.deckOwnList, ...library.deckExampleList].map((deck) => {
				const summary = library.deckSummaryGet(deck.id);
				return { id: deck.id, title: summary.title, pageCount: summary.pageCount, aspect: summary.aspect, isOwn: deck.isOwn, timeChanged: deck.timeChanged };
			});
		},
		// the deck as its editor holds it where it may be changed (what was not saved is in it), else as kept
		deckValueGet: (id) => {
			const library = libraryGet();
			const deck = library.deckGet(id);
			if (!deck) return null;
			if (library.deckChangeReasonGet(id) === '') {
				const editor = pageGet().editorGet(id);
				if (editor.isReadable) return editor.value;
			}
			const read = slideTextParse(deck.text);
			return read.code === 0 ? read.data : null;
		},
		deckChangeReasonGet: id => libraryGet().deckChangeReasonGet(id),
		makeRefusedReasonGet: () => (libraryGet().isReadOnly ? libraryGet().readOnlyReason || 'this page keeps nothing of yours' : ''),
		templateListGet: () => libraryGet().templateReadList.map(({ id, isOwn, data }) => ({
			id, isOwn, label: String(data.label || id), description: String(data.description ?? ''), aspect: slideDeckInfoGet({ slide: { aspect: data.aspect } }).aspect,
			folder: data.folder ?? '', pageCount: templatePages(data).length, hasObjects: Boolean(data.objects),
			nodeCount: [...templatePages(data).map(page => page.diagram), data.objects].flatMap(part => part?.nodes ?? []).filter(node => node?.renderer?.type !== 'scene-box').length,
		})),
		templateGet: (id) => {
			const template = libraryGet().templateReadList.find(one => one.id === id);
			return template ? { id: template.id, name: String(template.data.label ?? ''), data: template.data } : null;
		},
		editorGet: id => (libraryGet().deckGet(id) ? pageGet().editorGet(id) : null),
		deckOpen: async (id) => {
			if (!libraryGet().deckGet(id)) return { code: -3, message: `there is no deck with the id ${id}` };
			const { here, go } = pageGet();
			if (here.place !== 'deck' || here.deckId !== id) go(`/deck/${id}`);
			return placeWait(now => now.place === 'deck' && now.deckId === id);
		},
		homeOpen: async () => {
			const { here, go } = pageGet();
			if (here.place !== 'home') go('');
			return placeWait(now => now.place === 'home');
		},
		deckPlay: async (id, path = '') => {
			if (!libraryGet().deckGet(id)) return { code: -3, message: `there is no deck with the id ${id}` };
			pageGet().go(`/play/${id}${path}`);
			return placeWait(now => now.place === 'play' && now.deckId === id);
		},
		deckCreate: ({ title = '', aspect, fromId = '' }) => {
			const library = libraryGet();
			if (library.isReadOnly) return { code: -2, message: library.readOnlyReason || 'nothing is made here' };
			const id = library.deckCreate({ title, aspect, fromId });
			if (!id) return { code: -1, message: fromId ? 'the deck to copy does not read' : 'the deck was not made' };
			const read = slideTextParse(library.deckGet(id)?.text ?? '');
			return { code: 0, message: '', data: { id, title: read.code === 0 ? slideDeckInfoGet(read.data).title : title, pageCount: read.code === 0 ? slidePageListGet(read.data).length : 0 } };
		},
		deckDelete: (id) => {
			const library = libraryGet();
			if (!library.deckGet(id)?.isOwn) return { code: -3, message: `there is no deck of yours with the id ${id}` };
			return library.deckDelete(id) ? { code: 0, message: '' } : { code: -2, message: library.readOnlyReason || 'the deck was not deleted' };
		},
		canvasWait: () => slideAssistantCanvasWait(),
	};
	return host;
}
