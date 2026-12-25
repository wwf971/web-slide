// The parts of other libraries this package is built of, gathered in this one file, so the package names a
// library (its scope, its folders) once: every component and store of the package imports them from here.
//
//   the page (react-doc)              components and stores of the doc page the package is drawn in
//   the card diagram framework        the package cloud-dev-vis: its base series, its switch layer (scenes by
//                                     path), the visual editor, scenes as pages
//   the assistant                     the package ai-utils (imported where the assistant is: assistant/slide-assistant-external.js)

export {
	AnchoredPopover, AuthSessionLine, compDefine, compIconDefine, DocEditBlockFloatContext, DocMenu, docMenuEntryBuild, docMenuSeparatorBuild, EditValueInline, PanelPopup, PortalSwitcher, timeTextDisplay, useDocStores,
} from '@wwf971/react-doc';
export { soukoClientCreate } from '@react-doc-package/souko/comp-mdx/client/souko-client.js';

// the framework: registries and kinds
export { nodeRegistryBuild } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram/node-registry.js';
export { cardDiagramNodeRegistry } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram/card-diagram-node-registry.js';
// a diagram read as the canvas reads it (the assistant checks a page before writing it)
export { diagramNormalize } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram/DiagramERData.js';
export { switchRegistryBuild } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/SwitchNodeKinds.jsx';
export { SwitchContext } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/SwitchStatic.jsx';
// scenes by path: the document, its provider, the viewport and its store
export { switchDocNormalize, switchProviderFromDoc } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/SwitchData.js';
export { SwitchStore } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/SwitchStore.js';
export { SwitchCanvas } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/SwitchCanvas.jsx';
export { SwitchPathBar } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/SwitchPathBar.jsx';
export { useSwitchResolve } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/CardDiagramSwitch.jsx';
// scenes as pages: stills, sheets, a PDF, one html file
export { SwitchPageSheets, SwitchSceneStill, switchPagesHtmlDownload, switchPagesPdfDownload, switchPagesPrint, switchPagesReady, useSwitchPagesPdfEndpoint } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/SwitchPages.jsx';
export { switchPageSpecOfRatio } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/SwitchPagesData.js';
// the visual editor of a document of scenes: its session, the editor of one diagram, the card of what is selected
export { SwitchSceneEditStore } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/SwitchSceneEditStore.js';
export { sceneKeyOf, switchDocPathMove } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/SwitchSceneEditTree.js';
export { SwitchSceneNameContext } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/SwitchStatic.jsx';
export { DiagramVisualEdit } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram/DiagramVisualEdit.jsx';
export { DiagramERView } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram/CardDiagram.jsx';
export { DiagramEditCardContent } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram/DiagramEditCard.jsx';
