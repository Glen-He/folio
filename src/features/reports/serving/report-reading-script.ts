import { excludedTextTags, textBlockTags } from "../data/report-text";

// 与审阅桥共用章节、分页与相机定位。只有主动跳转才保存返回点，滚轮滚动只更新进度。
export const reportReadingScript = String.raw`
  var headings=[],readingTimer,returnPoints=[],readingStarted=false,readingEpoch=0;
  // 只在正文跨过固定距离时通知父页，独立于章节解析、进度采样和延迟脚本。
  const backToTopDistance=320;
  var backToTopVisible;
  function syncBackToTop(force){
    const visible=window.scrollY>=backToTopDistance;
    if(!force&&visible===backToTopVisible)return;
    backToTopVisible=visible;
    emit({type:"back-to-top-visibility",visible:visible});
  }
  window.addEventListener("scroll",function(){syncBackToTop(false)},{passive:true});
  window.addEventListener("pageshow",function(){syncBackToTop(true)});
  // 优先定位阅读区内有稳定编号的条目，普通内容记录版本内的结构序号。
  function landmarks(root){return controls(root,"[data-entry-key],article.hit,details:not(.hit > details),tbody > tr,figure,h3,[_echarts_instance_]").filter(function(e){return !e.closest("dialog,template")})}
  function landmark(root){
    var best=null,distance=Infinity;
    landmarks(root).forEach(function(el,i){
      if(el.closest("[hidden]"))return;
      var r=el.getBoundingClientRect();if(!r.height||r.bottom<=0||r.top>=innerHeight)return;
      var score=Math.abs(r.top-innerHeight*.28);
      if(r.top<innerHeight*.28&&r.bottom>innerHeight*.28)score=0;
      // 筛选到单行后，附近的标题不能抢走分享目标。上下边缘刚露出的行除外。
      const key=el.closest("[data-entry-key]")?.dataset.entryKey;
      if(key&&r.bottom>=innerHeight*.15&&r.top<=innerHeight*.75)score-=innerHeight;
      if(score>=distance)return;
      distance=score;
      var title=el.querySelector("summary,figcaption,th,td")||el;
      best={key,index:i,offset:Math.round(r.top),name:(title.innerText||"").replace(/\s+/g," ").trim().slice(0,36)};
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
  function readingSearches(root){
    return searchInputs(root).slice(0,32).map(function(e){return e.value.length<=240?e.value:""});
  }
  function readingPosition(jumped){
    if(!initialized)return;
    var y=Math.round(scrollY()),index=0,top=0;
    if(jumped)readingScrollStart=null;
    // 手动滚回栈顶返回点附近且页面状态一致时，说明读者已回到原处，自动清理该返回点。
    if(!jumped&&readingScrollStart!==null&&returnPoints.length){
      var topPoint=returnPoints.at(-1);
      if(topPoint&&Math.abs(y-topPoint.y)<=120&&Math.abs(y-readingScrollStart)>=200&&sameViewState(snapshotPosition(),topPoint)){
        returnPoints.pop();
        readingScrollStart=null;
      }
    }
    // 从主动滚动的起点算净位移，往返查看同段不累计路程。
    var scrollScreens=readingScrollStart===null?null:Math.abs(y-readingScrollStart)/Math.max(1,innerHeight);
    var atEnd=y>0&&y+innerHeight>=document.documentElement.scrollHeight-2;
    for(var i=0;i<headings.length;i++){
      var r=headings[i].el.getBoundingClientRect();
      if(!atEnd&&r.top>Math.min(140,innerHeight*0.25))break;
      if(r.height){index=i;top=Math.round(r.top+y)}
    }
    var root=readingRoot(index),target=landmark(root),searches=readingSearches(root);
    emit({type:"reading-position",position:{searches:searches,label:target?.name,y:y,sectionIndex:index,offset:y-top,state:readingState(root,target)},jumped:!!jumped,scrollScreens:scrollScreens,depth:returnPoints.length});
  }
  function searchInputs(root){return controls(root,'input[type="search"]').filter(function(e){return !e.closest("dialog")})}
  var pagerSel=".pages,.catalog-pages", groupSel=".segments,[role=group]:has(>button[data-value][aria-pressed])";
  function controls(root,sel){return Array.from(root.querySelectorAll(sel)).filter(function(el){return !isOwnNode(el)})}
  function readingRoot(i){var h=headings[i];return h&&findEnclosingCard(h.el)||document.body}
  function filtersOf(root,local){
    return {widgets:window.reportUI?.capture?.(root),sort:window.reportUI?.sortState?.(root),
      s:controls(root,"select").map(function(s){return s.selectedIndex}),
      g:controls(root,groupSel).map(function(g){return controls(g,"button[aria-pressed]").findIndex(function(b){return b.getAttribute("aria-pressed")==="true"})}),
      q:local?searchInputs(root).map(function(e){return e.value}):[]};
  }
  function readingState(root,anchor){
    var data={...filtersOf(root,false),key:anchor?.key,a:anchor?[anchor.index,anchor.offset]:undefined,
      p:controls(root,pagerSel).map(function(b){return parsePagerSpan(b)?.page||1}),
      open:controls(root,"[data-entry-key] > details[open]").map(d=>d.parentElement.dataset.entryKey),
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
    // 先展开所属组件，再填入本机查询。输入事件会重置分页，最后恢复组件的页码。
    const widgets=data?.widgets;
    window.reportUI?.restore?.(root,widgets);
    let searched=false;
    searchInputs(root).forEach(function(e,i){
      var q=data?(data.q[i]??""):"";
      if(typeof q==="string"&&e.value!==q){searched=true;e.value=q;e.dispatchEvent(new Event("input",{bubbles:true}))}
    });
    if(searched&&widgets)window.reportUI?.restore?.(root,widgets);
  }
  // 分页与折叠会在下一帧补偿布局，随后按更新后的坐标定位。新操作使旧任务失效。
  function afterReadingLayout(epoch,fn){
    requestAnimationFrame(function(){
      if(epoch!==readingEpoch)return;
      requestAnimationFrame(function(){if(epoch===readingEpoch)fn()});
    });
  }
  ["wheel","touchstart","pointerdown","keydown"].forEach(function(event){
    window.addEventListener(event,function(e){
      if(event==="keydown"&&["Control","Meta","Alt","Shift"].includes(e.key))return;
      readingEpoch++;
      clearCameraRestores();
    },{passive:true,capture:true});
  });
  function restoreReading(pos){
    readingScrollStart=null;
    var root=readingRoot(pos.sectionIndex),data=readState(pos.state),h=headings[pos.sectionIndex];
    clearCameraRestores();
    var epoch=++readingEpoch;
    var anchor=null;
    if(data){
      var local=Array.isArray(pos.searches)&&pos.searches.length<=32&&pos.searches.every(function(t){return typeof t==="string"&&t.length<=240});
      setFilters(root,{...data,q:local?pos.searches:[]});
      data.p.forEach(function(page,i){restorePageState(root,page,i)});
      if(Array.isArray(data.a)&&Number.isInteger(data.a[0])&&Number.isFinite(data.a[1])&&Math.abs(data.a[1])<50000){
        anchor=data.key?window.reportUI?.locate?.(data.key):landmarks(root)[data.a[0]];
        if(data.key&&anchor&&!local)flashReading(anchor);
        if(anchor&&!anchor.getClientRects().length)revealPage(anchor);
      }
      controls(root,"details").forEach(function(d,i){d.open=d.parentElement?.hasAttribute("data-entry-key")&&Array.isArray(data.open)?data.open.includes(d.parentElement.dataset.entryKey):data.d.includes(i)});
    }
    function align(){
      if(epoch!==readingEpoch)return;
      window.scrollTo({top:Math.max(0,anchor?.getClientRects().length?docRectOf(anchor).top-data.a[1]:h&&pos.sectionIndex>0?docRectOf(h.el).top+pos.offset:pos.y),behavior:"instant"});
      scheduleReading();
    }
    align();
    readingPosition(false);
    afterReadingLayout(epoch,function(){
      align();
      var c=data?.c;
      if(Array.isArray(c)&&Number.isInteger(c[0])&&c[0]>=0&&Array.isArray(c[1])&&c[1].length===8&&c[1].every(Number.isFinite)&&typeof c[2]==="string")
        restoreCameraViewIn(root,{viewerIndex:c[0],cameraView:c[1],cameraMode:c[2]},true);
    });
  }
  function resetSection(index){
    if(!headings[index])return;
    var beforeSnap=snapshotPosition();
    var root=readingRoot(index),before=scrollY(),epoch=readingEpoch;
    setFilters(root,null);
    controls(root,pagerSel).forEach(function(_,i){restorePageState(root,1,i)});
    controls(root,"details").forEach(function(d){d.open=false});
    controls(root,'[data-ui-kind="camera-reset"]').forEach(function(b){if(b.offsetWidth&&!b.disabled)b.click()});
    window.reportUI?.resetCharts?.(root);
    afterReadingLayout(epoch,function(){
      var r=docRectOf(root);
      window.scrollTo({top:Math.min(before,Math.max(r.top-16,r.top+r.height-innerHeight)),behavior:"instant"});
      var afterSnap=snapshotPosition();
      if(Math.abs(afterSnap.y-beforeSnap.y)>=160||!sameViewState(beforeSnap,afterSnap)){
        commitReturnPoint(beforeSnap,false);
      }
      scheduleReading();
    })
  }
  function revealPage(node){
    var root=findEnclosingCard(node)||node.closest(".card,section")||document.body;
    function hidden(){return !!node.closest("[hidden]")||!node.getClientRects().length}
    if(!hidden())return true;
    const entry=node.closest("[data-entry-key]");
    if(entry&&window.reportUI?.locate?.(entry.dataset.entryKey)&&!hidden())return true;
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
  // 短暂高亮由动画层托管，重复定位不会把上一次高亮写回汇报的内联样式。
  function flashReading(node){
    var outline="2px solid var(--accent, Highlight)";
    node.animate([{outline},{outline}],1800);
  }
  function jumpElement(node){
    if(!node)return false;
    for(let parent=node;parent;parent=parent.parentElement)if(parent.tagName==="DETAILS")parent.open=true;
    revealPage(node);
    node.scrollIntoView({block:"center",behavior:"instant"});
    flashReading(node);
    return true;
  }
  function openRecord(id){
    if(!id)return false;
    const source=document.getElementById(id);
    if(source?.matches("template[data-report-source]"))return window.reportUI?.openSource?.(id);
    return jumpElement(window.reportUI?.locate?.(id));
  }
  // 快览沿用实际定位。片段只在当前预览框读取，不写入浏览进度。
  window.addEventListener("load",function(){
    const hash=new URLSearchParams(location.hash.slice(1));
    if(!hash.has("quick"))return;
    if(hash.has("find"))revealSearch(hash.get("find").slice(0,120),0,false,Number(hash.get("hit")));
    else openRecord(hash.get("entry")||hash.get("source"));
  },{once:true});
  var findRows=[],findText="",findQuery="",findIndex=-1,findStyle,findTimer,findOrigin=null,findActive=false,landingY=null;
  function findResult(current,total){
    var changed=findOrigin&&returnPoints.at(-1)===findOrigin&&
      JSON.stringify(findOrigin.filters)!==JSON.stringify(filtersOf(document.body,true));
    emit({type:"find-result",query:findText,current:current,total:total,filtersChanged:!!changed,rows:findRows.slice(0,40)});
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
    if(window.CSS?.highlights)CSS.highlights.delete("viewer-find");
    findStyle?.remove();
  }
  // 查找与划词批注共用原始文本偏移。行内标签连续拼接，块之间才插入分隔。
  function collectTextMap(scope,search){
    // 只给查找加入换行边界，既有划词锚点仍使用原字符偏移。
    var walk=document.createTreeWalker(scope,search?NodeFilter.SHOW_ALL:NodeFilter.SHOW_TEXT,
      search?function(n){
        if(n.nodeType===Node.TEXT_NODE)return NodeFilter.FILTER_ACCEPT;
        if(n.nodeType!==Node.ELEMENT_NODE)return NodeFilter.FILTER_SKIP;
        if(isOwnNode(n)||n.matches("${excludedTextTags.join(",")},dialog,[data-dynamic-table],[aria-hidden=true]")||n.style?.display==="none")
          return NodeFilter.FILTER_REJECT;
        // 分页组件通过 hidden 隐藏未选页，定位命中时再展开。
        if(n.hidden&&!n.closest(".card,section,article")?.querySelector(pagerSel)&&!n.parentElement?.closest(".card,section")?.querySelector(pagerSel))
          return NodeFilter.FILTER_REJECT;
        return n.tagName==="BR"?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_SKIP;
      }:null);
    var nodes=[],content="",node,block;
    while((node=walk.nextNode())){
      if(node.nodeType===Node.ELEMENT_NODE){content+=" ";continue}
      var p=node.parentElement;
      if(!p||(!search&&(isOwnNode(p)||p.closest("${excludedTextTags.join(",")}"))))continue;
      var next=p.closest(search?"${textBlockTags.join(",")}":"p,div,h1,h2,h3,h4,h5,h6,section,article,li,tr,td,th,summary,details,header,footer,button");
      if(next!==block&&content)content+=" ";
      block=next;
      nodes.push({node:node,at:content.length});
      content+=node.data;
    }
    return {nodes,content};
  }
  function textMatches(content,needle,flags){
    var pattern=needle.split(/\s+/).map(function(s){return s.replace(/[.*+?^$()|[\]{}\\]/g,"\\$&")}).join("\\s+");
    return content.matchAll(new RegExp(pattern,flags));
  }
  function rangeForMatch(nodes,match){
    const start=match.index,end=start+match[0].length;
    const first=nodes.findLast(n=>n.at<=start),last=nodes.findLast(n=>n.at<end);
    const range=new Range();
    range.setStart(first.node,start-first.at);
    range.setEnd(last.node,end-last.at);
    return range;
  }
  function revealSearch(text,step,interactive,hit){
    clearFind();findRows=[];findText=text;
    var needle=normText(text).toLowerCase();
    findActive=!!interactive;
    if(!needle){
      findQuery="";findIndex=-1;
      if(!interactive)findOrigin=null;
      return;
    }
    var {nodes,content}=collectTextMap(document.body,true);
    var matches=Array.from(textMatches(content,needle,"gi"));

    if(interactive){
      let at=0;
      findRows=matches.map(m=>{
        while(nodes[at+1]&&nodes[at+1].at<=m.index)at++;
        const parent=nodes[at].node.parentElement;
        const head=parent.closest(".card")?.querySelector("h2");
        const section=head?normText(head.textContent).slice(0,28):parent.closest("table")?"表格":"正文";
        return (section+" · "+normText(content.slice(Math.max(0,m.index-12),m.index+40))).slice(0,120)
      });
      const records=[];
      for(const t of document.querySelectorAll("template[data-report-source],template[data-report-entry]")){
        const name=t.dataset.name||"",code=t.dataset.sourceId||"";
        const value=normText(code+" "+name+" "+t.content.textContent);
        const i=value.toLowerCase().indexOf(needle);
        if(i<0)continue;
        const label=t.hasAttribute("data-report-entry")?"条目":"来源";
        const rank=window.reportUI?.rank?.([needle],code,name)??3;
        records.push({id:t.id,rank:rank,label:(label+" · "+value.slice(Math.max(0,i-12),i+60)).slice(0,120)});
      }
      records.sort((a,b)=>a.rank-b.rank);
      const first=records.filter(r=>r.rank<=1),last=records.slice(first.length);
      matches.unshift(...first);matches.push(...last);
      findRows.unshift(...first.map(r=>r.label));findRows.push(...last.map(r=>r.label));
    }
    if(!matches.length){findQuery=needle;findResult(0,0);return}
    if(findIndex<0||findQuery!==needle||!step){
      if(interactive&&(!findOrigin||returnPoints.at(-1)!==findOrigin)){
        rememberPosition(true);
        findOrigin=returnPoints.at(-1);
      }
      findIndex=Number.isInteger(hit)&&hit>=0&&hit<matches.length?hit:0;
    }else findIndex=(findIndex+step+matches.length)%matches.length;
    findQuery=needle;
    var match=matches[findIndex];
    if(match.id){
      // 输入时不弹来源或展开条目，确认结果后再跳转。
      if(interactive&&!step&&!Number.isInteger(hit)){
        findIndex=-1;findResult(0,matches.length);return;
      }
      if(!openRecord(match.id))return findResult(0,matches.length);
      findResult(findIndex+1,matches.length);return;
    }
    var range=rangeForMatch(nodes,match);
    var parent=range.startContainer.parentElement;
    for(var el=parent;el;el=el.parentElement)if(el.tagName==="DETAILS"&&!el.querySelector("summary")?.contains(parent))el.open=true;
    revealPage(parent);
    for(var el=parent;el;el=el.parentElement)if(el.tagName==="DETAILS"&&!el.querySelector("summary")?.contains(parent))el.open=true;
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
      findStyle.textContent="::highlight(viewer-find){background:Highlight;color:HighlightText}";
      document.head.append(findStyle);
      CSS.highlights.set("viewer-find",new Highlight(range));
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
  window.addEventListener("keydown",function(e){
    if(e.defaultPrevented||state.enabled||e.isComposing||e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||root?.activeElement||
       document.querySelector('dialog[open],[data-interaction=active],[role=combobox][aria-expanded=true]')||
       e.target.closest?.("input,select,textarea,[contenteditable],button,a,summary"))return;
    if(/^[0-9]$/.test(e.key)||["Enter","Escape","Backspace"].includes(e.key))emit({type:"chapter-key",key:e.key});
  });
  function flushReading(){
    if(!readingTimer)return;
    clearTimeout(readingTimer);
    readingTimer=null;
    readingPosition(false);
  }
  function scheduleReading(){
    if(!readingTimer)readingTimer=setTimeout(flushReading,140);
  }
  function sameViewState(a,b){
    if(JSON.stringify(a.filters)!==JSON.stringify(b.filters))return false;
    if(a.pages.length!==b.pages.length||a.pages.some(function(p,i){return p[0]!==b.pages[i][0]||p[1]!==b.pages[i][1]||p[2]!==b.pages[i][2]}))return false;
    if(a.details.length!==b.details.length||a.details.some(function(d,i){return d[0]!==b.details[i][0]||d[1]!==b.details[i][1]}))return false;
    return true;
  }
  function snapshotPosition(){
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
    return point;
  }
  function commitReturnPoint(point,force){
    clearCameraRestores();
    if(landingY!==null)clearFind();
    var last=returnPoints.at(-1);
    if(!force&&last&&Math.abs(last.y-point.y)<80&&sameViewState(last,point)){
      ++readingEpoch;
      readingPosition(false);
      return false;
    }
    returnPoints.push(point);
    if(returnPoints.length>20)returnPoints.shift();
    ++readingEpoch;
    readingPosition(true);
    return true;
  }
  function rememberPosition(force){
    return commitReturnPoint(snapshotPosition(),force);
  }
  function returnToReading(){
    clearFind();findOrigin=null;findIndex=-1;
    readingScrollStart=null;
    var point=returnPoints.pop();
    if(!point)return;
    var epoch=++readingEpoch;
    clearCameraRestores();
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
    afterReadingLayout(epoch,restore);
  }
  ["input","change","click","toggle","pointerup"].forEach(function(kind){document.addEventListener(kind,scheduleReading,true)});
  window.addEventListener("scroll",scheduleReading,{passive:true});
  // 滚动结束时立即记下最后一段位移，短滚动后直接离开也能保存。
  document.addEventListener("scrollend",flushReading);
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
    if(!link||link.matches('[data-source-key],[data-source-url],[aria-haspopup="dialog"]'))return;
    var href=link.getAttribute("href")||link.getAttribute("data-target")||"";
    if(href==="#")return;
    if(href.startsWith("#")){
      var id=href.slice(1);
      try{id=decodeURIComponent(id)}catch{}
      var target=document.getElementById(id);
      if(!target||target.tagName==="TEMPLATE")return;
      if(target.getClientRects().length&&!target.closest("details:not([open])")&&Math.abs(docRectOf(target).top-scrollY())<160)return;
    }
    rememberPosition();
  },true);

  // 演讲模式桥接：仅在启用演示/聚焦/激光追踪时低开销同步坐标、滚动、聚焦模块探测与卡片翻页。
  var presentState={active:false,trackPointer:false,trackScroll:false,ptrRaf:0,scrRaf:0,lastPtr:null};
  function presentCards(){
    var cards=Array.from(document.querySelectorAll(".page > .card, .wrap > .card, main > .card")).filter(function(c){return !c.hidden&&c.getBoundingClientRect().height>20});
    if(cards.length)return cards;
    return headings.map(function(h){return h.el});
  }
  // 平滑滚动期间按目标卡片继续翻页，避免途经的卡片反复改写页码和按钮状态。
  var pendingCard=null;
  function currentCardIndex(cards){
    var y=scrollY();
    if(pendingCard){
      var target=cards.indexOf(pendingCard.node);
      if(target>=0&&Math.abs(y-pendingCard.top)>1)return target;
      pendingCard=null;
    }
    if(y<=10)return 0;
    if(y+innerHeight>=document.documentElement.scrollHeight-2)return cards.length-1;
    var cur=0,threshold=Math.min(120,innerHeight*0.18);
    for(var i=0;i<cards.length;i++){
      if(cards[i].getBoundingClientRect().top<=threshold)cur=i;else break;
    }
    return cur;
  }
  function emitPresentCards(){
    var cards=presentCards();
    if(!cards.length){emit({type:"presentation-cards",current:0,total:0});return}
    emit({type:"presentation-cards",current:currentCardIndex(cards),total:cards.length});
  }
  function stepPresentCard(delta,index){
    var cards=presentCards();
    if(!cards.length)return;
    var cur=currentCardIndex(cards);
    var next=Number.isInteger(index)?index:cur+(delta||0);
    next=Math.max(0,Math.min(cards.length-1,next));
    var limit=Math.max(0,document.documentElement.scrollHeight-innerHeight);
    var targetTop=Math.min(limit,Math.max(0,docRectOf(cards[next]).top-26));
    var distance=Math.abs(targetTop-scrollY());
    if(!pendingCard&&distance>=160)rememberPosition();
    var smooth=distance>1&&!window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    pendingCard=smooth?{node:cards[next],top:targetTop}:null;
    window.scrollTo({top:targetTop,behavior:smooth?"smooth":"instant"});
    emit({type:"presentation-cards",current:next,total:cards.length});
  }
  function releaseCardTarget(){
    if(!pendingCard)return;
    pendingCard=null;
    if(presentState.active)emitPresentCards();
  }
  document.addEventListener("scrollend",releaseCardTarget);
  window.addEventListener("wheel",releaseCardTarget,{passive:true});
  window.addEventListener("touchmove",releaseCardTarget,{passive:true});
  window.addEventListener("resize",releaseCardTarget);
  function probeFocusTarget(x,y,commit){
    var list=document.elementsFromPoint(x,y);
    var selectors=[".viewer-layout",".view-layout",".v3d",".chart",".table-wrap","figure",".metrics",".report-work-summary",".panel",".explanation","details",".card"];
    var found=null;
    for(var s=0;s<selectors.length&&!found;s++){
      for(var i=0;i<list.length;i++){
        var el=list[i];
        if(!el||isOwnNode(el)||el.closest("dialog,[data-viewer-header]"))continue;
        var match=el.closest(selectors[s]);
        if(!match||isOwnNode(match)||match.closest("dialog,[data-viewer-header]"))continue;
        var r=match.getBoundingClientRect();
        if(r.width>=48&&r.height>=32&&r.bottom>0&&r.top<innerHeight){found=r;break}
      }
    }
    var pad=6;
    emit({
      type:"focus-target",commit:commit,
      rect:found?{
        left:Math.max(0,Math.round(found.left-pad)),
        top:Math.max(0,Math.round(found.top-pad)),
        right:Math.min(innerWidth,Math.round(found.right+pad)),
        bottom:Math.min(innerHeight,Math.round(found.bottom+pad))
      }:null,
      scrollX:Math.round(scrollX()),
      scrollY:Math.round(scrollY())
    });
  }
  function setPresentation(active,trackPointer,trackScroll){
    presentState.active=!!active;
    if(!active)pendingCard=null;
    presentState.trackPointer=!!trackPointer;
    presentState.trackScroll=!!trackScroll;
    if(presentState.active)document.documentElement.setAttribute("data-viewer-presenting","");
    else document.documentElement.removeAttribute("data-viewer-presenting");
    emit({type:"present-scroll",x:Math.round(scrollX()),y:Math.round(scrollY())});
    if(presentState.active)emitPresentCards();
  }
  window.addEventListener("pointermove",function(e){
    if(!presentState.trackPointer)return;
    presentState.lastPtr={x:e.clientX,y:e.clientY,altKey:e.altKey,shiftKey:e.shiftKey};
    if(presentState.ptrRaf)return;
    presentState.ptrRaf=requestAnimationFrame(function(){
      presentState.ptrRaf=0;
      if(presentState.lastPtr&&presentState.trackPointer)emit({type:"present-pointer",...presentState.lastPtr});
    });
  },{passive:true});
  window.addEventListener("scroll",function(){
    if(!presentState.trackScroll&&!presentState.active)return;
    if(presentState.scrRaf)return;
    presentState.scrRaf=requestAnimationFrame(function(){
      presentState.scrRaf=0;
      if(presentState.trackScroll)emit({type:"present-scroll",x:Math.round(scrollX()),y:Math.round(scrollY())});
      if(presentState.active)emitPresentCards();
    });
  },{passive:true});
  function forwardPresentKey(e,kind){
    if(!presentState.active||e.isComposing||e.defaultPrevented||root?.activeElement)return;
    if(e.target?.closest?.("input,textarea,select,[contenteditable]")||document.querySelector("dialog[open]"))return;
    var k=e.key;
    if(kind==="up"&&k!=="Alt")return;
    if(kind==="down"&&!["Escape","ArrowLeft","ArrowRight","PageUp","PageDown","Alt","[","]","?","/","v","V","l","L","p","P","s","S","e","E","b","B","f","F","z","Z"].includes(k))return;
    if(kind==="down"&&["ArrowLeft","ArrowRight","PageUp","PageDown"].includes(k)&&!e.altKey&&!e.metaKey&&!e.ctrlKey)e.preventDefault();
    emit({type:"present-key",key:k,shiftKey:e.shiftKey,metaKey:e.metaKey,ctrlKey:e.ctrlKey,altKey:e.altKey,kind:kind});
  }
  window.addEventListener("keydown",function(e){forwardPresentKey(e,"down")});
  window.addEventListener("keyup",function(e){forwardPresentKey(e,"up")});
`;
