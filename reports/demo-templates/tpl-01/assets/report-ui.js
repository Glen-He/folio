(function(){
'use strict';

const paths={
 reset:'M4 12a8 8 0 1 0 8-8 8.6 8.6 0 0 0-5.9 2.4L4 8.5M4 4v4.5h4.5',
 jump:'M5.5 5v5.5a3.5 3.5 0 0 0 3.5 3.5h9.5m-4.2-4 3.6 3.6a.6.6 0 0 1 0 .8l-3.6 3.6',
 download:'M4 15.5v1.5a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-1.5M12 4.5v10.2m-3.6-3.3 3 3a.85.85 0 0 0 1.2 0l3-3',
 external:'M7.5 16.5 16.2 7.8M9.5 7.5h6a1 1 0 0 1 1 1v6',
 reference:'M3.5 6.5A2.5 2.5 0 0 1 6 4h3.5A2.5 2.5 0 0 1 12 6.5v13a2 2 0 0 0-2-2H6a2.5 2.5 0 0 1-2.5-2.5v-8.5Zm17 0A2.5 2.5 0 0 0 18 4h-3.5A2.5 2.5 0 0 0 12 6.5v13a2 2 0 0 1 2-2h4a2.5 2.5 0 0 0 2.5-2.5v-8.5Z',
 paper:'M3.5 6.5A2.5 2.5 0 0 1 6 4h3.5A2.5 2.5 0 0 1 12 6.5v13a2 2 0 0 0-2-2H6a2.5 2.5 0 0 1-2.5-2.5v-8.5Zm17 0A2.5 2.5 0 0 0 18 4h-3.5A2.5 2.5 0 0 0 12 6.5v13a2 2 0 0 1 2-2h4a2.5 2.5 0 0 0 2.5-2.5v-8.5Z',
 structure:'M10.8 3.7Q12 3 13.2 3.7l5.4 3.1Q19.8 7.5 19.8 8.9v6.2q0 1.4-1.2 2.1l-5.4 3.1q-1.2.7-2.4 0l-5.4-3.1Q4.2 16.5 4.2 15.1V8.9q0-1.4 1.2-2.1l5.4-3.1ZM12 12l7.4-4.2M12 12 4.6 7.8M12 12v8.6',
 database:'M4.5 6.5c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8S16.14 3.7 12 3.7 4.5 4.95 4.5 6.5Zm0 0v5.5c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8V6.5m-15 5.5v5.5c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8V12',
 documentation:'M13.6 3.5H7.5A2.5 2.5 0 0 0 5 6v12a2.5 2.5 0 0 0 2.5 2.5h9A2.5 2.5 0 0 0 19 18V8.9a2.5 2.5 0 0 0-.73-1.77l-2.9-2.9a2.5 2.5 0 0 0-1.77-.73Zm.2.3v3.4A1.8 1.8 0 0 0 15.6 9h3.1M9 13.5h6M9 16.8h4',
 label:'M9 5H7.5A2.5 2.5 0 0 0 5 7.5v11A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5v-11A2.5 2.5 0 0 0 16.5 5H15M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2Zm.2 8.8h5.6M12 11v5.6',
 registry:'M9 5H7.5A2.5 2.5 0 0 0 5 7.5v11A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5v-11A2.5 2.5 0 0 0 16.5 5H15M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2Zm.2 9.4 1.8 1.8a.8.8 0 0 0 1.15 0l3.25-3.4',
 announcement:'M18.2 8.8a3.4 3.4 0 0 1 0 6.4M5 9.6h2.8l5.8-3.5a1.5 1.5 0 0 1 2.3 1.25v9.3a1.5 1.5 0 0 1-2.3 1.25L7.8 14.4H5a1.5 1.5 0 0 1-1.5-1.5v-1.8A1.5 1.5 0 0 1 5 9.6Zm2.2 4.8 1.3 4.3a1 1 0 0 0 1 .7h.4',
 other:'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm-8.2 8.5h16.4M12 3.5a13.2 13.2 0 0 1 0 17M12 3.5a13.2 13.2 0 0 0 0 17'
};
paths.copy='M11.8 9h5.4A2.8 2.8 0 0 1 20 11.8v5.4a2.8 2.8 0 0 1-2.8 2.8h-5.4A2.8 2.8 0 0 1 9 17.2v-5.4A2.8 2.8 0 0 1 11.8 9ZM6.5 15H6a2 2 0 0 1-2-2V6.8A2.8 2.8 0 0 1 6.8 4H13a2 2 0 0 1 2 2v.5';
paths.check='M5.5 12.6 9.6 16.6a1 1 0 0 0 1.42-.02L18.5 8';
paths.expand='M9 4H5a1 1 0 0 0-1 1v4m11-5h4a1 1 0 0 1 1 1v4M4 15v4a1 1 0 0 0 1 1h4m6 0h4a1 1 0 0 0 1-1v-4';
paths.close='M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5';
const sourceLabels={paper:'文献',label:'说明书',database:'数据库',structure:'结构',announcement:'公告',registry:'试验登记',documentation:'文档',other:'来源'};
function sourceIconKind(type){return Object.prototype.hasOwnProperty.call(sourceLabels,type)?type:'other';}
const sourceTrigger='button[data-source-key],button[data-source-url]';
const sourcesByUrl=new Map();
function icon(kind){const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width',kind==='close'?'1.8':'1.65');s.setAttribute('stroke-linecap','round');s.setAttribute('stroke-linejoin','round');s.setAttribute('aria-hidden','true');s.classList.add('ui-action-icon');const p=document.createElementNS(s.namespaceURI,'path');p.setAttribute('d',paths[kind]);s.append(p);return s;}
// 24 单位整数坐标系的对称加减号：圆端 2px 线宽落在 11..13 与 7..17 整数像素上，避免 CSS 伪元素亚像素偏移。
function plusIcon(){const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','2');s.setAttribute('stroke-linecap','round');s.setAttribute('stroke-linejoin','round');s.setAttribute('aria-hidden','true');s.classList.add('plus-icon');const h=document.createElementNS(s.namespaceURI,'path');h.setAttribute('class','plus-h');h.setAttribute('d','M8 12h8');const v=document.createElementNS(s.namespaceURI,'path');v.setAttribute('class','plus-v');v.setAttribute('d','M12 8v8');s.append(h,v);return s;}
function text(e){return e.textContent.replace(/\s+/g,' ').trim();}
function isSelect(e){return !!e?.matches?.('select,[role="combobox"],[aria-haspopup="listbox"],.select-trigger')||e?.dataset?.uiKind==='select'||e?.dataset?.kind==='select';}
function fileKind(e){if(e.dataset.fileKind)return e.dataset.fileKind;let n=e.getAttribute('download')||e.getAttribute('href')||'';let m=n.split(/[?#]/)[0].match(/\.([a-z0-9]+)(?:\.gz)?$/i);return m?m[1].toUpperCase():/PDB|CSV|PDF|ZIP|PNG|SVG|JSON/i.exec(text(e))?.[0].toUpperCase()||'文件';}
function setCloseIcon(button){
 if(!button.getAttribute('aria-label'))button.setAttribute('aria-label','关闭');
 if(!button.querySelector('svg'))button.replaceChildren(icon('close'));
}
function decorate(e,kind){
 e.dataset.uiKind=kind;
 if(kind==='select')return;
 if(kind==='close'){if(/^[×✕✖x]?$/.test(text(e)))setCloseIcon(e);return;}
 if(kind==='control')return;
 if(e.dataset.kind)return;
 if(e.querySelector('.ui-action-icon'))return;
 const label=text(e);
 if(kind==='jump'){e.querySelectorAll('svg,.icon-arrow,.arrow,.chevron').forEach(x=>x.remove());e.append(icon(kind));}
 if(kind==='download'){
  e.querySelectorAll('svg').forEach(x=>x.remove());
  if(!/^下载/.test(label))e.prepend(document.createTextNode('下载'));
  e.prepend(icon(kind));const f=fileKind(e);
  if(!new RegExp('(?:^|[^A-Z0-9])'+f+'(?:$|[^A-Z0-9])','i').test(label)){
   const tag=document.createElement('span');tag.className='ui-file-kind';tag.textContent=f;e.append(tag);
  }
 }
 if(kind==='external'){
  e.querySelectorAll('svg,.external-icon,.icon-external').forEach(x=>x.remove());
  e.setAttribute('target','_blank');
  e.setAttribute('rel','noopener noreferrer');
  e.append(icon(kind));
 }
 if(kind==='reference'){
  const targetId=(e.getAttribute('href')||'').replace(/^#/,''),target=document.getElementById(targetId);
  const id=e.dataset.sourceId||e.dataset.ref||targetId.replace(/^ref[-_]/i,'')||label.replace(/[\[\]]/g,'');
  const type=e.dataset.sourceType||target?.dataset.sourceType||'other',prefix=sourceLabels[type]||sourceLabels.other;
  e.replaceChildren(icon(sourceIconKind(type)),document.createTextNode(prefix+' '+id));
  e.dataset.sourceType=type;e.dataset.sourceId=id;
  e.setAttribute('aria-label','查看'+prefix+' '+id);if(e.title)e.removeAttribute('title');
 }
}
// 使用当前视图自己的相机预设，保留对象勾选和候选项。
function prepareCameras(toolbar) {
 if(toolbar.querySelector('.reset-view-btn'))return;
 const reset=document.createElement('button');
 reset.type='button';
 reset.className='reset-view-btn';
 reset.dataset.uiKind='camera-reset';
 reset.append(icon('reset'),'重置视角');
 const modes=[...toolbar.querySelectorAll('button')];
 const sync=()=>{reset.disabled=!modes.some(mode=>mode.getAttribute('aria-pressed')==='true'&&!mode.disabled);};
 reset.addEventListener('click',()=>modes.find(mode=>mode.getAttribute('aria-pressed')==='true')?.click());
 const observer=new MutationObserver(sync);
 modes.forEach(mode=>observer.observe(mode,{attributes:true,attributeFilter:['aria-pressed','disabled']}));
 toolbar.append(reset);
 sync();
}
// 单行轨道分段器由共享白色滑块平滑跟随选中项；折行时退回原位白底切换，避免跨行斜滑。
function prepareSegments(group) {
 if(group.dataset.segReady)return;
 group.dataset.segReady='true';
 let thumb=group.querySelector(':scope > .ui-seg-thumb');
 if(!thumb){
  thumb=document.createElement('span');
  thumb.className='ui-seg-thumb';
  thumb.setAttribute('aria-hidden','true');
  group.prepend(thumb);
 }
 let hydrated=false, raf=0;
 const sync=(animate)=>{
  const buttons=[...group.querySelectorAll(':scope > button')].filter(b=>!b.hidden&&b.offsetWidth>0);
  if(buttons.length<2){
   delete group.dataset.segSliding;
   delete group.dataset.segWrapped;
   return;
  }
  const firstTop=buttons[0].offsetTop;
  const wrapped=buttons.some(b=>Math.abs(b.offsetTop-firstTop)>4);
  if(wrapped){
   delete group.dataset.segSliding;
   delete group.dataset.segAnimated;
   group.dataset.segWrapped='true';
   hydrated=false;
   return;
  }
  delete group.dataset.segWrapped;
  const active=buttons.find(b=>b.getAttribute('aria-pressed')==='true'||b.classList.contains('active')||b.getAttribute('aria-selected')==='true');
  if(!active){
   delete group.dataset.segSliding;
   return;
  }
  if(!animate||!hydrated){
   delete group.dataset.segAnimated;
  }
  thumb.style.transform='translate3d('+active.offsetLeft+'px,'+active.offsetTop+'px,0)';
  thumb.style.width=active.offsetWidth+'px';
  thumb.style.height=active.offsetHeight+'px';
  group.dataset.segSliding='true';
  if(!hydrated||!animate){
   hydrated=true;
   cancelAnimationFrame(raf);
   raf=requestAnimationFrame(()=>{raf=requestAnimationFrame(()=>{group.dataset.segAnimated='true';});});
  }
 };
 const mo=new MutationObserver(()=>sync(true));
 mo.observe(group,{subtree:true,attributes:true,attributeFilter:['aria-pressed','aria-selected','class','hidden'],childList:true});
 if(typeof ResizeObserver==='function'){
  const ro=new ResizeObserver(()=>sync(false));
  ro.observe(group);
 }
 document.fonts?.ready?.then(()=>sync(false));
 sync(false);
}

// 汇报浮层始终保持内容完整。超出视口时移动整个浮层，边缘处停住，不滚动其后的正文。
function moveLayer(layer,delta) {
 if(!layer.style.top)return;
 const edge=12,box=layer.getBoundingClientRect();
 const shift=delta>0?Math.min(delta,Math.max(0,box.bottom-innerHeight+edge)):
  Math.max(delta,Math.min(0,box.top-edge));
 if(shift)layer.style.top=(parseFloat(layer.style.top)-shift)+'px';
}
function wheelLayer(event) {
 if(event.ctrlKey||event.metaKey||event.defaultPrevented)return;
 const target=event.target;
 const trigger=target.closest('[aria-haspopup="listbox"][aria-expanded="true"]');
 const layer=trigger?document.getElementById(trigger.getAttribute('aria-controls')):
  target.closest('[role="listbox"],[role="dialog"][aria-modal="false"],.report-source-dialog[open]');
 if(!layer||layer.hidden)return;
 event.preventDefault();
 event.stopPropagation();
 if(event.shiftKey||!event.deltaY)return;
 const unit=event.deltaMode===1?parseFloat(getComputedStyle(layer).lineHeight)||16:event.deltaMode===2?innerHeight:1;
 moveLayer(layer,event.deltaY*unit);
}

function placeOptions(button,popup,minimum) {
 const anchor=button.getBoundingClientRect(), gap=7, edge=12;
 const width=Math.min(Math.max(anchor.width,minimum),innerWidth-edge*2);
 popup.style.width=width+'px';
 const above=anchor.top-gap-popup.offsetHeight;
 const up=above>=edge && anchor.bottom+gap+popup.offsetHeight>innerHeight-edge;
 popup.style.left=scrollX+Math.max(edge,Math.min(anchor.left,innerWidth-width-edge))+'px';
 const below=Math.min(anchor.bottom+gap,innerHeight-edge-popup.offsetHeight);
 popup.style.top=scrollY+(up?above:Math.max(edge,below))+'px';
}

// 内容高度可能有小数。先补偿整页滚动，再在分页栏吸收浏览器滚动量化的余差。
let pendingPageFrame=0;
function cancelPagePin(){cancelAnimationFrame(pendingPageFrame);}
for(const event of ['wheel','touchstart','pointerdown','keydown'])window.addEventListener(event,cancelPagePin,{passive:true,capture:true});
function pinPage(button,render) {
 cancelPagePin();
 const bar=button.parentElement, before=button.getBoundingClientRect();
 function align(){
  const delta=button.getBoundingClientRect().top-before.top;
  if(!delta)return;
  window.scrollTo({top:scrollY+delta,left:scrollX,behavior:'instant'});
  const residue=before.top-button.getBoundingClientRect().top;
  if(!residue)return;
  const offset=Number(bar.dataset.offsetY||0)+residue;
  bar.style.translate='0 '+offset+'px';
  bar.dataset.offsetY=String(offset);
 }
 render();
 align();
 pendingPageFrame=requestAnimationFrame(align);
}
// 取景只使用本次渲染的坐标。肽保留全长，双蛋白则只取双方相邻的部分。
function interfaceRegion(receptor, partner, {radius=6, bothSides=false}={}) {
 const heavy = atom => atom.elem !== 'H' && Number.isFinite(atom.x+atom.y+atom.z);
 const left=receptor.filter(heavy), right=partner.filter(heavy);
 if(!right.length||!left.length)return [...left,...right];
 const cells=new Map(), contacts=new Set(), nearby=[];
 const cell=n=>Math.floor(n/radius);
 const key=(x,y,z)=>x+','+y+','+z;
 for(const b of right){
  const id=key(cell(b.x),cell(b.y),cell(b.z));
  if(!cells.has(id))cells.set(id,[]);
  cells.get(id).push(b);
 }
 for(const a of left){
  const x=cell(a.x),y=cell(a.y),z=cell(a.z);
  let found=false;
  for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)for(let k=z-1;k<=z+1;k++){
   const group=cells.get(key(i,j,k));
   if(!group)continue;
   for(const b of group){
    if((a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2>radius*radius)continue;
    found=true;
    if(bothSides)contacts.add(b);
   }
  }
  if(found)nearby.push(a);
 }
 if(!nearby.length)return bothSides?left.concat(right):right;
 return (bothSides?[...contacts]:right).concat(nearby);
}
const framing=Object.freeze({detail:0.86,whole:0.82,isolated:0.8});
function receptorOpacity(whole) {
 const name=whole?'--receptor-whole':'--receptor-detail';
 return Number(getComputedStyle(document.documentElement).getPropertyValue(name));
}
// 仅处理独立数据行。分组、分页、含操作和有固定叙事顺序的表格保留原顺序。
const sortable=new WeakMap();
function prepareTables(root){
 for(const table of root.querySelectorAll('.card table')){
  const head=table.tHead,body=table.tBodies[0];
  if(!head||!body||head.rows.length!==1||body.rows.length<5)continue;
  if(table.offsetHeight>460)table.classList.add('ui-long-table');
  if(sortable.has(table)||table.tBodies.length!==1||table.closest('[data-grouped-rows],[data-fixed-order],details')||
     table.querySelector('[colspan],[rowspan],button,input,details,[hidden],a,[aria-sort]')||
     table.closest('.card')?.querySelector('.pages,.catalog-pages')||
     /步骤|阶段|时间点|流程|顺序|层级|窗口/.test(head.innerText))continue;
  const rows=Array.from(body.rows),columns=new Map();
  for(const th of head.rows[0].cells){
   const col=th.cellIndex;
   if(!col||!th.textContent.trim()||rows.some(row=>row.cells.length!==head.rows[0].cells.length))continue;
   const values=rows.map(row=>text(row.cells[col]).replace(/−/g,'-').match(/^([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(%|‰| Å| nm| ms)?$/));
   if(values.some(x=>!x||x[2]!==values[0]?.[2]))continue;
   const numbers=values.map(x=>Number(x[1].replaceAll(',','')));
   if(new Set(numbers).size<2)continue;
   columns.set(col,{th,numbers});
   const button=document.createElement('button');
   button.type='button';button.className='ui-sort';button.dataset.uiKind='sort';
   button.setAttribute('aria-label','排序 · '+text(th));
   button.append(...Array.from(th.childNodes));th.append(button);
   th.setAttribute('aria-sort','none');
   button.addEventListener('click',()=>sort(th.ariaSort==='none'?-(col+1):th.ariaSort==='descending'?col+1:0));
  }
  if(!columns.size)continue;
  const state={value:0,sort};sortable.set(table,state);
  function sort(value){
   if(state.value===value||!Number.isInteger(value)||rows.length!==body.rows.length||rows.some(r=>r.parentNode!==body))return;
   const column=columns.get(Math.abs(value)-1);
   if(value&&!column)return;
   for(const {th} of columns.values())th.setAttribute('aria-sort','none');
   const order=rows.map((_,i)=>i);
   if(column){
    column.th.setAttribute('aria-sort',value>0?'ascending':'descending');
    order.sort((a,b)=>Math.sign(value)*(column.numbers[a]-column.numbers[b])||a-b);
   }
   body.append(...order.map(i=>rows[i]));state.value=value;
  }
 }
}
function sortState(root){return Array.from(root.querySelectorAll('table'),t=>sortable.get(t)?.value||0)}
function applySort(root,list){root.querySelectorAll('table').forEach((t,i)=>sortable.get(t)?.sort(Array.isArray(list)?list[i]||0:0))}
function resetCharts(root){
 root.querySelectorAll('[_echarts_instance_]').forEach(el=>window.echarts?.getInstanceByDom(el)?.dispatchAction({type:'restore'}));
}
function openFigure(el){
 if(document.querySelector('dialog[open]'))return;
 const dialog=document.createElement('dialog'),stage=document.createElement('div'),tools=document.createElement('div');
 dialog.className='ui-lightbox';dialog.setAttribute('aria-label',el.getAttribute('alt')||'查看大图');
 const picture=new Image();picture.draggable=false;picture.alt=dialog.getAttribute('aria-label');
 // 直接序列化已渲染的矢量图，保留字体样式并正确转义属性中的引号。
 const svg=el.matches('svg')?el:el.querySelector('svg:not(.ui-action-icon)');
 if(el.tagName==='IMG')picture.src=el.currentSrc||el.src;
 else if(!svg){
  const chart=window.echarts?.getInstanceByDom(el);if(!chart)return;
  picture.src=chart.getDataURL({pixelRatio:2,backgroundColor:getComputedStyle(document.documentElement).getPropertyValue('--card').trim()});
 }else{
  const clone=svg.cloneNode(true);
  const props=['color','fill','stroke','stroke-width','stroke-dasharray','font-size','font-family','font-weight','opacity','text-anchor','dominant-baseline'];
  const source=[svg,...svg.querySelectorAll('*')];
  [clone,...clone.querySelectorAll('*')].forEach((node,i)=>{const css=getComputedStyle(source[i]);for(const key of props)node.style.setProperty(key,css.getPropertyValue(key))});
  const r=svg.getBoundingClientRect();
  clone.setAttribute('width',r.width);clone.setAttribute('height',r.height);
  picture.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(clone));
 }
 let scale=1,x=0,y=0,drag;
 function draw(){
  const mx=stage.clientWidth*(scale-1)/2,my=stage.clientHeight*(scale-1)/2;
  x=Math.min(mx,Math.max(-mx,x));y=Math.min(my,Math.max(-my,y));
  picture.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')';
 }
 function zoom(s,event){
  const next=Math.max(1,Math.min(6,s)),ratio=next/scale;
  const rect=stage.getBoundingClientRect();
  // 同一图像点在缩放前后保持在指针下，按钮与键盘以可视区中心为锚。
  const px=event?event.clientX-rect.left-rect.width/2:0;
  const py=event?event.clientY-rect.top-rect.height/2:0;
  x=px+(x-px)*ratio;y=py+(y-py)*ratio;
  scale=next;draw();
 }
 for(const [label,action] of [['缩小',()=>zoom(scale/1.3)],['放大',()=>zoom(scale*1.3)],['恢复',()=>zoom(1)],['关闭',()=>dialog.close()]]){
  const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.uiKind='zoom';b.onclick=action;tools.append(b);
 }
 stage.onpointerdown=e=>{if(e.button===0){drag=[e.clientX-x,e.clientY-y];stage.setPointerCapture(e.pointerId)}};
 stage.onpointermove=e=>{if(drag){x=e.clientX-drag[0];y=e.clientY-drag[1];draw()}};
 stage.onlostpointercapture=()=>drag=null;
 stage.ondblclick=()=>zoom(1);
 dialog.addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey)return;e.preventDefault();e.stopPropagation();if(!picture.hidden&&stage.contains(e.target))zoom(scale*Math.exp(-e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?stage.clientHeight:1)*.002),e)},{passive:false});
 dialog.onkeydown=e=>{
  if(e.key==='+'||e.key==='=')zoom(scale*1.3);else if(e.key==='-')zoom(scale/1.3);
  else if(e.key.startsWith('Arrow')){e.preventDefault();x+=e.key==='ArrowLeft'?40:e.key==='ArrowRight'?-40:0;y+=e.key==='ArrowUp'?40:e.key==='ArrowDown'?-40:0;draw()}
  e.stopPropagation()
 };
 picture.onerror=()=>{
  const message=document.createElement('p');
  message.setAttribute('role','alert');message.textContent='大图加载失败';
  stage.replaceChildren(message);
  for(const control of tools.querySelectorAll('button:not(:last-child)'))control.disabled=true;
 };
 dialog.onclose=()=>{dialog.remove();(el.querySelector('.ui-expand-chart')||el).focus({preventScroll:true})};
 dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
 stage.append(picture);dialog.append(stage,tools);document.body.append(dialog);figureTools(el,stage,tools,picture);stage.tabIndex=-1;stage.autofocus=true;dialog.showModal();stage.focus({preventScroll:true});
}
function prepareFigures(root){
 const elements=root instanceof HTMLImageElement?[root]:root.querySelectorAll('.card img,.card svg[viewBox],.card [_echarts_instance_]');
 for(const el of elements){
  if(el.tagName==='IMG'&&(!el.getAttribute('src')||!el.naturalWidth))continue;
  if(el.hasAttribute('data-zoomable')||el.closest('a,button,summary,dialog,.viewer,.v3d,.compare-canvas,.mol-canvas,.structure-labels,[data-interaction],.molecule-area,[role=button]')||el.querySelector('a,button,[tabindex]')||el.clientWidth<240||el.clientHeight<120)continue;
  if(el.closest('[_echarts_instance_]')!==null&&!el.hasAttribute('_echarts_instance_'))continue;
  const chart=el.hasAttribute('_echarts_instance_');
  el.dataset.zoomable='';
  if(chart){
   const button=document.createElement('button');
   button.type='button';button.className='ui-expand-chart';button.dataset.uiKind='zoom';
   button.setAttribute('aria-label','放大图表');button.append(icon('expand'));
   button.addEventListener('click',e=>{e.stopPropagation();openFigure(el)});
   el.append(button);
  }else el.tabIndex=0;
  if(!el.hasAttribute('aria-label'))el.setAttribute('aria-label','放大 · '+(el.getAttribute('alt')||el.closest('figure')?.querySelector('figcaption')?.textContent||'图表'));
  el.addEventListener('keydown',e=>{if(e.target===el&&e.key==='Enter'){e.preventDefault();openFigure(el)}});
  el.addEventListener(chart?'dblclick':'click',()=>openFigure(el));
 }
}
// 空闲时只解码邻近的图片，不提前创建图表或三维画布。
function prepareNearby(){
 const queue=new Set();
 const schedule=window.requestIdleCallback||((f)=>setTimeout(f,120));
 const observer=new IntersectionObserver(entries=>{
  for(const entry of entries){
   const image=entry.target;
   if(!entry.isIntersecting){queue.delete(image);continue}
   queue.add(image);
   schedule(()=>{if(!queue.delete(image)||!image.isConnected||!image.src)return;
    observer.unobserve(image);image.loading='eager';image.decode().catch(()=>{})});
  }
 },{rootMargin:'70% 0px'});
 document.querySelectorAll('.card img[loading=lazy]').forEach(img=>observer.observe(img));
}

let openSource;
// 汇报自行管理动态内容，平台只传可验证的组件键和条目标识。
const components=new Map();
function register(key,adapter){
 if(components.has(key))throw new Error('Duplicate report component');
 components.set(key,adapter);
}
function capture(root){
 return Object.fromEntries([...components].filter(([,a])=>root.contains(a.host)).map(([key,a])=>[key,a.read()]));
}
function restore(root,values){
 for(const [key,a] of components)if(root.contains(a.host)){
  if(values&&Object.hasOwn(values,key))a.restore(values[key]);else if(!values)a.reset();
 }
}
function locate(id){
 for(const adapter of components.values()){
  const target=adapter.locate(id);
  if(target)return target;
 }
 return null;
}
function rank(terms,id,name){
 id=id.toLowerCase();name=name.toLowerCase().trim();
 return terms.reduce((score,term)=>score+(id===term||id.split('_')[0]===term?0:name===term?1:id.includes(term)||name.includes(term)?2:3),0);
}
function uiButton(label,fn){
 const b=document.createElement('button');b.type='button';b.className='btn-action';b.textContent=label;b.onclick=fn;return b;
}

let activeFlash=null;
function clearFlash(){
 if(!activeFlash)return;
 cancelAnimationFrame(activeFlash.raf);
 clearTimeout(activeFlash.settle);
 activeFlash.cleanup();
 activeFlash.node.classList.remove('ui-nav-target');
 activeFlash=null;
}
// 页内锚点跳转高亮：静默驻留直至用户点击任意处、主动滚离或按 Esc 时清除。
function flash(node){
 clearFlash();
 node.classList.add('ui-nav-target');
 let landingY=null, scrollArmed=false;
 const dismiss=()=>clearFlash();
 const onKey=e=>{if(e.key==='Escape')dismiss();};
 const onScroll=()=>{
  if(!scrollArmed)return;
  if(landingY===null){landingY=scrollY;return;}
  if(Math.abs(scrollY-landingY)>=60)dismiss();
 };
 const cleanup=()=>{
  document.removeEventListener('pointerdown',dismiss,true);
  window.removeEventListener('keydown',onKey,true);
  window.removeEventListener('scroll',onScroll);
 };
 const raf=requestAnimationFrame(()=>{
  document.addEventListener('pointerdown',dismiss,true);
  window.addEventListener('keydown',onKey,true);
 });
 const settle=setTimeout(()=>{
  landingY=scrollY;
  scrollArmed=true;
  window.addEventListener('scroll',onScroll,{passive:true});
 },220);
 activeFlash={node,raf,settle,cleanup};
}

function enhanceSource(content,source){
 const record=content.querySelector('.report-source-record');
 if(!record)return;
 const title=content.querySelector('h3');
 if(source.dataset.sourceType==='paper'){
  const parts=[...record.querySelectorAll('dd')].filter(d=>/作者|期刊|年份|标题|出处|卷期|出版/.test(d.previousElementSibling?.textContent||'')).map(text);
  const codes=[...record.querySelectorAll('[data-source-copy]')].map(b=>(b.closest('dd')?.previousElementSibling?.textContent||'').trim()+' '+b.dataset.sourceCopy);
  const b=document.createElement('button');b.type='button';b.className='ui-cite';
  b.setAttribute('aria-label','复制文献引用');b.dataset.sourceCopy=[text(title),...parts,...codes].join('\n');
  const mark=document.createElement('span');mark.dataset.sourceCopyIcon='';b.append(mark);title.append(' ',b);
 }
}

// 仅导出坐标和数值关系明确的系列。不同单位保持逐行独立，不推算维度。
function figureRows(el){
 const opt=window.echarts?.getInstanceByDom(el)?.getOption();
 if(!opt)return [];
 const rows=[];
 for(const s of opt.series||[]){
  if(opt.legend?.some(l=>l.selected?.[s.name]===false))continue;
  if(!['bar','line','pie'].includes(s.type)||!Array.isArray(s.data)||s.stack&&s.stackStrategy==='percent')return [];
  const x=opt.xAxis?.[s.xAxisIndex||0],y=opt.yAxis?.[s.yAxisIndex||0];
  const axis=x?.type==='category'?x:y?.type==='category'?y:null;
  const valueAxis=axis===x?y:x;
  if(!axis&&s.type!=='pie')return [];
  for(const [i,d] of s.data.entries()){
   const v=d?.value??d,cat=axis?.data?.[i]??d?.name;
   if(v==null||v==='-')continue;
   if(cat==null||!['number','string'].includes(typeof v)||!Number.isFinite(Number(v)))return [];
   const caption=[s.name,valueAxis?.name].filter(Boolean).join(' · ');
   rows.push([String(cat.value??cat),caption||'数值',String(v)]);
  }
 }
 return rows;
}
function figureTools(el,stage,tools,picture){
 const rows=figureRows(el);
 const copy=uiButton('复制',async()=>{
  copy.disabled=true;
  try{
   if(!navigator.clipboard?.write||!window.ClipboardItem)throw new Error('Clipboard unavailable');
   const image=picture.decode().then(()=>{
    const canvas=document.createElement('canvas');
    const caption=el.closest('figure')?.querySelector('figcaption')?.innerText||el.closest('.chart-wrap')?.querySelector('h3')?.innerText||el.getAttribute('alt')||'';
    const factor=Math.min(4096/Math.max(picture.naturalWidth,picture.naturalHeight),el.tagName==='IMG'?1:2);
    canvas.width=Math.max(320,Math.ceil(picture.naturalWidth*factor));
    const ctx=canvas.getContext('2d'),font=getComputedStyle(document.body).fontFamily;
    const size=Math.max(14,Math.round(canvas.width/60));
    ctx.font=size+'px '+font;
    const lines=[];
    let line='';
    for(const c of caption){if(ctx.measureText(line+c).width>canvas.width-40){lines.push(line);line=''}line+=c}
    if(line)lines.push(line);
    const top=Math.ceil(lines.length*size*1.5);
    canvas.height=top+Math.ceil(picture.naturalHeight*factor);
    const style=getComputedStyle(document.documentElement);
    ctx.fillStyle=style.getPropertyValue('--card');ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.font=size+'px '+font;ctx.fillStyle=style.getPropertyValue('--ink');
    lines.forEach((v,i)=>ctx.fillText(v,20,size*(i*1.5+1)));
    ctx.drawImage(picture,(canvas.width-picture.naturalWidth*factor)/2,top,picture.naturalWidth*factor,picture.naturalHeight*factor);
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Image unavailable'))));
   });
   await navigator.clipboard.write([new ClipboardItem({'image/png':image})]);
   copy.textContent='已复制';
  }catch{copy.textContent='复制失败'}
  finally{copy.disabled=false;setTimeout(()=>copy.textContent='复制',2000)}
 });
 copy.setAttribute('aria-label','复制图片');copy.setAttribute('aria-live','polite');
 tools.lastElementChild.before(copy);
 if(!rows.length)return;
 const zooms=[...tools.children].slice(0,4);
 const page=document.createElement('div'),table=document.createElement('table'),bar=document.createElement('div');
 page.className='ui-figure-data';page.hidden=true;page.append(table,bar);stage.append(page);
 let offset=0;
 const prev=uiButton('上一页',()=>{offset--;render()}),next=uiButton('下一页',()=>{offset++;render()}),count=document.createElement('span');
 const numbers=uiButton('复制数据',async()=>{
  try{await navigator.clipboard.writeText(rows.map(row=>row.join('\t')).join('\n'));numbers.textContent='已复制'}
  catch{numbers.textContent='复制失败'}
  setTimeout(()=>numbers.textContent='复制数据',2000);
 });
 bar.append(prev,count,next,numbers);
 function render(){
  table.replaceChildren();
  const size=Math.max(1,Math.min(10,Math.floor((stage.clientHeight-110)/50)));
  const pages=Math.ceil(rows.length/size);offset=Math.min(offset,pages-1);
  for(const row of [['项目','系列','原值'],...rows.slice(offset*size,(offset+1)*size)]){
   const tr=table.insertRow();for(const value of row)tr.insertCell().textContent=value;
  }
  prev.disabled=!offset;next.disabled=offset===pages-1;count.textContent=(offset+1)+' / '+pages;
 }
 const toggle=uiButton('数据',()=>{
  page.hidden=!page.hidden;picture.hidden=!page.hidden;
  zooms.forEach(b=>b.hidden=!page.hidden);toggle.textContent=page.hidden?'数据':'图表';
  if(!page.hidden)render();
 });
 page.onpointerdown=page.ondblclick=e=>e.stopPropagation();
 const observer=new ResizeObserver(()=>{if(!page.hidden)render()});observer.observe(stage);
 stage.parentElement.addEventListener('close',()=>observer.disconnect(),{once:true});
 tools.lastElementChild.before(toggle);
}

window.reportUI=Object.freeze({register,capture,restore,locate,rank,openSource:id=>openSource?.(id)===true,notify:tell,sortState,applySort,resetCharts,placeOptions,pinPage,interfaceRegion,framing,receptorOpacity});

function normalize(root){
 const all=(s)=>[...(root.matches?.(s)?[root]:[]),...root.querySelectorAll(s)];
 all('a :is(.external-note,.ui-external-note)').forEach(note=>note.remove());
 all('img').forEach(image=>{image.draggable=false;});
 // 仅处理可编辑的汇报字段，避免浏览器或密码管理器覆盖筛选内容。
 all('input:not([type]),input[type=text],input[type=search],textarea').forEach(field=>{
  if(field.readOnly||field.disabled)return;
  for(const [name,value] of Object.entries({autocomplete:'off','data-1p-ignore':'true','data-lpignore':'true','data-bwignore':'true','data-form-type':'other'})){
   if(field.getAttribute(name)!==value)field.setAttribute(name,value);
  }
 });
 all('.card .view-tools').forEach(prepareCameras);
 all('.card :is(.segments,.segmented)').forEach(prepareSegments);
 all('td,th').forEach(cell=>{
  if(cell.matches('.num,.metric,.value')||/^[\s\d.,+−\-±/%:×eE()<>≤≥≈~—–·Åμµ²³]+$/.test(text(cell)))cell.dataset.uiNumeric='true';
  cell.querySelectorAll('b,strong,.metric,.value').forEach(x=>{if(/\d/.test(text(x)))x.dataset.uiNumeric='true';});
 });
 all('a,button,[role=button],select,input[type=checkbox],input[type=radio]').forEach(e=>{
  if(e.matches(sourceTrigger)){
   const source=sourceFor(e);
   if(source && (e.dataset.uiKind!=='reference'||e.dataset.sourceId!==source.dataset.sourceId||e.dataset.sourceType!==source.dataset.sourceType||!e.querySelector('.ui-action-icon'))){
    const type=source.dataset.sourceType||'other';
    e.dataset.uiKind='reference';e.dataset.sourceId=source.dataset.sourceId;e.dataset.sourceType=type;
    e.replaceChildren(icon(sourceIconKind(type)),document.createTextNode(sourceLabel(source)));
    e.setAttribute('aria-label','查看'+sourceLabel(source));
   }
   return;
  }
  if(isSelect(e)){decorate(e,'select');return;}
  if(e.dataset.uiKind)return;
  const label=text(e),href=e.getAttribute('href')||'';
  if(e.dataset.kind){e.dataset.uiKind=e.dataset.kind;return;}
  if(e.matches('input')){e.dataset.uiKind='display';return;}
  if(e.matches('.cite,[data-ref]')){decorate(e,'reference');return;}
  if(e.hasAttribute('download')||/下载|download/i.test(label+' '+e.id)||/\.(csv|pdb|pdf|zip|tsv|json)(\.gz)?([?#].*)?$/i.test(href)&&!/^https?:/.test(href)){decorate(e,'download');return;}
  if(href.startsWith('#')&&href.length>1){
   if(e.matches('a.inline-link')){decorate(e,'inline-jump');return;}
   decorate(e,/^#ref[-_]/i.test(href)?'reference':'jump');return;
  }
  if(/^https:\/\//.test(href)){decorate(e,'external');return;}
  decorate(e,e.matches('[aria-haspopup=listbox],.select-trigger')?'select':/^[×✕✖x]$/.test(label)||/close|关闭/i.test(e.id+' '+e.getAttribute('aria-label'))?'close':'control');
 });
 all('details>summary').forEach(s=>{
  if(s.dataset.uiReady){
   const existing=s.querySelector(':scope>.plus');
   if(existing&&!existing.querySelector(':scope>svg.plus-icon'))existing.replaceChildren(plusIcon());
   return;
  }
  s.dataset.uiReady='true';s.dataset.uiKind='disclosure';
  s.addEventListener('mousedown',e=>{if(e.detail>1)e.preventDefault();});
  if(!s.querySelector('.disclosure-title')){const span=document.createElement('span');span.className='disclosure-title';while(s.firstChild)span.append(s.firstChild);s.append(span);}
  if(!s.querySelector('.disclosure-status')){const x=document.createElement('span');x.className='disclosure-status';s.append(x);}
  let plus=s.querySelector(':scope>.plus')||s.querySelector('.plus');
  if(!plus){plus=document.createElement('span');plus.className='plus';plus.setAttribute('aria-hidden','true');s.append(plus);}
  if(!plus.querySelector(':scope>svg.plus-icon'))plus.replaceChildren(plusIcon());
  const update=()=>{s.querySelector('.disclosure-status').textContent=s.parentElement.open?'收起':'展开';};s.parentElement.addEventListener('toggle',update);update();
 });
 prepareSourceActions(root);
 all('.v3d').forEach(box=>{const button=box.querySelector('.v3d-head>.v3d-reset'),main=box.querySelector('.v3d-main');if(button&&main){const tools=document.createElement('div');tools.className='ui-camera-tools';tools.append(button);main.append(tools);}});
 all('.action-status,.download-status').forEach(e=>{if(!text(e))e.classList.add('ui-empty-status');});
 const cards=[...document.querySelectorAll('.page>.card,.wrap>.card')].filter(c=>!c.hidden&&getComputedStyle(c).display!=='none');
 const pad=n=>String(n).padStart(2,'0'),totalText=pad(cards.length);
 cards.forEach((card,index)=>{
  card.querySelectorAll(':scope>.ui-tail').forEach(e=>e.classList.remove('ui-tail'));
  let tail=[...card.children].reverse().find(e=>!['SCRIPT','STYLE'].includes(e.tagName)&&!e.classList.contains('card-page-footer')&&!e.hidden&&getComputedStyle(e).display!=='none');
  if(tail)tail.classList.add('ui-tail');
  let footer=card.querySelector(':scope>.card-page-footer');
  if(!footer){
   footer=document.createElement('footer');footer.className='card-page-footer';
   const num=document.createElement('span');num.className='card-page-num';footer.append(num);
  }
  if(card.lastElementChild!==footer)card.append(footer);
  const pageNo=index+1;
  footer.dataset.cardIndex=String(pageNo);footer.dataset.cardTotal=String(cards.length);
  footer.setAttribute('aria-label','第 '+pageNo+' 页，共 '+cards.length+' 页');
  let num=footer.querySelector('.card-page-num');
  if(!num){num=document.createElement('span');num.className='card-page-num';footer.append(num);}
  const pageLabel=pad(pageNo)+' / '+totalText;
  if(num.textContent!==pageLabel)num.textContent=pageLabel;
 });
}

const structureLabelScenes = new WeakMap();
const contactClearance = 58;
function nearestLabelEdge({x,y}, {left,top,right,bottom}) {
 return {x:Math.max(left,Math.min(right,x)), y:Math.max(top,Math.min(bottom,y))};
}
function labelHasClearance(box, points, occupied, clearance) {
 return occupied.every(b => box.right+8 <= b.left || box.left >= b.right+8 ||
   box.bottom+8 <= b.top || box.top >= b.bottom+8) && points.every(p => {
  const edge = nearestLabelEdge(p,box);
  return Math.hypot(edge.x-p.x,edge.y-p.y) >= clearance;
 });
}
function placeStructureLabel(anchor, node, width, height, protectedPoints, structurePoints, occupied) {
 const w = node.offsetWidth, h = node.offsetHeight;
 const sx = anchor.x < width/2 ? -1 : 1;
 const sy = anchor.y < height/2 ? -1 : 1;
 const directions = [[sx,sy],[-sx,sy],[sx,-sy],[-sx,-sy],[sx,0],[-sx,0],[0,sy],[0,-sy]];
 let best, leastCovered = Infinity;
 for (const offset of [64,100,145]) {
  for (const [dx,dy] of directions) {
   const left = Math.round(Math.max(12,Math.min(anchor.x + dx*offset - w*(1-dx)/2,width-w-12)));
   const top = Math.round(Math.max(12,Math.min(anchor.y + dy*offset - h*(1-dy)/2,height-h-42)));
   const box = {left,top,right:left+w,bottom:top+h};
   if (!labelHasClearance(box,protectedPoints,occupied,contactClearance)) continue;
   const covered = structurePoints.filter(p => p.x >= box.left-12 && p.x <= box.right+12 &&
    p.y >= box.top-12 && p.y <= box.bottom+12).length;
   if (!covered) return box;
   if (covered < leastCovered) {
    best = box;
    leastCovered = covered;
   }
  }
 }
 return best;
}
document.addEventListener('report-structure-labels', event => {
 const host = event.target;
 const {viewer, labels} = event.detail;
 let scene = structureLabelScenes.get(host);
 if (!scene) {
  if (!labels?.length) return;
  const layer = document.createElement('div');
  layer.className = 'structure-labels';
  layer.setAttribute('aria-hidden', 'true');
  host.append(layer);
  scene = {layer, items:[], frame:0};
  structureLabelScenes.set(host, scene);
 }
 if (labels) {
  scene.items = labels.map(({text, detail, position, protect = [], avoid = []}) => {
   const callout = document.createElement('div');
   callout.className = 'structure-callout';
   const leader = document.createElement('span');
   leader.className = 'structure-label-leader';
   const dot = document.createElement('span');
   dot.className = 'structure-label-anchor';
   const node = document.createElement('span');
   node.className = 'structure-label';
   const value = document.createElement('span');
   value.className = 'structure-label-value';
   value.textContent = text;
   node.append(value);
   if (detail) {
    const description = document.createElement('span');
    description.className = 'structure-label-detail';
    description.textContent = detail;
    node.append(description);
   }
   callout.append(leader,dot,node);
   return {node, callout, leader, dot, position, protect, avoid};
  });
  scene.layer.replaceChildren(...scene.items.map(({callout}) => callout));
 }
 if (scene.frame || !scene.items.length) return;
 scene.frame = requestAnimationFrame(() => {
  scene.frame = 0;
  if (!scene.items.length || !host.clientWidth) return;
  const bounds = host.getBoundingClientRect();
  const {clientWidth:width, clientHeight:height} = host;
  const project = positions => viewer.modelToScreen(positions).map(point => ({
   x:point.x-bounds.left-scrollX, y:point.y-bounds.top-scrollY
  }));
  const points = project(scene.items.map(({position}) => position));
  const onCanvas = ({x,y}) => x >= 0 && y >= 0 && x <= width && y <= height;
  const protectedPoints = [...points, ...project(scene.items.flatMap(({protect}) => protect))].filter(onCanvas);
  let structurePoints;
  const occupied = [];
  scene.items.forEach((item, index) => {
   const {node,callout,leader,dot} = item;
   const anchor = points[index];
   callout.hidden = !onCanvas(anchor);
   if (callout.hidden) return;
   let box = item.box;
   // 仍有足够净距时保留标签位置，避免旋转时抖动。
   if (!box || box.right > width-12 || box.bottom > height-42 ||
       box.right-box.left !== node.offsetWidth || box.bottom-box.top !== node.offsetHeight ||
       !labelHasClearance(box,protectedPoints,occupied,28)) {
    structurePoints ??= project(scene.items.flatMap(({avoid}) => avoid)).filter(onCanvas);
    box = placeStructureLabel(anchor,node,width,height,protectedPoints,structurePoints,occupied);
    item.box = box;
   }
   if (!box) { callout.hidden = true; return; }
   const edge = nearestLabelEdge(anchor,box);
   const dx = edge.x-anchor.x, dy = edge.y-anchor.y;
   node.style.left = `${box.left}px`;
   node.style.top = `${box.top}px`;
   for (const marker of [leader,dot]) {
    marker.style.left = `${anchor.x}px`;
    marker.style.top = `${anchor.y}px`;
   }
   leader.style.width = `${Math.hypot(dx,dy)}px`;
   leader.style.transform = `rotate(${Math.atan2(dy,dx)}rad)`;
   occupied.push(box);
  });
 });
});

const viewerEdgeMargin = 18;
const viewerWheelQuietMs = 180;
let structureScroll;
function currentStructureScroll() {
 const host = structureScroll?.host;
 return host?.isConnected && host.dataset.interaction === 'active' ? structureScroll : undefined;
}
function pointerWithinViewer(event, {host,left,top}, margin = 0) {
 const bounds = host.getBoundingClientRect();
 const x = event.clientX - (scrollX - left);
 const y = event.clientY - (scrollY - top);
 return x >= bounds.left-margin && x < bounds.right+margin && y >= bounds.top-margin && y < bounds.bottom+margin;
}
function restoreStructureScroll({left,top}) {
 if (scrollX !== left || scrollY !== top) window.scrollTo({left,top,behavior:'instant'});
}
function clearStructureScroll() {
 if (!structureScroll) return;
 clearTimeout(structureScroll.releaseTimer);
 structureScroll = undefined;
 delete document.documentElement.dataset.structureWheelTail;
 document.removeEventListener('wheel', containViewerWheel, true);
}
function waitForViewerWheelEnd(lock) {
 clearTimeout(lock.releaseTimer);
 lock.releaseTimer = setTimeout(clearStructureScroll, lock.lastWheel + viewerWheelQuietMs - performance.now());
}
function leaveStructureScroll(lock) {
 if (performance.now() - lock.lastWheel < viewerWheelQuietMs) {
  lock.draining = true;
  document.documentElement.dataset.structureWheelTail = '';
  waitForViewerWheelEnd(lock);
 } else clearStructureScroll();
 lock.host.blur();
}
function containViewerWheel(event) {
 const lock = structureScroll;
 if (lock?.draining) {
  // 惯性滚动没有标准结束事件。
  event.preventDefault();
  event.stopImmediatePropagation();
  lock.lastWheel = performance.now();
  waitForViewerWheelEnd(lock);
  return;
 }
 if (!currentStructureScroll() || !pointerWithinViewer(event,lock,viewerEdgeMargin)) return;
 // 避免画布边缘滚轮带动页面。
 lock.lastWheel = performance.now();
 event.preventDefault();
}
document.addEventListener('pointerdown', event => {
 if (structureScroll) clearStructureScroll();
 const host = event.target instanceof Element ? event.target.closest('.card [data-interaction]') : null;
 if (!host?.querySelector(':scope > .viewer-activation')) return;
 structureScroll = {host,left:scrollX,top:scrollY,nearEdge:false,lastWheel:-Infinity};
 document.addEventListener('wheel', containViewerWheel, {capture:true, passive:false});
}, {capture:true, passive:true});
document.addEventListener('pointerleave', event => {
 const lock = currentStructureScroll();
 if (!lock || event.target !== lock.host) return;
 // 按激活时的画布位置判断边缘。
 if (event.pointerType === 'touch' || pointerWithinViewer(event,lock,viewerEdgeMargin)) {
  event.stopPropagation();
  lock.nearEdge = event.pointerType !== 'touch';
  restoreStructureScroll(lock);
 } else leaveStructureScroll(lock);
}, {capture:true, passive:true});
document.addEventListener('pointermove', event => {
 const lock = currentStructureScroll();
 if (!lock?.nearEdge) return;
 if (pointerWithinViewer(event,lock)) lock.nearEdge = false;
 else if (!pointerWithinViewer(event,lock,viewerEdgeMargin)) leaveStructureScroll(lock);
}, {capture:true, passive:true});
document.addEventListener('blur', event => {
 if (event.target === structureScroll?.host && !structureScroll.draining) clearStructureScroll();
}, true);
document.addEventListener('keydown', event => {
 if (event.key === 'Escape' && structureScroll?.draining) clearStructureScroll();
}, true);
window.addEventListener('scroll', () => {
 const lock = structureScroll?.draining ? structureScroll : currentStructureScroll();
 if (lock) restoreStructureScroll(lock);
}, {passive:true});
window.addEventListener('blur', () => {
 const host = structureScroll?.host;
 clearStructureScroll();
 host?.blur();
});

const SUCCESS_MS=2000,ERROR_MS=6000;
let toast,timer;
function sourceFor(control){
 const source=control.dataset.sourceKey?document.getElementById(control.dataset.sourceKey):sourcesByUrl.get(control.dataset.sourceUrl);
 return source?.matches('template[data-report-source]')?source:null;
}
function sourceLabel(source){return (sourceLabels[source.dataset.sourceType]||sourceLabels.other)+' '+source.dataset.sourceId;}
function prepareSourceActions(root){
 for(const mark of root.querySelectorAll('[data-source-copy-icon]:empty'))mark.append(icon('copy'));

}

function modalTabStops(modal){
 const selectors='a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),summary,iframe,textarea,[tabindex="0"]';
 return [...modal.querySelectorAll(selectors)].filter(el=>{
  const collapsed=el.closest('details:not([open])');
  return el.getClientRects().length&&(!collapsed||el===collapsed.querySelector(':scope > summary'));
 });
}

const copyFeedback=new WeakMap();
async function copySourceNumber(button){
 const paper=button.closest('.report-source-record');
 const status=paper.querySelector('[data-source-copy-status]');
 const value=button.dataset.sourceCopy;
 let copied=false;
 status.classList.add('report-source-sr');
 status.textContent='';
 try{
  if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(value);copied=true;}
 }catch(_){} // 沙箱中可能只允许选区复制。
 if(!button.isConnected)return;
 paper.querySelector('.report-source-copy-fallback')?.remove();
 if(!copied){
  const field=document.createElement('textarea');
  field.className='report-source-copy-fallback report-source-sr';
  field.setAttribute('aria-label','复制选中的文本');
  field.readOnly=true;
  field.value=value;
  paper.append(field);
  field.focus({preventScroll:true});
  field.select();
  try{copied=document.execCommand('copy');}catch(_){}
  if(!copied){
   field.classList.remove('report-source-sr');
   status.classList.remove('report-source-sr');
   field.scrollIntoView({block:'nearest'});
   status.textContent='请手动复制选中的文本';
   return;
  }
  field.remove();
  button.focus({preventScroll:true});
 }
 const mark=button.querySelector('[data-source-copy-icon]');
 mark.replaceChildren(icon('check'));
 button.dataset.copyState='copied';
 status.textContent='已复制';
 clearTimeout(copyFeedback.get(button));
 copyFeedback.set(button,setTimeout(()=>{
  delete button.dataset.copyState;
  mark.replaceChildren(icon('copy'));
 },SUCCESS_MS));
}

function createSourceDialog(closeLabel) {
 const card=document.createElement('dialog');
 card.className='report-source-dialog';
 card.innerHTML='<header class="report-source-header"><p class="report-source-label" tabindex="-1" autofocus></p>'+
  '<button type="button" class="report-source-close"></button></header><div class="report-source-content"></div>';
 const close=card.querySelector('button');
 close.setAttribute('aria-label',closeLabel);
 setCloseIcon(close);
 close.addEventListener('click',()=>card.close());
 function outside(event){
  const bounds=card.getBoundingClientRect();
  return event.target===card&&(event.clientX<bounds.left||event.clientX>=bounds.right||
   event.clientY<bounds.top||event.clientY>=bounds.bottom);
 }
 let backdropPressed=false;
 card.addEventListener('pointerdown',event=>{backdropPressed=outside(event);});
 card.addEventListener('click',event=>{
  if(backdropPressed&&outside(event))card.close();
  backdropPressed=false;
 });
 // 长来源卡在触摸、键盘翻阅和焦点切换时与滚轮使用同一边界。
 let touchY;
 card.addEventListener('touchstart',event=>{touchY=event.touches[0].clientY;},{passive:true});
 card.addEventListener('touchmove',event=>{
  if(event.touches.length!==1)return;
  event.preventDefault();
  const y=event.touches[0].clientY;
  moveLayer(card,touchY-y);
  touchY=y;
 },{passive:false});
 card.addEventListener('focusin',event=>{
  if(!card.classList.contains('source-long'))return;
  const rect=event.target.getBoundingClientRect();
  if(rect.top<12)moveLayer(card,rect.top-12);
  else if(rect.bottom>innerHeight-12)moveLayer(card,rect.bottom-innerHeight+12);
 });
 card.addEventListener('keydown',event=>{
  if(event.metaKey||event.ctrlKey||event.altKey)return;
  const page=Math.max(1,innerHeight-48);
  const delta={ArrowUp:-40,ArrowDown:40,PageUp:-page,PageDown:page,Home:-Infinity,End:Infinity}[event.key];
  if(delta!==undefined){
   event.preventDefault();
   moveLayer(card,delta);
   return;
  }
  if(event.key!=='Tab')return;
  const focusable=modalTabStops(card);
  const edge=event.shiftKey?focusable[0]:focusable.at(-1);
  if(document.activeElement!==edge&&focusable.includes(document.activeElement))return;
  event.preventDefault();
  (event.shiftKey?focusable.at(-1):focusable[0]).focus();
 });
 document.body.append(card);
 return card;
}

function initSources(){
 const sources=[...document.querySelectorAll('template[data-report-source]')];
 if(!sources.length)return;
 for(const source of sources)if(source.dataset.sourceUrl)sourcesByUrl.set(source.dataset.sourceUrl,source);
 let dialog,trigger;
 // 短卡居中。长卡放在文档坐标中，由整页滚动，关闭回到引用位置。
 function fitDialog(){
  if(!dialog?.open)return;
  const long=dialog.offsetHeight>innerHeight-32;
  dialog.classList.toggle('source-long',long);
  if(long){
   dialog.style.top='12px';
  }else{
   dialog.style.removeProperty('top');
  }
 }
 window.addEventListener('resize',fitDialog);
 function addPdfActions(content,source){
  const url=source.dataset.sourcePdf;
  const actions=content.querySelector('.report-source-links');
  const download=document.createElement('a');
  download.href=url;
  download.download=url.split('/').pop();
  download.textContent='下载 PDF';
  decorate(download,'download');
  actions.prepend(download);
 }
 document.addEventListener('click',event=>{
  const control=event.target.closest(sourceTrigger);
  if(!control||control.getAttribute('aria-disabled')==='true')return;
  const source=sourceFor(control);
  if(source)openSource(source.id,control);
 });
 // 工作台可直达尚未渲染引用按钮的来源，沿用同一弹窗和焦点生命周期。
 openSource=(id,control=document.activeElement)=>{
  const source=document.getElementById(id);
  if(!source?.matches('template[data-report-source]')||!source.content.querySelector('h3'))return false;
  if(!dialog){
   dialog=createSourceDialog('关闭来源卡片');
   dialog.setAttribute('aria-labelledby','report-source-title');
   dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    trigger?.focus({preventScroll:true});trigger=null;
   });
  }
  if(dialog.open)return;
  clearFlash();
  trigger=control;
  const label=dialog.querySelector('.report-source-label');
  const identifier=document.createElement('span');
  identifier.className='report-source-reference-id';
  identifier.textContent=source.dataset.sourceId;
  const type=source.dataset.sourceType||'other';
  label.replaceChildren(icon(sourceIconKind(type)),document.createTextNode(sourceLabels[type]||sourceLabels.other),identifier);
  const content=dialog.querySelector('.report-source-content');
  content.replaceChildren(source.content.cloneNode(true));
  content.querySelector('h3').id='report-source-title';
  content.querySelectorAll('a[href]').forEach(link=>decorate(link,'external'));
  if(source.dataset.sourcePdf)addPdfActions(content,source);
  enhanceSource(content,source);
  if(content.querySelector('[data-source-copy]')){
   const status=document.createElement('span');
   status.className='report-source-sr';
   status.setAttribute('role','status');
   status.dataset.sourceCopyStatus='';
   content.querySelector('.report-source-record').append(status);
   prepareSourceActions(content);
  }
  dialog.classList.remove('source-long');
  dialog.style.removeProperty('top');
  dialog.showModal();
  fitDialog();
  label.focus({preventScroll:true});
  return true;
 };
}
function tell(message,state='ready'){
 if(!toast){
  toast=document.createElement('div');
  toast.className='ui-toast';
  toast.setAttribute('role','status');
  document.body.append(toast);
 }
 clearTimeout(timer);
 toast.hidden=false;
 toast.dataset.state=state;
 toast.textContent=message;
 if(state!=='pending')timer=setTimeout(()=>toast.hidden=true,state==='error'?ERROR_MS:SUCCESS_MS);
}
function navigation(e){const href=e.getAttribute('href');if(!href?.startsWith('#'))return;let target;try{target=document.getElementById(decodeURIComponent(href.slice(1)));}catch(_){}if(!target)return;for(let parent=target.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;target.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth',block:'start'});target.setAttribute('tabindex','-1');target.focus({preventScroll:true});flash(target);}
function initEvents(){
 document.addEventListener('wheel',wheelLayer,{passive:false});
 document.addEventListener('dragstart',event=>{
  if(event.target.closest('img, a:has(img)'))event.preventDefault();
 },true);
 document.addEventListener('click',event=>{
  const copy=event.target.closest('[data-source-copy]');
  if(copy)copySourceNumber(copy);
 });

 document.addEventListener('click',event=>{
  const el=event.target.closest('[data-ui-kind],a[download]');
  if(!el||event.defaultPrevented)return;
  if(el.matches('a[download]')&&el.href.startsWith('blob:')){
   tell('已发起下载 · '+(el.download||'文件'));return;
  }
  if(el.dataset.kind&&!el.matches('a[download]'))return;
  if(['jump','inline-jump','reference'].includes(el.dataset.uiKind)){if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   if(el.getAttribute('href')?.startsWith('#')){event.preventDefault();navigation(el);}return;
  }
  // 文件链接由共享层处理。动态生成的文件只在触发 Blob 下载时反馈。
  if(!el.matches('a[download],a[data-ui-kind="download"]'))return;
  const href=el.getAttribute('href');if(!href||el.origin!==location.origin)return;
  const filename=el.download||el.pathname.split('/').pop();
  if(location.protocol==='file:'){tell('已发起下载 · '+filename);return;}
  event.preventDefault();if(el.dataset.uiBusy==='true')return;
  el.dataset.uiBusy='true';el.setAttribute('aria-busy','true');tell('正在准备下载…','pending');
  fetch(href).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.blob();}).then(blob=>{
   const a=document.createElement('a');
   a.href=URL.createObjectURL(blob);a.download=filename;
   document.body.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }).catch(()=>tell('下载失败，请重试','error')).finally(()=>{
   delete el.dataset.uiBusy;el.removeAttribute('aria-busy');
  });
 });
}
// 图表读同一套角色。保留作者提供的格式、有效位数与图例语义。
function chartStyle(){
 const css=getComputedStyle(document.documentElement);
 const token=name=>css.getPropertyValue('--'+name).trim();
 const role=name=>{
  const [weight,size]=token('type-'+name).split(/\s+/);
  return {fontFamily:token('font'),fontSize:parseFloat(size),fontWeight:Number(weight)};
 };
 return {font:token('font'),axis:role('axis'),caption:role('caption'),ink:token('ink'),
  muted:token('muted'),line:token('line'),card:token('card'),radius:token('radius-inline')};
}
function patchChart(chart){
 if(chart.__reportUI)return;chart.__reportUI=true;const original=chart.setOption.bind(chart);
 chart.setOption=function(option,...args){
  if(option&&typeof option==='object'){
   const {font,axis,caption,ink,muted,line,card,radius}=chartStyle();
   option={...option,textStyle:{fontFamily:font,...option.textStyle}};
   const old=chart.getOption?.()||{};const series=option.series||old.series||[];const list=Array.isArray(series)?series:[series];const types=list.map(x=>x?.type);const polish=t=>({
    backgroundColor:card,borderColor:line,borderWidth:1,padding:[8,10],...t,
    className:t?.className||'ui-chart-tooltip',
    textStyle:{...caption,color:ink,...t?.textStyle},
    extraCssText:'border-radius:'+radius+';box-shadow:0 2px 8px rgba(0,0,0,.06);font-variant-numeric:tabular-nums;'+(t?.extraCssText||''),
    axisPointer:{...(types.includes('bar')?{type:'shadow',shadowStyle:{color:'rgba(96,124,170,.025)'}}:{}),...t?.axisPointer}
   });
   if(option.tooltip)option.tooltip=Array.isArray(option.tooltip)?option.tooltip.map(polish):polish(option.tooltip);
   else if(!old.tooltip?.length)option.tooltip=polish({trigger:types.includes('bar')||types.includes('line')?'axis':'item'});
   const axes=x=>({...x,axisLabel:{...axis,color:muted,...x?.axisLabel},axisLine:{show:false,...x?.axisLine},axisTick:{show:false,...x?.axisTick},splitLine:{...x?.splitLine,lineStyle:{color:line,width:1,...x?.splitLine?.lineStyle}}});
   for(const key of ['xAxis','yAxis'])if(option[key])option[key]=Array.isArray(option[key])?option[key].map(axes):axes(option[key]);
   if(option.toolbox)option.toolbox=Array.isArray(option.toolbox)?option.toolbox.map(t=>({...t,showTitle:false})):{...option.toolbox,showTitle:false};
   if(option.legend){const polishLegend=l=>({itemWidth:10,itemHeight:10,...l,textStyle:{...axis,color:muted,...l?.textStyle}});option.legend=Array.isArray(option.legend)?option.legend.map(polishLegend):polishLegend(option.legend);}
  }
  return original(option,...args);
 };
 // 已有图表只更新视觉字段。
 const old=chart.getOption();if(old?.tooltip?.length||old?.toolbox?.length)chart.setOption({...old?.tooltip?.length?{tooltip:old.tooltip}:{},...old?.toolbox?.length?{toolbox:old.toolbox}:{}});
}
function patchECharts(){if(!window.echarts)return;const ec=window.echarts;
 if(!ec.__reportUI){try{const init=ec.init;ec.init=function(...args){const c=init.apply(this,args);patchChart(c);return c;};ec.__reportUI=true;}catch(_){} }
 document.querySelectorAll('[_echarts_instance_]').forEach(e=>{const c=ec.getInstanceByDom(e);if(c)patchChart(c);});
}
function start(){
 document.addEventListener('load',e=>{if(e.target instanceof HTMLImageElement&&e.target.matches('.card img'))prepareFigures(e.target)},true);
 initSources();normalize(document);patchECharts();initEvents();prepareTables(document);prepareFigures(document);prepareNearby();
 let scheduled=false;const observer=new MutationObserver(mutations=>{if(!mutations.some(m=>m.type==='attributes'||m.type==='childList'&&([...m.addedNodes,...m.removedNodes].some(n=>n.nodeType===1&&!n.matches?.('.ui-toast,.ui-action-icon,.plus-icon,.ui-seg-thumb,path')))))return;if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;observer.disconnect();normalize(document);patchECharts();prepareTables(document);prepareFigures(document);observe();});});
 function observe(){observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-source-url','data-source-key','hidden']});}observe();
}
patchECharts();if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
