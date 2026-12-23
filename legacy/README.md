# legacy

What this repository held before it became the react-doc package `slide` (`../doc/README.md`): **react-flow learning examples and components**. It is kept as it was and is no longer developed.

| folder | holds |
| --- | --- |
| `src/examples/` | the react-flow examples, numbered: a basic flow, custom handles, a node resized by dragging, a node with editable text, interaction, layouting |
| `src/er-chart/` | `ERChart`, an entity relationship chart of table nodes |
| `src/edges/` | edge components: a rectangular edge with segments dragged (`edge-rec`), a bezier edge, a switcher between them |
| `src/nodes/`, `src/test-page/` | a wrapper of node components; the page the examples are listed on |
| `doc/doc-ai.md` | the notes the examples were written by |

**Running it**: it is a Vite app, and a project of the global pnpm workspace as `2026/web-slide/legacy` (it imports `@wwf971/react-comp-misc` from the workspace).

```sh
cd legacy
pnpm install      # once, from the workspace
pnpm run dev
```

The text below is the README the folder had: the one of the Vite template it was started from.

---

# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.