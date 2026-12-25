// A focus link names a frame and a detail in the same diagram. Both may be groups.
// The switch store knows the measured bounds of the leaves, including wrapped text.
export function slideFocusLayout(nodes, { frame, part }, rectOf) {
	const byId = new Map(nodes.map(n => [n.id, n]));
	function bounds(id) {
		const seen = new Set();
		let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
		function visit(key) {
			if (seen.has(key)) return;
			seen.add(key);
			const members = byId.get(key)?.group?.nodeIdList;
			if (members) return members.forEach(visit);
			const r = rectOf(key);
			if (!r || ![r.x, r.y, r.width, r.height].every(Number.isFinite) || r.width <= 0 || r.height <= 0) return;
			left = Math.min(left, r.x);
			top = Math.min(top, r.y);
			right = Math.max(right, r.x + r.width);
			bottom = Math.max(bottom, r.y + r.height);
		}
		visit(id);
		return right > left ? { x: left, y: top, width: right - left, height: bottom - top } : null;
	}
	const box = bounds(frame), detail = bounds(part);
	if (!box || !detail) return null;
	const x = detail.x - box.x, y = detail.y - box.y;
	const right = box.width - x - detail.width, bottom = box.height - y - detail.height;
	if (Math.min(x, y, right, bottom) < -0.5) return null;
	const zoom = Math.min(6, box.width / detail.width, box.height / detail.height);
	return {
		box, detail, zoom,
		dx: box.width / 2 - (x + detail.width / 2) * zoom,
		dy: box.height / 2 - (y + detail.height / 2) * zoom,
		inset: [y, right, bottom, x].map(v => Math.max(0, v)),
	};
}
