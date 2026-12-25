---
title: Slide virtual folder, version 1
description: File layout, parsing rules, external assets and versioned snapshots in Souko
---

# Slide virtual folder, version 1

One **project** is one virtual folder. One **page** is one scene file. An image, video or other file belongs to the project and can appear on any number of pages. An ordered list in `project.yaml` controls page order. A single saved version identifies the complete set of files as they were at that save.

This is the contract for `comp-mdx/project/slide-folder.js`, the local directory tool, the Souko adapter and [editor storage](#editor-storage). The default product still opens and saves [single-document projects](slide-project.md). Enabling the new store leaves existing account data in its original location. Migration is a separate operation.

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

## Souko snapshots

[The app manifest](../souko.yaml) declares a composite, one versioned document and a set of records. The adapter in `comp-mdx/portal/slide-souko.js` uses the public client of the react-doc package `souko`. The service itself has no knowledge of pages, renderers or project YAML.

<!--renderComp=DiagramText-->
```text
/project/<key>                          slide.project   composite
    /index/index                     slide.index  versioned document
        version A     project.yaml → a1     cover → c1     movie → m1
        version B     project.yaml → a1     cover → c2     movie → m1
    /file/<SHA-256>                  slide.file   record of bytes
        a1    c1    c2    m1         each distinct file held once
```

The diagram abbreviates paths and hashes. Each version of the index is UTF-8 JSON of the form `{"version":1,"files":[["project.yaml","…"],["pages/cover.yaml","…"],["assets/experiment.mp4","…"]]}`. Each pair contains the full relative file name and exactly 64 lower-case hex digits of SHA-256 over the raw file bytes. The writer sorts names in ASCII order. A repeated name is invalid. The file index describes one complete folder. Reading a version never enumerates today's pages to infer yesterday's contents.

**Retention.** Souko counts the content referenced by a record or a document version. A hash written inside JSON creates no service reference. The adapter therefore creates a real byte record for each distinct digest in the project. It treats each record as immutable, verifies the digest on reads and never writes over it. Other projects of the same owner may refer to the same bytes through their own records. Souko counts those bytes once per owner. A changed media file is a new whole file. There is no block-level delta encoding.

**Save.** Validate the folder first. Stage missing records, using Souko's upload protocol for large content. Then create the single index document or append one new version with both the expected index revision and head hash. That final write publishes the snapshot. All writers must use the same protocol. An interrupted upload or a failed index write leaves the previous version readable. A composite without an index has no committed project. Reload after a conflict or an uncertain network result before retrying.

**Read and restore.** Read one index version and verify its bytes. Check its file records, fetch the YAML files in batches, and expose deferred readers for assets. A reader retained from this same folder can be reused on save without downloading or uploading the file again. A historical read has no writable base. To restore it, save the old files against the current base. This makes another version, preserving the intervening history.

**Cleanup.** `collect(base)` is explicit maintenance. It takes an optimistic lock on the current index, reads every retained index version including other branches, and releases only file records absent from their union. It never deletes versions itself. The lock changes the index revision, so an in-flight stale writer cannot publish newly removed files. The adapter unlocks in a `finally` block and returns a fresh base. Reload after failure. If a maintenance process crashes while holding the lock, verify that it has stopped before explicitly unlocking the index. Only use this procedure with writers that respect the protocol. Never edit or delete individual file records manually.

**Limits.** The deployment reports its limits through `roomOpen`. The default maximum for one content is 100 MiB. A larger video needs a different storage policy or a web URL. A lazy read retrieves a complete file when requested. It does not implement range streaming. Each distinct record consumes an entry against the room quota. Monitor that quota as well as the owner's content size.

## Editor storage

The Slide portal accepts `storageBackend: souko`. The default remains the object or browser store. The setting selects where to read and save **all personal projects** in that portal. Examples and templates continue to use their existing store. Never enable this on a live library before copying and verifying the account history. Switching the setting changes which library is visible.

1. Register the app manifest `souko.yaml` with the intended backend. Include the react-doc package `remote-service` when using the subsystem. For a standalone local test, pass `--package ../react-doc/backend_remote/service` to the development CLI from the Slide repository. The Slide package already imports the Souko client.
2. In the page's `.doc-page/service.yaml`, declare the `souko` service with the backend and auth provider for that account. Use the same identity as the template store. A local, isolated test page can use the following configuration with the disposable server described below.

```yaml
backendList:
  - id: slide-test
    type: remote-service.subsystem
    label: Local Souko
    config: { url: "http://127.0.0.1:45486" }
requireList:
  - { template: souko, backend: slide-test, isRequired: false }
```

3. In the Slides object's `portal.yaml` under `.doc-page/object-frontend/`, merge the setting into the `studio` entry. The same parameter may be declared on the portal of the object type.

```yaml
portalList:
  - id: studio
    param: { storageBackend: souko }
```

**Opening.** The editor lists visible project composites, skipping interrupted first saves with no committed index. It reads the current pages and referenced image previews for the gallery and editor. Up to four previews per project load at once. Two file names for equal bytes have independent preview URLs. The browser releases these URLs when the library closes. Non-image assets and unused files stay deferred. The editor can preserve a video through edits. Insertion and playback of video require a separate renderer.

**Editing.** New projects, duplicates, renames and Save use the same versioned writer. The writer maps previews back to file names. It retains explicitly named files and previously unused assets. The prefix `media-<64 lowercase hex digits>.` is reserved by convention for generated files. The editor omits a previously displayed generated file when its last reference is removed. Older versions still retain it. Deleting a project moves its composite to Souko trash. There is no automatic purge. The version list and restore operation are available through the adapter below.

**Failures.** A missing service declaration, a failed library read or a signed-out account prevents writes. There is no silent fallback or dual write to the previous store. A change of account starts another editor session. This mode reads a snapshot on open and checks its revision on save. It has no live subscription. A conflict leaves the local draft in the editor. Preserve the draft separately before refreshing to load the other writer's changes.

### Using the adapter

Given an authenticated Souko client with the Slide manifest registered, the same map can come from the editor, a physical directory or a previous snapshot.

```js
import { slideFolderBuild } from './comp-mdx/project/slide-folder.js'
import { slideSoukoFolder } from './comp-mdx/portal/slide-souko.js'

const folder = await slideSoukoFolder(client, 'example-project')
await folder.save(await slideFolderBuild(project), null, 'First save')
const current = await folder.open()
current.project.title = 'Revised title'
await folder.save(await slideFolderBuild(current.project, current.assets), current.base)

const versions = await folder.history()
const first = await folder.open(versions[0].versionId)
const head = await folder.open()
await folder.save(first.files, head.base, 'Restore the first version')
```

The first argument to `slideFolderBuild` is a plain project object. Its optional second argument is a map of names to `{ type, bytes }` where `bytes` is a byte source. To attach an owned MP4 file, set `assets.set('experiment.mp4', { type: 'video/mp4', bytes })` and use `asset:experiment.mp4` in the component's source field. Replacing the map entry affects the next save only.

### Verification

`npm test` covers the file format and compatibility conversion. To test the service adapter, run a disposable local instance in one terminal from the package and the tests in another. They create test projects and exercise version removal on those projects.

```sh
python3 ../aws_oa/_doc_page_souko/local_serve.py --port 45486 --spec "$PWD/souko.yaml"
```

```sh
SLIDE_TEST_SOUKO_URL=http://127.0.0.1:45486 npm run test:souko
```

The backend contract is in `2026/aws_oa/_doc_page_souko/souko_contract.md`. The writer uses the existing room, entry, version and content APIs. A production migration must preserve all retained versions, IDs, references and the selected head before routing account saves to this adapter.
