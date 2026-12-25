// A project as a virtual folder. See doc/slide-folder.md for the on-disk contract.
// File names are relative to a single root. Only the caller knows how to open
// a file (memory, a directory, or a pinned version in Souko).
import { parseDocument, stringify, visit } from 'yaml';
import { slidePathNormalize } from './slide-project.js';
import { slidePictureDataGet } from './slide-picture-hold.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const mapping = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const yamlBytes = value => encoder.encode(stringify(value, { aliasDuplicateObjects: false, lineWidth: 0 }));
const mime = /^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*$/;

export async function slideFileHash(bytes) {
	const digest = await crypto.subtle.digest('SHA-256', bytes);
	return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export async function slideFileRead(source, path) {
	const bytes = typeof source === 'function' ? await source() : source;
	if (!(bytes instanceof Uint8Array)) throw new Error('Missing or invalid file: ' + path);
	return bytes;
}

export function slideYamlRead(bytes, path) {
	const doc = parseDocument(decoder.decode(bytes), { version: '1.2', stringKeys: true });
	const issue = doc.errors[0] || doc.warnings[0];
	if (issue) throw new Error(path + ': ' + issue.message);
	if (doc.directives.yaml.version !== '1.2') throw new Error(path + ': expected YAML 1.2');
	visit(doc, {
		Node(_, node) {
			if (node.anchor || node.tag) throw new Error(path + ': anchors and explicit tags are unsupported');
		},
		Alias() { throw new Error(path + ': aliases are unsupported'); },
	});
	const value = doc.toJS({ maxAliasCount: 0 });
	if (!mapping(value)) throw new Error(path + ': expected one mapping');
	return value;
}

// File keys, unlike authored scene paths, never contain slashes or escapes.
function checkNames(names, kind) {
	const seen = new Set();
	for (const name of names) {
		if (typeof name !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(name) || name.endsWith('.') ||
			/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)) throw new Error('Invalid ' + kind + ' name: ' + name);
		if (seen.has(name.toLowerCase())) throw new Error('Duplicate ' + kind + ' name: ' + name);
		seen.add(name.toLowerCase());
	}
}

function checkProject(project, scenes) {
	if (!mapping(project) || project.version !== 1 || 'sceneList' in project ||
		(project.slide !== undefined && (!mapping(project.slide) || (project.slide.formatVersion ?? 1) !== 1))) {
		throw new Error('Expected project version 1 without sceneList');
	}
	const paths = new Set(), ids = new Set();
	for (const scene of scenes) {
		const path = scene?.path;
		if (typeof path !== 'string' || path === '/' || path !== slidePathNormalize(path) || paths.has(path) ||
			!Array.isArray(scene.diagram?.nodes) || (scene.diagram.connections !== undefined && !Array.isArray(scene.diagram.connections))) {
			throw new Error('Invalid or duplicate scene: ' + path);
		}
		paths.add(path);
		const id = scene.slide?.pageId;
		if (id === undefined) continue;
		if (typeof id !== 'string' || !id || ids.has(id)) throw new Error('Invalid or duplicate pageId: ' + id);
		ids.add(id);
	}
}

// Only source slots have URL semantics. A caption, link, or code sample is
// never interpreted as a file reference. Walk a private copy when editing.
function mediaFields(value, each) {
	if (!value || typeof value !== 'object') return;
	for (const [key, child] of Object.entries(value)) {
		if ((key === 'src' || key === 'poster') && typeof child === 'string' && child) each(value, key, child);
		else mediaFields(child, each);
	}
}

function manifestCheck(root) {
	if (root.folderVersion !== 1 || !Array.isArray(root.pages) || !mapping(root.assets) ||
		Object.keys(root).some(k => !['folderVersion', 'project', 'pages', 'assets'].includes(k))) {
		throw new Error('Invalid slide folder version 1 manifest');
	}
	checkNames(root.pages, 'page');
	checkNames(Object.keys(root.assets), 'asset');
	for (const [name, type] of Object.entries(root.assets)) {
		if (typeof type !== 'string' || !mime.test(type)) throw new Error('Invalid media type: ' + name);
	}
}

function referencesCheck(value, assets) {
	mediaFields(value, (_, key, src) => {
		if (/^https?:\/\//.test(src)) return;
		if (!src.startsWith('asset:') || !assets.has(src.slice(6))) throw new Error('Unresolved ' + key + ': ' + src.slice(0, 96));
	});
}

const legacyManifest = 'deck.yaml';
const projectManifest = 'project.yaml';

// Only the original name and key together identify an older folder.
export function slideManifestPath(files) {
	if (!files.has(legacyManifest)) {
		if (!files.has(projectManifest)) throw new Error('Missing ' + projectManifest);
		return projectManifest;
	}
	if (files.has(projectManifest)) throw new Error('Multiple slide folder manifests');
	return legacyManifest;
}

// Opening reads the manifest and pages only. An absent file is an error
// even if the presentation will never play that video.
export async function slideFolderOpen(files) {
	const readYaml = async path => slideYamlRead(await slideFileRead(files.get(path), path), path);
	const path = slideManifestPath(files);
	const root = await readYaml(path);
	if (path === legacyManifest) {
		if ('project' in root || !('deck' in root)) throw new Error('Invalid legacy slide folder manifest');
		root.project = root.deck;
		delete root.deck;
	}
	manifestCheck(root);
	const assets = new Map();
	for (const [name, type] of Object.entries(root.assets)) {
		const bytes = files.get('assets/' + name);
		if (!(bytes instanceof Uint8Array) && typeof bytes !== 'function') throw new Error('Missing asset: ' + name);
		assets.set(name, { type, bytes });
	}
	const sceneList = await Promise.all(root.pages.map(name => readYaml('pages/' + name + '.yaml')));
	if (files.size !== 1 + assets.size + sceneList.length) throw new Error('Unexpected files in slide folder');
	checkProject(root.project, sceneList);
	const project = { ...root.project, sceneList };
	referencesCheck(project, assets);
	return { project, assets };
}

function decodeSource(src) {
	const match = /^data:([^;,]+)(?:;charset=utf-8|;utf8)?(;base64)?,(.*)$/is.exec(src);
	if (!match) throw new Error('Unsupported embedded media header');
	const bytes = match[2] ? Uint8Array.from(atob(match[3]), ch => ch.charCodeAt(0)) : encoder.encode(decodeURIComponent(match[3]));
	return { bytes, type: match[1].toLowerCase() };
}

async function pageName(scene) {
	// A short path hint helps people inspecting a directory. Only the
	// pageId inside the scene carries identity across moves and renames.
	const label = scene.path.split('/').at(-1).replace(/[^A-Za-z0-9_-]+/g, '').slice(0, 48);
	const hash = await slideFileHash(encoder.encode(scene.slide?.pageId ? 'id:' + scene.slide.pageId : 'path:' + scene.path));
	return 'p-' + (label || 'page') + '-' + hash.slice(0, 16);
}

async function detach(data, assets) {
	const { bytes, type } = decodeSource(data);
	const hash = await slideFileHash(bytes);
	const extension = type === 'image/svg+xml' ? 'svg' : type.split('/')[1]?.replaceAll('+', '-');
	const name = 'media-' + hash + '.' + extension;
	const previous = assets.get(name);
	if (previous && (previous.type !== type || await slideFileHash(await slideFileRead(previous.bytes, name)) !== hash)) {
		throw new Error('Conflicting asset name: ' + name);
	}
	assets.set(name, { bytes, type });
	return 'asset:' + name;
}

export async function slideFolderBuild(value, supplied = new Map(), originalNames = new Map()) {
	const { sceneList, ...project } = structuredClone(value);
	if (!Array.isArray(sceneList)) throw new Error('Expected sceneList');
	checkProject(project, sceneList);
	const assets = new Map(supplied);
	const embedded = new Map();
	const converted = [];
	for (const part of [project, ...sceneList]) {
		mediaFields(part, (item, key, src) => {
			// An unchanged preview of a named file retains the original name.
			// This also lets the editor keep videos and other non-image files lazy.
			if (originalNames.has(src)) {
				item[key] = 'asset:' + originalNames.get(src);
				return;
			}
			const data = slidePictureDataGet(src) ?? src;
			if (!/^data:/i.test(data)) return;
			if (!embedded.has(data)) embedded.set(data, detach(data, assets));
			converted.push(embedded.get(data).then(ref => { item[key] = ref; }));
		});
	}
	await Promise.all(converted);
	// Only discard auto-generated images that the editor previously displayed
	// and now no longer uses. A named or deliberately unused file is retained.
	if (originalNames.size) {
		const used = new Set();
		mediaFields({ project, sceneList }, (_, key, src) => used.add(src));
		for (const name of originalNames.values()) {
			if (/^media-[0-9a-f]{64}\./.test(name) && !used.has('asset:' + name)) assets.delete(name);
		}
	}
	const pages = await Promise.all(sceneList.map(pageName));
	const names = [...assets.keys()].sort();
	const root = { folderVersion: 1, project, pages, assets: Object.fromEntries(names.map(name => [name, assets.get(name).type])) };
	manifestCheck(root);
	referencesCheck({ ...project, sceneList }, assets);
	const files = new Map([[projectManifest, yamlBytes(root)]]);
	sceneList.forEach((scene, i) => files.set('pages/' + pages[i] + '.yaml', yamlBytes(scene)));
	for (const name of names) {
		const { bytes } = assets.get(name);
		if (!(bytes instanceof Uint8Array) && typeof bytes !== 'function') throw new Error('Missing asset: ' + name);
		files.set('assets/' + name, bytes);
	}
	return files;
}

// A renderer can supply temporary object URLs. The folder stays unchanged.
export async function slideFolderResolve({ project, assets }, resolve) {
	const result = structuredClone(project), references = new Map();
	mediaFields(result, (item, key, src) => {
		if (!src.startsWith('asset:')) return;
		const name = src.slice(6);
		if (!assets.has(name)) throw new Error('Missing asset: ' + name);
		if (!references.has(name)) references.set(name, []);
		references.get(name).push({ item, key });
	});
	// Load each distinct preview once. Limit simultaneous requests and
	// decoding buffers even for an entire project of photographs.
	const next = references.entries();
	async function worker() {
		for (let row = next.next(); !row.done; row = next.next()) {
			const [name, fields] = row.value;
			const url = await resolve(name, assets.get(name));
			for (const { item, key } of fields) item[key] = url;
		}
	}
	await Promise.all(Array.from({ length: Math.min(4, references.size) }, worker));
	return result;
}

export async function slideImageData(name, asset) {
	if (!asset.type.startsWith('image/')) throw new Error('Expected image: ' + name);
	const bytes = await slideFileRead(asset.bytes, name);
	let binary = '';
	for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
	return 'data:' + asset.type + ';base64,' + btoa(binary);
}

export async function slideFolderLegacy(folder) {
	if ([...folder.assets.values()].some(a => !a.type.startsWith('image/'))) throw new Error('Only images can be embedded in a legacy project');
	const used = new Set();
	const value = await slideFolderResolve(folder, async (name, asset) => {
		used.add(name);
		return slideImageData(name, asset);
	});
	if (used.size !== folder.assets.size) throw new Error('A legacy project cannot keep unused assets');
	return yamlBytes(value);
}
