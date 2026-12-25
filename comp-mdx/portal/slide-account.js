import { SLIDE_PARTITION_OWN } from '../slide-app.js';

// Whose projects the page shows (doc/slide-product.md#accounts): the account the reader acts as, on a page
// that keeps the projects of a person at a storage point it reaches itself, or asks its assistant through a
// service of a backend. A page with neither (the package served on this machine, a static site) has no
// accounts: everything is the reader's.
//
//   account.providerRef   the auth provider the account is of ('': the page has no accounts)
//   account.isOffered     whether the page has accounts
//   account.access        full | edit | read | none: what the reader may do as the account they act as
// Every member is read from the stores when asked, so an observer follows a person signing in or out.
const TEMPLATE_CONVERSATION = 'conversation';

export function slideAccountBuild({ stores, serviceGet, useSouko = false }) {
	const authStore = stores?.authStore ?? null;
	const serviceStore = stores?.serviceStore ?? null;
	const account = {
		get providerRef() {
			if (!authStore) return '';
			if (useSouko) return serviceStore?.providerRefOfTargetGet?.({ templateName: 'souko' }) || '';
			const ofPartition = serviceGet()?.partitionProviderRefGet?.(SLIDE_PARTITION_OWN) || '';
			if (ofPartition) return ofPartition;
			return serviceStore?.requireGet?.(TEMPLATE_CONVERSATION) ? serviceStore.providerRefOfTargetGet?.({ templateName: TEMPLATE_CONVERSATION }) || '' : '';
		},
		get isOffered() { return account.providerRef !== ''; },
		get access() {
			const providerRef = account.providerRef;
			return providerRef ? authStore.sessionAccessGet(providerRef) : 'full';
		},
	};
	return account;
}
