// Build editable groups and connectors. Embed the same official icon assets as
// react-doc's infrastructure diagrams so a saved slide has no asset dependencies.
import { readFileSync } from 'node:fs';
import { SLIDE_ICON_INK as ink, slidePolygonBuild, slideShapeBuild } from '../comp-mdx/project/slide-icon.js';

// Small line symbols distinguish browser clients and the external model API.
const symbols = {
	cloud: '<path d="M6 19a5 5 0 0 1-.8-9.9 7 7 0 0 1 13.6 1.1A4.5 4.5 0 0 1 18 19Z"/>',
	public: '<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.5" ry="10"/><path d="M2 12h20"/>',
	browser: '<rect x="2" y="3" width="20" height="17" rx="2"/><path d="M2 8h20M8 8v12M5 5.5h.2M8 5.5h.2"/>',
	model: '<path d="M10 4Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 4ZM19 1v7M15.5 4.5h7M20 17v5M17.5 19.5h5"/>',
};

function iconSource(kind, color) {
	let svg;
	if (symbols[kind]) {
		svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${symbols[kind]}</svg>`;
	} else {
		const file = new URL('../../react-doc/package/cloud-dev-vis/comp-mdx/aws/icon-official/aws-' + kind + '.svg', import.meta.url);
		try {
			svg = readFileSync(file);
		} catch (cause) {
			if (cause.code !== 'ENOENT') throw cause;
			throw new Error('Missing AWS icon. Run node ../react-doc/package/cloud-dev-vis/script-icon/aws-icon-fetch.mjs from the Slide project.', { cause });
		}
	}
	return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}

export function aiArchitecturePage(path, back) {
	const nodes = [], connections = [];
	const dim = '#60647D', purple = '#EAE4F9', green = '#247363', slate = '#4B5876';
	const add = node => { nodes.push(node); return node.id; };
	const group = (id, name, ...nodeIdList) => add({ id, renderer: { type: 'group' }, data: { name }, group: { nodeIdList }, handles: [] });
	const text = (id, value, x, y, width, textPx, bold = false, textColor = ink, align = 'left', link) => add({
		id, renderer: { type: 'text' }, position: { x, y }, size: { width, height: 'auto' }, depth: 3, handles: [],
		data: { text: value, textPx, weight: bold ? 'bold' : 'normal', textColor, align }, ...(link ? { link } : {}),
	});
	const shape = (id, fill, x, y, width, height, depth) => add(slideShapeBuild(id, fill, x, y, width, height, 'rect', depth));
	const icon = (id, symbol, alt, x, y, size, color, link) => add({
		id, renderer: { type: 'card-image' }, position: { x, y }, size: { width: size, height: size }, depth: 2,
		handles: [], data: { src: iconSource(symbol, color), alt }, link,
	});
	const focus = id => 'focus:diagram/' + id;
	add({ id: 'page', renderer: { type: 'scene-box' }, position: { x: 0, y: 0 }, size: { width: 1280, height: 720 }, isPositionLocked: true, data: { name: 'Page', ratio: '16:9' }, handles: [] });
	group('heading','見出し',
		add(slidePolygonBuild('start',purple,[[71,46],[80,32],[89,46],[80,60]])),
		text('category','自己紹介　 /　 自己研鑽　 /　 02　個人開発',104,30,456,21,true,dim,'left',back),
		text('title','複数のアプリで共有する AI 基盤',65,74,950,43,true),
		text('reset','↺　図全体を表示',1030,88,186,18,true,dim,'right','focus:'));
	function topic(id, label, explanation, y, color) {
		return group(id+'-topic',label,
			add(slidePolygonBuild(id+'-gem',color,[[71,y+19],[80,y+5],[89,y+19],[80,y+33]])),
			text(id+'-title',label+'  ↗',101,y,347,23,true,ink,'left',focus(id)),
			text(id+'-body',explanation,67,y+45,385,19,false,ink,'left',focus(id)));
	}
	group('explanation','アクセス経路とキーの管理',
		topic('direct','ブラウザから直接','map-styles 公開版では、利用者の\nAPI キーで Claude を直接呼び出し、\n会話はブラウザに保存します。',172,'#CDEADF'),
		topic('backend','AWS を経由','各アプリのリクエストを AWS Lambda\nで処理し、会話履歴は DynamoDB、\n添付ファイルは S3 に保存します。',335,'#D6E8FA'),
		topic('keys','AWS 経由で使えるキー','個人キーは毎回指定するか、事前に登録\nして使えます。権限のある利用者は\n共有キーも選べます。',498,'#F9E9BE'));
	// White frames define the close-ups without obscuring the architecture.
	group('regions','図の表示範囲',
		shape('diagram','#FFFFFF',467,147,762,516,-5),
		shape('backend','#FFFFFF',471,152,519,361,-4),
		shape('keys','#FFFFFF',487,531,496,98,-4),
		shape('inference','#FFFFFF',741,362,482,292,-4),
		shape('direct','#FFFFFF',994,151,227,319,-4));
	const boundary = slidePolygonBuild('cloud-border','#FAFBFD',[
		[480,256],[979,256],[979,515],[1215,515],[1215,643],[480,643],
	],-2);
	boundary.style.stroke = '#9CAABD';
	boundary.data.strokeWidth = 1.2;
	group('cloud','AWS Cloud',add(boundary),
		shape('label-ground','#FFFFFF',496,240,143,31,0),
		icon('cloud-icon','cloud','AWS',503,242,27,slate,focus('backend')),
		text('cloud-name','AWS Cloud',536,243,118,16,true,slate,'left',focus('backend')));

	// White space around the symbols is also a click target and an edge anchor.
	function service(id, symbol, title, body, x, cy, w, zone, color = slate) {
		const link = focus(zone), size = 38;
		const card = slideShapeBuild(id, symbols[symbol] ? '#FFFFFF' : '#FAFBFD', x, cy-30, w, 60, 'rect', 0);
		card.link = link;
		return group(id+'-block',title,add(card),
			icon(id+'-icon',symbol, title,x+6,cy-size/2,size,color,link),
			text(id+'-head',title,x+50,cy-25,w-50,17,true,ink,'left',link),
			text(id+'-info',body,x+50,cy+1,w-50,15,false,dim,'left',link));
	}
	group('products','ブラウザで動くアプリ',
		service('apps','browser','Slide   /   map-styles   /   語学学習','ログイン版　・　react-doc   /   ai-utils',490,190,475,'backend'),
		service('public','public','map-styles','公開版',1004,190,207,'direct',green));
	group('aws','AWS の共通サービス',
		group('storage','データと API キー',
			service('files','s3-bucket','Amazon S3','添付ファイル',493,316,218,'backend'),
			service('jobs','dynamodb-table','Amazon DynamoDB','ジョブ・接続情報',493,398,233,'backend'),
			service('db','dynamodb-table','Amazon DynamoDB','会話履歴',493,480,233,'backend'),
			service('ssm','ssm-parameter','Parameter Store','個人キー・共有キー',493,580,218,'keys'),
			text('signed-url','署名付き URL',672,228,119,14,true,slate,'left',focus('backend'))),
		group('processing','リクエストの処理',
			service('gateway','http-api','API Gateway','HTTPS',752,316,219,'backend'),
			service('worker','lambda','API / Worker','ジョブの受付・実行',752,398,219,'backend'),
			service('conversation','lambda','Conversation','会話の管理',752,480,219,'backend'),
			service('llm','lambda','LLM','モデルとキーの選択',752,580,219,'keys'),
			service('provider','lambda','Claude 連携','API 呼び出し',1004,580,207,'inference')));
	group('vendor','Claude API と直接接続',
		service('model','model','Claude API','Anthropic',1004,420,207,'direct',green),
		text('byok','BYOK',1114,286,99,17,true,green,'left',focus('direct')),
		text('direct-key','個人キー',1114,312,102,15,false,green,'left',focus('direct')));
	function connect(from, sideA, to, sideB, offset = 0.5, targetOffset = 0.5) {
		const id = from+'-'+to;
		function handle(nodeId, side, direction, at) {
			const handleId = id+'-'+direction;
			nodes.find(n => n.id === nodeId).handles.push({ id: handleId, direction, isMarkerHidden:true, anchor: { side, offset: at } });
			return { nodeId, handleId };
		}
		connections.push({ id, renderer:{type:'straight'}, source:handle(from,sideA,'out',offset), target:handle(to,sideB,'in',targetOffset),
			style:{stroke:from==='public'?green:slate,strokeWidth:1.6},
			markerEnd:(to==='db'||to==='jobs')?'none':'arrowClosed',markerScale:0.85 });
	}
	connect('apps','bottom','files','top',177/475,174/218);
	connect('apps','bottom','gateway','top',(861.5-490)/475);
	connect('gateway','bottom','worker','top');
	connect('worker','bottom','conversation','top');
	connect('worker','left','jobs','right');
	connect('conversation','left','db','right');
	connect('conversation','bottom','llm','top');
	connect('ssm','right','llm','left');
	connect('llm','right','provider','left');
	connect('provider','top','model','bottom');
	connect('public','bottom','model','top');
	const note = [
		'Claude を利用する場合の構成。各アプリは react-doc を基に個別にデプロイし、ブラウザ上の ai-utils がアプリ固有のツールを実行します。',
		'公開版 map-styles は Claude API を直接呼び出し、会話はブラウザに保存します。',
		'ログイン版では API Gateway を通じて API と Worker の Lambda がジョブを処理します。Conversation から LLM サービスを経由し、Claude 連携の Lambda が応答を WebSocket でブラウザに返します。図ではサービス間の中継と応答経路を省略しています。',
		'Conversation が発行した署名付き URL で、ブラウザから添付ファイルを S3 に直接アップロードします。DynamoDB には会話履歴やジョブ、モデル別利用量を記録します。',
		'リクエストと一緒に送る個人キーはサーバーに保存しません。登録した個人キーと共有キーは SSM Parameter Store に保存します。共有キーは利用を許可されたアプリとアカウントに限ります。',
		'実装　aws_oa / _doc_page_service ・ _doc_page_conversation ・ _doc_page_llm ・ _doc_page_llm_claude',
	].join('\n\n');
	return { path, label:'AI 共通基盤', isTitleHidden:true, slide:{note}, diagram:{nodes,connections} };
}
