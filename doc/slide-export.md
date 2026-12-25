---
title: A project taken away
description: The pages of a project as sheets of its shape, downloaded as a PDF, printed, or kept as one html file with a small player; a page for each state; what works in the file and what is a still
---

# A project taken away

**Export**, in the bar of the editor and of a project read, opens the pages of the project as **sheets of its shape**, previewed one under another, and three ways to take them (`view/SlideExport.jsx`). Parent: [README.md](README.md).

## Visibility

**Selection → Visibility** controls how objects, groups and connectors appear. The editor keeps the complete drawing. Hiding a group hides its members and attached lines. A [popup picture](slide-portal.md#enlarging-a-picture-during-a-presentation) opens from a link on the same page.

| Setting | Play | Download HTML | PDF and Print |
| --- | --- | --- | --- |
| Always show | Visible | Visible | Visible |
| Hide in PDF and print | Visible | Visible | Hidden |
| Hide in all exports | Visible | Hidden | Hidden |
| Popup only | On click | On click if the trigger is included | Hidden |

The export preview shows the printed layout. Interactive HTML includes the original image data for linked popups, so recipients can extract those pictures.

## Export a selection

Create a **Build target** from the Resources toolbar or a folder menu. A folder can supply the initial selection, including its subfolders. Add or remove pages at any time. Drag thumbnails or list rows, or use the arrows to change the target's order. The original pages stay in place.

**Play** and **Export** in the target use its current order, including unsaved changes. To present the entire project when you have targets, create a target at the top level and select all pages. Projects without targets keep their whole-project controls. Warnings about links outside the selection and deleted entries allow export to continue. **Clear deleted** removes only the missing references in this target. Save the project to keep your choices.

<!--renderComp=DiagramText-->
```text
Export slides    24 pages, 16:9    [ ] A page for each state (PDF and print)
┌───────────────────────┐
│ sheet 1               │  the pages as they will be taken: each drawn still on
└───────────────────────┘  a sheet of the shape of the project, its box filling it
┌───────────────────────┐
│ sheet 2               │
└───────────────────────┘
                 [ Close ]  [ Download HTML ]  [ Print… ]  [ Download PDF ]
```

| | gives | text |
| --- | --- | --- |
| **Download PDF** | a file, without a dialog | text where the page can print, which is the development server (a browser of that machine prints the sheets); elsewhere every page is a picture, and the dialog says so and points to Print… |
| **Print…** | the print dialog of the browser | *Save as PDF* there keeps text as text, everywhere |
| **Download HTML** | one file that opens anywhere, offline | the pages as drawn, with a small player |

## Scenes as pages

**All of it is the card diagram framework's *scenes as pages***: a scene drawn still on a sheet, sheets printed and made a PDF by the pagination environment of the page, the html file and its player (`@react-doc/package/cloud-dev-vis/doc/card-diagram-flexible-switch.md#scenes-as-pages`). The framework knows scenes, boxes and paths. **A project only says which scenes are its pages, and what its own links mean:**

<!--renderComp=DiagramText-->
```text
the project                           the framework
  its pages, in order        ──►   a sheet per page: the box of the scene, fitted
  its shape (slide.aspect)   ──►   the size of a sheet: 190.5 mm high, as wide as
                                   the shape makes it (16:9: 338.67 × 190.5 mm)
  its states (asked)         ──►   a sheet per region of a scene
  for the file, of each page ──►   what the player knows of a page:
    its states                       regions it may go to, each with a path
    its animation by Next            what Next shows before the next page
    the links the project answers       each as the path it leads to from there
```

- **A sheet has the shape of the project and no margin**, so the box of a page fills it edge to edge, as it fills the stage of a play.
- **Before anything is taken the scenes are measured and drawn** (`switchPagesReady`): the buttons are out of use until then, and each of them waits again.
- **The paper is white; in the dark mode of the page the preview is on the ground of the page.** What is printed and a PDF of text are on white paper whatever the preview showed.
- **What a card of the slide series shows on a sheet is its own page's**: a number card says the number of its sheet, a path bar its path ([what a card is told](slide-kind.md#what-a-card-is-told)).

## A page for each state

Ticked, **a page with states gives a sheet for each of them after its own**: the page whole, then the page seen through each of its other boxes, named *page › state*. It is for a PDF and a print, where nothing moves: what a play shows by going closer is shown on paper as a page more. The html file holds the pages alone, since a state there is a part of its page the player goes to.

## One html file

**A bar at the bottom turns the pages**: back, the number of the page (typed over to go to another), next, every page at once, the whole screen. It is shown as the file opens and whenever the pointer moves or the screen is touched, in the language the file was made in.

The file holds every page as it was drawn, the styles of the page it was drawn in, its pictures, and a player; it needs no network and no other file.

| in the file | does |
| --- | --- |
| → ↓ Space Enter PageDown | next: the next step of the page, else the next page |
| ← ↑ Backspace PageUp | back |
| Home, End | the first page, the last |
| a number, then Enter | that page |
| a finger drawn sideways | the next page, or the one before |
| O, Escape | every page at once; a click on one goes there |
| 0 | the page whole again |
| F | the whole screen |
| the address | keeps the page (`#/method/how`), or the state of it shown (`#/method/how/zoom`): a file opened at an address opens there |

**What works in the file, and what is a still:**

| | in the file |
| --- | --- |
| the pages, in order, each filling the window in the shape of the project | yes |
| the states of a page | yes: the page glides to the state, a translation and a zoom |
| the animation of a page that goes by *Next* | yes, step by step, at one speed (the seconds of a step and its hold are of the play) |
| a link to a page or a state (`/method/how`, `/method/how/zoom`) | yes |
| `page:next`, `page:prev`, `page:first`, `page:last`, `state:`, `state:next`, `state:{id}` | yes: said beforehand for each page, as the path they lead to from there |
| the cards of the slide series (number, path bar, buttons, contents, states) | drawn as on their page; their links work as above. Which state is shown is not marked anew: a card is drawn once |
| `overview:`, `animation:{id}`, `page:{number}`, `state:prev` | nothing: use **O** for every page at once |
| animations that run by themselves (`enter`, `link`) | no |
| a component in a card (a code block, a table, a formula) | **a still**: drawn as it was when the file was made; what it does in a page (copy, sort, fetch, edit) it does not do here |
| pictures | in the file; one that could not be read keeps its address |
| the notes of a page | not in the file |

Printed from a browser, the file is one page a sheet, so it is one more way to a PDF.

## What is said after

Each way answers in the dialog: how many pages were downloaded, that they are pictures when they are (with the way to a PDF of text), that the print dialog was opened, that the file was made and how it is read; or why it did not work. The file is named by the title of the project.
