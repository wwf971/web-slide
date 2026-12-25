---
title: Slide
description: Projects, pages, build targets and templates in the Slide editor
---

# Slide

A **project** contains pages, folders, assets and build targets. Each **page** has its own canvas. A **build target** picks pages from a project and sets their playback and export order. Editing a source page updates every build target that uses it.

Slide is a react-doc package. It uses the card diagram framework in `cloud-dev-vis` to draw and edit text, shapes, pictures, tables and embedded components.

## The concepts

<!--renderComp=DiagramText-->
```text
Project
├── Page                      /title
├── Folder                    /method
│   ├── Page                  /method/how
│   │   ├── Content           Text, pictures and diagrams
│   │   ├── States            Camera positions on the canvas
│   │   └── Animations        Transitions between states
│   └── Build target          A short presentation
├── Build target              The full presentation
└── Assets                    Files shared by pages

Home                          Projects, examples and templates
Editor  /project/{id}         Resources, canvas and edit panel
Player  /build/{id}/{target}  Selected pages in output order
```

- A **project** is a *document of scenes* of the framework's switch layer (`@react-doc/package/cloud-dev-vis/doc/card-diagram-flexible-switch.md`) with one mapping of its own, `slide`. Whatever draws scenes draws a project; what a project adds is its shape, its numbers, its sections, the states and animations of a page ([slide-project.md](slide-project.md)).
- A **page** is one scene, with a path. **Every page of a project has the same shape** (`slide.aspect`: 16:9, 4:3, …), not the same size: a page is seen through a box of that shape, and a box may be anywhere and of any size in the diagram.
- A **folder** groups resources and may contain other folders. In the scene format, `slide.sectionList` labels paths such as `/method` for the page `/method/how`.
- A **state** of a page is another bounding box of the page's diagram: what the camera shows there. The first box is the page itself, the **default state**; every other one is a state, at the path of the page and its id (`/method/how/zoom`). All of them have the shape of the project, so the way from one to another is a translation and a zoom of the camera, and nothing else moves.
- An **animation** of a page is a way through its states, said beforehand: steps, each a state, how long the way there takes and how long it is held. It runs step by step at each *Next*, by itself when the page is shown, or when something of the page asks. It is not the animation layer of the framework, which moves the things of one diagram.
- A **template** stores an ordered set of pages, selected objects or both. Insertions are independent copies. Use folders to organize templates across projects.
- **Storage.** The default library stores each personal project as a single document. The [virtual folder format](slide-folder.md) separates pages and assets. The portal can opt into versioned storage in Souko. See [storage options](slide-portal.md#what-is-kept).

## Two kinds of things on a page

What stands on a page is one of two kinds of things, and a new thing is one or the other.

**1. Kinds native to the card diagram framework**: nodes of a diagram, drawn by a kind of a node registry (`comp-mdx/kind/slide-registry.js`).

| series | kinds | what they know |
| --- | --- | --- |
| the **base series** of the framework, with its drawing layer | words (`text`), shapes (`shape`), pictures (`card-image`), tables, notes, color blocks, the bounding box (`scene-box`), lines between them, groups, stacks | nothing of a project: they are the kinds of every card diagram |
| the **slide series** of this package | `slide-number`, `slide-path`, `slide-nav`, `slide-progress`, `slide-toc`, `slide-state` | **where they stand among the scenes**: the page they are on, the pages beside it, its section, its states |

A kind of the slide series is a **delegate** in the framework's sense (`@react-doc/…/card-diagram.md`, *what is put into a diagram is a delegate*): it shows what the project says of its page (a number, a path, a list) and passes a click on as a link (`page:next`, `state:zoom`). It decides nothing and changes nothing; the project, and whoever plays it, answer ([slide-kind.md](slide-kind.md)).

**2. General MDX components of a document**: a code block, a formula, a table, a text diagram, a todo list, any component registered with the page. They know nothing of projects, and are the same component in a document, in any card diagram and on a page of a project. A page holds one in the framework's card **`card-comp`** (*a component in a card*: the node writes what a block of a document writes, `comp`, `lang`, `raw`), made in the editor with the slash of a document after `/card-comp/`.

**Where a new thing goes:**

| the thing | it is | so |
| --- | --- | --- |
| needs to know the scenes (its page, the page count, a section, a state) | a **kind of the slide series** | a kind in `comp-mdx/kind/slide-kind.jsx`, reading the project through `useSlideHere()` |
| shows or edits content of its own, wherever it stands | an **MDX component** | a component of a package of react-doc, registered with the page; it is then usable in every document and every diagram, and on a page through `card-comp` |
| is a way of drawing every diagram may use (a text of any size, a box that keeps a ratio) | a **capability of the framework** | changed in `cloud-dev-vis`, named generically, never for this app |

**Nothing of slides is in the framework.** The framework draws and edits diagrams and never knows what one means to an application (`@react-doc/…/card-diagram.md`, *no application's meaning in the framework*). A project is this package's reading of a document of scenes: its pages, sections, states, numbers and animations are read here (`comp-mdx/project/`), and the framework got only capabilities any host of scenes may use: scenes drawn still and taken away as pages, a viewport whose cameras fit with no margin, a bounding box that keeps a ratio, words of a size and a color of their own (`@react-doc/…/card-diagram-flexible-switch.md#scenes-as-pages`).

## The package

<!--renderComp=DiagramText-->
```text
web-slide/                   the repository is the package
├── doc-package.yaml         name: slide; needs cloud-dev-vis, ai-utils
├── type.yaml                slide.library resources,
│                            the partitions, the portal studio
├── package.json             marks .js as ES modules for node; npm test
├── product.yaml             the product Slide (page-id.yaml: an id of its page)
├── doc/                     this document and the design documents
├── comp-mdx/
│   ├── slide-app.js         the key of the app, its partitions and kinds
│   ├── slide-external.js    the parts of react-doc and the framework, named once
│   ├── slide-kit.js         the Material UI kit of react-comp-misc, named once
│   ├── project/             a project as data: pure, no page, no canvas
│   │   ├── slide-project.js   paths, pages, sections, states, animations,
│   │   │                      links, templates, checks, an outline
│   │   ├── slide-number.js    the number of a page, as words
│   │   └── slide-provider.js  the scenes of a project: a state made a scene
│   ├── kind/                the slide series: kinds that know the project
│   │   ├── slide-kind.jsx     the six kinds
│   │   ├── SlideContext.js    what a card is told
│   │   └── slide-registry.js  the base series and the slide series, as one
│   ├── view/                a project drawn, not changed
│   │   ├── slide-scene-store.js  the store of the scenes of a project
│   │   ├── SlidePlay.jsx      the play; SlidePlayStore.js: Next, Back, links
│   │   ├── SlideViewer.jsx    a project read: its tree, its pages
│   │   ├── SlideOverview.jsx  every page at once, as tiles
│   │   ├── SlideStill.jsx     pages drawn still, small: tiles of a gallery
│   │   └── SlideExport.jsx    a project taken away: PDF, print, one html file
│   ├── portal/              the portal Slides
│   │   ├── SlidePortal.jsx    the places and the address; SlideHome.jsx
│   │   ├── SlideEditor.jsx    the editor: SlideTree, SlidePanel, SlideTemplate
│   │   ├── SlideEditorStore.js   one project being edited
│   │   └── SlideLibraryStore.js  what there is, and where it is kept
│   ├── assistant/           the assistant: the editor as the tools of a model
│   └── i18n/                the words of the app: English, Japanese, Chinese
├── example/                 the example projects and templates, as written
├── script-page/             object-create, example-write, product-page (.mjs)
├── .doc-page/               the doc page of the package: entry, side panel, the
│                            service it may use, the object Slides and its items
└── legacy/                  what the repository held before the package
```

`project/` is pure and imports nothing of a page: the tests read it without a browser, and the assistant and the scripts use the same functions the editor does. Every component imports react-doc and the framework through `slide-external.js`, and Material UI through `slide-kit.js`, so the package names each library in one file.

## Running it on this machine

| command | what runs |
| --- | --- |
| `launch-dev slide` | the package served alone as a doc page by react-doc's development server, port **45264**. The address opens the portal Slides (`PortalDefault` of `.doc-page/entry.yaml`); a link to a document still opens the document. Projects made here are files of the partition `real` of the object, which git ignores |
| `launch-dev conversation-local`, then `launch-dev slide-assistant` | the same page on port **45265**, with the package of react-doc that brings the type of its service backend, so the assistant asks a model through the conversation service of this machine (`.doc-page/service.yaml`). Served with `launch-dev slide` alone, the assistant asks a model from the page, with a key of the reader's own ([slide-assistant.md](slide-assistant.md)) |
| `npm test` | the tests of `project/`, of the library, of the words and of the assistant (`node --test`): paths, pages and sections, states, animations, links, page numbers, templates, the checks of a project |

**The examples are written, then made items.** The example projects and templates are yaml files of `example/project/` and `example/template/`. `script-page/example-write.mjs` checks every file (a document of scenes, every page with its box first and inside its page, every node of a known kind, every link leading somewhere) and writes each as a data item of the partition `example` of the object, by the routes of the development server; `--check` checks only. The object itself was made once by `script-page/object-create.mjs`, which also made the address of the page open its portal. Both run from react-doc's `main/frontend`:

```sh
cd {react-doc}/main/frontend
node --import tsx --import ./src/lib/node-test-register.js {package}/script-page/example-write.mjs [--check] [--force]
```

## The documents

| document | about |
| --- | --- |
| [slide-project.md](slide-project.md) | the data: a project as a document of scenes, its paths, sections, the box of a page, states, animations, links, page numbers, templates, partitions, what is checked |
| [slide-folder.md](slide-folder.md) | Virtual folder format, external media, parsing rules, local conversion and versioned storage in Souko |
| [slide-kind.md](slide-kind.md) | the slide series: the six kinds, their data, what a click does, what a card is told, the registry, adding a kind |
| [slide-portal.md](slide-portal.md) | the portal: its places and its address, Home, the editor (resource tree, canvas, edit panel), saving, templates, stills, what is kept and where, languages, its stores |
| [slide-play.md](slide-play.md) | the play mode: the stage, the keys, Next and Back, animations, every page at once, the path bar over the stage and the path bar on a page; a project read without being changed |
| [slide-export.md](slide-export.md) | a project taken away: a PDF, a print, one html file with a player, a page for each state |
| [slide-assistant.md](slide-assistant.md) | the assistant: a language model working in the editor through the editor's own commands |
| [slide-product.md](slide-product.md) | the package as a product of a remote backend: people sign in, their projects and conversations are kept for their account |

## Left for later

- **The tree moves pages only.** A state is not dragged in the tree (it is ordered by its box in the diagram), a section is neither dragged nor put in another, and a new section is made at the top: a section inside a section is read and shown, and made by writing its paths.
- **The rules of page numbers are data.** The edit panel sets the format and the first number of a project; `slide.numbering.ruleList` is written in the project (by hand, or by the assistant).
- **The html file is stills.** A component in a card (a code block, a table) is drawn as it was when the file was made and does nothing more; of the animations, the one walked by *Next* is in the file, at one speed; `overview:`, `animation:{id}` and `page:{number}` links do nothing there ([slide-export.md](slide-export.md#one-html-file)).
- **No view for the presenter.** The notes of a page are kept and typed, and shown nowhere while a project is played.
- **No link to a project.** A project is its owner's: there is no public address of one, and no link of an account to hand the app to somebody else.
- **YAML import.** The portal has no YAML import button. The library exposes `projectCreateFromText` for scripts.
- **Two places apart.** Projects kept in a browser are not taken over when the same person signs in at the product.
