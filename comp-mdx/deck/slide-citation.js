// Each stack owns its entries. An automatic start counts preceding stacks in
// document order on this page, independent of the canvas zoom and drawing depth.
export const CITATIONS = 'slide-citations';
export const citationBlank = () => ({ kind: 'auto', text: '', url: '', index: '' });

export function citationStart(nodes, id) {
	let next = 1;
	for (const node of nodes ?? []) {
		if (node.renderer.type !== CITATIONS) continue;
		const { start, entries } = node.data;
		if (Number.isInteger(start) && start > 0) next = start;
		if (node.id === id) break;
		next += entries.length;
	}
	return next;
}

export function citationUrl(raw) {
	const text = raw?.trim() ?? '';
	try {
		const url = new URL(/^10\.\d{4,9}\/\S+$/i.test(text) ? 'https://doi.org/' + text : text);
		if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
	} catch { /* A partial URL stays plain text while typing. */ }
	return '';
}

function letters(n) {
	let result = '';
	for (; n > 0; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + (n - 1) % 26) + result;
	return result;
}

export function citationRow(entry, n, mode) {
	const text = entry.text?.trim() || entry.url?.trim() || '';
	const url = citationUrl(entry.url || text);
	const kind = entry.kind && entry.kind !== 'auto' ? entry.kind : url && !url.includes('://doi.org/') ? 'web' : 'paper';
	const auto = mode === 'letters' ? '[' + letters(n) + ']' : mode === 'bullet' ? '•'
		: mode === 'none' ? '' : mode === 'type' ? '[' + ({ paper: 'P', web: 'W', data: 'D' })[kind] + n + ']' : '[' + n + ']';
	return { text, url, kind, label: entry.index?.trim() || auto };
}

export function citationCheck(data) {
	if (!Array.isArray(data.entries) || !data.entries.length || data.entries.some(entry => !entry ||
		!['auto','paper','web','data'].includes(entry.kind ?? 'auto') ||
		['text','url','index'].some(k => entry[k] !== undefined && typeof entry[k] !== 'string'))) throw new Error('Invalid citation entries.');
	if (!['numbers','letters','type','bullet','none'].includes(data.mode ?? 'numbers')) throw new Error('Invalid citation numbering.');
	if (data.start != null && (!Number.isSafeInteger(data.start) || data.start < 0 || data.start > 9999)) throw new Error('Invalid citation start.');
	if (data.textPx != null && !(Number.isFinite(data.textPx) && data.textPx >= 8 && data.textPx <= 48)) throw new Error('Use 8 to 48 px for citations.');
	return data;
}
