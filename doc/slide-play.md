---
title: The play mode
description: A project played in the whole window. The stage, the keys, what Next and Back do, animations, every page at once, the path bar over the stage and the path bar on a page, the address of a play; and a project read without being changed
---

# The play mode

A project played is the canvas of its scenes in **a stage of the shape of the project**, as large as the window takes it, black around it, and nothing else in sight until the pointer moves (`view/SlidePlay.jsx`, `view/SlidePlayStore.js`). It is the switch layer's viewport of scenes as it is: the pages are scenes, a page turned is a switch between two scenes, a state reached is a camera moving. What the play adds is what a project adds: the order of its pages, the states of a page, its animations. Parent: [README.md](README.md).

<!--renderComp=DiagramText-->
```text
┌───────────────────────── the window, black ─────────────────────────────┐
│  ┌─ the path bar, over the top of the stage, shown or not (P) ──────┐   │
│  │                                                                  │   │
│  │                the stage: the shape of the project                  │   │
│  │         one canvas of scenes, the box of the page filling it     │   │
│  │                                                                  │   │
│  └──────────────────────────────────────────────────────────────────┘   │
│                 ‹ [3] / 24  ›   ▦  ⤢  ✕         shown while the pointer  │
└────────────────────────────────────────────────────── moves ────────────┘
```

## The stage

- **The stage has the shape of the project** (`slide.aspect`), as wide or as high as the window allows; what is left of the window is black. The whole screen (**F**) is the same stage in the whole screen.
- **The camera fits the box of a page with no margin.** The play tells the store of the scenes so (`cameraFitSet({ padding: 0 })` of the framework: a viewport of the shape of its boxes), so a page fills the stage edge to edge, at any size of the window. A state fills it the same way, since every box has the shape of the project.
- **The reader does not move the camera** (`cameraHandSet(false)` of the framework): neither a drag nor a wheel nor a pinch, so a page stays whole under a touch. The camera goes to pages and states alone, and fits again when the window changes.
- **The controls** stand at the bottom of the window and are shown while the pointer moves, then go: back, the place among the pages, next, every page at once, the path bar, the whole screen, the end of the play. **The place is typed over**: a number and Enter goes to that page, counted from the first as the bar shows it (which may not be the number printed on the page); past the last is the last; Escape or a press elsewhere gives it up.
- **A project that does not read** is not played: the play says why, with a way back.

## The keys

| key | does |
| --- | --- |
| → ↓ Space Enter PageDown | **Next** |
| ← ↑ Backspace PageUp | **Back** |
| Home, End | the first page, the last |
| O | every page at once, on and off |
| P | the path bar over the stage, shown or not |
| a number, then Enter | that page: the digits are typed into the place in the controls |
| F | the whole screen |
| Escape | out of every page at once; else out of the whole screen; else out of the play |

A key typed in a field of a page (a component in a card) is the field's.

## Next and Back

<!--renderComp=DiagramText-->
```text
Next
  -> every page at once is open?         close it, stay
  -> the page has an animation by Next,
     and it is not through?              its next step: the camera to that state,
                                         the way lasting the seconds of the step
  -> else                                the next page, whole

Back
  -> that animation has gone a step?     the step before (before its first
                                         step: the page itself)
  -> else                                the page before, whole
```

**An animation is a way through the states of a page, said beforehand** ([Animations](slide-project.md#animations)). What the play does with it is its `start`:

| `start` | runs |
| --- | --- |
| `next` | one step at each *Next*, as above. A page has one such way: the first of its animations that starts so. How far it is gone is of the page shown: arriving at a page, by any way, starts its way from the beginning |
| `enter` | by itself, a moment after the page is arrived at |
| `link` | when something of the page asks: a link `animation:{id}` (a button of the card `slide-state`, a node with that link) |

- **An animation that runs by itself** goes through its steps one after another: the way to each state lasts the `second` of the step, the state is held its `hold`, then the next step. After its last step it ends, or with `isLoop` begins again.
- **Whatever the reader does ends it**: Next, Back, a link, a page chosen, every page at once.
- **A step is a switch of the framework between two scenes of the same nodes**, so nothing moves but the camera ([States](slide-project.md#states)). The seconds of the step are given to the provider of the scenes for that one switch (`transition`), and are the layer's own again after it.

## Links

A click on something of a page that has a link is offered to the play (`hostLinkOpen` of the store of the scenes), which asks the project what it means ([Links](slide-project.md#links)): a page or a state is gone to, an animation started, every page at once opened. A link the project does not answer is left to the page (an address), or to the framework (`box:{id}`, the camera on a region).

### Zoom inside a diagram

Use the ID of a shape or group as a frame and the ID of an object or group inside it as the detail. For example, if the frame is `diagram` and the detail is `api`, give a heading the link `focus:diagram/api`. The detail must fit inside the frame. Both objects stay editable on the same page. A background shape with a little space around its contents makes a useful frame.

In Play, click the heading to enlarge the detail inside the frame. Other headings outside it can switch to another detail. Click the enlarged view, click the same heading, follow a `focus:` link or press Escape to return. The camera uses the measured positions of the objects and leaves the rest of the page in place. The diagram opens in full when you come back to the page. The editor and exported slides show the full diagram.

## Every page at once

**O**, or the grid button, lays every page over the stage as a still, in the order of the project, a heading where a section begins, the page shown marked. A click on one goes there. The stills are scenes drawn still from the store of the play (the framework's `SwitchSceneStill`), so nothing is drawn twice to measure it, and a number card on a tile says the number of its own page.

## Where am I: two path bars

A reader of a project asks *where am I* in two situations, and there are two answers:

| | the path bar **of the viewport** | the path bar **on the page** |
| --- | --- | --- |
| what it is | the switch layer's own bar (`SwitchPathBar`), the one over every block of scenes | a card of the page, the kind `slide-path` ([slide-kind.md](slide-kind.md#slide-path-where-the-page-is)) |
| where | over the top of the stage, on the page | where the author put it, in the look of the page |
| shown | **when the reader asks**: **P**, or its button; hidden when a play begins | always: it is part of the page |
| does | everything a path bar does: a segment goes there, a chevron lists the pages and states beside and below, back and forward walk what was visited, find | says the project, the sections, the page and the state; a segment goes there |
| in a PDF, a file, a thumbnail | never | yes, as drawn |

**Use the card for the audience, the bar for the presenter.** A path the audience should see on every page (a project walked by its sections) is a `slide-path` at the top of the page, usually on a template, in the size and color of the page. The bar of the viewport is a tool: it covers the top of the page while it is shown, and is how a presenter jumps to any page or state, or finds a word, in the middle of a play. While a project is edited the path of the page is in the resource tree and the edit panel, and the card shows it on the canvas.

## The address

A play is the place `/play/{id}{/path}` of the portal ([slide-portal.md](slide-portal.md#the-places)): the id of the project, then the path of the page, or of the state of it, shown. **The address follows the play** (each page turned replaces it, without a step of the browser's history), so a play reloaded, or its address sent, opens on that page. *End the play* goes back to the project: its editor where it may be changed, else Home.

A play started from the editor (**Play** in its bar) is laid over the editor, starts at the page on the canvas, plays the project as it is there with its changes not saved, and ends back in the editor as it was.

## Reading

<a id="reading"></a>A project that is not changed where it is shown (an example of the app, a project through a link that only reads) is **read** (`view/SlideViewer.jsx`): the **resource tree** of the editor at the left, which here only opens (a page; a state: the page seen through it), and the viewport of scenes of the framework with its path bar beside it. The line over both says why the project is not changed, and holds **Every page at once**: the pages as tiles under their sections, as in the play, over the page shown; a click on one goes there, Escape or the button closes it. On a phone there is no tree, and that button is the way to the pages.

The reader also pans and zooms, and follows the links of a page: those that lead to a page or a state go there, `overview:` shows every page. An animation is of the play. Where the reader is, is in the address (`/project/{id}{/path}`): **Play** starts at the page shown, and its end comes back to the page it ended at. From there the project is also taken away, or copied to start from.
