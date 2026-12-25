import { createContext, useContext } from 'react';
import { SwitchContext } from '../slide-external.js';

// What a card of the slide series knows of the project it stands in (doc/slide-kind.md#what-a-card-is-told).
// A card of the series is a delegate: it shows what the project says of the page it is on (its number, its
// path, the pages beside it) and passes a click on (a link), and knows nothing else.
//
// It is told two ways, by whoever draws it:
//   in a viewport of scenes   the provider of the scenes carries the project (provider.slideProjectGet()), and the
//                             scene the card is drawn in is its presentation (a page drawn inside another
//                             scene, a thumbnail, numbers itself, not what holds it)
//   in the editor of one page the host of the editor gives { valueGet(), pathGet() } here
//   in a tile of a gallery    the same, with isOwnProject: the scenes drawn are those of the gallery, and the page
//                             stands in a project of its own (SlideStill.jsx)
export const SlideProjectContext = createContext(null);

// -> { value: the project (the document as a value) | null, path: the page, or the state of it, shown here }
export function useSlideHere() {
	const switchContext = useContext(SwitchContext);
	const project = useContext(SlideProjectContext);
	const provider = switchContext?.store?.provider;
	if (project?.isOwnProject) return { value: project.valueGet(), path: project.pathGet() };
	if (provider?.slideProjectGet) return { value: provider.slideProjectGet(), path: String(switchContext.presentation?.path ?? '').split('@')[0] };
	return { value: project?.valueGet?.() ?? null, path: project?.pathGet?.() ?? '' };
}
