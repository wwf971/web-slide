import { useMemo } from 'react';
import { comparer, computed } from 'mobx';
import { observer } from 'mobx-react-lite';
import { Copy, FilePlus2, FolderPlus, Frame, ListOrdered, LayoutTemplate, Presentation, Trash2 } from 'lucide-react';
import { IconButton, Tooltip, TreeView } from '../slide-kit.js';
import { slideCanPaste, slideCopy, slidePaste } from './slide-clipboard.js';
import { inFolder } from '../project/slide-build.js';
import { slideStateListGet } from '../project/slide-project.js';
import { slideNumberTextGet } from '../project/slide-number.js';
import { t } from '../i18n/slide-i18n.js';

// The resource tree of the editor (doc/slide-portal.md#the-resource-tree), and of a project read, where it only
// opens (SlideReadStore of SlideViewer.jsx, in the place of the editor): the project as its paths say it,
//   a section        a folder
//     a page         a scene; the one on the canvas marked
//       a state      a bounding box of the page: the page seen closer
// A click opens (a page on the canvas; a state: its page, its box selected; read, the page seen through it). Names are typed in place (F2,
// Rename); pages are dragged among those beside them and into another section; what can be made is behind
// the buttons of the head, a right click on a row, and a right click on the empty space.
const keyOfSection = path => `section:${path}`;
const keyOfPage = path => `page:${path}`;
const keyOfState = (path, id) => `state:${path}#${id}`;

// text: what a row says at its end, of the project (the number of a page, the pages a folder holds); what is
// said in the language shown (a build target) is said where the row is drawn
export function slideTreeItemListBuild(editor) {
	const itemList = [];
	const sectionSeen = new Set();
	const sectionAdd = (path, label) => {
		if (!path || sectionSeen.has(path)) return;
		const parent = path.slice(0, path.lastIndexOf('/'));
		if (parent) sectionAdd(parent, editor.sectionList.find(section => section.path === parent)?.label ?? parent.slice(parent.lastIndexOf('/') + 1));
		sectionSeen.add(path);
		itemList.push({ id: keyOfSection(path), parentId: parent ? keyOfSection(parent) : null, name: label, isFolder: true, kind: 'section', path, text: String(editor.pageList.filter(page => inFolder(page.path, path)).length) });
	};
	const sectionLabelOf = path => editor.sectionList.find(section => section.path === path)?.label ?? path.slice(path.lastIndexOf('/') + 1);
	for (const page of editor.pageList) {
		sectionAdd(page.sectionPath, sectionLabelOf(page.sectionPath));
		const stateList = slideStateListGet(page.scene).filter(state => !state.isDefault);
		itemList.push({ id: keyOfPage(page.path), parentId: page.sectionPath ? keyOfSection(page.sectionPath) : null, name: page.label, isFolder: stateList.length > 0, kind: 'page', path: page.path, sectionPath: page.sectionPath, text: slideNumberTextGet(editor.value, page.path, '{page}') });
		for (const state of stateList) itemList.push({ id: keyOfState(page.path, state.id), parentId: keyOfPage(page.path), name: state.label, kind: 'state', path: page.path, stateId: state.id });
	}
	// a section holding no page yet
	for (const section of editor.sectionList) if (section.path && section.pageCount === 0) sectionAdd(section.path, section.label);
	for (const target of editor.buildList ?? []) {
		const folder = target.folderPath || '';
		if (folder) sectionAdd(folder, sectionLabelOf(folder));
		const parentId = folder ? keyOfSection(folder) : null;
		const at = itemList.findIndex(one => one.parentId === parentId && one.kind !== 'build' &&
			(target.beforePath === undefined || one.path === target.beforePath));
		itemList.splice(at < 0 ? itemList.length : at, 0, {
			id: 'build:' + target.id, parentId, name: target.label, kind: 'build', target, isTaking: true,
		});
	}
	return itemList;
}

export const SlideTree = observer(function SlideTree({ editor, ui }) {
	// The rows, compared by what they say: the project is read again at every change made on the canvas, and
	// almost none of them changes a row. The same rows are the same list, and the tree is not drawn again
	// (doc/slide-portal.md#what-a-change-draws)
	const itemListBox = useMemo(() => computed(() => slideTreeItemListBuild(editor), { equals: comparer.structural }), [editor]);
	const itemList = itemListBox.get();
	const isEditable = editor.isEditable;
	const open = (item) => {
		if (item.kind === 'build') editor.buildOpen(item.target.id);
		else if (item.kind === 'page') editor.pageOpen(item.path);
		else if (item.kind === 'state') editor.stateOpen(item.path, item.stateId);
	};
	const reveal = folder => ui.treeFoldedSet(ui.treeFoldedIdList.filter(id => !inFolder(keyOfSection(folder), id)));
	const create = (kind, parent = '') => {
		reveal(parent);
		editor.messageSet('');
		editor.dialogOpen('resource', { kind, parent });
	};
	const folderMenu = (path = '') => [
		{ label: t('New folder'), icon: <FolderPlus size={15} />, onClick: () => create('folder', path) },
		{ label: t('New build target'), icon: <ListOrdered size={15} />, onClick: () => create('build', path) },
	];
	const menuOf = (item) => {
		if (!isEditable) return [];
		if (item.kind === 'build') return [
			{ label: t('Edit build target'), icon: <ListOrdered size={15} />, onClick: () => open(item) },
			{ label: t('Delete build target'), icon: <Trash2 size={15} />, color: 'error', onClick: () => editor.dialogOpen('confirm', {
				title: t('Delete “{name}”?', { name: item.name }), text: t('All source pages will stay in the project.'),
				run: () => editor.buildChange(item.target.id, () => null),
			}) },
		];
		if (item.kind === 'section') return [
			...folderMenu(item.path),
			{ label: t('New page here'), icon: <FilePlus2 size={15} />, onClick: () => editor.pageCreate({ sectionPath: item.path, afterPath: '' }) },
			{ label: t('Insert template'), icon: <LayoutTemplate size={15} />, onClick: () => editor.dialogOpen('template', { sectionPath: item.path, afterPath: '' }) },
			'divider',
			{ label: t('Delete folder and contents'), icon: <Trash2 size={15} />, color: 'error', onClick: () => editor.dialogOpen('confirm', { title: t('Delete folder “{name}”?', { name: item.name }), text: t('This deletes all nested folders, pages and build targets. You can undo it while the project is open.'), actionLabel: t('Delete'), run: () => editor.sectionRemove(item.path) }) },
		];
		if (item.kind === 'page') return [
			{ label: t('New page after it'), icon: <FilePlus2 size={15} />, onClick: () => editor.pageCreate({ sectionPath: item.sectionPath, afterPath: item.path }) },
			{ label: t('Insert template'), icon: <LayoutTemplate size={15} />, onClick: () => editor.dialogOpen('template', { sectionPath: item.sectionPath, afterPath: item.path }) },
			{ label: t('Copy page'), hint: 'Ctrl/⌘ C', onClick: () => slideCopy(editor, item.path) },
			{ label: t('Paste after this page'), hint: 'Ctrl/⌘ V', isDisabled: !slideCanPaste(editor), onClick: () => slidePaste(editor, null, { afterPath: item.path, sectionPath: item.sectionPath }) },
			{ label: t('Duplicate'), icon: <Copy size={15} />, onClick: () => editor.pageDuplicate(item.path) },
			{ label: t('New state of this page'), icon: <Frame size={15} />, onClick: () => { editor.pageOpen(item.path); editor.stateAdd(item.path); } },
			{ label: t('Keep as a template'), icon: <LayoutTemplate size={15} />, onClick: () => editor.dialogOpen('templateSave', { pagePath: item.path, label: item.name }) },
			'divider',
			{ label: t('Delete the page'), icon: <Trash2 size={15} />, color: 'error', isDisabled: editor.pageList.length <= 1, onClick: () => editor.pageRemove(item.path) },
		];
		return [{ label: t('Delete the state'), icon: <Trash2 size={15} />, color: 'error', onClick: () => editor.stateRemove(item.path, item.stateId) }];
	};
	const spaceMenuOf = () => (isEditable ? [
		{ label: t('New page'), icon: <FilePlus2 size={15} />, onClick: () => editor.pageCreate() },
		{ label: t('Insert template'), icon: <LayoutTemplate size={15} />, onClick: () => editor.dialogOpen('template', {}) },
		...folderMenu(),
	] : []);
	const rename = (item, name) => {
		const text = String(name ?? '').trim();
		if (!text) return;
		if (item.kind === 'page') editor.pageLabelSet(item.path, text);
		else if (item.kind === 'section') editor.sectionLabelSet(item.path, text);
		else if (item.kind === 'build') editor.buildChange(item.target.id, target => ({ ...target, label: text }));
		else editor.stateLabelSet(item.path, item.stateId, text);
	};
	const byId = new Map(itemList.map(one => [one.id, one]));
	const move = (item, { parentId, beforeId }) => {
		const parent = byId.get(parentId);
		if (parent?.kind === 'build') {
			open(parent);
			editor.buildAdd(parent.target.id, editor.pageList.filter(page => inFolder(page.path, item.path)).map(page => page.path));
			return;
		}
		const folder = parent?.path || '';
		reveal(folder);
		const next = byId.get(beforeId);
		const before = next?.kind === 'build' ? itemList.slice(itemList.indexOf(next)).find(one => one.parentId === parentId && one.path) : next;
		if (item.kind === 'build') {
			editor.buildMove(item.target.id, folder, before?.path || '', next?.target?.id);
		} else {
			const moved = editor.resourceMove(item.path, folder, before?.path || '');
			if (moved && item.kind === 'section' && moved !== item.path) {
				ui.treeFoldedSet(ui.treeFoldedIdList.map(id => inFolder(id, item.id) ? keyOfSection(moved) + id.slice(item.id.length) : id));
			}
		}
	};
	return (
		<TreeView
			label={t('Project pages')}
			title={t('Resources')}
			itemList={itemList}
			selectedId={editor.build ? 'build:' + editor.build.target.id : editor.stateIdShown ? keyOfState(editor.pagePath, editor.stateIdShown) : keyOfPage(editor.pagePath)}
			onOpen={open}
			onFolderOpen={item => {
				if (item.kind === 'page') open(item);
				else if (ui.treeFoldedIdList.includes(item.id)) reveal(item.path);
				else ui.treeFoldedSet([...ui.treeFoldedIdList, item.id]);
			}}
			foldedIdList={ui.treeFoldedIdList}
			onFoldedChange={ui.treeFoldedSet}
			isSearchable
			isHeadSticky
			searchPlaceholder={t('Find a resource')}
			iconOf={item => (item.kind === 'build' ? <ListOrdered size={16} /> : item.kind === 'page' ? <Presentation size={15} /> : item.kind === 'state' ? <Frame size={14} /> : undefined)}
			textOf={item => (item.kind === 'build' ? t('Build target') : item.text ?? '')}
			menuOf={menuOf}
			spaceMenuOf={spaceMenuOf}
			onRename={isEditable ? rename : undefined}
			canRename={() => isEditable}
			onMove={isEditable ? move : undefined}
			canDrag={item => isEditable && item.kind !== 'state'}
			canDrop={(item, { parentId }) => !parentId || byId.get(parentId)?.kind === 'section'
				|| (byId.get(parentId)?.kind === 'build' && item.kind !== 'build')}
			action={isEditable ? <>
				<Tooltip title={t('New page')}><IconButton size="small" aria-label={t('New page')} onClick={() => editor.pageCreate()}><FilePlus2 size={15} /></IconButton></Tooltip>
				<Tooltip title={t('Insert template')}><IconButton size="small" aria-label={t('Insert template')} onClick={() => editor.dialogOpen('template', {})}><LayoutTemplate size={15} /></IconButton></Tooltip>
				<Tooltip title={t('New folder')}><IconButton size="small" aria-label={t('New folder')} onClick={() => create('folder')}><FolderPlus size={15} /></IconButton></Tooltip>
				<Tooltip title={t('New build target')}><IconButton size="small" aria-label={t('New build target')} onClick={() => create('build')}><ListOrdered size={16} /></IconButton></Tooltip>
			</> : null}
			sx={{ flex: 1, minHeight: 0 }}
		/>
	);
});
