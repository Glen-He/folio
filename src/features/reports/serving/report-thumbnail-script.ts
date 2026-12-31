// 在沙箱中截取标注区域。只读取汇报可见内容，不采集父页、表单、其他批注或外部资源。
export const reportThumbnailScript = String.raw`
  var retake,shotButton,shotBounds,shotBusy=false;
  var shotPicker=null,shotPreview;
  function beginShot(){
    var anchor=state.draftAnchor;
    if(shotPicker||shotBusy||state.submittingDraft||!shotBounds||anchor?.anchorType!=="annotation_shape")return;
    var pane=state.floatingDrawer&&visibleArea;
    var left=Math.max(0,Math.ceil(pane?pane.left:0));
    var right=Math.min(innerWidth,Math.floor(pane?pane.left+pane.width:innerWidth));
    var scrollLeft=scrollX(),scrollTop=scrollY();
    var floor=innerHeight, min=32;
    if(right-left<190||floor<120){inlineErrorEl.textContent="窗口过小，请放大后重试";return}
    function limit(n,a,b){return Math.max(a,Math.min(b,Math.round(n)))}
    // 首截、重截与重选都从空选区开始。确认时才换算为文档坐标。
    var rect=null,drag=null;
    var picker=document.createElement("div");
    picker.className="shot-picker";
    picker.tabIndex=-1;
    picker.setAttribute("aria-description","拖动框选，或按方向键从标注处开始选择。按 Esc 取消。");
    picker.setAttribute("role","dialog");
    picker.setAttribute("aria-label","选择截图区域");
    var box=document.createElement("div");
    box.className="shot-region";
    box.setAttribute("role","group");
    box.setAttribute("aria-label","截图选区");
    box.setAttribute("aria-description","拖动可移动选区，拖动边角可调整大小，在外侧拖动可重新框选。也可用方向键移动、按住 Shift 调整大小，按回车键确认。");
    box.tabIndex=0;
    picker.appendChild(box);
    for(var side of ["nw","n","ne","e","se","s","sw","w"]){
      var handle=document.createElement("span");
      handle.dataset.edge=side;
      handle.style.left=side.includes("w")?"0":side.includes("e")?"100%":"50%";
      handle.style.top=side.includes("n")?"0":side.includes("s")?"100%":"50%";
      handle.style.cursor=side+"-resize";
      box.appendChild(handle);
    }
    var bar=document.createElement("div");
    bar.className="shot-bar";
    var size=document.createElement("span");
    bar.appendChild(size);
    function action(label,primary,fn){
      var btn=document.createElement("button");
      btn.type="button";
      btn.className="inline-btn "+(primary?"inline-btn-save":"inline-btn-cancel");
      btn.textContent=label;
      btn.addEventListener("click",function(e){if(e.isTrusted)fn()});
      bar.appendChild(btn);
      return btn;
    }
    var reset=action("重选",false,function(){
      rect=null;
      render();
      picker.focus({preventScroll:true});
    });
    var cancel=action("取消",false,function(){close(true)});
    var accept=action("完成",true,confirm);
    picker.appendChild(bar);
    function render(){
      box.hidden=!rect;
      picker.classList.toggle("reselect",!rect);
      picker.classList.toggle("drawing",drag?.mode==="draw");
      bar.style.visibility=drag?"hidden":"visible";
      size.hidden=!rect||right-left<292;
      reset.hidden=accept.hidden=!rect;
      if(rect){
        var width=rect.r-rect.l,height=rect.b-rect.t;
        Object.assign(box.style,{left:rect.l+"px",top:rect.t+"px",width:width+"px",height:height+"px"});
        size.textContent=width+" × "+height;
      }
      if(drag)return;
      var bottom=Math.max(8,floor-84-bar.offsetHeight);
      var top=bottom;
      if(rect){
        top=rect.b+14<=bottom?rect.b+14:rect.t-14-bar.offsetHeight;
        if(top<8)top=bottom;
      }
      bar.style.left=limit((rect?rect.r:right-12)-bar.offsetWidth,left+6,right-bar.offsetWidth-6)+"px";
      bar.style.top=limit(top,6,bottom)+"px";
    }
    function close(restore){
      if(shotPicker?.node!==picker)return;
      shotPicker=null;
      picker.remove();
      host.removeAttribute("data-cropping");
      window.removeEventListener("resize",abort);
      window.removeEventListener("scroll",abort);
      if(restore){
        scheduleRender();
        requestAnimationFrame(function(){if(!shotPicker&&inlineBox.isConnected)inlineTa.focus({preventScroll:true})});
      }
    }
    function abort(){close(true)}
    function confirm(){
      if(!rect||drag||shotPicker?.node!==picker)return;
      close(true);
      attachShot(null,{x:rect.l+scrollLeft,y:rect.t+scrollTop,w:rect.r-rect.l,h:rect.b-rect.t});
    }
    function adjust(base,mode,dx,dy){
      if(mode==="move"){
        dx=limit(dx,left-base.l,right-base.r);
        dy=limit(dy,-base.t,floor-base.b);
        return {l:base.l+dx,r:base.r+dx,t:base.t+dy,b:base.b+dy};
      }
      return {
        l:mode.includes("w")?limit(base.l+dx,left,base.r-min):base.l,
        r:mode.includes("e")?limit(base.r+dx,base.l+min,right):base.r,
        t:mode.includes("n")?limit(base.t+dy,0,base.b-min):base.t,
        b:mode.includes("s")?limit(base.b+dy,base.t+min,floor):base.b
      };
    }
    picker.addEventListener("pointerdown",function(e){
      if(!e.isPrimary||drag||e.button!==0||bar.contains(e.target))return;
      e.preventDefault();
      drag={id:e.pointerId,x:limit(e.clientX,left,right),y:limit(e.clientY,0,floor),base:rect,
        mode:e.target.dataset.edge||(e.target===box?"move":"draw")};
      picker.setPointerCapture(e.pointerId);
      render();
    });
    function move(e){
      if(!drag||drag.id!==e.pointerId)return;
      var px=limit(e.clientX,left,right),py=limit(e.clientY,0,floor);
      if(drag.mode==="draw"){
        if(px===drag.x||py===drag.y){rect=null;render();return}
        rect={l:Math.min(px,drag.x),r:Math.max(px,drag.x),t:Math.min(py,drag.y),b:Math.max(py,drag.y)};
      }else rect=adjust(drag.base,drag.mode,px-drag.x,py-drag.y);
      render();
    }
    picker.addEventListener("pointermove",move);
    function finish(e){
      if(!drag||drag.id!==e.pointerId)return;
      if(e.type==="pointerup")move(e);
      if(e.type!=="pointerup"||!rect||rect.r-rect.l<min||rect.b-rect.t<min)rect=drag.base;
      drag=null;
      render();
      (rect?box:picker).focus({preventScroll:true});
    }
    picker.addEventListener("pointerup",finish);
    picker.addEventListener("pointercancel",finish);
    picker.addEventListener("lostpointercapture",finish);
    picker.addEventListener("wheel",function(e){
      e.stopPropagation();
      if(!e.ctrlKey&&!e.metaKey)e.preventDefault();
    },{passive:false});
    picker.addEventListener("keydown",function(e){
      e.stopPropagation();
      if(e.key==="Escape"){e.preventDefault();close(true);return}
      if(e.key==="Tab"){
        e.preventDefault();
        var tabs=box.hidden?[cancel]:[box,reset,cancel,accept];
        var i=tabs.indexOf(root.activeElement);
        tabs[(i+(e.shiftKey?-1:1)+tabs.length)%tabs.length].focus({preventScroll:true});
        return;
      }
      if(drag||e.target!==(rect?box:picker))return;
      if(e.key==="Enter"){e.preventDefault();if(e.isTrusted)confirm();return}
      var step=e.altKey?10:1;
      var dx=e.key==="ArrowLeft"?-step:e.key==="ArrowRight"?step:0;
      var dy=e.key==="ArrowUp"?-step:e.key==="ArrowDown"?step:0;
      if(dx||dy){
        e.preventDefault();
        if(!rect){
          var x=limit((shotBounds.left+shotBounds.right-min)/2-scrollLeft,left,right-min);
          var y=limit((shotBounds.top+shotBounds.bottom-min)/2-scrollTop,0,floor-min);
          rect={l:x,t:y,r:x+min,b:y+min};
          render();
          box.focus({preventScroll:true});
        }
        rect=adjust(rect,e.shiftKey?"se":"move",dx,dy);
        render();
      }
    });
    shotPicker={node:picker,signature:JSON.stringify(anchor),close:close,tool:state.tool};
    inlineBox.style.display="none";
    hideSelPill();hideTooltip();
    host.setAttribute("data-cropping","");
    root.appendChild(picker);
    render();picker.focus({preventScroll:true});
    window.addEventListener("resize",abort);
    window.addEventListener("scroll",abort);
  }
  function compressShot(source,w,h){
    if(!(w>0&&h>0))throw Error("Missing thumbnail dimensions");
    var scale=Math.min(1,720/w,480/h);
    var canvas=document.createElement("canvas");
    var ctx=canvas.getContext("2d");
    // 复杂图表优先保留可读性，超过附件上限再逐级缩小。
    for(var ratio of [1,.8,.6,.4]){
      canvas.width=Math.max(1,Math.round(w*scale*ratio));
      canvas.height=Math.max(1,Math.round(h*scale*ratio));
      ctx.fillStyle="#fff";
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(source,0,0,canvas.width,canvas.height);
      for(var quality of [.88,.74,.58]){
        var url=canvas.toDataURL("image/jpeg",quality);
        if(url.length<=65536)return url;
      }
    }
    throw Error("Thumbnail too large");
  }
  async function localShot({x,y,w,h}){
    if(w>4096||h>4096)throw Error("Selection too large");
    var xml=new XMLSerializer(),count=0;
    function copy(node){
      if(node.nodeType===3)return node.cloneNode();
      if(node.nodeType!==1||node.matches("script,style,link,template,noscript,[data-viewer-review-layer]"))return null;
      // 保留顶栏与敏感控件的占位，避免下方正文向上错位，不复制内容或值。
      var omit=isOwnNode(node)||node.matches("iframe,video,audio,object,embed,input,textarea,select,[contenteditable]:not([contenteditable=false])");
      if(node.parentElement?.matches("details:not([open])")&&!node.matches("summary"))return null;
      var css=getComputedStyle(node);
      if(css.display==="none"||css.visibility==="hidden"||css.opacity==="0")return null;
      var r=docRectOf(node);
      var outside=r.bottom<y||r.top>y+h||r.right<x||r.left>x+w;
      var shadow=!omit&&node.namespaceURI==="http://www.w3.org/2000/svg";
      var clone=shadow?node.cloneNode(false):document.createElement("div");
      if(++count>3500)throw Error("Selection too complex");
      if(shadow){
        for(var attr of Array.from(clone.attributes)){
          if(/^on|href|style/i.test(attr.name)||/url\(/i.test(attr.value))clone.removeAttribute(attr.name);
        }
      }
      if(!omit&&!shadow && (node.tagName==="CANVAS"||node.tagName==="IMG")&&!outside){
        var hit=find3DmolViewerForNode(node);
        if(hit&&hit.viewer.render)hit.viewer.render();
        var raster=document.createElement("canvas");
        raster.width=Math.min(1440,node.naturalWidth||node.width);
        raster.height=Math.min(960,node.naturalHeight||node.height);
        raster.getContext("2d").drawImage(node,0,0,raster.width,raster.height);
        clone=document.createElement("img");
        clone.src=raster.toDataURL();
      }
      var props="display position left top right bottom width height margin padding border border-radius box-sizing background-color color font-family font-size font-style font-weight line-height white-space overflow overflow-wrap word-break text-align text-indent letter-spacing vertical-align flex align-items justify-content flex-direction gap grid-template-columns grid-template-rows grid-column grid-row transform transform-origin opacity fill stroke stroke-width object-fit".split(" ");
      for(var prop of props){
        var val=css.getPropertyValue(prop);
        if(val&&!/url\(/i.test(val))clone.style.setProperty(prop,val);
      }
      if(omit||(outside&&r.height>0&&r.width>0)){
        clone.style.visibility="hidden";
        return clone;
      }
      for(var child of node.childNodes){
        var out=copy(child);
        if(out)clone.appendChild(out);
      }
      return clone;
    }
    var body=copy(document.body);
    var svg=svgEl("svg",{xmlns:"http://www.w3.org/2000/svg",width:Math.ceil(w),height:Math.ceil(h),viewBox:[x,y,w,h].join(" ")});
    var area=svgEl("foreignObject",{x:0,y:0,width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight});
    area.appendChild(body);svg.appendChild(area);
    var marks=svgLayer.querySelector("[data-draft]");
    if(marks){
      var g=marks.cloneNode(true);
      g.querySelectorAll(".handle").forEach(function(el){el.remove()});
      svg.appendChild(g);
    }
    var payload=state.draftAnchor.anchorPayload, target=resolveContainer(payload.container,false);
    if(target)payload.shapes.forEach(function(shape){
      if(shape.kind!=="pin")return;
      var pt=shapeDocAnchorPoint(shape,docRectOf(target.el));
      svg.appendChild(svgEl("circle",{cx:pt.x,cy:pt.y,r:7,fill:resolvePalette(payload.color).stroke,stroke:"#fff","stroke-width":2}));
    });
    var image=new Image();
    image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(xml.serializeToString(svg));
    await image.decode();
    return compressShot(image,w,h);
  }
  async function attachShot(file,region){
    var anchor=state.draftAnchor;
    if(shotBusy||!anchor||anchor.anchorType!=="annotation_shape")return;
    var signature=JSON.stringify(anchor);
    shotBusy=true;inlineErrorEl.textContent="";
    scheduleRender();
    try{
      var result;
      if(file){
        if(file.size>16777216)throw Error("Attachment too large");
        var bitmap=await createImageBitmap(file);
        try{result=compressShot(bitmap,bitmap.width,bitmap.height)}finally{bitmap.close()}
      }else if(region){
        result=await localShot(region);
      }
      if(!state.enabled||!state.canAnnotate||signature!==JSON.stringify(state.draftAnchor))return;
      var next=cloneJson(anchor);
      if(result)next.anchorPayload.thumbnail=result;
      else delete next.anchorPayload.thumbnail;
      emit({type:"update-draft-anchor",anchor:next});
    }catch{
      inlineErrorEl.textContent=file?"图片无法读取":"截图失败，请直接粘贴图片";
      inlineTa.focus({preventScroll:true});
    }finally{shotBusy=false;scheduleRender()}
  }
`;
