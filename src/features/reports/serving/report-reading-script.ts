// 与审阅桥共用章节、分页与相机定位。只有主动跳转才保存返回点，滚轮滚动只更新进度。
export const reportReadingScript = String.raw`
  var headings=[],readingTimer,returnPoints=[],readingStarted=false,readingEpoch=0;
  // 只记录版本内的结构序号和相对位置。标题仅供本机命名，搜索框内容不序列化。
  function landmarks(root){return controls(root,"article.hit,details:not(.hit > details),tbody > tr,figure,h3,[_echarts_instance_]").filter(function(e){return !e.closest("dialog,template")})}
  function landmark(root){
    var best=null,distance=Infinity;
    landmarks(root).forEach(function(el,i){
      if(el.closest("[hidden]"))return;
      var r=el.getBoundingClientRect();if(!r.height||r.bottom<=0||r.top>=innerHeight)return;
      var score=Math.abs(r.top-innerHeight*.28);
      if(r.top<innerHeight*.28&&r.bottom>innerHeight*.28)score=0;
      if(score>=distance)return;
      distance=score;
      var title=el.querySelector("summary,figcaption,th,td")||el;
      best={index:i,offset:Math.round(r.top),name:(title.innerText||"").replace(/\s+/g," ").trim().slice(0,36)};
    });
    return best;
  }
  // 只累计阅读区主动滚动的实际位移，忽略续读、导航定位与浮层内滚动。
  var readingScrollStart=null;
  function beginReadingScroll(e){
    if(e.defaultPrevented||e.ctrlKey||e.metaKey||readingScrollStart!==null)return;
    if(e.type==="keydown"&&(!["ArrowDown","ArrowUp","PageDown","PageUp","Home","End"," "].includes(e.key)
      ||e.target.closest?.("input,textarea,select,[contenteditable]")))return;
    readingScrollStart=scrollY();
  }
  ["wheel","touchstart","keydown"].forEach(function(name){
    window.addEventListener(name,beginReadingScroll,{passive:true});
  });
  function readingPosition(jumped,restored){
    if(document.readyState==="loading")return;
    var y=Math.round(scrollY()),index=0,top=0;
    if(jumped)readingScrollStart=null;
    // 从主动滚动的起点算净位移，往返查看同段不累计路程。
    var scrollScreens=readingScrollStart===null?null:Math.abs(y-readingScrollStart)/Math.max(1,innerHeight);
    var atEnd=y>0&&y+innerHeight>=document.documentElement.scrollHeight-2;
    for(var i=0;i<headings.length;i++){
      var r=headings[i].el.getBoundingClientRect();
      if(!atEnd&&r.top>Math.min(140,innerHeight*0.25))break;
      if(r.height){index=i;top=Math.round(r.top+y)}
    }
    var target=landmark(readingRoot(index));
    emit({type:"reading-position",position:{label:target?.name,y:y,sectionIndex:index,offset:y-top,state:readingState(readingRoot(index),target)},jumped:!!jumped,restored:!!restored,scrollScreens:scrollScreens,depth:returnPoints.length});
  }
  // 自由输入的筛选词只用于本次返回，不进入分享链接、讲解标记或续读记录。
  var pagerSel=".pages,.catalog-pages", groupSel=".segments,[role=group]:has(>button[data-value][aria-pressed])";
  function controls(root,sel){return Array.from(root.querySelectorAll(sel)).filter(function(el){return !isOwnNode(el)})}
  function readingRoot(i){var h=headings[i];return h&&findEnclosingCard(h.el)||document.body}
  function filtersOf(root,local){
    return {sort:window.reportUI?.sortState?.(root),
      s:controls(root,"select").map(function(s){return s.selectedIndex}),
      g:controls(root,groupSel).map(function(g){return controls(g,"button[aria-pressed]").findIndex(function(b){return b.getAttribute("aria-pressed")==="true"})}),
      q:local?controls(root,'input[type="search"]').map(function(e){return e.value}):[]};
  }
  function readingState(root,anchor){
    var data={...filtersOf(root,false),a:anchor?[anchor.index,anchor.offset]:undefined,
      p:controls(root,pagerSel).map(function(b){return parsePagerSpan(b)?.page||1}),
      d:controls(root,"details").flatMap(function(d,i){return d.open?[i]:[]})};
    var target=viewerNodes(root).find(function(v){var r=v.getBoundingClientRect();return r.height&&r.bottom>0&&r.top<innerHeight});
    if(target){
      var fp=captureCamera(target,target,root);
      if(fp.cameraView)data.c=[fp.viewerIndex,fp.cameraView.map(function(v){return +v.toFixed(5)}),fp.cameraMode||""];
    }
    var json=JSON.stringify(data);
    return json.length<=2400?json:"";
  }
  function readState(value){
    if(typeof value!=="string"||value.length>2400)return null;
    try{
      var data=JSON.parse(value);
      if(!["p","s","g","d"].every(function(k){return Array.isArray(data[k])&&data[k].length<=200&&data[k].every(function(n){return Number.isInteger(n)&&n>=-1&&n<=10000})}))return null;
      if(!Array.isArray(data.q)||data.q.length>200||!data.q.every(function(t){return typeof t==="string"&&t.length<=120}))return null;
      return data;
    }catch{return null}
  }
  function setFilters(root,data){
    window.reportUI?.applySort?.(root,data?.sort);
    controls(root,groupSel).forEach(function(g,i){
      var b=controls(g,"button[aria-pressed]")[data?data.g[i]:0];
      if(b&&!b.disabled&&b.getAttribute("aria-pressed")==="false")b.click();
    });
    controls(root,"select").forEach(function(s,i){
      var j=data?data.s[i]:0;
      if(s.options[j]&&s.selectedIndex!==j){s.selectedIndex=j;s.dispatchEvent(new Event("change",{bubbles:true}))}
    });
    controls(root,'input[type="search"]').forEach(function(e,i){
      var q=data?(data.q[i]??""):"";
      if(typeof q==="string"&&e.value!==q){e.value=q;e.dispatchEvent(new Event("input",{bubbles:true}))}
    });
  }
  function afterReadingLayout(epoch,fn){
    var frames=0;
    function settle(){
      if(epoch!==readingEpoch)return;
      if(++frames>=4)fn();else requestAnimationFrame(settle);
    }
    requestAnimationFrame(settle);
  }
  ["wheel","touchstart","pointerdown"].forEach(function(event){
    window.addEventListener(event,function(){readingEpoch++},{passive:true,capture:true});
  });
  function restoreReading(pos,automatic){
    readingScrollStart=null;
    var root=readingRoot(pos.sectionIndex),data=readState(pos.state),h=headings[pos.sectionIndex];
    clearCameraRestoreTimers();
    var epoch=++readingEpoch;
    var anchor=null;
    if(data){
      setFilters(root,{...data,q:[]});
      data.p.forEach(function(page,i){restorePageState(root,page,i)});
      if(Array.isArray(data.a)&&Number.isInteger(data.a[0])&&Number.isFinite(data.a[1])&&Math.abs(data.a[1])<50000){
        anchor=landmarks(root)[data.a[0]];
        if(anchor&&!anchor.getClientRects().length)revealPage(anchor);
      }
      controls(root,"details").forEach(function(d,i){d.open=data.d.includes(i)});
    }
    function align(){
      if(epoch!==readingEpoch)return;
      window.scrollTo({top:Math.max(0,anchor?.getClientRects().length?docRectOf(anchor).top-data.a[1]:h&&pos.sectionIndex>0?docRectOf(h.el).top+pos.offset:pos.y),behavior:"instant"});
      scheduleReading();
    }
    align();
    // 主动从头阅读后可能立即返回，先同步位置，不能等到下一次滚动上报。
    if(!automatic)readingPosition(false);
    function finish(){
      if(epoch!==readingEpoch)return;
      align();
      if(automatic)readingPosition(false,true);
      var c=data?.c;
      if(Array.isArray(c)&&Number.isInteger(c[0])&&c[0]>=0&&Array.isArray(c[1])&&c[1].length===8&&c[1].every(Number.isFinite)&&typeof c[2]==="string")
        restoreCameraViewIn(root,{viewerIndex:c[0],cameraView:c[1],cameraMode:c[2]},true);
    }
    afterReadingLayout(epoch,function(){
      // 字体替换会改变换行。只在续读首屏等候，慢字体不能阻塞阅读。
      if(automatic&&document.fonts?.status==="loading"){
        Promise.race([document.fonts.ready,new Promise(function(resolve){setTimeout(resolve,350)})]).then(finish,finish);
      }else finish();
    });
  }
  function resetSection(index){
    if(!headings[index])return;
    rememberPosition();
    var root=readingRoot(index),before=scrollY(),epoch=readingEpoch;
    setFilters(root,null);
    controls(root,pagerSel).forEach(function(_,i){restorePageState(root,1,i)});
    controls(root,"details").forEach(function(d){d.open=false});
    controls(root,'[data-ui-kind="camera-reset"]').forEach(function(b){if(b.offsetWidth&&!b.disabled)b.click()});
    window.reportUI?.resetCharts?.(root);
    afterReadingLayout(epoch,function(){
      var r=docRectOf(root);
      window.scrollTo({top:Math.min(before,Math.max(r.top-16,r.top+r.height-innerHeight)),behavior:"instant"});
      scheduleReading();
    })
  }
  function revealPage(node){
    var root=findEnclosingCard(node)||node.closest(".card,section")||document.body;
    function hidden(){return !!node.closest("[hidden]")||!node.getClientRects().length}
    if(!hidden())return true;
    var bars=controls(root,pagerSel);
    if(!bars.length)return false;
    setFilters(root,null);
    for(var i=0;i<bars.length&&hidden();i++){
      var pager=parsePagerSpan(bars[i]);
      if(!pager)continue;
      for(var j=1;j<=Math.min(200,pager.total)&&hidden();j++){
        restorePageState(root,j,i);
      }
    }
    return !hidden();
  }
  var findQuery="",findIndex=-1,findStyle,findTimer,findOrigin=null,findActive=false,landingY=null;
  function findResult(current,total){
    var changed=findOrigin&&returnPoints.at(-1)===findOrigin&&
      JSON.stringify(findOrigin.filters)!==JSON.stringify(filtersOf(document.body,true));
    emit({type:"find-result",current:current,total:total,filtersChanged:!!changed});
  }
  // 首页命中允许停留核对。离开附近才收起，折返时取消计时。
  function updateLanding(){
    clearTimeout(findTimer);
    if(landingY!==null&&readingScrollStart!==null&&Math.abs(scrollY()-landingY)>=innerHeight)
      findTimer=setTimeout(clearFind,1200);
  }
  function clearFind(){
    landingY=null;
    clearTimeout(findTimer);
    if(window.CSS?.highlights)CSS.highlights.delete("surge-find");
    findStyle?.remove();
  }
  function revealSearch(text,step,interactive,hit){
    clearFind();
    var needle=normText(text).toLowerCase();
    findActive=!!interactive;
    if(!needle){
      findQuery="";findIndex=-1;
      if(!interactive)findOrigin=null;
      return;
    }
    var walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    var nodes=[],content="",node,block;
    while((node=walk.nextNode())){
      var p=node.parentElement;
      if(!p||isOwnNode(p)||p.closest("script,style,noscript,template,select,textarea,iframe,canvas,[aria-hidden=true]"))continue;
      var hidden=p.closest("[hidden]");
      if(hidden&&!hidden.closest(".card,section,article")?.querySelector(pagerSel)&&!hidden.parentElement?.closest(".card,section")?.querySelector(pagerSel))continue;
      var next=p.closest("p,div,h1,h2,h3,h4,h5,h6,section,article,li,tr,td,th,summary,details,header,footer,button");
      if(next!==block&&content)content+=" ";
      block=next;
      nodes.push({node:node,at:content.length});
      content+=node.data;
    }
    var pattern=needle.split(/\s+/).map(function(s){return s.replace(/[.*+?^$()|[\]{}\\]/g,"\\$&")}).join("\\s+");
    var matches=Array.from(content.matchAll(new RegExp(pattern,"gi")));
    function locate(index){for(var i=nodes.length-1;i>=0;i--)if(nodes[i].at<=index)return nodes[i]}
    if(!matches.length){findQuery=needle;findResult(0,0);return}
    if(findIndex<0||findQuery!==needle||!step){
      if(!findOrigin||returnPoints.at(-1)!==findOrigin){
        rememberPosition();
        findOrigin=returnPoints.at(-1);
      }
      findIndex=Number.isInteger(hit)&&hit>=0&&hit<matches.length?hit:0;
    }else findIndex=(findIndex+step+matches.length)%matches.length;
    findQuery=needle;
    var match=matches[findIndex];
    var first=locate(match.index),last=locate(match.index+match[0].length-1);
    var parent=first.node.parentElement;
    for(var el=parent;el;el=el.parentElement)if(el.tagName==="DETAILS"&&!el.querySelector("summary")?.contains(parent))el.open=true;
    revealPage(parent);
    for(var el=parent;el;el=el.parentElement)if(el.tagName==="DETAILS"&&!el.querySelector("summary")?.contains(parent))el.open=true;
    var range=new Range();
    range.setStart(first.node,match.index-first.at);
    range.setEnd(last.node,match.index+match[0].length-last.at);
    function align(){
      var box=range.getBoundingClientRect();
      if(box.height)window.scrollTo({top:scrollY()+box.top-innerHeight*.35,behavior:"instant"});
    }
    align();
    var epoch=++readingEpoch;
    // 分页和展开会各自补偿布局。等本轮补偿结束再定位，用户操作优先。
    afterReadingLayout(epoch,function(){
      align();
      if(!interactive&&landingY!==null)landingY=scrollY();
    });
    findResult(range.getBoundingClientRect().height?findIndex+1:0,matches.length);
    if(window.CSS?.highlights&&window.Highlight){
      findStyle=document.createElement("style");
      findStyle.textContent="::highlight(surge-find){background:Highlight;color:HighlightText}";
      document.head.append(findStyle);
      CSS.highlights.set("surge-find",new Highlight(range));
      if(!interactive)landingY=scrollY();
    }
  }
  window.addEventListener("scroll",updateLanding,{passive:true});
  // 在子层收起前记录优先级，避免一次 Esc 关闭两层。
  var nestedEscape;
  window.addEventListener("keydown",function(e){
    if(e.key!=="Escape")return;
    nestedEscape=!!(e.isComposing||root?.activeElement||root?.querySelector("dialog[open]")||
      document.querySelector('dialog[open],[aria-haspopup][aria-expanded=true],[role=combobox][aria-expanded=true],[role=dialog]:not([hidden]),[data-interaction=active]'));
  },true);
  window.addEventListener("keydown",function(e){
    if(e.isComposing||e.defaultPrevented)return;
    if(e.key==="Escape"&&!nestedEscape){
      if(findActive){e.preventDefault();emit({type:"close-find"})}
      else if(landingY!==null)clearFind();
      return;
    }
    if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!state.enabled&&["ArrowUp","ArrowDown"].includes(e.key)&&!e.target.closest?.("input,textarea,select,[contenteditable]")){
      emit({type:"talk-step",step:e.key==="ArrowUp"?-1:1});return;
    }
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="f"&&!e.shiftKey&&!e.altKey&&!root?.activeElement){
      e.preventDefault();emit({type:"open-find"});
    }
  });
  function scheduleReading(){
    if(readingTimer)return;
    readingTimer=setTimeout(function(){readingTimer=null;readingPosition(false)},140);
  }
  function rememberPosition(){
    if(landingY!==null)clearFind();
    var point={filters:filtersOf(document.body,true),x:scrollX(),y:scrollY(),pages:[],details:[],cameras:[]};
    document.querySelectorAll(".pages,.catalog-pages").forEach(function(bar){
      var page=parsePagerSpan(bar);
      if(page&&page.total>1)point.pages.push([bar.parentElement,page.page,Array.from(bar.parentElement.querySelectorAll(".pages,.catalog-pages")).indexOf(bar)]);
    });
    document.querySelectorAll("details").forEach(function(el){
      if(isOwnNode(el))return;
      point.details.push([el,el.open,el.open?cleanSummaryKey(el.querySelector("summary")?.textContent||""):"",findEnclosingCard(el)]);
    });
    viewerNodes(document).forEach(function(el){
      var r=el.getBoundingClientRect();
      if(!r.height||r.bottom<0||r.top>innerHeight)return;
      var root=findEnclosingCard(el)||document.body;
      var camera=captureCamera(el,el,root);
      if(!camera.cameraView)return;
      point.cameras.push([root,camera]);
    });
    returnPoints.push(point);
    if(returnPoints.length>20)returnPoints.shift();
    ++readingEpoch;
    readingPosition(true);
  }
  function returnToReading(){
    clearFind();findOrigin=null;findIndex=-1;
    readingScrollStart=null;
    var point=returnPoints.pop();
    if(!point)return;
    var epoch=++readingEpoch;
    clearCameraRestoreTimers();
    setFilters(document.body,point.filters);
    point.pages.forEach(function(p){if(p[0].isConnected)restorePageState(p[0],p[1],p[2])});
    point.details.forEach(function(d){
      var el=d[0].isConnected?d[0]:d[2]&&findDetailsBySummary(d[2],d[3]);
      if(el&&el.open!==d[1])el.open=d[1];
    });
    point.cameras.forEach(function(c){restoreCameraViewIn(c[0],c[1],true)});
    function restore(){
      if(epoch!==readingEpoch)return;
      window.scrollTo({top:point.y,left:point.x,behavior:"instant"});
      scheduleRender();scheduleReading();
    }
    restore();
    readingPosition(false);
    requestAnimationFrame(function(){requestAnimationFrame(restore)});
  }
  ["input","change","click","toggle","pointerup"].forEach(function(kind){document.addEventListener(kind,scheduleReading,true)});
  window.addEventListener("scroll",scheduleReading,{passive:true});
  window.addEventListener("resize",scheduleReading);
  // 指针跨入沙箱时，外层按钮可能收不到离开事件。仅在悬停后监听一次正文移动。
  function enteredReading(){emit({type:"reading-enter"})}
  window.addEventListener("pointerdown",function(){
    if(landingY!==null)clearFind();
    emit({type:"reading-dismiss"});
  },true);
  window.addEventListener("click",function(e){
    if(!e.isTrusted||e.ctrlKey||e.metaKey||isOwnNode(e.target))return;
    var link=e.target.closest?.('a[href^="#"],[data-jump],[data-scroll-to],[data-target^="#"]');
    if(link&&link.getAttribute("href")!=="#")rememberPosition();
  },true);
`;
