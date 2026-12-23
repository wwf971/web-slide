# slide

Decks of slides drawn on a canvas: a react-doc package built on the card diagram framework (react-doc's package `cloud-dev-vis`). Every page of a deck is a diagram with a path; a page is zoomed into through its states; a deck is edited with a resource tree and an edit panel, played in the whole window, made with an assistant, and taken away as a PDF or as one html file.

The design, the concepts and the folders of the package: **[doc/README.md](doc/README.md)**.

## Running it

The package is served as a doc page by react-doc's development server; its address opens the app (the portal Slides).

```sh
node {react-doc}/main/frontend/cli/doc-cli.js dev {this folder} --port 45264
npm test        # the tests of the deck format (node --test)
```

Decks made there are files of the partition `real` of the package's object, which git ignores. With the assistant reaching a conversation service, and as a product of a remote backend where people sign in: [doc/README.md](doc/README.md#running-it-on-this-machine), [doc/slide-product.md](doc/slide-product.md).

## legacy/

What this repository held before the package, react-flow learning examples and components (an ER chart, edge components), is kept in [`legacy/`](legacy/README.md) and is no longer developed.
