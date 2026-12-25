import { CitationFields } from './CitationFields.jsx';
import { linkSelection } from '../project/slide-link.js';
import { useDeferredValue, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Frame, Play, Plus, Trash2, Wrench } from 'lucide-react';
import { DiagramEditCardContent } from '../slide-external.js';
import { Alert, Button, FormControlLabel, IconButton, MenuItem, NumberField, SelectField, Stack, Switch, Tab, Tabs, TextField, Tooltip, Typography } from '../slide-kit.js';
import { SLIDE_ANIMATION_START_LIST, SLIDE_ASPECT_LIST } from '../project/slide-project.js';
import { SLIDE_NUMBER_FORMAT_LIST, slideNumberTextGet } from '../project/slide-number.js';
import { t } from '../i18n/slide-i18n.js';

// The edit panel of the editor (doc/slide-portal.md#the-edit-panel), at the right of the canvas:
//   Selection   the properties of what is selected on the canvas: the edit card of the card diagram
//               framework, docked here (what a card says is still typed on the card)
//   Page        what the page on the canvas is as a slide: its name, whether it is counted, a number of its
//               own, its states, its animations, its notes, what of it does not fit the project
//   Project        the project: its title, the shape of its pages, how its pages are numbered
//   …           the tabs the features of the framework bring (Structure, of the drawing tools)
export const SLIDE_PANEL_TAB_OWN = 'slide-panel';

const fieldProps = { size: 'small', fullWidth: true, slotProps: { inputLabel: { shrink: true } } };

export const SlidePanel = observer(function SlidePanel({ editor, ui }) {
	const panel = editor.session.panel;
	const featureTabList = panel.tabListSorted.filter(tab => tab.id !== SLIDE_PANEL_TAB_OWN);
	const tabId = ['selection', 'page', 'project', ...featureTabList.map(tab => `feature:${tab.id}`)].includes(ui.panelTab) ? ui.panelTab : 'selection';
	const featureTab = featureTabList.find(tab => `feature:${tab.id}` === tabId);
	return (
		<aside className="slide-panel" aria-label={t('Edit panel')}>
			<Tabs value={tabId} onChange={(_event, value) => ui.panelTabSet(value)} variant="scrollable" scrollButtons={false} className="slide-panel-tabs">
				<Tab value="selection" label={t('Selection')} />
				<Tab value="page" label={t('Page')} />
				<Tab value="project" label={t('Project')} />
				{featureTabList.map(tab => <Tab key={tab.id} value={`feature:${tab.id}`} label={tab.label} />)}
			</Tabs>
			<div className="slide-panel-body" data-tab={tabId}>
				{tabId === 'selection' ? <PanelSelection panel={panel} /> : null}
				{tabId === 'page' ? <PanelPage editor={editor} /> : null}
				{tabId === 'project' ? <PanelProject editor={editor} /> : null}
				{featureTab ? <div className="slide-panel-feature doc-vis-panel-body is-card-floating">{featureTab.Head ? <div className="slide-panel-feature-head"><featureTab.Head panel={panel} /></div> : null}<featureTab.Body panel={panel} /></div> : null}
			</div>
			{tabId === 'selection' ? <PanelOutput panel={panel} /> : null}
		</aside>
	);
});

// the edit card of what is selected on the canvas (the first source of the panel answering one)
const PanelSelection = observer(function PanelSelection({ panel }) {
	// The selection outline can paint before the property form is reconciled.
	// Fields on the same object must still reflect each keystroke immediately.
	const current = panel.card;
	const key = current?.editor.store.display;
	const deferredKey = useDeferredValue(key);
	const deferredCard = useDeferredValue(current);
	const pending = key !== deferredKey && current?.editor.store === deferredCard?.editor.store;
	return <div style={{ height: '100%' }} inert={pending || undefined}><SelectionForm card={pending ? deferredCard : current} /></div>;
});

const SelectionForm = observer(function SelectionForm({ card }) {
	return (
		<div className={`slide-panel-card doc-vis-panel-card doc-vis-card-panel doc-edit-popup${card && !card.model.tabList.length ? ' is-values' : ''}`}>
			{card && <CitationFields editor={card.editor} />}
			{card ? <DiagramEditCardContent editor={card.editor} model={card.model} onClose={null} headActionList={card.headActionList ?? []} /> : <p className="doc-note slide-panel-empty">{t('Select something on the page: its properties are edited here.')}</p>}
		</div>
	);
});

// what is shown of the selection in what is taken away (read here, so the panel around it is not drawn again
// whenever the card of the selection is made anew)
const PanelOutput = observer(function PanelOutput({ panel }) {
	const canvas = panel.card?.editor;
	return canvas ? <OutputField canvas={canvas} /> : null;
});

const OutputField = observer(function OutputField({ canvas }) {
	const { store } = canvas;
	const items = linkSelection(store).filter(item => store[item.path[0]][item.path[1]].renderer?.type !== 'scene-box');
	if (!items.length || canvas.isLocked || store.isStructureFixed) return null;
	const selected = items.map(item => store[item.path[0]][item.path[1]]);
	const image = selected.length === 1 && selected[0].renderer?.type === 'card-image';
	const mode = selected.every(item => item.slideVisibility === selected[0].slideVisibility) ? selected[0].slideVisibility || 'all' : '';
	const set = (key, value) => canvas.change(() => store.changeApply(doc => {
		for (const item of items) {
			if (doc.getIn([...item.path, 'id']) !== item.id) throw new Error('Selection changed');
			const path = [...item.path, key];
			if (value) doc.setIn(path, value);
			else doc.deleteIn(path);
		}
	}));
	return <Stack spacing={1} sx={{ p: 1.5, borderTop: 1, borderColor: 'divider' }}>
		<TextField {...fieldProps} select label={t('Visibility')} value={mode} onChange={event => set('slideVisibility', event.target.value === 'all' ? '' : event.target.value)}>
			<MenuItem value="all">{t('Always show')}</MenuItem>
			<MenuItem value="interactive">{t('Hide in PDF and print')}</MenuItem>
			<MenuItem value="play">{t('Hide in all exports')}</MenuItem>
			{(image || mode === 'popup') && <MenuItem value="popup" disabled={!image}>{t('Popup only')}</MenuItem>}
		</TextField>
		{image && mode === 'popup' && <TextField {...fieldProps} multiline maxRows={3} label={t('Popup caption')} value={selected[0].slideCaption || ''}
			helperText={t('Link a button to this picture with Ctrl/⌘ + K.')} onChange={event => set('slideCaption', event.target.value)} />}
	</Stack>;
});

const PanelPage = observer(function PanelPage({ editor }) {
	const page = editor.page;
	if (!page) return <p className="doc-note slide-panel-empty">{t('No page is on the canvas.')}</p>;
	const isLocked = !editor.isEditable;
	const slide = page.scene.slide ?? {};
	const problemList = editor.problemList.filter(problem => problem.pagePath === page.path);
	const stateList = editor.stateList;
	return (
		<Stack spacing={1.5} className="slide-panel-form">
			<TextCommit label={t('Name of the page')} value={page.label} disabled={isLocked} onCommit={name => editor.pageLabelSet(page.path, name)} />
			<div className="slide-panel-fact"><span>{t('Path')}</span><span>{page.path}</span></div>
			<div className="slide-panel-fact"><span>{t('Page number')}</span><span>{slideNumberTextGet(editor.value, page.path) || t('none')}</span></div>
			<FormControlLabel control={<Switch size="small" checked={page.isCounted} disabled={isLocked} onChange={event => editor.pageSlideSet(page.path, 'number.isCounted', event.target.checked ? '' : false)} />} label={t('Counted in the page numbers')} />
			<TextField {...fieldProps} label={t('A number of its own (shown as it is)')} placeholder={t('by the project')} value={page.text} disabled={isLocked} onChange={event => editor.pageSlideSet(page.path, 'number.text', event.target.value, { groupKey: `number-text:${page.path}` })} />

			<PanelHead title={t('States')} hint={t('A state is a box of the page: the page seen closer. Its path is the page\'s, then its id.')} action={isLocked ? null : <Tooltip title={t('New state: a box to place over a part of the page')}><IconButton size="small" aria-label={t('New state')} onClick={() => editor.stateAdd(page.path)}><Plus size={15} /></IconButton></Tooltip>} />
			{stateList.length === 0 ? <Alert severity="warning" action={isLocked ? null : <Button size="small" onClick={() => editor.boxAdd(page.path)}>{t('Give it a box')}</Button>}>{t('This page has no box.')}</Alert> : null}
			{stateList.map(state => (
				<div key={state.id} className="slide-panel-row">
					<Frame size={14} aria-hidden="true" />
					<TextCommit value={state.label} disabled={isLocked} ariaLabel={t('Name of the state')} onCommit={name => editor.stateLabelSet(page.path, state.id, name)} />
					<span className="slide-panel-row-note">{state.isDefault ? t('the page') : state.id}</span>
					{state.isDefault || isLocked ? null : <Tooltip title={t('Delete the state')}><IconButton size="small" aria-label={t('Delete the state')} onClick={() => editor.stateRemove(page.path, state.id)}><Trash2 size={14} /></IconButton></Tooltip>}
				</div>
			))}
			{problemList.filter(problem => problem.kind === 'box-ratio').map(problem => (
				<Alert key={problem.nodeId} severity="warning" action={isLocked ? null : <Button size="small" startIcon={<Wrench size={13} />} onClick={() => editor.boxFit(page.path, problem.nodeId)}>{t('Fit')}</Button>}>{problem.message}</Alert>
			))}

			<PanelHead title={t('Animations')} hint={t('A way through the states of the page, said beforehand.')} action={isLocked ? null : <Tooltip title={t('New animation: through every state, and back')}><IconButton size="small" aria-label={t('New animation')} onClick={() => editor.animationAdd(page.path)}><Plus size={15} /></IconButton></Tooltip>} />
			{editor.animationList.length === 0 ? <Typography variant="body2" color="text.secondary">{t('None. Add states first, then an animation through them.')}</Typography> : null}
			{editor.animationList.map(animation => <PanelAnimation key={animation.id} editor={editor} page={page} animation={animation} isLocked={isLocked} />)}
			{problemList.filter(problem => problem.kind === 'animation-state').map((problem, index) => <Alert key={index} severity="warning">{problem.message}</Alert>)}

			<PanelHead title={t('Notes')} hint={t('For whoever presents: never shown on the page.')} />
			<TextField {...fieldProps} multiline minRows={3} value={slide.note ?? ''} disabled={isLocked} placeholder={t('What to say on this page')} onChange={event => editor.pageSlideSet(page.path, 'note', event.target.value, { groupKey: `note:${page.path}` })} />
		</Stack>
	);
});

// the page itself among the states a step may go to (its state is written '')
const STATE_PAGE = '~page';

const startLabelOf = start => ({ link: t('When something of the page asks (a link)'), next: t('Step by step, at each Next'), enter: t('By itself, when the page is shown') }[start]);

const PanelAnimation = observer(function PanelAnimation({ editor, page, animation, isLocked }) {
	const stateOptionList = editor.stateList.map(state => ({ value: state.isDefault ? STATE_PAGE : state.id, label: state.isDefault ? t('The page, whole') : state.label }));
	const change = fn => editor.animationChange(page.path, animation.id, (one) => { fn(one); return one; });
	const stepSet = (index, key, value) => change((one) => { one.stepList[index] = { ...(typeof one.stepList[index] === 'string' ? { state: one.stepList[index] } : one.stepList[index]), [key]: value }; });
	return (
		<div className="slide-panel-animation">
			<div className="slide-panel-row">
				<Play size={14} aria-hidden="true" />
				<TextField size="small" variant="standard" value={animation.label} disabled={isLocked} aria-label={t('Name of the animation')} onChange={event => change((one) => { one.label = event.target.value; })} sx={{ flex: 1 }} />
				<span className="slide-panel-row-note">{animation.id}</span>
				{isLocked ? null : <Tooltip title={t('Delete the animation')}><IconButton size="small" aria-label={t('Delete the animation')} onClick={() => editor.animationRemove(page.path, animation.id)}><Trash2 size={14} /></IconButton></Tooltip>}
			</div>
			<SelectField label={t('Starts')} value={animation.start} disabled={isLocked} onChange={value => change((one) => { one.start = value; })} optionList={SLIDE_ANIMATION_START_LIST.map(start => ({ value: start, label: startLabelOf(start) }))} />
			<FormControlLabel control={<Switch size="small" checked={animation.isLoop} disabled={isLocked} onChange={event => change((one) => { if (event.target.checked) one.isLoop = true; else delete one.isLoop; })} />} label={t('Again from its first step, without end')} />
			<ol className="slide-panel-step-list">
				{animation.stepList.map((step, index) => (
					<li key={index} className="slide-panel-step">
						<span className="slide-panel-step-number">{index + 1}</span>
						<div className="slide-panel-step-fields">
							<SelectField label={t('Goes to')} value={step.state || STATE_PAGE} disabled={isLocked} onChange={value => stepSet(index, 'state', value === STATE_PAGE ? '' : value)} optionList={stateOptionList} />
							<div className="slide-panel-step-times">
								<NumberField size="small" label={t('Way, seconds')} value={step.second} min={0} max={10} step={0.1} disabled={isLocked} onChange={value => stepSet(index, 'second', value === '' ? 0.6 : value)} />
								<NumberField size="small" label={t('Held, seconds')} value={step.hold} min={0} max={60} step={0.5} disabled={isLocked} onChange={value => stepSet(index, 'hold', value === '' ? 1 : value)} />
							</div>
						</div>
						{isLocked ? null : <IconButton size="small" aria-label={t('Delete the step')} onClick={() => change((one) => { one.stepList.splice(index, 1); })}><Trash2 size={13} /></IconButton>}
					</li>
				))}
			</ol>
			{isLocked ? null : <Button size="small" startIcon={<Plus size={13} />} onClick={() => change((one) => { one.stepList.push({ state: '', second: 0.6, hold: 1 }); })}>{t('Step')}</Button>}
		</div>
	);
});

const PanelProject = observer(function PanelProject({ editor }) {
	const info = editor.info;
	const isLocked = !editor.isEditable;
	const numbering = info.numbering;
	const formatList = SLIDE_NUMBER_FORMAT_LIST.some(one => one.format === (numbering.format ?? '{page}')) ? SLIDE_NUMBER_FORMAT_LIST : [...SLIDE_NUMBER_FORMAT_LIST, { format: numbering.format, label: numbering.format }];
	return (
		<Stack spacing={1.5} className="slide-panel-form">
			<TextField {...fieldProps} label={t('Project title')} value={info.title} disabled={isLocked} onChange={event => editor.projectSet('title', event.target.value || 'Untitled project', { groupKey: 'project-title' })} />
			<SelectField label={t('Shape of every page')} value={info.aspect} disabled={isLocked} onChange={value => editor.aspectSet(value)}
				optionList={(SLIDE_ASPECT_LIST.some(one => one.id === info.aspect) ? SLIDE_ASPECT_LIST : [...SLIDE_ASPECT_LIST, { id: info.aspect, label: info.aspect }]).map(one => ({ value: one.id, label: t(one.label) }))} />
			<div className="slide-panel-fact"><span>{t('Pages')}</span><span>{editor.pageList.length}</span></div>
			<div className="slide-panel-fact"><span>{t('Size of a page')}</span><span>{info.pageSize.width} × {info.pageSize.height}</span></div>

			<PanelHead title={t('Page numbers')} hint={t('How a page number card writes the number of its page, unless it says its own format.')} />
			<SelectField label={t('Format')} value={numbering.format ?? '{page}'} disabled={isLocked} onChange={value => editor.projectSet('slide.numbering.format', value)} optionList={formatList.map(one => ({ value: one.format, label: `${one.label}    ${one.format}` }))} />
			<TextField {...fieldProps} label={t('Format, typed')} value={numbering.format ?? '{page}'} disabled={isLocked} helperText={t('{page} {pageCount} {section} {pageInSection} {sectionLabel} {pageLabel} {title}; {page:02} {page:roman} {page:alpha}')} onChange={event => editor.projectSet('slide.numbering.format', event.target.value, { groupKey: 'numbering-format' })} />
			<NumberField size="small" label={t('The first counted page is number')} value={Number.isInteger(numbering.start) ? numbering.start : 1} min={0} max={9999} step={1} disabled={isLocked} onChange={value => editor.projectSet('slide.numbering.start', value === '' ? 1 : value)} />
			{editor.problemList.length ? <Alert severity="warning">{t('{count} things of this project do not fit it: see the page each is on.', { count: editor.problemList.length })}</Alert> : null}
		</Stack>
	);
});

// a name typed and kept when the field is left (or Enter): a name written into the page at every letter would
// draw the page again at every letter, and a name is kept without the spaces around it, so one written at
// every letter could never have a space typed at its end (the name of a page lost the space before its next word).
// label: a field with its label over it, as the others of the form; without one, a line of a row
function TextCommit({ value, onCommit, disabled, ariaLabel, label }) {
	const [draft, draftSet] = useState(null);
	const commit = () => {
		const text = String(draft ?? '').trim();
		if (draft !== null && text && text !== value) onCommit(text);
		draftSet(null);
	};
	return <TextField {...(label ? { ...fieldProps, label } : { size: 'small', variant: 'standard', 'aria-label': ariaLabel, sx: { flex: 1 } })} value={draft ?? value} disabled={disabled}
		onChange={event => draftSet(event.target.value)} onBlur={commit}
		onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.querySelector('input')?.blur(); else if (event.key === 'Escape') { event.stopPropagation(); draftSet(null); } }} />;
}

function PanelHead({ title, hint, action }) {
	return (
		<div className="slide-panel-head">
			<div>
				<Typography variant="subtitle2">{title}</Typography>
				{hint ? <Typography variant="caption" color="text.secondary">{hint}</Typography> : null}
			</div>
			{action}
		</div>
	);
}
