import { isMap, isSeq, parseDocument } from 'yaml';
import { slidePictureTextHold } from '../project/slide-picture-hold.js';

// The inspector binds to raw fields. Update just the two legacy options in
// the working copy, preserving comments, user text and JSON formatting.
export function slideEditSource(text) {
	const source = slidePictureTextHold(text);
	if (!source.includes('isDeckShown') && !(source.includes('slide-toc') && source.includes('deck'))) return source;
	const document = parseDocument(source);
	const scenes = document.get('sceneList');
	if (document.errors.length || !isSeq(scenes)) return source;
	const edits = [];
	for (const scene of scenes.items) {
		const nodes = isMap(scene) && scene.getIn(['diagram', 'nodes']);
		if (!isSeq(nodes)) continue;
		for (const node of nodes.items) {
			const data = isMap(node) && node.get('data');
			if (!isMap(data)) continue;
			const type = node.getIn(['renderer', 'type']);
			if (type === 'slide-path' && !data.has('isProjectShown')) {
				const key = data.items.find(pair => pair.key?.value === 'isDeckShown')?.key;
				if (key) edits.push([key.range, 'isProjectShown']);
			}
			if (type === 'slide-toc' && data.get('scope') === 'deck') edits.push([data.get('scope', true).range, 'project']);
		}
	}
	if (!edits.length) return source;
	let result = '', cursor = 0;
	for (const [[start, end], name] of edits) {
		result += source.slice(cursor, start) + JSON.stringify(name);
		cursor = end;
	}
	return result + source.slice(cursor);
}
