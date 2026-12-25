// Writes the examples of the app into its object (doc/slide-project.md#partitions): the projects of example/project/
// and the page templates of example/template/, each file one data item of the partition example of the
// object of the type slide.library. A file is written as it is (its comments too); its base name is the key
// of its item. Written by the routes of the development server, so it is what the page itself would write.
//
//   cd {react-doc}/main/frontend
//   node --import tsx --import ./src/lib/node-test-register.js {this folder}/example-write.mjs [--react-doc DIR] [--check] [--force]
//
// Every file is checked first, and nothing is written while one does not pass:
//   a project       a document of scenes (version: 1, a sceneList of unique paths), every page with its box
//                first, no problem of slideProjectProblemListGet, every node of a known kind, inside its page,
//                every link leading somewhere, every line joining handles that are there
//   a template   read by slideTemplateRead, and checked as the one page of a project of its shape
// Then: an item is made for a file that has none, an item whose text or name differs is written over in
// place, an example item whose file is gone is removed. What it did is printed, a line a thing.
// The store keeps a removed item in its folder, marked deleted (it can be restored); an example is its file,
// so the folders of the removed items of this partition go too, and the partition holds what is listed.
//
// The order the app lists them in is the order their items were made in: example/order.yaml names it
// ({ project: [key], template: [key] }; a file it does not name comes after, by its name).
//   --check   checks only: nothing is written
//   --force   removes every example item first and makes them again, in order
import fs from 'node:fs';
import path from 'node:path';
import { SLIDE_KIND_PROJECT } from '../comp-mdx/slide-app.js';
import { DIR_PACKAGE, argMapRead, pageApiOpen, reactDocDirGet, reactDocLoad } from './page-script-util.mjs';
import {
	SLIDE_BOX_TYPE, SLIDE_PAGE_BOX_ID, slideAnimationListGet, slideProjectInfoGet, slideProjectProblemListGet, slideLinkResolve, slidePageListGet, slidePathNormalize,
	slideStateListGet, slideTemplateRead,
} from '../comp-mdx/project/slide-project.js';
import { citationCheck } from '../comp-mdx/project/slide-citation.js';
import { templateScenesBuild } from '../comp-mdx/project/slide-template.js';
import { slideNumberTextGet } from '../comp-mdx/project/slide-number.js';

const TYPE_LIBRARY = 'slide.library';
const PARTITION = 'example';
const STORE = 'local';
const DIR_EXAMPLE = path.join(DIR_PACKAGE, 'example');
const KIND_LIST = ['project', 'template'];

// the kinds a page may hold: those of the registry of the app (comp-mdx/kind/slide-registry.js), which is
// React and is not read here. Kept by hand beside it:
//   the base series of the card diagram framework (cloud-dev-vis: card-diagram-node-registry.js)
const KIND_BASE_LIST = ['table', 'operator', 'card-note', 'card-brief', 'card-label', 'card-three-dots', 'card-database', 'card-icon', 'card-caption', 'card-matrix', 'scene-box', 'color-block', 'card-index', 'card-legend', 'card-graph', 'card-sheet', 'card-sheet-switch', 'card-sheet-callout', 'card-image', 'card-mark', 'card-comp', 'card-stack', 'group'];
//   its drawing layer (ParametricFeature.jsx)
const KIND_DRAW_LIST = ['shape', 'text'];
//   its switch layer (SwitchNodeKinds.jsx)
const KIND_SWITCH_LIST = ['scene-embed', 'scene-stack', 'scene-link', 'scene-tabs', 'scene-title'];
//   the slide series (comp-mdx/kind/slide-kind.jsx)
const KIND_SLIDE_LIST = ['slide-number', 'slide-path', 'slide-nav', 'slide-progress', 'slide-toc', 'slide-state', 'slide-citations'];
const KIND_KNOWN_SET = new Set([...KIND_BASE_LIST, ...KIND_DRAW_LIST, ...KIND_SWITCH_LIST, ...KIND_SLIDE_LIST]);
// the smallest box of the kinds that have one (contract.sizeMin of each): a smaller one is not drawn
const KIND_SIZE_MIN = {
	shape: [12, 12], 'scene-box': [40, 40], 'color-block': [80, 60], 'card-stack': [120, 80], group: [24, 24], 'card-sheet-callout': [24, 24], 'card-image': [8, 8],
	'slide-number': [24, 14], 'slide-path': [60, 14], 'slide-progress': [40, 2], 'slide-toc': [80, 30], 'slide-state': [60, 18], 'slide-citations': [80, 16],
};

const isMapping = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const SEGMENT_RE = /^[\p{Ll}\p{Lo}\p{N}]+(?:-[\p{Ll}\p{Lo}\p{N}]+)*$/u;

// ---------------------------------------------------------------- checks

// what of one page does not hold: [message]
function pageProblemListGet(value, page, pageSize) {
	const problemList = [];
	const say = message => problemList.push(`${page.path}: ${message}`);
	const nodeList = Array.isArray(page.scene.diagram?.nodes) ? page.scene.diagram.nodes : [];
	const first = nodeList[0];
	if (first?.renderer?.type !== SLIDE_BOX_TYPE || first.id !== SLIDE_PAGE_BOX_ID) say(`its first node is its box (id ${SLIDE_PAGE_BOX_ID}, ${SLIDE_BOX_TYPE})`);
	else if (first.position?.x !== 0 || first.position?.y !== 0 || first.size?.width !== pageSize.width || first.size?.height !== pageSize.height) say(`its box stands at 0, 0 and is ${pageSize.width} × ${pageSize.height}`);
	const nodeById = new Map();
	// a card a stack holds is placed by the stack
	const idHeldSet = new Set(nodeList.flatMap(node => (Array.isArray(node?.contain?.nodeIdList) ? node.contain.nodeIdList : [])));
	for (const node of nodeList) {
		const id = node?.id;
		if (typeof id !== 'string' || !id) { say('a node has no id'); continue; }
		if (nodeById.has(id)) say(`two nodes are named ${id}`);
		nodeById.set(id, node);
		const type = node.renderer?.type;
		if (type === "slide-citations") { try { citationCheck(node.data); } catch (error) { say(error.message); } }
		if (!KIND_KNOWN_SET.has(type)) say(`the node ${id} is of no known kind: ${type}`);
		if (!Array.isArray(node.handles)) say(`the node ${id} lists no handles (handles: [])`);
		const [widthMin, heightMin] = KIND_SIZE_MIN[type] ?? [0, 0];
		if ((Number.isFinite(node.size?.width) && node.size.width < widthMin) || (Number.isFinite(node.size?.height) && node.size.height < heightMin)) say(`the node ${id} is smaller than a ${type} is drawn (${widthMin} × ${heightMin})`);
		if (typeof node.link === 'string' && !linkIsFound(value, page, node.link)) say(`the link of the node ${id} leads nowhere: ${node.link}`);
		// inside the page: where it stands, and as far as its size is written
		const x = node.position?.x;
		const y = node.position?.y;
		// A fitted group gets its bounds from its members, including nested groups.
		if (type === 'group' && !node.size) {
			if (!node.group?.nodeIdList?.length) say(`the fitted group ${id} is empty`);
			continue;
		}
		if (idHeldSet.has(id) || node.pin) continue;
		if (!Number.isFinite(x) || !Number.isFinite(y)) { say(`the node ${id} has no place (position)`); continue; }
		const width = Number.isFinite(node.size?.width) ? node.size.width : 0;
		const height = Number.isFinite(node.size?.height) ? node.size.height : 0;
		if (x < 0 || y < 0 || x + width > pageSize.width || y + height > pageSize.height) say(`the node ${id} is not inside the page (${x}, ${y}, ${width} × ${height})`);
	}
	const parentById = new Map();
	for (const node of nodeList) {
		for (const child of node.group?.nodeIdList ?? []) {
			if (!nodeById.has(child)) say(`the group ${node.id} names a missing node ${child}`);
			if (parentById.has(child)) say(`the node ${child} is grouped twice`);
			parentById.set(child, node.id);
		}
	}
	for (const id of parentById.keys()) {
		const seen = new Set();
		for (let at = id; at; at = parentById.get(at)) {
			if (seen.has(at)) { say(`the group ${at} contains itself`); break; }
			seen.add(at);
		}
	}
	for (const connection of Array.isArray(page.scene.diagram?.connections) ? page.scene.diagram.connections : []) {
		for (const end of ['source', 'target']) {
			const { nodeId, handleId } = connection?.[end] ?? {};
			if (nodeId === undefined && connection?.[end]?.position) continue;
			const node = nodeById.get(nodeId);
			const handle = (node?.handles ?? []).find(one => one?.id === handleId);
			if (!node) say(`the line ${connection?.id} joins a node that is not there: ${nodeId}`);
			else if (!handle) say(`the line ${connection.id} joins a handle ${nodeId} has not: ${handleId}`);
			// a line leaves a handle lines go out of, and arrives at one they go into
			else if (handle.direction !== 'both' && handle.direction !== (end === 'source' ? 'out' : 'in')) say(`the line ${connection.id} ${end === 'source' ? 'leaves' : 'arrives at'} the handle ${handleId} of ${nodeId}, which is ${handle.direction}`);
		}
		if (typeof connection?.link === 'string' && !linkIsFound(value, page, connection.link)) say(`the link of the line ${connection.id} leads nowhere: ${connection.link}`);
	}
	// an animation walks states: one without a step is none
	for (const animation of slideAnimationListGet(page.scene)) if (animation.stepList.length === 0) say(`the animation ${animation.id} has no step`);
	return problemList;
}

// whether a link of a page leads somewhere: a path of the project, a word of the project that names something
// there (page:prev on the first page leads nowhere from there, and is no mistake). An address outside the
// project (https://…) is none: nothing of a play opens it
function linkIsFound(value, page, link) {
	const found = slideLinkResolve(value, page.path, link);
	if (!found) return false;
	if (found.kind !== 'none') return true;
	return /^page:(next|prev|previous|first|last)$/.test(link.trim());
}

// what of a project does not hold: [message]
function projectProblemListGet(value) {
	if (!isMapping(value)) return ['a project is a mapping'];
	const problemList = [];
	if (value.version !== 1) problemList.push('a project is a document of scenes: version: 1');
	if (typeof value.title !== 'string' || !value.title.trim()) problemList.push('a project has a title');
	if (!Array.isArray(value.sceneList) || value.sceneList.length === 0) return [...problemList, 'a project has pages (sceneList)'];
	const pathSet = new Set();
	for (const scene of value.sceneList) {
		const pathOwn = scene?.path;
		if (typeof pathOwn !== 'string' || slidePathNormalize(pathOwn) !== pathOwn || pathOwn === '/') { problemList.push(`a page has a path like /section/page: ${pathOwn}`); continue; }
		if (pathSet.has(pathOwn)) problemList.push(`two pages have the path ${pathOwn}`);
		pathSet.add(pathOwn);
		if (!pathOwn.slice(1).split('/').every(segment => SEGMENT_RE.test(segment))) problemList.push(`the segments of a path are lower case, - between their words: ${pathOwn}`);
		if (!isMapping(scene.diagram)) problemList.push(`${pathOwn}: a page has a diagram`);
	}
	const info = slideProjectInfoGet(value);
	const pageList = slidePageListGet(value);
	for (const page of pageList) {
		problemList.push(...pageProblemListGet(value, page, info.pageSize));
		// a state has a path of its own below its page: no page stands there
		for (const state of slideStateListGet(page.scene)) if (!state.isDefault && pathSet.has(`${page.path}/${state.id}`)) problemList.push(`${page.path}: the state ${state.id} has the path of a page`);
	}
	for (const section of Array.isArray(value.slide?.sectionList) ? value.slide.sectionList : []) {
		if (!pageList.some(page => page.sectionPath === slidePathNormalize(section?.path))) problemList.push(`the section ${section?.path} holds no page`);
	}
	problemList.push(...slideProjectProblemListGet(value).map(problem => `${problem.pagePath}: ${problem.message}`));
	return problemList;
}

// what of a page template does not hold: checked as the one page of a project of its shape
function templateProblemListGet(template) {
	const read = slideTemplateRead(template);
	if (read.code !== 0) return [read.message];
	const problemList = [];
	if (typeof template.label !== 'string' || !template.label.trim()) problemList.push('a page template has a label');
	const value = { version: 1, title: 'template', slide: { aspect: template.aspect, pageWidth: template.pageWidth }, sceneList: [] };
	value.sceneList = templateScenesBuild({ data: template }, slideProjectInfoGet(value), '', [], { objectsPage: true });
	return [...problemList, ...projectProblemListGet(value)];
}

// ---------------------------------------------------------------- the files

// the examples as they are written: [{ kind, key, file, text, value, name, summary }], in the order of
// example/order.yaml; a problem of any of them is thrown, every one said
function exampleListRead(yaml) {
	const fileOrder = path.join(DIR_EXAMPLE, 'order.yaml');
	const order = fs.existsSync(fileOrder) ? yaml.parse(fs.readFileSync(fileOrder, 'utf-8')) ?? {} : {};
	const exampleList = [];
	const problemList = [];
	for (const kind of KIND_LIST) {
		const dir = path.join(DIR_EXAMPLE, kind);
		const keyList = (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter(name => name.endsWith('.yaml')).map(name => name.slice(0, -'.yaml'.length)).sort();
		const keyOrderList = (Array.isArray(order[kind]) ? order[kind] : []).map(String);
		for (const key of keyOrderList) if (!keyList.includes(key)) problemList.push(`example/order.yaml names a ${kind} that is not there: ${key}`);
		const rankOf = key => (keyOrderList.includes(key) ? keyOrderList.indexOf(key) : keyOrderList.length);
		for (const key of keyList.slice().sort((a, b) => rankOf(a) - rankOf(b) || a.localeCompare(b))) {
			const file = path.join(dir, `${key}.yaml`);
			const text = fs.readFileSync(file, 'utf-8');
			const where = path.relative(DIR_PACKAGE, file);
			let value;
			try {
				value = yaml.parse(text);
			} catch (error) {
				problemList.push(`${where}: ${error.message}`);
				continue;
			}
			const found = kind === 'project' ? projectProblemListGet(value) : templateProblemListGet(value);
			problemList.push(...found.map(message => `${where}: ${message}`));
			if (found.length) continue;
			const pageList = kind === 'project' ? slidePageListGet(value) : [];
			exampleList.push({
				kind, key, file, text, value,
				name: String(kind === 'project' ? value.title : value.label),
				summary: kind === 'project' ? `${pageList.length} pages, the last numbered ${slideNumberTextGet(value, pageList.at(-1).path) || '(not counted)'}` : `${value.pageList?.length ?? 1} pages${value.objects ? ' and objects' : ''}`,
			});
		}
	}
	if (problemList.length) throw new Error(`${problemList.length} problem${problemList.length === 1 ? '' : 's'}:\n  ${problemList.join('\n  ')}`);
	return exampleList;
}

// ---------------------------------------------------------------- the object

// the object of the type of the app, with its example items as they are now:
//   { id, dir (the folder of the object, from the package), assetList: [{ key, kind, itemId, name, text, hash }] }
async function objectRead(api, yaml) {
	const config = await api.objectConfigGet();
	const objectList = config.docPageList.flatMap(docPage => docPage.objectList ?? []);
	// the head of each item: { text, hash } (null: an item that does not read)
	const itemHeadListGet = async (itemIdList) => {
		if (itemIdList.length === 0) return [];
		const { answerList } = await api.request('item/get/list', { store: STORE, requestList: itemIdList.map(itemId => ({ itemId })) });
		return answerList.map(answer => (answer.code === 0 ? { text: String(answer.data.version.text ?? ''), hash: answer.data.version.hash } : null));
	};
	// the type of an object is said by its entry
	const entryList = await itemHeadListGet(objectList.map(object => object.entry));
	const object = objectList.find((_one, index) => entryList[index] && yaml.parse(entryList[index].text)?.type === TYPE_LIBRARY);
	if (!object) throw new Error(`the page has no object of the type ${TYPE_LIBRARY}: object-create.mjs makes it`);
	const recordList = (object.listList ?? []).filter(list => list.groupPath === PARTITION || String(list.groupPath).startsWith(`${PARTITION}/`)).flatMap(list => list.assetList ?? []);
	const headList = await itemHeadListGet(recordList.map(record => record.itemId));
	return { id: object.id, dir: object.dir, assetList: recordList.map((record, index) => ({
		key: record.key, kind: record.kind === SLIDE_KIND_PROJECT ? 'project' : record.kind,
		itemId: record.itemId, name: record.name ?? '', text: headList[index]?.text ?? null, hash: headList[index]?.hash,
	})) };
}

// the folders the store keeps of the removed items of the partition (item.yaml: isDeleted) that the object
// lists no more, taken away: -> how many
function itemRemovedPurge(yaml, object) {
	const refOwn = `frontend:${object.id}`;
	const idListedSet = new Set(object.assetList.map(asset => asset.itemId));
	let count = 0;
	const walk = (dir) => {
		for (const entry of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
			if (!entry.isDirectory()) continue;
			const dirItem = path.join(dir, entry.name);
			const fileMeta = path.join(dirItem, 'item.yaml');
			if (!fs.existsSync(fileMeta)) { walk(dirItem); continue; }
			const meta = yaml.parse(fs.readFileSync(fileMeta, 'utf-8')) ?? {};
			if (meta.isDeleted !== true || meta.owner?.ref !== refOwn || idListedSet.has(meta.itemId)) continue;
			fs.rmSync(dirItem, { recursive: true, force: true });
			count += 1;
		}
	};
	walk(path.join(DIR_PACKAGE, object.dir, 'item', PARTITION));
	return count;
}

async function main() {
	const argMap = argMapRead(process.argv.slice(2));
	const dirReactDoc = reactDocDirGet(argMap);
	const reactDoc = await reactDocLoad(dirReactDoc);
	const exampleList = exampleListRead(reactDoc.yaml);
	const say = line => process.stdout.write(`${line}\n`);
	for (const example of exampleList) say(`read    ${example.kind} ${example.key}: ${example.name} (${example.summary})`);
	if (argMap.check === true) { say(`checked ${exampleList.length} examples: nothing written`); return; }
	const api = pageApiOpen(reactDoc, DIR_PACKAGE, dirReactDoc);
	try {
		let object = await objectRead(api, reactDoc.yaml);
		const exampleOf = asset => exampleList.find(example => example.kind === asset.kind && example.key === asset.key);
		// what has no file any more goes; with --force, everything, to be made again in order
		for (const asset of object.assetList.filter(one => argMap.force === true || !exampleOf(one))) {
			await api.request('object-frontend/asset/remove', { id: object.id, key: asset.key });
			say(`removed ${asset.kind} ${asset.key}${exampleOf(asset) ? '' : ': its file is gone'}`);
		}
		object = await objectRead(api, reactDoc.yaml);
		let countSame = 0;
		for (const example of exampleList) {
			const asset = object.assetList.find(one => one.kind === example.kind && one.key === example.key);
			if (!asset) {
				// a key of another kind of the object would be given another key: said, never written under it
				const kind = example.kind === 'project' ? SLIDE_KIND_PROJECT : example.kind;
				const created = await api.request('object-frontend/asset/create', {
					id: object.id, key: example.key, kind, name: example.name, pathList: [`/${PARTITION}/${kind}/${example.key}`], lang: 'yaml', text: example.text, partition: PARTITION,
					note: `the example ${example.kind} ${example.key} of the app (example-write.mjs)`,
				});
				if (created.key !== example.key) throw new Error(`the key ${example.key} is taken in the object: the ${example.kind} was made as ${created.key}; rename the file`);
				say(`made    ${example.kind} ${example.key}`);
				continue;
			}
			if (asset.text === example.text && asset.name === example.name) { countSame += 1; continue; }
			if (asset.text !== example.text) await api.request('item/update', { store: STORE, itemId: asset.itemId, hashBase: asset.hash, text: example.text, mode: 'inPlace', note: `the example ${example.kind} ${example.key} written again (example-write.mjs)` });
			if (asset.name !== example.name) await api.request('object-frontend/asset/meta/set', { id: object.id, key: example.key, name: example.name });
			say(`updated ${example.kind} ${example.key}`);
		}
		const countPurged = itemRemovedPurge(reactDoc.yaml, await objectRead(api, reactDoc.yaml));
		if (countPurged) say(`cleared ${countPurged} folder${countPurged === 1 ? '' : 's'} of removed examples`);
		say(`frontend:${object.id}: ${exampleList.length} examples in its partition ${PARTITION}, ${countSame} as they were`);
	} finally {
		api.close();
	}
}

main().catch((error) => {
	process.stderr.write(`${error.message}\n`);
	process.exitCode = 1;
});
