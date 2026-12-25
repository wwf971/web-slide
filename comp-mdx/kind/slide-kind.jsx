import { citationNodeKind } from './SlideCitations.jsx';
import { observer } from 'mobx-react-lite';
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Hash, LayoutGrid, ListTree, Milestone, Play, Presentation, Route, SquareStack } from 'lucide-react';
import { slideAnimationListGet, slideProjectInfoGet, slideLinkResolve, slideNodeDataCurrent, slidePageListGet, slidePlaceRead, slideSectionListGet, slideStateListGet } from '../project/slide-project.js';
import { slideNumberTextGet } from '../project/slide-number.js';
import { useSlideHere } from './SlideContext.js';
import './SlideKind.css';

// The kinds of the slide series (doc/slide-kind.md): cards NATIVE to the card diagram framework, because
// each needs to know where it stands among the scenes: the page it is on, the pages beside it, the states
// of its page. What a slide merely shows (words, a shape, a picture, code, a table, a formula, any block a
// document may hold) is no kind of this series: it is a kind of the base series, or a registered component
// of the page held by a card (card-comp), and works in any diagram.
//
//   slide-number     the number of the page, in a format                 data: { format?, align?, textPx?, textColor? }
//   slide-path       where the page is, as the path bar says it          data: { isProjectShown?, isStateShown?, textPx?, textColor? }
//   slide-nav        buttons to the pages beside it                      data: { buttonList?, size? }
//   slide-progress   how far the project is gone through, as a bar          data: { isSectionMarked?, color? }
//   slide-toc        the sections (or the pages of this one), the current marked    data: { scope?, isNumbered?, textPx?, textColor? }
//   slide-state      the states of the page, and its animations, as buttons  data: { isAnimationShown?, textPx? }
//
// Each is a delegate (card-diagram.md): it shows what the project says and passes a click on as a link
// (data-switch-link), which the viewport gives to whoever holds the scenes. None changes anything. What is
// pressed is drawn as a span with the role of a button, never a button element: the canvas keeps a click
// inside a button element for the card's own controls and passes no link on from it.

const sideAllList = ['left', 'right', 'top', 'bottom'];
const ALIGN_LIST = ['left', 'center', 'right'];
const ALIGN_LABEL = { left: 'Left', center: 'Center', right: 'Right' };
const COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const textPxProperty = { id: 'textPx', label: 'Size in px', kind: 'number', min: 8, max: 120, step: 1 };
const textColorProperty = { id: 'textColor', label: 'Color', kind: 'text' };

function commonCheck(data, what) {
	if (data.textPx !== undefined && !(Number.isFinite(data.textPx) && data.textPx >= 8 && data.textPx <= 120)) throw new Error(`The size of the words of ${what} is 8 to 120 px (textPx).`);
	if (data.textColor !== undefined && data.textColor !== '' && !COLOR_RE.test(String(data.textColor))) throw new Error(`The color of ${what} is a color like #1f2937 (textColor).`);
	if (data.align !== undefined && !ALIGN_LIST.includes(data.align)) throw new Error(`${what} is aligned left, center or right.`);
	return data;
}

const styleOf = (data, textPxDefault) => ({ fontSize: `${data.textPx ?? textPxDefault}px`, ...(data.textColor ? { color: data.textColor } : {}) });
const selectOf = (editor, nodeId) => (editor ? (event) => { event.stopPropagation(); editor.select(nodeId); } : undefined);
const dataOf = (node, editor, nodeId) => editor?.store.nodeGet(nodeId)?.data ?? node.data;

// ---------------------------------------------------------------- the number of the page

export const SlideNumberCard = observer(function SlideNumberCard({ node, editor, nodeId }) {
	const { value, path } = useSlideHere();
	const data = dataOf(node, editor, nodeId);
	const text = value ? slideNumberTextGet(value, path, data.format ?? '') : '';
	return (
		<div data-node-id={nodeId} className="slide-kind slide-number" data-align={data.align ?? 'right'} style={styleOf(data, 16)} onClick={selectOf(editor, nodeId)}>
			{text || (editor ? <span className="slide-kind-ghost" title="This page is not counted: it shows no number">#</span> : null)}
		</div>
	);
});

export const slideNumberNodeKind = {
	type: 'slide-number',
	label: 'Page number',
	contract: {
		isScaleFixed: true, anchorListGet: () => [{ id: 'body', sideList: sideAllList }], sizeDefault: { width: 160, height: 28 }, sizeMin: { width: 24, height: 14 },
		dataNormalize: (data) => {
			if (data.format !== undefined && typeof data.format !== 'string') throw new Error('The format of a page number is a text like {page} / {pageCount} (format).');
			return commonCheck(data, 'a page number');
		},
		propertyList: [
			{ id: 'format', label: 'Format', kind: 'text' },
			{ id: 'align', label: 'Align', kind: 'enum', valueDefault: 'right', values: ALIGN_LIST, valueLabels: ALIGN_LABEL },
			textPxProperty, textColorProperty,
		],
	},
	schema: null,
	Card: SlideNumberCard,
	create: {
		description: 'The number of the page it stands on, in the format of the project or one of its own ({page} / {pageCount}, {section}.{pageInSection}).', icon: Hash, keywordList: ['page', 'number', 'count', 'folio'],
		nodeCreate: idNext => ({ id: idNext('number'), renderer: { type: 'slide-number' }, size: { width: 160, height: 28 }, data: { align: 'right' }, handles: [] }),
	},
};

// ---------------------------------------------------------------- where the page is

// the segments of the page shown: the project (its first page), each section above it (its first page), the page,
// the state shown
function pathSegmentListGet(value, path, { isProjectShown, isStateShown }) {
	const place = slidePlaceRead(value, path);
	if (!place.page) return [];
	const pageList = slidePageListGet(value);
	const sectionList = slideSectionListGet(value);
	const segmentList = [];
	if (isProjectShown) segmentList.push({ key: 'project', label: slideProjectInfoGet(value).title || 'Project', link: 'page:first', title: 'The first page' });
	const chain = [];
	for (let section = place.page.sectionPath; section; section = section.slice(0, section.lastIndexOf('/'))) chain.unshift(section);
	for (const sectionPath of chain) {
		const first = pageList.find(page => page.sectionPath === sectionPath || page.sectionPath.startsWith(`${sectionPath}/`));
		const section = sectionList.find(one => one.path === sectionPath);
		segmentList.push({ key: `section:${sectionPath}`, label: section?.label ?? sectionPath.slice(sectionPath.lastIndexOf('/') + 1), link: first?.path ?? '', title: 'The first page of this folder' });
	}
	segmentList.push({ key: 'page', label: place.page.label, link: place.stateId ? 'state:' : '', title: place.stateId ? 'This page, whole' : '', isCurrent: !place.stateId });
	if (isStateShown && place.stateId) {
		const state = slideStateListGet(place.page.scene).find(one => one.id === place.stateId);
		segmentList.push({ key: 'state', label: state?.label ?? place.stateId, link: '', isCurrent: true });
	}
	return segmentList;
}

// Read-only previews can still receive the original saved fields.
const pathData = data => slideNodeDataCurrent('slide-path', data);

export const SlidePathCard = observer(function SlidePathCard({ node, editor, nodeId }) {
	const { value, path } = useSlideHere();
	const data = pathData(dataOf(node, editor, nodeId));
	const segmentList = value ? pathSegmentListGet(value, path, { isProjectShown: data.isProjectShown !== false, isStateShown: data.isStateShown !== false }) : [];
	return (
		<nav data-node-id={nodeId} className="slide-kind slide-path" aria-label="Where this page is" style={styleOf(data, 14)} onClick={selectOf(editor, nodeId)}>
			{segmentList.length === 0 && editor ? <span className="slide-kind-ghost">Path of the page</span> : null}
			{segmentList.map((segment, index) => (
				<span key={segment.key} className="slide-path-segment">
					{index > 0 ? <ChevronRight className="slide-path-separator" size="0.9em" aria-hidden="true" /> : null}
					{segment.link && !editor
						? <span role="button" className="slide-path-word is-link" data-switch-link={segment.link} title={segment.title}>{segment.label}</span>
						: <span className={`slide-path-word${segment.isCurrent ? ' is-current' : ''}`}>{segment.label}</span>}
				</span>
			))}
		</nav>
	);
});

export const slidePathNodeKind = {
	type: 'slide-path',
	label: 'Path bar of the page',
	contract: {
		isScaleFixed: true, anchorListGet: () => [{ id: 'body', sideList: sideAllList }], sizeDefault: { width: 520, height: 26 }, sizeMin: { width: 60, height: 14 },
		dataNormalize: data => commonCheck(pathData(data), 'a path bar'),
		propertyList: [
			{ id: 'isProjectShown', label: 'Starts with the project', kind: 'bool', valueDefault: true },
			{ id: 'isStateShown', label: 'Ends with the state', kind: 'bool', valueDefault: true },
			textPxProperty, textColorProperty,
		],
	},
	schema: null,
	Card: SlidePathCard,
	create: {
		description: 'Where the page is: the project, its section, the page and the state shown, each segment a way there. The path bar, on the page.', icon: Route, keywordList: ['path', 'breadcrumb', 'section', 'where', 'bar'],
		nodeCreate: idNext => ({ id: idNext('path'), renderer: { type: 'slide-path' }, size: { width: 520, height: 26 }, data: {}, handles: [] }),
	},
};

// ---------------------------------------------------------------- to the pages beside it

export const SLIDE_NAV_BUTTON_LIST = ['first', 'prev', 'next', 'last', 'overview'];
const NAV_BUTTON = {
	first: { link: 'page:first', label: 'The first page', Icon: ChevronFirst },
	prev: { link: 'page:prev', label: 'The page before', Icon: ChevronLeft },
	next: { link: 'page:next', label: 'The next page', Icon: ChevronRight },
	last: { link: 'page:last', label: 'The last page', Icon: ChevronLast },
	overview: { link: 'overview:', label: 'Every page at once', Icon: LayoutGrid },
};

export const SlideNavCard = observer(function SlideNavCard({ node, editor, nodeId }) {
	const { value, path } = useSlideHere();
	const data = dataOf(node, editor, nodeId);
	const buttonList = (Array.isArray(data.buttonList) && data.buttonList.length ? data.buttonList : ['prev', 'next']).filter(id => NAV_BUTTON[id]);
	const size = data.size ?? 20;
	return (
		<div data-node-id={nodeId} className="slide-kind slide-nav" role="group" aria-label="Pages" style={data.textColor ? { color: data.textColor } : undefined} onClick={selectOf(editor, nodeId)}>
			{buttonList.map((id) => {
				const { link, label, Icon } = NAV_BUTTON[id];
				// a way that leads nowhere from here (the page before the first) is drawn faint, and goes nowhere
				const isDead = Boolean(value) && id !== 'overview' && slideLinkResolve(value, path, link)?.kind !== 'path';
				return <span key={id} role="button" className="slide-nav-button" title={label} aria-label={label} aria-disabled={isDead || undefined} data-switch-link={isDead || editor ? undefined : link}><Icon size={size} aria-hidden="true" /></span>;
			})}
		</div>
	);
});

export const slideNavNodeKind = {
	type: 'slide-nav',
	label: 'Page buttons',
	contract: {
		isScaleFixed: true, anchorListGet: () => [{ id: 'body', sideList: sideAllList }], sizeDefault: { width: 84, height: 36 }, isWidthFit: true,
		dataNormalize: (data) => {
			if (data.buttonList !== undefined && !(Array.isArray(data.buttonList) && data.buttonList.every(id => SLIDE_NAV_BUTTON_LIST.includes(id)))) throw new Error(`The buttons of page buttons are some of ${SLIDE_NAV_BUTTON_LIST.join(', ')} (buttonList).`);
			if (data.size !== undefined && !(Number.isFinite(data.size) && data.size >= 10 && data.size <= 96)) throw new Error('The size of page buttons is 10 to 96 px (size).');
			return commonCheck(data, 'page buttons');
		},
		propertyList: [{ id: 'size', label: 'Icon size', kind: 'number', valueDefault: 20, min: 10, max: 96, step: 1 }, textColorProperty],
	},
	schema: null,
	Card: SlideNavCard,
	create: {
		description: 'Buttons to the page before and the next one (and, by its data, the first, the last, every page at once).', icon: Milestone, keywordList: ['next', 'previous', 'back', 'forward', 'button', 'navigate'],
		nodeCreate: idNext => ({ id: idNext('nav'), renderer: { type: 'slide-nav' }, data: { buttonList: ['prev', 'next'] }, handles: [] }),
	},
};

// ---------------------------------------------------------------- how far the project is gone through

export const SlideProgressCard = observer(function SlideProgressCard({ node, editor, nodeId }) {
	const { value, path } = useSlideHere();
	const data = dataOf(node, editor, nodeId);
	const pageList = value ? slidePageListGet(value) : [];
	const place = value ? slidePlaceRead(value, path) : null;
	const at = place?.page ? pageList.findIndex(page => page.path === place.pagePath) : -1;
	const part = pageList.length > 1 && at >= 0 ? at / (pageList.length - 1) : at === 0 ? 1 : 0;
	// where each section begins, as a part of the way
	const markList = data.isSectionMarked === false || pageList.length < 2 ? [] : pageList.map((page, index) => (index > 0 && page.sectionPath !== pageList[index - 1].sectionPath ? index / (pageList.length - 1) : null)).filter(mark => mark !== null);
	return (
		<div data-node-id={nodeId} className="slide-kind slide-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)} style={data.color ? { '--slide-progress-color': data.color } : undefined} onClick={selectOf(editor, nodeId)}>
			<span className="slide-progress-fill" style={{ width: `${part * 100}%` }} />
			{markList.map(mark => <span key={mark} className="slide-progress-mark" style={{ left: `${mark * 100}%` }} />)}
		</div>
	);
});

export const slideProgressNodeKind = {
	type: 'slide-progress',
	label: 'Progress of the project',
	contract: {
		isScaleFixed: true, anchorListGet: () => [{ id: 'body', sideList: sideAllList }], sizeDefault: { width: 1280, height: 6 }, sizeMin: { width: 40, height: 2 },
		dataNormalize: (data) => {
			if (data.color !== undefined && data.color !== '' && !COLOR_RE.test(String(data.color))) throw new Error('The color of a progress bar is a color like #2563eb (color).');
			return data;
		},
		propertyList: [{ id: 'isSectionMarked', label: 'Sections marked', kind: 'bool', valueDefault: true }, { id: 'color', label: 'Color', kind: 'text' }],
	},
	schema: null,
	Card: SlideProgressCard,
	create: {
		description: 'A bar filled as far as the project is gone through, a mark where each section begins.', icon: SquareStack, keywordList: ['progress', 'bar', 'position'],
		nodeCreate: idNext => ({ id: idNext('progress'), renderer: { type: 'slide-progress' }, size: { width: 640, height: 6 }, data: {}, handles: [] }),
	},
};

// ---------------------------------------------------------------- the contents

export const SLIDE_TOC_SCOPE_LIST = ['project', 'section'];

export const SlideTocCard = observer(function SlideTocCard({ node, editor, nodeId }) {
	const { value, path } = useSlideHere();
	const data = dataOf(node, editor, nodeId);
	const place = value ? slidePlaceRead(value, path) : null;
	const pageList = value ? slidePageListGet(value) : [];
	const isSection = data.scope === 'section';
	// the project: its sections (those with a name), each leading to its first page; the section: its pages
	const rowList = !value ? []
		: isSection
			? pageList.filter(page => page.sectionPath === (place?.page?.sectionPath ?? '')).map(page => ({ key: page.path, label: page.label, link: page.path, isCurrent: page.path === place?.pagePath, number: slideNumberTextGet(value, page.path, '{page}') }))
			: slideSectionListGet(value).filter(section => section.path && section.pageCount > 0).map((section) => {
				const first = pageList.find(page => page.sectionPath === section.path);
				return { key: section.path, label: section.label, link: first.path, isCurrent: place?.page?.sectionPath === section.path, number: slideNumberTextGet(value, first.path, '{page}') };
			});
	return (
		<ol data-node-id={nodeId} className="slide-kind slide-toc" style={styleOf(data, 20)} onClick={selectOf(editor, nodeId)}>
			{rowList.length === 0 && editor ? <li className="slide-kind-ghost">{isSection ? 'The pages of this section' : 'The sections of the project'}</li> : null}
			{rowList.map(row => (
				<li key={row.key} className={`slide-toc-row${row.isCurrent ? ' is-current' : ''}`} data-switch-link={editor ? undefined : row.link}>
					<span className="slide-toc-label">{row.label}</span>
					{data.isNumbered === false ? null : <span className="slide-toc-number">{row.number}</span>}
				</li>
			))}
		</ol>
	);
});

export const slideTocNodeKind = {
	type: 'slide-toc',
	label: 'Contents',
	contract: {
		isScaleFixed: true, anchorListGet: () => [{ id: 'body', sideList: sideAllList }], sizeDefault: { width: 420, height: 240 }, sizeMin: { width: 80, height: 30 },
		dataNormalize: (data) => {
			data = slideNodeDataCurrent('slide-toc', data);
			if (data.scope !== undefined && !SLIDE_TOC_SCOPE_LIST.includes(data.scope)) throw new Error(`The contents list the ${SLIDE_TOC_SCOPE_LIST.join(' or the ')} (scope).`);
			return commonCheck(data, 'the contents');
		},
		propertyList: [
			{ id: 'scope', label: 'Lists', kind: 'enum', valueDefault: 'project', values: SLIDE_TOC_SCOPE_LIST, valueLabels: { project: 'The sections of the project', section: 'The pages of this section' } },
			{ id: 'isNumbered', label: 'With page numbers', kind: 'bool', valueDefault: true },
			textPxProperty, textColorProperty,
		],
	},
	schema: null,
	Card: SlideTocCard,
	create: {
		description: 'The sections of the project (or the pages of this section), the current one marked, each a way to it.', icon: ListTree, keywordList: ['contents', 'toc', 'outline', 'agenda', 'sections'],
		nodeCreate: idNext => ({ id: idNext('toc'), renderer: { type: 'slide-toc' }, size: { width: 420, height: 240 }, data: { scope: 'project' }, handles: [] }),
	},
};

// ---------------------------------------------------------------- the states of the page

export const SlideStateCard = observer(function SlideStateCard({ node, editor, nodeId }) {
	const { value, path } = useSlideHere();
	const data = dataOf(node, editor, nodeId);
	const place = value ? slidePlaceRead(value, path) : null;
	const stateList = place?.page ? slideStateListGet(place.page.scene) : [];
	const animationList = place?.page && data.isAnimationShown !== false ? slideAnimationListGet(place.page.scene).filter(animation => animation.stepList.length > 0) : [];
	return (
		<div data-node-id={nodeId} className="slide-kind slide-state" role="group" aria-label="States of this page" style={styleOf(data, 14)} onClick={selectOf(editor, nodeId)}>
			{stateList.length < 2 && animationList.length === 0 && editor ? <span className="slide-kind-ghost">States of the page (add a bounding box to make one)</span> : null}
			{stateList.length > 1 ? stateList.map((state) => {
				const isCurrent = state.isDefault ? !place.stateId : place.stateId === state.id;
				return <span key={state.id} role="button" className="slide-state-button" aria-pressed={isCurrent} data-switch-link={editor ? undefined : `state:${state.isDefault ? '' : state.id}`}>{state.label}</span>;
			}) : null}
			{animationList.map(animation => <span key={animation.id} role="button" className="slide-state-button is-animation" data-switch-link={editor ? undefined : `animation:${animation.id}`}><Play size="0.85em" aria-hidden="true" />{animation.label}</span>)}
		</div>
	);
});

export const slideStateNodeKind = {
	type: 'slide-state',
	label: 'States of the page',
	contract: {
		isScaleFixed: true, anchorListGet: () => [{ id: 'body', sideList: sideAllList }], sizeDefault: { width: 320, height: 32 }, sizeMin: { width: 60, height: 18 },
		dataNormalize: data => commonCheck(data, 'the states of a page'),
		propertyList: [{ id: 'isAnimationShown', label: 'With its animations', kind: 'bool', valueDefault: true }, textPxProperty, textColorProperty],
	},
	schema: null,
	Card: SlideStateCard,
	create: {
		description: 'The states of the page as buttons (each a bounding box of it: the page seen closer), and its animations to start.', icon: Presentation, keywordList: ['state', 'zoom', 'camera', 'animation', 'switch'],
		nodeCreate: idNext => ({ id: idNext('state'), renderer: { type: 'slide-state' }, size: { width: 320, height: 32 }, data: {}, handles: [] }),
	},
};

export const slideNodeKindList = [slideNumberNodeKind, slidePathNodeKind, slideNavNodeKind, slideProgressNodeKind, slideTocNodeKind, slideStateNodeKind, citationNodeKind];
