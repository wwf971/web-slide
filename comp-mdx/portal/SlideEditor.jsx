import { LinkButton, LinkDialog, linkDialogOpen } from './SlideLink.jsx';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { runInAction, untracked } from 'mobx';
import { ArrowLeft, Download, Play, Redo2, Save, Undo2 } from 'lucide-react';
import { DiagramERView, DiagramVisualEdit, DocEditBlockFloatContext, SwitchSceneNameContext, sceneKeyOf } from '../slide-external.js';
import { Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, PanelSplit, TextField, Tooltip, Typography } from '../slide-kit.js';
import { pictureChoose } from './slide-picture.js';
import { slideClipboardBind } from './slide-clipboard.js';
import { slideIconBuild } from '../project/slide-icon.js';
import { SlideProjectContext } from '../kind/SlideContext.js';
import { slideSwitchRegistry } from '../kind/slide-registry.js';
import { SlideExport } from '../view/SlideExport.jsx';
import { SlidePlay } from '../view/SlidePlay.jsx';
import { t } from '../i18n/slide-i18n.js';
import { SLIDE_PANEL_TAB_OWN, SlidePanel } from './SlidePanel.jsx';
import { SlideTemplateGallery, TemplateSaveDialog } from './SlideTemplate.jsx';
import { ResourceDialog, SaveStatus, SlideBuild } from './SlideBuild.jsx';
import { SlideTree } from './SlideTree.jsx';
import { SlideEditorUiStore } from './SlideUiStore.js';

// The editor of a project (doc/slide-portal.md#the-editor): a bar, and under it three columns, as an editor of
// drawings has them:
//
//   [← Projects]  the name of the project   unsaved · undo redo · Save            Play  Export  (the host's)
//   ┌ resource tree ──┬ the page on the canvas ───────────────────┬ edit panel ────────────┐
//   │ sections        │ the visual editor of the card diagram     │ Selection | Page | Project │
//   │   pages         │ framework, on the diagram of one page:    │ the properties of what  │
//   │     states      │ its tools, its cards typed where they     │ is selected, of the     │
//   │                 │ stand, its own undo                       │ page, of the project       │
//   └─────────────────┴───────────────────────────────────────────┴────────────────────────┘
//
// What is on the canvas is one page; the session (SlideEditorStore.session) keeps the whole project, and its
// history takes back whatever was done on any page.
//
// **Each part reads what it shows, and nothing more** (doc/slide-portal.md#what-a-change-draws): the bar reads
// whether the project has changes and what undo takes back; the canvas reads which page is on it; the tree, the
// panel and the dialogs read their own. SlideEditor itself reads only what lays the three columns out, so a
// change on the canvas draws the thing changed, its properties and the state of the bar, and not the editor.

// a picture of the person's own put on the page: read from a file, kept in the project itself (a data url),
// so the project needs nothing else wherever it goes
function pictureActionBuild() {
	return {
		id: 'slide-picture', label: t('Picture from a file…'), description: t('SVG maps and other pictures are embedded in the project'), keywordList: ['image', 'picture', 'photo', 'file', 'svg', 'map'], targetKindList: ['canvas'],
		start: ({ position, editor }) => {
			pictureChoose((data, image) => {
				const width = Math.min(480, image.naturalWidth || 480);
				const height = Math.round(width * ((image.naturalHeight || 320) / (image.naturalWidth || 480)));
				const idTaken = new Set(editor.store.nodes.map(node => node.id));
				let number = 1;
				while (idTaken.has(`picture-${number}`)) number += 1;
				const node = { id: `picture-${number}`, renderer: { type: 'card-image' }, position: { x: Math.round(position?.x ?? 0), y: Math.round(position?.y ?? 0) }, size: { width, height }, data, handles: [] };
				editor.change(() => editor.store.changeApply((documentNext) => {
					if (!documentNext.has('nodes')) documentNext.set('nodes', documentNext.createNode([]));
					documentNext.addIn(['nodes'], documentNext.createNode(node));
				}));
				if (editor.store.nodeGet(node.id)) editor.select(node.id);
				// the keys (Save, Undo) are the canvas's again after the file picker of the browser
				editor.focusRoot?.();
			});
		},
	};
}

function iconActionBuild(kind, label) {
	return {
		id: `slide-icon-${kind}`, label, description: t('Insert a group of editable shapes'),
		keywordList: ['icon', kind, ...(kind === 'agent' ? ['robot', 'ai'] : [])], targetKindList: ['canvas'],
		start: ({ position, editor }) => editor.change(() => {
			const nodes = slideIconBuild(kind, label, Math.round(position.x) - 100, Math.round(position.y) - 92, editor.store.nodes);
			const changed = editor.store.changeApply(documentNext => {
				if (!documentNext.has('nodes')) documentNext.set('nodes', documentNext.createNode([]));
				for (const node of nodes) documentNext.addIn(['nodes'], documentNext.createNode(node));
			});
			if (changed) editor.select(nodes[0].id);
		}),
	};
}

export const SlideEditor = observer(function SlideEditor({ editor, config, onBack, barEnd = null, end = null }) {
	const [ui] = useState(() => new SlideEditorUiStore());
	const session = editor.session;
	const root = useRef(null);
	const [floatSlot, floatSlotSet] = useState(null);
	// the edit card stands in the edit panel here, never beside what is selected: a tab of this host makes
	// the panel of the session one that docks (its own tab draws nothing: the panel is drawn by SlidePanel)
	useLayoutEffect(() => {
		const dispose = session.panel.tabRegister({ id: SLIDE_PANEL_TAB_OWN, label: 'Slide', rank: -1, Body: () => null });
		runInAction(() => { session.panel.cardPlace = 'dock'; session.panel.isCollapsed = false; });
		return dispose;
	}, [session]);
	// read when a key is pressed, never while drawing
	const keyDown = (event) => {
		// The canvas owns its pending steps. Once it has none, the same shortcut
		// reaches the project history (including a template inserted across pages).
		const key = event.key.toLowerCase();
		if (key === 'k' && (event.ctrlKey || event.metaKey) && !editor.dialog && !editor.build && !event.target.closest('input,textarea,[contenteditable=true]')) {
			event.preventDefault();
			event.stopPropagation();
			linkDialogOpen(editor);
			return;
		}
		if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || key === 'y')
			&& !editor.dialog && !event.target.closest('input,textarea,[contenteditable=true],[role=textbox]')) {
			const redo = event.shiftKey || key === 'y';
			const history = session.panel.card?.editor?.store.history;
			if (redo ? !history?.isRedoAvailable && editor.canRedo : !history?.isUndoAvailable && editor.canUndo) {
				event.preventDefault();
				event.stopPropagation();
				if (redo) editor.redo(); else editor.undo();
				requestAnimationFrame(() => session.panel.card?.editor?.focusRoot?.());
				return;
			}
		}
		if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') { event.preventDefault(); event.stopPropagation(); editor.save(); }
	};
	if (!editor.isReadable || !session.target) return <div className="slide-editor"><Alert severity="error" action={<Button onClick={onBack}>{t('Back')}</Button>}>{t('This project cannot be edited: {reason}', { reason: session.message || t('it does not read') })}</Alert></div>;
	// a build target open stands where the canvas and the edit panel are
	const build = editor.build;
	return (
		<div ref={root} className="slide-editor" onKeyDownCapture={keyDown}>
			<SlideClipboard editor={editor} rootRef={root} />
			<SlideEditorBar editor={editor} onBack={onBack} floatSlotSet={floatSlotSet} barEnd={barEnd} />
			<SlideSaveAlert editor={editor} />
			<div className="slide-editor-body">
				<PanelSplit direction="row" sizeOf="first" size={ui.treeWidth} onSizeChange={ui.treeWidthSet} sizeMin={170} sizeMax={460} sizeDefault={248} label={t('Width of the resource tree')}
					first={<nav className="slide-editor-tree" aria-label={t('Resource tree')}><SlideTree editor={editor} ui={ui} /></nav>}
					second={build ? <SlideBuild key={build.target.id} editor={editor} ui={ui} config={config} /> : (
						<PanelSplit direction="row" sizeOf="second" size={ui.panelWidth} onSizeChange={ui.panelWidthSet} sizeMin={250} sizeMax={560} sizeDefault={320} otherMin={320} label={t('Width of the edit panel')}
							first={<SlideCanvas editor={editor} config={config} floatSlot={floatSlot} />} second={<SlidePanel editor={editor} ui={ui} />} sx={{ flex: 1, minWidth: 0 }} />
					)}
					sx={{ flex: 1, minWidth: 0, minHeight: 0 }} />
				{end}
			</div>
			<SlideEditorDialogs editor={editor} config={config} />
		</div>
	);
});

// copying and pasting pages and objects, while a page is on the canvas
const SlideClipboard = observer(function SlideClipboard({ editor, rootRef }) {
	const isOn = editor.isReadable && editor.hasPage && !editor.hasBuildOpen;
	useEffect(() => (isOn ? slideClipboardBind(editor, rootRef.current) : undefined), [editor, isOn, rootRef]);
	return null;
});

// The bar: back, the name of the project, its state, the two histories, Save, the bar of the canvas, and what
// is done with the whole project
const SlideEditorBar = observer(function SlideEditorBar({ editor, onBack, floatSlotSet, barEnd }) {
	const session = editor.session;
	const isEditable = editor.isEditable;
	const isBuild = editor.hasBuildOpen;
	return (
		<header className="slide-editor-bar">
			<Tooltip title={t('Back to projects')}><IconButton size="small" aria-label={t('Back to projects')} onClick={onBack}><ArrowLeft size={17} /></IconButton></Tooltip>
			<ProjectTitle editor={editor} />
			{!isBuild && (editor.readOnlyReason ? <Chip size="small" label={t('Read only')} title={t(editor.readOnlyReason)} /> : <SaveStatus editor={editor} />)}
			<Tooltip title={session.undoLabel ? t('Undo: {what}', { what: session.undoLabel }) : t('Undo')}><span><IconButton size="small" aria-label={t('Undo')} disabled={!isEditable || !editor.canUndo} onClick={editor.undo}><Undo2 size={16} /></IconButton></span></Tooltip>
			<Tooltip title={session.redoLabel ? t('Redo: {what}', { what: session.redoLabel }) : t('Redo')}><span><IconButton size="small" aria-label={t('Redo')} disabled={!isEditable || !editor.canRedo} onClick={editor.redo}><Redo2 size={16} /></IconButton></span></Tooltip>
			{!isBuild && <Button size="small" variant={editor.isDirty ? 'contained' : 'outlined'} startIcon={<Save size={14} />} disabled={!isEditable || !editor.isDirty} onClick={editor.save} title={t('Save (Ctrl/⌘ + S)')}>{t('Save')}</Button>}
			{/* the bar of the canvas (what is on it, its own undo, Add, Arrange) stands here, taking no room over the page */}
			<span ref={floatSlotSet} className="slide-editor-float" />
			<span className="slide-editor-space" />
			{editor.message ? <Typography variant="body2" color="error" className="slide-editor-message" role="alert">{editor.message}</Typography> : null}
			{!isBuild && <LinkButton editor={editor} />}
			{!isBuild && <Button size="small" disabled={!isEditable} onClick={() => { editor.messageSet(''); editor.dialogOpen('template'); }}>{t('Templates')}</Button>}
			{!isBuild && !editor.hasBuildTarget && <>
				<Button size="small" startIcon={<Play size={14} />} onClick={() => editor.dialogOpen('play')}>{t('Play')}</Button>
				<Button size="small" startIcon={<Download size={14} />} onClick={() => editor.dialogOpen('export')}>{t('Export')}</Button>
			</>}
			{barEnd}
		</header>
	);
});

const SlideSaveAlert = observer(function SlideSaveAlert({ editor }) {
	return editor.saveFailed ? <Alert severity="error" action={<Button onClick={editor.save}>{t('Retry save')}</Button>}>{t('Save failed')} · {editor.saveError}</Alert> : null;
});

// The page on the canvas: the visual editor of the framework on the diagram of ONE page. It is drawn again
// when another page opens (session.editToken) or the project becomes changeable or not, and never for a change
// made on it: what it is given (its config, its handlers, the text it opens on) keeps one identity meanwhile,
// since the framework draws every card again when it is given another config.
const SlideCanvas = observer(function SlideCanvas({ editor, config, floatSlot }) {
	const session = editor.session;
	// the names the cards of the page call the other pages by, read while they draw
	const [sceneNames] = useState(() => ({ labelGet: path => session.treeModel.itemGet(sceneKeyOf(path))?.label ?? '' }));
	const [projectContext] = useState(() => ({ valueGet: () => editor.value, pathGet: () => editor.pagePath }));
	const createActionList = useMemo(() => [
		{ id: 'slide-template', label: t('Insert template'), targetKindList: ['canvas'], keywordList: ['template'],
			start: ({ position }) => editor.dialogOpen('template', { position }) },
		{ id: 'slide-save-template', label: t('Keep as a template'), targetKindList: ['node', 'line', 'selection'], keywordList: ['template'],
			start: ({ editor: canvas }) => {
				const objects = editor.selectionSnapshot(canvas);
				if (objects) editor.dialogOpen('templateSave', { objects });
				else editor.messageSet(t('Select objects on the canvas first to include them.'));
			} },
		{ id: 'slide-link', label: t('Edit link'), targetKindList: ['node', 'line', 'selection'], keywordList: ['link', 'url'],
			start: ({ editor: canvas }) => linkDialogOpen(editor, canvas) },
		{ id: 'slide-link-icon', label: t('SVG link icon'), targetKindList: ['canvas'], keywordList: ['link', 'arrow', 'svg'],
			start: ({ editor: canvas, position }) => editor.dialogOpen('link', { canvas, items: [], position: position ?? { x: 0, y: 0 } }) },
		pictureActionBuild(), iconActionBuild('user', t('User icon')), iconActionBuild('developer', t('Developer icon')), iconActionBuild('agent', t('AI agent icon')),
	], [editor]);
	const target = session.target;
	const targetKey = target?.key ?? '';
	const isEditable = editor.isEditable;
	const editToken = session.editToken;
	const editLabel = t('Page');
	// the features the project names (a new list whenever the document is read again: told apart by what it holds)
	const featureKey = (session.featureList ?? []).join('|');
	const configScene = useMemo(() => ({
		...config,
		isEdit: true,
		edit: { modeId: 'visual', session: { status: 'editing', message: '' } },
		editLabel,
		...(featureKey ? { featureList: [...(config.featureList ?? []), ...featureKey.split('|')] } : {}),
		panel: session.panel,
		sceneEdit: session,
		sourcePath: `slide:${editor.projectId}`, blockIndex: 0, instanceId: `slide-${editor.projectId}`,
		createActionList,
	}), [config, editLabel, featureKey, session, editor, createActionList]);
	// a report of the canvas is of one page: the session holds it as the draft of that page (the page this
	// editor was opened on: a report arriving late from an editor being closed is still of its own page)
	const onEventScene = useCallback((type, payload) => {
		if (type === 'editDraftChange' || type === 'editSubmitRequest') {
			session.reportBaseSet(payload);
			session.draftSet(targetKey, payload?.raw);
			if (type === 'editSubmitRequest') editor.save();
			return { code: 0 };
		}
		if (type === 'editCancelRequest') { editor.revert(); return { code: 0 }; }
		return undefined;
	}, [session, editor, targetKey]);
	const renderContent = useCallback(props => <DiagramERView {...props} config={configScene} onEvent={onEventScene} registry={slideSwitchRegistry} isInPopup />, [configScene, onEventScene]);
	// the text the editor opens on: read as it opens, not followed (what is done on the canvas is the editor's
	// own from then on, and reading it here would draw this canvas again at every change)
	const data = useMemo(() => {
		const targetNow = untracked(() => session.target);
		const raw = targetNow ? untracked(() => session.textOf(targetNow)) : '';
		return { source: raw, raw };
	}, [session, editToken, isEditable, targetKey]);
	if (!target) return null;
	return (
		<div className="slide-editor-canvas">
			<DocEditBlockFloatContext.Provider value={floatSlot}>
				<SwitchSceneNameContext.Provider value={sceneNames}>
					<SlideProjectContext.Provider value={projectContext}>
						<DiagramVisualEdit key={`${editToken}|${isEditable}`} data={data} config={configScene} onEvent={onEventScene} kind="diagram" registry={slideSwitchRegistry} isInPopup renderContent={renderContent} />
					</SlideProjectContext.Provider>
				</SwitchSceneNameContext.Provider>
			</DocEditBlockFloatContext.Provider>
		</div>
	);
});

// what stands over the editor: the play, the export, the templates, a link, a resource, a question
const SlideEditorDialogs = observer(function SlideEditorDialogs({ editor, config }) {
	const dialog = editor.dialog;
	if (!dialog) return null;
	const build = editor.build;
	return <>
		{dialog === 'play' ? <div className="slide-play-layer"><SlidePlay value={build?.output ?? editor.value} signature={editor.text} config={config} pathInitial={build ? '' : editor.pagePath} onExit={editor.dialogClose} /></div> : null}
		{/* what is taken away has its pictures written back: a file names no picture held by this page */}
		{dialog === 'export' ? <SlideExport initialId={build?.target.id} value={editor.buildValueWhole} signature={editor.text} config={config} onClose={editor.dialogClose} /> : null}
		{dialog === 'template' ? <SlideTemplateGallery editor={editor} config={config} /> : null}
		{dialog === 'templateSave' ? <TemplateSaveDialog editor={editor} /> : null}
		{dialog === 'link' ? <LinkDialog editor={editor} /> : null}
		{dialog === 'resource' ? <ResourceDialog editor={editor} /> : null}
		{dialog === 'confirm' ? <ConfirmDialog editor={editor} /> : null}
	</>;
});

// the name of the project, typed where it stands
const ProjectTitle = observer(function ProjectTitle({ editor }) {
	const [draft, draftSet] = useState(null);
	const title = editor.info.title || t('Untitled project');
	if (!editor.isEditable) return <Typography variant="subtitle2" noWrap className="slide-editor-title">{title}</Typography>;
	const commit = () => {
		const text = String(draft ?? '').trim();
		if (draft !== null && text && text !== title) editor.projectSet('title', text);
		draftSet(null);
	};
	return <input className="slide-editor-title is-typed" aria-label={t('Project title')} value={draft ?? title} size={Math.max(8, (draft ?? title).length)}
		onChange={event => draftSet(event.target.value)} onBlur={commit}
		onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); else if (event.key === 'Escape') { draftSet(null); event.currentTarget.blur(); } }} />;
});

const ConfirmDialog = observer(function ConfirmDialog({ editor }) {
	const param = editor.dialogParam ?? {};
	return (
		<Dialog open onClose={editor.dialogClose} maxWidth="xs" fullWidth>
			<DialogTitle>{param.title}</DialogTitle>
			<DialogContent><Typography variant="body2">{param.text}</Typography></DialogContent>
			<DialogActions>
				<Button onClick={editor.dialogClose}>{t('Cancel')}</Button>
				<Button variant="contained" color="error" onClick={() => { editor.dialogClose(); param.run?.(); }}>{param.actionLabel ?? t('Delete')}</Button>
			</DialogActions>
		</Dialog>
	);
});
