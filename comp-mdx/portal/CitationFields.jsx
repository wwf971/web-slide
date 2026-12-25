import { observer } from 'mobx-react-lite';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button, Checkbox, FormControlLabel, IconButton, NumberField, SelectField, Stack, TextField, Typography } from '../slide-kit.js';
import { CITATIONS, citationBlank, citationRow, citationStart, citationUrl } from '../project/slide-citation.js';
import { t } from '../i18n/slide-i18n.js';

const opts = obj => Object.entries(obj).map(([value, label]) => ({ value, label }));

export const CitationFields = observer(function CitationFields({ editor }) {
	const store = editor.store;
	const id = store.selection?.nodeId;
	const node = id && store.nodeGet(id);
	if (!node || node.renderer.type !== CITATIONS || store.selection.connectionId) return null;
	const { data } = node;
	const rows = data.entries;
	const start = citationStart(store.nodes, id);
	const put = (key, value, groupKey) => editor.change(() => store.nodeDataSet(id, [key], value, { groupKey }));
	const edit = (i, key, value) => put('entries', rows.map((row, index) => i === index ? { ...row, [key]: value } : row), 'cite:' + id + ':' + i + ':' + key);
	const move = (i, to) => {
		const next = rows.slice();
		next.splice(to, 0, ...next.splice(i, 1));
		put('entries', next);
	};
	return <Stack spacing={1.5} sx={{ p: 1.5 }} component="fieldset" disabled={editor.isLocked || store.isStructureFixed} style={{ border: 0, minWidth: 0 }}>
		<Typography variant="subtitle2">{t('Citations')} · {rows.length}</Typography>
		<SelectField label={t('Index style')} value={data.mode ?? 'numbers'} onChange={v => put('mode', v)}
			optionList={opts({ numbers: '[1] [2]', letters: '[A] [B]', type: '[P1] [W2] [D3]', bullet: '•', none: t('No index') })} />
		<Stack direction="row" gap={1}>
			<NumberField size="small" label={t('First (0 = auto)')} min={0} max={9999} step={1} value={data.start ?? 0} onChange={v => put('start', Number(v))} />
			<NumberField size="small" label={t('Font size (px)')} min={8} max={48} step={1} value={data.textPx ?? 16} onChange={v => put('textPx', Number(v) || 16)} />
		</Stack>
		<FormControlLabel control={<Checkbox size="small" checked={data.fit !== false} onChange={e => put('fit', e.target.checked)} />} label={t('Shrink to fit')} />
		<Typography variant="caption">{t('A red line means the references need a larger box.')}</Typography>
		{rows.map((entry, i) => <Stack key={i} spacing={1}>
			<Stack direction="row" alignItems="center">
				<strong style={{ flex: 1 }}>{citationRow(entry, start+i, data.mode).label || i+1}</strong>
				<IconButton size="small" aria-label={t('Move up')} disabled={!i} onClick={() => move(i,i-1)}><ArrowUp size={15} /></IconButton>
				<IconButton size="small" aria-label={t('Move down')} disabled={i === rows.length-1} onClick={() => move(i,i+1)}><ArrowDown size={15} /></IconButton>
				<IconButton size="small" aria-label={t('Remove citation')} disabled={rows.length===1} onClick={() => put('entries', rows.filter((_,j) => i !== j))}><Trash2 size={15} /></IconButton>
			</Stack>
			<Stack direction="row" gap={1}>
				<SelectField label={t('Source type')} value={entry.kind ?? 'auto'} onChange={v => edit(i,'kind',v)}
					optionList={opts({ auto: t('Automatic'), paper: t('Publication'), web: 'Web', data: t('Dataset') })} />
				<TextField size="small" label={t('Custom index')} value={entry.index ?? ''} onChange={e => edit(i,'index',e.target.value)} />
			</Stack>
			<TextField size="small" multiline minRows={2} label={t('Reference text')} value={entry.text ?? ''} onChange={e => edit(i,'text',e.target.value)} />
			<TextField size="small" label={t('URL or DOI')} value={entry.url ?? ''} error={Boolean(entry.url && !citationUrl(entry.url))} onChange={e => edit(i,'url',e.target.value)} />
		</Stack>)}
		<Button size="small" startIcon={<Plus size={14} />} onClick={() => put('entries', [...rows,citationBlank()])}>{t('Add citation')}</Button>
	</Stack>;
});
