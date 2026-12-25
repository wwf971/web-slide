import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { SwitchSceneStill } from '../slide-external.js';
import { slideSwitchRegistry } from '../kind/slide-registry.js';
import { slideFocusLayout } from '../project/slide-focus.js';
import { t } from '../i18n/slide-i18n.js';

// The outer camera never moves. Draw the same measured scene in a clipped frame
// and animate only its local transform. No duplicate scene in the project or editor.
export const SlideFocus = observer(function SlideFocus({ play, store, config, onClose }) {
	const active = play.focus?.path === play.path ? play.focus : null;
	const [previous, keep] = useState(null);
	useEffect(() => {
		if (active) { keep(active); return; }
		if (!previous) return;
		const timer = setTimeout(() => keep(null), 450);
		return () => clearTimeout(timer);
	}, [active, previous]);
	const focus = active ?? previous;
	if (!focus) return null;
	const path = store.pathCurrent;
	const entry = store.entryGet(path);
	const scene = play.place.page?.scene;
	if (!entry?.canvas.graph || !scene) return null;
	void store.measureVersion;
	const positions = store.entryPositionsGet(entry);
	const graph = new Map(entry.canvas.graph.nodes.map(n => [n.id, n]));
	const layout = slideFocusLayout(scene.diagram.nodes, focus, id => {
		const node = graph.get(id);
		if (node && positions.has(id)) return { ...positions.get(id), ...store.nodeSizeOf(entry, node) };
	});
	if (!layout) return null;
	const { box, dx, dy, zoom, inset } = layout;
	const camera = store.boxCameraGet(path);
	const frame = {
		left: camera.x + box.x * camera.zoom, top: camera.y + box.y * camera.zoom,
		width: box.width, height: box.height, transform: 'scale(' + camera.zoom + ')',
	};
	const motion = {
		transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + zoom + ')',
		clipPath: 'inset(' + inset.map(n => n + 'px').join(' ') + ')',
	};
	return (
		<div className="slide-play-focus" style={frame}>
			<div className="slide-focus-world" style={active ? motion : undefined} inert={true}>
				<SwitchSceneStill store={store} path={path} region={box} lineRegion={active ? layout.detail : null} width={box.width} height={box.height} config={config} registry={slideSwitchRegistry} />
			</div>
			<button type="button" aria-label={t('Show the entire diagram')} disabled={!active} onClick={onClose} />
		</div>
	);
});
