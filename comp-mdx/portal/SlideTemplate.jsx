import { useId, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Folder, FilePlus2 } from 'lucide-react';
import { Alert, Button, ButtonBase, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, ListItemText, Menu, MenuItem, Stack, TextField, Tooltip, Typography } from '../slide-kit.js';
import { slideProjectInfoGet } from '../project/slide-project.js';
import { templateFolder, templatePages } from '../project/slide-template.js';
import { t } from '../i18n/slide-i18n.js';
import { SlideStill, slideGalleryEntryOfTemplate, useSlideGallery } from '../view/SlideStill.jsx';

const foldersOf = list => [...new Set(list.flatMap(({ data }) => {
	const parts = templateFolder(data.folder).split('/');
	return parts.map((_, i) => parts.slice(0, i + 1).join('/'));
}))].filter(Boolean).sort();

export function templateSummary(data) {
	const count = templatePages(data).length;
	return [count ? t('Pages') + ' × ' + count : '', data.objects ? t('Objects') : '', data.folder].filter(Boolean).join(' · ');
}

export const TemplateFolderField = observer(function TemplateFolderField({ library, folder, onChange }) {
	const id = useId();
	return <>
		<TextField size="small" label={t('Folder')} placeholder="Design / Icons" helperText={t('Use / for subfolders. Leave blank for the top level.')}
			value={folder} slotProps={{ htmlInput: { list: id } }} onChange={event => onChange(event.target.value)} />
		<datalist id={id}>{foldersOf(library.templateReadList).map(path => <option key={path} value={path} />)}</datalist>
	</>;
});

// Each folder shows the templates below it as well, so a search can span the whole library.
export function useTemplateBrowser(list) {
	const [path, pathSet] = useState('');
	const [query, querySet] = useState('');
	const all = foldersOf(list);
	const current = all.includes(path) ? path : '';
	const prefix = current ? current + '/' : '';
	const children = all.filter(item => item.startsWith(prefix) && !item.slice(prefix.length).includes('/'));
	const parts = current ? current.split('/') : [];
	const shown = list.filter(({ data }) => {
		const folder = templateFolder(data.folder);
		return (!current || folder === current || folder.startsWith(prefix))
			&& [data.label, data.description, templateSummary(data)].join(' ').toLowerCase().includes(query.trim().toLowerCase());
	});
	const controls = <Stack spacing={1} sx={{ mb: 2 }}>
		<Stack direction="row" alignItems="center" flexWrap="wrap" gap={0.5}>
			<Button size="small" onClick={() => pathSet('')}>{t('All templates')}</Button>
			{parts.map((part, i) => <Button key={i} size="small" onClick={() => pathSet(parts.slice(0, i + 1).join('/'))}>/　{part}</Button>)}
			<TextField size="small" sx={{ ml: 'auto', width: 245, maxWidth: '100%' }} label={t('Find a template')} value={query} onChange={event => querySet(event.target.value)} />
		</Stack>
		{children.length > 0 && <Stack direction="row" flexWrap="wrap" gap={1}>
			{children.map(item => <Button size="small" variant="outlined" startIcon={<Folder size={14} />} key={item} onClick={() => pathSet(item)}>{item.slice(prefix.length)}</Button>)}
		</Stack>}
		{!shown.length && <Typography color="text.secondary" variant="body2">{t('No matching templates')}</Typography>}
	</Stack>;
	return { controls, shown };
}

export const SlideTemplateGallery = observer(function SlideTemplateGallery({ editor, config }) {
	const [selected, select] = useState('');
	const library = editor.library;
	const list = library.templateReadList;
	const { controls, shown } = useTemplateBrowser(list);
	const gallery = useSlideGallery(shown.map(item => slideGalleryEntryOfTemplate(item.id, item.data)));
	const current = list.find(item => item.id === selected);
	const close = () => { select(''); editor.messageSet(''); };
	return <>
		<Dialog open={!current} onClose={editor.dialogClose} maxWidth="md" fullWidth>
			<DialogTitle>{t('Templates')}</DialogTitle>
			<DialogContent dividers>
				{controls}
				<div className="slide-gallery">
					{shown.map(template => (
						<ButtonBase component="div" key={template.id} className="slide-tile" focusRipple onClick={() => select(template.id)}>
							<span className="slide-tile-still"><SlideStill gallery={gallery} id={template.id} width={248} height={140} config={config} /></span>
							<span className="slide-tile-name">{template.data.label || template.id}{template.isOwn ? <em>{t('yours')}</em> : null}</span>
							<span className="slide-tile-note">{templateSummary(template.data)}</span>
						</ButtonBase>
					))}
				</div>
			</DialogContent>
			<DialogActions>
				<Button onClick={() => editor.dialogOpen('templateSave', { pagePath: editor.pagePath, label: editor.page.label, objects: editor.selectionSnapshot() })}>{t('Keep as a template')}</Button>
				<Button onClick={editor.dialogClose}>{t('Cancel')}</Button>
			</DialogActions>
		</Dialog>
		{current && <SlideTemplateDialog template={current} library={library} config={config} editor={editor} onClose={close}
			onUse={template => {
				if (!editor.templateInsert(template, editor.dialogParam ?? {})) return;
				editor.dialogClose();
				requestAnimationFrame(() => editor.session.panel.card?.editor?.focusRoot?.());
			}} />}
	</>;
});

export const SlideTemplateDialog = observer(function SlideTemplateDialog({ library, config, template, lockedWhy = '', onUse, onClose, editor }) {
	const [menuElement, menuElementSet] = useState(null);
	const [editing, edit] = useState(false);
	const [name, nameSet] = useState(template.data.label || template.id);
	const [folder, folderSet] = useState(template.data.folder ?? '');
	const [withObjects, objectsSet] = useState(Boolean(template.data.objects));
	const pages = templatePages(template.data);
	const [indices, indicesSet] = useState(() => pages.map((_, i) => i));
	const [preview, previewSet] = useState(0);
	const parts = pages.map(scene => ({ ...template.data, scene, pageList: undefined, objects: undefined }));
	if (template.data.objects) parts.push({ ...template.data, scene: undefined, pageList: [] });
	const gallery = useSlideGallery(parts.map((part, index) => slideGalleryEntryOfTemplate('part-' + index, part)));
	const width = Math.min(728, window.innerWidth - 128);
	const height = Math.round(width / slideProjectInfoGet({ slide: { aspect: template.data.aspect } }).ratio);
	const use = projectId => {
		menuElementSet(null);
		const data = { ...template.data, pageList: pages.filter((_, i) => indices.includes(i)), objects: withObjects ? template.data.objects : undefined };
		delete data.scene;
		onUse({ id: template.id, name, data }, projectId);
	};
	const empty = !withObjects && !indices.length;
	const addWhy = lockedWhy || (!library.projectOwnList.length ? t('No projects yet.') : '');
	const setPart = (index, checked) => {
		if (index === pages.length) objectsSet(checked);
		else indicesSet(checked ? [...indices, index] : indices.filter(i => i !== index));
		previewSet(index);
	};
	return <Dialog open onClose={onClose} maxWidth={false}>
		<DialogTitle>{template.data.label}</DialogTitle>
		<DialogContent dividers className="slide-template-body">
			{editing ? <Stack spacing={2} sx={{ width: 400, maxWidth: '100%', pt: 1 }}>
				<TextField label={t('Name of the template')} size="small" value={name} onChange={e => nameSet(e.target.value)} />
				<TemplateFolderField library={library} folder={folder} onChange={folderSet} />
			</Stack> : <>
				<Typography variant="body2" color="text.secondary" sx={{ maxWidth: width }}>{template.data.description || templateSummary(template.data)}</Typography>
				<div className="slide-template-still"><SlideStill gallery={gallery} id={'part-' + preview} width={width} height={height} config={config} /></div>
				{parts.length > 1 && <Stack direction="row" flexWrap="wrap" sx={{ maxWidth: width, maxHeight: 150, overflow: 'auto' }}>
					{parts.map((part, i) => <Stack key={i} direction="row" alignItems="center">
						<Checkbox size="small" checked={i === pages.length ? withObjects : indices.includes(i)} onChange={e => setPart(i, e.target.checked)}
							inputProps={{ 'aria-label': part.scene?.label ?? t('Objects') }} />
						<Button size="small" variant={preview === i ? 'outlined' : 'text'} onClick={() => previewSet(i)}>{part.scene ? (i + 1) + ' · ' + part.scene.label : t('Objects')}</Button>
					</Stack>)}
				</Stack>}
				{editor && <Typography variant="body2">{withObjects && t('Objects go on the current page.')} {indices.length > 0 && t('Pages are inserted in order.')}</Typography>}
				{editor?.message && <Alert severity="error">{editor.message}</Alert>}
			</>}
		</DialogContent>
		<DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
			<Button onClick={onClose}>{t('Close')}</Button>
			{editing ? <Button variant="contained" disabled={!name.trim()} onClick={() => { if (library.templateEdit(template.id, name, folder)) onClose(); }}>{t('Save')}</Button> : <>
				{template.isOwn && !lockedWhy && <Button onClick={() => edit(true)}>{t('Rename or move')}</Button>}
				{editor ? <Button variant="contained" disabled={empty} onClick={() => use('')}>{t('Insert')}</Button> : <>
					<Tooltip title={addWhy}><span><Button variant="outlined" disabled={empty || Boolean(addWhy)} onClick={event => menuElementSet(event.currentTarget)}>{t('Add to a project…')}</Button></span></Tooltip>
					<Tooltip title={lockedWhy}><span><Button variant="contained" startIcon={<FilePlus2 size={14} />} disabled={empty || Boolean(lockedWhy)} onClick={() => use('')}>{t('New project')}</Button></span></Tooltip>
				</>}
			</>}
		</DialogActions>
		<Menu open={Boolean(menuElement)} anchorEl={menuElement} onClose={() => menuElementSet(null)}>
			{library.projectOwnList.map(project => <MenuItem key={project.id} dense onClick={() => use(project.id)}><ListItemText primary={library.projectSummaryGet(project.id).title} /></MenuItem>)}
		</Menu>
	</Dialog>;
});

export const TemplateSaveDialog = observer(function TemplateSaveDialog({ editor }) {
	const param = editor.dialogParam ?? {};
	const [label, labelSet] = useState(param.objects ? '' : param.label ?? '');
	const [description, descriptionSet] = useState('');
	const [folder, folderSet] = useState('');
	const [include, includeSet] = useState(Boolean(param.objects));
	const [paths, pathsSet] = useState(param.objects ? [] : [param.pagePath ?? editor.pagePath]);
	const valid = Boolean(label.trim() && (paths.length || include));
	const save = () => {
		if (valid && editor.templateSave(param.pagePath, { label, description, folder, paths, objects: include ? param.objects : null })) editor.dialogClose();
	};
	return <Dialog open onClose={editor.dialogClose} maxWidth="sm" fullWidth>
		<DialogTitle>{t('Keep as a template')}</DialogTitle>
		<DialogContent dividers>
			<Stack spacing={2} sx={{ pt: 1 }}>
				<TextField autoFocus size="small" label={t('Name of the template')} value={label} onChange={event => labelSet(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') save(); }} />
				<TemplateFolderField library={editor.library} folder={folder} onChange={folderSet} />
				<TextField size="small" label={t('What it is for')} value={description} onChange={event => descriptionSet(event.target.value)} />
				{param.objects ? <FormControlLabel control={<Checkbox checked={include} onChange={e => includeSet(e.target.checked)} />} label={t('Selected objects')} />
					: <Typography color="text.secondary" variant="body2">{t('Select objects on the canvas first to include them.')}</Typography>}
				<Stack direction="row" alignItems="center" justifyContent="space-between">
					<Typography variant="subtitle2">{t('Pages')} · {paths.length}</Typography>
					<Button size="small" onClick={() => pathsSet(paths.length === editor.pageList.length ? [] : editor.pageList.map(p => p.path))}>{paths.length === editor.pageList.length ? t('Clear selection') : t('Select all')}</Button>
				</Stack>
				<Stack sx={{ maxHeight: 225, overflow: 'auto', pl: 1.5 }}>
					{editor.pageList.map((page, index) => <FormControlLabel key={page.path} label={index + 1 + ' · ' + page.label + (page.sectionPath ? '  (' + page.sectionPath + ')' : '')}
						control={<Checkbox size="small" checked={paths.includes(page.path)} onChange={e => pathsSet(e.target.checked ? [...paths, page.path] : paths.filter(path => path !== page.path))} />} />)}
				</Stack>
				{editor.message && <Alert severity="error">{editor.message}</Alert>}
			</Stack>
		</DialogContent>
		<DialogActions>
			<Button onClick={editor.dialogClose}>{t('Cancel')}</Button>
			<Button variant="contained" disabled={!valid} onClick={save}>{t('Keep as a template')}</Button>
		</DialogActions>
	</Dialog>;
});
