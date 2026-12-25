import { useEffect, useRef, useState } from 'react';
import { makeAutoObservable, reaction } from 'mobx';
import { slideSegmentOf, slideStateListGet } from '../project/slide-project.js';
import { slideLanguage } from '../i18n/slide-i18n.js';
import { slideSwitchRegistry } from '../kind/slide-registry.js';
import { SLIDE_APP } from '../slide-app.js';
import { diagramNormalize, useDocStores, useSwitchResolve } from '../slide-external.js';
import { SLIDE_ASSISTANT_CONFIRM_KIND_LIST, slideAssistantParamRead } from './slide-assistant-confirm.js';
import {
	AgentConfirmStore, AgentServiceStore, aiLanguageSet, AssistantPlaceStore, ChatBoxStore, claudeDirectHarness, conversationKeeperBrowserCreate, ConversationListStore, domShotFileGet, toolAnswerBuild,
} from './slide-assistant-external.js';
import { slideAssistantHostPortalBuild } from './slide-assistant-host-portal.js';
import { slideAssistantShotTake } from './slide-assistant-shot.js';
import { SLIDE_ASSISTANT_RESUME_HINT, SLIDE_ASSISTANT_SYSTEM_TEXT, slideAssistantContextTextGet, slideAssistantToolListBuild } from './slide-assistant-tool.js';

// The assistant of Slides, as the portal keeps it (doc/slide-assistant.md): what asks the model, where
// its panel stands, what the person is asked about first, the conversations, and what is being written
// in its box. Made once by the portal, with the portal handed in as the host of the tools
// (slide-assistant-tool.js); everything of a model, a key, a chat and a panel is react-doc's package
// ai-utils.
//
//   new SlideAssistantStore({ host, storageKey?, confirmModeByKind?, serviceStore?, accessGet?, resolveGet? })
//     host               the app, as the tools need it (slide-assistant-host-portal.js)
//     storageKey         what the choices of the person are kept under in the browser
//     confirmModeByKind  { delete, create, edit }: each enforced | asked | free
//                        (slide-assistant-confirm.js): the page's policy (the parameters of the portal)
//     serviceStore       the service layer of the page: where it reaches the conversation service, the
//                        model is asked through it
//     accessGet          () -> full | edit | read | none: what the person may do as the account they
//                        act as. read: the conversations are shown, and nothing is said in them
//     resolveGet         () -> the resolver of the components of the page a diagram names (the canvas's)
//
// WHERE THE MODEL IS ASKED, AND WHERE THE CONVERSATIONS ARE KEPT, go together:
//   a page that reaches the conversation service (the product: the page declares the requirement
//   conversation on a backend whose type it has)
//       the model is asked through the service, with a key the account may use there (a key group
//       opened to it, a key of its own kept there, or a key of this browser handed on with the call).
//       The conversations are KEPT FOR THE ACCOUNT, at the service, under the app slide
//   a page that does not (the package served on this machine, a static site)
//       the model is asked from the page itself, with a key of the person's own held by the browser
//       (claudeDirectHarness of ai-utils). The conversations are KEPT IN THE BROWSER
//
// Either way a conversation is there again after the page was closed, one is taken up again from the
// list of those kept, and one is deleted there (ai-utils: ConversationListStore). What is said next in a
// conversation read back says to the model that it paused, and that what it saw of the app before has
// to be looked at again (SLIDE_ASSISTANT_RESUME_HINT).

// the panel of the assistant has its words in its languages itself: it is told which one the app shows
aiLanguageSet(() => slideLanguage.code);

// how many times the model may be asked in one turn: a project of several pages, each made, looked at and mended
const STEP_MAX = 80;
const TEMPLATE_CONVERSATION = 'conversation';
export const SLIDE_ASSISTANT_STORAGE_KEY = 'slide.assistant';
const CONFIRM_LABEL_BY_KIND = { delete: 'Deleting a project, a page or a section', create: 'Making a new project or a template', edit: 'Changing the open project' };

// whether the page reaches a conversation service: it declares the requirement, on a backend whose type
// it has (a page served without the package that brings the type reaches none)
function servedIs(serviceStore) {
	const require = serviceStore?.requireGet?.(TEMPLATE_CONVERSATION);
	if (!require) return false;
	const backend = serviceStore.backendGet?.(require.backend);
	const status = backend?.state?.status;
	return Boolean(backend) && status !== 'typeMissing' && status !== 'configInvalid';
}

export class SlideAssistantStore {
	// where the person is, as the portal last drew it (the address is the portal's, not a store's): what
	// the panel follows to say whether a page is on a canvas
	hereShown = { place: 'home', projectId: '', path: '' };
	disposeList = [];

	constructor({ host, storageKey = SLIDE_ASSISTANT_STORAGE_KEY, confirmModeByKind, serviceStore, accessGet, resolveGet } = {}) {
		this.host = host;
		this.accessGet = typeof accessGet === 'function' ? accessGet : () => 'full';
		this.resolveGet = typeof resolveGet === 'function' ? resolveGet : () => undefined;
		this.isServed = servedIs(serviceStore);
		this.agent = this.isServed
			? new AgentServiceStore({ serviceStore, templateName: TEMPLATE_CONVERSATION, docPage: SLIDE_APP, storageKey })
			: new AgentServiceStore({ harnessCreate: claudeDirectHarness.create, storageKey });
		// a page that asks the model itself keeps its conversations in the browser
		this.keeperBrowser = this.isServed ? null : conversationKeeperBrowserCreate({ name: storageKey });
		this.keeperShown = { keeper: null, isReadOnly: false, shown: null };
		this.place = new AssistantPlaceStore({ storageKey: `${storageKey}.place` });
		this.confirm = new AgentConfirmStore({
			storageKey: `${storageKey}.confirm`,
			kindList: SLIDE_ASSISTANT_CONFIRM_KIND_LIST.map(kind => ({ id: kind, label: CONFIRM_LABEL_BY_KIND[kind], isEnforced: confirmModeByKind?.[kind] === 'enforced', isAsked: confirmModeByKind?.[kind] !== 'free' })),
		});
		this.box = new ChatBoxStore();
		this.toolList = slideAssistantToolListBuild({
			host,
			confirm: this.confirm,
			pictureAnswer: toolAnswerBuild,
			shotTake: slideAssistantShotTake,
			typeList: Object.keys(slideSwitchRegistry.kindByType),
			diagramCheck: this.diagramCheck,
		});
		// the conversations: kept by the service of the harness (for the account), else in the browser.
		// there is a keeper once a model can be asked
		this.conversations = new ConversationListStore({
			keeperGet: this.keeperGet,
			sessionMake: this.sessionMake,
			storageKey: `${storageKey}.conversation`,
		});
		makeAutoObservable(this, {
			host: false, accessGet: false, resolveGet: false, isServed: false, agent: false, keeperBrowser: false, keeperShown: false, conversations: false,
			place: false, confirm: false, box: false, toolList: false, disposeList: false, keeperGet: false, sessionMake: false, diagramCheck: false,
		}, { autoBind: true });
		this.disposeList = [
			// a tool that waits for the person is seen: the panel is shown
			reaction(() => Boolean(this.session?.confirmPending), (isPending) => { if (isPending) this.place.open(); }),
		];
	}

	dispose() {
		for (const dispose of this.disposeList) dispose();
		this.disposeList = [];
		this.conversations.dispose();
		this.session?.stop();
	}

	hereSet(here) {
		const next = { place: here?.place ?? 'home', projectId: here?.projectId ?? '', path: here?.path ?? '' };
		if (next.place !== this.hereShown.place || next.projectId !== this.hereShown.projectId || next.path !== this.hereShown.path) this.hereShown = next;
	}

	// the conversation open: a session of the harness on its log (null until a model can be asked)
	get session() {
		return this.conversations.session;
	}

	// the person acts as an account through a link that only reads: the conversations are shown, and
	// nothing is said in them
	get isReadOnly() {
		return this.accessGet() === 'read';
	}

	// the diagram of a page read as the canvas reads it, with the kinds of the slide series: '' when it
	// draws, else why not. What the tools check a page with before they write it
	diagramCheck = (diagram) => {
		try {
			diagramNormalize({ version: 1, ...diagram }, slideSwitchRegistry, this.resolveGet());
			return '';
		} catch (error) {
			return String(error?.message ?? error);
		}
	};

	// where the conversations are kept, once a model can be asked. the same keeper is answered as the
	// same thing while nothing of it changed: a keeper that changes begins the list again
	keeperGet = () => {
		const keeper = this.agent.status === 'ready' ? this.agent.conversationKeeper ?? this.keeperBrowser : null;
		const isReadOnly = this.isReadOnly;
		const held = this.keeperShown;
		if (held.keeper !== keeper || held.isReadOnly !== isReadOnly) {
			this.keeperShown = { keeper, isReadOnly, shown: keeper && isReadOnly ? { ...keeper, isReadOnly: true } : keeper };
		}
		return this.keeperShown.shown;
	};

	// a session of a conversation, as the keeper of the conversations asks for one (option: its log)
	sessionMake = (option = {}) => this.agent.sessionCreate({
		systemText: SLIDE_ASSISTANT_SYSTEM_TEXT,
		toolList: this.toolList,
		contextTextGet: () => slideAssistantContextTextGet({ host: this.host, confirm: this.confirm }),
		resumeHint: SLIDE_ASSISTANT_RESUME_HINT,
		stepMax: STEP_MAX,
		...option,
	});

	// another conversation: the one before stays kept, and is taken up again from the list
	conversationNew() {
		this.conversations.startNew();
	}

	// ---------- a picture of the page, put into the message of the person ----------

	// the editor of the project open in the editor, with the page on its canvas; null when none is
	get editorShown() {
		const here = this.hereShown;
		if (here.place !== 'project' || !here.projectId || this.host.projectChangeReasonGet(here.projectId) !== '') return null;
		const editor = this.host.editorGet(here.projectId);
		return editor?.isReadable && editor.page ? editor : null;
	}

	// whether a page is on a canvas: what a picture is taken of
	get isPageShown() {
		return Boolean(this.editorShown);
	}

	// a picture of the page on the canvas put with the message (a square in the row over the text), as a
	// file the message carries, with a note saying to the model what it shows
	async shotAttach() {
		const editor = this.editorShown;
		const page = editor?.page;
		const box = page ? slideStateListGet(page.scene)[0] : null;
		if (!box?.rect) return { code: -1, message: page ? 'This page has no box of its own to cut a picture to' : 'No page is on the canvas' };
		try {
			await this.host.canvasWait();
			const shot = await slideAssistantShotTake({ boxId: box.id, pageSize: { width: box.rect.width, height: box.rect.height } });
			const note = `A picture the person took of the editor: the page "${page.label}" (${page.path}) of the project "${editor.info.title || 'Untitled project'}" (id ${editor.projectId}) as it is drawn now${shot.isWhole ? ', the whole page' : ', the part of the page in view'}. Its page is ${box.rect.width} × ${box.rect.height} px; the picture is ${shot.width} × ${shot.height}. What stands on it, with ids and places: pageRead.`;
			return this.box.assetTake(domShotFileGet(shot.url, `${slideSegmentOf(page.label, 'page')}.png`), 'over', { note });
		} catch (error) {
			return { code: -1, message: String(error?.message ?? error) };
		}
	}
}

// The assistant of the portal, made once (doc/slide-assistant.md#where-it-is-made): null where the
// portal says so (its parameter assistant: false).
//   pageRef     { current: { library, editor, go, here, editorGet } }: the page of the portal as it is now
//   param       the parameters of the portal (assistant: false | { confirm: { delete, create, edit } })
//   accessGet   () -> what the person may do as the account they act as
export function useSlideAssistant({ pageRef, param, accessGet }) {
	const stores = useDocStores();
	const resolve = useSwitchResolve();
	const resolveRef = useRef(resolve);
	resolveRef.current = resolve;
	const [assistant] = useState(() => {
		const read = slideAssistantParamRead(param);
		if (read.isOff) return null;
		return new SlideAssistantStore({
			host: slideAssistantHostPortalBuild(() => pageRef.current),
			confirmModeByKind: read.modeByKind,
			// where the page reaches the conversation service (the product), the model is asked through it
			serviceStore: stores?.serviceStore,
			accessGet,
			resolveGet: () => resolveRef.current,
		});
	});
	// where the person is now, said to the assistant whenever the portal is drawn
	useEffect(() => { assistant?.hereSet(pageRef.current?.here); });
	// a turn still running when the portal is left is stopped
	useEffect(() => () => assistant?.session?.stop(), [assistant]);
	return assistant;
}
