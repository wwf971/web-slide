import { useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { ArrowLeft, Copy, Download, Play } from 'lucide-react';
import { AuthSessionLine, EditValueInline, soukoClientCreate, useDocStores } from '../slide-external.js';
import { Button, MenuItem, TextField, DeskBar, DeskBarDivider, DeskBarSpace, DeskBarTitle, DeskDocPageButton, DeskLanguage, DeskShell, hostSet, IconButton, themeLanguageSet, Tooltip, Typography } from '../slide-kit.js';
import { SlideAssistant, SlideAssistantToggle } from '../assistant/SlideAssistant.jsx';
import { useSlideAssistant } from '../assistant/SlideAssistantStore.js';
import { SLIDE_LANGUAGE_LIST, slideLanguage, t } from '../i18n/slide-i18n.js';
import { pageCountText, projectCountText } from './slide-count.js';
import { buildResolve, buildTargets } from '../project/slide-build.js';
import { SlideExport } from '../view/SlideExport.jsx';
import { SlidePlay } from '../view/SlidePlay.jsx';
import { SlideViewer } from '../view/SlideViewer.jsx';
import { slideAccountBuild } from './slide-account.js';
import { slideSoukoProjectStore } from './slide-souko.js';
import { SlideEditor } from './SlideEditor.jsx';
import { SlideEditorStore } from './SlideEditorStore.js';
import { SlideHome } from './SlideHome.jsx';
import { SlideLibraryStore, slideTextParse } from './SlideLibraryStore.js';
import './Slide.css';

// The portal Slides (doc/slide-portal.md): the app in the whole window. Where the reader is, is in the
// address (config.portal.at), so a place is a link:
//
//   (nothing)                 Home: the projects of the person, the examples, the page templates
//   /project/{id}{/path}         a project: in the editor where it may be changed, else read, at a page of it
//   /play/{id}{/path}         a project played, at a page (or a state of one)
//   /build/{id}/{target}{/path}  play one saved build target
//
// One library (what is kept), one editor store per project opened (kept while the portal is open, so going
// Home and back loses nothing), one assistant working in whatever is shown.
hostSet({ EditValueInline });

function atRead(at) {
	const text = String(at ?? '').replace(/^\/deck\//i, '/project/');
	const build = /^\/build\/([a-z0-9._-]+)\/([a-z0-9._-]+)(\/.*)?$/i.exec(text);
	if (build) return { place: 'play', projectId: build[1], buildId: build[2], path: build[3] ?? '' };
	const match = /^\/(project|play)\/([a-z0-9._-]+)(\/.*)?$/i.exec(text);
	return match ? { place: match[1], projectId: match[2], path: match[3] ?? '' } : { place: 'home', projectId: '', path: '' };
}

export const SlidePortal = observer(function SlidePortal({ data, config }) {
	const stores = useDocStores();
	const useSouko = (data?.param?.storageBackend ?? data?.param?.deckStorage) === 'souko';
	const account = slideAccountBuild({ stores, serviceGet: () => config.objectFrontend, useSouko });
	const sessionKey = () => {
		if (!useSouko) return 'default';
		const provider = account.providerRef;
		const session = provider ? stores.authStore.sessionGet(provider) : null;
		return JSON.stringify([provider, session?.identity?.subject, session?.timeSignedIn, account.access]);
	};
	const key = sessionKey();
	return <SlideWorkspace key={key} data={data} config={config} useSouko={useSouko} sessionCurrent={() => sessionKey() === key} />;
});

// A new account gets a fresh set of editors and folder revisions.
const SlideWorkspace = observer(function SlideWorkspace({ data, config, useSouko, sessionCurrent }) {
	const portal = config.portal;
	const service = config.objectFrontend;
	const stores = useDocStores();
	const serviceRef = useRef(service);
	serviceRef.current = service;
	const [account] = useState(() => slideAccountBuild({ stores, serviceGet: () => serviceRef.current, useSouko }));
	const [library] = useState(() => {
		const projectStore = useSouko ? slideSoukoProjectStore(soukoClientCreate({
			transport: (api, params) => {
				if (!sessionCurrent() || account.access === 'none') throw new Error('The account has changed.');
				if (!stores.serviceStore?.requireGet?.('souko')) throw new Error('Missing Souko service declaration.');
				return stores.serviceStore.apiCall({ templateName: 'souko' }, api, params);
			},
		})) : null;
		return new SlideLibraryStore({ service, accessGet: () => account.access, projectStore });
	});
	const [editorById] = useState(() => new Map());
	useEffect(() => () => {
		for (const editor of editorById.values()) editor.dispose();
		library.dispose();
	}, [library, editorById]);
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
	const project = here.projectId ? library.projectGet(here.projectId) : null;
	// the editor of a project: made when the project is first opened where it may be changed
	const editorGet = (projectId) => {
		if (!editorById.has(projectId)) editorById.set(projectId, new SlideEditorStore({ library, projectId }));
		return editorById.get(projectId);
	};
	const projectReason = project ? library.projectChangeReasonGet(project.id) : '';
	const isChangeable = Boolean(project) && projectReason === '';
	const editor = project && here.place === 'project' && isChangeable ? editorGet(project.id) : null;
	// a page template used from Home: a project starting with it, or a page at the end of a project of the person's, not
	// saved yet, as any change of the editor
	const templateUse = (template, projectId) => {
		if (!projectId) { const id = library.projectCreate({ template, title: t('Untitled project') }); if (id) go(`/project/${id}`); return; }
		const target = editorGet(projectId);
		const last = target.pageList.at(-1);
		target.pageCreate({ template, sectionPath: last?.sectionPath ?? '', afterPath: last?.path ?? '' });
		go(`/project/${projectId}`);
	};
	const pageRef = useRef(null);
	pageRef.current = { library, editor, go, here, editorGet };
	const assistant = useSlideAssistant({ pageRef, param: data?.param, accessGet: () => account.access });
	// a handle for tests driving the page from a browser (doc/slide-portal.md#a-handle-for-tests): what the portal
	// holds now, read when asked
	useEffect(() => {
		window.slideApp = { get library() { return pageRef.current.library; }, get editor() { return pageRef.current.editor; }, get here() { return pageRef.current.here; }, go: (at, historyMode) => pageRef.current.go(at, historyMode), editorGet: projectId => pageRef.current.editorGet(projectId), get assistant() { return assistant; } };
		return () => { delete window.slideApp; };
	}, [assistant]);
	const barEnd = <>
		{assistant ? <SlideAssistantToggle assistant={assistant} /> : null}
		<DeskLanguage languageList={SLIDE_LANGUAGE_LIST} code={slideLanguage.code} onChoose={slideLanguage.set} label={t('Language')} />
		{account.isOffered ? <AuthSessionLine providerRef={account.providerRef} isNameShown={false} reason={t('Sign in to save projects and assistant conversations to your account.')} /> : null}
		{portal?.docOpen ? <DeskDocPageButton label={t('Doc page')} title={t('The documents of this app')} onClick={() => portal.docOpen()} /> : null}
	</>;
	const assistantEnd = assistant ? <SlideAssistant assistant={assistant} /> : null;
	let place;
	let bar;
	if (here.place === 'play') {
		const playing = project ? (editorById.get(project.id) ? { value: editorById.get(project.id).buildValue, text: editorById.get(project.id).text } : (() => { const read = slideTextParse(project.text); return read.code === 0 ? { value: read.data, text: project.text } : null; })()) : null;
		const build = here.buildId && playing ? buildResolve(playing.value, here.buildId) : null;
		const base = here.buildId ? `/build/${here.projectId}/${here.buildId}` : `/play/${here.projectId}`;
		return playing && (!here.buildId || build?.output.sceneList.length)
			? <div className="slide-play-layer"><SlidePlay key={base} value={build?.output ?? playing.value} signature={playing.text} config={config} pathInitial={here.path} onExit={path => go(isChangeable || !path ? `/project/${project.id}` : `/project/${project.id}${path}`)} onPathChange={path => go(base + path, 'replace')} /></div>
			: <DeskShell device={portal?.device} lang={slideLanguage.code} bar={<DeskBar label={t('Slides')}><DeskBarTitle title={t('Slides')} /></DeskBar>}><MissingProject library={library} onBack={() => go('')} /></DeskShell>;
	}
	if (editor) {
		return (
			<DeskShell className="slide-desk is-fill" device={portal?.device} lang={slideLanguage.code}>
				<SlideEditor editor={editor} config={config} onBack={() => go('')} barEnd={barEnd} end={assistantEnd} />
			</DeskShell>
		);
	}
	if (here.place === 'project') {
		bar = (
			<DeskBar label={t('Slides')}>
				<Tooltip title={t('Back to projects')}><IconButton size="small" aria-label={t('Back to projects')} onClick={() => go('')}><ArrowLeft size={17} /></IconButton></Tooltip>
				<DeskBarTitle title={project ? library.projectSummaryGet(project.id).title : t('Slides')} count={project ? pageCountText(library.projectSummaryGet(project.id).pageCount) : ''} />
				<DeskBarSpace />
				{project ? <ProjectReadActions library={library} project={project} config={config} path={here.path} go={go} /> : null}
				<DeskBarDivider />
				{barEnd}
			</DeskBar>
		);
		const read = project ? slideTextParse(project.text) : null;
		place = project && read.code === 0 ? <SlideViewer key={project.id} value={read.data} signature={project.text} config={config} pathInitial={here.path} note={t(projectReason)} onBuild={id => go(`/build/${project.id}/${id}`)} isTreeShown={portal?.device !== 'mobile'} onPathChange={path => go(`/project/${project.id}${path}`, 'replace')} /> : <MissingProject library={library} onBack={() => go('')} />;
	} else {
		bar = (
			<DeskBar label={t('Slides')}>
				<DeskBarTitle title={t('Slides')} count={projectCountText(library.projectOwnList.length)} />
				<DeskBarSpace />
				{barEnd}
			</DeskBar>
		);
		place = <SlideHome library={library} config={config} onProjectOpen={id => go(`/project/${id}`)} onProjectPlay={(id, target) => go(target ? `/build/${id}/${target}` : `/play/${id}`)} onTemplateUse={templateUse} />;
	}
	return <DeskShell className={`slide-desk${here.place === 'project' ? ' is-fill' : ''}`} device={portal?.device} lang={slideLanguage.code} bar={bar} end={assistantEnd}>{place}</DeskShell>;
});

// a project the address names that is not there (yet: its text is being read; or never: a link of another account)
const MissingProject = observer(function MissingProject({ library, onBack }) {
	return (
		<div className="slide-missing">
			<Typography variant="body1">{library.folderError || (library.isLoading || library.isReadingFolders || library.place === '' ? t('Reading the project…') : t('Project not found.'))}</Typography>
			<Button onClick={onBack}>{t('Back to projects')}</Button>
		</div>
	);
});

// what is done with a project that is only read: played, taken away, copied to start from
const ProjectReadActions = observer(function ProjectReadActions({ library, project, config, path, go }) {
	const [isExport, isExportSet] = useState(false);
	const read = useMemo(() => slideTextParse(project.text), [project.text]);
	const [chosen, choose] = useState('');
	const targets = buildTargets(read.data);
	const target = targets.find(item => item.id === chosen) ?? targets[0];
	return <>
		{target && <TextField size="small" select label={t('Build target')} value={target.id} onChange={e => choose(e.target.value)} sx={{ minWidth: 150 }}>
			{targets.map(item => <MenuItem value={item.id} key={item.id}>{item.label}</MenuItem>)}
		</TextField>}
		<Button size="small" startIcon={<Play size={14} />} onClick={() => go(target ? `/build/${project.id}/${target.id}` : `/play/${project.id}${path}`)}>{t('Play')}</Button>
		<Button size="small" startIcon={<Download size={14} />} disabled={read.code !== 0} onClick={() => isExportSet(true)}>{t('Export')}</Button>
		<Button size="small" variant="contained" startIcon={<Copy size={14} />} disabled={library.isReadOnly} title={library.isReadOnly ? t(library.readOnlyReason) : ''} onClick={() => { const id = library.projectCreate({ fromId: project.id }); if (id) go(`/project/${id}`); }}>{t('Start from a copy')}</Button>
		{isExport && read.code === 0 ? <SlideExport initialId={target?.id} value={read.data} signature={project.text} config={config} onClose={() => isExportSet(false)} /> : null}
	</>;
});
