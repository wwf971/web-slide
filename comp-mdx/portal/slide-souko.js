// Versioned virtual folders, using the public soukoClientCreate API.
// A file record owns its bytes. Hashes in a JSON document alone DO NOT pin
// bytes in Souko. Records are append-only, even when pages leave the project.
import { stringify } from 'yaml';
import { slideFileHash, slideFileRead, slideFolderBuild, slideFolderOpen, slideFolderResolve, slideImageData, slideManifestPath, slideYamlRead } from '../project/slide-folder.js';
import { slidePicturePreviews } from '../project/slide-picture-hold.js';
import { SLIDE_APP as app } from '../slide-app.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function data(result) {
	if (result.code !== 0) throw Object.assign(new Error(result.message), { code: result.code, reason: result.data?.reason });
	return result.data;
}

function revision(entry) {
	return { entryId: entry.entryId, revision: entry.revision, hash: entry.hash };
}

function indexRead(bytes) {
	const index = JSON.parse(decoder.decode(bytes));
	if (index.version !== 1 || !Array.isArray(index.files)) throw new Error('Invalid Slide file index');
	const hashes = new Map();
	for (const row of index.files) {
		if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== 'string' || hashes.has(row[0]) ||
			typeof row[1] !== 'string' || !/^[0-9a-f]{64}$/.test(row[1])) throw new Error('Invalid Slide file index row');
		hashes.set(row[0], row[1]);
	}
	slideManifestPath(hashes);
	return hashes;
}

export async function slideSoukoFolder(client, key) {
	if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(key) || typeof key !== 'string') throw new Error('Invalid project key');
	const path = '/project/' + key;
	const { limit } = data(await client.roomOpen({ app }));
	const known = new WeakMap(); // only immutable readers from this folder, never mutable bytes
	const content = async (bytes, isText, hash) => data(await client.contentSay({
		app, bytes, hash, isText, inlineMax: limit.contentInlineMax,
	})).content;

	async function find(where) {
		const result = await client.entryGet({ app, path: where });
		if (result.code === -3 && result.data?.reason === 'entryUnknown') return null;
		const entry = data(result).entry;
		if (entry.isTrashed) throw new Error('Trashed entry: ' + where);
		return entry;
	}

	async function records(parentId) {
		const { entryList } = data(await client.entryListAll({ app, entryId: parentId, part: 'file' }));
		return new Map(entryList.filter(e => e.typeId === 'slide.file' && e.key === e.hash && !e.isTrashed).map(e => [e.hash, e.entryId]));
	}

	async function readBytes(answer, hash) {
		const { bytes } = data(await client.contentRead(answer));
		if (await slideFileHash(bytes) !== hash) throw new Error('Slide file content mismatch: ' + hash);
		return bytes;
	}

	async function open(versionId = '') {
		const index = await find(path + '/index/index');
		if (!index) throw new Error('No committed project at ' + path);
		const { version, entry, content } = data(await client.versionGet({ app, entryId: index.entryId, versionId }));
		const hashes = indexRead(await readBytes(content, version.hash));
		const available = await records(entry.parentId);
		const files = new Map(), pages = [];
		for (const [name, hash] of hashes) {
			const entryId = available.get(hash);
			if (!entryId) throw new Error('Missing stored file: ' + name);
			const read = async () => readBytes(data(await client.versionGet({ app, entryId })).content, hash);
			if (name.startsWith('assets/')) {
				known.set(read, hash);
				files.set(name, read);
			} else pages.push({ name, entryId, hash, read });
		}
		// Batch small page files. A file omitted for lack of room can still be
		// read by itself. Media, including video, never enters this request.
		const count = Math.min(64, limit.listLimitMax);
		for (let i = 0; i < pages.length; i += count) {
			const batch = pages.slice(i, i + count);
			const requestList = batch.map(({ entryId }) => ({ entryId }));
			const { answerList } = data(await client.contentGetList({ app, requestList }));
			await Promise.all(batch.map(async ({ name, hash, read }, j) => {
				const item = data(answerList[j]).content;
				files.set(name, item.isOmitted ? await read() : await readBytes(item, hash));
			}));
		}
		const folder = await slideFolderOpen(files);
		return { ...folder, files, version, base: version.isHead ? revision(entry) : null };
	}

	async function save(input, base = null, note = '') {
		const files = new Map(input);
		// Validate exactly the page and manifest bytes we will commit, even
		// when a filesystem-backed reader would return different bytes later.
		for (const [name, source] of files) {
			if (!name.startsWith('assets/')) files.set(name, new Uint8Array(await slideFileRead(source, name)));
		}
		await slideFolderOpen(files);
		let root = await find(path);
		if (!root && !base) root = data(await client.entryCreate({ app, part: 'project', typeId: 'slide.project', key })).entry;
		if (!root) throw new Error('Missing project: ' + key);
		const head = await find(path + '/index/index');
		if (head?.isLocked) throw new Error('The project index is locked');
		if (head?.entryId !== base?.entryId || head?.revision !== base?.revision || head?.hash !== base?.hash) {
			throw new Error('Project changed since it was opened. Reload before saving.');
		}
		const available = await records(root.entryId);
		const rows = [];
		for (const name of [...files.keys()].sort()) {
			const source = files.get(name);
			let hash = known.get(source);
			if (!hash || !available.has(hash)) {
				const bytes = await slideFileRead(source, name);
				hash = await slideFileHash(bytes);
				if (!available.has(hash)) {
					const result = await client.entryCreate({
						app, parentId: root.entryId, part: 'file', key: hash, typeId: 'slide.file',
						content: await content(bytes, false, hash),
					});
					// A concurrent writer can stage identical bytes. Only accept a
					// collision when the other record actually holds these bytes.
					const record = result.code === -2 && result.data?.reason === 'keyTaken'
						? await find(path + '/file/' + hash) : data(result).entry;
					if (record?.hash !== hash) throw new Error('Could not store ' + name);
					available.set(hash, record.entryId);
				}
			}
			rows.push([name, hash]);
		}
		// The only visibility boundary. A save racing this one must fail even
		// when it moved the head back to an identical sequence of bytes.
		const index = await content(encoder.encode(JSON.stringify({ version: 1, files: rows })), true);
		const result = head
			? await client.versionPut({
				app, entryId: base.entryId, revisionExpected: base.revision, hashExpected: base.hash,
				content: index, mode: 'new', note,
			})
			: await client.entryCreate({ app, parentId: root.entryId, part: 'index', typeId: 'slide.index', content: index, note });
		return revision(data(result).entry);
	}

	async function history() {
		const index = await find(path + '/index/index');
		return index ? data(await client.versionList({ app, entryId: index.entryId })).versionList : [];
	}

	// Explicit maintenance only. Hold the index lock across the entire scan,
	// including non-head versions and branches. Writers that staged files
	// before the lock have a stale revision and cannot publish those files.
	async function collect(base) {
		const index = await find(path + '/index/index');
		if (!index || index.entryId !== base?.entryId || index.revision !== base.revision || index.isLocked) {
			throw new Error('Collection requires the current, unlocked project');
		}
		const setLock = async (isLocked, revisionExpected) => data(await client.entrySet({
			app, entryId: index.entryId, isLocked, revisionExpected,
		})).entry;
		const locked = await setLock(true, index.revision);
		let unlocked, removed = 0;
		try {
			const unused = await records(index.parentId);
			const { versionList } = data(await client.versionList({ app, entryId: index.entryId }));
			if (!versionList.length) throw new Error('Missing version history');
			for (const version of versionList) {
				const { content } = data(await client.versionGet({ app, entryId: index.entryId, versionId: version.versionId }));
				for (const hash of indexRead(await readBytes(content, version.hash)).values()) unused.delete(hash);
			}
			for (const entryId of unused.values()) {
				data(await client.entryRemove({ app, entryId }));
				removed++;
			}
		} finally {
			unlocked = await setLock(false, locked.revision);
		}
		return { removed, base: revision(unlocked) };
	}

	async function trash(base) {
		const root = await find(path);
		const head = await find(path + '/index/index');
		if (!root || !head || head.entryId !== base?.entryId || head.revision !== base.revision || head.isLocked) {
			throw new Error('Reload the project before deleting it.');
		}
		data(await client.entryTrash({ app, entryId: root.entryId }));
	}

	return { open, save, history, collect, trash };
}

// Bridge between the editor's working text and the versioned folders. Only
// the library sees temporary preview URLs. A video never needs a preview URL
// for an unrelated edit. It stays a file source throughout the session.
export function slideSoukoProjectStore(client) {
	const sessions = new Map();
	const previews = slidePicturePreviews();

	async function list() {
		data(await client.roomOpen({ app }));
		const { entryList } = data(await client.entryListAll({ app, path: '/', part: 'project' }));
		const items = [];
		for (const entry of entryList) {
			const id = entry.key;
			const folder = await slideSoukoFolder(client, id);
			// An interrupted first save may have staged bytes but no index.
			if (!(await folder.history()).length) continue;
			const snapshot = await folder.open();
			const names = new Map();
			const preview = await slideFolderResolve(snapshot, async (name, asset) => {
				if (!asset.type.startsWith('image/')) return 'asset:' + name;
				const url = previews.add(await slideImageData(name, asset));
				names.set(url, name);
				return url;
			});
			sessions.set(id, { folder, base: snapshot.base, assets: snapshot.assets, names });
			items.push({ id, isOwn: true, text: stringify(preview, { lineWidth: 0, aliasDuplicateObjects: false }),
				timeCreated: entry.timeCreatedMs, timeChanged: snapshot.version.timeMs });
		}
		return items;
	}

	async function write(id, text, fromId) {
		const session = sessions.get(id);
		const source = session ?? sessions.get(fromId);
		const folder = session?.folder ?? await slideSoukoFolder(client, id);
		const project = slideYamlRead(encoder.encode(text), id);
		const files = await slideFolderBuild(project, source?.assets, source?.names);
		const base = await folder.save(files, session?.base, 'Saved in the editor');
		sessions.set(id, { folder, base, assets: source?.assets, names: source?.names });
	}

	async function remove(id) {
		const session = sessions.get(id);
		if (!session) throw new Error('Unknown project: ' + id);
		await session.folder.trash(session.base);
		sessions.delete(id);
	}

	return { list, write, remove, dispose: previews.dispose };
}
