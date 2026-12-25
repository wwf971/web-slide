import { useEffect, useId, useMemo, useRef } from 'react';
import { SwitchStore, useSwitchResolve } from '../slide-external.js';
import { slideProviderBuild } from '../project/slide-provider.js';
import { slideSwitchRegistry } from '../kind/slide-registry.js';

// The store of the scenes of a project (the switch layer's SwitchStore), for whoever draws them: stills of
// its pages (thumbnails, the sheets of an export), the play. One per place drawing the project, kept while
// that place is there; its scenes are made anew when the project changes (signature: the text of the project),
// the store staying at the page it shows while that page is still there.
//
//   value          the project, parsed
//   signature      what says the project is the same (its text)
//   pathInitial    the page it opens on (the first page without one)
//   transitionRef  { current: { secondMorph, ... } | null }: how long a step lasts now, set by a play
// -> { store, message }: store null with the reason while the project does not read
export function useSlideSceneStore(value, signature, { pathInitial = '', transitionRef = null } = {}) {
	const resolve = useSwitchResolve();
	const scope = `.doc-switch-slide${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
	const built = useMemo(() => slideProviderBuild(value, { signature, transitionGet: transitionRef ? () => transitionRef.current : null }), [signature]); // eslint-disable-line react-hooks/exhaustive-deps
	const storeRef = useRef(null);
	if (built.provider && !storeRef.current) {
		const store = new SwitchStore({ provider: built.provider, registry: slideSwitchRegistry, resolve, pathInitial: pathInitial || built.provider.root, scope });
		// a page that is not there (a link kept from before): the first page
		if (store.message && pathInitial) store.providerSet(built.provider, built.provider.root);
		storeRef.current = store;
	}
	useEffect(() => {
		const store = storeRef.current;
		if (store && built.provider && store.provider !== built.provider) store.providerSet(built.provider);
	}, [built.provider]);
	return { store: storeRef.current, message: built.message };
}
