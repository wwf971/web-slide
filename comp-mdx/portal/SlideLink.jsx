import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Link2, Unlink } from 'lucide-react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, TextField, Tooltip } from '../slide-kit.js';
import { linkIconSource, linkSelection, linkSelectionSet } from '../project/slide-link.js';
import { slidePictureSrcIsOwn } from '../project/slide-picture-hold.js';
import { t } from '../i18n/slide-i18n.js';

export function linkDialogOpen(editor, canvas = editor.session.panel.card?.editor) {
	if (!canvas || canvas.isLocked || canvas.store.isStructureFixed) return;
	const items = linkSelection(canvas.store);
	if (items.length) editor.dialogOpen('link', { canvas, items });
}

export const LinkButton = observer(function LinkButton({ editor }) {
	const canvas = editor.session.panel.card?.editor;
	const disabled = !canvas || canvas.isLocked || canvas.store.isStructureFixed || !canvas.store.selectKeyList.length;
	return <Tooltip title={t('Edit link (Ctrl/⌘ + K)')}><span>
		<IconButton size="small" aria-label={t('Edit link')} disabled={disabled} onClick={() => linkDialogOpen(editor)}><Link2 size={17} /></IconButton>
	</span></Tooltip>;
});

export const LinkDialog = observer(function LinkDialog({ editor }) {
	const { canvas, items, position } = editor.dialogParam;
	const common = items.every(item => item.link === items[0].link) ? items[0]?.link : '';
	const [value, setValue] = useState(common || '');
	const [kind, setKind] = useState('next');
	const link = value.trim();
	const valid = /^(?:\/(?!\/).+|https?:\/\/[^\s]+|mailto:[^\s]+|page:(next|prev|first|last|\d+)|overview:|(?:state|focus|box|animation|picture):.*)$/i.test(link);
	const save = destination => {
		if (position) {
			const node = { id: 'link-' + crypto.randomUUID(), renderer: { type: 'card-image' },
				position: { x: Math.round(position.x), y: Math.round(position.y) }, size: { width: 32, height: 32 },
				data: { src: linkIconSource(kind), alt: destination }, handles: [], link: destination };
			canvas.change(() => canvas.store.changeApply(doc => doc.addIn(['nodes'], doc.createNode(node))));
			if (canvas.store.nodeGet(node.id)) canvas.select(node.id);
		} else linkSelectionSet(canvas, items, destination);
		editor.dialogClose();
		canvas.focusRoot?.();
	};
	const choices = [['page:first', t('First page')], ['page:prev', t('Previous page')], ['page:next', t('Next page')], ['page:last', t('Last page')],
		['overview:', t('Every page at once (O)')],
		...canvas.store.nodes.filter(node => node.renderer?.type === 'card-image' && slidePictureSrcIsOwn(node.data.src))
			.map(node => ['picture:' + node.id, t('Open picture') + ' · ' + node.id]),
		...editor.pageList.map(page => [page.path, page.label + ' · ' + page.path])];
	return <Dialog open onClose={editor.dialogClose} fullWidth maxWidth="sm">
		<form onSubmit={event => { event.preventDefault(); if (valid) save(link); }}>
			<DialogTitle>{position ? t('SVG link icon') : t('Edit link')}</DialogTitle>
			<DialogContent sx={{ display: 'grid', gap: 2, pt: '12px !important' }}>
				{position && <div className="slide-build-tools" style={{ justifyContent: 'flex-start' }}>
					{['next', 'external', 'back', 'reset'].map(id => <IconButton type="button" key={id} aria-pressed={kind === id} onClick={() => setKind(id)}>
						<img src={linkIconSource(id)} alt={id} width="24" height="24" />
					</IconButton>)}
				</div>}
				<TextField select size="small" label={t('Page or navigation')} value={choices.some(([key]) => key === link) ? link : ''} onChange={event => setValue(event.target.value)}>
					{choices.map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
				</TextField>
				<TextField autoFocus fullWidth size="small" label={t('Destination or URL')} placeholder="https://" value={value} error={Boolean(link) && !valid} onChange={event => setValue(event.target.value)} />
			</DialogContent>
			<DialogActions>
				{items.some(item => item.link) && <Button color="error" startIcon={<Unlink size={15}/>} onClick={() => save('')}>{t('Remove link')}</Button>}
				<Button onClick={editor.dialogClose}>{t('Cancel')}</Button>
				<Button variant="contained" type="submit" disabled={!valid}>{t('Apply')}</Button>
			</DialogActions>
		</form>
	</Dialog>;
});
