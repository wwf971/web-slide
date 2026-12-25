import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { slideProjectNew } from './slide-project.js';
import { slideFileRead, slideFolderBuild, slideFolderLegacy, slideFolderOpen, slideFolderResolve, slideYamlRead } from './slide-folder.js';
import { slidePictureHold } from './slide-picture-hold.js';

const bytes = value => new TextEncoder().encode(value);
const yaml = value => bytes(stringify(value));
const manifest = files => parse(new TextDecoder().decode(files.get('project.yaml')));
const projectOf = src => {
	const project = slideProjectNew();
	project.sceneList[0].diagram.nodes.push({ id: 'icon', renderer: { type: 'card-image' }, data: { src } });
	return project;
};

test('an ordered folder round-trips scene data and missing build references independent of file order', async () => {
	const project = projectOf('https://example.org/logo.png');
	project.slide.sectionList = [{ path: '/empty', label: '空' }];
	project.slide.buildTargetList = [{ id: 'out', entries: [{ pageId: 'two' }, { pageId: 'deleted' }] }];
	project.sceneList.push({ ...structuredClone(project.sceneList[0]), path: '/second', slide: { pageId: 'two' } });
	const files = await slideFolderBuild(project);
	const opened = await slideFolderOpen(new Map([...files].reverse()));
	assert.deepEqual(opened.project, project);
	const root = manifest(files);
	root.pages.reverse();
	files.set('project.yaml', yaml(root));
	assert.deepEqual((await slideFolderOpen(files)).project.sceneList, [...project.sceneList].reverse());
});

test('old folders open without mutating source files and rebuild with the project manifest', async () => {
	const files = await slideFolderBuild(slideProjectNew());
	const { project, ...rest } = manifest(files);
	const old = new Map(files);
	old.delete('project.yaml');
	old.set('deck.yaml', yaml({ ...rest, deck: project }));
	const result = await slideFolderOpen(old);
	assert.deepEqual(await slideFolderBuild(result.project, result.assets), files);
	assert.equal(old.has('project.yaml'), false);
	await assert.rejects(slideFolderOpen(new Map(old).set('project.yaml', files.get('project.yaml'))), /Multiple/);
	await assert.rejects(slideFolderOpen(old.set('deck.yaml', yaml({ ...rest, project, deck: structuredClone(project) }))), /Invalid/);
});

test('embedded, held and percent-encoded content is detached once, only in source fields', async () => {
	const icon = '<svg>こんにちは</svg>';
	const project = projectOf('data:image/svg+xml;utf8,' + encodeURIComponent(icon));
	const node = project.sceneList[0].diagram.nodes.at(-1);
	node.data.alt = 'asset:literal';
	node.data.poster = 'data:image/svg+xml;base64,' + Buffer.from(icon).toString('base64');
	const photo = 'data:image/jpeg;base64,' + Buffer.alloc(5000).toString('base64');
	project.sceneList[0].diagram.nodes.push({ id: 'second', renderer: { type: 'card-image' }, data: { src: slidePictureHold(photo) } });
	const files = await slideFolderBuild(project);
	assert.equal(files.size, 4);
	for (const [name, data] of files) if (!name.startsWith('assets/')) assert.doesNotMatch(new TextDecoder().decode(data), /data:image|blob:/);
	const folder = await slideFolderOpen(files);
	const saved = folder.project.sceneList[0].diagram.nodes.at(-2).data;
	assert.equal(saved.src, saved.poster);
	assert.equal(saved.alt, 'asset:literal');
	assert.ok(node.data.src.startsWith('data:'));
	const legacy = slideYamlRead(await slideFolderLegacy(folder), 'export');
	assert.deepEqual(await slideFolderBuild(legacy), files);
});

test('local video is a deferred file, never text or an implicit network request', async () => {
	const project = slideProjectNew();
	project.sceneList[0].diagram.nodes.push({ id: 'media', data: { src: 'asset:clip.mp4' } });
	const video = new Uint8Array([0, 255, 23]);
	let reads = 0;
	const files = await slideFolderBuild(project, new Map([['clip.mp4', { type: 'video/mp4', bytes: () => { reads++; return video; } }]]));
	const folder = await slideFolderOpen(files);
	assert.equal(reads, 0);
	await assert.rejects(slideFolderLegacy(folder), /Only images/);
	const view = await slideFolderResolve(folder, async (name, asset) => {
		assert.equal(name, 'clip.mp4');
		assert.equal(asset.type, 'video/mp4');
		assert.deepEqual(await slideFileRead(asset.bytes, name), video);
		return 'blob:in-memory-view';
	});
	assert.equal(reads, 1);
	assert.equal(view.sceneList[0].diagram.nodes.at(-1).data.src, 'blob:in-memory-view');
	assert.deepEqual(folder.project, project);
});

test('malformed manifests and references fail before any path can escape a folder', async () => {
	const files = await slideFolderBuild(slideProjectNew());
	const root = manifest(files);
	for (const patch of [
		{ folderVersion: 2 }, { surprising: true }, { project: { ...root.project, sceneList: [] } },
		{ pages: ['../x'] }, { pages: ['a', 'A'] }, { pages: ['missing'] },
		{ assets: { '/x': 'image/png' } }, { assets: { 'test.png': 'image/png' } }, { assets: { x: 'bad mime' } },
	]) await assert.rejects(slideFolderOpen(new Map(files).set('project.yaml', yaml({ ...root, ...patch }))));
	for (const text of ['a: 1\na: 2', 'a: &x 3\nb: *x', 'a: 1\n---\na: 2', 'a: !x 1']) {
		assert.throws(() => slideYamlRead(bytes(text), 'invalid'));
	}
	await assert.rejects(slideFolderOpen(new Map(files).set('rogue', bytes(''))), /Unexpected/);
	for (const src of ['asset:missing', 'blob:gone', 'file:///tmp/photo', '../image', 'data:bad']) {
		await assert.rejects(slideFolderBuild(projectOf(src)));
	}
	const project = slideProjectNew();
	project.sceneList[0].slide.pageId = 'one';
	project.sceneList.push(structuredClone(project.sceneList[0]));
	await assert.rejects(slideFolderBuild(project), /duplicate scene/);
	project.sceneList[1].path = '/two';
	await assert.rejects(slideFolderBuild(project), /duplicate pageId/);
});
