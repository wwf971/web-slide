import { observer } from 'mobx-react-lite';
import { Camera, Sparkles } from 'lucide-react';
import { t } from '../i18n/slide-i18n.js';
import { ToggleButton, Tooltip } from '../slide-kit.js';
import { AgentConfirmControl, AssistantDock, AssistantPanel } from './slide-assistant-external.js';
import './SlideAssistant.css';

// The assistant of Slides, as a panel (doc/slide-assistant.md): a conversation with a language model
// that works in the app through its apis (slide-assistant-tool.js). The portal puts it LAST in the row
// of what it shows (Home, the editor of a project): it stands beside it, or floats over it, as the person
// chooses in its head (ai-utils: AssistantDock).
//
//   ┌ the editor ───────────────────────────┐ ┌ Assistant  [model ▾] [key] [asks first] [▯|▣] × ┐
//   │ tree │ the page on the canvas │ panel │ │ [▢ the conversation open ⌃⌄] [✎]: those kept     │
//   │      │                        │       │ │ the conversation: what was said, the tools      │
//   │      │                        │       │ │ called, the pictures taken of the page          │
//   │      │                        │       │ │ ┌ Make a new project?        [Do not] [Make it] ┐  │
//   │      │                        │       │ │ └────────────────────────────────────────────┘  │
//   │      │                        │       │ │ [+] [📷] / …                              [Send] │
//   └──────┴────────────────────────┴───────┘ └──────────────────────────────────────────────────┘
//
// What is the app's own here is little: the words around the panel, and the picture of the page on the
// canvas a person puts into their message (the camera of the box). The panel, its box, the keys, the
// model and the loop that runs the tools are ai-utils'.
//
//   assistant            the SlideAssistantStore of the portal
//   config.mainWidthMin  the least width of what stands before the panel in its row: narrower, it floats

// the tree and the edit panel of the editor at their usual widths, and a canvas between them
const MAIN_WIDTH_MIN = 900;
const CONFIRM_LABEL = {
	delete: () => t('Deleting a project, a page or a folder'),
	create: () => t('Making a new project or a template'),
	edit: () => t('Changing the open project'),
};

export const SlideAssistant = observer(function SlideAssistant({ assistant, config = {} }) {
	if (!assistant) return null;
	const isPageShown = assistant.isPageShown;
	const isReadOnly = assistant.isReadOnly;
	const said = (answer) => {
		if (answer && answer.code !== 0) assistant.box.noticeSet(answer.message || t('The picture was not made'));
	};
	// who only reads says nothing, so begins nothing
	const commandList = isReadOnly ? [] : [{
		name: 'new',
		label: t('New conversation'),
		description: t('Start a new conversation; this one stays kept, and is taken up again from the list of conversations'),
		run: () => assistant.conversationNew(),
	}];
	const actionList = [{
		id: 'slide-shot',
		icon: Camera,
		title: t('Put a picture of the page on the canvas into the message'),
		isDisabled: !isPageShown,
		reason: t('Open a project first: a picture is taken of the page on the canvas of the editor'),
		onPress: () => { void assistant.shotAttach().then(said); },
	}];
	const confirmControl = <AgentConfirmControl data={{ store: assistant.confirm }} config={{ labelGet: kind => CONFIRM_LABEL[kind.id]?.() ?? '' }} />;
	const emptyLead = t('Ask for a project, or for a change: “make a project of five pages about my thesis”, “add a page comparing the two methods”, “make the titles of every page the same size”, “what reads weak on this page?”. The assistant works in the app beside it: it reads your projects, looks at a page as it is drawn, and changes it when you ask. Put a picture of the page in with the camera and point at a place of it.');
	return (
		<AssistantDock data={{ store: assistant.place }} config={{ title: t('Assistant'), panelId: 'slideAssistant', className: 'slide-assistant-surface', mainWidthMin: config.mainWidthMin ?? MAIN_WIDTH_MIN }}>
			{({ placement, headTrailing }) => (
				<AssistantPanel
					data={{ store: assistant.agent, conversations: assistant.conversations, boxStore: assistant.box }}
					config={{
						title: placement === 'side' ? t('Assistant') : '',
						// beside the app the head has a row of its own for the name: what is asked about first
						// stands there, before the switch; floating, after the key
						...(placement === 'side' ? { headTrailing: <>{confirmControl}{headTrailing}</> } : { headExtra: confirmControl }),
						emptyText: isReadOnly
							? t('The conversations of this account with the assistant are listed above. You are reading them through a link that only reads: nothing can be said here.')
							: assistant.isServed
								? `${emptyLead} ${t('What you type, the pictures you put in and what it reads of your projects go to the model you choose, through the service of this site. Your conversations are kept for your account.')}`
								: `${emptyLead} ${t('What you type, the pictures you put in and what it reads of your projects go to the model you choose, with a key of your own. Your conversations are kept in this browser.')}`,
						placeholder: isPageShown ? t('Ask about this project, or ask for a change') : t('Ask for a new project, or about your projects'),
						commandList,
						actionList,
						attachAccept: ['image/', 'text/'],
					}}
				/>
			)}
		</AssistantDock>
	);
});

// the button that shows and hides the assistant, for the bar of the portal: a state of the app, so it is
// marked while the panel is shown
export const SlideAssistantToggle = observer(function SlideAssistantToggle({ assistant }) {
	if (!assistant) return null;
	const isOpen = assistant.place.isOpen;
	return (
		<Tooltip disableInteractive enterDelay={500} title={isOpen ? t('Hide the assistant: the conversation stays as it is') : assistant.isReadOnly ? t('The conversations of this account with the assistant') : t('An assistant that works in the app with you: it reads your projects, looks at a page, and makes and changes slides when you ask')}>
			<ToggleButton size="small" value="assistant" className="slide-assistant-toggle" selected={isOpen} onChange={() => assistant.place.toggle()}>
				<Sparkles size={13} aria-hidden="true" /><span>{t('Assistant')}</span>
			</ToggleButton>
		</Tooltip>
	);
});
