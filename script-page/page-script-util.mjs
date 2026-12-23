// What the scripts of script-page/ share: the routes of the asset api of react-doc's development
// server, run in node over the files of one doc page, so the objects and items a script makes are
// made by the code the page uses (the Frontend objects tab, a mode's assetCreate), never by hand.
//
// The scripts that make objects run from react-doc's main/frontend, where tsx (which reads the
// plugin's TypeScript) is installed; the second --import is the loader the plugin's own tests use:
//
//   cd {react-doc}/main/frontend
//   node --import tsx --import ./src/lib/node-test-register.js {this folder}/<script>.mjs …
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DIR_SCRIPT = path.dirname(fileURLToPath(import.meta.url));
// the folder of the package
export const DIR_PACKAGE = path.resolve(DIR_SCRIPT, '..');
// the ids of the objects of the pages the scripts make, kept in git
export const FILE_PAGE_ID = path.join(DIR_PACKAGE, 'page-id.yaml');

// react-doc: --react-doc DIR, else REACT_DOC_DIR, else beside the folder of the repository
export function reactDocDirGet(argMap) {
	const dir = path.resolve(argMap['react-doc'] ?? process.env.REACT_DOC_DIR ?? path.resolve(DIR_PACKAGE, '../react-doc'));
	if (!fs.existsSync(path.join(dir, 'main/frontend/plugin/doc-asset-server.ts'))) throw new Error(`${dir} is no checkout of react-doc (give --react-doc DIR)`);
	return dir;
}

export function argMapRead(argList) {
	const argMap = {};
	for (let index = 0; index < argList.length; index++) {
		const key = argList[index];
		if (!key.startsWith('--')) throw new Error(`an option starts with "--": ${key}`);
		const value = argList[index + 1];
		if (value === undefined || value.startsWith('--')) argMap[key.slice(2)] = true;
		else {
			argMap[key.slice(2)] = value;
			index += 1;
		}
	}
	return argMap;
}

// what is kept under key in page-id.yaml ({} before the first page was made)
export function pageIdRead(yaml, key) {
	const held = fs.existsSync(FILE_PAGE_ID) ? yaml.parse(fs.readFileSync(FILE_PAGE_ID, 'utf-8')) ?? {} : {};
	const one = held[key];
	return one && typeof one === 'object' ? { ...one } : {};
}

// keys written under key of page-id.yaml, a key at a time, the rest of the file (its comments too)
// kept; true when something changed
export function pageIdWrite(yaml, key, patch) {
	const held = pageIdRead(yaml, key);
	const changed = Object.entries(patch).filter(([name, value]) => value && held[name] !== value);
	if (changed.length === 0) return false;
	const doc = fs.existsSync(FILE_PAGE_ID) ? yaml.parseDocument(fs.readFileSync(FILE_PAGE_ID, 'utf-8')) : new yaml.Document({});
	if (!doc.contents) doc.contents = doc.createNode({});
	for (const [name, value] of changed) doc.setIn([key, name], value);
	fs.writeFileSync(FILE_PAGE_ID, doc.toString());
	return true;
}

export async function reactDocLoad(dirReactDoc) {
	const dirFrontend = path.join(dirReactDoc, 'main/frontend');
	const importOf = (relPath) => import(pathToFileURL(path.join(dirFrontend, relPath)).href);
	const [{ assetStoreCreate }, { docAssetMiddlewareCreate }, { docAssetConfigLoad, loadConfigDoc }, { objectFrontendConfigOfDocPageListGet }] = await Promise.all([
		importOf('plugin/doc-asset-store.ts'), importOf('plugin/doc-asset-server.ts'), importOf('plugin/doc-source.ts'), importOf('plugin/doc-object-frontend.ts'),
	]);
	const yaml = createRequire(path.join(dirFrontend, 'package.json'))('yaml');
	return { assetStoreCreate, docAssetMiddlewareCreate, docAssetConfigLoad, loadConfigDoc, objectFrontendConfigOfDocPageListGet, yaml, dirFrontend };
}

// one request of the asset api of the development server, answered { code, message, data }
function requestRun(middleware, method, route, body) {
	return new Promise((resolve) => {
		const req = new EventEmitter();
		req.method = method;
		req.url = `/__doc-asset/${route}`;
		const res = { statusCode: 200, setHeader: () => {}, end: (text) => resolve(JSON.parse(String(text))) };
		middleware(req, res, () => resolve({ code: -1, message: `no route ${route}`, data: null }));
		process.nextTick(() => {
			if (method === 'POST') req.emit('data', Buffer.from(JSON.stringify(body ?? {})));
			req.emit('end');
		});
	});
}

// the asset api over the doc page of dirPage, as `react-doc dev dirPage` would serve it alone, with
// the packages found in react-doc's package/ (ai-utils, public-link, aws-utils) and in the folders of
// packageSearchDirList (a page naming this package and remote-service by their names finds them there).
// answers { request(route, body), objectConfigGet(), docPageAlias, close() }
export function pageApiOpen(reactDoc, dirPage, dirReactDoc, { packageSearchDirList = [] } = {}) {
	const configFile = path.join(dirPage, 'config.page-script.yaml');
	const searchList = [...packageSearchDirList, path.join(dirReactDoc, 'package')];
	fs.writeFileSync(configFile, `docEntry:\n  dir: .\npackageSearchDirList:\n${searchList.map((one) => `  - ${JSON.stringify(one)}\n`).join('')}`);
	const { assetStoreCreate, docAssetMiddlewareCreate, docAssetConfigLoad, loadConfigDoc, objectFrontendConfigOfDocPageListGet } = reactDoc;
	const middleware = docAssetMiddlewareCreate({
		endpoint: '/__doc-asset',
		storeGet: () => assetStoreCreate(docAssetConfigLoad(configFile)),
		rootAbsPathByPathGet: () => new Map(),
		usageScan: () => [],
		objectFrontendConfigGet: () => {
			const configDoc = loadConfigDoc(configFile);
			const assetConfig = docAssetConfigLoad(configFile);
			const assetFolderByAlias = new Map(assetConfig.docPageList.map((docPage) => [docPage.alias, docPage.folderDefault]));
			return objectFrontendConfigOfDocPageListGet(configDoc.docEntry.docPageList, dirPage, assetFolderByAlias, configDoc.typeDeclared.typeList, assetConfig.storage);
		},
	});
	const docPageAlias = loadConfigDoc(configFile).docEntry.docPageList[0].alias;
	const answerRead = (route, result) => {
		if (result.code !== 0) throw new Error(`${route}: ${result.message}`);
		return result.data;
	};
	return {
		docPageAlias,
		request: async (route, body) => answerRead(route, await requestRun(middleware, 'POST', route, body)),
		// the frontend objects of the page as its files say now: { docPageList: [{ alias, objectList, … }] }
		objectConfigGet: async () => answerRead('object-frontend/config', await requestRun(middleware, 'GET', 'object-frontend/config')),
		close: () => fs.rmSync(configFile, { force: true }),
	};
}

// the time text of the project, 20261116_21000000+09, of a moment (now) in the zone of the machine
export function timeTextOf(date = new Date()) {
	const pad = (value, size = 2) => String(value).padStart(size, '0');
	const offset = -date.getTimezoneOffset();
	const zone = `${offset >= 0 ? '+' : '-'}${pad(Math.floor(Math.abs(offset) / 60))}`;
	return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}${pad(Math.floor(date.getMilliseconds() / 10))}${zone}`;
}
