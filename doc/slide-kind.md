---
title: The slide series
description: The seven kinds of the package that know the project they stand in (page number, path bar, page buttons, progress, contents, states, citations), their data, what a click does, what a card is told, the registry, and how a kind is added
---

# The slide series

The kinds of this package: **cards native to the card diagram framework that know where they stand among the scenes**. Each shows something the project says of the page it is on, and passes a click on as a link. What a page merely shows (words, a shape, a picture, a code block, a table) is no kind of this series: it is a kind of the framework's base series, or a component of a document held by a card ([Two kinds of things on a page](README.md#two-kinds-of-things-on-a-page)). Parent: [README.md](README.md).

<!--renderComp=DiagramText-->
```text
┌───────────────────────────────────────────────────────────────────────┐
│ The talk › Method › How it works                         slide-path   │
│                                                                       │
│   1 Method ............ 1          [ The page | The detail | ▶ Walk ] │
│   2 Results ........... 4            slide-state                      │
│   slide-toc                                                           │
│                                                                       │
│ ‹ ›  slide-nav                                         3 / 24         │
│▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬╷▬▬▬▬▬▬▬▬▬▬░░░░░░░░░░░░░░╷░░░░░░░░░░░  slide-number    │
└──────────────── slide-progress ───────────────────────────────────────┘
```

| kind | label in the editor | shows | a click |
| --- | --- | --- | --- |
| `slide-number` | Page number | the number of its page, in a format | nothing |
| `slide-path` | Path bar of the page | the project, the sections, the page, the state shown | a segment goes there |
| `slide-nav` | Page buttons | buttons to the pages beside it | goes to that page; every page at once |
| `slide-progress` | Progress of the project | a bar filled as far as the project is gone through | nothing |
| `slide-toc` | Contents | the sections of the project, or the pages of this section | a row goes there |
| `slide-state` | States of the page | the states of its page and its animations, as buttons | shows that state; starts that animation |
| `slide-citations` | Citations | a page-numbered list of sources | opens a publication or web page |

**Each is a delegate** (`@react-doc/package/cloud-dev-vis/doc/card-diagram.md`, *what is put into a diagram is a delegate*). A card reads the project and the path it is drawn at, draws, and marks what can be clicked with the link it stands for (`data-switch-link`). The viewport gives a click to whoever holds the scenes, who decides what it does ([Links](slide-project.md#links)). No card changes the project, moves a camera or keeps a state of its own. So the same card is right in the play, in a project read, in a thumbnail and in a file taken away, each answering the link its own way.

**In the editor a card answers no link**: a click selects it, as any node. Where it has nothing to show there (a page not counted, a page with one state), it shows faint words saying what it is, so it can be found and selected.

## The kinds

Every kind takes the anchors of a node on its four sides (`body`), so a line may be drawn to it. `textPx` (8 to 120) and `textColor` (`#rgb`, `#rrggbb`, `#rrggbbaa`) are the size and the color of its words where the table lists them; without `textColor` it takes the color of the words around it.

### `slide-number`: the number of the page

| data | meaning | default |
| --- | --- | --- |
| `format` | a format of its own (`{page} / {pageCount}`, `{section}.{pageInSection}`: [Page numbers](slide-project.md#page-numbers)) | the project's |
| `align` | `left`, `center`, `right` | `right` |
| `textPx`, `textColor` | | 16 px |

It shows what `slideNumberTextGet` answers for the page it is on: the page's own words if it has some, else its own format, else a rule of the project, else the project's format. On a page that is not counted it shows nothing (in the editor a faint `#`). A new one is 160 × 28.

### `slide-path`: where the page is

The path bar, on the page: one segment for the project, one for each section above the page, one for the page, one for the state shown.

| data | meaning | default |
| --- | --- | --- |
| `isProjectShown` | starts with the title of the project | `true` |
| `isStateShown` | ends with the state shown, when it is not the page itself | `true` |
| `textPx`, `textColor` | | 14 px |

| segment | a click |
| --- | --- |
| the project | the first page (`page:first`) |
| a section | the first page of that section |
| the page, while a state of it is shown | the page whole (`state:`) |
| the page, shown whole; the state | nothing: it is where the reader is |

It is one of the two answers to *where am I* while a project is played; the other is the path bar of the viewport over the stage ([slide-play.md](slide-play.md#where-am-i-two-path-bars)). A new one is 520 × 26.

### `slide-nav`: to the pages beside it

| data | meaning | default |
| --- | --- | --- |
| `buttonList` | some of `first`, `prev`, `next`, `last`, `overview`, in the order drawn | `[prev, next]` |
| `size` | the size of an icon, 10 to 96 px | 20 |
| `textColor` | the color of the icons | |

Each button is a link (`page:first`, `page:prev`, `page:next`, `page:last`, `overview:`). **A way that leads nowhere from here is drawn faint and does nothing** (the page before the first, the page after the last). It is as wide as its buttons.

### `slide-progress`: how far the project is gone through

| data | meaning | default |
| --- | --- | --- |
| `isSectionMarked` | a mark where each section begins | `true` |
| `color` | the color of the filled part (`#rgb`, `#rrggbb`, `#rrggbbaa`); the rest of the bar is a tint of it | a blue (`#2563eb`) |

A bar filled by the place of the page among all pages: empty on the first, full on the last. A new one is 640 × 6; its smallest is 40 × 2.

### `slide-toc`: the contents

| data | meaning | default |
| --- | --- | --- |
| `scope` | `project`: the sections of the project, each leading to its first page (pages at the top are in no section, and are not listed); `section`: the pages of the section of this page | `project` |
| `isNumbered` | each row with the page number it leads to (as `{page}`) | `true` |
| `textPx`, `textColor` | | 20 px |

The row of the section (or the page) the reader is in is marked. A row is a link to its page. A new one is 420 × 240.

### `slide-state`: the states of the page

| data | meaning | default |
| --- | --- | --- |
| `isAnimationShown` | the animations of the page after its states, each a button | `true` |
| `textPx`, `textColor` | | 14 px |

One button a state, the first the page itself, the one shown pressed (`state:` and `state:{id}`); then one button an animation that has steps (`animation:{id}`). A page with one state and no animation shows nothing. A new one is 320 × 32.

### `slide-citations` and the reference list

Search for **Citations** in the create panel. Select the list and use **Add citation** in Selection to append a source. The arrows change its position. A reference accepts a description, an HTTP(S) link or a DOI. Links open in a new tab in presentation mode. The entries are kept in the project.

The `entries` array contains `{ text, url, kind, index }` objects. Automatic type detection recognizes URLs and DOIs. You can specify `paper`, `web` or `data`. The stack offers numeric, alphabetic, type-prefixed, bullet and unnumbered styles. A custom index on one entry overrides its automatic label. Start at zero to continue from the preceding stack in page document order, or choose a positive starting number. Manual labels still occupy one position.

**Shrink to fit** measures the wrapped text and uses the largest size from 8 px through the configured font size that fits. Red at the bottom in the editor indicates overflow. Increase the box height or split the references when this happens. The original font size remains available when the box grows.

## What a card is told

A card of the series needs two things: **the project** (the document, as a value) and **the path it is drawn at** (a page, or a state of one). It gets them from whoever draws it, through `useSlideHere()` (`kind/SlideContext.js`):

| drawn | the project | the path |
| --- | --- | --- |
| in a viewport of scenes: the play, a project read, a still, a sheet | the provider of the scenes carries it: `provider.slideProjectGet()` (`slide-provider.js`) | **the scene the card is drawn in**: the presentation of the framework's `SwitchContext` |
| in the editor of one page | the host of the editor gives `SlideProjectContext`: `{ valueGet(), pathGet() }` (`SlideEditor.jsx`) | the page on the canvas |
| in a tile of a gallery (Home, the templates) | the project the page is of, or one made up for a template: `SlideProjectContext` with `isOwnProject` (`SlideStill.jsx`), before the provider's | the page in that project |

**The path is the scene the card is drawn in, never the scene the viewport shows.** A page drawn inside another scene (a thumbnail of every page at once, a tile of a gallery, an embedded scene) is drawn with its own presentation, so its number card says its own number and its path bar its own path, not those of what holds it. And since a state is a scene of its own path ([States](slide-project.md#states)), a card on a page shown at a state knows the state: the path bar ends with it, the button of that state is pressed.

Both values are read while the card draws, so a card follows the project as it is edited: a page moved renumbers every number card at once.

## The registry

`kind/slide-registry.js` builds two registries with the framework's own builders:

| registry | holds | used by |
| --- | --- | --- |
| `slideNodeRegistry` | every kind of the base series of the framework, its arrangers and its features (the drawing layer), and the seven kinds of the slide series | the base of the next |
| `slideSwitchRegistry` | the same with the kinds of the switch layer (a scene inside a card, a link to a scene, a stack of scenes) | everything that draws a project: the editor, the play, the stills, the sheets |

So a page may hold whatever a card diagram holds, and the create panel of the editor offers the seven kinds beside the others, each with its description and its words to find it by (*page*, *breadcrumb*, *agenda*, *zoom*).

## Adding a kind

A new kind belongs here only if it needs the scenes ([where a new thing goes](README.md#two-kinds-of-things-on-a-page)). Then:

1. Declare it in `kind/slide-kind.jsx` as the seven are: `type` (`slide-…`), `label`, `contract` (`anchorListGet`, `sizeDefault`, `sizeMin`, `dataNormalize`, `propertyList`), `Card`, `create` (a description, an icon, the words it is found by, `nodeCreate`), and add it to `slideNodeKindList`.
2. **Read, never write.** The card calls `useSlideHere()` and the functions of `project/` (`slidePlaceRead`, `slidePageListGet`, `slideLinkResolve`), draws, and puts `data-switch-link` on what is clicked, with a link the project answers ([Links](slide-project.md#links)). A new thing to do is a new word of `slideLinkResolve`, answered by the play, not a handler in the card.
3. **Both ways of being told.** It reads its data through the editor where there is one (`editor.store.nodeGet(nodeId).data`), draws no link in the editor, and shows faint words there when it has nothing to show.
4. **It is drawn still too**: in a thumbnail and on a sheet it gets no pointer and no second frame, so what it shows is in its first draw.
5. Name it in the list of known kinds of `script-page/example-write.mjs` (`KIND_SLIDE_LIST`), in the words the assistant is told, and in the table above.
6. Go through the checklist of the framework, which holds for every kind: `@react-doc/package/cloud-dev-vis/doc/card-diagram.md#adding-a-kind` (data refused with a message naming the node, a fresh node valid as it is, its colors, search, its box).

`dataNormalize` of every kind refuses a value that is none of the above with a message naming the key (*The buttons of page buttons are some of first, prev, next, last, overview (buttonList).*), so a project written by hand or by a model says what is wrong where it is read.
