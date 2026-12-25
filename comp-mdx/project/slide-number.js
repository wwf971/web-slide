import { slideProjectInfoGet, slidePageListGet, slidePathNormalize, slidePlaceRead, slideSectionListGet, slideStateListGet } from './slide-project.js';

// The number of a page, as words (doc/slide-project.md#page-numbers). Pure.
//
// A FORMAT is a text with values in braces, each maybe with how it is written:
//   {page}            the number of the page among the pages counted ('' on a page not counted)
//   {pageCount}       how many pages are counted
//   {index}           the place of the page among all of them, counted or not, from 1
//   {section}         the number of its section, from 1          {sectionCount}
//   {sectionLabel}    the words of its section
//   {pageInSection}   its number among the counted pages of its section     {pageInSectionCount}
//   {pageLabel}       the words of the page                      {title}  the title of the project
//   {state}           the words of the state shown ('' for the page itself)
//   {page:02}  two digits     {page:roman} iv   {page:ROMAN} IV   {page:alpha} d   {page:ALPHA} D
//
// WHICH FORMAT a page number is written in, first to last:
//   1  the page's own words (slide.number.text of the page): fixed, whatever the format
//   2  the format of whoever asks (a page number card with a format of its own)
//   3  the first rule of the project that fits the page (slide.numbering.ruleList: { section?, isCounted?, format })
//   4  the format of the project (slide.numbering.format), else {page}
// So the logic of a project's numbers is data of the project: an appendix numbered A-1, A-2 is one rule.

export const SLIDE_NUMBER_FORMAT_DEFAULT = '{page}';
export const SLIDE_NUMBER_FORMAT_LIST = [
	{ format: '{page}', label: '7' },
	{ format: '{page} / {pageCount}', label: '7 / 24' },
	{ format: '{page:02}', label: '07' },
	{ format: '{section}.{pageInSection}', label: '2.3 (folder.page)' },
	{ format: '{sectionLabel} · {page}', label: 'Method · 7' },
	{ format: '{page:roman}', label: 'vii' },
];
export const SLIDE_NUMBER_TOKEN_LIST = ['page', 'pageCount', 'index', 'section', 'sectionCount', 'sectionLabel', 'pageInSection', 'pageInSectionCount', 'pageLabel', 'title', 'state'];

function romanOf(number) {
	if (!Number.isInteger(number) || number <= 0 || number >= 4000) return String(number);
	const partList = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
	let rest = number;
	let text = '';
	for (const [value, letters] of partList) while (rest >= value) { text += letters; rest -= value; }
	return text;
}

function alphaOf(number) {
	if (!Number.isInteger(number) || number <= 0) return String(number);
	let rest = number;
	let text = '';
	while (rest > 0) { rest -= 1; text = String.fromCharCode(97 + (rest % 26)) + text; rest = Math.floor(rest / 26); }
	return text;
}

// a value written the way its token asks: '' stays ''
function valueWrite(value, how) {
	if (value === null || value === undefined || value === '') return '';
	if (typeof value !== 'number') return String(value);
	if (!how) return String(value);
	if (/^0\d+$/.test(how)) return String(value).padStart(Number(how), '0');
	if (how === 'roman') return romanOf(value);
	if (how === 'ROMAN') return romanOf(value).toUpperCase();
	if (how === 'alpha') return alphaOf(value);
	if (how === 'ALPHA') return alphaOf(value).toUpperCase();
	return String(value);
}

// a format filled with values: a token it does not know stays as written
export function slideNumberFormatFill(format, valueByToken) {
	return String(format ?? '').replace(/\{([a-zA-Z]+)(?::([a-zA-Z0-9]+))?\}/g, (whole, token, how) => (Object.prototype.hasOwnProperty.call(valueByToken, token) ? valueWrite(valueByToken[token], how) : whole));
}

// what a format may say of a page: its values by token, for a path of the project (a page, or a state of one)
export function slideNumberValueGet(value, pathCurrent) {
	const place = slidePlaceRead(value, pathCurrent);
	const page = place.page;
	if (!page) return null;
	const pageList = slidePageListGet(value);
	// only sections holding a counted page take a number, so a cover outside every section shifts none
	const sectionList = slideSectionListGet(value).filter(section => section.path && pageList.some(one => one.sectionPath === section.path && one.isCounted));
	const sectionAt = sectionList.findIndex(section => section.path === page.sectionPath);
	const state = place.stateId ? slideStateListGet(page.scene).find(one => one.id === place.stateId) : null;
	return {
		page: page.number,
		pageCount: pageList.filter(one => one.isCounted).length,
		index: pageList.findIndex(one => one.path === page.path) + 1,
		section: sectionAt >= 0 ? sectionAt + 1 : '',
		sectionCount: sectionList.length,
		sectionLabel: page.sectionLabel,
		pageInSection: page.numberInSection,
		pageInSectionCount: pageList.filter(one => one.sectionPath === page.sectionPath && one.isCounted).length,
		pageLabel: page.label,
		title: slideProjectInfoGet(value).title,
		state: state?.label ?? '',
	};
}

// the rule of the project that fits a page, if one does
function ruleOf(numbering, page) {
	for (const rule of Array.isArray(numbering.ruleList) ? numbering.ruleList : []) {
		if (!rule || typeof rule.format !== 'string') continue;
		if (rule.section !== undefined) {
			const section = slidePathNormalize(rule.section);
			if (page.sectionPath !== section && !page.sectionPath.startsWith(`${section}/`)) continue;
		}
		if (rule.isCounted !== undefined && rule.isCounted !== page.isCounted) continue;
		return rule;
	}
	return null;
}

// the number of a page as words. formatOwn: the format of whoever asks ('' or absent: the project's)
export function slideNumberTextGet(value, pathCurrent, formatOwn = '') {
	const place = slidePlaceRead(value, pathCurrent);
	if (!place.page) return '';
	if (place.page.text) return place.page.text;
	const numbering = slideProjectInfoGet(value).numbering;
	// a page not counted has no number to say, unless a rule of the project is about such pages
	if (!place.page.isCounted && ruleOf(numbering, place.page)?.isCounted !== false) return '';
	const format = formatOwn || ruleOf(numbering, place.page)?.format || (typeof numbering.format === 'string' && numbering.format ? numbering.format : SLIDE_NUMBER_FORMAT_DEFAULT);
	return slideNumberFormatFill(format, slideNumberValueGet(value, pathCurrent) ?? {}).trim();
}
