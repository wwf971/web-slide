// node script-page/self-jp.mjs [map.svg hobby.json [editor.png map-styles.json]]
// Only the fictional sample is included in the built-in library.
import { readFileSync, writeFileSync } from 'node:fs';
import { SLIDE_ICON_INK as ink, slidePolygonBuild, slideShapeBuild } from '../comp-mdx/project/slide-icon.js';
import { figureSrc, route, corner } from './research-figures.mjs';
import { searchExample } from './route-search.mjs';
import { templateBuild } from '../comp-mdx/project/slide-template.js';

const lilac = '#DFD5F5B8', gold = '#FAE9BDB8', blue = '#CEE4F6B8', green = '#CBE9DEB8', rose = '#F6B4B0';
const dim = '#63637E';
const project = { version: 1, title: '自己紹介の例', featureList: ['parametric-canvas'], slide: { formatVersion: 1, aspect: '16:9', pageWidth: 1280, sectionList: [{ path: '/self-jp', label: 'self-jp' }] }, sceneList: [] };
let nodes;
function add(node) {
	if (nodes.some(item => item.id === node.id)) throw new Error('Duplicate node ' + node.id);
	nodes.push(node);
	return node.id;
}
function group(id, name, ...nodeIdList) { return add({ id, renderer: { type: 'group' }, data: { name }, group: { nodeIdList }, handles: [] }); }
function words(id, text, x, y, width, textPx, bold = false, color = ink, align = 'left') {
	return add({ id, renderer: { type: 'text' }, position: { x, y }, size: { width, height: 'auto' }, depth: 3,
		data: { text, textPx, weight: bold ? 'bold' : 'normal', align, textColor: color }, handles: [] });
}
const poly = (id, fill, points) => add(slidePolygonBuild(id, fill, points, -1));
const gem = (id, color, x, y, r) => poly(id, color, [[x-r,y],[x,y-r*1.6],[x+r,y],[x,y+r*1.6]]);
function page(key, label, title, real = false, detail = false) {
	nodes = [{ id: 'page', renderer: { type: 'scene-box' }, position: { x: 0, y: 0 }, size: { width: 1280, height: 720 }, isPositionLocked: true, data: { name: 'Page', ratio: '16:9' }, handles: [] }];
	const n = project.sceneList.length + 1;
	project.sceneList.push({ path: (real ? '/self-jp-real/' : '/self-jp/') + key, label, isTitleHidden: true,
		slide: { note: real ? '地図は日本百名山の登山記録を表した模式図です。' : '架空の自己紹介例です。ご自身の経歴や体験に合わせて書き換えてください。' }, diagram: { nodes } });
	group('heading', '見出し',
		gem('start', lilac, 80, detail ? 46 : 68, 9),
		words('category', '自己紹介　 /　 ' + label, 104, detail ? 30 : 52, 690, 21, true, dim),
		words('title', title, 65, detail ? 79 : 108, real && !detail ? 622 : 1170, detail ? 42 : 48, true),
		...(real ? [] : [words('folio', '0' + n + '   /   07', 998, detail ? 30 : 52, 201, 20, true, dim, 'right')]));
}
page('education', '学歴', '地理学から、情報デザインへ');
group('timeline', '学びの歩み',
	poly('rule', '#C8C8DA', [[100,339],[1176,339],[1176,351],[100,351]]),
	...[['2017', '高校卒業', '地理の授業で、古い地図と\n今の街を見比べる。', lilac],
		['2021', '地理学科を卒業', '商店街を歩いて調査し、\n人の流れを地図にする。', blue],
		['2023', '修士課程を修了', '情報デザインを専攻し、\n読みやすい地図を研究。', green]].map(([year, title, text, color], i) => {
		const x = 96 + i*381;
		return group('step-'+i, title, gem('point-'+i, color, x+18, 345, 22),
			words('year-'+i, year, x-4, 235, 250, 40, true), words('name-'+i, title, x-4, 394, 355, 32, true),
			words('body-'+i, text, x-4, 460, 365, 25, false, dim));
	}));
group('interests', '研究の軸',
	words('interests-title','関心のある分野',91,587,233,21,true,dim),
	words('interests-list','歩行者の経路選択　 /　 地理情報システム（GIS）　 /　 視覚伝達デザイン',330,587,881,21));
page('skills', '技能', '調査から地図づくりまで');
for (const [i, title, tools, text, color, points] of [
	[0, '集める', 'Python  /  SQL', '複数の統計表から\n必要な項目を抽出。', blue, [[65,251],[451,251],[400,634],[65,634]]],
	[1, '分析する', 'QGIS', '駅から歩ける範囲を\n道路網から計算。', green, [[464,251],[782,251],[838,634],[413,634]]],
	[2, '伝える', 'Figma  /  SVG', '色と記号を使い分け、\n紙と画面の両方に対応。', gold, [[795,251],[1211,251],[1211,634],[851,634]]],
]) {
	const x = [98,481,868][i];
	group('skill-'+i, title, poly('panel-'+i,color,points), words('tool-'+i,tools,x,281,285,21,true,dim),
		words('skill-name-'+i,title,x,335,305,41,true), words('detail-'+i,text,x,429,326,23),
		words('output-'+i,['成果物　調査用の地点一覧','成果物　徒歩圏の比較図','成果物　案内図と配布用 PDF'][i],x,557,331,19,true,dim));
}
page('research', '研究概要', '人はどこで道に迷うのか');
group('undergraduate', '大学の研究',
	poly('survey', lilac, [[65,242],[612,242],[552,636],[65,636]]),
	words('phase-a','大学　 /　 フィールド調査',101,285,445,21,true,dim),
	words('question-a','迷った場所を記録',100,365,446,37,true),
	words('answer-a','駅から商店街までの道で、\n歩く人が立ち止まった場所と\n周囲の目印を記録しました。',101,458,440,25));
group('graduate', '大学院の研究',
	poly('experiment',blue,[[625,242],[1210,242],[1210,636],[565,636]]),
	words('phase-b','大学院　 /　 比較実験',677,285,466,21,true,dim),
	words('question-b','目印の効果を検証',676,365,476,37,true),
	words('answer-b','交差点の写真を添えた地図と、\n道だけを示した地図を使い、\n道を間違えた回数を比べました。',677,458,484,25));
const paper = { kind: 'paper', text: 'Rousell, A. & Zipf, A. (2017). Towards a Landmark-Based Pedestrian Navigation Service Using OSM Data. ISPRS IJGI, 6(3), 64.', url: '10.3390/ijgi6030064' };
const imageStudy = { kind: 'paper', text: 'Kuys, B., Haig, A. & Mridha, M. (2024). Exploring the Use of Landmarks to Aid Pedestrian Wayfinding. Applied Sciences, 14(17), 7814.', url: '10.3390/app14177814' };
const mapSite = { kind: 'web', text: 'OpenStreetMap　www.openstreetmap.org', url: 'https://www.openstreetmap.org/' };

function research(graduate) {
	const name = graduate ? '大学院の研究' : '大学の研究';
	page(graduate ? 'graduate' : 'undergraduate', name, graduate ? '交差点の写真で、曲がり間違いは減るか' : '駅から商店街へ、どこで立ち止まるか', false, true);
	const blocks = graduate ? [
		['仮説', '曲がる直前に見える目印を写真で示せば、\n地図と目の前の景色を照合しやすくなる。'],
		['実験方法', '初めて訪れる24人が、異なる2経路を歩いた。\n地図だけの条件と写真を添えた条件を設け、\n経路と提示順を入れ替えて比較した。'],
		['結果と次の課題', '写真を添えると、間違えた人は9人から4人に\n減った。次は、夜間でも目印が見えるかを調べる。'],
	] : [
		['調査の目的', '初めて歩く人が進む方向を決めにくい場所を\n特定し、道案内に必要な目印を探す。'],
		['観察方法', '駅から商店街までの約800 mを12人が歩いた。\n交差点ごとに、3秒以上立ち止まった人を記録。\n到着後、どの目印を探したかを聞いた。'],
		['結果と考察', '角の看板が見えにくい交差点Bで8人が停止。\n手前から見える時計を案内に使うことにした。'],
	];
	for (const [i,[label,text]] of blocks.entries()) {
		const y = [165,285,443][i];
		group('block-'+i,label,gem('marker-'+i,[lilac,blue,green][i],77,y+16,8),
			words('label-'+i,label,99,y,498,21,true,dim), words('description-'+i,text,66,y+39,567,21));
	}
	group('figure','図版とキャプション',
		add({ id: 'image', renderer:{type:'card-image'}, position:{x:681,y:166}, size:{width:520,height:204}, handles:[],
			data:{src:figureSrc(graduate ? corner : route), alt:graduate ? '時計と日よけがある交差点のイラスト' : '駅から商店街への経路と観察地点'} }),
		words('caption',graduate ? '図 2　実験用の写真に代わる模式図。時計の角を左折。' : '図 1　観察した3地点。円の大きさは停止した人数を示す。',676,381,541,16,false,dim));
	const bars = graduate ? [['地図のみ',9],['写真あり',4]] : [['A',2],['B',8],['C',3]];
	group('chart', '結果の比較',
		words('measure',graduate ? '1回以上間違えた人（各条件24人）' : '立ち止まった人（各地点12人）',675,424,528,18,true),
		...bars.map(([label,value],i) => {
			const y = 464 + i*(graduate ? 48 : 32);
			const w = value * 35;
			return group('bar-'+i,label,words('condition-'+i,label,675,y-5,102,17,true,dim),
				poly('value-'+i,graduate ? [lilac,green][i] : [blue,rose,blue][i], [[789,y],[789+w,y],[789+w,y+17],[789,y+17]]),
				words('count-'+i,value+'人',794+w,y-6,74,17,true));
		}));
	group('sources','参考文献と注記',
		words('heading-source','参考文献',66,586,170,17,true),
		words('sample','自己紹介の作例です。調査・実験の数値は架空です。',694,586,509,16,false,dim,'right'),
		add({ id:'citations', renderer:{type:'slide-citations'}, position:{x:73,y:627}, size:{width:1136,height:65}, handles:[],
			data:{ textPx:15, fit:true, mode:'numbers', entries:graduate ? [imageStudy,paper] : [paper,mapSite] }}));
}
research(false);
research(true);

page('practice', '自己研鑽', '地図アプリの経路探索を自作してみた', false, true);
const dijkstra = searchExample(false), astar = searchExample(true);
if (dijkstra.steps !== astar.steps) throw new Error('Shortest path lengths differ');
group('question','きっかけ',
	words('motivation','ゴールまでの残り距離を見積もると、探索するマスはどれだけ減る？',66,155,1145,25));
group('implementation','実装と検証',
	...[
		['地図をグラフに変換', '交差点を頂点、道路を辺として表現。\n上下左右に進める道を1歩ずつたどります。',blue],
		['探索の優先順位を変更', 'ダイクストラ法は出発点からの距離を使い、\nA* ではゴールまでの推定距離も加えます。',lilac],
		['結果をテストで確認', '両方の経路の長さが一致するかを確認。\n探索したマスを地図に塗って比べます。',green],
	].map(([label,text,color],i) => {
		const y=229+i*122;
		return group('step-'+i,label,gem('dot-'+i,color,79,y+17,9),
			words('what-'+i,label,101,y,411,23,true),words('how-'+i,text,67,y+40,462,20));
	}));
group('comparison','同じ地図での探索範囲',
	...[['ダイクストラ法',dijkstra],['A*（マンハッタン距離）',astar]].map(([label,result],i) => {
		const x=541+i*353;
		return group('algorithm-'+i,label,
			words('algorithm-title-'+i,label,x-6,227,328,22,true),
			add({id:'grid-'+i,renderer:{type:'card-image'},position:{x,y:276},size:{width:312,height:240},handles:[],
				data:{src:result.src,alt:label+'で左下のSから右上のGまでの経路を探索'}}),
			words('count-'+i,'探索 '+result.count+' マス　 /　 経路 '+result.steps+' 歩',x-6,530,324,20,true,dim,'center'));
	}),
	words('legend','青・緑は探索したマス、灰色は障害物、実線は最短経路。',535,574,686,18,false,dim));
group('next','次の実験',
	poly('strip',gold,[[69,623],[222,623],[207,674],[69,674]]),
	words('next-title','次の実験',84,633,119,21,true,ink,'center'),
	words('next-question','坂道にコストを加えたら、駅までの最短ルートはどう変わる？',240,632,954,22));
page('hobby', '趣味', '街歩きとスケッチ');
group('story', '休日の楽しみ',
	words('lead','知らない駅で降りてみる。',66,249,609,37,true),
	words('story-text','休日は、初めての街を歩きます。\n小さな橋や昔ながらの看板を見つけたら、\n手帳に描いて残します。',67,340,614,26),
	words('caption','次に歩きたい街　 /　 尾道',68,572,605,22,true,dim));
group('town','坂の街',gem('sun',gold,1084,229,43),
	poly('ridge',green,[[676,433],[889,234],[976,344],[870,433]]),
	poly('hill',blue,[[886,433],[1046,299],[1206,433]]),
	poly('roof',lilac,[[776,515],[866,448],[955,515]]),
	poly('house',gold,[[789,525],[943,525],[943,623],[789,623]]),
	poly('window',ink,[[847,547],[882,547],[882,582],[847,582]]),
	poly('water',blue,[[965,454],[1214,454],[965,620]]));
group('diary','手帳に残すこと',
	words('sketch-title','手帳の記録',67,501,167,21,true,dim),
	words('sketch-body','歩いた道順、匂い、聞こえた音、小さな発見。',220,501,481,20));
const write = (path, data) => writeFileSync(new URL('../example/' + path + '.yaml', import.meta.url), JSON.stringify(data,null,2)+'\n');
write('project/self-jp', project);
for (const scene of project.sceneList) write('template/jp-'+scene.path.split('/').pop(),
	templateBuild(project, { label: scene.label, paths: [scene.path], folder: 'self-jp' }));

if (process.argv[2]) {
	const { whitePennantSvg, planLoopSvg } = await import('../../react-doc-map-styles/main/script-data/icon-map-symbols.mjs');
	const svg = readFileSync(process.argv[2], 'utf8');
	const labels = ['富士山','谷川岳','筑波山','燧ヶ岳','那須岳'];
	if (!svg.includes('data-smoke=') || !svg.includes('data-plan=') || !svg.includes(whitePennantSvg)) throw new Error('Regenerate the annotated map with climb-map.mjs.');
	if (!svg.includes(labels.join(' · '))) throw new Error('Map and legend order differ.');
	page('hobby', '趣味', '登山・自然とのふれあい', true);
	const report = 'https://www.data.jma.go.jp/vois/data/report/activity_info/index.html';
	const bulletins = ['108','306','503','551'].map(id => 'https://www.data.jma.go.jp/vois/data/report/volinfo/VK20261218160000_'+id+'.html');
	project.sceneList.at(-1).slide.note += '\n白い三角旗は登頂済みの山、丸印は登山を予定している日光白根山と男体山を示します。\n煙の印は、気象庁が2026年12月18日に火山の状況に関する解説情報を発表した十勝岳、浅間山、阿蘇山、霧島山（新燃岳）です。噴火の有無や現在の警戒レベルを示すものではありません。\n'+bulletins.join('\n');
	const peak = '<path d="M-10 7L-4 1L0 -6L4 1L10 7Z" fill="#607C83"/>';
	function legendItem(id, label, x, symbol) {
		return group(id, label,
			add({id:id+'-mark', renderer:{type:'card-image'}, position:{x,y:239}, size:{width:44,height:40}, handles:[],
				data:{src:figureSrc(symbol,44,40),alt:label}}),
			words(id+'-label',label,x+49,244,120,19,true,dim));
	}
	group('hiking','登山の楽しみ',
		words('story','日本百名山の全山登頂を目標としています。',67,186,564,22),
		group('legend','凡例',
			legendItem('climbed','登頂済み',68,`<g transform="translate(19 26)">${peak}<g transform="translate(0 -6) scale(1.25)">${whitePennantSvg}</g></g>`),
			legendItem('planned','登山予定',241,`<g transform="translate(22 20)">${peak}<g transform="scale(.61)"><path ${planLoopSvg(66)}/></g></g>`)));
	group('map','日本百名山の絵地図',add({ id:'peaks', renderer:{type:'card-image'}, position:{x:30,y:24},size:{width:1220,height:666},depth:-2,handles:[],
		data:{src:'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64'),alt:'日本百名山。白い三角旗は登頂済みの'+labels.join('、')+'。丸印は登山予定の男体山と日光白根山。'}}),
		words('volcano-source','煙の印　 /　 気象庁の火山解説情報（2026年12月18日）',273,638,456,15,false,dim),
		words('source','地図　 /　 Map Styles　日本百名山（模式図）',740,638,470,15,false,dim,'right'));
	nodes.find(n => n.id === 'volcano-source').link = report;
	writeFileSync(process.argv[3],JSON.stringify(project.sceneList.at(-1)));
}

// Personal screenshots stay in the requested output file, outside the example partition.
if (process.argv[4]) {
	const png = readFileSync(process.argv[4]);
	if (png.readUInt32BE(16) !== 3230 || png.readUInt32BE(20) !== 1996) {
		throw new Error('Check the placement of the assistant annotation for this screenshot.');
	}
	const github = 'https://github.com/wwf971/map-styles';
	const site = 'https://map-styles.public.mesospharo.link';
	page('practice/projects/map-styles','map-styles','map-styles',true,true);
	const category = nodes.find(n => n.id === 'category');
	category.data.text = '自己紹介　 /　 自己研鑽　 /　 02　個人開発';
	category.size.width = 456;
	category.link = '/self-jp-real/practice/projects/intro';
	project.sceneList.at(-1).slide.note = '個人で開発している地図・模式図エディタです。図形と表示スタイルを別々に管理し、同じデータを複数の用途に使えるようにしました。画面は山手線を題材にした作図例です。公開版のAIアシスタントはBYOK専用で、利用者自身のClaude APIキーが必要です。\n'+site+'\n'+github;
	nodes.find(n => n.id === 'title').size.width = 260;
	nodes.find(n => n.id === 'heading').group.nodeIdList.push(
		words('subtitle','地図・模式図エディタの個人開発',342,92,532,25,true,dim));
	group('project','プロジェクト概要',
		...[
			['作図機能','グリッド上で図形や線を組み合わせ、\n行政区画図や路線図、劇場の座席表\nなどをブラウザで作成できます。',blue],
			['データ設計','図形と表示スタイルを別々に管理し、\n同じ地図の配色や線の太さを用途に\n応じて切り替えられます。',lilac],
			['出力と再利用','SVG・PNG 形式で書き出せます。\nReact コンポーネントとして出力し、\n地域選択の UI にも利用できます。',green],
		].map(([title,body,color],i) => {
			const y = 154 + 140*i;
			return group('feature-'+i,title,
				gem('marker-'+i,color,79,y+16,9),
				words('label-'+i,title,100,y,293,22,true),
				words('detail-'+i,body,67,y+36,358,19));
		}));
	group('resources','公開版とソースコード',
		words('key-note','公開版の AI アシスタントは BYOK 専用',67,578,360,17,true,dim),
		words('public-site',site,67,610,352,16,true,'#595387'),
		words('repository',github,67,641,352,16,true,'#595387'));
	nodes.find(n => n.id === 'public-site').link = site;
	nodes.find(n => n.id === 'repository').link = github;
	// The right pane occupies x=2330..3214 in the supplied 3230 x 1996 screenshot.
	const outline = slideShapeBuild('assistant-outline','none',998,193,218,441,'rect',2);
	outline.style.stroke='#70639D';
	outline.data.strokeWidth=3;
	group('editor','作図例',
		add({id:'screenshot',renderer:{type:'card-image'},position:{x:430,y:150},size:{width:790,height:488},depth:0,handles:[],
			data:{src:'data:image/png;base64,'+png.toString('base64'),alt:'map-stylesで描いた山手線の路線図と、右側のAIアシスタントとのやり取り'}}),
		words('caption','作図例　 /　 山手線の路線図',430,640,790,16,false,dim,'right'),
		group('annotation','AIアシスタント',
			add(outline),
			add(slidePolygonBuild('arrow','#70639D',[[1103,132],[1111,132],[1111,169],[1119,169],[1107,185],[1095,169],[1103,169]],3)),
			words('assistant-label','AI アシスタント',985,61,245,22,true,'#595387','center'),
			words('assistant-detail','対話だけで図の作成から修正まで可能',934,98,346,16,false,dim,'center')));
	writeFileSync(process.argv[5], JSON.stringify(project.sceneList.at(-1)));
}
