import { cardDiagramNodeRegistry, nodeRegistryBuild, switchRegistryBuild } from '../slide-external.js';
import { slideNodeKindList } from './slide-kind.jsx';
import { pictureSectionListGet } from '../portal/slide-picture.js';

// Only Slide embeds a replacement file in its document. Leave the shared
// image renderer and the registries of other diagram editors unchanged.
const baseKinds = cardDiagramNodeRegistry.kindList.map(kind => kind.type === 'card-image'
	? { ...kind, contract: { ...kind.contract, cardSectionListGet: pictureSectionListGet } }
	: kind);

// The node registry of the slide series (doc/slide-kind.md): every kind of the base series of the card
// diagram framework (text, shapes, pictures, tables, a card holding any registered component of the page,
// the drawing tools), and the kinds of this series, which know the project. The kinds of the switch layer (a
// scene inside a card, a link to a scene) join it where scenes are drawn (slideSwitchRegistry).
export const slideNodeRegistry = nodeRegistryBuild({
	id: 'slide',
	label: 'Slides',
	kindList: [...baseKinds, ...slideNodeKindList],
	arrangerList: cardDiagramNodeRegistry.arrangerList,
	featureList: cardDiagramNodeRegistry.featureList,
});

export const slideSwitchRegistry = switchRegistryBuild(slideNodeRegistry);
