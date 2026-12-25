import { useLayoutEffect, useRef } from 'react';
import { observer } from 'mobx-react-lite';
import { BookOpen } from 'lucide-react';
import { CITATIONS, citationBlank, citationCheck, citationRow, citationStart } from '../project/slide-citation.js';
import { t } from '../i18n/slide-i18n.js';
import { useSlideHere } from './SlideContext.js';

const CitationCard = observer(function CitationCard({ node, editor, nodeId }) {
	const { value, path } = useSlideHere();
	const nodes = editor?.store.nodes ?? value?.sceneList?.find(scene => scene.path === path)?.diagram.nodes;
	const data = editor?.store.nodeGet(nodeId)?.data ?? node.data;
	const start = citationStart(nodes ?? [node], nodeId);
	const ref = useRef(null);
	// Measure the actual wrapped rows at page scale. No change to the saved size.
	useLayoutEffect(() => {
		const box = ref.current;
		const list = box.firstElementChild;
		const fit = () => {
			if (!box.clientHeight || !box.clientWidth) return;
			const fits = size => {
				list.style.fontSize = size + 'px';
				return list.offsetHeight <= box.clientHeight && list.scrollWidth <= box.clientWidth;
			};
			let lo = 8, hi = data.textPx ?? 16;
			if (!fits(hi) && data.fit !== false) {
				while (lo < hi) {
					const mid = Math.ceil((lo + hi) / 2);
					if (fits(mid)) lo = mid;
					else hi = mid - 1;
				}
			}
			box.toggleAttribute('data-overflow', !fits(hi));
		};
		fit();
		const watch = new ResizeObserver(fit);
		watch.observe(box);
		document.fonts?.addEventListener('loadingdone', fit);
		return () => { watch.disconnect(); document.fonts?.removeEventListener('loadingdone', fit); };
	}, [data, start, editor != null]);
	return <div ref={ref} data-node-id={nodeId} className="slide-kind slide-citations" data-editing={editor ? '' : undefined}>
		<div style={{ fontSize: data.textPx ?? 16 }}>
			{data.entries.map((entry, i) => {
				const { label, text, url, kind } = citationRow(entry, start+i, data.mode);
				return <div key={i} className="slide-source" data-kind={kind}>
					{label && <strong>{label}</strong>}
					{url && !editor ? <a href={url} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>{text}</a>
						: <span>{text || (editor ? t('Enter a reference in Selection') : '')}</span>}
				</div>;
			})}
		</div>
	</div>;
});

export const citationNodeKind = {
	type: CITATIONS, label: 'Citations',
	contract: {
		isScaleFixed: true, anchorListGet: () => [{ id: 'body', sideList: ['top','bottom','left','right'] }],
		sizeDefault: { width: 640, height: 80 }, sizeMin: { width: 80, height: 16 },
		dataNormalize: citationCheck, propertyList: [],
	},
	schema: null, Card: CitationCard,
	create: {
		description: 'Stack references to papers, URLs or datasets with automatic or custom labels.',
		icon: BookOpen, keywordList: ['reference', 'sources', 'citation', 'cite', 'url', 'doi', '参考文献', '引用'],
		nodeCreate: next => ({ id: next('citations'), renderer: { type: CITATIONS }, size: { width: 640, height: 80 },
			data: { entries: [citationBlank()], textPx: 16, fit: true, mode: 'numbers' }, handles: [] }),
	},
};
