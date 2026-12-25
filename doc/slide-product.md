---
title: slide as a product
description: The portal Slides served to people who sign in, with what is theirs kept for their account (their projects and templates, the conversations of the assistant); the page of the product, its role and sign-up policy, its commands, its address
---

# slide as a product

The package is served two ways, and they differ in one thing: **whether there is an account**.

| | the package on this machine | the product Slide |
| --- | --- | --- |
| where | react-doc's development server (`launch-dev slide`) | a remote backend of react-doc (`product.yaml`, `launch-dev product slide …`) |
| who | whoever opens the page; nobody signs in | people who sign in at its way in |
| a person's projects and templates | files of the partition `real`, which git ignores | **for the account**, at the storage service |
| the conversations of the assistant | in the browser | **for the account**, at the conversation service |
| the model of the assistant | asked from the page, with a key of the reader's own (or through the conversation service of this machine) | asked through the conversation service, with a key the account may use there |
| the example projects and templates | files of the package, changeable | files of the page, the same for everybody, read |

The code is the same. **The page says which it is by what it declares, and each part asks the page**: the library asks how the partition of the person's projects is kept ([what is kept](slide-portal.md#what-is-kept)), the assistant whether the page has the conversation service ([slide-assistant.md](slide-assistant.md)). Nothing in the package names a backend. Parent: [README.md](README.md).

<!--renderComp=DiagramText-->
```text
the page of the product (script-page/product-page.mjs writes it)
┌─────────────────────────────────────────────────────────┐
│ .doc-page/asset-storage.yaml                            │
│   a storage point `cloud` (the storage service),        │
│   space `slide`, its account: the auth provider         │
│ item/real/partition.yaml                                │──► the library: projects
│   the partition `real` (My projects) of the object         │    kept for the account
│   Slides, kept at that point                            │
│ item/example/                                           │──► the examples: read
│   the example projects and templates: files           │    by everybody
│ .doc-page/service.yaml                                  │──► the assistant: asked
│   the service subsystem, the template conversation      │    through the service
│ the object Account   the auth provider (the user pool)  │──► the bar: who is
│ entry: PortalDefault the address opens the portal       │    signed in
└─────────────────────────────────────────────────────────┘
```

## The key of the app

One key names the package at every service: **`slide`** (`comp-mdx/slide-app.js`: `SLIDE_APP`). It is what the conversations of the assistant are filed under at the conversation service, the app a model is asked from (a key group limited to apps answers by it), and the space of the storage service the projects are kept in (`space` of the storage point). One key on purpose: what an account has under it is this app's, at every service, and nothing else of the account.

## The page

`script-page/product-page.mjs` makes the doc page the product is made of, into a folder outside any git work tree, where it is pushed from and then removed. The page is the same every time it is made.

| part | what it is |
| --- | --- |
| the entry | the packages `slide`, `remote-service` and `aws-utils`, and those `slide` itself needs (`packageDependList` of its `doc-package.yaml`, read when the page is made); the address opens the portal Slides (`PortalDefault`) |
| the object **Account** | the auth provider of the deployment (its user pool), of the type `aws-utils.auth-cognito`. Its id is kept across runs in `page-id.yaml`, since the session of a person signed in, the storage point and the service backend all name the provider by it |
| the storage point `cloud` | the storage service of the deployment (`aws-utils.remote`), reached by the page as the person signed in, in the space `slide` of their account; it tells the page of changes, so a project saved in another tab or on another device shows at once |
| the object **Slides** | the object of the package, copied **with its id**: its object file, its entry asset and the partition `example` only, and of those only what git would commit of the checkout. Every account's projects are filed at the storage service under that id, so it stays the one the package has |
| the partition `real` | bound to the storage point (`partition.yaml`): it holds nothing in the page; each account's own projects and templates are at the storage service |
| `.doc-page/service.yaml` | one address of a backend, the backend service subsystem of the deployment, asked as the person signed in; the page relies on the template `conversation` there, **not required**: the page opens and the projects work while the service is down |
| documents | `README.md` (what this is), `account.md` (who is signed in, the password, the authenticator) |

The addresses of the backends come from the `config_gen.yaml` their ensure scripts wrote (the auth provider, the service subsystem, the storage service). The page made is read once more, whole, as the development server reads it, and the script fails when an object of it does not read or the partition `real` is not bound to its point.

## Accounts

<a id="accounts"></a>On a page that has accounts the bar of the portal shows who is signed in (react-doc's control `AuthSessionLine`), and the library and the assistant follow the account the reader acts as (`portal/slide-account.js`):

| | read from |
| --- | --- |
| `account.providerRef` | the auth provider of the storage point of the partition `real`; else of the backend of the conversation service; nothing on a page with neither |
| `account.isOffered` | whether the page has accounts at all |
| `account.access` | `full`, `edit`, `read` or `none`: what the reader may do as the account they act as (`sessionAccessGet` of the page's auth layer); `full` on a page without accounts |

- **Signed in**: *My projects* are the account's, the same on every device; Home says so.
- **Nobody signed in**: the examples are read and played; nothing of a person is kept, and the bar offers to sign in, saying what for.
- **An access that only reads**: projects are opened and played, nothing is made or changed, and what makes things is out of use with the reason.

## The role, the policy, the key group

What the deployment holds first, each made by its own script of the backend, none by this package:

| | name | what for |
| --- | --- | --- |
| a role (a group of the user pool) | `product-slide` | who the product lets in |
| a sign-up policy | `slide` | who may register at the way in *Join Slide*, and the roles a registration gives: `product-slide`, and `doc-storage`, by which the storage service keeps the projects |
| a key group of the llm service | for the app `slide` | a model for the assistant without a key of one's own |

The product has two ways in (`gateList` of `product.yaml`): **Join Slide** (register with an email) and **Slide** (sign in, the default).

## Making and upgrading it

```text
launch-dev product slide push --note "…"   the page made (script-page/product-page.mjs) and
                                           pushed as the next version of the doc page Slide
launch-dev product slide make              the first time: the workspace, the template, the
                                           deployment, the product, a target; built and placed
launch-dev product slide upgrade           the product brought to the latest version
launch-dev product slide prune             the versions and builds no target can show any
                                           more, removed (--dry-run says which)
```

The commands are `product_make.py` of the deployment service, handed `product.yaml` (`@aws_oa/_doc_page_deploy/doc_page_deploy_impl.md#products-of-apps`); `page --out DIR` makes the page into a folder and pushes nothing, to look at what `push` would send; `remove` takes away what `make` made, the doc page and its versions staying. A change of the package reaches the product by `push`, then `upgrade`.

## The address

<a id="the-address"></a>A product placed has a generated address. Its own name, **`slide.{domain}`**, is a name below a domain attached to the deployment, given to the target of the product by the deployment service: `POST /address/create` with `{ host, endpoint: { kind: "target", targetId } }` (`@react-doc/backend_remote/deploy/doc/remote-deploy-contract.md#addresses-and-domains`), asked through the maintenance door of the service as the operator account:

```sh
cd {aws_oa}/_doc_page_deploy
python3 deploy_maintain.py call GET /overview --user-id {operator}        # the targets, the domains and their state
python3 deploy_maintain.py call POST /address/create --user-id {operator} \
  --args '{"host": "slide.{domain}", "endpoint": {"kind": "target", "targetId": "{the target of the product}"}}'
```

- **The domain is attached first, once for every product** (its hosted zone is in Route 53 of the account: `@aws_oa/_doc_page_deploy/doc_page_deploy_impl.md#domains`). A name below it given to a target is one entry of the edge and one row: no action, and it answers within a minute.
- **The address leads to the way in** for whoever is not signed in, and to the portal Slides after.
- The generated address keeps working beside it.

The product is at **`https://slide.{domain}/`**.

**Slide v17** went live on 2026-12-24 (+09) at **https://slide.mesospharo.link/**. The editor answers without freezing: a change draws only what it changed, a press during which the pointer moves a little still selects, and large pictures are held aside while a project is edited ([slide-portal.md](slide-portal.md#what-a-change-draws), [slide-project.md](slide-project.md#pictures-held-aside)). v16 (2026-12-23) added picture popups in Play and offline HTML, visibility settings for exports, and a retry action for failed saves. The deployment uses the role, sign-up policy and key group above. The sign-in redirect preserves the requested project or build target address. Local browser checks covered picture replacement, interrupted saves, retries, refresh, playback and both exports. The live site showed the sign-in page. Signed-in browser actions and the assistant with a real model remain untested on the live site.

## Files

```text
product.yaml                    the product, as the package says it: the page, the names of
                                its workspace, template and deployment, its portal, its role,
                                its policy, its ways in
product.0.yaml                  what is of one deployment: the operator account, and what the
                                tool wrote of the deployment. Ignored by git
page-id.yaml                    the id of the object Account of the page, kept across runs.
                                In git: an id is no secret
script-page/product-page.mjs    the page of the product
script-page/page-script-util.mjs  what the scripts share: the routes of the development
                                server run in node over the files of one doc page
comp-mdx/slide-app.js           the key of the app
comp-mdx/portal/slide-account.js      the account the reader acts as, what they may do
comp-mdx/portal/SlideLibraryStore.js  the projects of the person: files, a browser, an account
```

## Not here

- **A link of an account** (the app handed to somebody else without their signing in, to read or to work) is the backend's and is not offered in the bar of the portal.
- **The account control and the pages of the way in** are react-doc's and have one language.
- **Projects kept in a browser** are not taken over when the same person signs in at the product.
