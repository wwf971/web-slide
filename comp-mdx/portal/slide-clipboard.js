import { templateBuild } from '../project/slide-template.js';

// Keep the snapshot in the running app. The native clipboard only needs the
// copy id and a useful plain-text fallback. Never parse a pasted diagram.
const type = 'application/x-slide-copy';
const copies = new WeakMap();
export const slideCanPaste = editor => copies.has(editor.library);

export function slideCopy(editor, path, transfer) {
	const objects = path ? null : editor.selectionSnapshot();
	const page = editor.pageList.find(item => item.path === (path || editor.pagePath));
	if (!page || (!path && !objects)) return false;
	const data = templateBuild(editor.value, { label: page.label, paths: path ? [path] : [], objects });
	const text = objects ? objects.nodes.map(node => node.data?.text ?? node.data?.name).filter(Boolean).join('\n') || 'Selection' : page.label;
	const clip = { data, id: crypto.randomUUID(), text, count: 0, internal: !transfer };
	copies.set(editor.library, clip);
	if (transfer) {
		transfer.setData('text/plain', text);
		transfer.setData(type, clip.id);
	}
	return true;
}

export function slidePaste(editor, transfer, destination = {}) {
	const clip = copies.get(editor.library);
	if (!clip || !editor.isEditable) return false;
	if (transfer?.files?.length) return false;
	if (transfer?.types.length && !clip.internal) {
		const id = transfer.getData(type);
		if (id ? id !== clip.id : transfer.getData('text/plain') !== clip.text) return false;
	}
	const { data } = clip;
	const offset = 20 * (1 + clip.count % 8);
	const result = editor.templateInsert({ data }, { ...destination, offset, isCopy: true,
		label: data.objects ? '' : data.label + ' (copy)' });
	if (result) {
		clip.count++;
		if (!data.objects) requestAnimationFrame(() => {
			const row = document.querySelector(`.slide-editor-tree [data-tree-id="${CSS.escape('page:' + result)}"]`);
			row?.focus();
		});
	}
	return Boolean(result);
}

// Text fields, inline editors, file pastes and dialogs own their shortcuts.
export function slideClipboardBind(editor, root) {
	const handle = event => {
		// Browsers dispatch native copy/paste on body in a non-editable tree.
		const target = event.target === document.body ? document.activeElement : event.target;
		if (editor.dialog || event.defaultPrevented || !root.contains(target)
			|| target.closest('input,textarea,select,[contenteditable=true],[role=textbox],[role=dialog]')) return;
		const isKey = event.type === 'keydown';
		// The other modifier (Ctrl on macOS) produces no native clipboard event.
		if (isKey && (event.shiftKey || event.altKey || event.ctrlKey === event.metaKey
			|| event.metaKey === /Mac|iPhone|iPad/.test(navigator.platform) || !/^[cv]$/i.test(event.key))) return;
		const copy = isKey ? event.key.toLowerCase() === 'c' : event.type === 'copy';
		if (copy && !window.getSelection()?.isCollapsed) return;
		const row = target.closest('.slide-editor-tree [data-tree-id]')?.dataset.treeId ?? '';
		const section = row.startsWith('section:') ? row.slice(8) : null;
		const page = row.startsWith('page:') ? row.slice(5) : '';
		if (copy && section !== null) return;
		const destination = section !== null ? { sectionPath: section, afterPath: '' }
			: page ? { afterPath: page, sectionPath: page.slice(0, page.lastIndexOf('/')) } : {};
		if (copy ? slideCopy(editor, page, event.clipboardData) : slidePaste(editor, event.clipboardData, destination)) {
			event.preventDefault();
			event.stopPropagation();
		}
	};
	const events = ['keydown', 'copy', 'paste'];
	for (const name of events) document.addEventListener(name, handle, true);
	return () => { for (const name of events) document.removeEventListener(name, handle, true); };
}
