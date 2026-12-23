import { buildTargets } from '../deck/slide-build.js';
import { useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Copy, FilePlus2, LayoutTemplate, MoreHorizontal, Pencil, Play, Presentation, Trash2 } from 'lucide-react';
import { timeTextDisplay } from '../slide-external.js';
import { Alert, Button, ButtonBase, DataTable, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, ListItemIcon, ListItemText, Menu, MenuItem, PageModeSwitch, pointMenuProps, TextField, Tooltip, Typography, viewModeListOf } from '../slide-kit.js';
import { SLIDE_ASPECT_LIST } from '../deck/slide-deck.js';
import { t } from '../i18n/slide-i18n.js';
import { SlideStill, slideGalleryEntryOfDeck, slideGalleryEntryOfTemplate, useSlideGallery } from '../view/SlideStill.jsx';
import { SLIDE_EXAMPLE_LIST } from './slide-example.js';
import { slideTextParse } from './SlideLibraryStore.js';
import { SlideTemplateDialog, templateSummary, useTemplateBrowser } from './SlideTemplate.jsx';
import { SlideHomeUiStore } from './SlideUiStore.js';

// Home (doc/slide-portal.md#home): the decks of the person, each a tile with its first page drawn still;
// the decks the app brings, to look at and to start from; the page templates. A click on a deck opens it, on a
// template shows it large, with what is made of it. Each section is shown as icons or as a list (SlideHomeUiStore).
const TILE_WIDTH = 248;
const TILE_HEIGHT = Math.round(TILE_WIDTH * 9 / 16);

export const SlideHome = observer(function SlideHome({ library, config, onDeckOpen, onDeckPlay, onTemplateUse }) {
	const [menu, menuSet] = useState(null);
	const [dialog, dialogSet] = useState(null);
	const [templateId, templateIdSet] = useState('');
	const [exampleMenu, exampleMenuSet] = useState(null);
	const [exampleProblem, exampleProblemSet] = useState('');
	const [ui] = useState(() => new SlideHomeUiStore());
	const deckValueOf = (deck) => { const read = slideTextParse(deck.text); return read.code === 0 ? read.data : null; };
	const targets = useMemo(() => menu ? buildTargets(deckValueOf(menu.deck)) : [], [menu?.deck.text]);
	const stamp = [...library.deckList, ...library.templateList].map(one => `${one.id}:${one.timeChanged}:${one.text.length}`).join('|');
	const entryList = useMemo(() => [
		...library.deckList.map((deck) => { const value = deckValueOf(deck); return value ? slideGalleryEntryOfDeck(deck.id, value) : null; }),
		...library.templateReadList.map(template => slideGalleryEntryOfTemplate(template.id, template.data)),
	].filter(Boolean), [stamp]); // eslint-disable-line react-hooks/exhaustive-deps
	const gallery = useSlideGallery(entryList);
	const isLocked = library.isReadOnly;
	const deckNew = (aspect) => { const id = library.deckCreate({ title: t('Untitled deck'), aspect }); if (id) onDeckOpen(id); };
	const deckCopy = (fromId) => { const id = library.deckCreate({ fromId }); if (id) onDeckOpen(id); };
	// a new deck from an example as the app brings it, whatever became of the ones listed
	const exampleNew = async (example) => {
		exampleMenuSet(null);
		exampleProblemSet('');
		try {
			const id = library.deckCreate({ fromText: await example.textGet() });
			if (id) onDeckOpen(id);
		} catch (error) {
			exampleProblemSet(String(error?.message ?? error));
		}
	};
	const lockedWhy = !isLocked ? '' : library.isAccount && library.accessGet() === 'none' ? t('Your decks are kept for your account: sign in to see them and to make new ones.') : t(library.readOnlyReason);
	const viewSwitch = (section, label) => <PageModeSwitch isIconOnly value={ui.viewBySection[section]} onChange={view => ui.viewSet(section, view)} label={label} modeList={viewModeListOf().map(mode => ({ ...mode, label: mode.value === 'icon' ? t('Icons') : t('List') }))} />;
	const keptText = library.isAccount ? t('Your decks are kept for your account, on every device you sign in on.')
		: library.isObject ? t('Your decks are kept in the files of this page, on this machine.')
			: t('Your decks are kept in this browser only.');
	const moreButton = (deck, isOwn, title, className = '') => <IconButton size="small" className={className} aria-label={t('What can be done with {name}', { name: title })} onClick={(event) => { event.stopPropagation(); const rect = event.currentTarget.getBoundingClientRect(); menuSet({ x: rect.left, y: rect.bottom, deck, isOwn }); }}><MoreHorizontal size={15} /></IconButton>;
	const nameCell = (icon, name, mark = null) => <span className="slide-row-name">{icon}<span>{name}</span>{mark}</span>;
	const deckTable = (deckList, isOwn) => (
		<DataTable rowKey={row => row.deck.id} rowList={deckList.map(deck => ({ deck, summary: library.deckSummaryGet(deck.id) }))} onRowClick={row => onDeckOpen(row.deck.id)}
			rowPropsOf={row => ({ onContextMenu: (event) => { event.preventDefault(); menuSet({ x: event.clientX, y: event.clientY, deck: row.deck, isOwn }); } })}
			columnList={[
				{ key: 'name', titleNode: t('Name'), render: row => <>{nameCell(<Presentation size={15} />, row.summary.title)}{library.keepProblem?.id === row.deck.id ? <Typography variant="caption" color="error" component="div">{library.keepProblem.message}</Typography> : null}</> },
				{ key: 'page', titleNode: t('Pages'), width: 90, isNum: true, render: row => row.summary.pageCount },
				{ key: 'aspect', titleNode: t('Shape'), width: 90, isNoWrap: true, render: row => row.summary.aspect },
				...(isOwn ? [{ key: 'time', titleNode: t('Changed'), width: 220, isNoWrap: true, render: row => (row.deck.timeChanged ? timeTextDisplay(new Date(row.deck.timeChanged)) : '') }] : []),
				{ key: 'more', title: '', width: 56, render: row => moreButton(row.deck, isOwn, row.summary.title, 'slide-row-more') },
			]} />
	);
	const deckGallery = (deckList, isOwn, section) => (deckList.length === 0 ? null : ui.viewBySection[section] === 'list' ? <div className="slide-table">{deckTable(deckList, isOwn)}</div> : <div className="slide-gallery">{deckList.map(deck => deckTile(deck, isOwn))}</div>);
	const templateDeleteButton = (template, className) => (template.isOwn && !isLocked ? <IconButton size="small" className={className} aria-label={t('Delete the template {name}', { name: template.data.label ?? '' })} title={t('Delete the template')} onClick={(event) => { event.stopPropagation(); dialogSet({ kind: 'templateDelete', id: template.id, name: template.data.label ?? template.id }); }}><Trash2 size={14} /></IconButton> : null);
	const { controls, shown } = useTemplateBrowser(library.templateReadList);
	const templateMark = template => (template.isOwn ? <em>{t('yours')}</em> : null);
	const templateShown = templateId ? library.templateReadList.find(template => template.id === templateId) : null;
	const deckTile = (deck, isOwn) => {
		const summary = library.deckSummaryGet(deck.id);
		return (
			<div key={deck.id} className="slide-tile-box">
				<ButtonBase component="div" className="slide-tile" focusRipple onClick={() => onDeckOpen(deck.id)} onContextMenu={(event) => { event.preventDefault(); menuSet({ x: event.clientX, y: event.clientY, deck, isOwn }); }}>
					<span className="slide-tile-still"><SlideStill gallery={gallery} id={deck.id} width={TILE_WIDTH} height={TILE_HEIGHT} config={config} /></span>
					<span className="slide-tile-name">{summary.title}</span>
					<span className="slide-tile-note">{t('{count} pages', { count: summary.pageCount })}{summary.aspect ? ` · ${summary.aspect}` : ''}{isOwn && deck.timeChanged ? ` · ${timeTextDisplay(new Date(deck.timeChanged))}` : ''}</span>
				</ButtonBase>
				{moreButton(deck, isOwn, summary.title, 'slide-tile-more')}
				{library.keepProblem?.id === deck.id ? <Alert severity="error" className="slide-tile-problem">{library.keepProblem.message}</Alert> : null}
			</div>
		);
	};
	return (
		<div className="slide-home">
			<section className="slide-home-section">
				<header className="slide-home-head">
					<div>
						<Typography variant="h6">{t('My decks')}</Typography>
						<Typography variant="body2" color="text.secondary">{library.isAccount && library.accessGet() === 'none' ? t('Your decks are kept for your account: sign in to see them and to make new ones.') : (library.readOnlyReason ? t(library.readOnlyReason) : keptText)}</Typography>
					</div>
					<span className="slide-home-actions">
						{SLIDE_ASPECT_LIST.slice(0, 2).map((aspect, index) => (
							<Button key={aspect.id} size="small" variant={index === 0 ? 'contained' : 'outlined'} startIcon={<FilePlus2 size={14} />} disabled={isLocked} onClick={() => deckNew(aspect.id)}>{index === 0 ? t('New deck') : t('New deck, {aspect}', { aspect: aspect.id })}</Button>
						))}
						{viewSwitch('own', t('How the decks are shown'))}
					</span>
				</header>
				{library.deckOwnList.length === 0 ? <p className="slide-home-empty">{library.isLoading ? t('Reading your decks…') : t('No deck yet. Make a new one, or start from a copy of an example below.')}</p> : null}
				{deckGallery(library.deckOwnList, true, 'own')}
			</section>
			<section className="slide-home-section">
				<header className="slide-home-head">
					<div><Typography variant="h6">{t('Examples')}</Typography><Typography variant="body2" color="text.secondary">{t('Decks that come with the app: look at one, play it, or start from a copy of it.')}</Typography></div>
					<span className="slide-home-actions">
						<Tooltip title={lockedWhy || t('A new deck of yours, as the app brings the example, whatever became of the one listed here')}><span><Button size="small" variant="outlined" startIcon={<FilePlus2 size={14} />} disabled={isLocked} onClick={event => exampleMenuSet(event.currentTarget)}>{t('New from an example')}</Button></span></Tooltip>
						{viewSwitch('example', t('How the examples are shown'))}
					</span>
				</header>
				{exampleProblem ? <Alert severity="error" onClose={() => exampleProblemSet('')}>{t('The example could not be read: {reason}', { reason: exampleProblem })}</Alert> : null}
				{library.deckExampleList.length === 0 && !library.isLoading ? <p className="slide-home-empty">{t('No example is listed here now. New from an example makes one.')}</p> : null}
				{deckGallery(library.deckExampleList, false, 'example')}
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
			{templateShown ? <SlideTemplateDialog key={templateId} library={library} config={config} template={templateShown} lockedWhy={lockedWhy} onUse={(template, deckId) => { templateIdSet(''); onTemplateUse(template, deckId); }} onClose={() => templateIdSet('')} /> : null}
			<Menu open={Boolean(exampleMenu)} anchorEl={exampleMenu} onClose={() => exampleMenuSet(null)}>
				{SLIDE_EXAMPLE_LIST.map(example => <MenuItem key={example.key} onClick={() => exampleNew(example)}><ListItemIcon><Presentation size={15} /></ListItemIcon><ListItemText>{example.title}</ListItemText></MenuItem>)}
			</Menu>
			<Menu {...pointMenuProps(menu ? { x: menu.x, y: menu.y } : null, () => menuSet(null))}>
				{menu ? [
					<MenuItem key="open" onClick={() => { menuSet(null); onDeckOpen(menu.deck.id); }}><ListItemIcon><Pencil size={15} /></ListItemIcon><ListItemText>{menu.isOwn ? t('Open in the editor') : t('Open')}</ListItemText></MenuItem>,
					...(!targets.length ? [<MenuItem key="play"  onClick={() => { menuSet(null); onDeckPlay(menu.deck.id); }}><ListItemIcon><Play size={15} /></ListItemIcon><ListItemText>{t('Play')}</ListItemText></MenuItem>] :
						targets.map(target => <MenuItem key={target.id} onClick={() => { menuSet(null); onDeckPlay(menu.deck.id, target.id); }}>
							<ListItemIcon><Play size={15}/></ListItemIcon><ListItemText>{t('Play')} · {target.label}</ListItemText>
						</MenuItem>)),
					menu.isOwn ? <MenuItem key="rename" disabled={isLocked} onClick={() => { dialogSet({ kind: 'rename', id: menu.deck.id, name: library.deckSummaryGet(menu.deck.id).title }); menuSet(null); }}><ListItemIcon><Pencil size={15} /></ListItemIcon><ListItemText>{t('Rename')}</ListItemText></MenuItem> : null,
					<MenuItem key="copy" disabled={isLocked} onClick={() => { menuSet(null); deckCopy(menu.deck.id); }}><ListItemIcon><Copy size={15} /></ListItemIcon><ListItemText>{menu.isOwn ? t('Duplicate') : t('Start from a copy of it')}</ListItemText></MenuItem>,
					menu.isOwn ? <MenuItem key="delete" disabled={isLocked} onClick={() => { dialogSet({ kind: 'deckDelete', id: menu.deck.id, name: library.deckSummaryGet(menu.deck.id).title }); menuSet(null); }}><ListItemIcon><Trash2 size={15} /></ListItemIcon><ListItemText>{t('Delete')}</ListItemText></MenuItem> : null,
				] : null}
			</Menu>
			{dialog?.kind === 'rename' ? <RenameDialog name={dialog.name} onClose={() => dialogSet(null)} onRename={(name) => { library.deckRename(dialog.id, name); dialogSet(null); }} /> : null}
			{dialog?.kind === 'deckDelete' || dialog?.kind === 'templateDelete' ? (
				<Dialog open onClose={() => dialogSet(null)} maxWidth="xs" fullWidth>
					<DialogTitle>{dialog.kind === 'deckDelete' ? t('Delete the deck {name}?', { name: dialog.name }) : t('Delete the template {name}?', { name: dialog.name })}</DialogTitle>
					<DialogContent><Typography variant="body2">{dialog.kind === 'deckDelete' ? t('The deck and every page of it are deleted. This cannot be taken back.') : t('Pages made from it stay as they are.')}</Typography></DialogContent>
					<DialogActions>
						<Button onClick={() => dialogSet(null)}>{t('Cancel')}</Button>
						<Button variant="contained" color="error" onClick={() => { if (dialog.kind === 'deckDelete') library.deckDelete(dialog.id); else library.templateDelete(dialog.id); dialogSet(null); }}>{t('Delete')}</Button>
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
			<DialogTitle>{t('Rename the deck')}</DialogTitle>
			<DialogContent sx={{ pt: '8px !important' }}><TextField autoFocus fullWidth size="small" label={t('Title of the deck')} value={text} onChange={event => textSet(event.target.value)} onFocus={event => event.target.select()} onKeyDown={(event) => { if (event.key === 'Enter' && text.trim()) onRename(text.trim()); }} /></DialogContent>
			<DialogActions><Button onClick={onClose}>{t('Cancel')}</Button><Button variant="contained" disabled={!text.trim()} onClick={() => onRename(text.trim())}>{t('Rename')}</Button></DialogActions>
		</Dialog>
	);
}
