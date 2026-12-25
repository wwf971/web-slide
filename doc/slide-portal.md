---
title: The portal Slides
description: The app in the whole window. Its places and its address, Home, the editor (a resource tree, the page on the canvas, an edit panel), saving, templates, stills, what is kept and where, languages, its stores
---

# The portal Slides

The package is used as a **portal** (react-doc: `main/doc_page_impl_portal.md`): an app of its own in the whole window, provided by an object of the type `slide.library` (`portalList` of `type.yaml`: the portal `studio`, component `SlidePortal`), which also holds the projects. The doc page of the package opens on it (`PortalDefault` of `.doc-page/entry.yaml`); **Doc page** in its bar leads to the documents. Parent: [README.md](README.md).

## The places

The portal stores the current location in `config.portal.at`. Bookmarks and browser history can return to a project, page or build target.

| address | place | shows |
| --- | --- | --- |
| *(empty)* | **Home** | Personal projects, examples and templates |
| `/project/{id}{/path}` | **Project** | The editor or [read-only view](slide-play.md#reading), optionally at a particular page |
| `/build/{id}/{targetId}{/path}` | **Build target** | Playback in the target's saved page order, optionally starting at a particular page |
| `/play/{id}{/path}` | **Player** | [Project playback](slide-play.md), optionally at a page or state |

<!--renderComp=DiagramText-->
```text
SlidePortal
├── SlideLibraryStore     the projects and templates there are, where they are kept
├── SlideEditorStore      one per project, made when the project is first opened where
│                         it may be changed; kept while the portal is open, so
│                         going Home and back loses nothing
├── the assistant         one, working in whatever is shown (slide-assistant.md)
└── the account           who the reader acts as, on a page that has accounts
```

- **A project is changed or read, by where it lies** (`projectChangeReasonGet`). A project of the person is changed where what is theirs is kept. A project the app brings is read: *This project comes with the app: start from a copy of it to change it.* It is changed only where the page writes its own files, the package served alone to work on its examples.
- **A project read** (`SlideViewer`) has three things to do in its bar: **Play**, **Export**, **Start from a copy**, which makes a project of the person and opens it in the editor.
- **The play of a project open in an editor plays the project as it is there**, its changes not saved included.
- **An address naming a project that is not there** says *Reading the project…* while the projects are read, then *There is no such project here.*, with a way back.
- **The bar** ends the same in every place: the assistant, the language, the account (on a page that has accounts), **Doc page**.

## Home

<!--renderComp=DiagramText-->
```text
My projects        Your projects are kept …    [ New project ] [ New project, 4:3 ] [▦|☰]
  ┌────────┐ ┌────────┐
  │ still  │ │ still  │   a tile: the first page drawn still, the title,
  └────────┘ └────────┘   12 pages · 16:9 · when it was last changed       ⋯
Examples        Projects that come with the app   [ New from an example ] [▦|☰]
Templates       Reusable pages and objects                             [▦|☰]
```

- **A click on a tile opens the project.** Its `⋯` and a right click offer: *Open in the editor* (*Open* for an example), *Play*, *Rename*, *Duplicate* (*Start from a copy of it* for an example), *Delete*. Renaming and deleting are asked in a dialog of the app; a project deleted cannot be taken back, and the dialog says so.
- **A new project** has one page, its title, and the shape of the button pressed (16:9, or 4:3); its title is *Untitled project*, with a number when that is taken.
- **The line under *My projects*** says where they are kept ([below](#what-is-kept)), or why nothing is kept now.
- **A project that was not kept** says so on its tile, with the reason, and stays as it is in the page.
- **Each section is shown as icons or as a list**, by the switch at its right, remembered in this browser (`SlideHomeUiStore`). A row of the list opens what a tile opens.
- **New from an example** makes a new project of the person's from an example **as the app brings it** (`portal/slide-example.js`: the files of `example/project/`, part of the app), never from the one listed. Where the page writes its own files the examples listed can be changed or removed; this way there is always a clean one.
- **Open a template** to preview its parts and choose *New project* or *Add to a project…*. From Home, objects get a page of their own before any pages in the template.
- **A still is a picture**: none of its words can be selected, and a press on it is the tile's.

## The editor

<!--renderComp=DiagramText-->
```text
[←] The talk  Unsaved changes ↶ ↷ [Save] (the bar of the canvas)  Edit link  Templates
┌ resource tree ─┬ the page on the canvas ───────────────┬ edit panel ──────────┐
│ ▾ Method    2  │                                       │ Selection│Page│Project  │
│   ▸ How it… 1  │  the visual editor of the card        │                      │
│     The det…   │  diagram framework, on the diagram    │ the properties of    │
│   Results   2  │  of ONE page: its tools, its cards    │ what is selected, of │
│ ▾ Appendix  1  │  typed where they stand, its own undo │ the page, of the     │
│   The data A-1 │                                       │ project                 │
└────────────────┴───────────────────────────────────────┴──────────────────────┘
```

Three columns, as an editor of drawings has them; the two splits are dragged, and their widths remembered in the browser. **What is on the canvas is one page; the session holds the whole project.**

### The session and the two histories

`SlideEditorStore` is one project being edited. Under it is the **session of the framework's editor of a document of scenes** (`SwitchSceneEditStore`: `@react-doc/package/cloud-dev-vis/doc/card-diagram-flexible-switch.md#the-block-session`), which holds the document, the page on the canvas, the panel and the history; over it is what is a project's own: pages made, moved and removed, sections, states, animations, numbers, saving.

<!--renderComp=DiagramText-->
```text
a command of the tree or the panel       a drawing on the canvas
  SlideEditorStore.pageCreate, …           the framework's visual editor
        │                                        │ its own fine history
        ▼                                        ▼ (Ctrl/⌘ + Z on the canvas)
  session.docChange  ◄── commits the canvas first, as one step
        │   changes the document (comments kept), reads it again,
        │   refuses what does not read
        ▼
  the history of the project     ↶ ↷ of the bar: any step, on any page, put back
```

- **Every change of the document goes through the session's `docChange`**, so one history takes them all back, whatever was done on the canvas between them.
- **The canvas keeps a history of its own** while a page is open. What it changed becomes one step of the project's history when another page is opened, a command of the tree or the panel runs, the project's undo is pressed, or the project is saved.
- **The histories are of the session**: kept while the portal is open, never written.

### The resource tree

The **Resources** tree lists folders, pages, page states and build targets. Folder names are independent of their paths. A folder can be empty.

| Action | Result |
| --- | --- |
| Choose **New folder** or **New build target** in the toolbar | Create a resource at the top level |
| Open a folder’s ⋯ menu or right-click it | Create a nested folder, a page or a build target, insert a template, rename or delete the folder |
| Drag a folder, page or target onto the middle of a folder row | Move it into that folder |
| Drag a page or folder onto a build target | Append the referenced pages to its output order, skipping duplicates |
| Drop a page before or after another page | Reorder the source pages |
| Select a page or a state | Open the page, selecting the state’s box if requested |
| Press F2 | Rename the selected resource |
| Select a build target | Pick source pages, reorder the output, inspect warnings, play or export |

The output pane starts in thumbnail view. The size slider and view switch remember your preferences in this browser. Drag a preview to another position, use the arrows on its corner, or switch to list view. **Reset order** discards the current batch of changes to the selection and order. **Play** and **Export** use the active order immediately. Moving back to a page or switching targets puts that batch in the local project history. **Save** or Ctrl/⌘ + S writes the project, including pending page edits.

Select an object, group, line or several objects and choose **Edit link** or press Ctrl/⌘ + K. Choose a page, navigation action, or enter a destination such as a URL. A link on a group applies to its visible members. A member can override the destination. Choose **SVG link icon** on the canvas to add an editable arrow, or import your own SVG as a picture and assign its link.

The count beside a folder includes nested pages. Moving a folder moves its descendants and updates internal links. Removing a folder asks for confirmation and removes all its contents. References to removed pages in other targets remain marked **Deleted** until cleared. Undo is available while the project is open.

### The canvas

The visual editor of the framework (`DiagramVisualEdit`) on the diagram of the page, with the registry of the slide series ([slide-kind.md](slide-kind.md#the-registry)). Everything it does is the framework's: cards typed where they stand, the create panel of a double click, lines, resize handles, selecting many, the drawing tools of the parametric canvas when the project names it (`featureList`). The app adds four things around it:

- **Its bar stands in the bar of the editor**, taking no room over the page.
- **The edit card stands in the edit panel**, never floating beside what is selected (the session's panel is told to dock).
- **A card of the slide series is told the project and the page** (`SlideProjectContext`), and a card naming another page says its name as it is now.
- **Picture from a file…** in the create panel: a picture of the person's is read from a file and **kept in the project itself** (a data url of a `card-image`), so the project needs nothing else wherever it goes. It is placed at most 480 wide, in its own proportions. While the project is edited a large picture is held aside ([slide-project.md](slide-project.md#pictures-held-aside)): it is in the project again when the project is saved.

**Text and position.** Click a text box to select it, drag its words to move it, or double-click to type. Enter keeps the change and Escape cancels it. Under **Selection → Position**, X and Y show the top left in scene coordinates. An unlocked node with its own saved position can be moved by editing either number. A fitted group gets its coordinates from its members.

**Boxes while editing.** The box of the page is drawn as the paper, a sheet with an edge, and is locked in place: what stands on the page is placed from its corner. A state is a red frame moved and resized freely; resized, every box keeps the shape of the project (its corners resize it, its bars say why they do not).

### The edit panel

At the right of the canvas (`SlidePanel.jsx`), in tabs:

| tab | holds |
| --- | --- |
| **Selection** | the edit card of the framework for what is selected on the canvas: how it is drawn and behaves. What a card says is still typed on the card |
| **Page** | the page on the canvas, as a slide: its name (kept when the field is left or Enter is pressed, Escape gives the typing up), its path, its number as it reads now, *Counted in the page numbers*, *A number of its own*; its **states** (named, added, deleted); its **animations**; its **notes**; what of it does not fit the project, each with what repairs it (*Give it a box*, *Fit*) |
| **Project** | the title, the *Shape of every page*, the count and the size of a page; **page numbers**: the format (chosen from a list, or typed) and the number of the first counted page; how many things of the project do not fit it |
| **Structure** | Expand named groups to select their members. Select several elements and press Ctrl/⌘ + G to group them. Groups can also contain other groups. |

On page 2 of *The last copy*, expand a role in **Structure** to edit its icon. To reuse the same shapes on any page, right-click an empty spot and choose **User icon**, **Developer icon** or **AI agent icon**. A new group is selected, ready to move by its name.

- **A new state** is a box of the shape of the project, half as wide as the page, in its middle, named *State N* with the id `state-N`: to be placed over the part of the page to show.
- **A new animation** walks through every state of the page and back to the page, started by a link; its name, how it starts, whether it loops, and each step (*Goes to*, *Way, seconds*, *Held, seconds*) are set there.
- **Changing the shape of the project** gives every box of every page the new shape, its width kept, as one step.

### What a change draws

**A change draws the thing changed, its properties, and the state of the bar; selecting draws the two things concerned and the edit panel.** Nothing else of the editor is drawn, and nothing of the size of the project is done: the delay of a click, a drag or a property set does not grow with the number of pages.

- **Each part of the editor reads what it shows** (`SlideEditor.jsx`): the bar (`SlideEditorBar`) whether the project has changes and what the two undo buttons take back; the canvas (`SlideCanvas`) which page is on it; the dialogs their own; the editor around them only what lays the three columns out. A part reading more is drawn again whenever that changes: the editor reading the text of the page drew itself, the canvas and every card on it at every change.
- **The canvas is given the same things from one drawing to the next**: its config, its handler and the text it opened on keep one identity while the page stays (`useMemo`, `useCallback`; the text is read once as the page opens). The framework draws every card again when it is given another config (`@react-doc/package/cloud-dev-vis/doc/card-diagram-impl.md#a-change-draws-what-it-changed`).
- **Whether there is something to save never writes the project.** `isDirty` asks the session whether a draft is pending and whether its document is the one saved; the text of the whole project (`editor.text`) is written only to save, to play and to export. Written at every change to compare it, it cost a reading and a writing of the whole project per change.
- **The tree compares its rows** (`SlideTree`): the project is read again at every change of the canvas and almost none changes a row (a name, a number, a count); the same rows are the same list, and the tree is not drawn.
- **A yes or no is asked as a yes or no** (`hasPage`, `hasBuildTarget`, `hasBuildOpen` of the editor's store): the page, the list of build targets and the target open are made anew at every change, so whoever reads them to learn only whether there is one is drawn at every change.

Checked by counting what React draws (a development build, the page *学歴* of the example *自己紹介の例*, 26 things): one step of *Size in px* drew 3,466 components in a long task of about 100 ms, and draws about 690 with none; ten frames of a drag about 9,600, now about 1,600; ten frames of a resize 8,164, now 983; a click about 320, now about 290 (the edit panel of another thing is what it draws).

**A page holding photographs changes as any other.** A picture is kept in the project as text (a data: url), and the editor reads and writes the text of the page on the canvas at every change of it; so while a project is edited its large pictures are held aside, named in that text by a short url, and written back when the project is saved or taken away ([slide-project.md](slide-project.md#pictures-held-aside)). With one photograph of 7 MB on a page, a change of that page froze about 0.3 s and a change of page about 0.9 s; with two, neither freezes now.

### Enlarging a picture during a presentation

1. Select a picture on the page and set **Visibility** to **Popup only**. Give it a caption if needed. You can move the picture outside the page and still select it in **Structure**.
2. Select the shape, group, text, icon or line to use as a button. Press **Ctrl/⌘ + K**, choose **Open picture** and the picture ID, then choose **Apply**.
3. Set the button to **Hide in PDF and print**. In **Play** or a downloaded HTML project, click it to open the picture. Click again or press Escape to close it. **Replace picture** changes the picture used by the button.

### Saving

After replacing a picture, use **Save** and wait for **Saved**. While **Saving…** is shown, closing or refreshing the tab can interrupt the upload. If saving fails, the editor keeps your changes in memory. Fix the reported problem and choose **Retry save** in the same tab. Account saves that introduce a new picture request a new version of the project.

The table below describes the default single-document storage. A portal can instead enable [versioned folders in Souko](slide-folder.md#editor-storage). In that mode every saved change produces one project version, with shared files across versions. The same Save command applies.

| | |
| --- | --- |
| **Save status** | The bar shows *Unsaved changes*, *Saving…*, *Saved* or *Save failed*. *Unsaved changes*: something drawn on the canvas is not in the project's document yet, or the document is not the one saved (`isDirty`). A press that changed nothing, and a change taken back, leave the project *Saved* |
| **Save**, Ctrl/⌘ + S | what was drawn on the canvas becomes a step of the project (the canvas goes on from it, its own undo still taking back what was drawn), and the text of the whole document is kept, its pictures written back into it (`SlideLibraryStore.projectSave`); the editor of the canvas asking to save (its own keys) saves the project too. A project naming a picture this page no longer holds is not saved without it: *Save failed*, with why |
| **back to the project as saved** | the editor of the canvas asking to cancel: one step of the history (`revert`), so it can be taken back too |
| **leaving with changes not saved** | is asked by the browser |
| **a project that is read** | *Read only* in the place of the state, with why; nothing is changed, Save is out of use |

## Copy and paste

Select a page row, copy with Ctrl+C or ⌘C, then paste with Ctrl+V or ⌘V. Select another page first to paste after it or select a section to append. The page menu also offers *Copy page* and *Paste after this page*. A copy has a fresh path and its own content.

On the canvas, select objects, groups or lines first. Pasted objects are offset and selected. Membership and internal lines follow the copies. The clipboard holds snapshots for this library in this tab. Text editing fields keep their normal clipboard controls. Save a template to reuse something after reopening the app.

## SVG maps

In Map Styles, export a self-contained SVG. In Slides, right-click an empty spot and choose *Picture from a file…*. Searching for SVG also finds it. The shared diagram renderer `card-image` shows an image at its original aspect ratio. The project embeds the SVG and needs no connection to the map project. To change the record, export the updated map, select the existing picture and choose **Node → Picture → Replace picture…** in the Selection panel. The frame, caption and group are preserved. The same action replaces a research figure with a photograph.

For a climbing log, run the following in the Slide package with the Map Styles checkout beside it. The landscape SVG labels every mountain. White triangular flags mark climbed summits and hand-drawn circles mark planned climbs. The first command resolves the current example asset versions for the set, land and tryout record. The second writes the fictional examples and a separate personal scene file with an editable legend. Only the fictional examples belong in the public library.

```sh
node --import tsx script-page/climb-map.mjs /tmp/climbs.svg
node script-page/self-jp.mjs /tmp/climbs.svg /tmp/hobby.json
```

## Templates

- **Save a selection.** Select one or more objects or groups and right-click *Keep as a template*. You can also open *Templates* in the toolbar and choose *Keep as a template*. Choose any additional pages to include. With no selection, the dialog starts with the current page. The page menu in the tree starts with the page you clicked.
- **Organize.** Enter a folder such as `Design/Icons`. The library creates the hierarchy from these paths. Empty folders disappear. Search includes subfolders. Open one of your own templates and choose *Rename or move* to edit its name or path. Home also provides deletion.
- **Insert.** Choose *Templates* or right-click the canvas and choose *Insert template*. In the preview, click a part to inspect it and use the checkboxes to include or omit it. Objects land on the current page at the click position or at the center. Pages are added in project order after the chosen page or in the chosen section. A mixed insertion takes one undo step.
- **Reuse.** A template is available across projects. Edits to the original, the template and each inserted copy are independent. See [the template format](slide-project.md#page-templates).

## Stills

A page drawn still and small: the cover of a project on its tile, a template in the gallery (`view/SlideStill.jsx`, on the framework's `SwitchSceneStill`).

**A gallery draws all its tiles from one store of scenes** (`useSlideGallery`). The pages to show are gathered into a project of their own, each at `/g/{id}`: the first page of each project, each template made a page in its own shape. A tile is then a scene drawn still, as any page of a project is, and a hundred tiles are one store measuring scenes, not a hundred. The gallery is built again when what it shows changes (a project saved, a template kept). **What a page says of its project is its own project's, never the gallery's** (its number, its path bar, its contents: `here` of an entry, `SlideProjectContext`): the cover of a project is told that project, a template a small project made up for it.

## What is kept

`SlideLibraryStore` is the projects and the templates there are: those the app brings (the partition `example` of the object), read, and those of the person (theirs to change). **Where a person's own are kept is the page's to say, never the person's choice:**

| place | when | kept |
| --- | --- | --- |
| **object**, files | the page is served by its development server (the package on this machine) | data items of the partition `real` of the object: files, which git ignores |
| **object**, account | the page keeps the partition `real` at a storage point it reaches itself (the product) | at the storage service, for the account signed in, on every device ([slide-product.md](slide-product.md)) |
| **browser** | the page writes nowhere (a static site) | in this browser only (its local storage) |

- **Project and template IDs.** The object store assigns each item a stable ID and uses the persisted kind from `type.yaml` in its storage path. The editor opens projects at `/project/{id}`. The [optional Souko backend](slide-folder.md#editor-storage) stores personal projects as versioned folders.
- **Written one thing after another** for each project (`keepRun`): a save, then the name of the item when the title changed. What fails is said where the project is (`keepProblem`), and the project stays as it is in the page.
- **What was written elsewhere is taken in** (another tab, another device of the account), unless the same project is being written here.
- **Nothing is kept** says why, and what makes things is out of use: a link that only reads, a partition that cannot be written, a browser that keeps nothing.

## Languages

Every text a component draws is written in English where it is drawn, `t('Words {name}', { name })`, and said in the language shown from a dictionary keyed by the English text (`i18n/slide-i18n.js`: English, Japanese, Chinese). A text a dictionary lacks is shown in English, and `window.slideTextMissing()` lists them, so they can be added. The language is chosen in the bar, kept in the browser, and at first the browser's own.

**What a project says is the person's and is never translated**: its title, the names of its pages, sections and states.

## A handle for tests

`window.slideApp` is what the portal holds now, read when asked, for a test driving the page from a browser: `library`, `editor` (the one shown), `here` (the place), `go(at, historyMode)`, `editorGet(projectId)`, `assistant`.

## The stores

| file | role |
| --- | --- |
| `portal/SlideLibraryStore.js` | the projects and templates there are; where the person's are kept; making, copying, saving, renaming, deleting |
| `portal/SlideEditorStore.js` | one project being edited: the session of the framework over its document, and the commands of a project (pages, sections, states, animations, numbers, templates, saving) |
| `portal/SlideUiStore.js` (`SlideEditorUiStore`) | how the editor is laid out: the widths of its columns, the tab of the panel, what is folded in the tree |
| `portal/slide-account.js` | whose projects the page shows: the account the reader acts as, and what they may do |
| `view/slide-scene-store.js` | the store of the scenes of a project (the framework's `SwitchStore`), one per place drawing the project; its scenes made anew when the project changes, the store staying at the page it shows |
| `portal/SlideUiStore.js` (`SlideHomeUiStore`) | how each section of Home is shown: icons or a list |
| `view/SlideViewer.jsx` (`SlideReadStore`) | a project being read: the page and the state shown, whether every page is shown at once; in the place of the editor for the resource tree |
| `view/SlidePlayStore.js` | a project being played: where it is, what Next, Back and the links do, the animation running |
| `i18n/slide-i18n.js` | the language shown |
| `assistant/SlideAssistantStore.js` | the assistant: what asks the model, its panel, its conversations ([slide-assistant.md](slide-assistant.md)) |
