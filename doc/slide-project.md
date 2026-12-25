---
title: Slide project format
description: The format of a project. A document of scenes with one mapping of its own, its paths, sections, the box of a page, states, animations, the links a project answers, page numbers, templates, partitions, and what is checked
---

# Slide project format

A project is **a document of scenes** of the card diagram framework's switch layer (`@react-doc/package/cloud-dev-vis/doc/card-diagram-flexible-switch.md`: `sceneList`, each scene a diagram with a path) **with one mapping of its own, `slide`**, at its top and on each page. Whatever draws scenes draws a project; what a project adds is read by `comp-mdx/project/`, which is pure: no page, no canvas, no library. This document is that format. Parent: [README.md](README.md).

<!--renderComp=DiagramText-->
```text
version: 1                       a document of scenes
title: The talk
featureList: [parametric-canvas] the drawing tools, while a page is edited
slide:                           THE PROJECT
  formatVersion: 1
  aspect: '16:9'                 the shape of every page
  pageWidth: 1280                how wide the box of a new page is
  numbering: { start, format, ruleList }
  sectionList: [{ path, label }] the words of the folders
  buildTargetList: [{ id, label, folderPath, entries: [{ pageId, label }] }]
sceneList:
  - path: /method/how            A PAGE: one scene
    label: How it works
    isTitleHidden: true          a page says its own title
    slide:                       THE PAGE, AS A SLIDE
      pageId: …                 stable within this project, assigned on first inclusion
      number: { isCounted, text }
      note: …
      animationList: [{ id, label, start, isLoop, stepList }]
      from: { kind, id, name }   the template it was made from
    diagram:
      nodes:
        - id: page   scene-box   its box: the default state
        - id: zoom   scene-box   a state
        - …                      what the page shows
```

## The keys

**Of the project** (`slide` at the top; `slideProjectInfoGet`):

| key | meaning | without it |
| --- | --- | --- |
| `formatVersion` | the version of this format | `1` |
| `aspect` | the shape of **every** page, width to height: `16:9`, `4/3`, or a number | `16:9` |
| `pageWidth` | how wide the box of a new page is, in the units of a diagram (200 at least). The height follows from `aspect` | `1280` (a page of 1280 × 720) |
| `numbering.start` | the number of the first counted page | `1` |
| `numbering.format` | how a page number is written ([Page numbers](#page-numbers)) | `{page}` |
| `numbering.ruleList` | `[{ section?, isCounted?, format }]`: another format for some pages | none |
| `sectionList` | `[{ path, label }]`: the words of a folder of the paths | a section is called by its segment |

`title` (the name of the project) and `featureList` are keys of a document of scenes. `featureList: [parametric-canvas]` offers the drawing layer of the framework in the editor: its tool bar, shapes and text, the tab Structure.

**Of a page** (a scene of `sceneList`):

| key | meaning | without it |
| --- | --- | --- |
| `path` | where the page is ([The paths](#the-paths)) | required |
| `label` | the name of the page: the tree, the path bar, the contents | the last segment of its path |
| `isTitleHidden` | the switch layer draws no title over the scene. A page says its own title, so every page made by the app has it `true` | the title is drawn |
| `diagram` | the page: `nodes` and `connections` of the card diagram format. **A scene without a diagram of its own (views, tabs) is no page** | no page |
| `slide.number.isCounted` | `false`: the page takes no number and shifts none (a cover, a section divider) | counted |
| `slide.number.text` | the number of this page, as words of its own (`A-1`, `Appendix`): shown as it is | by the project |
| `slide.note` | words for whoever presents; never drawn on the page | none |
| `slide.animationList` | the animations of the page ([Animations](#animations)) | none |
| `slide.from` | `{ kind: template, id, name }`: the template the page was made from. Written once, read by nothing | |

The order of `sceneList` is the order of the pages.

## The paths

<!--renderComp=DiagramText-->
```text
/{section}/{page}             a page: a scene of the document
/{page}                       a page at the top, in no section
/{part}/{section}/{page}      a page deeper: its section is the folder above it
/{section}/{page}/{state}     a state: the page seen through another box
/{section}                    a section: a folder, no scene of its own
```

- **A path names one thing** (`slidePlaceRead`): a page, a state of a page, a section, or nothing. A view (`@id`) or an item (`#id`) written after it is left out.
- **A segment** is lower case, letters and digits of any language, `-` between its words (`slideSegmentOf` makes one of a name: *How it works* is `how-it-works`). A page made where a path is taken gets the segment and a number (`how-it-works-2`).
- **The section of a page is the folder above it** (`slidePathParent`). Pages at the top have the section `''`. A section exists by a page in it, or by its entry in `slide.sectionList` (a section made first and filled after).
- **The path of a state** is the path of its page and the id of its box. The default state is the page itself and has the page's path (`slideStatePathOf`).
- **A page moved to another section takes the path of that section**, and every reference to it in the project is rewritten with it (the session of the framework's editor: `scenePathSet`).

## The box of a page

**A page is seen through a bounding box**: a node of the kind `scene-box` of the framework, the red frame of a scene. The **first** box of the diagram is the page: what a camera fits, what a still draws, what a sheet of a PDF shows.

```yaml
- { id: page, renderer: { type: scene-box }, position: { x: 0, y: 0 }, size: { width: 1280, height: 720 }, isPositionLocked: true, data: { name: Page, ratio: '16:9' }, handles: [] }
```

- **Every box of a project has the shape of the project** (`data.ratio`, the same words as `slide.aspect`). The framework keeps a box of a ratio in that shape while it is resized: its corners resize it, its bars say why they do not.
- **The same shape, not the same size.** A page of a project of 1280 may hold a box 640 wide: it is the page seen closer. So a camera always shows a shape that fills the stage, a sheet and a tile, whatever it is looking at.
- **The box of a page made by the app** has the id `page`, stands at `0, 0`, is `pageWidth` wide and locked in place (`slidePageBoxBuild`), so what stands on the page is placed from its top left corner.
- **Changing the shape of a project** (`aspectSet` of the editor) gives every box of every page the new shape, its width kept.
- A page with no box shows whatever it draws; it is said as a problem ([below](#what-is-checked)).

## States

**A state of a page is another bounding box of its diagram**: the second, the third. What a state is, is where the camera is: a translation and a zoom of the page, no more.

```yaml
- { id: zoom, renderer: { type: scene-box }, position: { x: 640, y: 200 }, size: { width: 560, height: 315 }, data: { name: The detail, ratio: '16:9' }, handles: [] }
```

`slideStateListGet(scene)` reads them: `[{ id, label, isDefault, rect }]`, the first the page (`isDefault`), `label` the `name` of the box. A state is reached by its path (`/method/how/zoom`), by a link (`state:zoom`), or by a step of an animation.

**A state is a scene to everything that draws scenes, and is never written as one** (`slide-provider.js`). The provider of a project answers the scenes of the document as they are written, and below each page its states:

<!--renderComp=DiagramText-->
```text
/method/how        the page: its diagram, as written     camera on the box page
/method/how/zoom   the state: THE SAME diagram, the box  camera on the box zoom
                   zoom put first among its boxes
```

The first box of a diagram is what its camera shows, so a state is the page's diagram with the boxes in another order. The same nodes with the same ids stand in both scenes; the switch layer morphs between two scenes by the ids of their nodes, so **on the way between a page and its state nothing moves but the camera**. And since a state has a path, a link goes to it, the path bar lists it under its page, the history of the viewport goes back from it, and the address of a play holds it.

## Animations

An animation of a page is **a way through its states, said beforehand** (`slideAnimationListGet`). It is of one page: its steps name states of that page.

```yaml
animationList:
  - id: walk                      # named by a link: animation:walk
    label: Closer, and back       # on its button (slide-state)
    start: next                   # link | next | enter
    isLoop: false
    stepList:
      - { state: zoom, second: 0.8, hold: 1 }
      - { state: '', second: 0.6, hold: 0 }      # '' is the page itself
```

| key | meaning | without it |
| --- | --- | --- |
| `id` | its name in the page; an animation without one is not read | |
| `label` | its words | its id |
| `start` | `next`: one step at each *Next* of the play; `enter`: by itself when the page is arrived at; `link`: when something of the page asks (`animation:{id}`) | `link` |
| `isLoop` | again from its first step after its last, without end | `false` |
| `stepList[].state` | the state the step goes to, by its id; `''` the page. A step may be written as the id alone | |
| `stepList[].second` | how long the way there takes | `0.6` |
| `stepList[].hold` | how long it stays there before the next step, in an animation that runs by itself | `1` |

A step naming a state the page does not have is left out when read, and said as a problem. What the play does with each `start` is in [slide-play.md](slide-play.md#next-and-back). The format is a list of steps on purpose: a step may come to say more than a state without changing what reads it.

## Links

A node, a part of a card or the label of a line may have a **link** (`link` of the framework). A link that starts with `/` is a path, and goes to that page or state. The project answers these words itself (`slideLinkResolve(project, pathCurrent, link)`), from where the reader is:

| link | goes to |
| --- | --- |
| `/method/how`, `/method/how/zoom` | that page, that state |
| `page:next`, `page:prev` | the page after, the page before (nothing at the ends) |
| `page:first`, `page:last` | the first page, the last |
| `page:7` | the page whose number is 7 (counted pages) |
| `state:zoom` | that state of this page |
| `state:` | this page, whole: its default state |
| `state:next`, `state:prev` | the next state of this page, the one before, around |
| `animation:walk` | that animation of this page, started |
| `focus:diagram/api` | in Play, enlarge the object or group named `api` within the bounds of `diagram` |
| `focus:` | restore the whole diagram |
| `overview:` | every page at once |

A link that is none of these is not the project's (`null`): an address (`https://…`) is the page's, `box:{id}` the framework's (the camera on a region of the scene shown). The words a menu offers are `SLIDE_LINK_WORD_LIST`. Who acts on the answer is whoever shows the project: the play does all of them; a project read in a viewport goes to pages and states.

## Page numbers

**The number of a page is words made from a format** (`slide-number.js`). A format is a text with values in braces:

| token | says |
| --- | --- |
| `{page}` | the number of the page among the counted pages, from `numbering.start` |
| `{pageCount}` | how many pages are counted |
| `{index}` | the place of the page among all of them, counted or not, from 1 |
| `{section}`, `{sectionCount}` | the number of its section, from 1; how many sections. Only sections holding a counted page take a number, so a cover outside every section shifts none |
| `{sectionLabel}` | the words of its section |
| `{pageInSection}`, `{pageInSectionCount}` | its number among the counted pages of its section; how many there are |
| `{pageLabel}`, `{title}` | the name of the page; the title of the project |
| `{state}` | the name of the state shown (nothing for the page itself) |

A number may say how it is written: `{page:02}` two digits (`07`), `{page:roman}` `vii`, `{page:ROMAN}` `VII`, `{page:alpha}` `g`, `{page:ALPHA}` `G`. A token a format does not know stays as written.

**Which format wins**, first to last (`slideNumberTextGet(project, path, formatOwn)`):

<!--renderComp=DiagramText-->
```text
1  the page's own words        slide.number.text of the page: shown as they are
2  the format of whoever asks  a page number card with a format of its own
3  a rule of the project          the first of numbering.ruleList fitting the page
4  the format of the project      numbering.format, else {page}
```

A page that is not counted says nothing, unless it has words of its own or a rule of the project is about such pages (`isCounted: false` in the rule).

**A rule** is `{ section?, isCounted?, format }`: the pages of a section (and of the sections below it), the pages counted or not, written in another format. So the logic of a project's numbers is data of the project:

```yaml
numbering:
  start: 1
  format: '{page} / {pageCount}'                       # 7 / 24
  ruleList:
    - { section: /appendix, format: 'A-{pageInSection}' }   # the appendix: A-1, A-2
    - { isCounted: false, format: '{sectionLabel}' }        # a divider not counted says its section
```

| wanted | format |
| --- | --- |
| 7 | `{page}` |
| 7 / 24 | `{page} / {pageCount}` |
| 07 | `{page:02}` |
| 2.3 (section, page in it) | `{section}.{pageInSection}` |
| Method · 7 | `{sectionLabel} · {page}` |
| vii | `{page:roman}` |

## Page templates

A template is a library item of kind `template`. The original single-page format uses `scene`. The reader also accepts version 2, with one or both of the following parts.

- `pageList` holds complete scenes in project order. The source paths let the inserter redirect links to the new pages and their states. It allocates all destination paths before rewriting links. Links outside the copied set keep their original targets.
- `objects` holds `nodes`, `connections` and optionally `measured` sizes for positioning. Selection includes the descendants of groups and internal lines. Selecting a line includes its attached nodes. The page box stays behind. Insertion resolves ID collisions, updates memberships and endpoints, translates the drawing and preserves container-local positions.

The other fields are `formatVersion: 2`, `label`, `description`, `folder`, `aspect` and `pageWidth`. A folder is a slash-separated library path independent of project sections.

`slide-template.js` builds snapshots and copies. Pages adapt to the destination aspect and size through `slidePageFromTemplate`. Text keeps its font size. Loose objects keep their size. Home places loose objects on a separate page. The editor puts them on the active page. A copied page can record provenance in `slide.from`. Rendering and editing never require a lookup of the template.

## Pictures held aside

This section describes the single-document editor. The [virtual folder format](slide-folder.md) stores media separately and refers to it by name. Its local converter and Souko adapter share the same parser.

**A picture of a project is kept in the project itself, as text** (the `src` of a `card-image`: a data: url), so a project is one text that needs nothing else wherever it goes. **While a project is edited, its large pictures are held aside** (`project/slide-picture-hold.js`): the project the editor works on names each by a short url of the browser (a blob: url, which draws as any url does), and the project that is kept, taken away or given to another place has them written back.

<!--renderComp=DiagramText-->
```text
kept: the library, a file taken away              edited: the session of an editor
src: data:image/jpeg;base64,/9j/4AAQ…  (7 MB)     src: blob:https://…/3c0e…  (60 letters)

     a project opened, read again, a template inserted, nodes given  ──►  held
     held  ──►  Save, a template kept (the library), Export (valueWhole)
```

Why: a photograph is millions of letters of the text of its page, and the editor reads that text, writes it again, compares it and keeps a state of it for undo at every change. With the pictures in the text, one photograph of 7 MB made every change of its page freeze about 0.3 s and every change of page about 0.9 s; held aside, a page with photographs changes as any other.

- **One table for the tab**, url to data: url and back, by content: the same picture twice is one url. A picture is held when it is a data: url of at least `SLIDE_PICTURE_HOLD_MIN` letters (4096): an icon stays where it is.
- **What the session holds is the project held**: `editor.value`, `editor.text` (what tells one state of the project from another), the two histories, the clipboard of the tab. Everything this page draws from it (the canvas, a still, the play) draws the held picture.
- **What comes in is held where it comes in** (`SlideEditorStore`): the project as it opens and as it is read again after it was written elsewhere, a template inserted, a page made of nodes given (the assistant's), a picture chosen from a file (`pictureChoose`).
- **What is kept is written back in ONE place**: every text the library takes passes `SlideLibraryStore.textKeptOf` (`itemAdd`, `projectSave`), whoever hands it over, so nothing kept names a held picture. A file taken away is made of `editor.buildValueWhole`.
- **A project is never written without a picture.** A url of a picture held nowhere (the tab that held it is gone) refuses the writing: Save fails with why, and the project as last saved stays.
- **Written back, a long text is on one line**: folded every eighty letters, a photograph was half as long again, and slow to read.
- **Whether a `src` is a picture of the project itself** (a button opening it larger, the choices of a link) is asked of `slidePictureSrcIsOwn`: a data: url of an image, or a picture held.

## Partitions

A project and a template are data items of an object of the type `slide.library` (`type.yaml`), in one of its partitions:

| partition | holds | kept |
| --- | --- | --- |
| `example` | the projects and templates the app brings: read, played, copied to start from | in git, with the package. Written from `example/` by `script-page/example-write.mjs` |
| `real` | a person's own projects and templates (*My projects*) | out of git. Files of this machine where the package is served alone; **bound to a storage point by the page of the product**, so each account's are kept at the storage service ([slide-product.md](slide-product.md)) |
| `playground` | what is tried out | out of git |

A page that can write nowhere (a static site) keeps a person's projects in their browser instead; the portal says where they are kept ([slide-portal.md](slide-portal.md#what-is-kept)).

## What is checked

`slideProjectProblemListGet(project)` says what of a project does not fit its own rules: `[{ pagePath, nodeId?, kind, message }]`.

| kind | the problem |
| --- | --- |
| `box-missing` | a page has no box: what a camera shows of it is whatever it draws |
| `box-size` | a box has no size of its own |
| `box-ratio` | a box is not of the shape of the project |
| `animation-state` | an animation names a state its page has not |

**Nothing is repaired unasked.** A project that has a problem is drawn, played and saved as it is. The editor says each problem where its page is, and offers what repairs it: *Give it a box*, *Fit* (the box given the shape of the project again, its width kept: `slideBoxFitGet`). The examples of the package are checked harder before they are written (`script-page/example-write.mjs`: every node of a known kind and inside its page, every link leading somewhere, every line joining handles that are there).

## The font

A page is drawn in the font the page brings (`--font-sans`: Geist), wherever it is drawn: the editor, the play, a tile, a sheet. The framework draws a diagram in the sans-serif of the reader's system unless a host says otherwise (`--doc-vis-font`), and those differ in width: words that fill two lines on a Mac take three on Windows and run into what stands under them. `Slide.css` says it for the app. Characters the font does not have (Japanese, Chinese) are still the system's, so leave a line of room under a text that nearly fills its last line.

## Cards read from afar

A page is read from across a room. A `text` and a `shape` say the size of their words (`textPx`); every other card (a table, a note, a code block in a `card-comp`) draws them at the size of a diagram, 11 to 13 px, so on a page of 1280 it needs the framework's `scale` beside its data, 1.5 or more: `size: { width: 960 }, scale: 1.6`. The width is the one drawn, and what is in the card gets the room of a card of 600 (`@react-doc/package/cloud-dev-vis/doc/card-diagram-impl.md#the-scale-of-a-node`). The templates *Comparison table* and *Code* are made so.

## A small project

Three pages: a cover that is not counted, a page of the section *Method* with a state and an animation walked by *Next*, a page of the section *Appendix* numbered by a rule. Their numbers read nothing, `1 / 2` and `A-1`.

```yaml
version: 1
title: The talk
featureList: [parametric-canvas]
slide:
  formatVersion: 1
  aspect: '16:9'
  pageWidth: 1280
  numbering:
    start: 1
    format: '{page} / {pageCount}'
    ruleList:
      - { section: /appendix, format: 'A-{pageInSection}' }
  sectionList:
    - { path: /method, label: Method }
    - { path: /appendix, label: Appendix }
sceneList:
  # a page at the top, outside every section: the cover, not counted
  - path: /title
    label: Title
    isTitleHidden: true
    slide: { number: { isCounted: false } }
    diagram:
      nodes:
        - { id: page, renderer: { type: scene-box }, position: { x: 0, y: 0 }, size: { width: 1280, height: 720 }, isPositionLocked: true, data: { name: Page, ratio: '16:9' }, handles: [] }
        - { id: title, renderer: { type: text }, position: { x: 128, y: 260 }, size: { width: 1024, height: auto }, data: { text: The talk, textPx: 64, weight: bold, align: center }, handles: [] }
        - { id: start, renderer: { type: slide-nav }, position: { x: 598, y: 600 }, data: { buttonList: [next] }, handles: [] }

  # a page of the section Method, with a state (zoom) and an animation walking to it and back
  - path: /method/how
    label: How it works
    isTitleHidden: true
    slide:
      note: Say the two steps first, then go closer.
      animationList:
        - id: walk
          label: Closer, and back
          start: next
          stepList:
            - { state: zoom, second: 0.8, hold: 1 }
            - { state: '', second: 0.6, hold: 0 }
    diagram:
      nodes:
        - { id: page, renderer: { type: scene-box }, position: { x: 0, y: 0 }, size: { width: 1280, height: 720 }, isPositionLocked: true, data: { name: Page, ratio: '16:9' }, handles: [] }
        - { id: zoom, renderer: { type: scene-box }, position: { x: 640, y: 200 }, size: { width: 560, height: 315 }, data: { name: The detail, ratio: '16:9' }, handles: [] }
        - { id: where, renderer: { type: slide-path }, position: { x: 48, y: 24 }, size: { width: 720, height: 26 }, data: {}, handles: [] }
        - { id: heading, renderer: { type: text }, position: { x: 48, y: 72 }, size: { width: 900, height: auto }, data: { text: How it works, textPx: 40, weight: bold }, handles: [] }
        - { id: step, renderer: { type: shape }, position: { x: 96, y: 260 }, size: { width: 360, height: 160 }, style: { fill: blue }, data: { shape: rounded, text: The whole }, handles: [{ id: out, direction: out, anchor: { side: right } }] }
        - { id: detail, renderer: { type: shape }, position: { x: 720, y: 260 }, size: { width: 400, height: 200 }, style: { fill: amber }, link: 'state:zoom', data: { shape: rounded, text: The detail (click to go closer) }, handles: [{ id: in, direction: in, anchor: { side: left } }] }
        - { id: number, renderer: { type: slide-number }, position: { x: 1072, y: 668 }, size: { width: 160, height: 28 }, data: { align: right }, handles: [] }
      connections:
        - { id: leads, source: { nodeId: step, handleId: out }, target: { nodeId: detail, handleId: in } }

  # a page of the section Appendix: numbered by the rule of the project (A-1); a code block, a
  # component of a document, held by a card
  - path: /appendix/data
    label: The data
    isTitleHidden: true
    diagram:
      nodes:
        - { id: page, renderer: { type: scene-box }, position: { x: 0, y: 0 }, size: { width: 1280, height: 720 }, isPositionLocked: true, data: { name: Page, ratio: '16:9' }, handles: [] }
        - { id: heading, renderer: { type: text }, position: { x: 48, y: 72 }, size: { width: 900, height: auto }, data: { text: The data, textPx: 40, weight: bold }, handles: [] }
        - id: code
          renderer: { type: card-comp }
          position: { x: 48, y: 180 }
          size: { width: 560, height: auto }
          data:
            comp: Code
            lang: python
            raw: |
              rows = load("measure.csv")
              print(len(rows))
          handles: []
        - { id: number, renderer: { type: slide-number }, position: { x: 1072, y: 668 }, size: { width: 160, height: 28 }, data: { align: right }, handles: [] }
        - { id: back, renderer: { type: slide-nav }, position: { x: 48, y: 660 }, data: { buttonList: [first, prev] }, handles: [] }
```

The functions that read it are in `comp-mdx/project/slide-project.js` (`slidePageListGet`, `slideSectionListGet`, `slideStateListGet`, `slideAnimationListGet`, `slideLinkResolve`, `slideOutlineGet`: a project said in few words, for the tree of the editor and the assistant) and `slide-number.js`; `slide-project.test.js` reads them case by case.

## Build targets

A target stores an ordered list of page IDs and the last known label for each ID. The target's `folderPath` and optional `beforePath` place it in the tree. They do not limit which pages it can reference. Older projects need no migration. A page gets an ID when it first joins a target. Duplicating a page or instantiating a template drops the original ID.

`comp-mdx/project/slide-build.js` resolves the list to a temporary project for the player, overview and export. The first live entry becomes its root. Page numbers and relative navigation follow the output order. An absolute path or a link to a page state keeps its destination. The editor rewrites paths on moves. Numeric page links resolve against the source before output numbering is applied. Missing and excluded destinations produce warnings. Their links are inactive in the output. External URLs are unchanged.

A deleted entry remains in its original position and contributes no page to the output. Undoing the deletion restores its reference. Creating a new page at the old path leaves that entry deleted.
