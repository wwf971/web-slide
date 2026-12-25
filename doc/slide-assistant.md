---
title: The assistant of Slides
description: A language model that works in the app through the app's own commands. Its tools, the host they are built over, how a page is changed and checked before it is written, the picture it takes of a page, what it asks first, its conversations, where the model is asked, how it is tested
---

# The assistant of Slides

The portal Slides ([slide-portal.md](slide-portal.md)) has an **assistant**: a conversation with a language model that works in the app with the person. It reads their projects, shows them a page, and, when they ask for it, makes and changes projects, sections, pages, states and animations. It takes a picture of the page it made, reads off it what stands wrong, and mends it before it says it is done. Parent: [README.md](README.md).

<!--renderComp=DiagramText-->
```text
┌ the editor ──────────────────────┐ ┌ Assistant   [Asks first: 2] [beside|float] x ┐
│ tree │ the page on  │ edit panel │ │ [Claude Opus 5.5 v] [Key: this browser ...]  │
│      │ the canvas   │            │ │ [▢ the conversation open            v] [✎]  │
│      │              │            │ ├──────────────────────────────────────────────┤
│      │              │            │ │ the conversation: what was said, the tools   │
│      │              │            │ │ called, the pictures taken of the page       │
│      │              │            │ │ ┌ Make a new project?                         ┐ │
│      │              │            │ │ │                   [ Do not ] [ Make it ] │ │
│      │              │            │ │ └──────────────────────────────────────────┘ │
│      │              │            │ │ [file] [camera] [/ menu]              [Send] │
└──────┴──────────────┴────────────┘ └──────────────────────────────────────────────┘
```

**Assistant** in the bar is a state of the app: shown or not (the button is marked while it is). The panel is the last column of what the portal shows (Home, the editor of a project), or floats over it. The conversation stays as it is while the panel is hidden, and [is kept](#conversations) when the page is closed. While a project is played the panel is not drawn: the play takes the whole window.

## What it is made of

Little of it is this package's own.

| | whose it is |
| --- | --- |
| the panel, its box (a picture pasted or dropped, files, the slash), the list of messages, the keys, the model chosen | react-doc's package `ai-utils` (`@react-doc/package/ai-utils/doc/README.md`): `AssistantPanel` |
| the conversations kept: their list, the one open, a conversation taken up again, one deleted | the same package: `ConversationListStore`, and a keeper of the conversations ([Conversations](#conversations)) |
| the loop that asks the model and runs the tools it calls, in the page; a tool waiting for the person's yes | the same package: `AgentSession`, `agentTurnRun` |
| the model asked **from the page**, with a key of the person's own; or **through the conversation service** of the page, for the account signed in | the same package: `claudeDirectHarness`; `AgentServiceStore` on the harness of the service ([Where the model is asked](#where-the-model-is-asked)) |
| where the panel stands: beside the app, or floating over it | the same package: `AssistantDock` |
| a picture of an element of the window | the same package: `shot/dom-shot.js` |
| **the commands of the app, as the tools of the model**; the instructions; what is said of the app with each message; a page changed by operations; the picture of a page | this package: `comp-mdx/assistant/` |

Every import of ai-utils is in one file, `slide-assistant-external.js`.

## The tools

**The model works in the app through the app's commands, and through nothing else.** Each tool is one command: a name, what it does in words, its parameters as a JSON schema, and the function that does it (`slide-assistant-tool.js`). What the model cannot ask for by a tool, it cannot do.

| kind | tool | what it does |
| --- | --- | --- |
| **look** (reads) | `stateGet` | where the person is (Home, a project in the editor, a project only read, a project played); of the open project its id, title, pages, shape, whether it may be changed and why not, unsaved changes, undo; the page on the canvas |
| | `projectList` | the projects of the person and the examples: id, title, pageCount, aspect, isOwn, isOpen |
| | `projectOutline({ projectId? })` | a project in few words (`slideOutlineGet`): shape, page size, numbering, sections, pages with their number, states, animations, node count; what does not fit its rules (`slideProjectProblemListGet`) |
| | `pageRead({ projectId?, pagePath? })` | a page: label, number, note, its states (id, name, x, y, width, height), animations, and **its nodes as JSON**, in the order drawn; a long `data:` url of a picture cut to a short text |
| | `templateList` | the page templates: id, label, what each is for, shape, node count |
| | `kindCatalog({ type? })` | what a page may hold: each kind with what it is for, the keys of its data, how its size is given, a note and **one node as an example**; the links, the number formats, the shapes of a page |
| | `pageScreenshot({ pagePath?, isStateShown? })` | **a picture** of a page as it is drawn, cut to the page; beside it where every node stands as drawn and what stands wrong ([Pictures](#pictures)) |
| **show** (changes what is shown, nothing kept) | `projectOpen({ projectId })` | a project in the editor (or read, where it may not be changed) |
| | `pageOpen({ pagePath })` | a page on the canvas |
| | `homeOpen` | Home |
| | `projectPlay({ projectId?, pagePath? })` | the project played in the whole window, from a page or a state |
| **edit** (changes the open project: steps the history takes back) | `projectSet({ title?, aspect?, numberingFormat?, numberingStart?, numberingRuleList? })` | what the project says of itself |
| | `sectionCreate({ label })`, `sectionRename({ sectionPath, label })` | a section made (alone, to be filled), named anew |
| | `pageCreate({ label, sectionPath?, afterPath?, nodeList? \| templateId?, note?, isCounted? })` | a new page: with the nodes given, from a template, or blank with its label as a title |
| | `pageEdit({ pagePath?, operationList })` | what a page shows changed by operations, as one step, all or none ([Changing a page](#changing-a-page)) |
| | `pageSet({ pagePath?, label?, isCounted?, numberText?, note? })` | what a page says of itself |
| | `pageMove({ pagePath, sectionPath?, beforePath? })`, `pageDuplicate({ pagePath? })` | a page put elsewhere; a copy right after it |
| | `stateAdd({ pagePath?, name, x?, y?, width? })`, `stateSet({ pagePath?, stateId, name?, x?, y?, width? })`, `stateRemove({ pagePath?, stateId })` | the states of a page: a bounding box of the shape of the project (its height follows its width), in px of the page; a state removed is taken out of the animations that named it |
| | `animationSet({ pagePath?, animationList })` | all the animations of a page: `[{ id, label?, start?, isLoop?, stepList: [{ state, second?, hold? }] }]` |
| | `projectUndo`, `projectRedo` | a step of the editor back, or done again |
| **save** | `projectSave` | what the Save button does |
| **create** | `projectCreate({ title, aspect?, fromProjectId? })` | a new project (one page), or a copy of a project; opened in the editor |
| | `templateSave({ pagePath?, label, description? })` | a page kept as a page template of the person |
| **delete** | `pageDelete({ pagePath })`, `sectionDelete({ sectionPath })` | a page, or a section with its pages, taken away (undo brings it back) |
| | `projectDelete({ projectId })` | a project of the person removed, for good |

- **Looking and showing are free**: none of it changes anything that is kept.
- **A tool answers what happened, or what is wrong.** A tool that cannot do what it was asked (no project is open, a path that names nothing, a node that does not read) says so in words, with the way out (the tool to call, the list to read); the model reads it and goes on. It never half does something.
- **Every change is a command of `SlideEditorStore`** ([the editor](slide-portal.md#the-editor)), so it is one step of the history of the project, the person sees it at once and takes it back with Undo, and a refusal of the editor (`editor.message`) is what the tool answers.
- **A change goes to the project open in the editor.** A tool that changes a page shows that page on the canvas first; one called while the project is played takes the person to its editor. A project that may not be changed (an example, where the page does not write its own files; a link that only reads) is refused with the reason and the way out: a copy (`projectCreate` with `fromProjectId`).
- **The tools know no page.** They are built over a **host** ([below](#the-host)).

### Places are in px of the page

A page is a diagram whose first bounding box is the page ([the project](slide-project.md)). **Every place a tool takes or answers is in px from the top left of the page**, whatever place that box has in its diagram: a node read has its position less the origin of the box, a node written has it added (`slideAssistantPageRectGet`). The boxes themselves are never nodes of these tools: `pageRead` lists them as states, and only the state tools write them.

### Changing a page

`pageEdit` takes a list of operations and applies them as **one step**: every operation, or, when one is wrong, none, with the answer naming the operation (by its place in the list) and what is wrong with it (`slide-assistant-change.js`: `slideAssistantChangeApply`, pure).

| operation | |
| --- | --- |
| `nodeAdd { node, beforeId? }` | a node added: over everything, or under the node `beforeId`. One without an id gets one (`text-1`, `shape-2`, `picture-1`) |
| `nodeSet { id, position?, size?, scale?, data?, style?, link?, depth? }` | some of a node changed: `data`, `style` and `size` are merged (a key set to `null` is taken away), `position` replaced, `link: ""`, `scale: null` and `depth: null` take theirs away. Its kind and id never change |
| `nodeRemove { id }` | |
| `nodeListSet { nodeList }` | everything the page shows replaced, in the order drawn; its boxes kept, first |

A page is checked twice **before** anything is written:

1. **What the operations may do** (`slide-assistant-change.js`): a node is a mapping of the keys `id, renderer, position, size, scale, data, style, link, depth, handles` (a key a node already had is kept); its kind is one of the node registry of the slide series (the types are handed in: `typeList`); it says where it stands in finite numbers; a size is a number above 0 or `auto`; ids are unique; a bounding box is never added, changed or removed; a registered component is a `card-comp`, never `renderer.component`.
2. **Whether the page still draws** (`diagramCheck`, handed in by `SlideAssistantStore`): the diagram with the new nodes is read by `diagramNormalize` of the card diagram framework with the registry of the slide series, as the canvas reads it. What a kind refuses of its data (a text of 900 px, an image without `src`, a style a kind does not draw) is answered in the kind's own words, and nothing is written.

**What is applied but looks wrong is said** in the answer (`warningList`): a node reaching outside the page, words under 16 px (a card's too, whose words are 12 px times its `scale`), words without a width that would run off the page, a depth under 0 (under the paper of the page while it is edited), `[[…|…]]` in the words of a text (a text of a canvas draws no styled segments: one text node has one size, weight and color).

**A picture read and written back stays.** `pageRead` cuts a long `data:` url to its head and its length; the cut text written back under the same node id is the picture again (`valueRestore`), and under another id it is refused.

`pageCreate` with `nodeList` checks the same way, on a page that holds its box alone. `animationSet` reads its list with `slideAssistantAnimationListRead`: every step names a state of the page (`""`: the page itself).

### Pictures

`pageScreenshot` answers a **picture the model looks at**: the page on the canvas of the editor, as the window draws it (`slide-assistant-shot.js`).

<!--renderComp=DiagramText-->
```text
 the canvas of the editor (.slide-editor-canvas .react-flow)
┌─────────────────────────────────────────────┐   domShotCanvasBuild: the canvas drawn once,
│  controls, toolbar, frames of the states    │   without what only the person editing needs
│   ┌ the box of the page ([data-id=page]) ─┐ │   (skipSelector)
│   │  title                                │ │          │
│   │  body                 picture         │ │          ▼
│   └───────────────────────────────────────┘ │   domShotCut: cut to the box of the page,
└─────────────────────────────────────────────┘   the page at its own size (1568 px at most)
```

- **What it shows is what a reader will see**: the page without the controls of the canvas, its toolbar, the frame and the handles of what is selected, the names of the boxes, and (unless `isStateShown`) the frames of the states. The box of the page is a frame of the editor and is left out; its paper is the ground of the picture.
- **The page is whole in it.** A page the person moved or zoomed out of view is fitted first, with the canvas's own control (the answer says so); the canvas is drawn dense enough for the page to have its own width, whatever its zoom.
- **Beside the picture, numbers**: `nodeBoxById`, where every node stands **as drawn** (`[x, y, width, height]` in px of the page), which is the only place the height of wrapped words is known; and `problemList` (`slideAssistantLayoutProblemListGet`): a node reaching past an edge of the page, two nodes lying on each other of which neither is one meant to lie under others (a color block, a shape, a picture).
- **The canvas is waited for** before a picture is taken (`slideAssistantCanvasWait`): the fonts loaded, and the nodes standing still twice in a row. A tool called right after a change sees the change.
- No page on a canvas (Home, a project only read) is said plainly, with what to do.

The person puts the same picture into a message themselves: the **camera** of the box (`SlideAssistantStore.shotAttach`), with a note saying to the model which page of which project it shows.

### The host

```text
hereGet()                 { place: home | project | play, projectId, path }
projectListGet()             the person's projects and the examples: id, title, pageCount, aspect, isOwn
projectValueGet(id)          a project as it is now, parsed (unsaved changes of its editor included)
projectChangeReasonGet(id)   why the project is not changed here ('' when it is)
makeRefusedReasonGet()    why nothing of the person's is made or kept here
templateListGet(), templateGet(id)
editorGet(id)             the editor of a project (SlideEditorStore), made when absent
projectOpen(id), homeOpen(), projectPlay(id, path)       the app shows it (a promise: the address was drawn)
projectCreate({ title, aspect, fromId }), projectDelete(id)
canvasWait()              the canvas has drawn what the editor holds
```

`slide-assistant-host-portal.js` is the host of the portal, over what the portal holds now (`pageRef.current`: `{ library, editor, go, here, editorGet }`): what is kept is the library, where the person is is the address, a project is changed through its editor. The test has another: projects in memory, each with an editor of plain values that has the same commands.

## Asking first

Some things the assistant does are **asked about first**: the turn stops, the panel shows what is about to happen in words of the project (*Delete the page “Results”?*, with what goes with it), and the person answers with one of two buttons. Allowed, it happens; declined, it does not, and the model is told so and says what it does instead. Stopping the turn declines too.

**What is asked about is a policy of the page, in modes, never written into a tool** (`slide-assistant-confirm.js`):

| kind | what | by default |
| --- | --- | --- |
| `delete` | a project removed; a page or a section taken away (`projectDelete`, `pageDelete`, `sectionDelete`) | **enforced**: asked about always; the person cannot switch it off |
| `create` | a project made, a page kept as a template (`projectCreate`, `templateSave`) | **asked**: asked about, unless the person switches it off |
| `edit` | the open project changed (`pageEdit`, `pageCreate`, `projectSet`) | **free**: not asked about (a change is a step, and Undo takes it back), unless the person switches it on |

- **The page decides the modes**: the parameter `assistant` of the portal; `assistant: false` gives an app without an assistant (`useSlideAssistant` answers `null`, and the portal draws neither the button nor the panel).

  ```yaml
  param:
    assistant:
      confirm: { delete: enforced, create: asked, edit: free }   # the defaults
  ```

- **The person decides within them**: **Asks first** in the head of the panel lists the kinds, each switched by a press; an enforced one is marked, greyed, and says that it cannot be switched off. The choices are kept in the browser.
- **The loop enforces it** (ai-utils: `agent-loop.js`): a tool says, for a call, what the person is asked (`confirmGet`), and the loop asks **before** the tool runs and waits. A call that names something that is not there asks nobody: its run refuses it.
- The model is told, with each message, what is asked about now.

## Conversations

**A conversation is kept**, there again when the page is opened again, another taken up from the list of those kept, one deleted when the person says so (ai-utils: [Conversations kept](@react-doc/package/ai-utils/doc/README.md#conversations-kept)). `/new` in the box starts a new one.

| the page | the conversations are kept | for |
| --- | --- | --- |
| a page without the conversation service (the package served on this machine, a static site) | in the browser (its IndexedDB, `slide.assistant`) | whoever uses that browser |
| the product ([slide-product.md](slide-product.md)) | at the conversation service, under the app `slide` (`SLIDE_APP`) | the account: there again on every device it signs in on |

**A conversation taken up again** says so to the model, in front of what the person typed (ai-utils), and the app adds what that means here (`SLIDE_ASSISTANT_RESUME_HINT`): call `stateGet` and `projectOutline` first, another project may be open, a project or a path of before may name nothing, a picture of before shows a page as it was (take a new one), and what was not saved when the page was closed is gone.

A person acting as an account through a link that only reads sees its conversations, and says nothing in them (`accessGet() === 'read'`: the keeper is handed on as one that only reads).

## Where the model is asked

**Where the page reaches the conversation service** (it declares the requirement `conversation`, on a backend whose type it has: `servedIs` of `SlideAssistantStore.js`), **the model is asked through it, for the account signed in**: with a key group opened to the account there, a key of its own kept there, or a key of the browser handed on with the call. **Where it does not**, the model is asked **from the page**, with a key of the person's own (`claudeDirectHarness`): the person pastes a key of the Claude API into the panel (**Key** in its head), the browser keeps it (for the tab, or until forgotten), and each request goes from the browser straight to the API of the model. Nothing else of the assistant differs.

What goes to the model either way: what the person types, the pictures they put in, what the tools answered (the projects read, the pictures taken), and the instructions.

## The instructions

The model is told once, at its first message, what it is and how a project is written (`SLIDE_ASSISTANT_SYSTEM_TEXT`): the project in short (one shape for every page, paths, a page as a list of nodes placed from its top left, the order drawn), the kinds with one node of each, links, states, animations, page numbers, templates, **how to design a slide** (one idea a page, a title at the top left of about 40 px, body words of 22 to 28 px and nothing under 16, margins of 60 px, few colors, the same title and footer on every page), and **how to work**: look first (`stateGet`, `projectOutline`, `pageRead`), make the change, then take a picture and mend what it shows wrong before saying it is done; save only when asked, and say when changes are not saved; never invent facts about the person for a CV-like slide (ask, or leave a marked placeholder); answer in the person's language.

**With every message** it is told where the person is (`slideAssistantContextTextGet`), in one line in front of what they typed: the place, the project open (id, title, pages, shape), the page on the canvas, unsaved or not, why the project may not be changed, what is asked about first. That line is never part of the instructions: a conversation is only added to.

## When the format of a project changes

**The tools, their descriptions, the catalog and the instructions are how a language model knows what a project is.** They say the format a second time, in words. So a change of the format, of a kind or of the editor is not done until this side is looked at too:

| what changed | look at |
| --- | --- |
| a new kind of the slide series, a new key of the data of one ([slide-kind.md](slide-kind.md)) | `SLIDE_ASSISTANT_KIND_LIST` (the catalog: its keys, its example) and the list of kinds in the instructions; the test fails on a kind of the catalog the instructions do not say |
| a kind of the base series worth using on a slide; what a text or a shape reads | the same; and what `slideAssistantChangeApply` warns about |
| the paths, the states, the animations, the numbers ([slide-project.md](slide-project.md)) | the instructions (*A project*, *Links, states, animations, numbers, templates*), the state and animation tools, `slideAssistantAnimationListRead` |
| a command of the editor (`SlideEditorStore`) | the tool over it, its kind, whether it is asked about first; the editor of the test (`slide-assistant.test.js`: `editorMake`), which has the same commands |
| what the canvas draws around a page while it is edited | the selectors a picture leaves out (`SKIP_SELECTOR_LIST` of `slide-assistant-shot.js`) |

## The state

| what | its truth |
| --- | --- |
| whether the panel is shown, where it stands, its width | the person's choice, in the browser (`slide.assistant.place`) |
| the model chosen, the key, where the key is kept | the person's, in the browser (`slide.assistant.*`: ai-utils `AgentServiceStore`) |
| what is asked about first | the parameters of the portal (the modes), and the person's choices in the browser (`slide.assistant.confirm`) |
| the conversations | their keeper; which one was open, in the browser (`slide.assistant.conversation.open`) |
| what is being typed, the pictures put in | the page, while it is open (`SlideAssistantStore.box`) |
| the projects | the library and the editors of the portal |

## Testing

- `npm test` runs `comp-mdx/assistant/slide-assistant.test.js` (`node --test`, no browser): the operations of a page (all or none, the refusals, the warnings, places from the top left of the page, a picture cut and put back), what a picture shows wrong, the animations read, the modes, and **every tool over an app in memory**: a project made, filled, numbered, saved; states and animations; a template kept and used; an example refused with the way out; what is asked about first; the picture a tool answers; what is said with each message. It also checks that every tool the instructions name is one, and that every kind of the catalog is said in the instructions and has an example the operations take.
- In a browser, the tools are run without a model through the handle of the portal ([slide-portal.md](slide-portal.md#a-handle-for-tests)): `window.slideApp.assistant.toolList.find(tool => tool.name === 'pageCreate').run({ … })`, then the project is looked at in the editor; `tool.confirmGet(args)` says what a call would ask.
- With a model: open the panel, paste a key (or sign in, in the product), and ask for a project.

## Files

```text
comp-mdx/assistant/
├── slide-assistant-tool.js          the commands of the app as tools; the catalog of kinds; the instructions;
│                                    what is said with each message; the hint of a conversation taken up again
├── slide-assistant-change.js        a page changed by operations, a page read, what a picture shows wrong,
│                                    the animations read (pure)
├── slide-assistant-confirm.js       what is asked about first: kinds, modes, the parameter of the portal (pure)
├── slide-assistant-host-portal.js   the portal as the host of the tools
├── slide-assistant-shot.js          the picture of the page on the canvas; the canvas waited for
├── slide-assistant-external.js      the parts of ai-utils the assistant is built of
├── SlideAssistantStore.js           the assistant of the portal: model, place, policy, conversations, the box;
│                                    useSlideAssistant
├── SlideAssistant.jsx, .css         the panel in its dock; the button of the bar; the camera of the box
└── slide-assistant.test.js          the operations, the tools over an app in memory, the policy
```

## Not here yet

- **Lines between nodes** (the connections of a diagram) have no tool: a page that has some keeps them, `pageRead` says how many, and a node a line ends on is not removed.
- **A picture is of the page in the editor.** A project that is only read has no canvas, so no picture: the way is a copy.
- **A part of the page dragged out** by the person (a frame over the canvas) is not offered: the camera puts the whole page.
- A registered component in a card is told to the model for a code block and a formula only; an MDX document in a card draws its lists and tables plainly, so a table is the kind `table`.
- Asked from the page, one provider: the Claude API. A conversation is not branched.
