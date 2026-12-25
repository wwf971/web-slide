import { makeAutoObservable } from 'mobx';
import { SLIDE_JA } from './slide-i18n-ja.js';
import { SLIDE_ZH } from './slide-i18n-zh.js';

// The words of the app in a language (doc/slide-portal.md#languages): every text a component draws is
// written in English where it is drawn, t('Words {name}', { name }), and said in the language shown from a
// dictionary keyed by the English text. A text a dictionary lacks is shown in English, and listed by
// window.slideTextMissing() so it can be added.
//
// What a project says (its titles, its pages) is the person's and is never translated.
export const SLIDE_LANGUAGE_LIST = [
	{ code: 'en', label: 'English', short: 'EN' },
	{ code: 'ja', label: '日本語', short: '日本語' },
	{ code: 'zh', label: '中文', short: '中文' },
];
const DICTIONARY_BY_CODE = { ja: SLIDE_JA, zh: SLIDE_ZH };
const STORAGE_KEY = 'slide.language';
const missingByCode = { ja: new Set(), zh: new Set() };

function codeInitialGet() {
	try {
		const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
		if (SLIDE_LANGUAGE_LIST.some(language => language.code === stored)) return stored;
	} catch {
		// the language of the browser then
	}
	const browser = String(globalThis.navigator?.language ?? 'en').toLowerCase();
	return browser.startsWith('ja') ? 'ja' : browser.startsWith('zh') ? 'zh' : 'en';
}

class SlideLanguageStore {
	code = codeInitialGet();

	constructor() {
		makeAutoObservable(this, {}, { autoBind: true });
	}

	set(code) {
		if (!SLIDE_LANGUAGE_LIST.some(language => language.code === code)) return;
		this.code = code;
		try {
			globalThis.localStorage?.setItem(STORAGE_KEY, code);
		} catch {
			// kept for this visit only
		}
	}
}

export const slideLanguage = new SlideLanguageStore();

const fill = (text, values) => (values ? String(text).replace(/\{([a-zA-Z]+)\}/g, (whole, name) => (Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : whole)) : String(text));

// the words of a text in the language shown: read while drawing, so an observer follows the language
export function t(text, values) {
	const code = slideLanguage.code;
	if (code === 'en') return fill(text, values);
	const found = DICTIONARY_BY_CODE[code]?.[text];
	if (found === undefined) missingByCode[code]?.add(text);
	return fill(found ?? text, values);
}

if (typeof window !== 'undefined') window.slideTextMissing = () => Object.fromEntries(Object.entries(missingByCode).map(([code, set]) => [code, [...set].sort()]));
