// Use only with a disposable local service. See doc/slide-folder.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { soukoClientCreate, soukoTransportHttpCreate } from '../../react-doc/package/souko/comp-mdx/client/souko-client.js';
import { slideProjectNew } from '../comp-mdx/project/slide-project.js';
import { slideFileRead, slideFolderBuild } from '../comp-mdx/project/slide-folder.js';
import { slideSoukoProjectStore, slideSoukoFolder } from '../comp-mdx/portal/slide-souko.js';
import { SlideLibraryStore, slideTextBuild, slideTextParse } from '../comp-mdx/portal/SlideLibraryStore.js';
import { slidePictureDataGet, slidePictureHold } from '../comp-mdx/project/slide-picture-hold.js';

const url = process.env.SLIDE_TEST_SOUKO_URL;
assert.match(url ?? '', /^http:\/\/127\.0\.0\.1:\d+$/, 'Set SLIDE_TEST_SOUKO_URL to a disposable in-memory server');
const app = 'slide';
const make = () => soukoClientCreate({ transport: soukoTransportHttpCreate({ url }) });
const value = result => { assert.equal(result.code, 0, result.message); return result.data; };
const keyNew = () => 'test-' + crypto.randomUUID();

test('the editor library saves and reopens an image, refuses stale edits and duplicates independently', async t => {
	const connect = async () => {
		const library = new SlideLibraryStore({
			service: {
				object: { status: 'found' }, isWritable: true,
				partitionList: [{ id: 'real' }], assetList: () => [],
				assetWrite: () => assert.fail('must not write to legacy storage'),
			},
			projectStore: slideSoukoProjectStore(make()),
		});
		t.after(() => library.dispose());
		await library.foldersReady;
		assert.equal(library.folderError, '');
		return library;
	};
	const a = await connect();
	const id = a.projectCreate({ title: 'Editor test' });
	const wait = async (library, key = id) => assert.equal((await library.keepChainById.get(key)).code, 0, library.keepProblem?.message);
	await wait(a);
	const stale = await connect();
	const value = slideTextParse(a.projectGet(id).text).data;
	const src = 'data:image/png;base64,' + Buffer.alloc(6000, 1).toString('base64');
	value.sceneList[0].diagram.nodes.push({ id: 'image', renderer: { type: 'card-image' }, data: { src: slidePictureHold(src) } });
	assert.ok(a.projectSave(id, slideTextBuild(value)));
	await wait(a);
	stale.projectRename(id, 'Stale');
	assert.notEqual((await stale.keepChainById.get(id)).code, 0);
	assert.match(stale.projectFailures.get(id), /changed/);
	const second = await connect();
	const preview = slideTextParse(second.projectGet(id).text).data;
	assert.equal(slidePictureDataGet(preview.sceneList[0].diagram.nodes.at(-1).data.src), src);
	const copy = second.projectCreate({ fromId: id });
	await wait(second, copy);
	const folder = await slideSoukoFolder(make(), id);
	const before = await folder.open();
	const same = await (await slideSoukoFolder(make(), copy)).open();
	assert.deepEqual([...same.assets.keys()], [...before.assets.keys()]);
	preview.sceneList[0].diagram.nodes.at(-1).data.src = 'data:image/png;base64,AAAA';
	assert.ok(second.projectSave(id, slideTextBuild(preview)));
	await wait(second);
	const replaced = await folder.open();
	assert.equal(replaced.assets.size, 1);
	assert.notDeepEqual([...replaced.assets.keys()], [...same.assets.keys()]);
	assert.equal((await folder.history()).length, 3);
	second.projectDelete(id);
	await wait(second);
	const third = await connect();
	assert.equal(third.projectGet(id), null);
	assert.ok(third.projectGet(copy));
});

test('versions pin their own media, old bytes survive collection, a restore is a new version', async () => {
	const client = make(), key = keyNew();
	const folder = await slideSoukoFolder(client, key);
	const original = slideProjectNew({ title: 'First' });
	original.sceneList[0].diagram.nodes.push({ id: 'media', data: { src: 'asset:clip.mp4' } });
	const bytes = new Uint8Array(1100000);
	crypto.getRandomValues(bytes.subarray(0, 32));
	const withClip = clip => slideFolderBuild(original, new Map([['clip.mp4', { type: 'video/mp4', bytes: clip }]]));
	const start = await folder.save(await withClip(bytes));
	const clipReads = [], uploads = [];
	const observe = (name, record) => {
		const call = client[name];
		client[name] = async params => { record.push(params); return call(params); };
	};
	observe('versionGet', clipReads);
	observe('contentSay', uploads);
	const first = await folder.open();
	assert.deepEqual(first.base, start);
	assert.equal(first.assets.get('clip.mp4').type, 'video/mp4');
	first.project.title = 'Second';
	const second = await folder.save(await slideFolderBuild(first.project, first.assets), first.base);
	assert.equal(clipReads.length, 1); // only the file index
	assert.equal(uploads.length, 2); // project.yaml and the index
	assert(!uploads.some(call => call.bytes.length === bytes.length));
	await assert.rejects(folder.save(first.files, first.base), /changed/);
	const newClip = new Uint8Array([0, 9, 8]);
	const third = await folder.save(await withClip(newClip), second);
	const versions = await folder.history();
	assert.equal(versions.length, 3);
	const result = await folder.collect(third);
	assert.equal(result.removed, 0);
	const clip = async folder => slideFileRead(folder.assets.get('clip.mp4').bytes, 'clip.mp4');
	const old = await folder.open(versions[0].versionId);
	assert.equal(old.base, null);
	assert.deepEqual(await clip(old), bytes);
	assert.deepEqual(await clip(await folder.open()), newClip);
	await folder.save(old.files, result.base, 'Restore the first snapshot');
	assert.deepEqual(await clip(await folder.open()), bytes);
	assert.equal((await folder.history()).length, 4);
	const removed = value(await client.versionRemove({ app, entryId: start.entryId, versionId: versions[2].versionId }));
	assert.equal(removed.entry.versionCount, 3);
	const cleanup = await folder.collect((await folder.open()).base);
	assert.equal(cleanup.removed, 1); // only the replacement clip
	assert.deepEqual(await clip(await folder.open()), bytes);
});

test('an editor save preserves file names, unused files and deferred video without a video download', async t => {
	const client = make(), key = keyNew();
	const folder = await slideSoukoFolder(client, key);
	const original = slideProjectNew({ title: 'Video' });
	const add = name => original.sceneList[0].diagram.nodes.push({ id: name, data: { src: 'asset:' + name } });
	add('first.svg');
	add('second.svg');
	add('clip.mp4');
	const image = { type: 'image/svg+xml', bytes: new TextEncoder().encode('<svg/>') };
	const video = { type: 'video/mp4', bytes: new Uint8Array([1, 2, 7]) };
	const files = await slideFolderBuild(original, new Map([
		['first.svg', image], ['second.svg', image], ['unused.svg', image], ['clip.mp4', video],
	]));
	await folder.save(files);
	const read = client.contentRead;
	let downloads = 0;
	client.contentRead = async params => {
		const result = await read(params);
		if (result.code === 0 && Buffer.compare(result.data.bytes, video.bytes) === 0) downloads++;
		return result;
	};
	const library = new SlideLibraryStore({ projectStore: slideSoukoProjectStore(client) });
	t.after(() => library.dispose());
	await library.foldersReady;
	assert.equal(library.folderError, '');
	assert.ok(library.projectRename(key, 'Changed title'));
	assert.equal((await library.keepChainById.get(key)).code, 0);
	const current = await folder.open();
	assert.equal(downloads, 0);
	assert.deepEqual(current.project, { ...original, title: 'Changed title' });
	assert.equal(current.assets.size, 4);
	assert.deepEqual(await current.assets.get('clip.mp4').bytes(), video.bytes);
});

test('a failed commit leaves the last version intact and staged files can be reclaimed', async () => {
	const client = make(), key = keyNew();
	const folder = await slideSoukoFolder(client, key);
	const files = await slideFolderBuild(slideProjectNew({ title: 'First' }));
	const base = await folder.save(files);
	const changed = await slideFolderBuild(slideProjectNew({ title: 'Second' }));
	client.versionPut = async () => ({ code: -9, message: 'Simulated failure' });
	await assert.rejects(folder.save(changed, base), /Simulated failure/);
	assert.equal((await folder.history()).length, 1);
	assert.equal((await folder.open()).project.title, 'First');
	assert.ok((await folder.collect(base)).removed > 0);
	assert.equal((await folder.open()).project.title, 'First');
});

test('a collector cannot race a publish, and a competing publisher cannot overwrite a save', async () => {
	const key = keyNew(), client = make();
	const a = await slideSoukoFolder(client, key), b = await slideSoukoFolder(make(), key);
	const files = title => slideFolderBuild(slideProjectNew({ title }));
	let base = await a.save(await files('First'));
	const put = client.versionPut;
	client.versionPut = async params => {
		await b.collect(base);
		return put(params);
	};
	await assert.rejects(a.save(await files('Stale'), base), e => e.reason === 'revisionChanged');
	base = (await b.open()).base;
	client.versionPut = async params => {
		await b.save(await files('Winner'), base);
		return put(params);
	};
	await assert.rejects(a.save(await files('Lost'), base), e => e.reason === 'revisionChanged');
	assert.equal((await a.open()).project.title, 'Winner');
	assert.equal((await a.history()).length, 2);
});
