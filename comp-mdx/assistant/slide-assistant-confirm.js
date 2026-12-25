// What the assistant of Slides asks the person about before it does it
// (doc/slide-assistant.md#asking-first): the kinds of things, and the mode of each, which the page that
// shows the app decides (the parameter assistant of its portal). Pure.
//
//   kinds   delete   a project of the person removed; a page or a section of the open project taken away
//           create   a project made; a page kept as a template
//           edit     the open project changed (one step, which undo takes back)
//   modes   enforced   asked about always: the person cannot switch it off
//           asked      asked about, unless the person switches it off in the panel
//           free       done without asking, unless the person switches the asking on
//
//   param.assistant: false                        no assistant
//   param.assistant: { confirm: { delete, create, edit } }

export const SLIDE_ASSISTANT_CONFIRM_KIND_LIST = ['delete', 'create', 'edit'];
export const SLIDE_ASSISTANT_CONFIRM_MODE_LIST = ['enforced', 'asked', 'free'];
export const SLIDE_ASSISTANT_CONFIRM_MODE_DEFAULT = { delete: 'enforced', create: 'asked', edit: 'free' };

// the modes as a page gives them, read forgivingly -> { modeByKind, problemList }: a kind without a
// valid mode has its default, and a mode that is none is said
export function slideAssistantConfirmModeRead(modeByKindInput) {
	const modeByKind = {};
	const problemList = [];
	const given = modeByKindInput && typeof modeByKindInput === 'object' && !Array.isArray(modeByKindInput) ? modeByKindInput : {};
	for (const kind of SLIDE_ASSISTANT_CONFIRM_KIND_LIST) {
		const mode = given[kind];
		if (mode === undefined || mode === null) modeByKind[kind] = SLIDE_ASSISTANT_CONFIRM_MODE_DEFAULT[kind];
		else if (SLIDE_ASSISTANT_CONFIRM_MODE_LIST.includes(mode)) modeByKind[kind] = mode;
		else {
			modeByKind[kind] = SLIDE_ASSISTANT_CONFIRM_MODE_DEFAULT[kind];
			problemList.push(`assistant.confirm.${kind} is one of ${SLIDE_ASSISTANT_CONFIRM_MODE_LIST.join(', ')} (${String(mode)})`);
		}
	}
	for (const kind of Object.keys(given)) {
		if (!SLIDE_ASSISTANT_CONFIRM_KIND_LIST.includes(kind)) problemList.push(`assistant.confirm has no kind ${kind}: ${SLIDE_ASSISTANT_CONFIRM_KIND_LIST.join(', ')}`);
	}
	return { modeByKind, problemList };
}

// the parameter assistant of the portal, read -> { isOff, modeByKind, problemList }
export function slideAssistantParamRead(param) {
	const assistant = param && typeof param === 'object' ? param.assistant : undefined;
	if (assistant === false) return { isOff: true, modeByKind: { ...SLIDE_ASSISTANT_CONFIRM_MODE_DEFAULT }, problemList: [] };
	return { isOff: false, ...slideAssistantConfirmModeRead(assistant && typeof assistant === 'object' ? assistant.confirm : undefined) };
}
