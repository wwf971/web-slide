// The parts of react-doc's package ai-utils the assistant is built of (doc/slide-assistant.md), gathered
// in this one file, so the package names that library once (as slide-external.js does for the page and
// the card diagram framework): every component and store of the assistant imports them from here.
//
//   the agent        an answer of a tool with pictures
//   the chat         the state of the box (what is being written, the pictures put in)
//   the service      the store of what asks the model, the panel with its bar
//   the direct way   Claude asked from the page, with a key of the person's own
//   asking first     the policy and its control
//   conversations    their list, the one open, the keeper of a page without a service
//   the place        beside the app or floating, kept in the browser
//   a picture        an element of the page drawn on a canvas, a part of it cut
//   the words        which language the panel's own words are drawn in

export { toolAnswerBuild } from '@react-doc-package/ai-utils/comp-mdx/agent/agent-message.js';
export { ChatBoxStore } from '@react-doc-package/ai-utils/comp-mdx/chat/ChatBoxStore.js';
export { AgentConfirmStore } from '@react-doc-package/ai-utils/comp-mdx/confirm/AgentConfirmStore.js';
export { AgentConfirmControl } from '@react-doc-package/ai-utils/comp-mdx/confirm/AgentConfirmControl.jsx';
export { ConversationListStore } from '@react-doc-package/ai-utils/comp-mdx/conversation/ConversationListStore.js';
export { conversationKeeperBrowserCreate } from '@react-doc-package/ai-utils/comp-mdx/conversation/conversation-keeper-browser.js';
export { claudeDirectHarness } from '@react-doc-package/ai-utils/comp-mdx/direct/claude-direct-harness.js';
export { AssistantPlaceStore } from '@react-doc-package/ai-utils/comp-mdx/place/AssistantPlaceStore.js';
export { AssistantDock } from '@react-doc-package/ai-utils/comp-mdx/place/AssistantDock.jsx';
export { AgentServiceStore } from '@react-doc-package/ai-utils/comp-mdx/service/AgentServiceStore.js';
export { AssistantPanel } from '@react-doc-package/ai-utils/comp-mdx/service/AssistantPanel.jsx';
export { domShotBoxListGet, domShotCanvasBuild, domShotCut, domShotFileGet } from '@react-doc-package/ai-utils/comp-mdx/shot/dom-shot.js';
export { aiLanguageSet } from '@react-doc-package/ai-utils/comp-mdx/word/ai-word.js';
