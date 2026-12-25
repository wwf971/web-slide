import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SLIDE_JA } from './slide-i18n-ja.js';
import { SLIDE_ZH } from './slide-i18n-zh.js';
import { SLIDE_ASPECT_LIST } from '../project/slide-project.js';
import { SLIDE_REASON } from '../portal/slide-reason.js';

// The dictionaries stay in step with the code (doc/slide-portal.md#languages): every text the components
// give to t has its Japanese and its Chinese, said with the same values, and a dictionary holds no text the
// code no longer says. The sources are read as text: nothing of a browser is loaded.

const here = dirname(fileURLToPath(import.meta.url));
const comp = join(here, '..');
const DICTIONARY_LIST = [{ code: 'ja', dictionary: SLIDE_JA }, { code: 'zh', dictionary: SLIDE_ZH }];

// the calls of t whose text is not written where it is called: where, what is given, and the texts it may be
const DYNAMIC_LIST = [
	{ file: 'portal/SlidePanel.jsx', argument: 'one.label', keyList: SLIDE_ASPECT_LIST.map(one => one.label) },
	...[['portal/SlidePortal.jsx', 'projectReason'], ['portal/SlidePortal.jsx', 'library.readOnlyReason'], ['portal/SlideHome.jsx', 'library.readOnlyReason'], ['portal/SlideEditor.jsx', 'editor.readOnlyReason']]
		.map(([file, argument]) => ({ file, argument, keyList: Object.values(SLIDE_REASON) })),
];

// the sources that draw: every .js / .jsx of comp-mdx but the tests and the i18n folder itself
function sourceList(dir = comp) {
	const list = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (entry.name !== 'node_modules' && path !== here) list.push(...sourceList(path));
		} else if (/\.jsx?$/.test(entry.name) && !/\.test\.js$/.test(entry.name)) list.push(path);
	}
	return list.sort();
}

// a string literal that starts at index (', " or a ` without ${}) -> { value, end } | null
function literalRead(source, index) {
	const quote = source[index];
	if (quote !== '\'' && quote !== '"' && quote !== '`') return null;
	let value = '';
	for (let i = index + 1; i < source.length; i++) {
		const char = source[i];
		if (char === '\\') {
			const next = source[++i];
			if (next === 'n') value += '\n';
			else if (next === 't') value += '\t';
			else if (next === 'u') {
				value += String.fromCharCode(parseInt(source.slice(i + 1, i + 5), 16));
				i += 4;
			} else if (next !== '\n') value += next;
			continue;
		}
		if (quote === '`' && char === '$' && source[i + 1] === '{') return null;
		if (quote !== '`' && char === '\n') return null;
		if (char === quote) return { value, end: i + 1 };
		value += char;
	}
	return null;
}

// the calls of t in a source -> { keyList: [{ line, key }], dynamicList: [{ line, argument }] }; a call is
// dynamic when what it is given first is not one whole literal
function callListRead(sourceInput) {
	// a line that is a comment says nothing (its line stays, so the lines count as in the file)
	const source = sourceInput.replace(/^[ \t]*\/\/.*$/gm, '');
	const keyList = [];
	const dynamicList = [];
	const pattern = /(^|[^A-Za-z0-9_$.])t\(\s*/g;
	let match;
	while ((match = pattern.exec(source))) {
		const start = match.index + match[0].length;
		const line = source.slice(0, start).split('\n').length;
		const literal = literalRead(source, start);
		const after = literal ? source.slice(literal.end).match(/^\s*(.)/)?.[1] : '';
		if (literal && (after === ',' || after === ')')) keyList.push({ line, key: literal.value });
		else dynamicList.push({ line, argument: source.slice(start).match(/^[^,)\n]*/)[0].trim() });
	}
	return { keyList, dynamicList };
}

// every text of the code -> { whereByKey: Map(key -> ['file:line']), unknownList: ['file:line: t(argument'] }
function codeTextRead() {
	const whereByKey = new Map();
	const unknownList = [];
	const add = (key, where) => whereByKey.set(key, [...(whereByKey.get(key) ?? []), where]);
	for (const path of sourceList()) {
		const file = relative(comp, path).split('\\').join('/');
		const { keyList, dynamicList } = callListRead(readFileSync(path, 'utf8'));
		for (const one of keyList) add(one.key, `${file}:${one.line}`);
		for (const one of dynamicList) {
			const known = DYNAMIC_LIST.find(dynamic => dynamic.file === file && dynamic.argument === one.argument);
			if (known) for (const key of known.keyList) add(key, `${file}:${one.line}`);
			else unknownList.push(`${file}:${one.line}: t(${one.argument}`);
		}
	}
	return { whereByKey, unknownList };
}

const placeholderList = text => [...new Set([...String(text).matchAll(/\{([a-zA-Z]+)\}/g)].map(match => match[1]))].sort();

const code = codeTextRead();

test('the texts of the code are found', () => {
	assert.ok(code.whereByKey.size > 150, `only ${code.whereByKey.size} texts found: the search is broken`);
	assert.ok(code.whereByKey.has('Untitled project'));
	// an escaped quote, a text with braces and one with a parenthesis are read whole
	assert.ok(code.whereByKey.has('A state is a box of the page: the page seen closer. Its path is the page\'s, then its id.'));
	assert.ok(code.whereByKey.has('Downloaded: {count} pages, as pictures. For a PDF whose text is text, use Print… and choose "Save as PDF".'));
	assert.ok(code.whereByKey.has('Next (→ or Space)'));
	assert.ok(code.whereByKey.has('16:9 (widescreen)'));
});

test('the reading of a call', () => {
	const read = callListRead([
		'const a = t(\'It\\\'s {name}\', { name });',
		'// t(\'in a comment\')',
		'const b = t("double (quoted)") + t(`plain`) + t(`with ${value}`) + t(one.label) + t(\'a\' + more);',
		'const c = format(\'not a text\') + object.t(\'nor this\') + get(\'x\');',
	].join('\n'));
	assert.deepEqual(read.keyList, [{ line: 1, key: 'It\'s {name}' }, { line: 3, key: 'double (quoted)' }, { line: 3, key: 'plain' }]);
	assert.deepEqual(read.dynamicList.map(one => one.argument), ['`with ${value}`', 'one.label', '\'a\' + more']);
});

test('every call of t gives a text written there, or is listed in DYNAMIC_LIST with its texts', () => {
	assert.deepEqual(code.unknownList, []);
	for (const dynamic of DYNAMIC_LIST) assert.ok(dynamic.keyList.length > 0, `${dynamic.file}: t(${dynamic.argument}) has no text`);
});

for (const { code: language, dictionary } of DICTIONARY_LIST) {
	test(`${language}: every text of the code is in the dictionary`, () => {
		const missingList = [...code.whereByKey].filter(([key]) => !Object.prototype.hasOwnProperty.call(dictionary, key)).map(([key, whereList]) => `${key}    (${whereList[0]})`);
		assert.deepEqual(missingList, []);
	});

	test(`${language}: a text is said with the values of its English, and says something`, () => {
		const wrongList = [];
		for (const [key, value] of Object.entries(dictionary)) {
			if (typeof value !== 'string' || !value.trim()) wrongList.push(`${key}: no words`);
			else if (placeholderList(key).join(',') !== placeholderList(value).join(',')) wrongList.push(`${key}: {${placeholderList(key).join('} {')}} is said as {${placeholderList(value).join('} {')}}`);
		}
		assert.deepEqual(wrongList, []);
	});

	test(`${language}: the dictionary holds no text the code does not say`, () => {
		assert.deepEqual(Object.keys(dictionary).filter(key => !code.whereByKey.has(key)), []);
	});
}

test('both dictionaries hold the same texts', () => {
	assert.deepEqual(Object.keys(SLIDE_JA).sort(), Object.keys(SLIDE_ZH).sort());
});
