import { slidePictureHold } from '../project/slide-picture-hold.js';
import { t } from '../i18n/slide-i18n.js';

// The image kind supplies its own section inside the Node tab. A file may
// finish decoding after the selection, the picture or the edit lock changed.
export function pictureSectionListGet({ nodeId, editor, store, change }) {
	if (editor.isLocked || store.isStructureFixed) return [];
	const replace = () => pictureChoose(data => {
		const node = store.nodeGet(nodeId);
		if (editor.isLocked || store.isStructureFixed || node?.renderer.type !== 'card-image') return;
		change(() => store.nodeDataSet(nodeId, [], { ...node.data, ...data }));
		// Return keyboard shortcuts (especially Undo) to the canvas after the file picker.
		editor.focusRoot?.();
	});
	return [{
		id: 'slide-picture', label: t('Picture'), isLead: true, propertyList: [],
		actionList: [{ id: 'picture-replace', label: t('Replace picture…'), act: replace }],
	}];
}

// Decode before making a history step so an unreadable file leaves the
// previous picture intact. SVGs are images, never injected as markup.
// What is handed on is the picture as an editor holds it: a large one held
// aside (project/slide-picture-hold.js), written back when the project is kept.
export function pictureChoose(onReady) {
	const input = document.createElement('input');
	input.type = 'file';
	input.accept = 'image/*,.svg';
	input.onchange = () => {
		const file = input.files?.[0];
		if (!file) return;
		const reader = new FileReader();
		reader.onload = () => {
			const image = new Image();
			image.onload = () => onReady({ src: slidePictureHold(String(reader.result)), alt: file.name }, image);
			image.src = String(reader.result);
		};
		reader.readAsDataURL(/\.svg$/i.test(file.name) ? file.slice(0, file.size, 'image/svg+xml') : file);
	};
	input.click();
}
