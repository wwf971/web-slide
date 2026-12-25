import { buildTargets } from '../project/slide-build.js';
import { useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Copy, FilePlus2, LayoutTemplate, MoreHorizontal, Pencil, Play, Presentation, Trash2 } from 'lucide-react';
import { timeTextDisplay } from '../slide-external.js';
import { Alert, Button, ButtonBase, DataTable, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, ListItemIcon, ListItemText, Menu, MenuItem, PageModeSwitch, pointMenuProps, TextField, Tooltip, Typography, viewModeListOf } from '../slide-kit.js';
import { SLIDE_ASPECT_LIST } from '../project/slide-project.js';
import { t } from '../i18n/slide-i18n.js';
import { pageCountText } from './slide-count.js';
import { SlideStill, slideGalleryEntryOfProject, slideGalleryEntryOfTemplate, useSlideGallery } from '../view/SlideStill.jsx';
import { SLIDE_EXAMPLE_LIST } from './slide-example.js';
import { slideTextParse } from './SlideLibraryStore.js';
import { SlideTemplateDialog, templateSummary, useTemplateBrowser } from './SlideTemplate.jsx';
import { SlideHomeUiStore } from './SlideUiStore.js';

// Home (doc/slide-portal.md#home): the projects of the person, each a tile with its first page drawn still;
// the projects the app brings, to look at and to start from; the page templates. A click on a project opens it, on a
// template shows it large, with what is made of it. Each section is shown as icons or as a list (SlideHomeUiStore).
const TILE_WIDTH = 248;
const TILE_HEIGHT = Math.round(TILE_WIDTH * 9 / 16);

export const SlideHome = observer(function SlideHome({ library, config, onProjectOpen, onProjectPlay, onTemplateUse }) {
	const [menu, menuSet] = useState(null);
	const [dialog, dialogSet] = useState(null);
	const [templateId, templateIdSet] = useState('');
	const [exampleMenu, exampleMenuSet] = useState(null);
	const [exampleProblem, exampleProblemSet] = useState('');
	const [ui] = useState(() => new SlideHomeUiStore());
	const projectValueOf = (project) => { const read = slideTextParse(project.text); return read.code === 0 ? read.data : null; };
	const targets = useMemo(() => menu ? buildTargets(projectValueOf(menu.project)) : [], [menu?.project.text]);
	const stamp = [...library.projectList, ...library.templateList].map(one => `${one.id}:${one.timeChanged}:${one.text.length}`).join('|');
	const entryList = useMemo(() => [
		...library.projectList.map((project) => { const value = projectValueOf(project); return value ? slideGalleryEntryOfProject(project.id, value) : null; }),
		...library.templateReadList.map(template => slideGalleryEntryOfTemplate(template.id, template.data)),
	].filter(Boolean), [stamp]); // eslint-disable-line react-hooks/exhaustive-deps
	const gallery = useSlideGallery(entryList);
	const isLocked = library.isReadOnly;
	const projectNew = (aspect) => { const id = library.projectCreate({ title: t('Untitled project'), aspect }); if (id) onProjectOpen(id); };
	const projectCopy = (fromId) => { const id = library.projectCreate({ fromId }); if (id) onProjectOpen(id); };
	// a new project from an example as the app brings it, whatever became of the ones listed
	const exampleNew = async (example) => {
		exampleMenuSet(null);
		exampleProblemSet('');
		try {
			const id = library.projectCreate({ fromText: await example.textGet() });
			if (id) onProjectOpen(id);
		} catch (error) {
			exampleProblemSet(String(error?.message ?? error));
		}
	};
	const lockedWhy = !isLocked ? '' : library.isAccount && library.accessGet() === 'none' ? t('Sign in to view and create projects.') : t(library.readOnlyReason);
	const viewSwitch = (section, label) => <PageModeSwitch isIconOnly value={ui.viewBySection[section]} onChange={view => ui.viewSet(section, view)} label={label} modeList={viewModeListOf().map(mode => ({ ...mode, label: mode.value === 'icon' ? t('Icons') : t('List') }))} />;
	const keptText = library.isAccount ? t('Your projects are available on any device where you sign in.')
		: library.isObject ? t('Your projects are saved on this computer.')
			: t('Your projects are saved in this browser only.');
	const moreButton = (project, isOwn, title, className = '') => <IconButton size="small" className={className} aria-label={t('What can be done with {name}', { name: title })} onClick={(event) => { event.stopPropagation(); const rect = event.currentTarget.getBoundingClientRect(); menuSet({ x: rect.left, y: rect.bottom, project, isOwn }); }}><MoreHorizontal size={15} /></IconButton>;
	const nameCell = (icon, name, mark = null) => <span className="slide-row-name">{icon}<span>{name}</span>{mark}</span>;
	const projectTable = (projectList, isOwn) => (
		<DataTable rowKey={row => row.project.id} rowList={projectList.map(project => ({ project, summary: library.projectSummaryGet(project.id) }))} onRowClick={row => onProjectOpen(row.project.id)}
			rowPropsOf={row => ({ onContextMenu: (event) => { event.preventDefault(); menuSet({ x: event.clientX, y: event.clientY, project: row.project, isOwn }); } })}
			columnList={[
				{ key: 'name', titleNode: t('Name'), render: row => <>{nameCell(<Presentation size={15} />, row.summary.title)}{library.keepProblem?.id === row.project.id ? <Typography variant="caption" color="error" component="div">{library.keepProblem.message}</Typography> : null}</> },
				{ key: 'page', titleNode: t('Pages'), width: 90, isNum: true, render: row => row.summary.pageCount },
				{ key: 'aspect', titleNode: t('Shape'), width: 90, isNoWrap: true, render: row => row.summary.aspect },
				...(isOwn ? [{ key: 'time', titleNode: t('Changed'), width: 220, isNoWrap: true, render: row => (row.project.timeChanged ? timeTextDisplay(new Date(row.project.timeChanged)) : '') }] : []),
				{ key: 'more', title: '', width: 56, render: row => moreButton(row.project, isOwn, row.summary.title, 'slide-row-more') },
			]} />
	);
	const projectGallery = (projectList, isOwn, section) => (projectList.length === 0 ? null : ui.viewBySection[section] === 'list' ? <div className="slide-table">{projectTable(projectList, isOwn)}</div> : <div className="slide-gallery">{projectList.map(project => projectTile(project, isOwn))}</div>);
	const templateDeleteButton = (template, className) => (template.isOwn && !isLocked ? <IconButton size="small" className={className} aria-label={t('Delete the template {name}', { name: template.data.label ?? '' })} title={t('Delete the template')} onClick={(event) => { event.stopPropagation(); dialogSet({ kind: 'templateDelete', id: template.id, name: template.data.label ?? template.id }); }}><Trash2 size={14} /></IconButton> : null);
	const { controls, shown } = useTemplateBrowser(library.templateReadList);
	const templateMark = template => (template.isOwn ? <em>{t('yours')}</em> : null);
	const templateShown = templateId ? library.templateReadList.find(template => template.id === templateId) : null;
	const projectTile = (project, isOwn) => {
		const summary = library.projectSummaryGet(project.id);
		return (
			<div key={project.id} className="slide-tile-box">
				<ButtonBase component="div" className="slide-tile" focusRipple onClick={() => onProjectOpen(project.id)} onContextMenu={(event) => { event.preventDefault(); menuSet({ x: event.clientX, y: event.clientY, project, isOwn }); }}>
					<span className="slide-tile-still"><SlideStill gallery={gallery} id={project.id} width={TILE_WIDTH} height={TILE_HEIGHT} config={config} /></span>
					<span className="slide-tile-name">{summary.title}</span>
					<span className="slide-tile-note">{pageCountText(summary.pageCount)}{summary.aspect ? ` · ${summary.aspect}` : ''}{isOwn && project.timeChanged ? ` · ${timeTextDisplay(new Date(project.timeChanged))}` : ''}</span>
				</ButtonBase>
				{moreButton(project, isOwn, summary.title, 'slide-tile-more')}
				{library.keepProblem?.id === project.id ? <Alert severity="error" className="slide-tile-problem">{library.keepProblem.message}</Alert> : null}
			</div>
		);
	};
	return (
		<div className="slide-home">
			<section className="slide-home-section">
				<header className="slide-home-head">
					<div>
						<Typography variant="h6">{t('My projects')}</Typography>
						<Typography variant="body2" color="text.secondary">{library.isAccount && library.accessGet() === 'none' ? t('Sign in to view and create projects.') : (library.readOnlyReason ? t(library.readOnlyReason) : keptText)}</Typography>
					</div>
					<span className="slide-home-actions">
						{SLIDE_ASPECT_LIST.slice(0, 2).map((aspect, index) => (
							<Button key={aspect.id} size="small" variant={index === 0 ? 'contained' : 'outlined'} startIcon={<FilePlus2 size={14} />} disabled={isLocked} onClick={() => projectNew(aspect.id)}>{index === 0 ? t('New project') : t('New project, {aspect}', { aspect: aspect.id })}</Button>
						))}
						{viewSwitch('own', t('Project view'))}
					</span>
				</header>
				{library.folderError ? <Alert severity="error">{library.folderError}</Alert> : library.projectOwnList.length === 0 ? <p className="slide-home-empty">{library.isLoading || library.isReadingFolders ? t('Reading your projects…') : t('Create a project or copy an example below.')}</p> : null}
				{projectGallery(library.projectOwnList, true, 'own')}
			</section>
			<section className="slide-home-section">
				<header className="slide-home-head">
					<div><Typography variant="h6">{t('Examples')}</Typography><Typography variant="body2" color="text.secondary">{t('Preview an example or copy it to start a project.')}</Typography></div>
					<span className="slide-home-actions">
						<Tooltip title={lockedWhy || t('Start a new project from the original example')}><span><Button size="small" variant="outlined" startIcon={<FilePlus2 size={14} />} disabled={isLocked} onClick={event => exampleMenuSet(event.currentTarget)}>{t('New from an example')}</Button></span></Tooltip>
						{viewSwitch('example', t('How the examples are shown'))}
					</span>
				</header>
				{exampleProblem ? <Alert severity="error" onClose={() => exampleProblemSet('')}>{t('The example could not be read: {reason}', { reason: exampleProblem })}</Alert> : null}
				{library.projectExampleList.length === 0 && !library.isLoading ? <p className="slide-home-empty">{t('No example is listed here now. New from an example makes one.')}</p> : null}
				{projectGallery(library.projectExampleList, false, 'example')}
			</section>
			<section className="slide-home-section">
				<header className="slide-home-head">
					<div><Typography variant="h6">{t('Templates')}</Typography><Typography variant="body2" color="text.secondary">{t('Reuse pages and objects as independent copies.')}</Typography></div>
					<span className="slide-home-actions">{viewSwitch('template', t('Template view'))}</span>
				</header>
				{controls}
				{ui.viewBySection.template === 'list' ? (
					<div className="slide-table">
						<DataTable rowKey={template => template.id} rowList={shown} onRowClick={template => templateIdSet(template.id)} columnList={[
							{ key: 'name', titleNode: t('Name'), width: 260, render: template => nameCell(<LayoutTemplate size={15} />, template.data.label || template.id, templateMark(template)) },
							{ key: 'description', titleNode: t('What it is for'), render: template => templateSummary(template.data) },
							{ key: 'aspect', titleNode: t('Shape'), width: 90, isNoWrap: true, render: template => template.data.aspect ?? '' },
							{ key: 'more', title: '', width: 56, render: template => templateDeleteButton(template, 'slide-row-more') },
						]} />
					</div>
				) : (
					<div className="slide-gallery">
						{shown.map(template => (
							<div key={template.id} className="slide-tile-box">
								<ButtonBase component="div" className="slide-tile" focusRipple onClick={() => templateIdSet(template.id)}>
									<span className="slide-tile-still"><SlideStill gallery={gallery} id={template.id} width={TILE_WIDTH} height={TILE_HEIGHT} config={config} /></span>
									<span className="slide-tile-name">{template.data.label || template.id}{templateMark(template)}</span>
									<span className="slide-tile-note" title={template.data.description}>{templateSummary(template.data)}</span>
								</ButtonBase>
								{templateDeleteButton(template, 'slide-tile-more')}
							</div>
						))}
					</div>
				)}
			</section>
			{templateShown ? <SlideTemplateDialog key={templateId} library={library} config={config} template={templateShown} lockedWhy={lockedWhy} onUse={(template, projectId) => { templateIdSet(''); onTemplateUse(template, projectId); }} onClose={() => templateIdSet('')} /> : null}
			<Menu open={Boolean(exampleMenu)} anchorEl={exampleMenu} onClose={() => exampleMenuSet(null)}>
				{SLIDE_EXAMPLE_LIST.map(example => <MenuItem key={example.key} onClick={() => exampleNew(example)}><ListItemIcon><Presentation size={15} /></ListItemIcon><ListItemText>{example.title}</ListItemText></MenuItem>)}
			</Menu>
			<Menu {...pointMenuProps(menu ? { x: menu.x, y: menu.y } : null, () => menuSet(null))}>
				{menu ? [
					<MenuItem key="open" onClick={() => { menuSet(null); onProjectOpen(menu.project.id); }}><ListItemIcon><Pencil size={15} /></ListItemIcon><ListItemText>{menu.isOwn ? t('Open in the editor') : t('Open')}</ListItemText></MenuItem>,
					...(!targets.length ? [<MenuItem key="play"  onClick={() => { menuSet(null); onProjectPlay(menu.project.id); }}><ListItemIcon><Play size={15} /></ListItemIcon><ListItemText>{t('Play')}</ListItemText></MenuItem>] :
						targets.map(target => <MenuItem key={target.id} onClick={() => { menuSet(null); onProjectPlay(menu.project.id, target.id); }}>
							<ListItemIcon><Play size={15}/></ListItemIcon><ListItemText>{t('Play')} · {target.label}</ListItemText>
						</MenuItem>)),
					menu.isOwn ? <MenuItem key="rename" disabled={isLocked} onClick={() => { dialogSet({ kind: 'rename', id: menu.project.id, name: library.projectSummaryGet(menu.project.id).title }); menuSet(null); }}><ListItemIcon><Pencil size={15} /></ListItemIcon><ListItemText>{t('Rename')}</ListItemText></MenuItem> : null,
					<MenuItem key="copy" disabled={isLocked} onClick={() => { menuSet(null); projectCopy(menu.project.id); }}><ListItemIcon><Copy size={15} /></ListItemIcon><ListItemText>{menu.isOwn ? t('Duplicate') : t('Start from a copy of it')}</ListItemText></MenuItem>,
					menu.isOwn ? <MenuItem key="delete" disabled={isLocked} onClick={() => { dialogSet({ kind: 'projectDelete', id: menu.project.id, name: library.projectSummaryGet(menu.project.id).title }); menuSet(null); }}><ListItemIcon><Trash2 size={15} /></ListItemIcon><ListItemText>{t('Delete')}</ListItemText></MenuItem> : null,
				] : null}
			</Menu>
			{dialog?.kind === 'rename' ? <RenameDialog name={dialog.name} onClose={() => dialogSet(null)} onRename={(name) => { library.projectRename(dialog.id, name); dialogSet(null); }} /> : null}
			{dialog?.kind === 'projectDelete' || dialog?.kind === 'templateDelete' ? (
				<Dialog open onClose={() => dialogSet(null)} maxWidth="xs" fullWidth>
					<DialogTitle>{dialog.kind === 'projectDelete' ? t('Delete the project {name}?', { name: dialog.name }) : t('Delete the template {name}?', { name: dialog.name })}</DialogTitle>
					<DialogContent><Typography variant="body2">{dialog.kind === 'projectDelete' ? t('This deletes the project and all its pages. You cannot undo this action.') : t('Pages made from it stay as they are.')}</Typography></DialogContent>
					<DialogActions>
						<Button onClick={() => dialogSet(null)}>{t('Cancel')}</Button>
						<Button variant="contained" color="error" onClick={() => { if (dialog.kind === 'projectDelete') library.projectDelete(dialog.id); else library.templateDelete(dialog.id); dialogSet(null); }}>{t('Delete')}</Button>
					</DialogActions>
				</Dialog>
			) : null}
		</div>
	);
});

function RenameDialog({ name, onClose, onRename }) {
	const [text, textSet] = useState(name);
	return (
		<Dialog open onClose={onClose} maxWidth="xs" fullWidth>
			<DialogTitle>{t('Rename project')}</DialogTitle>
			<DialogContent sx={{ pt: '8px !important' }}><TextField autoFocus fullWidth size="small" label={t('Project title')} value={text} onChange={event => textSet(event.target.value)} onFocus={event => event.target.select()} onKeyDown={(event) => { if (event.key === 'Enter' && text.trim()) onRename(text.trim()); }} /></DialogContent>
			<DialogActions><Button onClick={onClose}>{t('Cancel')}</Button><Button variant="contained" disabled={!text.trim()} onClick={() => onRename(text.trim())}>{t('Rename')}</Button></DialogActions>
		</Dialog>
	);
}
