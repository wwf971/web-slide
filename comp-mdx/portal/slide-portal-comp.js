import { createElement, Fragment } from 'react';
import { compDefine, compIconDefine } from '../slide-external.js';
import { SlidePortal } from './SlidePortal.jsx';

// The component of the portal of the package (doc/slide-portal.md; react-doc: main/doc_page_impl_portal.md):
// rendered by the host of a portal in the placement portal, in the whole window, never written as a block.

// a slide on its stand
const SlidePortalIcon = compIconDefine(createElement(Fragment, null,
	createElement('rect', { x: 3, y: 4, width: 18, height: 12, rx: 1.5 }),
	createElement('path', { d: 'M12 16v4M8 20h8' }),
	createElement('path', { d: 'M7 8h6M7 11h10' }),
));

// its own bar: the page's switcher of portals is not drawn over it
export const SlidePortalDefine = compDefine(SlidePortal, {
	placementList: ['portal'],
	expose: {
		meta: { label: 'Slides: the portal', description: 'Decks of slides drawn with the card diagram framework: an editor with a resource tree and an edit panel, a play mode, page templates, an assistant, PDF and html export', isNotInDoc: true },
		icon: SlidePortalIcon,
		portal: { deviceList: ['browser', 'desktop'], switcherPlace: 'none' },
	},
});
