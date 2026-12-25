import { templatePages } from '../project/slide-template.js';
import { slideProjectInfoGet, slidePageListGet } from '../project/slide-project.js';
import { slideTextParse } from '../portal/SlideLibraryStore.js';
import { slideAssistantCanvasWait } from './slide-assistant-shot.js';

// The portal Slides as its assistant works in it (doc/slide-assistant.md#the-host): the host the tools
// are built over (slide-assistant-tool.js). What is kept is the library of the portal
// (portal/SlideLibraryStore.js); where the person is, is the address of the portal; a project is changed
// through its editor (portal/SlideEditorStore.js), which the portal keeps one of per project opened.
//
//   slideAssistantHostPortalBuild(pageGet) -> host
//     pageGet   () -> the page of the portal as it is now: { library, editor, go, here, editorGet }
//                 library     SlideLibraryStore
//                 here        { place: home | project | play, projectId, path }: what the address says
//                 go(at, historyMode)   the address set: '' Home, /project/{id}, /play/{id}{/path}
//                 editorGet(projectId)     the SlideEditorStore of a project, made when absent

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
			return { place: here.place, projectId: here.projectId || '', path: here.path || '' };
		},
		projectListGet: () => {
			const library = libraryGet();
			return [...library.projectOwnList, ...library.projectExampleList].map((project) => {
				const summary = library.projectSummaryGet(project.id);
				return { id: project.id, title: summary.title, pageCount: summary.pageCount, aspect: summary.aspect, isOwn: project.isOwn, timeChanged: project.timeChanged };
			});
		},
		// the project as its editor holds it where it may be changed (what was not saved is in it), else as kept
		projectValueGet: (id) => {
			const library = libraryGet();
			const project = library.projectGet(id);
			if (!project) return null;
			if (library.projectChangeReasonGet(id) === '') {
				const editor = pageGet().editorGet(id);
				if (editor.isReadable) return editor.value;
			}
			const read = slideTextParse(project.text);
			return read.code === 0 ? read.data : null;
		},
		projectChangeReasonGet: id => libraryGet().projectChangeReasonGet(id),
		makeRefusedReasonGet: () => (libraryGet().isReadOnly ? libraryGet().readOnlyReason || 'this page keeps nothing of yours' : ''),
		templateListGet: () => libraryGet().templateReadList.map(({ id, isOwn, data }) => ({
			id, isOwn, label: String(data.label || id), description: String(data.description ?? ''), aspect: slideProjectInfoGet({ slide: { aspect: data.aspect } }).aspect,
			folder: data.folder ?? '', pageCount: templatePages(data).length, hasObjects: Boolean(data.objects),
			nodeCount: [...templatePages(data).map(page => page.diagram), data.objects].flatMap(part => part?.nodes ?? []).filter(node => node?.renderer?.type !== 'scene-box').length,
		})),
		templateGet: (id) => {
			const template = libraryGet().templateReadList.find(one => one.id === id);
			return template ? { id: template.id, name: String(template.data.label ?? ''), data: template.data } : null;
		},
		editorGet: id => (libraryGet().projectGet(id) ? pageGet().editorGet(id) : null),
		projectOpen: async (id) => {
			if (!libraryGet().projectGet(id)) return { code: -3, message: `there is no project with the id ${id}` };
			const { here, go } = pageGet();
			if (here.place !== 'project' || here.projectId !== id) go(`/project/${id}`);
			return placeWait(now => now.place === 'project' && now.projectId === id);
		},
		homeOpen: async () => {
			const { here, go } = pageGet();
			if (here.place !== 'home') go('');
			return placeWait(now => now.place === 'home');
		},
		projectPlay: async (id, path = '') => {
			if (!libraryGet().projectGet(id)) return { code: -3, message: `there is no project with the id ${id}` };
			pageGet().go(`/play/${id}${path}`);
			return placeWait(now => now.place === 'play' && now.projectId === id);
		},
		projectCreate: ({ title = '', aspect, fromId = '' }) => {
			const library = libraryGet();
			if (library.isReadOnly) return { code: -2, message: library.readOnlyReason || 'nothing is made here' };
			const id = library.projectCreate({ title, aspect, fromId });
			if (!id) return { code: -1, message: fromId ? 'the project to copy does not read' : 'the project was not made' };
			const read = slideTextParse(library.projectGet(id)?.text ?? '');
			return { code: 0, message: '', data: { id, title: read.code === 0 ? slideProjectInfoGet(read.data).title : title, pageCount: read.code === 0 ? slidePageListGet(read.data).length : 0 } };
		},
		projectDelete: (id) => {
			const library = libraryGet();
			if (!library.projectGet(id)?.isOwn) return { code: -3, message: `there is no project of yours with the id ${id}` };
			return library.projectDelete(id) ? { code: 0, message: '' } : { code: -2, message: library.readOnlyReason || 'the project was not deleted' };
		},
		canvasWait: () => slideAssistantCanvasWait(),
	};
	return host;
}
