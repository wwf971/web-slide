import { useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { ArrowLeft, Copy, Download, Play } from 'lucide-react';
import { AuthSessionLine, EditValueInline, useDocStores } from '../slide-external.js';
import { Button, MenuItem, TextField, DeskBar, DeskBarDivider, DeskBarSpace, DeskBarTitle, DeskDocPageButton, DeskLanguage, DeskShell, hostSet, IconButton, themeLanguageSet, Tooltip, Typography } from '../slide-kit.js';
import { SlideAssistant, SlideAssistantToggle } from '../assistant/SlideAssistant.jsx';
import { useSlideAssistant } from '../assistant/SlideAssistantStore.js';
import { SLIDE_LANGUAGE_LIST, slideLanguage, t } from '../i18n/slide-i18n.js';
import { buildResolve, buildTargets } from '../deck/slide-build.js';
import { SlideExport } from '../view/SlideExport.jsx';
import { SlidePlay } from '../view/SlidePlay.jsx';
import { SlideViewer } from '../view/SlideViewer.jsx';
import { slideAccountBuild } from './slide-account.js';
import { SlideEditor } from './SlideEditor.jsx';
import { SlideEditorStore } from './SlideEditorStore.js';
import { SlideHome } from './SlideHome.jsx';
import { SlideLibraryStore, slideTextParse } from './SlideLibraryStore.js';
import './Slide.css';

// The portal Slides (doc/slide-portal.md): the app in the whole window. Where the reader is, is in the
// address (config.portal.at), so a place is a link:
//
//   (nothing)                 Home: the decks of the person, the examples, the page templates
//   /deck/{id}{/path}         a deck: in the editor where it may be changed, else read, at a page of it
//   /play/{id}{/path}         a deck played, at a page (or a state of one)
//   /build/{id}/{target}{/path}  play one saved build target
//
// One library (what is kept), one editor store per deck opened (kept while the portal is open, so going
// Home and back loses nothing), one assistant working in whatever is shown.
hostSet({ EditValueInline });

function atRead(at) {
	const text = String(at ?? '');
	const build = /^\/build\/([a-z0-9._-]+)\/([a-z0-9._-]+)(\/.*)?$/i.exec(text);
	if (build) return { place: 'play', deckId: build[1], buildId: build[2], path: build[3] ?? '' };
	const match = /^\/(deck|play)\/([a-z0-9._-]+)(\/.*)?$/i.exec(text);
	return match ? { place: match[1], deckId: match[2], path: match[3] ?? '' } : { place: 'home', deckId: '', path: '' };
}

export const SlidePortal = observer(function SlidePortal({ data, config }) {
	const portal = config.portal;
	const service = config.objectFrontend;
	const stores = useDocStores();
	const serviceRef = useRef(service);
	serviceRef.current = service;
	const [account] = useState(() => slideAccountBuild({ stores, serviceGet: () => serviceRef.current }));
	const [library] = useState(() => new SlideLibraryStore({ service, accessGet: () => account.access }));
	const [editorById] = useState(() => new Map());
	useEffect(() => () => library.dispose(), [library]);
	// The write can still be in flight when the editor is closed for playback.
	useEffect(() => {
		const protect = event => {
			if ([...editorById.values()].some(editor => editor.isDirty || editor.isSaving)) {
				event.preventDefault();
				event.returnValue = '';
			}
		};
		window.addEventListener('beforeunload', protect);
		return () => window.removeEventListener('beforeunload', protect);
	}, [editorById]);
	useEffect(() => { themeLanguageSet(slideLanguage.code); }, [slideLanguage.code]);
	const here = atRead(portal?.at);
	const go = (at, historyMode = 'push') => portal?.atSet?.(at, { historyMode });
	const deck = here.deckId ? library.deckGet(here.deckId) : null;
	// the editor of a deck: made when the deck is first opened where it may be changed
	const editorGet = (deckId) => {
		if (!editorById.has(deckId)) editorById.set(deckId, new SlideEditorStore({ library, deckId }));
		return editorById.get(deckId);
	};
	const deckReason = deck ? library.deckChangeReasonGet(deck.id) : '';
	const isChangeable = Boolean(deck) && deckReason === '';
	const editor = deck && here.place === 'deck' && isChangeable ? editorGet(deck.id) : null;
	// a page template used from Home: a deck starting with it, or a page at the end of a deck of the person's, not
	// saved yet, as any change of the editor
	const templateUse = (template, deckId) => {
		if (!deckId) { const id = library.deckCreate({ template, title: t('Untitled deck') }); if (id) go(`/deck/${id}`); return; }
		const target = editorGet(deckId);
		const last = target.pageList.at(-1);
		target.pageCreate({ template, sectionPath: last?.sectionPath ?? '', afterPath: last?.path ?? '' });
		go(`/deck/${deckId}`);
	};
	const pageRef = useRef(null);
	pageRef.current = { library, editor, go, here, editorGet };
	const assistant = useSlideAssistant({ pageRef, param: data?.param, accessGet: () => account.access });
	// a handle for tests driving the page from a browser (doc/slide-portal.md#a-handle-for-tests): what the portal
	// holds now, read when asked
	useEffect(() => {
		window.slideApp = { get library() { return pageRef.current.library; }, get editor() { return pageRef.current.editor; }, get here() { return pageRef.current.here; }, go: (at, historyMode) => pageRef.current.go(at, historyMode), editorGet: deckId => pageRef.current.editorGet(deckId), get assistant() { return assistant; } };
		return () => { delete window.slideApp; };
	}, [assistant]);
	const barEnd = <>
		{assistant ? <SlideAssistantToggle assistant={assistant} /> : null}
		<DeskLanguage languageList={SLIDE_LANGUAGE_LIST} code={slideLanguage.code} onChoose={slideLanguage.set} label={t('Language')} />
		{account.isOffered ? <AuthSessionLine providerRef={account.providerRef} isNameShown={false} reason={t('Sign in to keep your decks and your conversations with the assistant for your account.')} /> : null}
		{portal?.docOpen ? <DeskDocPageButton label={t('Doc page')} title={t('The documents of this app')} onClick={() => portal.docOpen()} /> : null}
	</>;
	const assistantEnd = assistant ? <SlideAssistant assistant={assistant} /> : null;
	let place;
	let bar;
	if (here.place === 'play') {
		const playing = deck ? (editorById.get(deck.id) ? { value: editorById.get(deck.id).buildValue, text: editorById.get(deck.id).text } : (() => { const read = slideTextParse(deck.text); return read.code === 0 ? { value: read.data, text: deck.text } : null; })()) : null;
		const build = here.buildId && playing ? buildResolve(playing.value, here.buildId) : null;
		const base = here.buildId ? `/build/${here.deckId}/${here.buildId}` : `/play/${here.deckId}`;
		return playing && (!here.buildId || build?.output.sceneList.length)
			? <div className="slide-play-layer"><SlidePlay key={base} value={build?.output ?? playing.value} signature={playing.text} config={config} pathInitial={here.path} onExit={path => go(isChangeable || !path ? `/deck/${deck.id}` : `/deck/${deck.id}${path}`)} onPathChange={path => go(base + path, 'replace')} /></div>
			: <DeskShell device={portal?.device} lang={slideLanguage.code} bar={<DeskBar label={t('Slides')}><DeskBarTitle title={t('Slides')} /></DeskBar>}><MissingDeck library={library} onBack={() => go('')} /></DeskShell>;
	}
	if (editor) {
		return (
			<DeskShell className="slide-desk is-fill" device={portal?.device} lang={slideLanguage.code}>
				<SlideEditor editor={editor} config={config} onBack={() => go('')} barEnd={barEnd} end={assistantEnd} />
			</DeskShell>
		);
	}
	if (here.place === 'deck') {
		bar = (
			<DeskBar label={t('Slides')}>
				<Tooltip title={t('Back to the decks')}><IconButton size="small" aria-label={t('Back to the decks')} onClick={() => go('')}><ArrowLeft size={17} /></IconButton></Tooltip>
				<DeskBarTitle title={deck ? library.deckSummaryGet(deck.id).title : t('Slides')} count={deck ? t('{count} pages', { count: library.deckSummaryGet(deck.id).pageCount }) : ''} />
				<DeskBarSpace />
				{deck ? <DeckReadActions library={library} deck={deck} config={config} path={here.path} go={go} /> : null}
				<DeskBarDivider />
				{barEnd}
			</DeskBar>
		);
		const read = deck ? slideTextParse(deck.text) : null;
		place = deck && read.code === 0 ? <SlideViewer key={deck.id} value={read.data} signature={deck.text} config={config} pathInitial={here.path} note={t(deckReason)} onBuild={id => go(`/build/${deck.id}/${id}`)} isTreeShown={portal?.device !== 'mobile'} onPathChange={path => go(`/deck/${deck.id}${path}`, 'replace')} /> : <MissingDeck library={library} onBack={() => go('')} />;
	} else {
		bar = (
			<DeskBar label={t('Slides')}>
				<DeskBarTitle title={t('Slides')} count={t('{count} decks', { count: library.deckOwnList.length })} />
				<DeskBarSpace />
				{barEnd}
			</DeskBar>
		);
		place = <SlideHome library={library} config={config} onDeckOpen={id => go(`/deck/${id}`)} onDeckPlay={(id, target) => go(target ? `/build/${id}/${target}` : `/play/${id}`)} onTemplateUse={templateUse} />;
	}
	return <DeskShell className={`slide-desk${here.place === 'deck' ? ' is-fill' : ''}`} device={portal?.device} lang={slideLanguage.code} bar={bar} end={assistantEnd}>{place}</DeskShell>;
});

// a deck the address names that is not there (yet: its text is being read; or never: a link of another account)
const MissingDeck = observer(function MissingDeck({ library, onBack }) {
	return (
		<div className="slide-missing">
			<Typography variant="body1">{library.isLoading || library.place === '' ? t('Reading the deck…') : t('There is no such deck here.')}</Typography>
			<Button onClick={onBack}>{t('Back to the decks')}</Button>
		</div>
	);
});

// what is done with a deck that is only read: played, taken away, copied to start from
const DeckReadActions = observer(function DeckReadActions({ library, deck, config, path, go }) {
	const [isExport, isExportSet] = useState(false);
	const read = useMemo(() => slideTextParse(deck.text), [deck.text]);
	const [chosen, choose] = useState('');
	const targets = buildTargets(read.data);
	const target = targets.find(item => item.id === chosen) ?? targets[0];
	return <>
		{target && <TextField size="small" select label={t('Build target')} value={target.id} onChange={e => choose(e.target.value)} sx={{ minWidth: 150 }}>
			{targets.map(item => <MenuItem value={item.id} key={item.id}>{item.label}</MenuItem>)}
		</TextField>}
		<Button size="small" startIcon={<Play size={14} />} onClick={() => go(target ? `/build/${deck.id}/${target.id}` : `/play/${deck.id}${path}`)}>{t('Play')}</Button>
		<Button size="small" startIcon={<Download size={14} />} disabled={read.code !== 0} onClick={() => isExportSet(true)}>{t('Export')}</Button>
		<Button size="small" variant="contained" startIcon={<Copy size={14} />} disabled={library.isReadOnly} title={library.isReadOnly ? t(library.readOnlyReason) : ''} onClick={() => { const id = library.deckCreate({ fromId: deck.id }); if (id) go(`/deck/${id}`); }}>{t('Start from a copy')}</Button>
		{isExport && read.code === 0 ? <SlideExport initialId={target?.id} value={read.data} signature={deck.text} config={config} onClose={() => isExportSet(false)} /> : null}
	</>;
});
