import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { ChevronLeft, ChevronRight, LayoutGrid, Maximize, Minimize, Route, X } from 'lucide-react';
import { SwitchCanvas, SwitchPathBar } from '../slide-external.js';
import { slideProjectInfoGet } from '../project/slide-project.js';
import { slideSwitchRegistry } from '../kind/slide-registry.js';
import { t } from '../i18n/slide-i18n.js';
import { SlideOverview } from './SlideOverview.jsx';
import { SlideFocus } from './SlideFocus.jsx';
import { useSlideSceneStore } from './slide-scene-store.js';
import { SlidePlayStore } from './SlidePlayStore.js';

// A project played in the whole window (doc/slide-play.md): the canvas of the scenes in a stage of the shape
// of the project, as large as the window takes it, black around it; nothing else in sight until the pointer
// moves.
//
//   →  Space  PageDown  Enter    next (a step of the page's animation, else the next page)
//   ←  PageUp  Backspace         back
//   Home, End                    the first page, the last
//   O                            every page at once (a click on one goes there)
//   P                            the path bar over the top of the stage, shown or not
//   a number, then Enter         that page (typed in the bar too: SlidePlayPageField)
//   F                            the whole screen
//   Escape                       out of every page at once, else out of the play
//
// The camera fits the box of a page with no margin (the stage has its shape), so a page fills the stage;
// neither a drag nor a wheel nor a pinch moves it (a page would be lost by a touch).
export const SlidePlay = observer(function SlidePlay({ value, signature, config, pathInitial = '', onExit, onPathChange }) {
	const transitionRef = useRef(null);
	const { store, message } = useSlideSceneStore(value, signature, { pathInitial, transitionRef });
	const [play] = useState(() => (store ? new SlidePlayStore({ value, store, transitionRef, onExit, onPathChange }) : null));
	const rootRef = useRef(null);
	const hideTimerRef = useRef(0);
	// the field of the page number: opened by a digit typed over the page
	const pageFieldRef = useRef(null);
	const [isFullscreen, isFullscreenSet] = useState(false);
	const info = slideProjectInfoGet(value);
	useEffect(() => { play?.valueSet(value); }, [play, value]);
	useEffect(() => () => play?.dispose(), [play]);
	// the camera of a page fills the stage, however large the window, and the reader does not move it
	useLayoutEffect(() => { store?.cameraFitSet({ padding: 0, zoomMax: 64 }); store?.cameraHandSet(false); }, [store]);
	useEffect(() => {
		if (!store || !play) return undefined;
		store.hostLinkOpen = play.linkOpen;
		return () => { store.hostLinkOpen = null; };
	}, [store, play]);
	useEffect(() => { rootRef.current?.focus({ preventScroll: true }); }, []);
	// every page at once closed (a page chosen there is gone with it): the keys are the play's again
	const isOverview = play?.isOverview;
	useEffect(() => { if (!isOverview) rootRef.current?.focus({ preventScroll: true }); }, [isOverview]);
	// the page the play opens on is arrived at too: its animation that runs by itself starts
	useEffect(() => { play?.enterRun(); }, [play]);
	useEffect(() => {
		const onChange = () => isFullscreenSet(Boolean(document.fullscreenElement));
		document.addEventListener('fullscreenchange', onChange);
		return () => document.removeEventListener('fullscreenchange', onChange);
	}, []);
	// the page around does not scroll under the play
	useEffect(() => {
		const before = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => { document.body.style.overflow = before; };
	}, []);
	if (!store || !play) return <div className="slide-play" role="alert"><p className="slide-play-message">{message || t('This project cannot be played.')}</p><button type="button" className="slide-play-button" onClick={() => onExit?.()}>{t('Back')}</button></div>;
	const fullscreenToggle = () => {
		if (document.fullscreenElement) void document.exitFullscreen();
		else void rootRef.current?.requestFullscreen?.();
	};
	const controlWake = () => {
		play.controlSet(true);
		clearTimeout(hideTimerRef.current);
		hideTimerRef.current = setTimeout(() => play.controlSet(false), 2600);
	};
	const focusClose = () => {
		// The zoom-out button disappears. Return keyboard navigation to the player.
		rootRef.current?.focus({ preventScroll: true });
		play.linkOpen('focus:');
	};
	const keyDown = (event) => {
		if (event.target.closest?.('input, textarea, [contenteditable="true"]')) return;
		if (play.picture) return;
		const { key } = event;
		const taken = () => { event.preventDefault(); event.stopPropagation(); };
		if (event.key === 'Escape' && !play.isOverview && play.focus) { taken(); focusClose(); return; }
		if ((event.key === 'Enter' || event.key === ' ') && event.target.closest?.('.slide-play-focus')) return;
		if (key === 'ArrowRight' || key === 'PageDown' || key === ' ' || key === 'Enter' || key === 'ArrowDown') { taken(); play.next(); }
		else if (key === 'ArrowLeft' || key === 'PageUp' || key === 'Backspace' || key === 'ArrowUp') { taken(); play.back(); }
		else if (key === 'Home') { taken(); play.first(); }
		else if (key === 'End') { taken(); play.last(); }
		else if (key === 'o' || key === 'O') { taken(); play.overviewSet(!play.isOverview); }
		else if (key === 'p' || key === 'P') { taken(); play.pathBarSet(!play.isPathBarShown); }
		else if (/^[0-9]$/.test(key) && !event.ctrlKey && !event.metaKey && !event.altKey) { taken(); play.controlSet(true); pageFieldRef.current?.(key); }
		else if (key === 'f' || key === 'F') { taken(); fullscreenToggle(); }
		else if (key === 'Escape') { taken(); if (play.isOverview) play.overviewSet(false); else if (document.fullscreenElement) void document.exitFullscreen(); else play.exit(); }
	};
	const scopeName = store.scope.replace(/^\.doc-switch-/, '');
	return (
		<div ref={rootRef} className="slide-play" tabIndex={-1} onKeyDown={keyDown} onPointerMove={controlWake} data-control={play.isControlShown ? '' : undefined} style={{ '--slide-ratio': info.ratio }}>
			<div className="slide-play-stage">
				<figure className={`doc-switch doc-switch-${scopeName} slide-play-figure`}>
					{play.isPathBarShown ? <div className="slide-play-path"><SwitchPathBar store={store} /></div> : null}
					<div className="doc-switch-stage"><SwitchCanvas store={store} config={config} registry={slideSwitchRegistry} /></div>
					<SlideFocus key={store.pathCurrent} play={play} store={store} config={config} onClose={focusClose} />
				</figure>
			</div>
			{play.picture && <PictureDialog image={play.picture} close={play.pictureClose} />}
			{play.isOverview ? <SlideOverview store={store} pageList={play.pageList} pageAt={play.pageAt} onChoose={play.pageGo} config={config} ratio={info.ratio} /> : null}
			<div className="slide-play-control" role="toolbar" aria-label={t('Play')}>
				<button type="button" className="slide-play-button" title={t('Back (←)')} aria-label={t('Back')} onClick={play.back}><ChevronLeft size={18} /></button>
				<SlidePlayPageField play={play} openRef={pageFieldRef} focusBack={() => rootRef.current?.focus({ preventScroll: true })} />
				<button type="button" className="slide-play-button" title={t('Next (→ or Space)')} aria-label={t('Next')} onClick={play.next}><ChevronRight size={18} /></button>
				<span className="slide-play-gap" />
				<button type="button" className="slide-play-button" title={t('Every page at once (O)')} aria-label={t('Every page at once')} aria-pressed={play.isOverview} onClick={() => play.overviewSet(!play.isOverview)}><LayoutGrid size={16} /></button>
				<button type="button" className="slide-play-button" title={t('The path bar, shown or not (P)')} aria-label={t('Path bar')} aria-pressed={play.isPathBarShown} onClick={() => play.pathBarSet(!play.isPathBarShown)}><Route size={16} /></button>
				<button type="button" className="slide-play-button" title={t('The whole screen (F)')} aria-label={t('The whole screen')} aria-pressed={isFullscreen} onClick={fullscreenToggle}>{isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}</button>
				<button type="button" className="slide-play-button" title={t('End the play (Escape)')} aria-label={t('End the play')} onClick={play.exit}><X size={16} /></button>
			</div>
		</div>
	);
});

// Where the play is among its pages, typed over to go to another: a number and Enter (or Space). Escape, or a press
// anywhere else, gives what was typed up. A number past the last page goes to the last.
//   openRef      set to (digit) => the field taken, with that digit typed
//   focusBack()  the keys given back to the play
const SlidePlayPageField = observer(function SlidePlayPageField({ play, openRef, focusBack }) {
	const inputRef = useRef(null);
	// what is typed; null: the page shown
	const [text, textSet] = useState(null);
	const isTyping = text !== null;
	// the digit the field is opened with, read as it takes the focus
	const digitRef = useRef('');
	useEffect(() => {
		openRef.current = (digit) => { digitRef.current = digit; inputRef.current?.focus({ preventScroll: true }); };
		return () => { openRef.current = null; };
	}, [openRef]);
	// a press on the canvas does not take the focus from a field by itself
	useEffect(() => {
		if (!isTyping) return undefined;
		const onPointerDown = (event) => { if (event.target !== inputRef.current) focusBack(); };
		document.addEventListener('pointerdown', onPointerDown, true);
		return () => document.removeEventListener('pointerdown', onPointerDown, true);
	}, [isTyping]); // eslint-disable-line react-hooks/exhaustive-deps
	const go = () => {
		const number = Number.parseInt(text, 10);
		focusBack();
		if (number >= 1) play.pageGo(Math.min(number, play.pageCount) - 1);
	};
	const digitCount = String(play.pageCount).length;
	return (
		<span className="slide-play-count">
			<input ref={inputRef} type="text" inputMode="numeric" autoComplete="off" className="slide-play-page" style={{ width: `${digitCount + 1.4}ch` }} value={text ?? String(play.pageAt + 1)}
				aria-label={t('Go to the page of a number')} title={t('Type the number of a page, then Enter')}
				onFocus={(event) => { const digit = digitRef.current; digitRef.current = ''; textSet(digit || String(play.pageAt + 1)); if (!digit) event.target.select(); }}
				onBlur={() => textSet(null)}
				onChange={event => textSet(event.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
				onKeyDown={(event) => {
					event.stopPropagation();
					if (event.nativeEvent.isComposing) return;
					if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); go(); } else if (event.key === 'Escape') { event.preventDefault(); focusBack(); }
				}} />
			<span>/ {play.pageCount}</span>
		</span>
	);
});

function PictureDialog({ image, close }) {
	const ref = useRef(null);
	useLayoutEffect(() => {
		const dialog = ref.current;
		dialog.showModal();
		return () => dialog.close();
	}, []);
	return <dialog ref={ref} className="slide-picture-dialog" aria-label={image.alt} onCancel={close} onClick={close}>
		<img src={image.src} alt={image.alt} />
		{image.caption && <p>{image.caption}</p>}
		<button type="button" className="slide-play-button" aria-label={t('Close')}><X size={22} /></button>
	</dialog>;
}
