import { useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { ArrowDown, ArrowRight, ArrowUp, Check, Download, LayoutGrid, List, Play, Save, GripVertical, ListOrdered, Plus, X } from 'lucide-react';
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, TextField, TreeView, Typography } from '../slide-kit.js';
import { SwitchSceneStill } from '../slide-external.js';
import { SlideProjectContext } from '../kind/SlideContext.js';
import { slideSwitchRegistry } from '../kind/slide-registry.js';
import { useSlideSceneStore } from '../view/slide-scene-store.js';
import { buildEntryMove, inFolder } from '../project/slide-build.js';
import { t } from '../i18n/slide-i18n.js';
import { pageCountText } from './slide-count.js';

export const ResourceDialog = observer(function ResourceDialog({ editor }) {
	const { parent, kind } = editor.dialogParam;
	const [name, setName] = useState('');
	const [include, setInclude] = useState(Boolean(parent));
	const paths = editor.pageList.filter(page => inFolder(page.path, parent)).map(page => page.path);
	const create = event => {
		event.preventDefault();
		if (!name.trim()) return;
		const made = kind === 'folder' ? editor.sectionCreate(name.trim(), { parent })
			: editor.buildCreate(name.trim(), parent, include ? paths : []);
		if (made) editor.dialogClose();
	};
	return (
		<Dialog open onClose={editor.dialogClose} maxWidth="xs" fullWidth>
			<form onSubmit={create}>
				<DialogTitle>{kind === 'folder' ? t('New folder') : t('New build target')}</DialogTitle>
				<DialogContent>
					<Typography variant="body2" color="text.secondary" sx={{ mb: 2, overflowWrap: 'anywhere' }}>{parent || t('Top level')}</Typography>
					<TextField label={t('Name')} autoFocus size="small" fullWidth value={name} onChange={event => setName(event.target.value)} />
					{kind === 'build' && <FormControlLabel sx={{ mt: 1 }} control={<Checkbox checked={include} onChange={event => setInclude(event.target.checked)} />}
						label={t('Start with all pages here ({count})', { count: paths.length })} />}
					{editor.message && <Alert severity="error">{editor.message}</Alert>}
				</DialogContent>
				<DialogActions>
					<Button onClick={editor.dialogClose}>{t('Cancel')}</Button>
					<Button type="submit" variant="contained" disabled={!name.trim()}>{t('Create')}</Button>
				</DialogActions>
			</form>
		</Dialog>
	);
});

export function BuildWarnings({ build }) {
	if (!build || (!build.deleted && !build.warnings.length)) return null;
	return (
		<Alert severity="warning" className="slide-build-warnings">
			{build.deleted > 0 && <div>{t('Deleted pages skipped in this build: {count}', { count: build.deleted })}</div>}
			{build.warnings.length > 0 && <details>
				<summary>{t('Links outside this build: {count}. They will be inactive.', { count: build.warnings.length })}</summary>
				{build.warnings.map(({ page, destination, label }) => <div key={page.path + ' ' + destination} title={destination}>{page.label} <ArrowRight size={13} /> {label}</div>)}
			</details>}
		</Alert>
	);
}

// The source list stays in document order. Only the right side changes order.
export const SlideBuild = observer(function SlideBuild({ editor, ui, config }) {
	const { target, rows, output, deleted } = editor.build;
	const [search, setSearch] = useState('');
	const ids = new Map(rows.filter(row => row.page).map(row => [row.page.path, row.entry.pageId]));
	const selected = page => ids.has(page.path);
	const entries = editor.buildEntries;
	const icons = ui.buildView === 'icon';
	const folders = new Map(editor.sectionList.map(folder => [folder.path, folder.label]));
	const breadcrumb = page => {
		let path = '';
		return page.sectionPath.split('/').filter(Boolean).map(part => {
			path += '/' + part;
			return folders.get(path) || part;
		}).join(' / ');
	};
	const matches = editor.pageList.filter(page => [page.label, page.path, breadcrumb(page)].join(' ').toLowerCase().includes(search.toLowerCase().trim()));
	const available = matches.filter(page => !selected(page));
	const remove = id => editor.buildEntriesSet(entries.filter(entry => entry.pageId !== id));
	const move = (from, to) => editor.buildEntriesSet(buildEntryMove(entries, from, to));
	let number = 0;
	const ordered = rows.map(({ page, entry }, index) => ({
		id: entry.pageId, number: page ? ++number : '–', name: page?.label || entry.label, index, page,
	}));
	const onMove = (item, { beforeId }) => {
		const rest = ordered.filter(row => row.id !== item.id);
		move(item.index, beforeId ? rest.findIndex(row => row.id === beforeId) : rest.length);
	};
	return (
		<div className="slide-build">
			<header>
				<div>
					<Typography variant="overline" color="text.secondary"><ListOrdered size={15} /> {t('Build target')}</Typography>
					<Typography variant="h5" noWrap>{target.label}</Typography>
				</div>
				<div className="slide-build-tools">
					<SaveStatus editor={editor} />
					{editor.buildDirty && <Button size="small" onClick={editor.buildReset}>{t('Reset order')}</Button>}
					<Button size="small" disabled={!editor.isDirty || !editor.isEditable} startIcon={<Save size={15} />} onClick={editor.save} title={t('Save (Ctrl/⌘ + S)')}>{t('Save')}</Button>
					<Button size="small" variant="contained" disabled={!output.sceneList.length} startIcon={<Play size={15} />} onClick={() => editor.dialogOpen('play')}>{t('Play')}</Button>
					<Button size="small" variant="outlined" disabled={!output.sceneList.length} startIcon={<Download size={15} />} onClick={() => editor.dialogOpen('export')}>{t('Export')}</Button>
					<Button size="small" onClick={() => editor.buildOpen('')}>{t('Back to page')}</Button>
				</div>
			</header>
			<BuildWarnings build={editor.build} />
			<div className="slide-build-columns">
				<section>
					<header>
						<Typography variant="subtitle2">{t('Source pages')}</Typography>
						<Button size="small" disabled={!available.length} onClick={() => editor.buildAdd(target.id, available.map(page => page.path))}>{t('Add all ({count})', { count: available.length })}</Button>
					</header>
					<TextField size="small" fullWidth label={t('Find a page or folder')} value={search} onChange={event => setSearch(event.target.value)} />
					<div className="slide-build-list">
						{matches.map(page => <button type="button" key={page.path} title={page.path} aria-pressed={selected(page)}
							onClick={() => selected(page) ? remove(ids.get(page.path)) : editor.buildAdd(target.id, [page.path])}>
							{selected(page) ? <Check size={16} /> : <Plus size={16} />}
							<span>{page.label}<small>{breadcrumb(page) || t('Top level')}</small></span>
						</button>)}
						{!matches.length && <Typography color="text.secondary" variant="body2">{t('No matching pages')}</Typography>}
					</div>
				</section>
				<section>
					<header>
						<Typography variant="subtitle2">{t('Output order')} · {pageCountText(output.sceneList.length)}</Typography>
						{deleted > 0 && <Button size="small" onClick={() => editor.buildEntriesSet(entries.filter((_, i) => rows[i].page))}>{t('Clear deleted')}</Button>}
						<div className="slide-build-tools">
							{icons && <input className="slide-size" type="range" aria-label={t('Thumbnail size')} title={t('Thumbnail size')} min="130" max="370" step="10" value={ui.buildSize} onChange={e => ui.buildSizeSet(Number(e.target.value))} />}
							<IconButton size="small" aria-label={t('Thumbnail view')} title={t('Thumbnail view')} aria-pressed={icons} onClick={() => ui.buildViewSet('icon')}><LayoutGrid size={17} /></IconButton>
							<IconButton size="small" aria-label={t('List view')} title={t('List view')} aria-pressed={!icons} onClick={() => ui.buildViewSet('list')}><List size={17} /></IconButton>
						</div>
					</header>
					<Typography variant="body2" color="text.secondary">{t('Drag to reorder. Open a page to edit the original.')}</Typography>
					{icons && ordered.length ? <BuildGrid editor={editor} ordered={ordered} move={move} remove={remove} config={config} width={ui.buildSize} /> :
					<TreeView itemList={ordered} onMove={onMove} rowHeight={40} label={t('Output order')} empty={t('Add pages to this target.')}
						titleOf={item => item.page?.path} isDimmedOf={item => !item.page}
						onOpen={item => { if (item.page) editor.pageOpen(item.page.path); }}
						iconOf={item => <span className="slide-build-index"><GripVertical size={14} />{item.number}</span>}
						noteOf={item => item.page ? breadcrumb(item.page) : t('Deleted')}
						actionOf={item => <>
							<IconButton size="small" title={t('Move up')} aria-label={t('Move up')} disabled={!item.index} onClick={() => move(item.index, item.index - 1)}><ArrowUp size={15} /></IconButton>
							<IconButton size="small" title={t('Move down')} aria-label={t('Move down')} disabled={item.index === rows.length - 1} onClick={() => move(item.index, item.index + 1)}><ArrowDown size={15} /></IconButton>
							<IconButton size="small" title={t('Remove from target')} aria-label={t('Remove from target')} onClick={() => remove(item.id)}><X size={15} /></IconButton>
						</>} sx={{ minHeight: 0, overflow: 'auto', flex: 1 }} />}
				</section>
			</div>
		</div>
	);
});

// The store of measured pages survives changes of order. Only the project context
// used for numbering and links follows the output, independent of the source.
const BuildGrid = observer(function BuildGrid({ editor, ordered, move, remove, width, config }) {
	const { store, message } = useSlideSceneStore(editor.value, editor.text);
	const [drag, setDrag] = useState(null);
	const [over, setOver] = useState(null);
	const end = () => { setDrag(null); setOver(null); };
	const grid = useRef(null);
	const [space, setSpace] = useState(0);
	useEffect(() => {
		if (!grid.current) return;
		const resize = new ResizeObserver(([entry]) => setSpace(entry.contentRect.width));
		resize.observe(grid.current);
		return () => resize.disconnect();
	}, [message]);
	const size = space ? Math.min(width, Math.floor(space)) : width;
	const height = Math.round(size / editor.info.ratio);
	if (message) return <Alert severity="error">{message}</Alert>;
	return <div ref={grid} className="slide-build-grid" style={{ '--tile': size + 'px' }} role="list" aria-label={t('Output order')}>
		{ordered.map(({ id, index, number, name, page }) => <div key={id} className="slide-build-tile" role="listitem"
			draggable data-drop={over === index && drag !== index ? (drag < index ? 'after' : 'before') : undefined}
			onDragStart={event => {
				event.dataTransfer.setData('text/plain', id);
				event.dataTransfer.effectAllowed = 'move';
				setDrag(index);
			}}
			onDragOver={event => {
				if (drag === null) return;
				event.preventDefault();
				event.dataTransfer.dropEffect = 'move';
				setOver(index);
			}}
			onDrop={event => {
				if (drag === null) return;
				event.preventDefault();
				move(drag, index);
				end();
			}} onDragEnd={end}>
			<button type="button" className="slide-build-open" disabled={!page} title={page?.path} aria-label={name} onClick={() => editor.pageOpen(page.path)}>
				<span className="slide-thumb" style={{ aspectRatio: size / height }}>
					{page && store ? <BuildStill editor={editor} path={page.path} store={store} config={config} width={size} height={height} /> : !page && t('Deleted')}
				</span>
				<span className="slide-thumb-title"><b>{number}</b><span>{name}</span></span>
			</button>
			<div className="slide-thumb-actions">
				<IconButton size="small" title={t('Move up')} aria-label={t('Move up')} disabled={index === 0} onClick={() => move(index, index - 1)}><ArrowUp size={15}/></IconButton>
				<IconButton size="small" title={t('Move down')} aria-label={t('Move down')} disabled={index === ordered.length-1} onClick={() => move(index, index + 1)}><ArrowDown size={15}/></IconButton>
				<IconButton size="small" title={t('Remove from target')} aria-label={t('Remove from target')} onClick={() => remove(id)}><X size={15}/></IconButton>
			</div>
		</div>)}
	</div>;
});

const BuildStill = observer(function BuildStill({ editor, path, store, config, width, height }) {
	const root = useRef(null);
	const [visible, setVisible] = useState(false);
	const context = useMemo(() => ({ isOwnProject: true, valueGet: () => editor.build?.output, pathGet: () => path }), [editor, path]);
	useEffect(() => {
		const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: '220px' });
		observer.observe(root.current);
		return () => observer.disconnect();
	}, []);
	return <span ref={root} className="slide-thumb-art" inert aria-hidden>
		{visible && <SlideProjectContext.Provider value={context}>
			<SwitchSceneStill store={store} path={path} width={width} height={height} config={config} registry={slideSwitchRegistry} />
		</SlideProjectContext.Provider>}
	</span>;
});

export const SaveStatus = observer(function SaveStatus({ editor }) {
	const status = editor.saveFailed ? t('Save failed') : editor.isDirty ? t('Unsaved changes') : editor.isSaving ? t('Saving…') : t('Saved');
	return <span role="status" className={'slide-editor-dirty' + (editor.isDirty ? ' is-dirty' : '')}
		title={editor.saveFailed ? editor.saveError : ''}>{status}</span>;
});
