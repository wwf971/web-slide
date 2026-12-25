import { makeAutoObservable } from 'mobx';

// how the editor is laid out, remembered in this browser; a project read has the same resource tree, as wide
// (SlideViewer.jsx)
export class SlideEditorUiStore {
	treeWidth = 248;
	buildView = 'icon';
	buildSize = 210;
	panelWidth = 320;
	panelTab = 'selection';
	treeFoldedIdList = [];

	constructor() {
		try {
			const stored = JSON.parse(globalThis.localStorage?.getItem('slide.editor.ui') ?? 'null');
			if (stored?.buildView === 'list') this.buildView = 'list';
			if (Number.isFinite(stored?.buildSize)) this.buildSize = Math.max(130, Math.min(370, stored.buildSize));
			if (Number.isFinite(stored?.treeWidth)) this.treeWidth = stored.treeWidth;
			if (Number.isFinite(stored?.panelWidth)) this.panelWidth = stored.panelWidth;
		} catch {
			// as it is by default
		}
		makeAutoObservable(this, {}, { autoBind: true });
	}

	persist() {
		try {
			globalThis.localStorage?.setItem('slide.editor.ui', JSON.stringify({ buildView: this.buildView, buildSize: this.buildSize, treeWidth: this.treeWidth, panelWidth: this.panelWidth }));
		} catch {
			// kept for this visit only
		}
	}

	buildViewSet(view) { this.buildView = view; this.persist(); }
	buildSizeSet(size) { this.buildSize = size; this.persist(); }
	treeWidthSet(width) { this.treeWidth = width; this.persist(); }
	panelWidthSet(width) { this.panelWidth = width; this.persist(); }
	panelTabSet(tab) { this.panelTab = tab; }
	treeFoldedSet(list) { this.treeFoldedIdList = list; }
}

// how the things of Home are shown, each section on its own (icon | list), remembered in this browser
const HOME_KEY = 'slide.home.ui';
export class SlideHomeUiStore {
	viewBySection = { own: 'icon', example: 'icon', template: 'icon' };

	constructor() {
		try {
			const stored = JSON.parse(globalThis.localStorage?.getItem(HOME_KEY) ?? 'null');
			for (const section of Object.keys(this.viewBySection)) if (stored?.viewBySection?.[section] === 'list') this.viewBySection[section] = 'list';
		} catch {
			// as it is by default
		}
		makeAutoObservable(this, {}, { autoBind: true });
	}

	viewSet(section, view) {
		this.viewBySection[section] = view;
		try {
			globalThis.localStorage?.setItem(HOME_KEY, JSON.stringify({ viewBySection: this.viewBySection }));
		} catch {
			// kept for this visit only
		}
	}
}
