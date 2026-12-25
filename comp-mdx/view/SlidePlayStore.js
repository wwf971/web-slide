import { makeAutoObservable, runInAction } from 'mobx';
import { slideAnimationListGet, slideLinkResolve, slidePageListGet, slidePlaceRead, slideStatePathOf } from '../project/slide-project.js';

// A project being played (doc/slide-play.md): where it is, and what the keys, the buttons and the links of
// its pages do. It drives the store of the scenes (the switch layer's SwitchStore: pathSet), and knows what
// a project adds: the order of its pages, the states of a page, its animations.
//
//   Next   the next step of the animation of the page that goes by Next, when it has one and is not through;
//          else the next page
//   Back   the step before of that animation; else the page before
//   an animation of a page (a way through its states said beforehand):
//     start: next    one step at each Next, as above
//     start: enter   run by itself when the page is arrived at
//     start: link    run when something of the page asks (a link animation:{id})
//   a step lasts its own seconds (the provider's transition reads them from transitionRef) and is held its
//   hold before the next one, in an animation that runs by itself
export class SlidePlayStore {
	isOverview = false;
	isPathBarShown = false;
	isControlShown = true;
	focus = null;
	picture = null;
	pictureClose() { this.picture = null; }
	// the animation running by itself: { pagePath, id, stepAt }
	animation = null;
	// how far the page's animation by Next is gone: -1 before its first step
	walkAt = -1;
	walkPagePath = '';

	constructor({ value, store, transitionRef, onExit = null, onPathChange = null }) {
		this.value = value;
		this.store = store;
		this.transitionRef = transitionRef;
		this.onExit = onExit;
		this.onPathChange = onPathChange;
		this.timer = 0;
		this.runToken = 0;
		makeAutoObservable(this, { value: false, store: false, transitionRef: false, onExit: false, onPathChange: false, timer: false, runToken: false }, { autoBind: true });
	}

	dispose() {
		this.animationStop();
	}

	valueSet(value) { this.value = value; }

	get path() { return String(this.store.pathCurrent ?? '').split('@')[0]; }
	get place() { return slidePlaceRead(this.value, this.path); }
	get pageList() { return slidePageListGet(this.value); }
	get pageAt() { return this.place.page ? this.pageList.findIndex(page => page.path === this.place.pagePath) : -1; }
	get pageCount() { return this.pageList.length; }
	// the animation of the page shown that goes by Next
	get walk() { return this.place.page ? slideAnimationListGet(this.place.page.scene).find(animation => animation.start === 'next' && animation.stepList.length > 0) ?? null : null; }

	// to a path of the project, the step lasting its seconds (null: the layer's own)
	async go(path, { second = null, isAnimation = false } = {}) {
		this.pictureClose();
		this.focus = null;
		if (!isAnimation) this.animationStop();
		this.transitionRef.current = second === null ? null : { secondMorph: second, secondCamera: second };
		const pageBefore = this.place.pagePath;
		const isDone = await this.store.pathSet(path);
		this.transitionRef.current = null;
		runInAction(() => {
			const pageNow = this.place.pagePath;
			this.onPathChange?.(this.path);
			if (isDone && pageNow && pageNow !== pageBefore) this.enterRun();
		});
		return isDone;
	}

	pageGo(index) {
		const page = this.pageList[index];
		if (!page) return false;
		this.isOverview = false;
		this.walkAt = -1;
		this.walkPagePath = page.path;
		void this.go(page.path);
		return true;
	}

	// how far the walk by Next is gone is of the page shown: another page (reached by a link, the overview,
	// the path bar) starts its own from the beginning
	walkSync() {
		if (this.walkPagePath === this.place.pagePath) return;
		this.walkPagePath = this.place.pagePath;
		this.walkAt = -1;
	}

	next() {
		if (this.isOverview) { this.isOverview = false; return; }
		this.walkSync();
		const walk = this.walk;
		if (walk && this.walkAt < walk.stepList.length - 1) {
			this.walkAt += 1;
			const step = walk.stepList[this.walkAt];
			void this.go(slideStatePathOf(this.place.pagePath, step.state), { second: step.second });
			return;
		}
		if (this.pageAt < this.pageCount - 1) this.pageGo(this.pageAt + 1);
	}

	back() {
		this.walkSync();
		const walk = this.walk;
		if (walk && this.walkAt >= 0) {
			this.walkAt -= 1;
			const step = this.walkAt >= 0 ? walk.stepList[this.walkAt] : null;
			void this.go(slideStatePathOf(this.place.pagePath, step?.state ?? ''), { second: walk.stepList[this.walkAt + 1]?.second ?? null });
			return;
		}
		if (this.pageAt > 0) this.pageGo(this.pageAt - 1);
	}

	first() { this.pageGo(0); }
	last() { this.pageGo(this.pageCount - 1); }

	// ------------------------------------------------------------ animations that run by themselves

	animationStop() {
		this.runToken += 1;
		clearTimeout(this.timer);
		this.timer = 0;
		this.animation = null;
	}

	// an animation of the page shown, by its id: its steps one after another, each held its hold
	animationRun(id) {
		const pagePath = this.place.pagePath;
		const animation = this.place.page ? slideAnimationListGet(this.place.page.scene).find(one => one.id === id) : null;
		if (!animation || animation.stepList.length === 0) return false;
		this.animationStop();
		const token = this.runToken;
		this.animation = { pagePath, id, stepAt: -1 };
		const stepRun = async (index) => {
			if (token !== this.runToken) return;
			const at = index % animation.stepList.length;
			const step = animation.stepList[at];
			runInAction(() => { this.animation = { pagePath, id, stepAt: at }; });
			await this.go(slideStatePathOf(pagePath, step.state), { second: step.second, isAnimation: true });
			if (token !== this.runToken) return;
			const isLast = index + 1 >= animation.stepList.length;
			if (isLast && !animation.isLoop) { runInAction(() => { this.animation = null; }); return; }
			this.timer = setTimeout(() => { void stepRun(index + 1); }, Math.max(0, step.hold) * 1000);
		};
		void stepRun(0);
		return true;
	}

	// the animation of a page that starts when the page is arrived at
	enterRun() {
		const animation = this.place.page ? slideAnimationListGet(this.place.page.scene).find(one => one.start === 'enter' && one.stepList.length > 0) : null;
		if (!animation) return;
		const id = animation.id;
		const token = this.runToken;
		// after the page has been seen a moment
		this.timer = setTimeout(() => { if (token === this.runToken) this.animationRun(id); }, 700);
	}

	// ------------------------------------------------------------ links, and what is shown over the page

	// a link of a page that is no path of the scenes: true when the project took it (the host of the viewport)
	linkOpen(link) {
		const found = slideLinkResolve(this.value, this.path, link);
		if (!found) return false;
		if (found.kind === 'path') void this.go(found.path);
		else if (found.kind === 'picture') {
			this.animationStop();
			this.focus = null;
			this.picture = found.image;
		}
		else if (found.kind === 'focus') {
			const next = found.focus;
			this.focus = next && (next.frame !== this.focus?.frame || next.part !== this.focus?.part)
				? { ...next, path: this.path } : null;
		}
		else if (found.kind === 'animation') this.animationRun(found.id);
		else if (found.kind === 'overview') this.overviewSet(true);
		else if (found.kind === 'url') window.open(found.url, '_blank', 'noopener');
		return true;
	}

	overviewSet(isOverview) {
		if (isOverview) this.animationStop();
		this.isOverview = Boolean(isOverview);
	}

	pathBarSet(isShown) { this.isPathBarShown = Boolean(isShown); }
	controlSet(isShown) { this.isControlShown = Boolean(isShown); }
	// the page it ends at is told: the place it goes back to may open there
	exit() { this.animationStop(); this.onExit?.(this.path); }
}
