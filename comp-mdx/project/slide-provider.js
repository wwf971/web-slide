import { slideGroupLinks } from './slide-link.js';
import { slideOutputScene } from './slide-output.js';
import { switchDocNormalize, switchProviderFromDoc } from '../slide-external.js';
import { slidePageListGet, slidePathLast, slidePathNormalize, slidePathParent, slideStateListGet } from './slide-project.js';

// The scenes of a project, as the switch layer asks for them (doc/slide-project.md#the-paths): the scenes of the
// document as they are written, and below each page ITS STATES, scenes made here and never written:
//
//   /intro/how          the page: its diagram, the camera on its first box
//   /intro/how/zoom     the state zoom: the SAME diagram, the camera on the box zoom
//
// The same nodes with the same ids stand in both, so the way between a page and a state of it is a morph in
// which nothing moves but the camera: a translation and a zoom, which is what a state is. A state is a
// scene to everything else: it has a path, a link goes to it, the path bar lists it under its page, the
// history goes back from it.
//
//   value          the project, parsed (a document of scenes with its `slide`)
//   transitionGet  () => { secondMorph, ... }: how long a step lasts now (a play walking an animation says
//                  the seconds of each of its steps here)
// -> { provider, spec, message }: provider null with the reason when the project does not read
export function slideProviderBuild(value, { signature, transitionGet = null, onBoxSave = null } = {}) {
	let spec;
	try {
		spec = switchDocNormalize(value?.sceneList ? { ...value, sceneList: value.sceneList.map(scene => slideGroupLinks(slideOutputScene(scene))) } : value);
	} catch (error) {
		return { provider: null, spec: null, message: String(error?.message ?? error) };
	}
	const base = switchProviderFromDoc(spec, { onBoxSave, signature });
	const pageByPath = new Map(slidePageListGet(value).map(page => [page.path, page]));
	const stateSceneByPath = new Map();
	// the page whose state a path names, with that state: null when it names none
	const stateOf = (pathInput) => {
		const path = slidePathNormalize(pathInput);
		if (spec.sceneByPath.has(path)) return null;
		const page = pageByPath.get(slidePathParent(path));
		if (!page) return null;
		const state = slideStateListGet(page.scene).find(one => !one.isDefault && one.id === slidePathLast(path));
		return state ? { page, state, path } : null;
	};
	// the scene of a state: the page's diagram, its boxes in another order, the box of the state first (the
	// first box of a diagram is what its camera shows)
	const stateSceneGet = (found) => {
		if (!stateSceneByPath.has(found.path)) {
			const desc = base.sceneGet(found.page.path);
			const nodeList = desc.diagram.nodes ?? [];
			const boxOwn = nodeList.find(node => node.id === found.state.id);
			let isPlaced = false;
			const nodes = nodeList.flatMap((node) => {
				if (node.renderer?.type !== 'scene-box') return [node];
				if (node === boxOwn) return [];
				if (isPlaced) return [node];
				isPlaced = true;
				return [boxOwn, node];
			});
			stateSceneByPath.set(found.path, { ...desc, path: found.path, label: found.state.label, description: `A state of ${found.page.label}`, diagram: { ...desc.diagram, nodes } });
		}
		return stateSceneByPath.get(found.path);
	};
	const provider = {
		...base,
		sceneGet: (path) => {
			const found = stateOf(path);
			return found ? stateSceneGet(found) : base.sceneGet(path);
		},
		labelGet: (path) => {
			const found = stateOf(path);
			if (found) return found.state.label;
			const section = (Array.isArray(value?.slide?.sectionList) ? value.slide.sectionList : []).find(one => one && slidePathNormalize(one.path) === slidePathNormalize(path));
			return section?.label ? String(section.label) : base.labelGet(path);
		},
		childListGet: (path) => {
			const page = pageByPath.get(slidePathNormalize(path));
			const stateList = page ? slideStateListGet(page.scene).filter(state => !state.isDefault).map(state => ({ path: `${page.path}/${state.id}`, label: state.label, description: 'A state of this page' })) : [];
			return [...base.childListGet(path), ...stateList];
		},
		// what a card of the slide series reads (kind/SlideContext.js)
		slideProjectGet: () => value,
	};
	if (transitionGet) Object.defineProperty(provider, 'transition', { get: () => ({ ...(base.transition ?? {}), ...(transitionGet() ?? {}) }), enumerable: true });
	return { provider, spec, message: '' };
}
