# Slide

A **project** holds pages, assets and build targets. Each **page** is a canvas you can edit. A **build target** selects and orders pages for playback or export to PDF or HTML. You can create several build targets from the same project.

Slide uses the card diagram framework in the react-doc package `cloud-dev-vis`. See the [package guide](doc/README.md) for the editor, assistant and project format.

The [virtual folder format](doc/slide-folder.md) separates page files and binary assets. It includes a local converter and an [opt-in editor connection to Souko](doc/slide-folder.md#editor-storage).

## Running it

The package is served as a doc page by react-doc's development server; its address opens the app (the portal Slides).

```sh
node {react-doc}/main/frontend/cli/doc-cli.js dev {this folder} --port 45264
npm test        # the tests of the project format (node --test)
```

Projects made there are files of the partition `real` of the package's object, which git ignores. With the assistant reaching a conversation service, and as a product of a remote backend where people sign in: [doc/README.md](doc/README.md#running-it-on-this-machine), [doc/slide-product.md](doc/slide-product.md).

## legacy/

What this repository held before the package, react-flow learning examples and components (an ER chart, edge components), is kept in [`legacy/`](legacy/README.md) and is no longer developed.
