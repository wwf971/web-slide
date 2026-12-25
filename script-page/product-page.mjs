// Makes the doc page the PRODUCT Slide is made of (product_make.py of the deployment service,
// @aws_oa/_doc_page_deploy/product_make.py, runs this as ../product.yaml says (page.script), pushes
// the page to a vault as a version, and makes a template and a product of it). The page is the
// portal Slides of this package, served to people who sign in, with what is theirs kept for their
// account. It is made where it is pushed from, then removed: a folder OUTSIDE any git work tree
// (react-doc remote push sends what git would track), named by --out.
//
//   entry                 the packages slide and remote-service (by their names), aws-utils, and the
//                         packages slide itself needs (packageDependList of its doc-package.yaml, read
//                         when the page is made); the portal Slides opens the page (PortalDefault)
//   .doc-page/service.yaml   ONE address of a backend: the backend service subsystem of this deployment
//                         (@aws_oa/_doc_page_service), asked as the person signed in, and that the page
//                         relies on the service template "conversation": the assistant asks a model
//                         through it and keeps its conversations there, for the account. not required:
//                         the page opens, and the projects work, while the service is down
//   object Account        the auth provider of this deployment (the user pool)
//   storage point cloud   the storage service of this deployment (@aws_oa/_doc_page_storage), reached
//                         as the person signed in, in the space "slide" of their account, telling the
//                         page of changes (isNotifyEnabled)
//   the object Slides     the frontend object of the package, copied with its id: the object file, its
//                         entry asset and the partition example ONLY (the example projects and the page
//                         templates the app brings), and of those only what git would commit of the
//                         checkout as it is (the files it tracks, and the new ones it does not ignore).
//                         the partition playground, and anything git ignores, is never read
//   partition real        of the object Slides ("My projects"): bound to the storage point, so it holds
//                         nothing here; each account's own projects and page templates are kept at the
//                         storage service
//   documents             README.md (what this is), account.md
//
// The addresses come from the config_gen.yaml the ensure scripts of the backends wrote
// (_doc_page_service: where the subsystem is; _0_auth_cognito: the auth provider; _doc_page_storage:
// the storage service). The page is the same every time: the object Account is made with the id
// the first run recorded in ../page-id.yaml (productPage), and the object of the package keeps the
// id it has in the package, since every account's projects are filed at the storage service under it.
//
//   cd {react-doc}/main/frontend
//   node --import tsx --import ./src/lib/node-test-register.js {this folder}/product-page.mjs --out DIR --package-dir DIR --aws-oa DIR [--react-doc DIR]
//
//   --out DIR           the folder of the page: empty or not there yet
//   --package-dir DIR   a folder where the packages slide and remote-service are found by their
//                       names (links to them), as the builder finds them
//   --aws-oa DIR        the repository of the backends (product_make.py hands it)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DIR_PACKAGE, argMapRead, pageApiOpen, pageIdRead, pageIdWrite, reactDocDirGet, reactDocLoad } from './page-script-util.mjs';

const ALIAS = 'slide';
const TITLE = 'Slide';
// the key of the app: what the conversations of the page are filed under at the conversation service
// (comp-mdx/slide-app.js: SLIDE_APP), and the space of the storage point
const APP_KEY = 'slide';
const PACKAGE_NAME = 'slide';
const TYPE_ACCOUNT = 'aws-utils.auth-cognito';
// the type of the object of the package: it provides the portal Slides, and holds the projects
const TYPE_LIBRARY = 'slide.library';
export const PORTAL_NAME = 'studio';
const TEMPLATE_NAME = 'conversation';
const BACKEND_ID = 'cloud';
const BACKEND_TYPE = 'remote-service.subsystem';
const POINT_ID = 'cloud';
const STORAGE_TYPE = 'aws-utils.remote';
// the partition that is each account's own (type.yaml: "My projects")
const PARTITION_OWN = 'real';
// the partition whose items are files of the page: what everybody sees alike
const PARTITION_SHARED = 'example';
const OBJECT_DIR = '.doc-page/object-frontend';
// the ids of the objects of the page, in ../page-id.yaml
const PAGE_ID_KEY = 'productPage';
// the packages the page needs that react-doc's package/ folder does not hold, by the name of their
// folder among the packages given (the links of the product)
const PACKAGE_BY_FOLDER = { [PACKAGE_NAME]: PACKAGE_NAME, 'remote-service': 'remote-service' };

const block = (object, mode) => ['<!--renderComp=ObjectFrontend-->', '```yaml', `object: frontend:${object}`, `mode: ${mode}`, '```'].join('\n');

function genRead(yaml, dirAwsOa, subName, key) {
	const file = path.join(dirAwsOa, subName, 'config_gen.yaml');
	if (!fs.existsSync(file)) throw new Error(`${file} is not there: run the ensure scripts of ${subName} first`);
	const value = (yaml.parse(fs.readFileSync(file, 'utf-8')) ?? {})[key];
	if (!value) throw new Error(`${file} has no ${key}: run the ensure scripts of ${subName} first`);
	return value;
}

// what the page is made with: { subsystemUrl, storageUrl, auth } of this deployment
function backendOfDeploymentRead(yaml, dirAwsOa) {
	const provider = genRead(yaml, dirAwsOa, '_0_auth_cognito', 'auth_provider');
	const auth = { region: provider.region, userPoolId: provider.userPoolId, clientId: provider.clientId, accountApiUrl: provider.accountApiUrl };
	const missing = Object.entries(auth).filter(([, one]) => !one).map(([key]) => `auth_provider.${key}`);
	if (provider.federated) auth.federated = provider.federated;
	const subsystemUrl = genRead(yaml, dirAwsOa, '_doc_page_service', 'doc_page_service').api_endpoint;
	if (!subsystemUrl) missing.push('doc_page_service.api_endpoint');
	const storageUrl = genRead(yaml, dirAwsOa, '_doc_page_storage', 'doc_page_storage').api_endpoint;
	if (!storageUrl) missing.push('doc_page_storage.api_endpoint');
	if (missing.length) throw new Error(`missing in the config_gen.yaml of the backends: ${missing.join(', ')}`);
	return { subsystemUrl, storageUrl, auth };
}

// what the page takes of the package as the package says it now: the title of its own doc page, and
// the packages it needs by their names
function packageSayRead(yaml) {
	const entry = yaml.parse(fs.readFileSync(path.join(DIR_PACKAGE, '.doc-page/entry.yaml'), 'utf-8'))?.docEntry ?? {};
	const config = yaml.parse(fs.readFileSync(path.join(DIR_PACKAGE, 'doc-package.yaml'), 'utf-8')) ?? {};
	const dependNameList = (Array.isArray(config.packageDependList) ? config.packageDependList : [])
		.map((one) => (typeof one === 'string' ? one : one?.name))
		.filter((name) => typeof name === 'string' && name);
	return { title: String(entry.title || PACKAGE_NAME), titleShort: String(entry.titleShort || ''), dependNameList };
}

// the files of the package below a folder that git would commit of the checkout as it is now: the
// ones it tracks and still has, and the new ones it does not ignore (script-build/pages-deploy.sh
// --worktree builds the static page of the same). paths from the folder of the package, with "/"
function packageFileListRead(dirRel) {
	const done = spawnSync('git', ['-C', DIR_PACKAGE, 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', dirRel], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });
	if (done.status !== 0) throw new Error(`${DIR_PACKAGE}: git did not list its files (${String(done.stderr || done.error?.message || '').trim()}): the page is made from a checkout of the package, of what git would commit of it`);
	return [...new Set(done.stdout.split('\0').filter(Boolean))].filter((file) => fs.existsSync(path.join(DIR_PACKAGE, file)));
}

// an object folder of the package copied: object.yaml, portal.yaml, its entry asset and the one
// partition of files, each file only when it is in fileList. nothing else of the folder is opened
function objectCopy(yaml, fileList, folder, dirOut) {
	const dirRel = `${OBJECT_DIR}/${folder}`;
	const meta = yaml.parse(fs.readFileSync(path.join(DIR_PACKAGE, dirRel, 'object.yaml'), 'utf-8')) ?? {};
	// a file of the folder as its parts below it: [object.yaml], [item, {entry}, item.yaml], …
	const partListOf = (file) => (file.startsWith(`${dirRel}/`) ? file.slice(dirRel.length + 1).split('/') : []);
	const isOfEntry = (partList) => partList[0] === 'item' && partList.length > 2 && partList[1].split('--')[0] === String(meta.entry);
	const isCopied = (partList) => {
		if (partList.length === 1) return partList[0] === 'object.yaml' || partList[0] === 'portal.yaml';
		return isOfEntry(partList) || (partList[0] === 'item' && partList.length > 2 && partList[1] === PARTITION_SHARED);
	};
	const copiedList = fileList.filter((file) => isCopied(partListOf(file)));
	for (const file of copiedList) {
		fs.mkdirSync(path.dirname(path.join(dirOut, file)), { recursive: true });
		fs.copyFileSync(path.join(DIR_PACKAGE, file), path.join(dirOut, file));
	}
	// the type and the name of the object, from the head of its entry asset
	const entryItemFile = copiedList.find((file) => {
		const partList = partListOf(file);
		return isOfEntry(partList) && partList.length === 3 && partList[2] === 'item.yaml';
	});
	if (!entryItemFile) throw new Error(`${path.join(DIR_PACKAGE, dirRel)}: its entry asset ${meta.entry} is not among the files git would commit`);
	const item = yaml.parse(fs.readFileSync(path.join(DIR_PACKAGE, entryItemFile), 'utf-8'));
	const head = yaml.parse(fs.readFileSync(path.join(DIR_PACKAGE, path.dirname(entryItemFile), `${item.versionIdHead}.${item.fileExt || 'yaml'}`), 'utf-8'));
	return { id: String(meta.id), typeId: String(head.type), name: String(head.name), folder, fileCount: copiedList.length };
}

// the partitions a type of the package declares itself (type.yaml: partitionList), by their ids
function typePartitionIdListRead(yaml, typeId) {
	const typeList = yaml.parse(fs.readFileSync(path.join(DIR_PACKAGE, 'type.yaml'), 'utf-8'))?.typeList ?? [];
	return (typeList.find((one) => one?.id === typeId)?.partitionList ?? []).map((one) => String(one?.id ?? ''));
}

async function main() {
	const argMap = argMapRead(process.argv.slice(2));
	if (typeof argMap.out !== 'string' || typeof argMap['package-dir'] !== 'string') throw new Error(`give --out DIR (the folder of the page) and --package-dir DIR (where ${Object.keys(PACKAGE_BY_FOLDER).join(' and ')} are found by their names)`);
	const dirReactDoc = reactDocDirGet(argMap);
	const reactDoc = await reactDocLoad(dirReactDoc);
	const { yaml } = reactDoc;
	const dirOut = path.resolve(argMap.out);
	if (dirOut === DIR_PACKAGE || dirOut.startsWith(DIR_PACKAGE + path.sep)) throw new Error(`${dirOut}: the page is made outside the package, never in it`);
	const dirMeta = path.join(dirOut, '.doc-page');
	if (fs.existsSync(dirMeta)) throw new Error(`${dirOut} holds a doc page already: name another folder, or remove it first`);
	const dirPackageSearch = path.resolve(argMap['package-dir']);
	for (const [folder, name] of Object.entries(PACKAGE_BY_FOLDER)) {
		const file = path.join(dirPackageSearch, folder, 'doc-package.yaml');
		if (!fs.existsSync(file) || yaml.parse(fs.readFileSync(file, 'utf-8'))?.name !== name) throw new Error(`${dirPackageSearch}: no package ${name} in it (as the folder ${folder})`);
	}
	if (typeof argMap['aws-oa'] !== 'string') throw new Error('give --aws-oa DIR: the repository of the backends whose addresses the page names');
	const backend = backendOfDeploymentRead(yaml, path.resolve(argMap['aws-oa']));
	const packageSay = packageSayRead(yaml);
	// the objects of the package, each by its object.yaml, among the files git would commit
	const fileList = packageFileListRead(OBJECT_DIR);
	const folderList = fileList.filter((file) => file.split('/').length === 4 && file.endsWith('/object.yaml')).map((file) => file.split('/')[2]);
	const idKept = pageIdRead(yaml, PAGE_ID_KEY);

	fs.mkdirSync(dirMeta, { recursive: true });
	// the entry names the package slide (and what it needs) once its object is copied: the
	// object Account is made first, by a page of the packages of the backends alone
	const packageNameList = (isWhole) => [...new Set([...(isWhole ? [PACKAGE_NAME] : []), 'remote-service', 'aws-utils', ...(isWhole ? packageSay.dependNameList : [])])];
	const entryWrite = (isWhole) => fs.writeFileSync(path.join(dirMeta, 'entry.yaml'), [
		'# The doc page Slide (slide: product.yaml): the portal Slides of the package, for whoever signs in,',
		'# with their own projects and the conversations of the assistant kept for their account. Made by',
		'# script-page/product-page.mjs of slide.',
		'docEntry:',
		`  title: ${JSON.stringify(packageSay.title)}`,
		...(packageSay.titleShort ? [`  titleShort: ${JSON.stringify(packageSay.titleShort)}`] : []),
		`  homeDoc: ~${ALIAS}/README.md`,
		'# slide: the object of the projects and the portal Slides; remote-service: the type of the service',
		'# backend the page names (service.yaml); aws-utils: the auth kind cognito and the storage type remote;',
		'# the others: what slide itself needs (packageDependList of its doc-package.yaml)',
		'packageList:',
		...packageNameList(isWhole).map((name) => `  - name: ${name}`),
		'source:',
		'  - action: addFolder',
		`    alias: ${ALIAS}`,
		'    path: ..',
		'    collect: recursive',
		'sidePanelById:',
		'  main:',
		'    tree:',
		`      - doc: ~${ALIAS}/README.md`,
		`        text: ${TITLE}`,
		`      - doc: ~${ALIAS}/account.md`,
		'        text: Account',
		...(isWhole ? [
			'# the address of the site opens the portal Slides of the object Slides; a link to a document still',
			'# opens the document',
			'config:',
			`  PortalDefault: frontend:${libraryId}/${PORTAL_NAME}`,
		] : []),
		'',
	].join('\n'));
	let libraryId = '';
	entryWrite(false);
	const serviceWrite = (providerRef) => fs.writeFileSync(path.join(dirMeta, 'service.yaml'), [
		'# The service backends of this doc page, and the service it relies on',
		'# (@react-doc/main/doc_page_impl_service_dashboard.md#service-backends-of-a-page).',
		'#',
		`# ${BACKEND_ID}: the backend service subsystem of this deployment, asked as the person signed in. it is the one`,
		'# address of a backend this page knows: the conversation service is asked there, by the name of its',
		'# template, and the subsystem carries the call to whoever provides it.',
		'backendList:',
		`  - id: ${BACKEND_ID}`,
		`    type: ${BACKEND_TYPE}`,
		'    label: Cloud',
		`    config: { url: ${JSON.stringify(backend.subsystemUrl)} }`,
		`    auth: { provider: ${JSON.stringify(providerRef)} }`,
		'# not required: the projects and the editor work without it, so the page opens while the service is down',
		'requireList:',
		`  - template: ${TEMPLATE_NAME}`,
		`    backend: ${BACKEND_ID}`,
		'    isRequired: false',
		`    note: the model the assistant asks, and its conversations, kept for the account signed in (filed under the app ${APP_KEY})`,
		'',
	].join('\n'));
	const storageFileWrite = (providerRef) => fs.writeFileSync(path.join(dirMeta, 'asset-storage.yaml'), [
		'# The storage points of this doc page (@react-doc/main/doc_page_impl_asset_storage.md#declaring-storage-points).',
		`# The partition "${PARTITION_OWN}" (My projects) of the object Slides is bound to the point below: the projects and the`,
		'# page templates a person makes are kept at the storage service, for their account.',
		'storagePointList:',
		'  # the storage service of aws-utils, reached by the page as the person signed in, in the space of the',
		`  # app (${APP_KEY}) of their account; it tells the page of changes, so a project saved in another tab or on`,
		'  # another device shows at once',
		`  - id: ${POINT_ID}`,
		`    type: ${STORAGE_TYPE}`,
		'    label: Cloud',
		`    config: { url: ${JSON.stringify(backend.storageUrl)}, space: ${APP_KEY}, isNotifyEnabled: true }`,
		`    auth: { provider: ${JSON.stringify(providerRef)} }`,
		'',
	].join('\n'));
	storageFileWrite('frontend:0');
	serviceWrite('frontend:0');
	let idAccount = '';
	const api = pageApiOpen(reactDoc, dirOut, dirReactDoc, { packageSearchDirList: [dirPackageSearch] });
	try {
		const created = await api.request('object-frontend/create', {
			docPageAlias: api.docPageAlias, typeId: TYPE_ACCOUNT, name: 'Account', description: 'signs people in with the Cognito user pool of this deployment', ...(idKept.accountObjectId ? { id: idKept.accountObjectId } : {}),
		});
		idAccount = created.id;
		await api.request('object-frontend/meta/set', { id: idAccount, metadata: { auth: backend.auth } });
	} finally {
		api.close();
	}
	storageFileWrite(`frontend:${idAccount}`);
	serviceWrite(`frontend:${idAccount}`);

	const objectList = folderList.map((folder) => objectCopy(yaml, fileList, folder, dirOut));
	const library = objectList.find((one) => one.typeId === TYPE_LIBRARY);
	if (!library) throw new Error(`${path.join(DIR_PACKAGE, OBJECT_DIR)}: no object of the type ${TYPE_LIBRARY} (Slides, which provides the portal ${PORTAL_NAME}) is among the files git would commit`);
	libraryId = library.id;
	if (!typePartitionIdListRead(yaml, library.typeId).includes(PARTITION_OWN)) throw new Error(`${path.join(DIR_PACKAGE, 'type.yaml')}: the type ${library.typeId} declares no partition ${PARTITION_OWN} (partitionList), where each account's own library are kept`);
	// its own partition, bound to the storage point: all its folder holds is the bind
	const dirOwn = path.join(dirOut, OBJECT_DIR, library.folder, 'item', PARTITION_OWN);
	fs.mkdirSync(dirOwn, { recursive: true });
	fs.writeFileSync(path.join(dirOwn, 'partition.yaml'), [
		`storagePoint: ${POINT_ID}`, `storageType: ${STORAGE_TYPE}`, `owner: { ref: frontend:${library.id}, typeId: ${library.typeId} }`, `partition: ${PARTITION_OWN}`, '',
	].join('\n'));
	entryWrite(true);
	if (pageIdWrite(yaml, PAGE_ID_KEY, { accountObjectId: idAccount })) process.stdout.write(`the id of the object Account recorded in page-id.yaml (${PAGE_ID_KEY})\n`);

	fs.writeFileSync(path.join(dirOut, 'README.md'), [
		`# ${TITLE}`,
		'',
		'Slide projects drawn on a canvas: every page a scene with a path, edited with a resource tree and an edit panel, played in the whole window, made with an assistant, taken away as a PDF or as one html file.',
		'',
		'- **The example projects and the page templates the app brings** are files of this page, the same for everybody.',
		`- **Your own projects and page templates** have a partition of their own, **My projects** of the object Slides, kept at the storage service of this site for your account (its space ${APP_KEY}): the same on every device you sign in on.`,
		'- **The assistant** asks a language model through the conversation service of this site, and its conversations are kept there for your account.',
		'',
		block(idAccount, 'session'),
		'',
	].join('\n'));
	fs.writeFileSync(path.join(dirOut, 'account.md'), [
		'# Account',
		'',
		'Who is signed in, the password, the authenticator app. Your projects and the conversations of the assistant are kept for the account signed in, and for nobody else.',
		'',
		block(idAccount, 'session'),
		'',
	].join('\n'));

	// the page read once more, whole, as the development server reads it: nothing of its objects
	// said to be wrong, every object found, and the partition of the account's projects bound to the point
	const apiWhole = pageApiOpen(reactDoc, dirOut, dirReactDoc, { packageSearchDirList: [dirPackageSearch] });
	try {
		const docPageReadList = (await apiWhole.objectConfigGet()).docPageList;
		const problemList = docPageReadList.flatMap((docPage) => docPage.problemList ?? []);
		if (problemList.length) throw new Error(`the page made has objects that do not read: ${problemList.join('; ')}`);
		const objectReadList = docPageReadList.flatMap((docPage) => docPage.objectList ?? []);
		for (const object of [{ id: idAccount, name: 'Account' }, ...objectList]) {
			if (!objectReadList.some((one) => one.id === object.id)) throw new Error(`the page made does not read its object ${object.name} (frontend:${object.id})`);
		}
		const bind = objectReadList.find((one) => one.id === library.id).partitionStorageList?.find((one) => one.partition === PARTITION_OWN);
		if (bind?.pointId !== POINT_ID || bind.unavailableReason) throw new Error(`the partition ${PARTITION_OWN} of ${library.name} is not bound to the storage point ${POINT_ID}${bind?.unavailableReason ? `: ${bind.unavailableReason}` : ''}`);
	} finally {
		apiWhole.close();
	}
	process.stdout.write(`made ${dirOut}: the account frontend:${idAccount}, ${objectList.map((one) => `${one.name} frontend:${one.id} (${one.typeId}, ${one.fileCount} files)`).join(', ')}; the partition ${PARTITION_OWN} of ${library.name} bound to the storage point ${POINT_ID} (space ${APP_KEY}); opened by frontend:${library.id}/${PORTAL_NAME}\n`);
}

main().catch((error) => {
	process.stderr.write(`${error.message}\n`);
	process.exitCode = 1;
});
