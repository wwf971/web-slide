import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { parse, parseDocument, stringify } from 'yaml';
import {
	SLIDE_PICTURE_HOLD_MIN, SlidePictureLostError, slidePictureDataGet, slidePictureHold, slidePictureIsHeld, slidePictureSrcIsOwn,
	slidePictureTextHold, slidePictureTextRestore, slidePictureValueHold, slidePictureValueRestore,
} from './slide-picture-hold.js';

// Pictures held aside while a project is edited (doc/slide-project.md#pictures-held-aside): the project an editor
// works on names a large picture by a short url, the project that is kept holds it as text.

// a picture of n letters that is no other picture of the tests
let pictureCount = 0;
const photo = (letters = 60000) => `data:image/jpeg;base64,${Buffer.from(`photo ${pictureCount += 1} `.repeat(Math.ceil(letters / 12))).toString('base64').slice(0, letters - (letters % 4))}`;
const icon = 'data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E';
const projectOf = (...srcList) => ({
	version: 1, title: 'Photos', slide: { aspect: '16:9' },
	sceneList: [{ path: '/a', label: 'A', diagram: { nodes: [
		{ id: 'page', renderer: { type: 'scene-box' }, position: { x: 0, y: 0 }, size: { width: 1280, height: 720 }, data: { name: 'Page' } },
		{ id: 'words', renderer: { type: 'text' }, data: { text: 'a text that says data: and blob: in its middle, and is no picture' } },
		...srcList.map((src, index) => ({ id: `picture-${index}`, renderer: { type: 'card-image' }, data: { src, alt: `p${index}` } })),
	] } }],
});
const srcListOf = value => value.sceneList[0].diagram.nodes.filter(node => node.renderer.type === 'card-image').map(node => node.data.src);

test('a large picture is held by a short url that names its bytes; a small one stays where it is', async () => {
	const large = photo();
	const url = slidePictureHold(large);
	assert.match(url, /^blob:/);
	assert.ok(url.length < 200);
	assert.equal(slidePictureDataGet(url), large);
	assert.equal(slidePictureIsHeld(url), true);
	// the same picture again is the same url
	assert.equal(slidePictureHold(large), url);
	assert.notEqual(slidePictureHold(photo()), url);
	// the url names the bytes the data: url says, of its type
	const blob = resolveObjectURL(url);
	assert.equal(blob.type, 'image/jpeg');
	assert.deepEqual(Buffer.from(await blob.arrayBuffer()), Buffer.from(large.slice(large.indexOf(',') + 1), 'base64'));
	// a picture written as text (an svg, percent-encoded) is held too, when it is large
	const svg = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg">${'<path d="M0 0L10 10"/>'.repeat(400)}</svg>`)}`;
	const svgUrl = slidePictureHold(svg);
	assert.match(svgUrl, /^blob:/);
	assert.equal(await resolveObjectURL(svgUrl).text(), decodeURIComponent(svg.slice(svg.indexOf(',') + 1)));
	// what is small, what is no data: url and what does not read stays as it is
	assert.ok(icon.length < SLIDE_PICTURE_HOLD_MIN);
	assert.equal(slidePictureHold(icon), icon);
	assert.equal(slidePictureHold('https://example.com/a.png'), 'https://example.com/a.png');
	const broken = `data:image/png;base64,${'*'.repeat(SLIDE_PICTURE_HOLD_MIN)}`;
	assert.equal(slidePictureHold(broken), broken);
	assert.equal(slidePictureHold(undefined), undefined);
	// a picture of the project itself, as it is kept or held; never one of the web
	assert.equal(slidePictureSrcIsOwn(large), true);
	assert.equal(slidePictureSrcIsOwn(url), true);
	assert.equal(slidePictureSrcIsOwn(icon), true);
	assert.equal(slidePictureSrcIsOwn('https://example.com/a.png'), false);
	assert.equal(slidePictureSrcIsOwn('blob:nodedata:not-held'), false);
	assert.equal(slidePictureSrcIsOwn(undefined), false);
});

test('the values of a project: pictures held and written back, what has none is the same value', () => {
	const large = photo();
	const project = projectOf(large, icon, large);
	const held = slidePictureValueHold(project);
	const [first, second, third] = srcListOf(held);
	assert.match(first, /^blob:/);
	assert.equal(second, icon);
	assert.equal(third, first);
	// the project given is not changed, and what holds no picture is shared
	assert.equal(srcListOf(project)[0], large);
	assert.equal(held.slide, project.slide);
	assert.equal(held.sceneList[0].diagram.nodes[0], project.sceneList[0].diagram.nodes[0]);
	assert.equal(held.sceneList[0].diagram.nodes[1], project.sceneList[0].diagram.nodes[1]);
	// written back: the project as it was
	assert.deepEqual(slidePictureValueRestore(held), project);
	// nothing to hold, nothing to write back: the very same value
	const plain = projectOf(icon);
	assert.equal(slidePictureValueHold(plain), plain);
	assert.equal(slidePictureValueRestore(plain), plain);
	assert.equal(slidePictureValueHold(held), held);
	// a list of nodes, a value that is no project
	assert.match(slidePictureValueHold([{ data: { src: large } }])[0].data.src, /^blob:/);
	assert.equal(slidePictureValueHold(null), null);
});

test('the text of a project, however it is written: held small, written back whole', () => {
	const large = photo(90000);
	const project = projectOf(large, icon);
	const flow = parseDocument(JSON.stringify(project));
	const textList = {
		'yaml in blocks': stringify(project, { lineWidth: 0 }),
		'yaml in blocks, folded': stringify(project),
		'json': JSON.stringify(project, null, 2),
		// a project that was JSON, written again by the yaml of an editor: its long texts folded line by line
		'yaml in flow, folded': flow.toString(),
	};
	for (const [name, text] of Object.entries(textList)) {
		assert.deepEqual(parse(text), project, name);
		const held = slidePictureTextHold(text);
		assert.ok(held.length < 3000, `${name}: the text held is short (${held.length})`);
		assert.ok(!held.includes('base64,cGhvdG8'), `${name}: the photo is not in it`);
		assert.deepEqual(srcListOf(parse(held)), [slidePictureHold(large), icon], name);
		// written back: the same project, and no picture folded over lines
		const whole = slidePictureTextRestore(held);
		assert.deepEqual(parse(whole), project, name);
		assert.ok(whole.split('\n').some(line => line.length > 80000), `${name}: the photo is written on one line`);
		assert.ok(!whole.includes('blob:n'), name);
	}
	// a text with nothing to hold, or nothing held, is the very same text
	const plain = stringify(projectOf(icon));
	assert.equal(slidePictureTextHold(plain), plain);
	assert.equal(slidePictureTextRestore(plain), plain);
	// a text that does not read is left alone when held (the editor says why it does not read)
	const broken = `sceneList: [ { a: "${large}"`;
	assert.equal(slidePictureTextHold(broken), broken);
	assert.equal(slidePictureTextHold(''), '');
	assert.equal(slidePictureTextHold(undefined), '');
});

test('a project naming a picture held nowhere is not written without it', () => {
	const held = stringify(slidePictureValueHold(projectOf(photo())));
	assert.ok(slidePictureTextRestore(held).includes('base64,'));
	// the url of a picture another page held (a tab that is gone)
	const lost = held.replace(/blob:\S+/, 'blob:nodedata:00000000-0000-0000-0000-000000000000');
	assert.throws(() => slidePictureTextRestore(lost), (error) => {
		assert.ok(error instanceof SlidePictureLostError);
		assert.equal(error.count, 1);
		assert.match(error.message, /no longer held by this page/);
		return true;
	});
	// as values it stays as it is: what draws it shows the picture missing
	const value = parse(lost);
	assert.equal(slidePictureValueRestore(value), value);
	// a text that merely says "blob:" is not a picture
	const words = stringify(projectOf(icon));
	assert.ok(words.includes('blob:'));
	assert.equal(slidePictureTextRestore(words), words);
});
