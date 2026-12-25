// A matrix is a single page of ordinary editable groups. Each row travels with its
// icon, category, explanation, status and link, including after copy/paste.
import { SLIDE_ICON_INK as ink, slidePolygonBuild, slideShapeBuild } from '../comp-mdx/project/slide-icon.js';

const dim = '#65647F', linkInk = '#575280';
const colors = {
	lilac: ['#EDE7FB','#B5A6E2','#655488'], sky: ['#E1F0FD','#96C6EA','#355D7D'],
	mint: ['#DEF3E9','#8ACDB8','#286657'], gold: ['#FCF0D0','#F0CF81','#785727'],
};

export function productMatrixPage({ path, back, profile, rows, note = '' }) {
	if (!rows.length || rows.length > 6) throw new Error('Use 1 to 6 products per page.');
	const nodes = [];
	const add = node => { nodes.push(node); return node.id; };
	const group = (id, name, ...nodeIdList) => add({ id, renderer:{type:'group'}, data:{name}, group:{nodeIdList}, handles:[] });
	const text = (id, value, x, y, width, textPx, bold=false, textColor=ink, align='left', link) => add({
		id, renderer:{type:'text'}, position:{x,y}, size:{width,height:'auto'}, depth:3, handles:[],
		data:{text:value,textPx,weight:bold?'bold':'normal',textColor,align}, ...(link ? {link} : {}),
	});
	const poly = (id, fill, points, depth=0) => add(slidePolygonBuild(id,fill,points,depth));
	// Give hairlines a full 12px hit area in the editor.
	const rule = (id, y, color) => add(slideShapeBuild(id,color,72,y-6,1136,12,'hexagon',0,[[0,45],[100,45],[100,55],[0,55]]));
	const diamond = (id, x, y, c, w, h) => poly(id,c,[[x-w,y],[x,y-h],[x+w,y],[x,y+h]]);
	function mark(id, icon, tone, cy) {
		const [pale,bright,dark]=colors[tone], parts=[];
		const shape=(key,c,points,z=0)=>parts.push(poly(id+'-'+key,c,points.map(([x,y])=>[74+x,cy-23+y]),z));
		const disc=(key,c,x,y,d,z)=>parts.push(add(slideShapeBuild(id+'-'+key,c,74+x,cy-23+y,d,d,'ellipse',z)));
		switch (icon) {
			case 'map':
				shape('west',bright,[[0,10],[13,4],[13,37],[0,43]]);
				shape('middle',pale,[[16,4],[29,10],[29,43],[16,37]]);
				shape('east',bright,[[32,10],[45,4],[45,37],[32,43]]);
				shape('pin',ink,[[15,10],[23,4],[31,10],[31,17],[23,29],[15,17]],1);
				break;
			case 'flow':
				shape('route',dark,[[6,21],[18,21],[18,6],[40,6],[40,10],[22,10],[22,36],[40,36],[40,40],[18,40],[18,25],[6,25]]);
				shape('trigger',bright,[[0,23],[8,14],[16,23],[8,32]],1);
				shape('first',ink,[[31,1],[45,1],[45,15],[31,15]],1);
				shape('second',bright,[[31,31],[45,31],[45,45],[31,45]],1);
				break;
			case 'profile':
				shape('back',bright,[[2,11],[30,2],[40,35],[12,44]]);
				shape('paper',pale,[[12,6],[32,6],[43,17],[43,44],[12,44]],1);
				disc('head',ink,21,14,12,2);
				shape('shoulders',dark,[[17,38],[17,33],[22,27],[32,27],[37,33],[37,39],[17,39]],2);
				break;
			case 'cards':
				shape('back',bright,[[0,12],[25,0],[40,31],[15,43]]);
				shape('paper',pale,[[13,8],[45,8],[45,44],[13,44]],1);
				shape('spark',dark,[[29,12],[33,22],[43,26],[33,30],[29,40],[25,30],[15,26],[25,22]],2);
				break;
			case 'capture':
				shape('image',bright,[[7,10],[39,10],[39,36],[7,36]]);
				shape('corner-a',ink,[[0,20],[0,3],[18,3],[18,7],[4,7],[4,20]],1);
				shape('corner-b',ink,[[46,26],[46,43],[28,43],[28,39],[42,39],[42,26]],1);
				shape('play','#FFFFFF',[[18,15],[32,23],[18,31]],2);
				break;
			case 'search':
				shape('folder',bright,[[0,6],[16,6],[21,11],[40,11],[40,36],[0,36]]);
				shape('handle',ink,[[31,33],[35,29],[46,40],[42,44]],1);
				disc('rim',ink,14,13,25,2);
				disc('glass',pale,18,17,17,3);
				break;
			default:
				shape('facet',bright,[[0,14],[23,2],[45,14],[23,26]]);
				shape('base',dark,[[0,19],[21,30],[21,45],[0,34]]);
				shape('side',pale,[[25,30],[45,19],[45,34],[25,45]]);
		}
		return group(id+'-mark','アイコン',...parts);
	}
	add({id:'page',renderer:{type:'scene-box'},position:{x:0,y:0},size:{width:1280,height:720},isPositionLocked:true,data:{name:'Page',ratio:'16:9'},handles:[]});
	group('heading','見出し',
		diamond('start',80,43,colors.lilac[0],8,13),
		text('category','自己紹介　 /　 自己研鑽　 /　 02　個人開発',101,29,432,18,true,dim,'left',back),
		text('title','プロダクトの設計・開発',65,69,747,38,true),
		text('github',profile.replace(/^https:\/\//,'')+'  ↗',880,85,334,19,true,linkInk,'right',profile));
	group('columns','項目',
		text('name-head','プロダクト',66,139,238,16,true,dim),
		text('type-head','分野',334,139,161,16,true,dim),
		text('design-head','用途と設計の工夫',541,139,389,16,true,dim),
		text('stage-head','状況',981,139,111,16,true,dim),
		text('link-head','リンク',1103,139,111,16,true,dim,'right'),
		rule('top-rule',173,'#C8C5D8'));
	rows.forEach((item,i)=>{
		const {id,name,icon,type,tone,goal,detail,stage,url,linkLabel='GitHub',pageLink}=item;
		const cy=213+i*80;
		const [pale,,dark]=colors[tone];
		const two=name.includes('\n');
		group(id,name.replace('\n',' '),
			group(id+'-identity','プロダクト',
				mark(id,icon,tone,cy),
				text(id+'-name',name,131,cy-(two?28:16),198,two?19:21,true,ink,'left',pageLink)),
			group(id+'-tag','分野',
				poly(id+'-chip',pale,[[340,cy-16],[520,cy-16],[510,cy+16],[330,cy+16]]),
				text(id+'-type',type,330,cy-13,190,16,true,dark,'center')),
			group(id+'-design','用途と設計',
				text(id+'-goal',goal,541,cy-27,429,18,true),
				text(id+'-detail',detail,541,cy+2,429,16,false,dim)),
			group(id+'-state','開発状況',
				diamond(id+'-status',993,cy,colors[item.stageTone][1],6,9),
				text(id+'-stage',stage,1002,cy-14,100,17,true,dim)),
			text(id+'-link',url ? linkLabel+'  ↗' : '—',1096,cy-14,118,17,true,url?linkInk:dim,'right',url),
			rule(id+'-rule',cy+40,'#E5E4EE'));
	});
	return {path,label:'プロダクト一覧',isTitleHidden:true,slide:{note},diagram:{nodes}};
}
