// node --import tsx script-page/climb-map.mjs <output.svg>
// Follow the example object's live version ids. No account or browser record is read.
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'yaml';
import { iconMapNamedSvgBuild } from '../../react-doc-map-styles/main/script-data/icon-map-svg.mjs';
import { climbRecordNormalize, climbRecordByMountainGet } from '../../react-doc-map-styles/main/comp-mdx/climb-log/ClimbRecord.ts';
const root = new URL('../../react-doc-map-styles/main/.doc-page/object-frontend/w7jh8ton1i7--Hyakumeizan/item/example/', import.meta.url);
const read = name => readFileSync(new URL(name, root), 'utf8');
const { assetList } = parse(read('item-list.yaml'));
function asset(key) {
	const { kind, itemId } = assetList.find(item => item.key === key);
	const dir = kind + '/' + itemId + '/';
	const { versionIdHead, fileExt } = parse(read(dir + 'item.yaml'));
	return JSON.parse(read(dir + versionIdHead + '.' + fileExt));
}
const record = climbRecordNormalize(asset('record-tryout'));
const set = asset('hyakumeizan');
// Keep the slide owner's additional summit separate from the shared tryout record.
const climbed = new Set(climbRecordByMountainGet(record).keys());
climbed.add('nasu');
// JMA volcano bulletins for the week ending 2026-12-21, including Level 1.
// https://www.data.jma.go.jp/vois/data/report/activity_info/index.html
const map = iconMapNamedSvgBuild(set, asset(set.baseMap), [...climbed], {
	whitePennants: true,
	smoke: ['tokachi', 'asama', 'aso', 'kirishima'],
	planned: ['nantai', 'nikko-shirane'],
});
if (map.count !== 100 || map.legend.length !== 5) throw new Error('Review the Japanese page legend for the new record.');
writeFileSync(process.argv[2], map.text);
console.log(map.count, map.legend);
