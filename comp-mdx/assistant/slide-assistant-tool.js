import {
	SLIDE_ASPECT_LIST, SLIDE_BOX_TYPE, SLIDE_LINK_WORD_LIST, slideAnimationListGet, slideAspectRead, slideProjectInfoGet, slideProjectProblemListGet, slideOutlineGet, slidePageBoxBuild, slidePageListGet, slidePathNormalize, slidePlaceRead,
	slideSectionListGet, slideSegmentOf, slideStateListGet,
} from '../project/slide-project.js';
import { SLIDE_NUMBER_FORMAT_LIST, SLIDE_NUMBER_TOKEN_LIST, slideNumberTextGet } from '../project/slide-number.js';
import { t } from '../i18n/slide-i18n.js';
import {
	SLIDE_ASSISTANT_OPERATION_LIST, slideAssistantAnimationListRead, slideAssistantChangeApply, slideAssistantLayoutProblemListGet, slideAssistantNodeListRead, slideAssistantPageRectGet,
} from './slide-assistant-change.js';
import { SLIDE_ASSISTANT_CONFIRM_KIND_LIST } from './slide-assistant-confirm.js';

// The assistant of Slides (doc/slide-assistant.md): THE APIS OF THE APP, as the tools a language model
// is given. Each is one operation of the app with a name, what it does in words, its parameters as a JSON
// schema, and the function that does it; the model reads the first three and asks for the fourth by name.
// Nothing here knows the page it works in: the app is handed in as a HOST (below), so the portal and a
// test give the same tools. Nothing of a model either: what the tools need of it is handed in.
//
//   slideAssistantToolListBuild({ host, confirm, pictureAnswer, shotTake, typeList, diagramCheck }) -> [tool]
//     host            the app (below)
//     confirm         what the person is asked about first: { isAsked(kind) } (an AgentConfirmStore of
//                     ai-utils). kinds: slide-assistant-confirm.js
//     pictureAnswer   (value, [{ url, name }]) -> what a tool answers with pictures (toolAnswerBuild of ai-utils)
//     shotTake        ({ boxId, pageSize, isStateShown }) -> a promise of { url, width, height, boxList, isFitted, isWhole }: a
//                     picture of the page on the canvas (slide-assistant-shot.js; a browser)
//     typeList        the kinds a page may hold: the types of the node registry of the slide series
//     diagramCheck    (diagram) -> '' | why it does not draw: the diagram of a page read as the canvas
//                     reads it, before it is written
//   a tool           { name, description, parameters, run(args) -> value, confirmGet?(args), kind }
//                    kind: what it does to the app (below); read by whoever lists the tools
//
//   look     reads: nothing changes                stateGet, projectList, projectOutline, pageRead, templateList,
//                                                  kindCatalog, pageScreenshot
//   show     changes what is shown, nothing kept   projectOpen, pageOpen, homeOpen, projectPlay
//   edit     changes the open project: steps undone   projectSet, sectionCreate, sectionRename, pageCreate, pageEdit,
//                                                  pageSet, pageMove, pageDuplicate, stateAdd, stateSet,
//                                                  stateRemove, animationSet, projectUndo, projectRedo
//   save     keeps the open project as it is          projectSave
//   create   makes something kept                  projectCreate, templateSave
//   delete   removes                               pageDelete, sectionDelete, projectDelete
//
// What is asked about first (confirm kinds): edit, create, delete; whether each is, is the page's policy
// (SlideAssistantStore.js), never decided here.
//
// THE HOST: the app as the tools need it.
//   hereGet()                 { place: home | project | play, projectId, path }: what the app shows
//   projectListGet()             [{ id, title, pageCount, aspect, isOwn, timeChanged }]: the person's projects and the examples
//   projectValueGet(id)          a project as it is now, parsed (unsaved changes of its editor included); null: no such project
//   projectChangeReasonGet(id)   why the project is not changed here ('' when it is)
//   makeRefusedReasonGet()    why nothing of the person's is made or kept here ('' when it is)
//   templateListGet()         [{ id, label, description, aspect, isOwn, nodeCount }]
//   templateGet(id)           { id, name, data }: a template as the editor makes a page from it; null: none
//   editorGet(id)             the editor of a project (SlideEditorStore), made when absent; null: no such project
//   projectOpen(id), homeOpen(), projectPlay(id, path)   -> a promise of { code, message }: the app shows it
//   projectCreate({ title, aspect, fromId })          -> { code, message, data: { id } }
//   projectDelete(id)            -> { code, message }
//   canvasWait()              a promise: the canvas has drawn what the editor holds
//
// THE EDITOR of a project, as the tools use it (portal/SlideEditorStore.js: every change of a project is one of
// its commands, so its history takes each back, and a refusal is said in its message):
//   value, info, pageList, sectionList, pagePath, isEditable, readOnlyReason, isDirty, message,
//   session: { isUndoAvailable, isRedoAvailable, undoLabel, redoLabel }
//   pageOpen, pageCreate, pageDuplicate, pageRemove, pageLabelSet, pageMoveTo, pageSlideSet, pageNodesChange,
//   sectionCreate, sectionLabelSet, sectionRemove, animationListSet, templateSave, projectSet, aspectSet,
//   save, undo, redo
//
// What a tool answers is a small mapping, or throws: a tool that throws is answered to the model as what
// went wrong, and the turn goes on (ai-utils: agent-loop.js).

const STATE_WIDTH_MIN = 40;

// what is added to the note of a conversation taken up again (ai-utils: agent-resume.js), which says to
// the model that the conversation paused and that what it saw before has to be looked at again: what
// that means in this app, and with which apis
export const SLIDE_ASSISTANT_RESUME_HINT = 'In Slides: call stateGet first, then projectOutline of the project you worked on, before anything else. Another project may be open now, or none; a project you worked on may have been changed by hand, renamed, or deleted, and an id of a project or a path of a page from earlier in this conversation may name nothing any more. A picture you took earlier shows a page as it was then: take a new one (pageScreenshot) before you describe a page or change it. Changes that were not saved when the page was closed are gone: the project is as it was last saved.';

// what a page may hold, as a model is told it (kindCatalog): the kinds worth knowing, each with what its
// data reads and one node of it. Places are in px from the top left of a page of 1280 × 720
export const SLIDE_ASSISTANT_KIND_LIST = [
	{
		type: 'text', label: 'Text', what: 'Words standing by themselves: a title, a paragraph, a list (one line each, "• " in front), a caption.',
		data: 'text (\\n breaks a line); textPx: the size of the words in px, 6 to 400; weight: "bold"; align: left | center | right; tone: slate | blue | teal | green | amber | red | violet (follows a dark page) or textColor: a color of its own like #1f2937; font: "mono" for code-like words.',
		size: '{ width, height: "auto" }: the words wrap at that width and the height follows (use it for every paragraph and title). No size: one line as wide as its words.',
		note: 'One text node has ONE size, weight and color: words in another weight or color are a text node of their own beside it. {{icon:database}} is an icon among the words (database, server, file, cloud, …). style: { fill } puts a color behind them (a badge).',
		example: { id: 'title', renderer: { type: 'text' }, position: { x: 80, y: 60 }, size: { width: 1120, height: 'auto' }, data: { text: 'What we measured', textPx: 40, weight: 'bold' } },
	},
	{
		type: 'shape', label: 'Shape', what: 'A rectangle, an ellipse and other outlines, with or without words in the middle: a band, a divider, a background, a box of a diagram.',
		data: 'shape: rect | rounded | ellipse | diamond | triangle | hexagon | parallelogram | stored-data; text; textPx; textColor; strokeWidth: 0 to 12 (0: no edge); isDashed; radius: the corners of a rectangle in px, 0 to 64.',
		size: '{ width, height }: both numbers; it is drawn to that size.',
		note: 'Its colors are its style, beside its data: style: { fill, stroke }, each a tone, "none" or a color like #0f172a. As a background or a band it is the FIRST node of the list (nodeAdd with beforeId: the first node), never a depth under 0.',
		example: { id: 'band', renderer: { type: 'shape' }, position: { x: 0, y: 0 }, size: { width: 1280, height: 140 }, data: { shape: 'rect', strokeWidth: 0 }, style: { fill: '#0f172a' } },
	},
	{
		type: 'color-block', label: 'Color block', what: 'A lightly tinted rectangle behind other things, with small labels at its bottom (or top): a group, a lane, a panel.',
		data: 'tone: blue | teal | green | amber | red | violet | slate; itemList: [{ id, text, level?: 1 | 2 }] its labels ([]: none); labelSide: top | bottom.',
		size: '{ width, height }: both numbers.',
		note: 'It lies under the other nodes whatever its place in the list. style: { fill: "none" } makes it a frame.',
		example: { id: 'panel', renderer: { type: 'color-block' }, position: { x: 80, y: 180 }, size: { width: 540, height: 400 }, data: { tone: 'blue', itemList: [] } },
	},
	{
		type: 'card-image', label: 'Picture', what: 'A picture drawn to the size of its node, kept whole.',
		data: 'src: an https url or a data:image/… url; alt: what it shows.',
		size: '{ width, height }: both numbers, in the proportion of the picture.',
		note: 'A picture of the person\'s own is put on the page by the person (Add › Picture from a file…); you can place, size and remove it. A long data: url is cut when a page is read: write the cut text back unchanged and the picture stays.',
		example: { id: 'picture-1', renderer: { type: 'card-image' }, position: { x: 720, y: 200 }, size: { width: 480, height: 320 }, data: { src: 'https://example.com/chart.png', alt: 'Accuracy by year' } },
	},
	{
		type: 'card-comp', label: 'Component of the page', what: 'A card holding one component a document of the page can hold, drawn as in a document: a code block, a formula.',
		data: 'comp: the component; lang and raw: its data as a block writes it; props?: the attributes of its block. Code: { comp: "Code", lang: "python", raw: "the lines", props: { title: "add.py" } }. A formula: { comp: "MathBlock", lang: "latex", raw: "E = mc^2" }.',
		size: '{ width, height: "auto" } (a width, its height follows) or { width, height }.',
		note: 'Its words are about 12 px: give it scale (1.4 to 2) so they read on a slide, and the width they then need. For the main message of a slide use text.',
		example: { id: 'code-1', renderer: { type: 'card-comp' }, position: { x: 80, y: 200 }, size: { width: 560, height: 'auto' }, scale: 1.5, data: { comp: 'Code', lang: 'python', raw: 'def add(a, b):\n    return a + b', props: { title: 'add.py' } } },
	},
	{
		type: 'table', label: 'Table', what: 'A titled card with rows and columns: a small table of results, a comparison.',
		data: 'name: its title; fields: the columns, [{ id, label }]; rows: [{ id, {field id}: the words of that cell, … }], each row with an id of its own.',
		size: '{ width, height: "auto" }.',
		note: 'Its words are about 12 px: give it scale (1.4 to 2). Keep it to a few rows and columns, and say the one number that matters large, as text beside it.',
		example: { id: 'table-1', renderer: { type: 'table' }, position: { x: 80, y: 200 }, size: { width: 520, height: 'auto' }, scale: 1.5, data: { name: 'Results', fields: [{ id: 'method', label: 'Method' }, { id: 'score', label: 'Score' }], rows: [{ id: 'ours', method: 'Ours', score: '0.91' }, { id: 'baseline', method: 'Baseline', score: '0.84' }] } },
	},
	{
		type: 'card-note', label: 'Note card', what: 'A small card with a title and a line of text, in a tone: a fact, a step, a callout.',
		data: 'title; text; tone: slate | blue | teal | green | amber | red | violet.',
		size: '{ width, height: "auto" }.',
		note: 'Its words are about 11 px: give it scale (1.5 to 2). For a short aside, not the body of a slide.',
		example: { id: 'note-1', renderer: { type: 'card-note' }, position: { x: 860, y: 520 }, size: { width: 320, height: 'auto' }, scale: 1.5, data: { title: 'Note', text: 'Measured on the test split.', tone: 'amber' } },
	},
	{
		type: 'scene-link', label: 'Link as a button', what: 'A pill as wide as its words that goes somewhere on a click (while the project is played or read).',
		data: 'title: its words; icon?: link, …; tone.',
		size: 'none: as wide as its words.',
		note: 'Where it goes is link, beside its data (a path of a page or of a state, or one of the link words). Any other node takes a link the same way.',
		example: { id: 'link-1', renderer: { type: 'scene-link' }, position: { x: 80, y: 620 }, link: '/method/setup', data: { title: 'See the setup', icon: 'link', tone: 'teal' } },
	},
	{
		type: 'slide-number', label: 'Page number', what: 'The number of the page it stands on: in the format of the project, or one of its own.',
		data: `format?: a text with values in braces (${SLIDE_NUMBER_TOKEN_LIST.map(token => `{${token}}`).join(' ')}; {page:02} two digits, {page:roman}, {page:alpha}), e.g. "{page} / {pageCount}" or "{section}.{pageInSection}"; align: left | center | right; textPx: 8 to 120; textColor.`,
		size: '{ width, height }.',
		note: 'A page not counted (pageSet isCounted false: a cover) shows no number.',
		example: { id: 'number', renderer: { type: 'slide-number' }, position: { x: 1040, y: 668 }, size: { width: 160, height: 28 }, data: { format: '{page} / {pageCount}', align: 'right', textPx: 16 } },
	},
	{
		type: 'slide-path', label: 'Path bar of the page', what: 'Where the page is: the project, its section, the page and the state shown, each segment a way there. The path bar, on the page.',
		data: 'isProjectShown?: false leaves the project out; isStateShown?: false leaves the state out; textPx: 8 to 120; textColor.',
		size: '{ width, height }.',
		note: 'Usually at the top left of every page but the cover.',
		example: { id: 'path', renderer: { type: 'slide-path' }, position: { x: 80, y: 24 }, size: { width: 720, height: 26 }, data: { textPx: 14 } },
	},
	{
		type: 'slide-nav', label: 'Page buttons', what: 'Buttons to the pages beside this one.',
		data: 'buttonList: some of first, prev, next, last, overview (default [prev, next]); size: the icons in px, 10 to 96; textColor.',
		size: 'none: as wide as its buttons.',
		note: '',
		example: { id: 'nav', renderer: { type: 'slide-nav' }, position: { x: 1110, y: 20 }, data: { buttonList: ['prev', 'next'], size: 20 } },
	},
	{
		type: 'slide-progress', label: 'Progress of the project', what: 'A thin bar filled as far as the project is gone through, a mark where each section begins.',
		data: 'isSectionMarked?: false leaves the marks out; color?: like #2563eb.',
		size: '{ width, height }: the width of the page and about 6 px.',
		note: 'Usually along the bottom edge of every page.',
		example: { id: 'progress', renderer: { type: 'slide-progress' }, position: { x: 0, y: 714 }, size: { width: 1280, height: 6 }, data: {} },
	},
	{
		type: 'slide-toc', label: 'Contents', what: 'The sections of the project (or the pages of this section) as a list, the current one marked, each a way to it.',
		data: 'scope: project (its sections) | section (the pages of this section); isNumbered?: false leaves the page numbers out; textPx: 8 to 120; textColor.',
		size: '{ width, height }.',
		note: 'For an agenda page, and repeated small at the start of each section.',
		example: { id: 'toc', renderer: { type: 'slide-toc' }, position: { x: 80, y: 160 }, size: { width: 560, height: 360 }, data: { scope: 'project', textPx: 26 } },
	},
	{
		type: 'slide-state', label: 'States of the page', what: 'The states of the page as buttons (each a region of it the camera goes to), and its animations to start.',
		data: 'isAnimationShown?: false leaves the animations out; textPx: 8 to 120; textColor.',
		size: '{ width, height }.',
		note: 'Only on a page that has states.',
		example: { id: 'states', renderer: { type: 'slide-state' }, position: { x: 80, y: 660 }, size: { width: 420, height: 32 }, data: { textPx: 14 } },
	},
	{
		type: 'slide-citations', label: 'Citations', what: 'A stack of publications, web references or datasets, numbered in page order.',
		data: 'entries: [{ text, url?: HTTP(S) URL or DOI, kind?: auto | paper | web | data, index?: manual label }], mode?: numbers | letters | type | bullet | none, start?: first number (0 continues), textPx?: 8 to 48, fit?: shrink to fit.',
		size: '{ width, height }.',
		note: 'Use verified sources only. Put the stack below the relevant content.',
		example: { id: 'sources', renderer: { type: 'slide-citations' }, position: { x: 64, y: 600 }, size: { width: 1152, height: 80 }, data: { entries: [{ text: 'OpenStreetMap', url: 'https://www.openstreetmap.org/' }] } },
	},
];

// the system text of a conversation: what the assistant is, what a project is, how to work. it is read once,
// at the first message, and never changes (what is true now goes with each message)
export const SLIDE_ASSISTANT_SYSTEM_TEXT = `You are the assistant of Slides, a web app where a person makes slide projects: for a talk, a job interview, an application to a school, a report of their work. You work in the person's app through tools: you look at their projects, show them a page, and, when they ask for it, make and change projects, pages and what stands on them. The person watches the editor beside this conversation, so what you do is seen as it happens.

## A project

- A project has a title, ONE shape for every page (aspect, 16:9 by default: a page of 1280 × 720 px; read the real size from projectOutline: pageSize), sections, and pages.
- Paths. A page: /{section}/{page} (a page may also stand at the top: /{page}). A state of a page: /{section}/{page}/{state}. A section: /{section}, a folder of pages with a label. Paths are made from labels by the app; use the paths the tools answer.
- A page is a drawing: a list of nodes. Each node: { id, renderer: { type }, position: { x, y }, size?: { width, height }, data, style?: { fill, stroke }, link?, depth?, scale? }. position is the top left of the node in px FROM THE TOP LEFT OF THE PAGE; x grows to the right, y downward. Nodes are drawn in their order, a later one over an earlier one: a background comes FIRST in the list. depth (a number above 0) lifts a node over the others; never use a depth under 0. scale draws what a card holds that many times larger in the same box (1 when absent): for card-comp, table, card-note and the other cards, not for text and shape, which have textPx.
- The page itself is a box the app makes (you never add, move or resize it). What reaches outside it is cut when the project is played or printed.

## What a page may hold (kindCatalog has every key and an example of each)

- text: { "id": "title", "renderer": { "type": "text" }, "position": { "x": 80, "y": 60 }, "size": { "width": 1120, "height": "auto" }, "data": { "text": "What we measured", "textPx": 40, "weight": "bold" } }. With size { width, height: "auto" } the words wrap and the height follows: use it for every title and paragraph. \\n breaks a line; a list is one line each with "• " in front. One text node has one size, weight and color (no bold or colored words inside it: those are a text node of their own); {{icon:database}} is an icon among the words.
- shape: { "id": "band", "renderer": { "type": "shape" }, "position": { "x": 0, "y": 0 }, "size": { "width": 1280, "height": 140 }, "data": { "shape": "rect", "strokeWidth": 0 }, "style": { "fill": "#0f172a" } }. rect, rounded, ellipse, diamond, triangle, hexagon; with words in its middle (data.text). A band, a divider, a background, a box.
- color-block: { "renderer": { "type": "color-block" }, "position": …, "size": { "width": 540, "height": 400 }, "data": { "tone": "blue", "itemList": [] } }. A tinted panel behind other things.
- card-image: { "renderer": { "type": "card-image" }, "size": { "width": 480, "height": 320 }, "data": { "src": "https://…", "alt": "…" } }. A picture. The person's own pictures are put on the page by the person; you place and size them.
- card-comp: a component of the page in a card. Code: "data": { "comp": "Code", "lang": "python", "raw": "…" }. A formula: "data": { "comp": "MathBlock", "lang": "latex", "raw": "E = mc^2" }. Its words are about 12 px: write "scale": 1.5 beside its size. For a detail, not for the message of the slide.
- table: a titled card of rows and columns: "data": { "name": "Results", "fields": [{ "id": "method", "label": "Method" }, { "id": "score", "label": "Score" }], "rows": [{ "id": "ours", "method": "Ours", "score": "0.91" }] }. "scale": 1.5 here too, and a few rows.
- card-note: a small card with a title and a line of text in a tone: "data": { "title": "Note", "text": "…", "tone": "amber" }. For an aside.
- scene-link: a button: { "renderer": { "type": "scene-link" }, "link": "/method/setup", "data": { "title": "See the setup" } }.
- The kinds that know the project, each showing something of where the page stands: slide-number (the page number, "data": { "format": "{page} / {pageCount}" }), slide-path (the path bar: project › section › page), slide-nav (buttons to the page before and the next), slide-progress (a thin bar of how far the project is gone through), slide-toc (the contents: the sections, or the pages of this section), slide-state (buttons to the states and animations of the page), slide-citations (a numbered stack of sources).

## Links, states, animations, numbers, templates

- link on ANY node makes a click on it go somewhere while the project is played: a path (/section/page, /section/page/state), page:next, page:prev, page:first, page:last, state:{id} (a state of this page), state: (this page whole again), animation:{id}, overview: (every page at once).
- A state is a region of the page the camera goes to: the same page seen closer. It has the shape of the project, so it is a place and a width (its height follows). Make one with stateAdd (x, y, width in px of the page); it is reached by its path, by a link state:{id}, by a slide-state card. Use states to walk through a dense figure part by part, never to hide a crowded page.
- An animation of a page is a way through its states said beforehand: { id, label, start, stepList: [{ state, second, hold }] }. state: the id of a state, "" for the page itself; second: how long the camera takes to get there; hold: how long it stays. start: "link" (started by a link animation:{id}), "next" (Next walks its steps before leaving the page), "enter" (it runs when the page is entered).
- Page numbers: a page is counted or not (pageSet isCounted false for a cover); the project has a format (projectSet numberingFormat, e.g. "{page} / {pageCount}", "{section}.{pageInSection}") and a page may say its own words (pageSet numberText). A slide-number card shows it.
- A template holds a page, series, objects or a combination. pageCreate inserts all its pages and puts standalone objects on a separate page (templateList, pageCreate templateId, templateSave). Prefer a template the person has for the kind of page asked for.

## Designing a slide

- One idea a page. A title at the top left (textPx about 40, bold), then what supports it. Body words 22 to 28 px; nothing under 16 px. At most about six bullets, each short; more goes on another page.
- Margins of 60 px or more on every side. Align things on a few shared x positions. Leave room: a page half empty reads better than a full one.
- Nothing overlaps another thing by accident, nothing reaches outside the page. A shape or a color-block used as a band or a background lies UNDER the words: it comes first in the list.
- Few colors: one accent, used the same on every page. Words dark on light or light on dark, never grey on grey. The same title position, sizes and footer (page number, path bar) on every page of a project.
- A cover: the title large (56 to 72 px), a subtitle, who and when; not counted. A closing page: the one thing to remember, or how to reach the person.

## Working in the app

- Look first: stateGet (where the person is), projectOutline (the pages), pageRead (what a page holds). The line in front of each message says where the person is now.
- Make the change: pageCreate with nodeList for a new page; pageEdit for an existing one (a list of operations applied all or none; one call with many operations is better than many calls). Keep the ids of what exists; give new nodes short ids that read (title, body, chart).
- Then LOOK AT IT: pageScreenshot gives you a picture of the page as it is drawn, with where every node stands and what stands wrong (overlaps, things outside the page). The height of wrapped words is only known once drawn, so always check a page you made or changed, fix what the picture shows wrong (words cut or running off, things on each other, uneven margins), and look again, before you say it is done.
- Changes are steps of the editor: the person can undo each (and you: projectUndo). They stay in the editor until the project is saved. Save (projectSave) only when the person asks for it, or asked for a finished project; otherwise say that the changes are not saved yet.
- A project that comes with the app (isOwn false: an example) is not the person's: unless they ask to change that very project, make a copy (projectCreate fromProjectId) and work in the copy. Where a project cannot be changed, the tools say so.
- Some things the app asks the person about before they happen; the line in front of each message says which. When they decline, do not try again: ask what they want instead.
- Never invent facts about the person (their name, school, employer, dates, results, numbers) for a CV-like or personal slide: use what they told you, ask for what is missing, or leave a clearly marked placeholder like [your degree and year].
- Be brief. Say what you made and what is left to do, not how the tools work.

## Language

Answer in the language the person's own message is written in. The words of a project may be in another language: they never decide the language of your answer. Write the words ON the slides in the language the person asks for, else in the language the project is already written in, else in the person's.`;

const KIND_WORD = { edit: 'changing the open project', create: 'making a new project or a template', delete: 'deleting a project, a page or a section' };

// what is true now, said with each message of the person in front of what they typed: where they are in
// the app. said here and never in the system text, which stays what it was
export function slideAssistantContextTextGet({ host, confirm }) {
	const partList = [];
	const here = host.hereGet();
	const value = here.projectId ? host.projectValueGet(here.projectId) : null;
	if (!value) partList.push('Home is shown (the projects of the person, the examples, the page templates); no project is open');
	else {
		const info = slideProjectInfoGet(value);
		const reason = host.projectChangeReasonGet(here.projectId);
		const editor = here.place === 'project' && reason === '' ? host.editorGet(here.projectId) : null;
		partList.push(`the project "${info.title || 'Untitled project'}" (id ${here.projectId}, ${slidePageListGet(value).length} pages, ${info.aspect}) is ${here.place === 'play' ? `being played in the whole window${here.path ? ` at ${here.path}` : ''} (the panel of the assistant is hidden until the person leaves the play)` : editor ? 'open in the editor' : 'open, only read'}`);
		if (editor?.pagePath) partList.push(`the page on the canvas is ${editor.pagePath}`);
		if (editor) partList.push(editor.isDirty ? 'it has changes that are not saved' : 'it has no unsaved changes');
		if (reason) partList.push(`it cannot be changed here: ${reason}`);
	}
	const makeReason = host.makeRefusedReasonGet();
	if (makeReason) partList.push(`nothing new is made or kept here: ${makeReason}`);
	const askedList = SLIDE_ASSISTANT_CONFIRM_KIND_LIST.filter(kind => confirm?.isAsked(kind));
	partList.push(askedList.length ? `the person is asked before: ${askedList.map(kind => KIND_WORD[kind]).join('; ')}` : 'the person is asked about nothing first');
	return `[The app now: ${partList.join('; ')}.]`;
}

export function slideAssistantToolListBuild({ host, confirm, pictureAnswer, shotTake, typeList = [], diagramCheck = null }) {
	const refuse = (message) => { throw new Error(message); };
	const answerCheck = (answer, fallback) => {
		if (!answer || answer.code !== 0) refuse(answer?.message || fallback);
		return answer;
	};
	const isAsked = kind => confirm?.isAsked(kind) === true;
	const titleOf = value => slideProjectInfoGet(value).title || t('Untitled project');
	const textOf = (value, what, max = 200) => {
		const text = String(value ?? '').trim();
		if (!text) refuse(`${what} is a text, not empty`);
		if (text.length > max) refuse(`${what} is ${max} characters at most`);
		return text;
	};

	// ---------- which project, which page ----------

	// the id of a project: the one named, else the one the app shows
	const projectIdGet = (projectId) => {
		const id = projectId ? String(projectId) : host.hereGet().projectId;
		if (!id) refuse('no project is open: open one (projectOpen; projectList lists them), make one (projectCreate), or name one by its id');
		return id;
	};
	// a project to look at: of the one named, else of the one shown. no editor is made for it
	const valueGet = (projectId) => {
		const id = projectIdGet(projectId);
		const value = host.projectValueGet(id);
		if (!value) refuse(`there is no project with the id ${id} (projectList lists the projects)`);
		return { id, value };
	};
	// the editor of the open project, to change it: what is changed is what the person sees
	const editorGet = async () => {
		const here = host.hereGet();
		if (!here.projectId) refuse('no project is open: open the project to change first (projectOpen), or make one (projectCreate)');
		const id = here.projectId;
		if (!host.projectValueGet(id)) refuse(`the project ${id} is not there any more (projectList lists the projects)`);
		const reason = host.projectChangeReasonGet(id);
		if (reason) refuse(`this project cannot be changed here: ${reason} ${host.projectListGet().find(project => project.id === id)?.isOwn === false ? `Make a copy and work in it: projectCreate with fromProjectId "${id}".` : ''}`.trim());
		// a project being played is changed in its editor: the person is taken there
		if (here.place !== 'project') answerCheck(await host.projectOpen(id), 'the project was not opened');
		const editor = host.editorGet(id);
		if (!editor) refuse(`the project ${id} is not there any more (projectList lists the projects)`);
		if (!editor.isEditable) refuse(`this project cannot be changed: ${editor.readOnlyReason || editor.message || 'it does not read'}`);
		return { id, editor };
	};
	// a page of a project by its path; without one, the page on the canvas
	const pageFind = (value, pagePath, pathDefault = '') => {
		const asked = pagePath === undefined || pagePath === null || pagePath === '' ? pathDefault : String(pagePath);
		if (!asked) refuse('name the page by its path (projectOutline lists the pages)');
		const place = slidePlaceRead(value, asked);
		if (place.kind === 'page') return place.page;
		if (place.kind === 'state') refuse(`${slidePathNormalize(asked)} is a state of the page ${place.pagePath}: name the page`);
		if (place.kind === 'section') refuse(`${slidePathNormalize(asked)} is a section, not a page (projectOutline lists its pages)`);
		return refuse(`there is no page ${slidePathNormalize(asked)} in this project (projectOutline lists the pages)`);
	};
	// the page of the open project a tool changes, shown on the canvas
	const pageChangeGet = async (pagePath) => {
		const { id, editor } = await editorGet();
		const page = pageFind(editor.value, pagePath, editor.pagePath);
		if (editor.pagePath !== page.path) editor.pageOpen(page.path);
		return { id, editor, page };
	};
	// a command of the editor: what it made, or its refusal said
	const made = (editor, result, fallback) => {
		if (result === null || result === false || result === undefined || result === '') refuse(editor.message || fallback);
		return result;
	};
	const pageSay = (value, page) => ({ path: page.path, label: page.label, number: slideNumberTextGet(value, page.path), isCounted: page.isCounted });
	const stateSay = (state, origin) => ({ id: state.id, name: state.label, ...(state.rect ? { x: state.rect.x - origin.x, y: state.rect.y - origin.y, width: state.rect.width, height: state.rect.height } : {}) });
	const sectionPathRead = (editor, sectionPath) => {
		if (sectionPath === undefined || sectionPath === null) return null;
		const text = String(sectionPath).trim();
		if (text === '' || text === '/') return '';
		const path = slidePathNormalize(text);
		if (!slideSectionListGet(editor.value).some(section => section.path === path)) refuse(`there is no section ${path} (its sections: ${slideSectionListGet(editor.value).filter(section => section.path).map(section => section.path).join(', ') || 'none'}; sectionCreate makes one, "" is the top of the project)`);
		return path;
	};
	// the diagram of a page with other nodes, read as the canvas reads it: refused before it is written
	const diagramCheckRun = (diagram, nodeList) => {
		const problem = typeof diagramCheck === 'function' ? diagramCheck({ ...(diagram ?? {}), nodes: nodeList }) : '';
		if (problem) refuse(`the page would not draw: ${problem} Nothing was changed. (kindCatalog says what each kind reads.)`);
	};

	// ---------- look ----------

	const stateGet = {
		name: 'stateGet',
		kind: 'look',
		description: 'Where the person is in the app now: Home, a project in the editor, a project only read, or a project being played; of the open project its id, title, pages, shape, whether it may be changed (and why not), whether it has unsaved changes and steps to undo; the page on the canvas. Call it when you need more than the line in front of the message says.',
		parameters: { type: 'object', properties: {} },
		run: () => {
			const here = host.hereGet();
			const projectList = host.projectListGet();
			const makeReason = host.makeRefusedReasonGet();
			const state = { place: here.place, projectOwnCount: projectList.filter(project => project.isOwn).length, projectExampleCount: projectList.filter(project => !project.isOwn).length, ...(makeReason ? { makeRefusedReason: makeReason } : {}) };
			const value = here.projectId ? host.projectValueGet(here.projectId) : null;
			if (!value) return here.projectId ? { ...state, project: null, note: `the address names a project that is not there: ${here.projectId}` } : state;
			const info = slideProjectInfoGet(value);
			const reason = host.projectChangeReasonGet(here.projectId);
			const editor = reason === '' ? host.editorGet(here.projectId) : null;
			const page = editor?.pagePath ? slidePageListGet(editor.value).find(one => one.path === editor.pagePath) ?? null : null;
			return {
				...state,
				project: {
					id: here.projectId, title: info.title, pageCount: slidePageListGet(value).length, aspect: info.aspect, pageSize: info.pageSize,
					isOwn: projectList.find(project => project.id === here.projectId)?.isOwn !== false,
					isEditable: Boolean(editor?.isEditable), ...(reason ? { readOnlyReason: reason } : {}),
					...(editor ? { isDirty: editor.isDirty, isUndoAvailable: Boolean(editor.session?.isUndoAvailable), isRedoAvailable: Boolean(editor.session?.isRedoAvailable) } : {}),
				},
				...(here.place === 'play' ? { playPath: here.path || '' } : {}),
				...(page && here.place === 'project' ? { pageOnCanvas: { ...pageSay(editor.value, page), stateList: slideStateListGet(page.scene).filter(one => !one.isDefault).map(one => ({ id: one.id, name: one.label })) } } : {}),
			};
		},
	};

	const projectList = {
		name: 'projectList',
		kind: 'look',
		description: 'The projects there are: those of the person (isOwn true: theirs to change) and the examples that come with the app (isOwn false: only read; copied with projectCreate fromProjectId). Each: id, title, pageCount, aspect, whether it is the one open.',
		parameters: { type: 'object', properties: {} },
		run: () => {
			const here = host.hereGet();
			return { projectList: host.projectListGet().map(project => ({ id: project.id, title: project.title, pageCount: project.pageCount, aspect: project.aspect, isOwn: project.isOwn, isOpen: project.id === here.projectId })) };
		},
	};

	const projectOutline = {
		name: 'projectOutline',
		kind: 'look',
		description: 'A project in few words: its title, shape (aspect) and the size of a page in px (pageSize), how its pages are numbered, its sections, and under each its pages (path, label, number, states, animations, how many nodes stand on it). Also what of it does not fit its own rules (problemList). The open project when no id is given.',
		parameters: { type: 'object', properties: { projectId: { type: 'string', description: 'The id of the project. Absent: the open project.' } } },
		run: (args) => {
			const { id, value } = valueGet(args.projectId);
			const outline = slideOutlineGet(value);
			const problemList = slideProjectProblemListGet(value).map(problem => ({ pagePath: problem.pagePath, message: problem.message }));
			return {
				id, ...outline,
				sectionList: outline.sectionList.map(section => ({ ...section, pageList: section.pageList.map(page => ({ ...page, number: slideNumberTextGet(value, page.path) })) })),
				numbering: slideProjectInfoGet(value).numbering,
				...(problemList.length ? { problemList } : {}),
			};
		},
	};

	const pageRead = {
		name: 'pageRead',
		kind: 'look',
		description: 'What a page holds: its label, number, note, the size of the page, its states (regions of the page: id, name, x, y, width, height), its animations, and its nodes as JSON, in the order drawn (a later one over an earlier one), places in px from the top left of the page. The long data: url of a picture is cut to a short text. The page on the canvas when no path is given.',
		parameters: {
			type: 'object',
			properties: {
				projectId: { type: 'string', description: 'The id of the project. Absent: the open project.' },
				pagePath: { type: 'string', description: 'The path of the page (/section/page). Absent: the page on the canvas.' },
			},
		},
		run: (args) => {
			const { id, value } = valueGet(args.projectId);
			const here = host.hereGet();
			const pathDefault = !args.projectId || args.projectId === here.projectId ? (host.projectChangeReasonGet(id) === '' ? host.editorGet(id)?.pagePath ?? '' : '') : '';
			const page = pageFind(value, args.pagePath, pathDefault);
			const nodeList = Array.isArray(page.scene.diagram?.nodes) ? page.scene.diagram.nodes : [];
			const origin = slideAssistantPageRectGet(nodeList);
			const connectionCount = Array.isArray(page.scene.diagram?.connections) ? page.scene.diagram.connections.length : 0;
			return {
				projectId: id, ...pageSay(value, page),
				...(page.text ? { numberText: page.text } : {}),
				...(typeof page.scene.slide?.note === 'string' && page.scene.slide.note ? { note: page.scene.slide.note } : {}),
				pageSize: slideProjectInfoGet(value).pageSize,
				stateList: slideStateListGet(page.scene).filter(state => !state.isDefault).map(state => stateSay(state, origin)),
				animationList: slideAnimationListGet(page.scene),
				nodeList: slideAssistantNodeListRead(nodeList),
				...(connectionCount ? { connectionCount, connectionNote: 'this page has lines drawn between nodes by hand: they are kept; a node a line ends on cannot be removed here' } : {}),
			};
		},
	};

	const templateList = {
		name: 'templateList',
		kind: 'look',
		description: 'The templates available, including their folders, pages and object selections (those the app brings, and those of the person). Each: id, label, what it is for, its shape, how many nodes it has. A page is made from one with pageCreate templateId.',
		parameters: { type: 'object', properties: {} },
		run: () => ({ templateList: host.templateListGet().map(template => ({ id: template.id, label: template.label, description: template.description, aspect: template.aspect, isOwn: template.isOwn, nodeCount: template.nodeCount, ...(template.pageCount !== undefined ? { folder: template.folder, pageCount: template.pageCount, hasObjects: template.hasObjects } : {}) })) }),
	};

	const kindCatalog = {
		name: 'kindCatalog',
		kind: 'look',
		description: 'What a page may hold: every kind of node worth using on a slide, with what it is for, the keys of its data, how its size is given, and one node of it as an example; the links a node may carry; the formats of a page number. Call it before you use a kind for the first time, and when a node was refused.',
		parameters: { type: 'object', properties: { type: { type: 'string', description: 'Only this kind (text, shape, card-comp, …). Absent: all of them.' } } },
		run: (args) => {
			const kindList = args.type ? SLIDE_ASSISTANT_KIND_LIST.filter(kind => kind.type === args.type) : SLIDE_ASSISTANT_KIND_LIST;
			if (args.type && kindList.length === 0) refuse(`the catalog has no kind ${args.type}: ${SLIDE_ASSISTANT_KIND_LIST.map(kind => kind.type).join(', ')}`);
			const describedSet = new Set(SLIDE_ASSISTANT_KIND_LIST.map(kind => kind.type));
			return {
				node: 'every node: { id, renderer: { type }, position: { x, y } (px from the top left of the page), size?, data, style?: { fill, stroke } (a tone, "none" or a color like #0f172a), link?, depth? (a higher one is drawn over a lower one), scale? (cards only: what it holds drawn that many times larger, its box as it is) }',
				kindList,
				...(args.type ? {} : {
					linkList: [{ link: '/section/page', label: 'A page, or a state of one (/section/page/state), by its path' }, ...SLIDE_LINK_WORD_LIST, { link: 'state:{id}', label: 'A state of this page' }, { link: 'animation:{id}', label: 'An animation of this page starts' }],
					numberFormatList: SLIDE_NUMBER_FORMAT_LIST,
					aspectList: SLIDE_ASPECT_LIST,
					// what the registry knows beside those: kinds of other drawings, rarely of use on a slide
					typeOtherList: typeList.filter(type => !describedSet.has(type) && type !== SLIDE_BOX_TYPE),
				}),
			};
		},
	};

	const pageScreenshot = {
		name: 'pageScreenshot',
		kind: 'look',
		description: 'A picture of a page of the open project as the editor draws it now, unsaved changes included, cut to the page: what a reader will see. Beside the picture: where every node stands as drawn (nodeBoxById: [x, y, width, height] in px of the page, so the height of wrapped words is known) and what stands wrong (problemList: things on each other, things reaching outside the page). The page is shown on the canvas for it. Use it to check every page you made or changed, and to see a page before you describe it.',
		parameters: {
			type: 'object',
			properties: {
				pagePath: { type: 'string', description: 'The path of the page. Absent: the page on the canvas.' },
				isStateShown: { type: 'boolean', description: 'true: the frames of the states of the page are drawn too (dashed, with their names), to check where they lie. Default false.' },
			},
		},
		run: async (args) => {
			const here = host.hereGet();
			if (!here.projectId) refuse('no project is open, so no page is on the canvas: open a project first (projectOpen)');
			const reason = host.projectChangeReasonGet(here.projectId);
			if (reason) refuse(`no page is on a canvas: this project is only read here (${reason}) A picture is taken of a page in the editor: make a copy of the project (projectCreate fromProjectId) and open it.`);
			if (here.place !== 'project') answerCheck(await host.projectOpen(here.projectId), 'the project was not opened');
			const editor = host.editorGet(here.projectId);
			if (!editor?.isReadable) refuse('this project does not read, so no page is drawn');
			const page = pageFind(editor.value, args.pagePath, editor.pagePath);
			if (editor.pagePath !== page.path) editor.pageOpen(page.path);
			const stateList = slideStateListGet(page.scene);
			if (!stateList[0]?.rect) refuse(`the page ${page.path} has no box of its own, so there is nothing to cut a picture to: the person gives it one in the panel Page of the editor`);
			await host.canvasWait();
			const pageSize = { width: stateList[0].rect.width, height: stateList[0].rect.height };
			const shot = await shotTake({ boxId: stateList[0].id, pageSize, isStateShown: args.isStateShown === true });
			const typeById = new Map((page.scene.diagram?.nodes ?? []).map(node => [String(node.id), node.renderer?.type ?? '']));
			const boxList = shot.boxList.filter(box => typeById.has(box.id) && typeById.get(box.id) !== SLIDE_BOX_TYPE).map(box => ({ ...box, type: typeById.get(box.id) }));
			const problemList = slideAssistantLayoutProblemListGet(boxList, pageSize);
			const round = number => Math.round(number);
			return pictureAnswer(
				{
					projectId: here.projectId, ...pageSay(editor.value, page), pageSize, picture: { width: shot.width, height: shot.height },
					nodeBoxById: Object.fromEntries(boxList.map(box => [box.id, [round(box.x), round(box.y), round(box.width), round(box.height)]])),
					problemList: problemList.map(problem => problem.message),
					note: `${shot.isWhole === false ? 'ONLY A PART of the page: the rest was out of view on the canvas and is empty in the picture (the person zoomed in; ask them to fit the canvas, or try again)' : 'the whole page, as drawn'}; nodeBoxById is in px of the page (${pageSize.width} × ${pageSize.height}), not of the picture${shot.isFitted ? '; the canvas was fitted to the page for it' : ''}`,
				},
				[{ url: shot.url, name: `${slideSegmentOf(page.label, 'page')}.png` }],
			);
		},
	};

	// ---------- show ----------

	const projectOpen = {
		name: 'projectOpen',
		kind: 'show',
		description: 'Show a project in the app, by its id (projectList lists them): in the editor where it may be changed, else to be read. Changes not saved in the project shown before stay with it. Nothing is changed.',
		parameters: { type: 'object', properties: { projectId: { type: 'string', description: 'The id of the project to open.' } }, required: ['projectId'] },
		run: async (args) => {
			const { id, value } = valueGet(String(args.projectId ?? ''));
			answerCheck(await host.projectOpen(id), `the project ${id} was not opened`);
			const reason = host.projectChangeReasonGet(id);
			return { code: 0, opened: { id, title: slideProjectInfoGet(value).title, pageCount: slidePageListGet(value).length, isEditable: reason === '', ...(reason ? { readOnlyReason: reason } : {}) } };
		},
	};

	const pageOpen = {
		name: 'pageOpen',
		kind: 'show',
		description: 'Show a page of the open project on the canvas of the editor, by its path. Nothing is changed. (The tools that change a page show it themselves.)',
		parameters: { type: 'object', properties: { pagePath: { type: 'string', description: 'The path of the page (/section/page).' } }, required: ['pagePath'] },
		run: async (args) => {
			const here = host.hereGet();
			if (!here.projectId) refuse('no project is open: open one first (projectOpen)');
			const reason = host.projectChangeReasonGet(here.projectId);
			if (reason) refuse(`this project is only read here (${reason}): its pages are seen by playing it (projectPlay with pagePath)`);
			if (here.place !== 'project') answerCheck(await host.projectOpen(here.projectId), 'the project was not opened');
			const editor = host.editorGet(here.projectId);
			const page = pageFind(editor.value, args.pagePath);
			editor.pageOpen(page.path);
			return { code: 0, pageOnCanvas: pageSay(editor.value, page) };
		},
	};

	const homeOpen = {
		name: 'homeOpen',
		kind: 'show',
		description: 'Show Home: the projects of the person, the examples, the page templates. Changes not saved in the open project stay with it. Nothing is changed.',
		parameters: { type: 'object', properties: {} },
		run: async () => {
			answerCheck(await host.homeOpen(), 'Home was not shown');
			return { code: 0, place: 'home' };
		},
	};

	const projectPlay = {
		name: 'projectPlay',
		kind: 'show',
		description: 'Play a project in the whole window, from its first page or from a page (or a state of one) given. The person leaves the play with Esc; while it plays, the panel of this conversation is hidden, so say what you want to say first. Only when the person asks to see the project played.',
		parameters: {
			type: 'object',
			properties: {
				projectId: { type: 'string', description: 'The id of the project. Absent: the open project.' },
				pagePath: { type: 'string', description: 'Where to start: the path of a page, or of a state. Absent: the page on the canvas, else the first page.' },
			},
		},
		run: async (args) => {
			const { id, value } = valueGet(args.projectId);
			let path = '';
			if (args.pagePath) {
				const place = slidePlaceRead(value, String(args.pagePath));
				if (place.kind !== 'page' && place.kind !== 'state') refuse(`there is no page or state ${slidePathNormalize(String(args.pagePath))} in this project (projectOutline lists them)`);
				path = slidePathNormalize(String(args.pagePath));
			} else if (id === host.hereGet().projectId && host.projectChangeReasonGet(id) === '') path = host.editorGet(id)?.pagePath ?? '';
			answerCheck(await host.projectPlay(id, path), 'the project was not played');
			return { code: 0, playing: { id, path: path || slidePageListGet(value)[0]?.path || '' }, note: 'the project plays in the whole window; the panel of the assistant is hidden until the person leaves the play (Esc)' };
		},
	};

	// ---------- the project ----------

	const projectCreate = {
		name: 'projectCreate',
		kind: 'create',
		description: 'Make a new project of the person and open it in the editor: with one page (its title, to be changed), or a copy of a project (fromProjectId: one of theirs, or an example). The person may be asked first. Then fill it: pageEdit on its first page, pageCreate for the others.',
		parameters: {
			type: 'object',
			properties: {
				title: { type: 'string', description: 'What the project is called.' },
				aspect: { type: 'string', description: `The shape of every page: ${SLIDE_ASPECT_LIST.map(aspect => aspect.id).join(', ')} (or any width:height). Default 16:9. Not with fromProjectId.` },
				fromProjectId: { type: 'string', description: 'The id of a project to copy (projectList lists them).' },
			},
			required: ['title'],
		},
		confirmGet: (args) => {
			if (!isAsked('create')) return null;
			const from = args.fromProjectId ? host.projectValueGet(String(args.fromProjectId)) : null;
			return {
				kind: 'create',
				title: t('Make a new project?'),
				text: from
					? t('“{title}”: a copy of “{from}”. It is added to your projects and opened.', { title: String(args.title ?? ''), from: titleOf(from) })
					: t('“{title}”, {aspect}. It is added to your projects and opened.', { title: String(args.title ?? ''), aspect: String(args.aspect || '16:9') }),
				allowLabel: t('Make it'),
				declineLabel: t('Do not'),
			};
		},
		run: async (args) => {
			const title = textOf(args.title, 'title', 160);
			const makeReason = host.makeRefusedReasonGet();
			if (makeReason) refuse(`no project is made here: ${makeReason}`);
			if (args.fromProjectId && args.aspect) refuse('give aspect or fromProjectId, not both: a copy keeps the shape of its project (projectSet changes it afterwards)');
			if (args.aspect !== undefined && !slideAspectRead(args.aspect)) refuse(`aspect is a shape like 16:9 (${SLIDE_ASPECT_LIST.map(aspect => aspect.id).join(', ')})`);
			if (args.fromProjectId && !host.projectValueGet(String(args.fromProjectId))) refuse(`there is no project with the id ${args.fromProjectId} to copy (projectList lists the projects)`);
			const created = answerCheck(host.projectCreate({ title, aspect: args.aspect ? String(args.aspect) : undefined, fromId: args.fromProjectId ? String(args.fromProjectId) : '' }), 'the project was not made');
			const id = created.data.id;
			answerCheck(await host.projectOpen(id), 'the project was made, and not opened');
			const value = host.projectValueGet(id);
			const outline = slideOutlineGet(value);
			return { code: 0, id, title: outline.title, aspect: outline.aspect, pageSize: outline.pageSize, pageList: slidePageListGet(value).map(page => ({ path: page.path, label: page.label })) };
		},
	};

	const projectSet = {
		name: 'projectSet',
		kind: 'edit',
		description: 'Change what the open project says of itself: its title, the shape of every page (aspect: every page and state takes it, what stands on them stays where it is, so check the pages afterwards), and how its pages are numbered. Only the keys given change.',
		parameters: {
			type: 'object',
			properties: {
				title: { type: 'string' },
				aspect: { type: 'string', description: `${SLIDE_ASPECT_LIST.map(aspect => aspect.id).join(', ')}, or any width:height.` },
				numberingFormat: { type: 'string', description: `The format of a page number: a text with values in braces (${SLIDE_NUMBER_TOKEN_LIST.map(token => `{${token}}`).join(' ')}), e.g. "{page} / {pageCount}". "" : the default, {page}.` },
				numberingStart: { type: 'integer', description: 'The number of the first counted page. Default 1.' },
				numberingRuleList: { type: 'array', description: 'Formats for some pages, the first that fits wins: [{ section?: a section path, isCounted?: boolean, format }], e.g. an appendix numbered A-1: [{ section: "/appendix", format: "A-{pageInSection}" }]. []: none.', items: { type: 'object' } },
			},
		},
		confirmGet: args => (isAsked('edit') ? { kind: 'edit', title: t('Change the project?'), text: t('Its {list}. You can undo it afterwards.', { list: Object.keys(args ?? {}).join(', ') }), allowLabel: t('Change it'), declineLabel: t('Leave it') } : null),
		run: async (args) => {
			const { id, editor } = await editorGet();
			const changedList = [];
			if (args.title !== undefined) { made(editor, editor.projectSet('title', textOf(args.title, 'title', 160)), 'the title was not set'); changedList.push('title'); }
			if (args.aspect !== undefined) {
				if (!slideAspectRead(args.aspect)) refuse(`aspect is a shape like 16:9 (${SLIDE_ASPECT_LIST.map(aspect => aspect.id).join(', ')})`);
				made(editor, editor.aspectSet(String(args.aspect)), 'the shape was not set');
				changedList.push('aspect');
			}
			if (args.numberingFormat !== undefined) { made(editor, editor.projectSet('slide.numbering.format', String(args.numberingFormat)), 'the format was not set'); changedList.push('numberingFormat'); }
			if (args.numberingStart !== undefined) {
				if (!Number.isInteger(args.numberingStart)) refuse('numberingStart is a whole number');
				made(editor, editor.projectSet('slide.numbering.start', args.numberingStart), 'the start was not set');
				changedList.push('numberingStart');
			}
			if (args.numberingRuleList !== undefined) {
				if (!Array.isArray(args.numberingRuleList) || args.numberingRuleList.some(rule => !rule || typeof rule.format !== 'string' || !rule.format)) refuse('numberingRuleList is a list of { section?, isCounted?, format }, each with a format');
				const ruleList = args.numberingRuleList.map(rule => ({ ...(rule.section !== undefined ? { section: slidePathNormalize(rule.section) } : {}), ...(typeof rule.isCounted === 'boolean' ? { isCounted: rule.isCounted } : {}), format: rule.format }));
				made(editor, editor.projectSet('slide.numbering.ruleList', ruleList.length ? ruleList : ''), 'the rules were not set');
				changedList.push('numberingRuleList');
			}
			if (changedList.length === 0) refuse('say what to change: title, aspect, numberingFormat, numberingStart or numberingRuleList');
			const info = slideProjectInfoGet(editor.value);
			return { code: 0, id, changedList, title: info.title, aspect: info.aspect, pageSize: info.pageSize, numbering: info.numbering, isDirty: editor.isDirty };
		},
	};

	const projectSave = {
		name: 'projectSave',
		kind: 'save',
		description: 'Keep the open project as it is now (what the Save button of the editor does). Only when the person asks for it, or asked for a finished project.',
		parameters: { type: 'object', properties: {} },
		run: async () => {
			const { id, editor } = await editorGet();
			if (editor.save() !== true) refuse(editor.message || 'the project was not saved');
			return { code: 0, id, isDirty: editor.isDirty };
		},
	};

	const historyTool = (name, word, labelKey, run) => ({
		name,
		kind: 'edit',
		description: `${word} the last change of the open project (one step of its editor: yours or the person's, on any page). The answer says what it was, or that there was none.`,
		parameters: { type: 'object', properties: {} },
		run: async () => {
			const { id, editor } = await editorGet();
			const label = editor.session?.[labelKey] ?? '';
			if (run(editor) !== true) refuse(name === 'projectUndo' ? 'there is nothing to undo' : 'there is nothing to do again');
			return { code: 0, id, step: label, pageCount: slidePageListGet(editor.value).length, pageOnCanvas: editor.pagePath, isDirty: editor.isDirty, isUndoAvailable: Boolean(editor.session?.isUndoAvailable), isRedoAvailable: Boolean(editor.session?.isRedoAvailable) };
		},
	});
	const projectUndo = historyTool('projectUndo', 'Undo', 'undoLabel', editor => editor.undo());
	const projectRedo = historyTool('projectRedo', 'Do again', 'redoLabel', editor => editor.redo());

	const projectDelete = {
		name: 'projectDelete',
		kind: 'delete',
		description: 'Delete a project of the person, by its id. Only when the person asked for exactly this; they are asked to confirm before it happens. It cannot be brought back. A project that comes with the app is not deleted.',
		parameters: { type: 'object', properties: { projectId: { type: 'string', description: 'The id of the project to delete.' } }, required: ['projectId'] },
		confirmGet: (args) => {
			if (!isAsked('delete')) return null;
			const project = host.projectListGet().find(one => one.id === String(args.projectId));
			// a project that is not there, or not the person's, is refused by run, with nobody asked
			if (!project || !project.isOwn) return null;
			return {
				kind: 'delete', isDanger: true,
				title: t('Delete the project “{title}”?', { title: project.title || t('Untitled project') }),
				text: t('Its {count} pages go with it, and what was not saved. It cannot be brought back.', { count: project.pageCount }),
				allowLabel: t('Delete it'), declineLabel: t('Keep it'),
			};
		},
		run: async (args) => {
			const id = String(args.projectId ?? '');
			const project = host.projectListGet().find(one => one.id === id);
			if (!project) refuse(`there is no project with the id ${id} (projectList lists the projects)`);
			if (!project.isOwn) refuse('this project comes with the app: it is not deleted');
			const isOpen = host.hereGet().projectId === id;
			answerCheck(host.projectDelete(id), 'the project was not deleted');
			if (isOpen) await host.homeOpen();
			return { code: 0, deleted: { id, title: project.title }, projectOwnCount: host.projectListGet().filter(one => one.isOwn).length, place: host.hereGet().place };
		},
	};

	// ---------- sections ----------

	const sectionCreate = {
		name: 'sectionCreate',
		kind: 'edit',
		description: 'Make an empty folder at the top level or inside the parent folder. Returns the path for pageCreate or another nested folder.',
		parameters: { type: 'object', properties: { label: { type: 'string', description: 'Folder name.' }, parent: { type: 'string', description: 'Optional parent folder path.' } }, required: ['label'] },
		run: async (args) => {
			const { id, editor } = await editorGet();
			const label = textOf(args.label, 'label', 120);
			const path = made(editor, editor.sectionCreate(label, { isPageMade: false, parent: sectionPathRead(editor, args.parent) ?? '' }), 'the section was not made');
			return { code: 0, id, section: { path, label }, isDirty: editor.isDirty };
		},
	};

	const sectionRename = {
		name: 'sectionRename',
		kind: 'edit',
		description: 'Another label for a section of the open project. Its path, and the paths of its pages, stay.',
		parameters: { type: 'object', properties: { sectionPath: { type: 'string' }, label: { type: 'string' } }, required: ['sectionPath', 'label'] },
		run: async (args) => {
			const { id, editor } = await editorGet();
			const path = sectionPathRead(editor, args.sectionPath);
			if (!path) refuse('name the section by its path (projectOutline lists the sections)');
			made(editor, editor.sectionLabelSet(path, textOf(args.label, 'label', 120)), 'the section was not renamed');
			return { code: 0, id, section: { path, label: String(args.label).trim() }, isDirty: editor.isDirty };
		},
	};

	const sectionDelete = {
		name: 'sectionDelete',
		kind: 'delete',
		description: 'Take a section of the open project away, WITH ITS PAGES. Only when the person asked for exactly this; they are asked to confirm before it happens. Undo brings it back until the project is closed.',
		parameters: { type: 'object', properties: { sectionPath: { type: 'string' } }, required: ['sectionPath'] },
		confirmGet: (args) => {
			if (!isAsked('delete')) return null;
			const here = host.hereGet();
			const value = here.projectId ? host.projectValueGet(here.projectId) : null;
			const section = value ? slideSectionListGet(value).find(one => one.path && one.path === slidePathNormalize(String(args.sectionPath ?? ''))) : null;
			if (!section) return null;
			return {
				kind: 'delete', isDanger: true,
				title: t('Delete folder “{name}”?', { name: section.label }),
				text: t('Its {count} pages go with it. Undo takes this back until the project is closed.', { count: section.pageCount }),
				allowLabel: t('Delete it'), declineLabel: t('Keep it'),
			};
		},
		run: async (args) => {
			const { id, editor } = await editorGet();
			const path = sectionPathRead(editor, args.sectionPath);
			if (!path) refuse('name the section by its path (projectOutline lists the sections)');
			const section = slideSectionListGet(editor.value).find(one => one.path === path);
			if (section.pageCount >= slidePageListGet(editor.value).length) refuse('a project keeps at least one page: this section holds all of them');
			made(editor, editor.sectionRemove(path), 'the section was not removed');
			return { code: 0, id, deleted: { path, label: section.label, pageCount: section.pageCount }, pageCount: slidePageListGet(editor.value).length, isDirty: editor.isDirty };
		},
	};

	// ---------- pages ----------

	const NODE_LIST_SCHEMA = { type: 'array', items: { type: 'object' } };

	const pageCreate = {
		name: 'pageCreate',
		kind: 'edit',
		description: 'A new page of the open project, shown on the canvas: with what you give (nodeList: every node the page shows, in the order drawn; the box of the page is made by the app), from a page template (templateId), or, with neither, blank with its label as a title. It goes into a section (sectionPath; "" the top of the project) after a page (afterPath), else last in its section; with neither, after the page on the canvas. The answer: its path, the ids made, warnings. Then take a picture of it (pageScreenshot).',
		parameters: {
			type: 'object',
			properties: {
				label: { type: 'string', description: 'What the page is called in the tree and the contents (its path is made from it).' },
				sectionPath: { type: 'string', description: 'The section it goes into (projectOutline lists them; sectionCreate makes one). "": the top of the project.' },
				afterPath: { type: 'string', description: 'The page it comes after. Absent: last in its section.' },
				nodeList: { ...NODE_LIST_SCHEMA, description: 'What stands on the page: nodes { id?, renderer: { type }, position: { x, y }, size?, data, style?, link?, depth?, scale? }, places in px from the top left of the page. Not with templateId.' },
				templateId: { type: 'string', description: 'A page template to make it from (templateList). Not with nodeList.' },
				note: { type: 'string', description: 'A note of the speaker for this page (never drawn on it).' },
				isCounted: { type: 'boolean', description: 'false: the page takes no page number (a cover, a divider). Default true.' },
			},
			required: ['label'],
		},
		confirmGet: args => (isAsked('edit') ? { kind: 'edit', title: t('Add a page to the project?'), text: t('“{label}”. You can undo it afterwards.', { label: String(args.label ?? '') }), allowLabel: t('Add it'), declineLabel: t('Do not') } : null),
		run: async (args) => {
			const { id, editor } = await editorGet();
			const label = textOf(args.label, 'label', 160);
			if (args.nodeList !== undefined && args.templateId) refuse('give nodeList or templateId, not both');
			const info = editor.info;
			let afterPath = '';
			let sectionPath = sectionPathRead(editor, args.sectionPath);
			if (args.afterPath) {
				const after = pageFind(editor.value, args.afterPath);
				if (sectionPath !== null && sectionPath !== after.sectionPath) refuse(`the page ${after.path} is not in the section ${sectionPath || '(the top of the project)'}: give one of them, or a page of that section`);
				sectionPath = after.sectionPath;
				afterPath = after.path;
			} else if (sectionPath === null) {
				const current = editor.pagePath ? slidePageListGet(editor.value).find(page => page.path === editor.pagePath) : null;
				sectionPath = current?.sectionPath ?? '';
				afterPath = current?.path ?? '';
			}
			const slide = { ...(args.note ? { note: String(args.note) } : {}), ...(args.isCounted === false ? { number: { isCounted: false } } : {}) };
			const option = { sectionPath, afterPath, label, ...(Object.keys(slide).length ? { slide } : {}) };
			let report = null;
			if (args.templateId) {
				const template = host.templateGet(String(args.templateId));
				if (!template) refuse(`there is no page template ${args.templateId} (templateList lists them)`);
				option.template = template;
			} else if (args.nodeList !== undefined) {
				const box = slidePageBoxBuild(info.pageSize, info.aspect);
				const changed = slideAssistantChangeApply([box], [{ op: 'nodeListSet', nodeList: args.nodeList }], { typeList, pageSize: info.pageSize });
				if (changed.code !== 0) refuse(changed.message.replace(/^operation 1 \(nodeListSet\): /, ''));
				diagramCheckRun({ version: 1 }, changed.data.nodeList);
				option.nodeList = changed.data.nodeList.filter(node => node.renderer?.type !== SLIDE_BOX_TYPE);
				report = changed.data.report;
			}
			const path = made(editor, editor.pageCreate(option), 'the page was not made');
			// a page made from a template keeps what the template says of it: the note and the count are set after
			if (args.templateId && args.note) editor.pageSlideSet(path, 'note', String(args.note));
			if (args.templateId && args.isCounted === false) editor.pageSlideSet(path, 'number.isCounted', false);
			const page = slidePageListGet(editor.value).find(one => one.path === path);
			return {
				code: 0, id, page: page ? pageSay(editor.value, page) : { path }, pageCount: slidePageListGet(editor.value).length,
				nodeCount: (page?.scene.diagram?.nodes ?? []).filter(node => node.renderer?.type !== SLIDE_BOX_TYPE).length,
				...(report ? { idMadeList: report.idMadeList, warningList: report.warningList } : {}),
				isDirty: editor.isDirty,
			};
		},
	};

	const pageEdit = {
		name: 'pageEdit',
		kind: 'edit',
		description: `Change what a page of the open project shows, by a list of operations applied as ONE step: all of them or, when one is wrong, none (the answer says which and why). The person sees the change at once and can undo it. Operations (each { "op": …, … }):
- nodeAdd { node, beforeId? }: add a node { id?, renderer: { type }, position: { x, y }, size?, data, style?, link?, depth?, scale? }. It is drawn over the others, or under the node beforeId. One without an id gets one (the answer lists it).
- nodeSet { id, position?, size?, data?, style?, link?, depth?, scale? }: change some of a node. data, style and size are MERGED into what it has (a key set to null is taken away); position is replaced; link "", depth null and scale null take theirs away. Its kind and id never change.
- nodeRemove { id }.
- nodeListSet { nodeList }: everything the page shows replaced by these nodes, in the order drawn.
Places are in px from the top left of the page. The box of the page and its states are not nodes here: they stay, and states have their own tools. The answer: how many nodes the page holds, the ids made, and warnings (a node outside the page, words too small, words that never wrap). Then take a picture (pageScreenshot).`,
		parameters: {
			type: 'object',
			properties: {
				pagePath: { type: 'string', description: 'The path of the page. Absent: the page on the canvas.' },
				operationList: {
					type: 'array',
					description: 'The operations, in the order they are applied.',
					items: { type: 'object', properties: { op: { type: 'string', enum: SLIDE_ASSISTANT_OPERATION_LIST } }, required: ['op'] },
				},
			},
			required: ['operationList'],
		},
		confirmGet: (args) => {
			if (!isAsked('edit')) return null;
			const countByOp = {};
			for (const operation of Array.isArray(args.operationList) ? args.operationList : []) countByOp[operation?.op] = (countByOp[operation?.op] ?? 0) + 1;
			return {
				kind: 'edit',
				title: t('Change the page {path}?', { path: String(args.pagePath || t('on the canvas')) }),
				text: t('{count} operations: {list}. You can undo it afterwards.', { count: (args.operationList ?? []).length, list: Object.entries(countByOp).map(([op, count]) => `${op} × ${count}`).join(', ') }),
				allowLabel: t('Change it'), declineLabel: t('Leave it'),
			};
		},
		run: async (args) => {
			const { id, editor, page } = await pageChangeGet(args.pagePath);
			const diagram = page.scene.diagram ?? {};
			const changed = slideAssistantChangeApply(diagram.nodes ?? [], args.operationList, { typeList, pageSize: editor.info.pageSize });
			if (changed.code !== 0) refuse(changed.message);
			diagramCheckRun({ version: 1, ...diagram }, changed.data.nodeList);
			made(editor, editor.pageNodesChange(page.path, () => changed.data.nodeList, `Assistant: ${page.path}`), 'the page was not changed');
			return { code: 0, id, pagePath: page.path, ...changed.data.report, isDirty: editor.isDirty };
		},
	};

	const pageSet = {
		name: 'pageSet',
		kind: 'edit',
		description: 'Change what a page of the open project says of itself: its label (what the tree and the contents call it; its path stays), whether it is counted (isCounted false: it takes no page number, as a cover does), a number of its own in words (numberText, e.g. "A-1"; "": none), the note of the speaker (note; "": none). Only the keys given change.',
		parameters: {
			type: 'object',
			properties: {
				pagePath: { type: 'string', description: 'The path of the page. Absent: the page on the canvas.' },
				label: { type: 'string' },
				isCounted: { type: 'boolean' },
				numberText: { type: 'string' },
				note: { type: 'string' },
			},
		},
		run: async (args) => {
			const { id, editor, page } = await pageChangeGet(args.pagePath);
			const changedList = [];
			if (args.label !== undefined) { made(editor, editor.pageLabelSet(page.path, textOf(args.label, 'label', 160)), 'the label was not set'); changedList.push('label'); }
			if (args.isCounted !== undefined) {
				if (typeof args.isCounted !== 'boolean') refuse('isCounted is true or false');
				made(editor, editor.pageSlideSet(page.path, 'number.isCounted', args.isCounted ? '' : false), 'the count was not set');
				changedList.push('isCounted');
			}
			if (args.numberText !== undefined) { made(editor, editor.pageSlideSet(page.path, 'number.text', String(args.numberText)), 'the number was not set'); changedList.push('numberText'); }
			if (args.note !== undefined) { made(editor, editor.pageSlideSet(page.path, 'note', String(args.note)), 'the note was not set'); changedList.push('note'); }
			if (changedList.length === 0) refuse('say what to change: label, isCounted, numberText or note');
			const after = slidePageListGet(editor.value).find(one => one.path === page.path);
			return { code: 0, id, changedList, page: pageSay(editor.value, after), isDirty: editor.isDirty };
		},
	};

	const pageMove = {
		name: 'pageMove',
		kind: 'edit',
		description: 'Put a page of the open project elsewhere: into a section (sectionPath; "" the top of the project; absent: its own section) before a page of that section (beforePath), else last there. Its path follows its section: the answer says its new path, and links written to its old path follow it.',
		parameters: {
			type: 'object',
			properties: {
				pagePath: { type: 'string', description: 'The path of the page to move.' },
				sectionPath: { type: 'string', description: 'The section it goes into. Absent: it stays in its section.' },
				beforePath: { type: 'string', description: 'The page of that section it comes before. Absent: last in the section.' },
			},
			required: ['pagePath'],
		},
		run: async (args) => {
			const { id, editor } = await editorGet();
			const page = pageFind(editor.value, args.pagePath);
			let sectionPath = sectionPathRead(editor, args.sectionPath);
			let beforePath = '';
			if (args.beforePath) {
				const before = pageFind(editor.value, args.beforePath);
				if (before.path === page.path) refuse('a page is not put before itself');
				if (sectionPath !== null && sectionPath !== before.sectionPath) refuse(`the page ${before.path} is not in the section ${sectionPath || '(the top of the project)'}`);
				sectionPath = before.sectionPath;
				beforePath = before.path;
			}
			if (sectionPath === null) sectionPath = page.sectionPath;
			const path = made(editor, editor.pageMoveTo(page.path, sectionPath, beforePath), 'the page was not moved');
			const pathNew = typeof path === 'string' ? path : page.path;
			return { code: 0, id, moved: { from: page.path, path: pathNew }, pageOrder: slidePageListGet(editor.value).map(one => one.path), isDirty: editor.isDirty };
		},
	};

	const pageDuplicate = {
		name: 'pageDuplicate',
		kind: 'edit',
		description: 'A copy of a page of the open project, right after it, shown on the canvas: the way to make a page that looks like another (then pageSet its label and pageEdit what differs).',
		parameters: { type: 'object', properties: { pagePath: { type: 'string', description: 'The path of the page to copy. Absent: the page on the canvas.' } } },
		run: async (args) => {
			const { id, editor } = await editorGet();
			const page = pageFind(editor.value, args.pagePath, editor.pagePath);
			const path = made(editor, editor.pageDuplicate(page.path), 'the page was not copied');
			const copy = slidePageListGet(editor.value).find(one => one.path === path);
			return { code: 0, id, from: page.path, page: copy ? pageSay(editor.value, copy) : { path }, pageCount: slidePageListGet(editor.value).length, isDirty: editor.isDirty };
		},
	};

	const pageDelete = {
		name: 'pageDelete',
		kind: 'delete',
		description: 'Take a page of the open project away. Only when the person asked for it; they are asked to confirm before it happens. Undo brings it back until the project is closed. A project keeps at least one page.',
		parameters: { type: 'object', properties: { pagePath: { type: 'string', description: 'The path of the page to delete.' } }, required: ['pagePath'] },
		confirmGet: (args) => {
			if (!isAsked('delete')) return null;
			const here = host.hereGet();
			const value = here.projectId ? host.projectValueGet(here.projectId) : null;
			const place = value ? slidePlaceRead(value, String(args.pagePath ?? '')) : null;
			// a page that is not there is refused by run, with nobody asked
			if (place?.kind !== 'page') return null;
			return {
				kind: 'delete', isDanger: true,
				title: t('Delete the page “{label}”?', { label: place.page.label }),
				text: t('{path}, with everything on it. Undo takes this back until the project is closed.', { path: place.page.path }),
				allowLabel: t('Delete it'), declineLabel: t('Keep it'),
			};
		},
		run: async (args) => {
			const { id, editor } = await editorGet();
			const page = pageFind(editor.value, args.pagePath);
			if (slidePageListGet(editor.value).length <= 1) refuse('a project keeps at least one page: this is its only one (change it instead, or delete the project)');
			made(editor, editor.pageRemove(page.path), 'the page was not removed');
			return { code: 0, id, deleted: { path: page.path, label: page.label }, pageCount: slidePageListGet(editor.value).length, pageOnCanvas: editor.pagePath, isDirty: editor.isDirty };
		},
	};

	// ---------- states and animations ----------

	// the box of a state as asked: a place and a width in px of the page, its height following the shape of the project
	const stateRectRead = (args, pageRect, rectNow) => {
		for (const key of ['x', 'y', 'width']) if (args[key] !== undefined && !Number.isFinite(args[key])) refuse(`${key} is a number of px of the page`);
		const ratio = pageRect.width / pageRect.height;
		const width = args.width ?? rectNow?.width ?? pageRect.width / 2;
		if (width < STATE_WIDTH_MIN) refuse(`a state is ${STATE_WIDTH_MIN} px wide at least`);
		const height = width / ratio;
		const x = args.x ?? (rectNow ? rectNow.x - pageRect.x : (pageRect.width - width) / 2);
		const y = args.y ?? (rectNow ? rectNow.y - pageRect.y : (pageRect.height - height) / 2);
		const warningList = x < 0 || y < 0 || x + width > pageRect.width || y + height > pageRect.height ? [`the state reaches outside the page (${pageRect.width} × ${pageRect.height}): x ${Math.round(x)} to ${Math.round(x + width)}, y ${Math.round(y)} to ${Math.round(y + height)}; what lies outside the page is empty`] : [];
		return { x, y, width, height, warningList };
	};
	const pageRectOf = (page) => {
		const rect = slideStateListGet(page.scene)[0]?.rect;
		if (!rect) refuse(`the page ${page.path} has no box of its own, so it has no states: the person gives it one in the panel Page of the editor`);
		return rect;
	};

	const stateAdd = {
		name: 'stateAdd',
		kind: 'edit',
		description: 'A new state of a page of the open project: a region of the page the camera goes to (the page seen closer). It has the shape of the project: give where its top left is (x, y) and how wide it is (width), in px of the page; its height follows. Without them: half the page, in its middle. The answer: its id and its path (/section/page/{id}); a link state:{id} on a node of the page goes there.',
		parameters: {
			type: 'object',
			properties: {
				pagePath: { type: 'string', description: 'The path of the page. Absent: the page on the canvas.' },
				name: { type: 'string', description: 'What the state is called (The detail, Step 2). Its id is made from it.' },
				x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number' },
			},
			required: ['name'],
		},
		run: async (args) => {
			const { id, editor, page } = await pageChangeGet(args.pagePath);
			const name = textOf(args.name, 'name', 80);
			const pageRect = pageRectOf(page);
			const rect = stateRectRead(args, pageRect, null);
			const idTaken = new Set((page.scene.diagram?.nodes ?? []).map(node => String(node.id)));
			const pathTaken = new Set(slidePageListGet(editor.value).map(one => one.path));
			const segment = slideSegmentOf(name, 'state');
			let stateId = segment;
			for (let number = 2; idTaken.has(stateId) || pathTaken.has(`${page.path}/${stateId}`); number += 1) stateId = `${segment}-${number}`;
			const info = editor.info;
			const box = slidePageBoxBuild(info.pageSize, info.aspect, { id: stateId, name, x: pageRect.x + rect.x, y: pageRect.y + rect.y, width: rect.width, isLocked: false });
			made(editor, editor.pageNodesChange(page.path, (nodeList) => {
				// after the boxes there are: the first box stays the page
				const at = nodeList.reduce((last, node, index) => (node?.renderer?.type === SLIDE_BOX_TYPE ? index : last), -1);
				nodeList.splice(at + 1, 0, box);
				return nodeList;
			}, `New state of ${page.path}`), 'the state was not made');
			return { code: 0, id, pagePath: page.path, state: { id: stateId, name, path: `${page.path}/${stateId}`, x: box.position.x - pageRect.x, y: box.position.y - pageRect.y, width: box.size.width, height: box.size.height }, warningList: rect.warningList, isDirty: editor.isDirty };
		},
	};

	const stateSet = {
		name: 'stateSet',
		kind: 'edit',
		description: 'Change a state of a page of the open project: its name, where it is (x, y) and how wide (width), in px of the page; its height follows. Only the keys given change. Its id, and so its path, stay.',
		parameters: {
			type: 'object',
			properties: {
				pagePath: { type: 'string', description: 'The path of the page. Absent: the page on the canvas.' },
				stateId: { type: 'string', description: 'The id of the state (pageRead lists the states).' },
				name: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number' },
			},
			required: ['stateId'],
		},
		run: async (args) => {
			const { id, editor, page } = await pageChangeGet(args.pagePath);
			const stateId = String(args.stateId ?? '');
			const state = slideStateListGet(page.scene).find(one => one.id === stateId);
			if (!state) refuse(`the page ${page.path} has no state ${stateId} (its states: ${slideStateListGet(page.scene).filter(one => !one.isDefault).map(one => one.id).join(', ') || 'none'})`);
			if (state.isDefault) refuse('that is the box of the page itself: it is not moved or resized (the shape of every page is the project\'s: projectSet aspect)');
			if (args.name === undefined && args.x === undefined && args.y === undefined && args.width === undefined) refuse('say what to change: name, x, y or width');
			const pageRect = pageRectOf(page);
			const rect = stateRectRead(args, pageRect, state.rect);
			const name = args.name !== undefined ? textOf(args.name, 'name', 80) : state.label;
			const round = number => Math.round(number * 100) / 100;
			made(editor, editor.pageNodesChange(page.path, nodeList => nodeList.map(node => (String(node.id) === stateId
				? { ...node, position: { x: round(pageRect.x + rect.x), y: round(pageRect.y + rect.y) }, size: { width: round(rect.width), height: round(rect.height) }, data: { ...(node.data ?? {}), name } }
				: node)), `State ${stateId} of ${page.path}`), 'the state was not changed');
			return { code: 0, id, pagePath: page.path, state: { id: stateId, name, path: `${page.path}/${stateId}`, x: round(rect.x), y: round(rect.y), width: round(rect.width), height: round(rect.height) }, warningList: rect.warningList, isDirty: editor.isDirty };
		},
	};

	const stateRemove = {
		name: 'stateRemove',
		kind: 'edit',
		description: 'Take a state of a page of the open project away. What the page shows stays. Steps of its animations that named the state are taken out of them; links state:{id} to it lead nowhere afterwards (the answer lists the nodes carrying one).',
		parameters: {
			type: 'object',
			properties: {
				pagePath: { type: 'string', description: 'The path of the page. Absent: the page on the canvas.' },
				stateId: { type: 'string', description: 'The id of the state.' },
			},
			required: ['stateId'],
		},
		run: async (args) => {
			const { id, editor, page } = await pageChangeGet(args.pagePath);
			const stateId = String(args.stateId ?? '');
			const state = slideStateListGet(page.scene).find(one => one.id === stateId);
			if (!state) refuse(`the page ${page.path} has no state ${stateId}`);
			if (state.isDefault) refuse('that is the box of the page itself: it is not removed (pageDelete takes the page away)');
			// the steps that named it go first, so no animation is left naming a state the page has not
			const animationList = Array.isArray(page.scene.slide?.animationList) ? page.scene.slide.animationList : [];
			const stateOf = step => (typeof step === 'string' ? step : step?.state ?? '');
			const isNamed = animationList.some(animation => (animation?.stepList ?? []).some(step => stateOf(step) === stateId));
			if (isNamed) {
				const cleaned = animationList.map(animation => ({ ...animation, stepList: (animation?.stepList ?? []).filter(step => stateOf(step) !== stateId) })).filter(animation => animation.stepList.length > 0);
				made(editor, editor.animationListSet(page.path, cleaned), 'the animations were not changed');
			}
			made(editor, editor.pageNodesChange(page.path, nodeList => nodeList.filter(node => String(node.id) !== stateId), `Remove the state ${stateId}`), 'the state was not removed');
			const linkedIdList = (page.scene.diagram?.nodes ?? []).filter(node => node?.link === `state:${stateId}` || node?.link === `${page.path}/${stateId}`).map(node => String(node.id));
			const after = slidePageListGet(editor.value).find(one => one.path === page.path);
			return { code: 0, id, pagePath: page.path, removed: { id: stateId, name: state.label }, animationList: slideAnimationListGet(after.scene).map(animation => ({ id: animation.id, stepCount: animation.stepList.length })), ...(linkedIdList.length ? { linkDeadIdList: linkedIdList } : {}), isDirty: editor.isDirty };
		},
	};

	const animationSet = {
		name: 'animationSet',
		kind: 'edit',
		description: 'Set the animations of a page of the open project: ALL of them, replacing those it has ([]: none). An animation is a way through the states of the page said beforehand: { id, label?, start?, isLoop?, stepList: [{ state, second?, hold? }] }. state: the id of a state of the page, "" for the page itself; second: how long the camera takes to get there (default 0.6); hold: how long it stays, in seconds (default 1). start: "link" (a link animation:{id} on a node starts it; default), "next" (Next walks its steps before leaving the page), "enter" (it runs when the page is entered).',
		parameters: {
			type: 'object',
			properties: {
				pagePath: { type: 'string', description: 'The path of the page. Absent: the page on the canvas.' },
				animationList: { type: 'array', items: { type: 'object' } },
			},
			required: ['animationList'],
		},
		run: async (args) => {
			const { id, editor, page } = await pageChangeGet(args.pagePath);
			const read = slideAssistantAnimationListRead(args.animationList, slideStateListGet(page.scene).filter(state => !state.isDefault).map(state => state.id));
			if (read.code !== 0) refuse(read.message);
			made(editor, editor.animationListSet(page.path, read.data), 'the animations were not set');
			const after = slidePageListGet(editor.value).find(one => one.path === page.path);
			return { code: 0, id, pagePath: page.path, animationList: slideAnimationListGet(after.scene), isDirty: editor.isDirty };
		},
	};

	// ---------- templates ----------

	const templateSave = {
		name: 'templateSave',
		kind: 'create',
		description: 'Keep a page of the open project as a page template of the person: the page stays as it is, and new pages of any project can be made from the template (pageCreate templateId). The person may be asked first. Only when they ask to keep a page as a template.',
		parameters: {
			type: 'object',
			properties: {
				pagePath: { type: 'string', description: 'The path of the page. Absent: the page on the canvas.' },
				label: { type: 'string', description: 'The name of the template (Title and two columns).' },
				description: { type: 'string', description: 'What it is for.' },
			},
			required: ['label'],
		},
		confirmGet: args => (isAsked('create') ? { kind: 'create', title: t('Keep this page as a template?'), text: t('“{label}”. The page stays as it is; the template is added to your page templates.', { label: String(args.label ?? '') }), allowLabel: t('Keep it'), declineLabel: t('Do not') } : null),
		run: async (args) => {
			const { id, editor } = await editorGet();
			const page = pageFind(editor.value, args.pagePath, editor.pagePath);
			const label = textOf(args.label, 'label', 120);
			const templateId = made(editor, editor.templateSave(page.path, { label, description: String(args.description ?? '') }), 'the template was not kept');
			return { code: 0, id, template: { id: templateId, label }, from: page.path };
		},
	};

	return [
		stateGet, projectList, projectOutline, pageRead, templateList, kindCatalog, pageScreenshot,
		projectOpen, pageOpen, homeOpen, projectPlay,
		projectCreate, projectSet, sectionCreate, sectionRename, pageCreate, pageEdit, pageSet, pageMove, pageDuplicate,
		stateAdd, stateSet, stateRemove, animationSet, templateSave,
		projectSave, projectUndo, projectRedo,
		pageDelete, sectionDelete, projectDelete,
	];
}
