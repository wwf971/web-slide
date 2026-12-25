import { useEffect, useState } from 'react';
import { makeAutoObservable, observable, reaction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { LayoutGrid } from 'lucide-react';
import { SwitchCanvas, SwitchPathBar } from '../slide-external.js';
import { Alert, Button, PanelSplit } from '../slide-kit.js';
import { buildTargets } from '../project/slide-build.js';
import { slideProjectInfoGet, slideLinkResolve, slidePageListGet, slidePlaceRead, slideSectionListGet, slideStatePathOf } from '../project/slide-project.js';
import { slideSwitchRegistry } from '../kind/slide-registry.js';
import { t } from '../i18n/slide-i18n.js';
import { SlideTree } from '../portal/SlideTree.jsx';
import { SlideEditorUiStore } from '../portal/SlideUiStore.js';
import { SlideOverview } from './SlideOverview.jsx';
import { useSlideSceneStore } from './slide-scene-store.js';

// where the reader of a project is, and what opens another page of it. It stands in the place of the editor for
// the resource tree (SlideTree.jsx), which then only opens
class SlideReadStore {
	isEditable = false;
	isOverview = false;

	constructor({ value, store, onBuild }) {
		this.buildOpen = onBuild;
		this.value = value;
		this.store = store;
		makeAutoObservable(this, { value: observable.ref, store: false, isEditable: false }, { autoBind: true });
	}

	valueSet(value) { this.value = value; }
	get path() { return String(this.store.pathCurrent ?? '').split('@')[0]; }
	get place() { return slidePlaceRead(this.value, this.path); }
	get pagePath() { return this.place.pagePath; }
	// the state the page is seen through, '' for the page whole
	get stateIdShown() { return this.pagePath && this.path !== this.pagePath ? this.path.slice(this.pagePath.length + 1) : ''; }
	get pageList() { return slidePageListGet(this.value); }
	get buildList() {
		const ids = new Set(this.pageList.map(page => page.scene.slide?.pageId));
		return buildTargets(this.value).filter(target => target.entries.some(entry => ids.has(entry.pageId)));
	}
	get pageAt() { return this.pageList.findIndex(page => page.path === this.pagePath); }
	get sectionList() { return slideSectionListGet(this.value); }

	overviewSet(isOverview) { this.isOverview = Boolean(isOverview); }
	go(path) {
		this.isOverview = false;
		void this.store.pathSet(path);
	}

	pageOpen(path) { this.go(path); }
	stateOpen(pagePath, stateId) { this.go(slideStatePathOf(pagePath, stateId)); }
	pageGo(index) { if (this.pageList[index]) this.go(this.pageList[index].path); }
}

// A project read, not played and not changed (doc/slide-play.md#reading): its resource tree, as the editor has it,
// beside the viewport of scenes of the switch layer with its path bar; every page at once over the page, asked
// by the button of the line over both. A link of a page that the project answers itself (page:next, state:…) goes
// there; an animation is of the play.
//   note                 why the project is not changed here: the words of the line
//   isTreeShown          false on a phone, where the tree would leave no room: every page at once is the way
//   onPathChange(path)   where the reader is now
export const SlideViewer = observer(function SlideViewer({ value, signature, config, pathInitial = '', note = '', isTreeShown = true, onBuild, onPathChange }) {
	const { store, message } = useSlideSceneStore(value, signature, { pathInitial });
	const [ui] = useState(() => new SlideEditorUiStore());
	const [read] = useState(() => (store ? new SlideReadStore({ value, store, onBuild }) : null));
	useEffect(() => { read?.valueSet(value); }, [read, value]);
	useEffect(() => (read ? reaction(() => read.path, path => onPathChange?.(path)) : undefined), [read]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => {
		if (!store || !read) return undefined;
		store.hostLinkOpen = (link) => {
			const found = slideLinkResolve(value, read.path, link);
			if (!found) return false;
			if (found.kind === 'path') read.go(found.path);
			else if (found.kind === 'overview') read.overviewSet(true);
			else if (found.kind === 'url') window.open(found.url, '_blank', 'noopener');
			return true;
		};
		return () => { store.hostLinkOpen = null; };
	}, [store, read, value]);
	if (!store || !read) return <p className="slide-viewer-message" role="alert">{message || t('This project cannot be shown.')}</p>;
	const place = (
		<div className="slide-viewer-place">
			<figure className={`doc-switch doc-switch-${store.scope.replace(/^\.doc-switch-/, '')} slide-viewer`}>
				<SwitchPathBar store={store} />
				{store.message ? <p className="doc-switch-message" role="status">{store.message}</p> : null}
				<div className="doc-switch-stage"><SwitchCanvas store={store} config={config} registry={slideSwitchRegistry} /></div>
			</figure>
			{read.isOverview ? <SlideOverview className="is-read" store={store} pageList={read.pageList} pageAt={read.pageAt} onChoose={read.pageGo} config={config} ratio={slideProjectInfoGet(value).ratio} /> : null}
		</div>
	);
	return (
		<div className="slide-viewer-room" onKeyDown={(event) => { if (event.key === 'Escape' && read.isOverview) { event.stopPropagation(); read.overviewSet(false); } }}>
			<Alert severity="info" className="slide-viewer-note" action={(
				<Button size="small" variant={read.isOverview ? 'contained' : 'outlined'} startIcon={<LayoutGrid size={14} />} aria-pressed={read.isOverview} onClick={() => read.overviewSet(!read.isOverview)}>{t('Every page at once')}</Button>
			)}>{note}</Alert>
			{isTreeShown ? (
				<PanelSplit direction="row" sizeOf="first" size={ui.treeWidth} onSizeChange={ui.treeWidthSet} sizeMin={170} sizeMax={460} sizeDefault={248} otherMin={320} label={t('Width of the resource tree')}
					first={<nav className="slide-editor-tree" aria-label={t('Resource tree')}><SlideTree editor={read} ui={ui} /></nav>}
					second={place} sx={{ flex: 1, minWidth: 0, minHeight: 0 }} />
			) : place}
		</div>
	);
});
