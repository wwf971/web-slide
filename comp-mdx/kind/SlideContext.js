import { createContext, useContext } from 'react';
import { SwitchContext } from '../slide-external.js';

// What a card of the slide series knows of the deck it stands in (doc/slide-kind.md#what-a-card-is-told).
// A card of the series is a delegate: it shows what the deck says of the page it is on (its number, its
// path, the pages beside it) and passes a click on (a link), and knows nothing else.
//
// It is told two ways, by whoever draws it:
//   in a viewport of scenes   the provider of the scenes carries the deck (provider.slideDeckGet()), and the
//                             scene the card is drawn in is its presentation (a page drawn inside another
//                             scene, a thumbnail, numbers itself, not what holds it)
//   in the editor of one page the host of the editor gives { valueGet(), pathGet() } here
//   in a tile of a gallery    the same, with isOwnDeck: the scenes drawn are those of the gallery, and the page
//                             stands in a deck of its own (SlideStill.jsx)
export const SlideDeckContext = createContext(null);

// -> { value: the deck (the document as a value) | null, path: the page, or the state of it, shown here }
export function useSlideHere() {
	const switchContext = useContext(SwitchContext);
	const deck = useContext(SlideDeckContext);
	const provider = switchContext?.store?.provider;
	if (deck?.isOwnDeck) return { value: deck.valueGet(), path: deck.pathGet() };
	if (provider?.slideDeckGet) return { value: provider.slideDeckGet(), path: String(switchContext.presentation?.path ?? '').split('@')[0] };
	return { value: deck?.valueGet?.() ?? null, path: deck?.pathGet?.() ?? '' };
}
