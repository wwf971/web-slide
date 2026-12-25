---
title: Slide virtual folder, version 1
description: File layout, parsing rules, page and asset files
---

# Slide virtual folder, version 1

One **project** is one virtual folder. One **page** is one scene file. An image, video or other file belongs to the project and can appear on any number of pages. An ordered list in `project.yaml` controls page order. A single saved version identifies the complete set of files as they were at that save.

This is the contract for `comp-mdx/project/slide-folder.js` and the local directory tool. The default product still opens and saves [single-document projects](slide-project.md).

## Layout

<!--renderComp=DiagramText-->
```text
presentation/
├── project.yaml
├── pages/
│   ├── cover.yaml
│   └── research.yaml
└── assets/
    ├── overview.svg
    └── experiment.mp4
```

The root name has no meaning. A virtual folder is a map from relative, case-sensitive file names to byte sources. A source is a `Uint8Array` or a function that returns one, possibly asynchronously. A reader must return the same bytes for the lifetime of its snapshot. A file name may occur only once. An archive adapter must reject duplicate names before constructing a map.

### Root file

```yaml
folderVersion: 1
project:
  version: 1
  title: Research
  featureList: [parametric-canvas]
  slide:
    formatVersion: 1
    aspect: '16:9'
    sectionList: [{ path: /work, label: Work }]
    buildTargetList:
      - id: talk
        label: Presentation
        entries: [{ pageId: cover1 }, { pageId: research1 }]
pages: [cover, research]
assets:
  overview.svg: image/svg+xml
  experiment.mp4: video/mp4
```

All four fields are required. An unknown root field or unknown folder version is an error.

**Compatibility.** The reader also accepts the earlier version 1 manifest named `deck.yaml` with the key `deck` in place of `project`. The name and key must match. Two manifests or both keys in one file are errors. Opening a folder leaves it untouched. The writer emits `project.yaml` with the `project` key.

| Key | Meaning |
| --- | --- |
| `folderVersion` | Integer `1`. Versions the folder layout independently of the scene format and save history. |
| `project` | The original project mapping without `sceneList`. Requires `version: 1`. If present, `slide` is a mapping with format version 1 by default. Additional project fields survive a round trip. |
| `pages` | Ordered array of distinct file stems. Each stem `X` names exactly `pages/X.yaml`. May be empty. |
| `assets` | Mapping of file name to lower-case media type without parameters. Each name `X` names exactly `assets/X`. May be empty. Declared assets may be unused. |

### A page file

`pages/research.yaml` contains the scene directly. Its path determines where the resource tree shows it. The file stem can change independently of that path.

```yaml
path: /work/research
label: Research
slide: { pageId: research1 }
diagram:
  nodes:
    - id: page
      renderer: { type: scene-box }
      position: { x: 0, y: 0 }
      size: { width: 1280, height: 720 }
      data: { name: Page, ratio: '16:9' }
      handles: []
    - id: overview
      renderer: { type: card-image }
      position: { x: 80, y: 80 }
      size: { width: 800, height: 450 }
      data: { src: 'asset:overview.svg', alt: Experimental setup }
      handles: []
  connections: []
```

An editor folder such as `/work` is a logical grouping of scenes. Empty folders remain in `project.slide.sectionList`. Build targets retain their own order and refer to `slide.pageId`. The reader preserves missing target entries, path links, states, notes, groups and animations. The existing [build target and link rules](slide-portal.md) apply after reading.

## Parsing rules

A reader must perform these checks before handing a project to an editor. A failed read returns an error. It must never silently drop a page or write back a partial result.

1. Decode YAML as UTF-8, failing on invalid byte sequences. Read one YAML 1.2 document with string mapping keys. Reject parser errors and warnings, duplicate keys, anchors, aliases, explicit tags and non-mapping documents. The writer preserves values. YAML comments, style and formatting can change.
2. Locate the single root file using the compatibility rule above. Normalize the original key to `project` before checking the four fields. Page stems and asset names each match `[A-Za-z0-9][A-Za-z0-9_.-]{0,127}`. A trailing dot and Windows device basenames such as `CON`, `LPT1` and `aux.png` are forbidden. Reject case-insensitive collisions within each namespace. Never URL-decode names. A slash, backslash, leading dot or percent escape is invalid. The directory tool rejects symbolic links, special files and additional subdirectories.
3. For every asset declaration require an existing byte source. Each media type has exactly one slash, with both parts matching `[a-z0-9][a-z0-9.+-]*`. The declared type controls interpretation. The reader neither guesses a type from the suffix nor decodes a video to open a page.
4. Read the named scene files in `pages` order. Reject missing files and any extra files in the snapshot. A scene requires a unique string path that is already normalized by `slidePathNormalize` and differs from `/`. Require `diagram.nodes` to be an array, and `diagram.connections` to be an array when present. If a page supplies `slide.pageId`, it must be a nonempty string unique in the project. Keep legacy pages without IDs as supplied. A scene path is never a filesystem lookup.
5. Set `sceneList` to those scenes on a copy of `project`. Check media references throughout this value as specified below. The [project checks](slide-project.md) for box ratios, animation targets and other rendering concerns remain separate.
6. Return the project and its asset map. Resolve media bytes on demand. An unavailable, corrupt or expired source must fail at read time. Missing data must never trigger a fallback to a different version.

### Asset references

Only nonempty string values of fields named `src` or `poster` have media semantics. The reader walks nested mappings and arrays. It never scans prose, links or opaque component source code for URLs.

| Value in a source field | Meaning |
| --- | --- |
| `asset:experiment.mp4` | Use the declared name `experiment.mp4` in this snapshot. Resolution is relative to the project, including on a nested page. |
| `https://…` or `http://…` | A web URL left as written. The parser makes no request. Such a resource can change outside the project, so use an owned file for reproducible history. |
| Any other nonempty string | Reject. This includes undeclared names, operating system paths, session-only `blob:` URLs and inline `data:` content. |

For example, a component that accepts a video source and a poster can receive the following data.

```yaml
src: asset:experiment.mp4
poster: asset:overview.svg
```

The format supports binary media independently of which renderers the app offers. A player can read the requested asset on play, create an object URL and revoke it when the player closes. Do not persist object URLs or signed download URLs. `slideFolderResolve` returns a view copy and invokes its resolver once per distinct referenced name. A player that needs only one asset may use `slideFileRead` directly.

## Conversion and compatibility

Run these commands from the package with Node 22. Use fresh output paths.

```sh
node script-page/slide-folder.mjs split current.yaml presentation
node script-page/slide-folder.mjs check presentation
node script-page/slide-folder.mjs join presentation portable.yaml
```

- `split` converts a single [project document](slide-project.md). It decodes base64 data URLs and percent-encoded UTF-8 data URLs in source fields. The supported header is `data:<type>`, optionally followed by `;charset=utf-8` or `;utf8`, then optionally `;base64`, then a comma and the payload. A picture held by the editor is recovered from its tab before conversion. Unknown blob URLs fail.
- A generated asset name uses `media-`, the SHA-256 of the bytes in lower-case hex, and an extension. Equal bytes with the same type reuse the name. The generated page stem contains a path hint and a short digest of its page ID or, for a page without one, its path. These are naming conventions of the writer. Readers use only the manifest. Editing an asset in place under its existing name creates a new file content on the next save.
- `check` opens the folder and reads every asset, including unused assets. It checks file structure and accessibility. It does not test codecs or load external URLs.
- `join` produces a portable legacy project by embedding referenced images as base64. It refuses non-image files and unreferenced assets to avoid silently losing data or embedding a video. A converted SVG may have a different URL encoding with the same bytes.
- Both output commands refuse to overwrite existing destinations. The directory writer writes the manifest last.
