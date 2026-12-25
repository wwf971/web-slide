import { useMemo } from 'react';
import { observer } from 'mobx-react-lite';
import { SwitchSceneStill } from '../slide-external.js';
import { templateObjectsPage, templatePages } from '../project/slide-template.js';
import { slideProjectInfoGet, slidePageDiagramBuild, slidePageFromTemplate, slidePageListGet } from '../project/slide-project.js';
import { SlideProjectContext } from '../kind/SlideContext.js';
import { slideSwitchRegistry } from '../kind/slide-registry.js';
import { useSlideSceneStore } from './slide-scene-store.js';

// Pages drawn still, small (doc/slide-portal.md#stills): the cover of a project on its tile, a page template
// in its gallery. A gallery draws them all from ONE store of scenes: the pages to show are gathered into
// a project of their own, each at /g/{id}, so a tile is a scene drawn still (the switch layer's
// SwitchSceneStill), as any page of a project is.
//
//   entryList   [{ id, scene, here }]: the page of each tile (its scene as a project writes one); id: letters and
//               digits; here: { value, path }, the project the page stands in and where, which its number, its
//               path bar and its contents say (never those of the gallery)
// -> { store, message }: what SlideStill draws from
export function useSlideGallery(entryList) {
	const signature = useMemo(() => JSON.stringify(entryList), [entryList]);
	const value = useMemo(() => ({
		version: 1, title: 'gallery', slide: { aspect: '16:9' },
		sceneList: entryList.length ? entryList.map(entry => ({ ...entry.scene, path: `/g/${entry.id}`, isTitleHidden: true })) : [{ path: '/g/none', label: '', diagram: { nodes: [] } }],
	}), [signature]); // eslint-disable-line react-hooks/exhaustive-deps
	const hereById = useMemo(() => new Map(entryList.filter(entry => entry.here).map(entry => [entry.id, { isOwnProject: true, valueGet: () => entry.here.value, pathGet: () => entry.here.path }])), [signature]); // eslint-disable-line react-hooks/exhaustive-deps
	return { ...useSlideSceneStore(value, signature), hereById };
}

export const SlideStill = observer(function SlideStill({ gallery, id, width, height, config }) {
	if (!gallery?.store || !gallery.store.pathIsFound(`/g/${id}`)) return <div className="slide-still-empty" style={{ width, height }} />;
	return (
		<SlideProjectContext.Provider value={gallery.hereById.get(id) ?? null}>
			<SwitchSceneStill store={gallery.store} path={`/g/${id}`} width={width} height={height} config={config} registry={slideSwitchRegistry} className="slide-still" />
		</SlideProjectContext.Provider>
	);
});

// the entry of a project in a gallery: its first page
export function slideGalleryEntryOfProject(id, value) {
	const page = slidePageListGet(value)[0];
	return page ? { id, scene: { label: page.label, diagram: page.scene.diagram }, here: { value, path: page.path } } : null;
}

// the entry of a page template, drawn in its own shape, as a page of a project made up for it: a cover, then two
// sections, the template the first page of the first
export function slideGalleryEntryOfTemplate(id, template) {
	const info = slideProjectInfoGet({ slide: { aspect: template.aspect, pageWidth: template.pageWidth } });
	const path = '/first/page';
	const scene = templatePages(template).length
		? slidePageFromTemplate({ ...template, scene: templatePages(template)[0] }, info, { path })
		: { ...templateObjectsPage(template, info, true), path };
	const pageOf = (pagePath, label, slide = {}) => ({ path: pagePath, label, slide, diagram: slidePageDiagramBuild(info) });
	const value = {
		version: 1, title: 'Project title',
		slide: { aspect: info.aspect, sectionList: [{ path: '/first', label: 'First section' }, { path: '/second', label: 'Second section' }, { path: '/third', label: 'Third section' }] },
		sceneList: [pageOf('/cover', 'Cover', { number: { isCounted: false } }), scene, pageOf('/first/b', 'Second page'), pageOf('/first/c', 'Third page'), pageOf('/second/a', 'Fourth page'), pageOf('/second/b', 'Fifth page'), pageOf('/third/a', 'Sixth page')],
	};
	return { id, scene: { label: scene.label, diagram: scene.diagram }, here: { value, path } };
}
