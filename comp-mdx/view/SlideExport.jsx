import { useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Download, FileCode2, Printer } from 'lucide-react';
import { SwitchPageSheets, switchPageSpecOfRatio, switchPagesHtmlDownload, switchPagesPdfDownload, switchPagesPrint, switchPagesReady, useSwitchPagesPdfEndpoint } from '../slide-external.js';
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, TextField, Stack, Typography } from '../slide-kit.js';
import { slideAnimationListGet, slideProjectInfoGet, slideLinkResolve, slidePageListGet, slideStateListGet, SLIDE_LINK_WORD_LIST } from '../project/slide-project.js';
import { slideSwitchRegistry } from '../kind/slide-registry.js';
import { buildResolve, buildTargets } from '../project/slide-build.js';
import { BuildWarnings } from '../portal/SlideBuild.jsx';
import { slideOutputScene, slidePopupList } from '../project/slide-output.js';
import { t } from '../i18n/slide-i18n.js';
import { useSlideSceneStore } from './slide-scene-store.js';

// A project taken away (doc/slide-export.md): its pages as sheets of its shape, previewed, then
//   Download PDF    a file without a dialog: its text is text where the page can print (the development
//                   server), else every page is a picture
//   Print…          the dialog of the browser: "Save as PDF" there keeps text as text everywhere
//   Download HTML   one file that opens anywhere, offline: every page as drawn, a small player (keys,
//                   links, the states of a page), nothing else needed
// A page for each state (isStatePage): a page with states gives a sheet for each of them after its own.
// All of it is the switch layer's scenes as pages (SwitchPages.jsx); a project only says which scenes are its
// pages and what its own links mean.

// what the player of the html file knows of each page
function pageInfoListBuild(value, store, pageList, source) {
	const original = new Map(slidePageListGet(source).map(p => [p.path, p.scene]));
	const rectOf = rect => ({ x: rect.x, y: rect.y, width: rect.width, height: rect.height });
	return pageList.map((page) => {
		const stateList = slideStateListGet(page.scene).filter(state => !state.isDefault && state.rect);
		// the links a project answers itself, said as paths from this page; and what Next walks: the animation
		// of the page that starts by Next
		const linkByText = {};
		for (const { link } of SLIDE_LINK_WORD_LIST) {
			const found = slideLinkResolve(value, page.path, link);
			if (found?.kind === 'path') linkByText[link] = found.path;
		}
		for (const state of stateList) linkByText[`state:${state.id}`] = `${page.path}/${state.id}`;
		const walk = slideAnimationListGet(page.scene).find(animation => animation.start === 'next' && animation.stepList.length > 0);
		return {
			path: page.path, label: page.label, box: rectOf(store.sceneBoxGet(store.pathFocusedOf(page.path))),
			regionList: stateList.map(state => ({ id: state.id, path: `${page.path}/${state.id}`, label: state.label, ...rectOf(state.rect) })),
			stepList: walk ? walk.stepList.map(step => step.state) : [],
			linkByText, pictureByLink: slidePopupList(original.get(page.path), page.scene),
		};
	});
}

export const SlideExport = observer(function SlideExport({ value, signature, config, onClose, initialId = '' }) {
	const targets = buildTargets(value);
	const [id, setId] = useState(initialId || targets[0]?.id || '');
	const build = useMemo(() => id ? buildResolve(value, id) : null, [value, id]);
	const [busy, setBusy] = useState(false);
	return (
		<Dialog open onClose={busy ? undefined : onClose} maxWidth="lg" fullWidth className="slide-export">
			<DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
				{t('Export slides')}
				{initialId ? <Typography noWrap>{build?.target.label}</Typography> : targets.length > 0 && <TextField select size="small" sx={{ minWidth: 220 }} label={t('Build target')} value={id} disabled={busy}
					onChange={e => setId(e.target.value)}>
					{targets.map(item => <MenuItem key={item.id} value={item.id}>{item.label}{item.folderPath ? ' · ' + item.folderPath : ''}</MenuItem>)}
				</TextField>}
			</DialogTitle>
			<BuildWarnings build={build} />
			{id && !build?.output.sceneList.length ? <>
				<DialogContent>{t('Add pages to this target.')}</DialogContent>
				<DialogActions><Button onClick={onClose}>{t('Close')}</Button></DialogActions>
			</> : <ExportSheets key={id} value={build?.output ?? value} signature={signature} config={config} onClose={onClose} setBusy={setBusy} name={build?.target.label} />}
		</Dialog>
	);
});

function outputFor(source, format) {
	return { ...source, sceneList: source.sceneList.map(scene => slideOutputScene(scene, format)) };
}

// PDF and print share the preview. Render interactive controls separately,
// only while the user is downloading HTML. Never serialize the editor canvas.
const HtmlSheets = observer(function HtmlSheets({ source, signature, config, title, pageSpec, finish }) {
	const value = useMemo(() => outputFor(source, 'html'), [source]);
	const { store, message } = useSlideSceneStore(value, signature);
	const ref = useRef(null);
	const pages = useMemo(() => slidePageListGet(value), [value]);
	useEffect(() => {
		if (!store) { finish({ code: -1, message }); return; }
		let live = true;
		async function write() {
			await switchPagesReady(store, pages);
			if (!live) return;
			const result = await switchPagesHtmlDownload(ref.current, { title, pageSpec, pageInfoList: pageInfoListBuild(value, store, pages, source),
				wordMap: { back: t('Back (←)'), next: t('Next (→ or Space)'), page: t('Type the number of a page, then Enter'), all: t('Every page at once (O)'), screen: t('The whole screen (F)') } });
			if (live) finish(result);
		}
		write().catch(error => { if (live) finish({ code: -1, message: error.message }); });
		return () => { live = false; };
	}, [store, pages, pageSpec, source, finish, title, value, message]);
	return store && <div aria-hidden="true" style={{ position: 'fixed', left: '-200vw', top: 0, pointerEvents: 'none' }}>
		<SwitchPageSheets store={store} config={config} registry={slideSwitchRegistry} pageList={pages} pageSpec={pageSpec} rootRef={ref} sheetClassName="slide-sheet" />
	</div>;
});

const ExportSheets = observer(function ExportSheets({ value: source, signature, config, onClose, setBusy, name }) {
	const value = useMemo(() => outputFor(source, 'print'), [source]);
	const [html, setHtml] = useState(null);
	const { store, message } = useSlideSceneStore(value, signature);
	const [isStatePage, isStatePageSet] = useState(false);
	const [status, statusSet] = useState({ busy: '', text: '', isError: false });
	const [isReady, isReadySet] = useState(false);
	const rootRef = useRef(null);
	const endpoint = useSwitchPagesPdfEndpoint();
	const info = slideProjectInfoGet(value);
	const pageSpec = useMemo(() => switchPageSpecOfRatio(info.ratio), [info.ratio]);
	const pageList = slidePageListGet(value);
	// the sheets: a page, then (asked) each of its states
	const sheetList = useMemo(() => pageList.flatMap(page => [
		{ path: page.path, label: page.label },
		...(isStatePage ? slideStateListGet(page.scene).filter(state => !state.isDefault).map(state => ({ path: page.path, region: state.id, label: `${page.label} › ${state.label}` })) : []),
	]), [signature, isStatePage]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => {
		if (!store) return undefined;
		let isLive = true;
		isReadySet(false);
		void switchPagesReady(store, sheetList).then(() => { if (isLive) isReadySet(true); });
		return () => { isLive = false; };
	}, [store, sheetList]);
	const title = name || info.title || 'project';
	const run = async (busy, work, doneText) => {
		statusSet({ busy, text: '', isError: false });
		setBusy(true);
		try {
			await switchPagesReady(store, sheetList);
			const answer = await work();
			statusSet({ busy: '', text: answer?.code === 0 ? doneText(answer.data ?? {}) : answer?.message || t('That did not work.'), isError: answer?.code !== 0 });
		} catch (error) {
			statusSet({ busy: '', text: error.message || t('That did not work.'), isError: true });
		} finally {
			setBusy(false);
		}
	};
	const pdfDownload = () => run('pdf', () => switchPagesPdfDownload(rootRef.current, { title, pageSpec, endpoint }),
		data => (data.kind === 'image' ? t('Downloaded: {count} pages, as pictures. For a PDF whose text is text, use Print… and choose "Save as PDF".', { count: data.pageCount }) : t('Downloaded: {count} pages.', { count: data.pageCount })));
	const print = () => run('print', async () => switchPagesPrint(rootRef.current, { title, pageSpec }), () => t('The print dialog was opened: choose "Save as PDF" there for a file.'));
	const htmlDownload = () => run('html', () => new Promise(resolve => {
		setHtml({ finish: result => { setHtml(null); resolve(result); } });
	}), data => t('Downloaded: one html file of {count} pages. It opens offline; the bar at its bottom, or the arrow keys, turn its pages.', { count: data.pageCount }));
	const isBusy = status.busy !== '' || !isReady;
	return (
		<>
			<DialogContent dividers className="slide-export-body">
				{html && <HtmlSheets source={source} signature={signature} config={config} title={title} pageSpec={pageSpec} finish={html.finish} />}
				<Stack direction="row" spacing={2} alignItems="center" className="slide-export-head">
					<Typography variant="body2" color="text.secondary">{t('{count} pages, {aspect}', { count: sheetList.length, aspect: info.aspect })}</Typography>
					<FormControlLabel control={<Checkbox size="small" checked={isStatePage} onChange={event => isStatePageSet(event.target.checked)} />} label={t('A page for each state (PDF and print)')} />
				</Stack>
				{message ? <Alert severity="error">{message}</Alert> : null}
				{status.text ? <Alert severity={status.isError ? 'error' : 'success'}>{status.text}</Alert> : null}
				<div className="slide-export-sheets" style={{ '--slide-sheet-ratio': info.ratio }}>
					{store ? <SwitchPageSheets store={store} config={config} registry={slideSwitchRegistry} pageList={sheetList} pageSpec={pageSpec} rootRef={rootRef} sheetClassName="slide-sheet" /> : null}
				</div>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} disabled={Boolean(status.busy)}>{t('Close')}</Button>
				<Button startIcon={<FileCode2 size={15} />} onClick={htmlDownload} disabled={isBusy || !store}>{status.busy === 'html' ? t('Making the file…') : t('Download HTML')}</Button>
				<Button startIcon={<Printer size={15} />} onClick={print} disabled={isBusy || !store}>{t('Print…')}</Button>
				<Button variant="contained" startIcon={<Download size={15} />} onClick={pdfDownload} disabled={isBusy || !store}>{status.busy === 'pdf' ? t('Making the PDF…') : t('Download PDF')}</Button>
			</DialogActions>
		</>
	);
});
