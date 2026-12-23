// Makes the object of the package's doc page: an object of the type slide.library, which holds the decks
// and the page templates (the examples of the app in its partition example) and brings the portal Slides,
// and makes the address of the page open that portal (config PortalDefault of .doc-page/entry.yaml). Made by
// the code the page uses (the asset api of react-doc's dev server), never by hand.
//
//   cd {react-doc}/main/frontend
//   node --import tsx --import ./src/lib/node-test-register.js {this folder}/object-create.mjs [--force]
import fs from 'node:fs';
import path from 'node:path';
import { DIR_PACKAGE, argMapRead, pageApiOpen, reactDocDirGet, reactDocLoad } from './page-script-util.mjs';

const OBJECT_NAME = 'Slides';
const OBJECT_DESCRIPTION = 'the decks and the page templates of the app: its examples, and what a person keeps';
const TYPE_LIBRARY = 'slide.library';
const PORTAL_ID = 'studio';

async function main() {
	const argMap = argMapRead(process.argv.slice(2));
	const dirReactDoc = reactDocDirGet(argMap);
	const reactDoc = await reactDocLoad(dirReactDoc);
	const dirObjectFrontend = path.join(DIR_PACKAGE, '.doc-page/object-frontend');
	const existing = fs.existsSync(dirObjectFrontend) ? fs.readdirSync(dirObjectFrontend).filter(name => name.endsWith(`--${OBJECT_NAME}`)) : [];
	if (existing.length && argMap.force !== true) throw new Error(`the object ${OBJECT_NAME} exists (${existing.join(', ')}): --force makes it again`);
	for (const name of existing) fs.rmSync(path.join(dirObjectFrontend, name), { recursive: true, force: true });
	const api = pageApiOpen(reactDoc, DIR_PACKAGE, dirReactDoc);
	try {
		const created = await api.request('object-frontend/create', { docPageAlias: api.docPageAlias, typeId: TYPE_LIBRARY, name: OBJECT_NAME, description: OBJECT_DESCRIPTION });
		const fileEntry = path.join(DIR_PACKAGE, '.doc-page/entry.yaml');
		const text = fs.readFileSync(fileEntry, 'utf8').replace(/\n# the address of the page opens[^\n]*\nconfig:\n {2}PortalDefault: .*\n?$/s, '\n');
		fs.writeFileSync(fileEntry, `${text.trimEnd()}\n# the address of the page opens the portal Slides of the object ${OBJECT_NAME}: the app; a link to a document still opens the document\nconfig:\n  PortalDefault: frontend:${created.id}/${PORTAL_ID}\n`);
		process.stdout.write(`made frontend:${created.id} (${OBJECT_NAME}); the page opens its portal ${PORTAL_ID}\n`);
	} finally {
		api.close();
	}
}

main().catch((error) => {
	process.stderr.write(`${error.message}\n`);
	process.exitCode = 1;
});
