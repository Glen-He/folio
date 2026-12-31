import { REPORT_MESSAGE } from "@/features/reports/viewer/report-bridge-protocol";
import { reportThumbnailScript } from "./report-thumbnail-script";
import { reportPreflightScript } from "./report-preflight-script";
import { reportReadingScript } from "./report-reading-script";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import { resizeGripPath } from "@/shared/ui/icons";
import {
  REVIEW_DISPLAY_COLORS,
  REVIEW_THEME_ROLES,
} from "@/features/reports/viewer/report-review-protocol";

/**
 * 注入到 frame 模式报告 iframe 内的独立审阅桥接脚本：
 * - 运行于无 allow-same-origin 沙箱，不接触主站 Cookie 或 API；
 * - 矢量层与编号徽标采用文档流绝对定位坐标系（挂载于 documentElement），由浏览器合成线程原生同步滚动，零延迟零拖影；
 * - 分层抗改版锚定：同一折叠 <details> 内部跟折叠项、同一卡片内跟所属 .card（__card__）、跨卡片/页边用全页舞台（__page__），均允许自由跨区拖动；
 * - 科研汇报联动：绘制在 3Dmol 视图或分页表格内时自动捕获 3D 相机视角与页码，点击右侧批注按「翻页 → 展开折叠行 → 还原 3D 视角 → 定位」自动复原现场；
 * - 跨 iframe 快捷键同步：焦点落在汇报内时同样支持 ⌘Z / ⌘⇧Z / Delete / Esc / V R O A P M；
 * - 审阅面板关闭时立即隐藏宿主并清除捕获态，绝不拦截正文任何点击事件。
 */
export function reportReviewBridgeScript(bridgeToken: string): string {
  const evtKey = JSON.stringify(REPORT_MESSAGE.reviewEvent);
  const cmdKey = JSON.stringify(REPORT_MESSAGE.reviewCommand);
  const tokenLit = JSON.stringify(bridgeToken);

  return `<script>(function(bridgeToken){
  var own=document.currentScript;if(own)own.remove();
  if(window.parent===window)return;
  var post=window.parent.postMessage.bind(window.parent);
  var EVT=${evtKey};
  var CMD=${cmdKey};
  var themeRoles=${JSON.stringify(REVIEW_THEME_ROLES)};
  var themeReady=false,visibleArea=null,initialized=false;
  var COLORS=${JSON.stringify(REVIEW_DISPLAY_COLORS)};
  function resolvePalette(color){
    var tone=Object.hasOwn(COLORS,color)?COLORS[color]:COLORS.danger;
    return {stroke:tone,hi:tone+"33"};
  }
  var state={
    enabled:false,
    canAnnotate:false,
    showMarks:true,currentOnly:false,
    floatingDrawer:false,
    drawerCollapsed:false,
    tool:"pointer",
    color:"danger",
    currentItemId:null,
    activeItemId:null,
    hoveredItemId:null,
    selectedShapeIndex:null,
    items:[],
    draftAnchor:null,
    draftBody:"",
    submittingDraft:false
  };
  var host=null,root=null,svgLayer=null,badgeLayer=null,captureLayer=null,selPill=null,pinPreview=null,pulseLayer=null;
  var inlineFolded=false,inlineResume=null,inlineBox=null,inlineTa=null,inlineCancelBtn=null,inlineSaveBtn=null,inlineErrorEl=null;
  var inlineOpen=false,inlineGrip=null,inlineSize=null,inlineDrag=null,inlineAbove=false;
  var spacePanActive=false;
  var drawing=null;
  var dragging=null;
  var rafId=0;
  var lastAnchorReport="";
  var lastHoverSent=null;
  var pendingSelection=null;
  var focusTimer=0;
  var cameraRestoreTimers=[];

  function emit(payload){
    payload.bridgeToken=bridgeToken;
    var msg={};
    msg[EVT]=payload;
    try{post(msg,"*")}catch(e){}
  }

  function normText(s){
    return String(s||"").replace(/\\s+/g," ").trim();
  }

  function scrollX(){
    return window.scrollX||window.pageXOffset||document.documentElement.scrollLeft||0;
  }

  function scrollY(){
    return window.scrollY||window.pageYOffset||document.documentElement.scrollTop||0;
  }

  function docRectOf(el){
    var r=el.getBoundingClientRect();
    var sx=scrollX(),sy=scrollY();
    return {
      left:r.left+sx,
      top:r.top+sy,
      right:r.right+sx,
      bottom:r.bottom+sy,
      width:r.width,
      height:r.height
    };
  }

  function clamp01(v){
    if(!isFinite(v))return 0;
    return Math.max(0,Math.min(1,Math.round(v*1000000)/1000000));
  }

  function clampCoord(v){
    if(!isFinite(v))return 0;
    return Math.max(-2,Math.min(3,Math.round(v*1000000)/1000000));
  }

  function cloneJson(v){
    return JSON.parse(JSON.stringify(v));
  }

  function isOwnNode(node){
    var el=node&&node.nodeType===1?node:node&&node.parentElement;
    if(!el)return false;
    return Boolean(el.closest("[data-viewer-review-layer],[data-viewer-header]"));
  }

  function clearCameraRestoreTimers(){
    for(var i=0;i<cameraRestoreTimers.length;i++)window.clearTimeout(cameraRestoreTimers[i]);
    cameraRestoreTimers=[];
  }

  ${reportThumbnailScript}
  function ensureLayer(){
    if(host&&host.isConnected)return;
    host=document.createElement("div");
    host.setAttribute("data-viewer-review-layer","");
    host.style.cssText="position:absolute!important;top:0!important;left:0!important;width:0!important;height:0!important;overflow:visible!important;pointer-events:none!important;z-index:2147483000!important;margin:0!important;padding:0!important;border:0!important;background:transparent!important;display:none;";
    root=host.attachShadow({mode:"open"});
    var style=document.createElement("style");
    style.textContent=
      "*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','SF Pro Display','PingFang SC','Microsoft YaHei',sans-serif}"+
      ".capture{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;cursor:crosshair;background:transparent;z-index:1}"+
      ".capture.on{pointer-events:auto}"+
      ".svg{position:absolute;top:0;left:0;pointer-events:none;overflow:visible;z-index:2}"+
      ":host([data-clean]) :is(.svg,.badges,.pulse,.handle,.pin-preview){visibility:hidden} .badges{position:absolute;top:0;left:0;width:0;height:0;pointer-events:none;overflow:visible;z-index:3}"+
      ".badges.drawing .badge{pointer-events:none}"+
      ".pulse{position:absolute;top:0;left:0;width:0;height:0;pointer-events:none;overflow:visible;z-index:4}"+
      ".badge{position:absolute;display:inline-flex;align-items:center;justify-content:center;min-width:21px;height:21px;padding:0 5px;border-radius:var(--radius-pill);border:1.5px solid var(--text-on-fill);color:var(--text-on-fill);font-size:var(--font-size-pin);font-weight:var(--font-weight-bold);line-height:1;letter-spacing:-.01em;font-variant-numeric:tabular-nums;box-shadow:0 2px 6px rgba(0,0,0,0.2);cursor:pointer;pointer-events:auto;user-select:none;-webkit-user-select:none;transform:translate(-50%,-50%);transition:transform .12s ease,opacity .12s ease}"+
      ".badge.movable{cursor:move}"+
      ".badge:hover{transform:translate(-50%,-50%) scale(1.12);z-index:5}"+
      ".badge.active{transform:translate(-50%,-50%) scale(1.14);box-shadow:0 0 0 2.5px var(--accent-border),0 3px 10px rgba(0,0,0,0.2);z-index:6}"+
      ".badge.hovered{transform:translate(-50%,-50%) scale(1.14);box-shadow:0 0 0 2.5px var(--accent-border),0 3px 10px rgba(0,0,0,0.2);z-index:6}"+
      ".inline-ta{overscroll-behavior:none;scrollbar-width:none;scrollbar-gutter:auto}.inline-ta::-webkit-scrollbar{display:none}.inline-btn:focus-visible,.inline-grip:focus-visible,.badge:focus-visible,.sel-pill:focus-visible{outline:2px solid var(--accent);outline-offset:2px}@media(prefers-reduced-motion:reduce){.pulse-ring{animation:none!important}*{transition:none!important}}"+
      ".hit-shape{pointer-events:stroke;cursor:pointer}"+
      ".hit-move{pointer-events:all;cursor:move}"+
      ".hit-move-stroke{pointer-events:stroke;cursor:move}"+
      ".hit-fill{pointer-events:all;cursor:pointer}"+
      ".handle{pointer-events:all;fill:var(--text-on-fill);stroke:var(--accent);stroke-width:1.5;cursor:nwse-resize}"+
      ".handle.nesw{cursor:nesw-resize}"+
      ".handle.move{cursor:move}"+
      ".sel-pill{position:fixed;display:none;align-items:center;gap:6px;height:var(--control-height-row);padding:0 14px;border:0;border-radius:var(--radius-pill);background:var(--text-primary);color:var(--text-on-fill);font-size:var(--font-size-compact);font-weight:var(--font-weight-medium);line-height:1;box-shadow:0 8px 24px rgba(0,0,0,0.22);cursor:pointer;pointer-events:auto;user-select:none;-webkit-user-select:none;transform:translate(-50%,-100%);z-index:10}"+
      ".sel-pill:hover{background:var(--accent)}"+
      ".pin-preview{position:fixed;display:none;flex-direction:column;gap:5px;width:248px;max-width:260px;padding:10px 12px;border-radius:var(--radius-control);background:var(--surface);color:var(--text-primary);box-shadow:var(--shadow-floating);pointer-events:none;user-select:none;-webkit-user-select:none;z-index:12;transform:translate(-50%,-100%);margin-top:-12px}"+
      ".pin-preview-head{display:flex;align-items:center;gap:6px;font-size:var(--font-size-compact);line-height:var(--line-height-compact);color:var(--text-secondary)}"+
      ".pin-preview-num{display:inline-flex;align-items:center;justify-content:center;min-width:19px;height:19px;padding:0 5px;border-radius:var(--radius-pill);color:var(--text-on-fill);font-size:var(--font-size-pin);font-weight:var(--font-weight-bold);line-height:1;font-variant-numeric:tabular-nums;flex:none}"+
      ".pin-preview-name{font-weight:var(--font-weight-medium);color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"+
      ".pin-preview-meta{margin-left:auto;font-size:var(--font-size-pin);color:var(--text-secondary);flex:none}"+
      ".pin-preview-body{font-size:var(--font-size-caption);line-height:var(--line-height-caption);color:var(--text-primary);word-break:break-word;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}"+
      ":host([data-cropping]) :is(.svg > :not([data-draft]),.handle,.badge:not([data-draft]),.pulse){display:none}"+
      ".shot-picker{position:fixed;inset:0;overflow:hidden;pointer-events:auto;z-index:24;cursor:crosshair;touch-action:none;user-select:none}"+
      ".shot-picker.reselect{background:var(--reading-scrim)}"+
      ".shot-picker.drawing .shot-region span{display:none}"+
      ".shot-region{position:absolute;outline:2px solid var(--accent);box-shadow:0 0 0 150vmax var(--reading-scrim);cursor:move}"+
      ".shot-region span{position:absolute;width:18px;height:18px;transform:translate(-50%,-50%);display:grid;place-items:center}"+
      ".shot-region span::before{content:'';width:8px;height:8px;border-radius:var(--radius-circle);border:2px solid var(--accent);background:var(--surface)}"+
      ".shot-bar{position:absolute;display:flex;align-items:center;padding:4px;gap:6px;border-radius:var(--radius-pill);background:var(--surface);box-shadow:var(--shadow-floating);cursor:default;user-select:none;-webkit-user-select:none}"+
      ".shot-bar span{font-size:var(--font-size-compact);color:var(--text-secondary);font-variant-numeric:tabular-nums;white-space:nowrap;padding-inline:6px}"+
      ".shot-bar [hidden],.shot-preview[hidden]{display:none}"+
      ".shot-preview{position:relative;display:block;cursor:pointer;border:0;padding:0;border-radius:var(--radius-inline);background:var(--surface-sunken);overflow:hidden}"+
      ".shot-preview img{display:block;width:100%;height:84px;object-fit:contain;-webkit-user-drag:none}"+
      ".shot-preview:is(:hover,:focus-visible)::after{content:'放大';position:absolute;right:6px;bottom:6px;color:var(--text-primary);background:var(--surface);border-radius:var(--radius-pill);box-shadow:var(--shadow-floating);font-size:var(--font-size-compact);line-height:var(--line-height-compact);padding:4px 8px}"+
      ".shot-large{position:fixed;inset:0;margin:auto;border:0;border-radius:var(--radius-panel);background:var(--surface);padding:16px;pointer-events:auto;text-align:right;overscroll-behavior:none}.shot-large::backdrop{background:rgba(15,23,42,.28)}.shot-large img{display:block;max-width:82vw;max-height:72vh;margin-bottom:12px}.inline-btn[hidden]{display:none}"+
      ".shot-preview:focus-visible{outline:2px solid var(--accent);outline-offset:2px}"+
      ".inline-composer{position:absolute;display:none;flex-direction:column;gap:8px;width:var(--review-composer-width);min-width:var(--review-composer-min-width);padding:8px;border-radius:var(--radius-panel);background:var(--surface);color:var(--text-primary);box-shadow:var(--shadow-floating);pointer-events:auto;z-index:15}"+
      ".inline-composer[data-folded]{padding:0;min-width:0;border-radius:var(--radius-pill)}.inline-composer[data-folded]>:not(.inline-resume){display:none}.inline-composer .inline-resume{width:auto;padding:0 12px;background:var(--surface);color:var(--accent-text);user-select:none;-webkit-user-select:none}.inline-resume:hover{background:var(--control-bg)}"+
      ".inline-field{position:relative;min-width:0}"+
      ".inline-grip{display:grid;place-items:end;position:absolute;bottom:1px;right:1px;width:24px;height:24px;padding:0 4px 4px 0;cursor:nwse-resize;border:none;background:transparent;color:var(--text-secondary);touch-action:none;border-radius:var(--radius-inline)}"+
      ".inline-grip:hover,.inline-grip:focus-visible{color:var(--accent)}"+
      ".inline-ta{display:block;width:100%;min-height:calc(2 * var(--line-height-body) + 18px);padding:8px 24px 8px 10px;border:1px solid var(--border-control);border-radius:var(--radius-inline);background:var(--surface-sunken);color:var(--text-primary);font-family:inherit;font-size:var(--font-size-body);line-height:var(--line-height-body);resize:none;outline:none;transition:border-color 150ms ease,background-color 150ms ease}"+
      ".inline-ta:focus{border-color:var(--accent);background:var(--surface)}"+
      ".inline-ta[aria-invalid=true]{border-color:var(--danger-text)}"+
      ".inline-ta::placeholder{color:var(--text-secondary)}"+
      ".inline-err{flex:1;min-width:0;min-height:var(--line-height-compact);margin:0;white-space:normal;overflow-wrap:anywhere;font-size:var(--font-size-compact);line-height:var(--line-height-compact);color:var(--danger-text)}"+
      ".inline-foot{display:flex;align-items:center;justify-content:flex-end;gap:8px;white-space:nowrap}"+
      ".inline-btn{display:inline-flex;align-items:center;justify-content:center;height:var(--control-height-compact);width:var(--control-width-short);padding:0;flex:none;border:0;border-radius:var(--radius-pill);font-family:inherit;font-size:var(--font-size-compact);font-weight:var(--font-weight-medium);line-height:1;cursor:pointer;user-select:none;-webkit-user-select:none;transition:background-color 150ms ease,color 150ms ease}"+
      ".inline-btn-cancel{background:var(--control-bg);color:var(--text-primary)}"+
      ".inline-btn-cancel:hover:not(:disabled){background:var(--control-hover)}"+
      ".inline-btn-save{background:var(--accent);color:var(--surface)}"+
      ".inline-btn-save:hover:not(:disabled){background:var(--accent-hover)}"+
      ".inline-btn-save:disabled{background:var(--control-bg);color:var(--text-disabled);cursor:not-allowed}"+
      ".inline-btn-cancel:disabled{opacity:var(--disabled-opacity);cursor:not-allowed}"+
      "@keyframes reviewPulse{0%{transform:translate(-50%,-50%) scale(.75);opacity:.9}100%{transform:translate(-50%,-50%) scale(2.2);opacity:0}}"+
      ".pulse-ring{position:absolute;width:34px;height:34px;border-radius:var(--radius-pill);border:3px solid var(--accent);pointer-events:none;animation:reviewPulse .95s ease-out 2}";
    root.appendChild(style);

    captureLayer=document.createElement("div");
    captureLayer.className="capture";
    root.appendChild(captureLayer);

    svgLayer=document.createElementNS("http://www.w3.org/2000/svg","svg");
    svgLayer.setAttribute("class","svg");
    root.appendChild(svgLayer);

    badgeLayer=document.createElement("div");
    badgeLayer.className="badges";
    root.appendChild(badgeLayer);

    pulseLayer=document.createElement("div");
    pulseLayer.className="pulse";
    root.appendChild(pulseLayer);

    selPill=document.createElement("button");
    selPill.type="button";
    selPill.className="sel-pill";
    selPill.textContent="批注选中内容";
    selPill.addEventListener("mousedown",function(e){e.preventDefault()});
    selPill.addEventListener("click",function(e){
      if(!e.isTrusted||!pendingSelection)return;
      var payload=pendingSelection;
      hideSelPill();
      try{var s=window.getSelection();if(s)s.removeAllRanges()}catch(err){}
      emit({type:"propose-anchor",anchor:{anchorType:"text_quote",anchorPayload:payload}});
    });
    root.appendChild(selPill);

    pinPreview=document.createElement("div");
    pinPreview.className="pin-preview";
    root.appendChild(pinPreview);

    inlineBox=document.createElement("div");
    inlineBox.className="inline-composer";
    inlineBox.addEventListener("pointerdown",function(e){e.stopPropagation()});
    inlineBox.addEventListener("mousedown",function(e){e.stopPropagation()});
    var field=document.createElement("div");
    field.className="inline-field";
    inlineTa=document.createElement("textarea");
    Object.entries(${JSON.stringify(NO_AUTOFILL_INPUT_PROPS)}).forEach(function(pair){inlineTa.setAttribute(pair[0],pair[1]);});
    // 浮卡内只允许输入区滚动，避免长文本到达边界后移动汇报或触发横向平移。
    inlineBox.addEventListener("wheel",function(e){
      if(e.ctrlKey||e.metaKey)return;
      e.stopPropagation();
      var max=inlineTa.scrollHeight-inlineTa.clientHeight;
      if(e.target!==inlineTa||e.shiftKey||!e.deltaY||max<=0||
        (e.deltaY<0?inlineTa.scrollTop<=0:inlineTa.scrollTop>=max-0.5))e.preventDefault();
    },{passive:false});
    inlineTa.rows=2;
    inlineTa.className="inline-ta";
    inlineTa.maxLength=2000;
    inlineTa.placeholder="输入批注…";
    inlineTa.setAttribute("aria-label","输入批注内容");
    inlineTa.setAttribute("aria-describedby","inline-error");
    inlineTa.addEventListener("input",function(){
      state.draftBody=inlineTa.value;
      inlineErrorEl.textContent="";
      inlineTa.removeAttribute("aria-invalid");
      scheduleRender();
      emit({type:"draft-body-change",body:inlineTa.value});
    });
    inlineTa.addEventListener("keydown",function(e){
      if(e.isComposing)return;
      if((e.metaKey||e.ctrlKey)&&e.key==="Enter"){
        e.preventDefault();
        triggerInlineSubmit();
        return;
      }
    });
    inlineResume=document.createElement("button");
    inlineResume.type="button";
    inlineResume.className="inline-btn inline-resume";
    inlineResume.textContent="继续批注";
    inlineResume.hidden=true;
    inlineResume.onclick=function(){inlineFolded=false;inlineOpen=false;scheduleRender()};
    inlineBox.appendChild(inlineResume);
    inlineBox.addEventListener("keydown",function(e){
      if(e.key!=="Escape"||e.isComposing||state.submittingDraft||shotBusy||inlineFolded)return;
      e.preventDefault();e.stopPropagation();
      if(!inlineTa.value.trim()&&!state.draftAnchor?.anchorPayload?.thumbnail){
        emit({type:"cancel-draft"});return;
      }
      inlineFolded=true;
      scheduleRender();
      requestAnimationFrame(function(){if(inlineFolded)inlineResume.focus({preventScroll:true})});
    });
    inlineErrorEl=document.createElement("p");
    inlineErrorEl.id="inline-error";
    inlineErrorEl.className="inline-err";
    inlineErrorEl.setAttribute("role","alert");
    var inlineFoot=document.createElement("div");
    inlineFoot.className="inline-foot";
    inlineCancelBtn=document.createElement("button");
    inlineCancelBtn.type="button";
    inlineCancelBtn.className="inline-btn inline-btn-cancel";
    inlineCancelBtn.textContent="取消";
    inlineCancelBtn.addEventListener("click",function(e){
      if(!e.isTrusted||state.submittingDraft)return;
      emit({type:"cancel-draft"});
    });
    inlineSaveBtn=document.createElement("button");
    inlineSaveBtn.type="button";
    inlineSaveBtn.className="inline-btn inline-btn-save";
    inlineSaveBtn.textContent="保存";
    inlineSaveBtn.addEventListener("click",function(e){
      if(!e.isTrusted||state.submittingDraft)return;
      triggerInlineSubmit();
    });
    shotButton=document.createElement("button");
    shotButton.type="button";
    shotButton.className="inline-btn inline-btn-cancel";
    shotButton.addEventListener("click",function(e){
      if(!e.isTrusted)return;
      if(state.draftAnchor?.anchorPayload.thumbnail)attachShot();
      else beginShot();
    });
    shotPreview=document.createElement("button");
    shotPreview.type="button";
    shotPreview.hidden=true;
    shotPreview.className="shot-preview";
    shotPreview.setAttribute("aria-label","放大截图预览");
    var thumbnail=new Image();
    thumbnail.alt="截图预览";
    thumbnail.draggable=false;
    shotPreview.appendChild(thumbnail);
    retake=shotButton.cloneNode(false);
    retake.textContent="重截";retake.setAttribute("aria-label","重新截图");
    retake.addEventListener("click",function(e){if(e.isTrusted)beginShot()});
    inlineFoot.appendChild(retake);
    shotPreview.addEventListener("click",function(e){
      if(!e.isTrusted||!thumbnail.src)return;
      var dialog=document.createElement("dialog");
      dialog.className="shot-large";dialog.setAttribute("aria-label","截图预览");
      var close=document.createElement("button");
      close.textContent="关闭";close.className="inline-btn inline-btn-cancel";
      var full=thumbnail.cloneNode();
      full.alt="局部截图大图";
      dialog.append(full,close);
      dialog.onclick=function(ev){if(ev.target===dialog||ev.target===close)dialog.close()};
      dialog.onclose=function(){dialog.remove();shotPreview.focus({preventScroll:true})};
      dialog.addEventListener("keydown",function(ev){ev.stopPropagation()});
      root.appendChild(dialog);dialog.showModal();
    });
    inlineTa.addEventListener("paste",function(e){
      var file=e.clipboardData&&e.clipboardData.files[0];
      if(!file||!file.type.startsWith("image/")||state.draftAnchor?.anchorType!=="annotation_shape")return;
      e.preventDefault();attachShot(file);
    });
    inlineFoot.appendChild(shotButton);
    inlineFoot.appendChild(inlineErrorEl);
    inlineFoot.appendChild(inlineCancelBtn);
    inlineFoot.appendChild(inlineSaveBtn);
    inlineGrip=createInlineGrip();
    field.appendChild(inlineTa);
    field.appendChild(inlineGrip);
    inlineBox.appendChild(field);
    inlineBox.appendChild(shotPreview);
    inlineBox.appendChild(inlineFoot);
    root.appendChild(inlineBox);

    bindCaptureEvents();
    (document.documentElement||document.body).appendChild(host);
  }

  // 手动尺寸只在当前草稿生效。指针捕获让拖出把手后仍可连续调节。
  function createInlineGrip(){
    var grip=document.createElement("button");
    grip.type="button";
    grip.className="inline-grip";
    grip.setAttribute("aria-label","调整批注框大小。使用方向键调整，按回车键或双击恢复自动尺寸");
    var icon=svgEl("svg",{viewBox:"0 0 24 24",width:14,height:14,"aria-hidden":"true"});
    icon.appendChild(svgEl("path",{d:${JSON.stringify(resizeGripPath)},fill:"none",stroke:"currentColor","stroke-width":2,"stroke-linecap":"round"}));
    grip.appendChild(icon);
    grip.addEventListener("pointerdown",function(e){
      if(e.button!==0||!e.isPrimary)return;
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      inlineDrag={id:e.pointerId,x:e.clientX,y:e.clientY,width:inlineBox.offsetWidth,height:inlineTa.offsetHeight};
    });
    grip.addEventListener("pointermove",function(e){
      if(!inlineDrag||inlineDrag.id!==e.pointerId)return;
      inlineSize={width:inlineDrag.width+e.clientX-inlineDrag.x,height:inlineDrag.height+e.clientY-inlineDrag.y};
      scheduleRender();
    });
    grip.addEventListener("lostpointercapture",function(){inlineDrag=null});
    grip.addEventListener("keydown",function(e){
      var dx=e.key==="ArrowRight"?1:e.key==="ArrowLeft"?-1:0;
      var dy=e.key==="ArrowDown"?1:e.key==="ArrowUp"?-1:0;
      if(!dx&&!dy)return;
      e.preventDefault();
      e.stopPropagation();
      inlineSize={width:inlineBox.offsetWidth+dx*16,height:inlineTa.offsetHeight+dy*16};
      scheduleRender();
    });
    grip.addEventListener("click",function(e){
      if(e.detail===0||e.detail===2){inlineSize=null;scheduleRender()}
    });
    return grip;
  }

  function triggerInlineSubmit(){
    if(shotPicker||shotBusy||state.submittingDraft||!state.draftAnchor)return;
    var latest=inlineTa?String(inlineTa.value||""):String(state.draftBody||"");
    state.draftBody=latest;
    var trimmed=latest.trim();
    if(state.draftAnchor.anchorType==="text_quote"&&trimmed.length===0){
      inlineTa.setAttribute("aria-invalid","true");
      inlineErrorEl.textContent="请输入批注内容";
      inlineTa.focus({preventScroll:true});
      return;
    }
    emit({type:"submit-draft",body:latest});
  }

  function applySpacePan(active){
    var next=Boolean(active&&state.enabled&&state.canAnnotate&&state.tool!=="pointer");
    if(spacePanActive===next)return;
    spacePanActive=next;
    if(!captureLayer||!badgeLayer)return;
    var drawOn=state.enabled&&state.canAnnotate&&state.tool!=="pointer"&&!spacePanActive;
    captureLayer.classList.toggle("on",drawOn);
    badgeLayer.classList.toggle("drawing",drawOn);
  }

  function constrainDrawEnd(tool,sx,sy,ex,ey,shiftKey){
    if(!shiftKey)return {x:ex,y:ey};
    var dx=ex-sx,dy=ey-sy;
    if(tool==="rect"||tool==="ellipse"){
      var size=Math.max(Math.abs(dx),Math.abs(dy));
      return {x:sx+(dx>=0?size:-size),y:sy+(dy>=0?size:-size)};
    }
    if(tool==="arrow"){
      var len=Math.hypot(dx,dy);
      if(len<1)return {x:ex,y:ey};
      var snapped=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*(Math.PI/4);
      return {x:sx+Math.cos(snapped)*len,y:sy+Math.sin(snapped)*len};
    }
    return {x:ex,y:ey};
  }

  function rdpSimplify(pts,eps){
    if(pts.length<=2)return pts;
    var first=pts[0],last=pts[pts.length-1];
    var dx=last[0]-first[0],dy=last[1]-first[1];
    var denom=Math.hypot(dx,dy);
    var maxDist=-1,idx=0;
    for(var i=1;i<pts.length-1;i++){
      var d=denom<0.001
        ?Math.hypot(pts[i][0]-first[0],pts[i][1]-first[1])
        :Math.abs(dy*pts[i][0]-dx*pts[i][1]+last[0]*first[1]-last[1]*first[0])/denom;
      if(d>maxDist){maxDist=d;idx=i}
    }
    if(maxDist>eps){
      var left=rdpSimplify(pts.slice(0,idx+1),eps);
      var right=rdpSimplify(pts.slice(idx),eps);
      return left.slice(0,-1).concat(right);
    }
    return [first,last];
  }

  function smoothFreehandPoints(rawPts){
    if(!rawPts||rawPts.length<=2)return rawPts||[];
    // 1) 单次三点加权平滑去除鼠标抖动（固定首尾端点）
    var smoothed=[rawPts[0]];
    for(var i=1;i<rawPts.length-1;i++){
      smoothed.push([
        rawPts[i-1][0]*0.25+rawPts[i][0]*0.5+rawPts[i+1][0]*0.25,
        rawPts[i-1][1]*0.25+rawPts[i][1]*0.5+rawPts[i+1][1]*0.25
      ]);
    }
    smoothed.push(rawPts[rawPts.length-1]);
    // 2) Ramer-Douglas-Peucker 轻度抽稀，配合渲染端二次贝塞尔曲线实现顺滑手绘线条
    var simplified=rdpSimplify(smoothed,2.2);
    return simplified.length>=2?simplified:[rawPts[0],rawPts[rawPts.length-1]];
  }

  function hideSelPill(){
    pendingSelection=null;
    if(selPill)selPill.style.display="none";
  }

  function getHeadings(){
    var list=[];
    var nodes=document.querySelectorAll("h2");
    if(!nodes.length)nodes=document.querySelectorAll("h1");
    for(var i=0;i<nodes.length;i++){
      var el=nodes[i];
      if(isOwnNode(el))continue;
      var t=normText(el.textContent);
      if(!t)continue;
      list.push({el:el,sectionIndex:list.length,sectionTitle:t.slice(0,120),elementId:el.id||""});
    }
    return list;
  }

  ${reportReadingScript}
  ${reportPreflightScript}
  function sendSections(){
    headings=getHeadings();
    var hs=headings.map(function(h){
      return {sectionIndex:h.sectionIndex,sectionTitle:h.sectionTitle,elementId:h.elementId};
    });
    emit({type:"sections",sections:hs});
    // 首次定位不等待滚动节流，父页晚于正文挂载时由首次同步补发。
    readingPosition(false);
  }

  /** 获取汇报全页统一舞台容器（优先 1280px 居中主舞台 .page/.wrap）。 */
  function getPageStage(){
    var stage=document.querySelector(".page, .wrap");
    if(stage&&!isOwnNode(stage)){
      var r=stage.getBoundingClientRect();
      if(r.width>=600&&r.height>=100)return stage;
    }
    return document.body||document.documentElement;
  }

  /** 寻找元素所属的顶层报告卡片（始终取舞台内最外层 .card / section，避免误命中行内 article 或嵌套子卡）。 */
  function findEnclosingCard(el){
    if(!el||!el.closest||isOwnNode(el))return null;
    var stage=getPageStage();
    var cur=el.nodeType===1?el:el.parentElement;
    var best=null;
    while(cur&&cur!==stage&&cur!==document.body&&cur!==document.documentElement){
      if(!isOwnNode(cur)&&cur.matches&&cur.matches(".card, section")){
        best=cur;
      }
      cur=cur.parentElement;
    }
    if(!best)return null;
    var r=best.getBoundingClientRect();
    if(r.width<200||r.height<80)return null;
    return best;
  }

  function findSectionContextAtY(el,docY){
    var headings=getHeadings();
    if(!headings.length)return {sectionTitle:"",sectionIndex:-1,root:document.body};
    var card=findEnclosingCard(el);
    if(card){
      for(var i=headings.length-1;i>=0;i--){
        if(card.contains(headings[i].el)&&docRectOf(headings[i].el).top<=docY+20){
          return {sectionTitle:headings[i].sectionTitle,sectionIndex:headings[i].sectionIndex,root:card};
        }
      }
    }
    var refY=typeof docY==="number"?docY:(el&&el.getBoundingClientRect?docRectOf(el).top:scrollY());
    var best=null;
    for(var j=0;j<headings.length;j++){
      var hTop=docRectOf(headings[j].el).top;
      if(hTop<=refY+60)best=headings[j];
    }
    if(best){
      var rootEl=findEnclosingCard(best.el)||document.body;
      return {sectionTitle:best.sectionTitle,sectionIndex:best.sectionIndex,root:rootEl};
    }
    return {sectionTitle:headings[0].sectionTitle,sectionIndex:0,root:document.body};
  }

  /** 去除 <summary> 末尾随开合切换的动态状态词（如「展开 / 收起」），确保开合两态指纹一致。 */
  function cleanSummaryKey(text){
    return normText(text).replace(/(?:展开详情|收起详情|查看详情|展开|收起|打开|关闭|[+−-])$/,"").trim();
  }

  function detailsSummaryOf(el){
    var d=el&&el.closest?el.closest("details"):null;
    if(!d)return "";
    var s=d.querySelector(":scope > summary");
    return s?cleanSummaryKey(s.textContent).slice(0,140):"";
  }

  function primaryClass(el){
    if(!el||typeof el.className!=="string")return "";
    var parts=el.className.trim().split(/\\s+/).filter(function(c){
      return c&&c.length<=40&&!/^(active|open|hover|focus|is-)/.test(c);
    });
    return parts.slice(0,2).join(" ");
  }

  function elementUnderPoint(clientX,clientY){
    var prevDisplay=host?host.style.display:"";
    if(host)host.style.display="none";
    var els=document.elementsFromPoint(clientX,clientY);
    if(host)host.style.display=prevDisplay;
    for(var i=0;i<els.length;i++){
      if(!isOwnNode(els[i])&&els[i]!==document.documentElement)return els[i];
    }
    return document.body;
  }

  /** 查找元素链路或容器内登记的 3Dmol GLViewer 实例。 */
  function find3DmolViewerForNode(el){
    var reg=window.__viewer3DmolRegistry;
    if(!reg||!el)return null;
    var cur=el.nodeType===1?el:el.parentElement;
    while(cur&&cur!==document.documentElement){
      var hit=reg.get(cur);
      if(hit&&typeof hit.getView==="function")return {node:cur,viewer:hit};
      cur=cur.parentElement;
    }
    return null;
  }

  // 标识与序号均限于锚点所在区域，绝不跨卡猜测另一个视图。
  function viewerNodes(scope){
    var reg=window.__viewer3DmolRegistry;
    if(!scope||!reg)return [];
    return [scope].concat(Array.from(scope.querySelectorAll("div,canvas,section"))).filter(function(node){
      return reg.has(node);
    });
  }
  function cameraButtons(node,scope){
    for(var el=node;el&&scope.contains(el);el=el.parentElement){
      var buttons=el.querySelectorAll(".camera-tools button[aria-pressed],button[data-kind=camera][aria-pressed]");
      if(buttons.length)return Array.from(buttons);
    }
    return [];
  }
  function modeKey(btn){
    return btn.dataset.mode||btn.dataset.view||btn.id||normText(btn.textContent);
  }

  function readViewerView(viewer){
    if(!viewer||typeof viewer.getView!=="function")return undefined;
    try{
      var view=viewer.getView();
      if(!Array.isArray(view)||view.length!==8)return undefined;
      var clean=[];
      for(var i=0;i<8;i++){
        var n=Number(view[i]);
        if(!isFinite(n))return undefined;
        clean.push(Math.round(n*10000)/10000);
      }
      return clean;
    }catch(e){
      return undefined;
    }
  }

  function captureCamera(startEl,endEl,scope){
    var hit=find3DmolViewerForNode(startEl)||find3DmolViewerForNode(endEl);
    if(!hit||!scope||!scope.contains(hit.node)||hit.node.dataset.ready==="false")return {};
    var view=readViewerView(hit.viewer);
    if(!view)return {};
    var camera={cameraView:view,viewerIndex:viewerNodes(scope).indexOf(hit.node)};
    if(hit.node.id)camera.viewerId=hit.node.id;
    var active=cameraButtons(hit.node,scope).find(function(btn){return btn.getAttribute("aria-pressed")==="true"});
    if(active)camera.cameraMode=modeKey(active);
    return camera;
  }

  function parsePagerSpan(bar){
    if(!bar)return null;
    var spans=bar.querySelectorAll("span");
    for(var i=0;i<spans.length;i++){
      var m=normText(spans[i].textContent).match(/^(\\d+)\\s*\\/\\s*(\\d+)$/);
      if(m){
        return {page:parseInt(m[1],10),total:parseInt(m[2],10)};
      }
    }
    return null;
  }

  function capturePageState(cardEl){
    if(!cardEl||!cardEl.querySelectorAll)return null;
    var bars=cardEl.querySelectorAll(".pages, .catalog-pages");
    for(var i=0;i<bars.length;i++){
      var r=bars[i].getBoundingClientRect();
      if(r.width<=0||r.height<=0)continue;
      var parsed=parsePagerSpan(bars[i]);
      if(parsed&&parsed.total>=2&&parsed.page>=1){
        return {pageNumber:parsed.page,pagerIndex:i};
      }
    }
    return null;
  }

  function restorePageState(cardEl,pageNumber,pagerIndex){
    if(!cardEl||!pageNumber||pageNumber<1||!cardEl.querySelectorAll)return false;
    var bars=cardEl.querySelectorAll(".pages, .catalog-pages");
    var bar=bars[pagerIndex||0]||bars[0];
    if(!bar)return false;
    var parsed=parsePagerSpan(bar);
    if(!parsed||parsed.page===pageNumber||pageNumber>parsed.total)return false;
    var buttons=bar.querySelectorAll("button");
    if(buttons.length<2)return false;
    var prevBtn=buttons[0];
    var nextBtn=buttons[buttons.length-1];
    var guard=0;
    while(guard<Math.min(200,parsed.total)){
      var cur=parsePagerSpan(bar);
      if(!cur||cur.page===pageNumber)break;
      var btn=cur.page<pageNumber?nextBtn:prevBtn;
      if(!btn||btn.disabled)break;
      btn.click();
      bar=cardEl.querySelectorAll(".pages, .catalog-pages")[pagerIndex||0]||bar;
      var result=parsePagerSpan(bar);
      if(!result||result.page===cur.page)break;
      buttons=bar.querySelectorAll("button");
      prevBtn=buttons[0];nextBtn=buttons[buttons.length-1];
      guard++;
    }
    return guard>0;
  }

  function restoreCameraViewIn(scope,fp,returning){
    if(!Array.isArray(fp.cameraView)||fp.cameraView.length!==8||!scope)return;
    var attempts=0,switched=false;
    function applyIfReady(){
      var nodes=viewerNodes(scope);
      var node=fp.viewerId?nodes.find(function(el){return el.id===fp.viewerId}):nodes[fp.viewerIndex||0];
      if(!node){
        // 长列表可能已释放 WebGL 实例。仅唤醒当前展开条目的定格图。
        if(!switched&&scope.tagName==="DETAILS"){
          var frozen=scope.querySelector(".frozen-stage");
          var wake=frozen&&cameraButtons(frozen,scope).find(function(btn){
            return fp.cameraMode?modeKey(btn)===fp.cameraMode:btn.getAttribute("aria-pressed")==="true";
          });
          if(wake&&!wake.disabled){switched=true;wake.click()}
        }
        return false;
      }
      if(node.dataset.ready==="false")return false;
      if(fp.cameraMode){
        var target=cameraButtons(node,scope).find(function(btn){return modeKey(btn)===fp.cameraMode});
        if(!target||target.disabled)return false;
        if(target.getAttribute("aria-pressed")!=="true"){
          if(!switched){switched=true;target.click()}
          return false;
        }
      }
      // 切换模式可能重建画布，下一轮重新取实例，等待新模型完成默认取景。
      var viewer=window.__viewer3DmolRegistry.get(node);
      if(!viewer||typeof viewer.setView!=="function")return false;
      try{
        viewer.setView(fp.cameraView.slice());
        if(typeof viewer.render==="function")viewer.render();
        return true;
      }catch(e){return false}
    }
    function poll(){
      if(!scope.isConnected||(!state.enabled&&!returning)||applyIfReady())return;
      if(++attempts<60)cameraRestoreTimers.push(window.setTimeout(poll,75));
    }
    poll();
  }

  /** 静默提取绘制落点附近的 1 行语义文本（表格行、3D 分子标题或段落句），用于侧栏摘要和修订清单。 */
  function extractNearbyText(primaryEl,secondaryEl,scopeEl){
    function textFromNode(el){
      if(!el||isOwnNode(el))return "";
      var node=el.nodeType===1?el:el.parentElement;
      if(!node)return "";
      // 若落在 3Dmol 画布或分子展示区，优先读取同卡片的分子标题（.profile h3）
      var molArea=node.closest&&node.closest(".molecule-area, .viewer-wrap, .stage");
      if(molArea){
        var h3=molArea.querySelector(".profile h3, h3, .viewer-title, figcaption");
        if(h3){
          var ht=normText(h3.textContent);
          if(ht.length>=2)return ht.slice(0,140);
        }
      }
      var tr=node.closest&&node.closest("tr");
      if(tr&&!isOwnNode(tr)){
        var cells=tr.querySelectorAll("td,th");
        var parts=[];
        for(var i=0;i<cells.length&&parts.length<5;i++){
          var ct=normText(cells[i].textContent);
          if(ct)parts.push(ct.slice(0,36));
        }
        if(parts.length)return parts.join(" · ").slice(0,140);
      }
      var block=node.closest&&node.closest("td, th, li, .kv-grid > div, h2, h3, h4, figcaption, blockquote, p, summary");
      if(block&&!isOwnNode(block)){
        var bt=block.tagName==="SUMMARY"?cleanSummaryKey(block.textContent):normText(block.textContent);
        if(bt.length>=2)return bt.slice(0,140);
      }
      return "";
    }
    var hit=textFromNode(primaryEl)||textFromNode(secondaryEl);
    if(hit)return hit;
    if(scopeEl&&scopeEl.tagName==="DETAILS"){
      var sum=detailsSummaryOf(scopeEl);
      if(sum)return sum.slice(0,140);
    }
    return "";
  }

  /**
   * 三层抗改版锚定策略：
   * 1) 起止点均在同一展开的 <details> 内 → 锚定该折叠项（收起即隐藏，点击自动展开）；
   * 2) 起止点均在同一报告卡片（.card / section）内 → 锚定该卡片（__card__），上方卡片改版增删高度不影响下方卡片标注；
   * 3) 跨卡片、卡片间隙、页眉或页边空白 → 锚定全页舞台（__page__），全页无限制自由绘制。
   * 以上 __card__ 与 __page__ 均启用 freeCanvas，后续拖动端点或整体移动均可自由跨出卡片。
   */
  function orderAt(node,y){
    var r=docRectOf(findEnclosingCard(node)||getPageStage());
    return clamp01((y-r.top)/Math.max(1,r.height));
  }
  function pickAnchorTarget(startEl,endEl,docY,preferEndContext){
    var d1=startEl&&startEl.closest&&!isOwnNode(startEl)?startEl.closest("details"):null;
    var d2=endEl&&endEl.closest&&!isOwnNode(endEl)?endEl.closest("details"):null;
    var ctxA=preferEndContext?endEl:startEl;
    var ctxB=preferEndContext?startEl:endEl;

    if(d1&&d1===d2&&d1.open){
      var cardD=findEnclosingCard(d1);
      var secD=findSectionContextAtY(d1,docY);
      var pagerD=capturePageState(cardD);
      var camD=captureCamera(startEl,endEl,d1);
      var nearD=extractNearbyText(ctxA,ctxB,d1);
      var fpD={
        sectionY:orderAt(d1,docY),
        sectionTitle:secD.sectionTitle,
        sectionIndex:secD.sectionIndex,
        containerTag:"details",
        containerClass:primaryClass(d1),
        containerIndex:0,
        elementId:d1.id||"",
        detailsSummary:detailsSummaryOf(d1),
        rowKey:normText(ctxA?.closest?.("tr")?.querySelector("td,th")?.textContent||"").slice(0,80),
        label:""
      };
      Object.assign(fpD,camD);
      if(pagerD){fpD.pageNumber=pagerD.pageNumber;fpD.pagerIndex=pagerD.pagerIndex}
      if(nearD)fpD.nearbyText=nearD;
      return {el:d1,freeCanvas:false,fingerprint:fpD};
    }

    var c1=findEnclosingCard(startEl);
    var c2=findEnclosingCard(endEl);
    if(c1&&c1===c2){
      var secC=findSectionContextAtY(c1,docY);
      var pagerC=capturePageState(c1);
      var nearC=extractNearbyText(ctxA,ctxB,c1);
      var fpC={
        sectionTitle:secC.sectionTitle,
        sectionIndex:secC.sectionIndex,
        containerTag:"__card__",
        containerClass:primaryClass(c1),
        containerIndex:Math.max(0,secC.sectionIndex),
        elementId:c1.id||"",
        detailsSummary:"",
        rowKey:normText(ctxA?.closest?.("tr")?.querySelector("td,th")?.textContent||"").slice(0,80),
        label:""
      };
      Object.assign(fpC,captureCamera(startEl,endEl,c1));
      if(pagerC){fpC.pageNumber=pagerC.pageNumber;fpC.pagerIndex=pagerC.pagerIndex}
      if(nearC)fpC.nearbyText=nearC;
      return {el:c1,freeCanvas:true,fingerprint:fpC};
    }

    var stage=getPageStage();
    var sec=findSectionContextAtY(startEl,docY);
    var nearP=extractNearbyText(ctxA,ctxB,stage);
    var fpP={
      sectionTitle:sec.sectionTitle,
      sectionIndex:sec.sectionIndex,
      containerTag:"__page__",
      containerClass:"",
      containerIndex:0,
      elementId:"",
      detailsSummary:"",
      rowKey:"",
      label:""
    };
    Object.assign(fpP,captureCamera(startEl,endEl,stage));
    if(nearP)fpP.nearbyText=nearP;
    return {el:stage,freeCanvas:true,fingerprint:fpP};
  }

  function isPageContainer(fp){
    return Boolean(fp&&(fp.containerTag==="__page__"||fp.containerTag==="body"));
  }

  function resolveSectionRoot(sectionTitle,sectionIndex){
    var hs=getHeadings();
    if(!hs.length)return document.body;
    var found=hs[sectionIndex]&&hs[sectionIndex].sectionTitle===sectionTitle?hs[sectionIndex]:null;
    if(!found&&sectionTitle){
      var target=normText(sectionTitle);
      for(var i=0;i<hs.length;i++){
        if(normText(hs[i].sectionTitle)===target){found=hs[i];break}
      }
      if(!found){
        for(var j=0;j<hs.length;j++){
          if(normText(hs[j].sectionTitle).indexOf(target)>=0||target.indexOf(normText(hs[j].sectionTitle))>=0){
            found=hs[j];break;
          }
        }
      }
    }
    if(!found&&sectionIndex>=0&&sectionIndex<hs.length)found=hs[sectionIndex];
    if(!found)return document.body;
    return findEnclosingCard(found.el)||found.el.parentElement||document.body;
  }

  function findDetailsBySummary(summaryText,scope){
    if(!summaryText)return null;
    var target=cleanSummaryKey(summaryText);
    if(!target)return null;
    var ds=(scope||document).querySelectorAll("details");
    for(var i=0;i<ds.length;i++){
      var s=ds[i].querySelector(":scope > summary");
      if(s&&cleanSummaryKey(s.textContent)===target)return ds[i];
    }
    for(var j=0;j<ds.length;j++){
      var s2=ds[j].querySelector(":scope > summary");
      if(!s2)continue;
      var cand=cleanSummaryKey(s2.textContent);
      if(cand&&(cand.indexOf(target)>=0||target.indexOf(cand)>=0))return ds[j];
    }
    // 兜底：若摘要末尾存在其他动态标签变化，按最长公共前缀（至少 12 字符且覆盖 ≥75%）匹配
    var best=null,bestLen=0;
    for(var k=0;k<ds.length;k++){
      var s3=ds[k].querySelector(":scope > summary");
      if(!s3)continue;
      var c3=cleanSummaryKey(s3.textContent);
      var lim=Math.min(c3.length,target.length);
      var p=0;
      while(p<lim&&c3[p]===target[p])p++;
      if(p>=12&&p>=Math.floor(target.length*0.75)&&p>bestLen){
        bestLen=p;
        best=ds[k];
      }
    }
    return best;
  }

  function resolveContainer(fp,autoOpenDetails){
    if(!fp)return null;
    if(isPageContainer(fp)){
      return {el:getPageStage(),hiddenInDetails:false,freeCanvas:true};
    }
    if(fp.containerTag==="__card__"){
      if(fp.elementId){
        var cardById=document.getElementById(fp.elementId);
        if(cardById&&!isOwnNode(cardById))return {el:cardById,hiddenInDetails:false,freeCanvas:true};
      }
      var cardScope=resolveSectionRoot(fp.sectionTitle,fp.sectionIndex);
      if(cardScope&&cardScope!==document.body){
        return {el:cardScope,hiddenInDetails:false,freeCanvas:true};
      }
      return {el:getPageStage(),hiddenInDetails:false,freeCanvas:true};
    }
    var scope=resolveSectionRoot(fp.sectionTitle,fp.sectionIndex);
    if(fp.detailsSummary){
      var det=findDetailsBySummary(fp.detailsSummary,scope)||findDetailsBySummary(fp.detailsSummary,document);
      if(det){
        var openedNow=false;
        if(autoOpenDetails&&!det.open){det.open=true;openedNow=true}
        if(!det.open)return {el:det,hiddenInDetails:true,freeCanvas:false};
        if(fp.containerTag==="details")return {el:det,hiddenInDetails:false,freeCanvas:false,openedDetails:openedNow};
        scope=det;
      }
    }
    if(fp.elementId){
      var byId=document.getElementById(fp.elementId);
      if(byId&&!isOwnNode(byId))return {el:byId,hiddenInDetails:false,freeCanvas:false};
    }
    var tag=fp.containerTag||"section";
    if(fp.rowKey&&tag==="tr"){
      var rows=scope.querySelectorAll("tr");
      for(var r=0;r<rows.length;r++){
        var c=rows[r].querySelector("td,th");
        if(c&&normText(c.textContent).indexOf(fp.rowKey)>=0)return {el:rows[r],hiddenInDetails:false,freeCanvas:false};
      }
    }
    if(fp.containerClass){
      var sel=tag+"."+fp.containerClass.split(" ").filter(Boolean).map(function(c){return CSS&&CSS.escape?CSS.escape(c):c}).join(".");
      try{
        var list=scope.querySelectorAll(sel);
        if(list.length){
          var pick=list[Math.min(Math.max(0,fp.containerIndex||0),list.length-1)];
          if(pick&&!isOwnNode(pick))return {el:pick,hiddenInDetails:false,freeCanvas:false};
        }
      }catch(e){}
    }
    var byTag=scope.querySelectorAll(tag);
    if(byTag.length){
      var pick2=byTag[Math.min(Math.max(0,fp.containerIndex||0),byTag.length-1)];
      if(pick2&&!isOwnNode(pick2))return {el:pick2,hiddenInDetails:false,freeCanvas:false};
    }
    if(scope&&scope!==document.body)return {el:scope,hiddenInDetails:false,freeCanvas:false};
    return {el:getPageStage(),hiddenInDetails:false,freeCanvas:true};
  }

  function collectTextMap(rootEl){
    var nodes=[];
    var walker=document.createTreeWalker(rootEl,NodeFilter.SHOW_TEXT,null);
    var full="";
    var n;
    while((n=walker.nextNode())){
      var p=n.parentElement;
      if(!p||isOwnNode(p))continue;
      var t=p.tagName;
      if(t==="SCRIPT"||t==="STYLE"||t==="NOSCRIPT"||t==="SVG")continue;
      var val=n.nodeValue||"";
      if(!val.trim())continue;
      var norm=val.replace(/\\s+/g," ");
      if(full.length&&full[full.length-1]!==" "&&norm[0]!==" ")full+=" ";
      var start=full.length;
      full+=norm;
      nodes.push({node:n,raw:val,start:start,end:full.length});
    }
    return {full:full,nodes:nodes};
  }

  function mapNormOffsetToRaw(raw,normOffset){
    var normPos=0;
    var inSpace=false;
    for(var i=0;i<raw.length;i++){
      if(normPos>=normOffset)return i;
      var isWs=/\\s/.test(raw[i]);
      if(isWs){
        if(!inSpace){normPos++;inSpace=true}
      }else{
        normPos++;inSpace=false;
      }
    }
    return raw.length;
  }

  function resolveTextQuote(payload,autoOpenDetails){
    if(!payload||!payload.exact)return null;
    var scope=resolveSectionRoot(payload.sectionTitle,payload.sectionIndex);
    if(payload.detailsSummary){
      var det=findDetailsBySummary(payload.detailsSummary,scope)||findDetailsBySummary(payload.detailsSummary,document);
      if(det){
        if(autoOpenDetails&&!det.open)det.open=true;
        if(!det.open)return {range:null,el:det,hiddenInDetails:true};
        scope=det;
      }
    }
    function findIn(rootEl){
      var map=collectTextMap(rootEl);
      var needle=normText(payload.exact);
      if(!needle)return null;
      var bestIdx=-1,bestScore=-1,from=0;
      while(from<map.full.length){
        var idx=map.full.indexOf(needle,from);
        if(idx<0)break;
        var score=0;
        if(payload.prefix){
          var pre=map.full.slice(Math.max(0,idx-payload.prefix.length-4),idx);
          if(pre.indexOf(normText(payload.prefix).slice(-16))>=0)score+=2;
        }
        if(payload.suffix){
          var suf=map.full.slice(idx+needle.length,idx+needle.length+payload.suffix.length+4);
          if(suf.indexOf(normText(payload.suffix).slice(0,16))>=0)score+=2;
        }
        if(score>bestScore){bestScore=score;bestIdx=idx}
        from=idx+Math.max(1,needle.length);
      }
      if(bestIdx<0)return null;
      var startPos=bestIdx,endPos=bestIdx+needle.length;
      var startNode=null,startOff=0,endNode=null,endOff=0;
      for(var i=0;i<map.nodes.length;i++){
        var entry=map.nodes[i];
        if(!startNode&&startPos>=entry.start&&startPos<=entry.end){
          startNode=entry.node;
          startOff=mapNormOffsetToRaw(entry.raw,startPos-entry.start);
        }
        if(endPos>=entry.start&&endPos<=entry.end){
          endNode=entry.node;
          endOff=mapNormOffsetToRaw(entry.raw,endPos-entry.start);
          break;
        }
      }
      if(!startNode||!endNode)return null;
      var range=document.createRange();
      try{
        range.setStart(startNode,Math.min(startOff,startNode.nodeValue.length));
        range.setEnd(endNode,Math.min(endOff,endNode.nodeValue.length));
      }catch(e){return null}
      return {range:range,el:startNode.parentElement,hiddenInDetails:false};
    }
    return findIn(scope)||(scope!==document.body?findIn(document.body):null);
  }

  function resolveSectionAnchor(payload){
    if(!payload)return null;
    if(payload.elementId){
      var byId=document.getElementById(payload.elementId);
      if(byId&&!isOwnNode(byId))return byId;
    }
    var hs=getHeadings();
    var indexed=hs[payload.sectionIndex];
    if(indexed&&indexed.sectionTitle===payload.sectionTitle)return indexed.el;
    if(payload.sectionTitle){
      var t=normText(payload.sectionTitle);
      for(var i=0;i<hs.length;i++){
        if(normText(hs[i].sectionTitle)===t)return hs[i].el;
      }
    }
    if(payload.sectionIndex>=0&&payload.sectionIndex<hs.length)return hs[payload.sectionIndex].el;
    return null;
  }

  function svgEl(tag,attrs){
    var el=document.createElementNS("http://www.w3.org/2000/svg",tag);
    for(var k in attrs)el.setAttribute(k,String(attrs[k]));
    return el;
  }

  function buildTaperedArrowPath(x1,y1,x2,y2){
    var dx=x2-x1,dy=y2-y1;
    var len=Math.hypot(dx,dy);
    if(len<2)return "";
    var ux=dx/len,uy=dy/len;
    var nx=-uy,ny=ux;
    var headLen=Math.min(len*0.42,Math.max(15,Math.min(25,15+len*0.032)));
    var headHalfW=headLen*0.56;
    var neckDist=headLen*0.76;
    var neckHalfW=headLen*0.20;
    var neckX=x2-ux*neckDist,neckY=y2-uy*neckDist;
    var wingX=x2-ux*headLen,wingY=y2-uy*headLen;
    var pts=[
      [x1,y1],
      [neckX+nx*neckHalfW,neckY+ny*neckHalfW],
      [wingX+nx*headHalfW,wingY+ny*headHalfW],
      [x2,y2],
      [wingX-nx*headHalfW,wingY-ny*headHalfW],
      [neckX-nx*neckHalfW,neckY-ny*neckHalfW]
    ];
    return "M "+pts.map(function(p){return p[0].toFixed(1)+" "+p[1].toFixed(1)}).join(" L ")+" Z";
  }

  function freehandPathD(pts,rect){
    if(!pts||pts.length<2)return "";
    var sx=function(p){return rect.left+p[0]*rect.width};
    var sy=function(p){return rect.top+p[1]*rect.height};
    var d="M "+sx(pts[0]).toFixed(1)+" "+sy(pts[0]).toFixed(1);
    for(var i=1;i<pts.length-1;i++){
      var x1=sx(pts[i]),y1=sy(pts[i]);
      var mx=(x1+sx(pts[i+1]))/2,my=(y1+sy(pts[i+1]))/2;
      d+=" Q "+x1.toFixed(1)+" "+y1.toFixed(1)+" "+mx.toFixed(1)+" "+my.toFixed(1);
    }
    var last=pts[pts.length-1];
    d+=" L "+sx(last).toFixed(1)+" "+sy(last).toFixed(1);
    return d;
  }

  function startShapeDrag(e,meta){
    if(!e.isTrusted||e.button!==0||!state.canAnnotate)return;
    e.preventDefault();
    e.stopPropagation();
    hideTooltip();
    state.selectedShapeIndex=meta.shapeIndex;
    emit({
      type:"select-shape",
      targetKind:meta.targetKind,
      itemId:meta.itemId||null,
      shapeIndex:meta.shapeIndex
    });
    if(meta.targetKind==="item"&&meta.itemId&&state.activeItemId!==meta.itemId){
      state.activeItemId=meta.itemId;
      emit({type:"select-item",itemId:meta.itemId});
    }
    dragging={
      targetKind:meta.targetKind,
      itemId:meta.itemId||null,
      shapeIndex:meta.shapeIndex,
      mode:meta.mode,
      rect:meta.rect,
      freeCanvas:Boolean(meta.freeCanvas),
      origPayload:cloneJson(meta.payload),
      workingPayload:cloneJson(meta.payload),
      sx:e.clientX+scrollX(),
      sy:e.clientY+scrollY(),
      moved:false
    };
    scheduleRender();
  }

  function applyShapeTransform(orig,mode,dxNorm,dyNorm,freeCanvas,rect,shiftKey){
    var sh=cloneJson(orig);
    var clampFn=freeCanvas?clampCoord:clamp01;
    var rw=rect&&rect.width>1?rect.width:1;
    var rh=rect&&rect.height>1?rect.height:1;
    if(sh.kind==="rect"||sh.kind==="ellipse"){
      if(mode==="move"){
        if(freeCanvas){
          sh.x=clampCoord(sh.x+dxNorm);
          sh.y=clampCoord(sh.y+dyNorm);
        }else{
          sh.x=clamp01(Math.min(1-sh.w,sh.x+dxNorm));
          sh.y=clamp01(Math.min(1-sh.h,sh.y+dyNorm));
        }
      }else{
        var x1=sh.x,y1=sh.y,x2=sh.x+sh.w,y2=sh.y+sh.h;
        if(shiftKey){
          // 按住 Shift 保持像素空间 1:1 正方形/正圆缩放
          var ax=(mode==="nw"||mode==="sw")?x2:x1;
          var ay=(mode==="nw"||mode==="ne")?y2:y1;
          var mx=((mode==="nw"||mode==="sw")?x1:x2)+dxNorm;
          var my=((mode==="nw"||mode==="ne")?y1:y2)+dyNorm;
          var sidePx=Math.max(Math.abs((mx-ax)*rw),Math.abs((my-ay)*rh));
          var nx=clampFn(ax+((mx-ax)>=0?sidePx/rw:-sidePx/rw));
          var ny=clampFn(ay+((my-ay)>=0?sidePx/rh:-sidePx/rh));
          if(mode==="nw"||mode==="sw")x1=nx;else x2=nx;
          if(mode==="nw"||mode==="ne")y1=ny;else y2=ny;
        }else{
          if(mode==="nw"||mode==="sw")x1=clampFn(x1+dxNorm);
          if(mode==="ne"||mode==="se")x2=clampFn(x2+dxNorm);
          if(mode==="nw"||mode==="ne")y1=clampFn(y1+dyNorm);
          if(mode==="sw"||mode==="se")y2=clampFn(y2+dyNorm);
        }
        var lx=Math.min(x1,x2),rx=Math.max(x1,x2);
        var ty=Math.min(y1,y2),by=Math.max(y1,y2);
        sh.x=lx;sh.y=ty;
        sh.w=Math.max(0.0005,Math.round((rx-lx)*1000000)/1000000);
        sh.h=Math.max(0.0005,Math.round((by-ty)*1000000)/1000000);
      }
      return sh;
    }
    if(sh.kind==="arrow"){
      if(mode==="move"){
        if(freeCanvas){
          sh.x1=clampCoord(sh.x1+dxNorm);sh.y1=clampCoord(sh.y1+dyNorm);
          sh.x2=clampCoord(sh.x2+dxNorm);sh.y2=clampCoord(sh.y2+dyNorm);
        }else{
          var minX=Math.min(sh.x1,sh.x2),maxX=Math.max(sh.x1,sh.x2);
          var minY=Math.min(sh.y1,sh.y2),maxY=Math.max(sh.y1,sh.y2);
          var adx=Math.max(-minX,Math.min(1-maxX,dxNorm));
          var ady=Math.max(-minY,Math.min(1-maxY,dyNorm));
          sh.x1=clamp01(sh.x1+adx);sh.y1=clamp01(sh.y1+ady);
          sh.x2=clamp01(sh.x2+adx);sh.y2=clamp01(sh.y2+ady);
        }
      }else if(mode==="start"||mode==="end"){
        var anchorX=mode==="start"?sh.x2:sh.x1;
        var anchorY=mode==="start"?sh.y2:sh.y1;
        var rawX=(mode==="start"?sh.x1:sh.x2)+dxNorm;
        var rawY=(mode==="start"?sh.y1:sh.y2)+dyNorm;
        if(shiftKey){
          var snapped=constrainDrawEnd("arrow",anchorX*rw,anchorY*rh,rawX*rw,rawY*rh,true);
          rawX=snapped.x/rw;
          rawY=snapped.y/rh;
        }
        if(mode==="start"){sh.x1=clampFn(rawX);sh.y1=clampFn(rawY)}
        else{sh.x2=clampFn(rawX);sh.y2=clampFn(rawY)}
      }
      return sh;
    }
    if(sh.kind==="pin"){
      sh.x=clampFn(sh.x+dxNorm);
      sh.y=clampFn(sh.y+dyNorm);
      return sh;
    }
    if(sh.kind==="freehand"&&sh.points&&sh.points.length){
      if(freeCanvas){
        sh.points=sh.points.map(function(pt){return [clampCoord(pt[0]+dxNorm),clampCoord(pt[1]+dyNorm)]});
      }else{
        var fMinX=1,fMaxX=0,fMinY=1,fMaxY=0;
        for(var i=0;i<sh.points.length;i++){
          if(sh.points[i][0]<fMinX)fMinX=sh.points[i][0];
          if(sh.points[i][0]>fMaxX)fMaxX=sh.points[i][0];
          if(sh.points[i][1]<fMinY)fMinY=sh.points[i][1];
          if(sh.points[i][1]>fMaxY)fMaxY=sh.points[i][1];
        }
        var fdx=Math.max(-fMinX,Math.min(1-fMaxX,dxNorm));
        var fdy=Math.max(-fMinY,Math.min(1-fMaxY,dyNorm));
        sh.points=sh.points.map(function(pt){return [clamp01(pt[0]+fdx),clamp01(pt[1]+fdy)]});
      }
      return sh;
    }
    return sh;
  }

  function appendHandle(group,x,y,cls,onDown){
    var h=svgEl("circle",{cx:x.toFixed(1),cy:y.toFixed(1),r:4.5,class:"handle"+(cls?" "+cls:"")});
    h.addEventListener("pointerdown",onDown);
    group.appendChild(h);
  }

  function setHoverItem(itemId){
    var next=itemId||null;
    if(lastHoverSent===next)return;
    lastHoverSent=next;
    emit({type:"hover-item",itemId:next});
  }

  function bindItemInteraction(el,itemId){
    if(!itemId)return;
    el.addEventListener("mouseenter",function(){setHoverItem(itemId)});
    el.addEventListener("mouseleave",function(){if(lastHoverSent===itemId)setHoverItem(null)});
    el.addEventListener("dblclick",function(e){
      if(!e.isTrusted)return;
      e.preventDefault();
      e.stopPropagation();
      emit({type:"edit-item",itemId:itemId});
    });
  }

  function appendShapeSvg(group,shape,rect,palette,active,hovered,resolved,editMeta,onClick){
    var emphasized=active||hovered;
    var sw=emphasized?2.4:1.8;
    var fillOp=active?"0.11":hovered?"0.10":resolved?"0.04":"0.06";
    var canManipulate=Boolean(editMeta&&state.canAnnotate&&(state.tool==="pointer"||editMeta.targetKind==="draft"));
    var freeCanvas=Boolean(editMeta&&editMeta.freeCanvas);
    var totalShapes=editMeta&&editMeta.payload&&editMeta.payload.shapes?editMeta.payload.shapes.length:1;
    var showHandles=canManipulate&&active&&(editMeta.targetKind==="draft"||editMeta.itemId===state.activeItemId)&&(totalShapes<=1||state.selectedShapeIndex===null||state.selectedShapeIndex===editMeta.shapeIndex);
    var itemId=editMeta&&editMeta.targetKind==="item"?editMeta.itemId:null;

    if(shape.kind==="rect"){
      var rx=rect.left+shape.x*rect.width;
      var ry=rect.top+shape.y*rect.height;
      var rw=Math.max(8,shape.w*rect.width);
      var rh=Math.max(8,shape.h*rect.height);
      var rNode=svgEl("rect",{
        x:rx.toFixed(1),y:ry.toFixed(1),width:rw.toFixed(1),height:rh.toFixed(1),rx:6,
        fill:palette.stroke,"fill-opacity":fillOp,stroke:palette.stroke,"stroke-width":sw,
        class:canManipulate?"hit-move":onClick?"hit-shape":""
      });
      if(canManipulate){
        rNode.addEventListener("pointerdown",function(e){
          startShapeDrag(e,{targetKind:editMeta.targetKind,itemId:editMeta.itemId,shapeIndex:editMeta.shapeIndex,mode:"move",rect:rect,freeCanvas:freeCanvas,payload:editMeta.payload});
        });
      }else if(onClick){
        rNode.addEventListener("click",onClick);
      }
      bindItemInteraction(rNode,itemId);
      group.appendChild(rNode);
      if(showHandles){
        var corners=[["nw",rx,ry,""],["ne",rx+rw,ry,"nesw"],["sw",rx,ry+rh,"nesw"],["se",rx+rw,ry+rh,""]];
        for(var c=0;c<corners.length;c++){
          (function(cn){
            appendHandle(group,cn[1],cn[2],cn[3],function(e){
              startShapeDrag(e,{targetKind:editMeta.targetKind,itemId:editMeta.itemId,shapeIndex:editMeta.shapeIndex,mode:cn[0],rect:rect,freeCanvas:freeCanvas,payload:editMeta.payload});
            });
          })(corners[c]);
        }
      }
      return {bx:rx,by:ry};
    }

    if(shape.kind==="ellipse"){
      var ex=rect.left+(shape.x+shape.w/2)*rect.width;
      var ey=rect.top+(shape.y+shape.h/2)*rect.height;
      var erx=Math.max(6,(shape.w*rect.width)/2);
      var ery=Math.max(6,(shape.h*rect.height)/2);
      var bx=rect.left+shape.x*rect.width;
      var by=rect.top+shape.y*rect.height;
      var bw=Math.max(12,shape.w*rect.width);
      var bh=Math.max(12,shape.h*rect.height);
      var eNode=svgEl("ellipse",{
        cx:ex.toFixed(1),cy:ey.toFixed(1),rx:erx.toFixed(1),ry:ery.toFixed(1),
        fill:palette.stroke,"fill-opacity":fillOp,stroke:palette.stroke,"stroke-width":sw,
        class:canManipulate?"hit-move":onClick?"hit-shape":""
      });
      if(canManipulate){
        eNode.addEventListener("pointerdown",function(e){
          startShapeDrag(e,{targetKind:editMeta.targetKind,itemId:editMeta.itemId,shapeIndex:editMeta.shapeIndex,mode:"move",rect:rect,freeCanvas:freeCanvas,payload:editMeta.payload});
        });
      }else if(onClick){
        eNode.addEventListener("click",onClick);
      }
      bindItemInteraction(eNode,itemId);
      group.appendChild(eNode);
      if(showHandles){
        group.appendChild(svgEl("rect",{x:bx.toFixed(1),y:by.toFixed(1),width:bw.toFixed(1),height:bh.toFixed(1),fill:"none",stroke:"rgba(0,113,227,0.45)","stroke-width":1,"stroke-dasharray":"4 3"}));
        var eCorners=[["nw",bx,by,""],["ne",bx+bw,by,"nesw"],["sw",bx,by+bh,"nesw"],["se",bx+bw,by+bh,""]];
        for(var ec=0;ec<eCorners.length;ec++){
          (function(cn){
            appendHandle(group,cn[1],cn[2],cn[3],function(e){
              startShapeDrag(e,{targetKind:editMeta.targetKind,itemId:editMeta.itemId,shapeIndex:editMeta.shapeIndex,mode:cn[0],rect:rect,freeCanvas:freeCanvas,payload:editMeta.payload});
            });
          })(eCorners[ec]);
        }
      }
      return {bx:ex-erx*0.7,by:ey-ery*0.7};
    }

    if(shape.kind==="arrow"){
      var ax1=rect.left+shape.x1*rect.width;
      var ay1=rect.top+shape.y1*rect.height;
      var ax2=rect.left+shape.x2*rect.width;
      var ay2=rect.top+shape.y2*rect.height;
      var arrowD=buildTaperedArrowPath(ax1,ay1,ax2,ay2);
      if(!arrowD)return null;
      var hitLine=svgEl("line",{
        x1:ax1.toFixed(1),y1:ay1.toFixed(1),x2:ax2.toFixed(1),y2:ay2.toFixed(1),
        stroke:"transparent","stroke-width":16,
        class:canManipulate?"hit-move-stroke":onClick?"hit-shape":""
      });
      var arrowNode=svgEl("path",{
        d:arrowD,
        fill:palette.stroke,
        stroke:palette.stroke,"stroke-width":emphasized?2.1:1.6,"stroke-linejoin":"round","stroke-linecap":"round",
        class:canManipulate?"hit-move":onClick?"hit-shape":""
      });
      if(canManipulate){
        var onArrowDown=function(e){
          startShapeDrag(e,{targetKind:editMeta.targetKind,itemId:editMeta.itemId,shapeIndex:editMeta.shapeIndex,mode:"move",rect:rect,freeCanvas:freeCanvas,payload:editMeta.payload});
        };
        hitLine.addEventListener("pointerdown",onArrowDown);
        arrowNode.addEventListener("pointerdown",onArrowDown);
      }else if(onClick){
        hitLine.addEventListener("click",onClick);
        arrowNode.addEventListener("click",onClick);
      }
      bindItemInteraction(arrowNode,itemId);
      bindItemInteraction(hitLine,itemId);
      group.appendChild(arrowNode);
      group.appendChild(hitLine);
      if(showHandles){
        appendHandle(group,ax1,ay1,"move",function(e){
          startShapeDrag(e,{targetKind:editMeta.targetKind,itemId:editMeta.itemId,shapeIndex:editMeta.shapeIndex,mode:"start",rect:rect,freeCanvas:freeCanvas,payload:editMeta.payload});
        });
        appendHandle(group,ax2,ay2,"move",function(e){
          startShapeDrag(e,{targetKind:editMeta.targetKind,itemId:editMeta.itemId,shapeIndex:editMeta.shapeIndex,mode:"end",rect:rect,freeCanvas:freeCanvas,payload:editMeta.payload});
        });
      }
      var len=Math.hypot(ax2-ax1,ay2-ay1)||1;
      var ux=(ax2-ax1)/len,uy=(ay2-ay1)/len;
      return {bx:ax1-ux*15,by:ay1-uy*15};
    }

    if(shape.kind==="freehand"){
      var d=freehandPathD(shape.points,rect);
      var hitPath=svgEl("path",{d:d,fill:"none",stroke:"transparent","stroke-width":14,class:canManipulate?"hit-move-stroke":onClick?"hit-shape":""});
      var pNode=svgEl("path",{d:d,fill:"none",stroke:palette.stroke,"stroke-width":sw+0.5,"stroke-linecap":"round","stroke-linejoin":"round"});
      if(canManipulate){
        hitPath.addEventListener("pointerdown",function(e){
          startShapeDrag(e,{targetKind:editMeta.targetKind,itemId:editMeta.itemId,shapeIndex:editMeta.shapeIndex,mode:"move",rect:rect,freeCanvas:freeCanvas,payload:editMeta.payload});
        });
      }else if(onClick){
        hitPath.addEventListener("click",onClick);
      }
      bindItemInteraction(hitPath,itemId);
      group.appendChild(pNode);
      group.appendChild(hitPath);
      var first=shape.points[0]||[0,0];
      return {bx:rect.left+first[0]*rect.width,by:rect.top+first[1]*rect.height};
    }

    if(shape.kind==="pin"){
      var px=rect.left+shape.x*rect.width;
      var py=rect.top+shape.y*rect.height;
      var ring=svgEl("circle",{cx:px.toFixed(1),cy:py.toFixed(1),r:emphasized?15:13,fill:palette.stroke,"fill-opacity":emphasized?"0.20":"0.12"});
      group.appendChild(ring);
      return {bx:px,by:py,isPin:true,pinEdit:canManipulate?editMeta:null,rect:rect,freeCanvas:freeCanvas};
    }
    return null;
  }

  function showPinPreview(docX,docY,info){
    if(!pinPreview||!state.drawerCollapsed||dragging||drawing||state.draftAnchor||!info)return;
    var bodyText=String(info.preview||"").trim();
    if(!bodyText&&!info.authorName)return;
    while(pinPreview.firstChild)pinPreview.removeChild(pinPreview.firstChild);
    var head=document.createElement("div");
    head.className="pin-preview-head";
    var num=document.createElement("span");
    num.className="pin-preview-num";
    num.style.background=info.background;
    num.textContent="#"+info.badgeText;
    head.appendChild(num);
    if(info.authorName){
      var name=document.createElement("span");
      name.className="pin-preview-name";
      name.textContent=info.authorName;
      head.appendChild(name);
    }
    if(info.replyCount>0){
      var meta=document.createElement("span");
      meta.className="pin-preview-meta";
      meta.textContent=info.replyCount+" 条回复";
      head.appendChild(meta);
    }
    pinPreview.appendChild(head);
    if(bodyText){
      var body=document.createElement("div");
      body.className="pin-preview-body";
      body.textContent=bodyText;
      pinPreview.appendChild(body);
    }
    var vx=docX-scrollX();
    var vy=docY-scrollY();
    pinPreview.style.left=Math.max(136,Math.min(window.innerWidth-136,vx))+"px";
    pinPreview.style.top=Math.max(60,vy)+"px";
    pinPreview.style.display="flex";
  }

  function hideTooltip(){
    if(pinPreview)pinPreview.style.display="none";
  }

  // 先固定选中编号，其他编号就近避让。引线不参与命中或截图。
  function arrangeBadges(){
    var placed=[],nodes=Array.from(badgeLayer.children);
    if(nodes.length<2)return;
    nodes.sort(function(a,b){return Number(b.classList.contains("active"))-Number(a.classList.contains("active"))});
    nodes.forEach(function(b){
      var x=parseFloat(b.style.left),y=parseFloat(b.style.top),dx=x,dy=y;
      for(var i=0;i<40;i++){
        if(!placed.some(function(p){return Math.abs(p.x-dx)<30&&Math.abs(p.y-dy)<28}))break;
        var angle=i*Math.PI/4,dist=(1+Math.floor(i/8))*32;
        dx=Math.max(14,Math.min(document.documentElement.scrollWidth-14,x+dist*Math.cos(angle)));
        dy=Math.max(14,Math.min(document.documentElement.scrollHeight-14,y+dist*Math.sin(angle)));
      }
      placed.push({x:dx,y:dy});
      if(x===dx&&y===dy)return;
      b.style.left=dx+"px";b.style.top=dy+"px";
      svgLayer.appendChild(svgEl("line",{x1:x,y1:y,x2:dx,y2:dy,stroke:b.style.backgroundColor,"stroke-width":1,"pointer-events":"none"}));
    });
  }
  function makeBadge(docX,docY,text,colorHex,active,hovered,resolved,previewInfo,itemId,pinDragMeta){
    var b=document.createElement("button");
    b.type="button";
    b.className="badge"+(active?" active":"")+(hovered&&!active?" hovered":"")+(resolved?" resolved":"")+(pinDragMeta?" movable":"");
    b.style.left=docX.toFixed(1)+"px";
    b.style.top=docY.toFixed(1)+"px";
    b.style.background=colorHex;
    b.textContent=text;
    if(!itemId)b.setAttribute("data-draft","");
    if(pinDragMeta){
      b.addEventListener("pointerdown",function(e){
        startShapeDrag(e,{
          targetKind:pinDragMeta.targetKind,
          itemId:pinDragMeta.itemId,
          shapeIndex:pinDragMeta.shapeIndex,
          mode:"move",
          rect:pinDragMeta.rect,
          freeCanvas:pinDragMeta.freeCanvas,
          payload:pinDragMeta.payload
        });
      });
    }else if(itemId){
      b.addEventListener("click",function(e){
        if(!e.isTrusted)return;
        e.stopPropagation();
        emit({type:"select-item",itemId:itemId});
      });
    }
    bindItemInteraction(b,itemId);
    if(previewInfo){
      b.addEventListener("mouseenter",function(){showPinPreview(docX,docY,previewInfo)});
      b.addEventListener("mouseleave",hideTooltip);
    }
    return b;
  }

  function shapeDocBounds(shape,rect){
    if(!shape)return null;
    if(shape.kind==="rect"||shape.kind==="ellipse"){
      var l=rect.left+shape.x*rect.width;
      var t=rect.top+shape.y*rect.height;
      return {left:l,top:t,right:l+Math.max(12,shape.w*rect.width),bottom:t+Math.max(12,shape.h*rect.height)};
    }
    if(shape.kind==="arrow"){
      var x1=rect.left+shape.x1*rect.width,y1=rect.top+shape.y1*rect.height;
      var x2=rect.left+shape.x2*rect.width,y2=rect.top+shape.y2*rect.height;
      return {left:Math.min(x1,x2),top:Math.min(y1,y2),right:Math.max(x1,x2),bottom:Math.max(y1,y2)};
    }
    if(shape.kind==="pin"){
      var px=rect.left+shape.x*rect.width,py=rect.top+shape.y*rect.height;
      return {left:px-14,top:py-14,right:px+14,bottom:py+14};
    }
    if(shape.kind==="freehand"&&shape.points&&shape.points.length){
      var fl=Infinity,ft=Infinity,fr=-Infinity,fb=-Infinity;
      for(var i=0;i<shape.points.length;i++){
        var fx=rect.left+shape.points[i][0]*rect.width;
        var fy=rect.top+shape.points[i][1]*rect.height;
        if(fx<fl)fl=fx;if(fx>fr)fr=fx;
        if(fy<ft)ft=fy;if(fy>fb)fb=fy;
      }
      return {left:fl,top:ft,right:fr,bottom:fb};
    }
    return null;
  }

  function unionBounds(a,b){
    if(!a)return b;
    if(!b)return a;
    return {
      left:Math.min(a.left,b.left),
      top:Math.min(a.top,b.top),
      right:Math.max(a.right,b.right),
      bottom:Math.max(a.bottom,b.bottom)
    };
  }

  function updateInlineComposer(bounds,docW,docH){
    if(!inlineBox||!inlineTa)return;
    var shouldShow=Boolean(
      state.enabled&&
      state.canAnnotate&&
      bounds&&
      !dragging&&
      !drawing&&
      state.draftAnchor&&
      (state.draftAnchor.anchorType==="annotation_shape"||state.draftAnchor.anchorType==="text_quote")
    );
    if(shotPicker){
      if(shouldShow&&state.tool===shotPicker.tool&&shotPicker.signature===JSON.stringify(state.draftAnchor))return;
      shotPicker.close(false);
    }
    if(!shouldShow){
      inlineBox.style.display="none";
      if(!state.draftAnchor){
        inlineOpen=false;inlineFolded=false;
        shotPreview.firstChild.removeAttribute("src");
        inlineSize=null;
        inlineDrag=null;
        inlineTa.removeAttribute("aria-invalid");
        inlineErrorEl.textContent="";
      }
      return;
    }
    if(root.activeElement!==inlineTa&&inlineTa.value!==state.draftBody){
      inlineTa.value=state.draftBody||"";
    }
    inlineTa.disabled=inlineGrip.disabled=inlineCancelBtn.disabled=inlineSaveBtn.disabled=Boolean(state.submittingDraft);
    shotBounds=bounds;
    shotButton.style.display=state.draftAnchor.anchorType==="annotation_shape"?"":"none";
    var url=state.draftAnchor.anchorPayload.thumbnail;
    var attached=!!url;
    retake.hidden=shotPreview.hidden=!attached;retake.disabled=shotBusy||!!state.submittingDraft;
    if(attached&&shotPreview.firstChild.getAttribute("src")!==url)shotPreview.firstChild.src=url;
    shotButton.textContent=shotBusy?"生成中":attached?"移除":"截图";
    shotButton.setAttribute("aria-label",attached?"移除局部截图":"附上局部截图");
    shotPreview.disabled=inlineSaveBtn.disabled=shotButton.disabled=shotBusy||Boolean(state.submittingDraft);
    inlineSaveBtn.textContent=state.submittingDraft?"保存中":"保存";

    // 先按可见正文限宽，再按实际换行测高。右侧留出收折把手的位置。
    var floating=state.floatingDrawer&&visibleArea;
    var minLeft=scrollX()+(floating?visibleArea.left:0)+16;
    var edge=scrollX()+(floating?visibleArea.left+visibleArea.width:window.innerWidth);
    var right=Math.min(docW,edge)-(floating||state.drawerCollapsed?32:16);
    var available=Math.max(0,right-minLeft);
    inlineBox.style.maxWidth="min("+available+"px,var(--review-composer-max-width))";
    inlineBox.toggleAttribute("data-folded",inlineFolded);
    inlineResume.hidden=!inlineFolded;
    inlineBox.style.width=inlineFolded?"auto":inlineSize?Math.max(0,inlineSize.width)+"px":"";
    inlineBox.style.display="flex";
    var boxW=inlineBox.offsetWidth;
    if(floating&&boxW>available){
      inlineBox.style.display="none";
      return;
    }
    var left=Math.max(minLeft,Math.min(right-boxW,bounds.left));
    var minTop=scrollY()+8;
    var bottom=Math.min(docH,scrollY()+window.innerHeight)-(window.innerWidth<=500?124:80);
    var below=bounds.bottom+12;
    var above=bounds.top-12;
    var scroll=inlineTa.scrollTop;
    inlineTa.style.height="auto";
    var base=inlineTa.offsetHeight;
    var frameHeight=inlineBox.offsetHeight-base;
    var border=base-inlineTa.clientHeight;
    var natural=inlineTa.scrollHeight+border;
    // 打开时决定朝向。编辑中只在碰到视口边缘时平移，避免增行时整块翻转。
    if(!inlineOpen)inlineAbove=below+base+frameHeight>bottom&&above-minTop>bottom-below;
    var limit=Math.max(base,bottom-minTop-frameHeight);
    var autoLimit=base+8*parseFloat(getComputedStyle(inlineTa).lineHeight);
    var desired=Math.max(inlineSize?inlineSize.height:0,Math.min(autoLimit,natural));
    inlineTa.style.height=Math.max(base,Math.min(desired,limit))+"px";
    if(inlineTa.scrollHeight>inlineTa.clientHeight){
      inlineTa.scrollTop=inlineTa.selectionEnd===inlineTa.value.length?inlineTa.scrollHeight:scroll;
    }
    var boxH=inlineBox.offsetHeight;
    var top=inlineAbove?above-boxH:below;
    if(bounds.bottom>=minTop&&bounds.top<=bottom){
      top=Math.max(minTop,Math.min(top,bottom-boxH));
    }
    inlineBox.style.left=left.toFixed(1)+"px";
    inlineBox.style.top=Math.max(16,Math.min(top,docH-boxH-16)).toFixed(1)+"px";
    if(!inlineOpen){
      inlineOpen=true;
      window.requestAnimationFrame(function(){
        if(!inlineFolded&&inlineTa&&inlineBox.style.display==="flex"){
          try{inlineTa.focus({preventScroll:true})}catch(e){}
        }
      });
    }
  }

  function shapeDocAnchorPoint(shape,rect){
    if(!shape)return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};
    if(shape.kind==="arrow"){
      return {
        x:rect.left+((shape.x1+shape.x2)/2)*rect.width,
        y:rect.top+((shape.y1+shape.y2)/2)*rect.height
      };
    }
    if(shape.kind==="freehand"&&shape.points&&shape.points.length){
      return {
        x:rect.left+shape.points[0][0]*rect.width,
        y:rect.top+shape.points[0][1]*rect.height
      };
    }
    if(shape.kind==="pin"){
      return {x:rect.left+shape.x*rect.width,y:rect.top+shape.y*rect.height};
    }
    return {
      x:rect.left+(shape.x+(shape.w||0)/2)*rect.width,
      y:rect.top+(shape.y+(shape.h||0)/2)*rect.height
    };
  }

  function onOtherPage(item){
    var fp=item.anchorType==="annotation_shape"?item.anchorPayload.container:item.anchorPayload;
    if(!fp||!fp.pageNumber)return false;
    var card=resolveSectionRoot(fp.sectionTitle,fp.sectionIndex);
    var bar=card.querySelectorAll(".pages,.catalog-pages")[fp.pagerIndex||0];
    var pg=parsePagerSpan(bar);
    return pg&&pg.page!==fp.pageNumber&&pg.total>=fp.pageNumber;
  }

  function renderOverlay(){
    rafId=0;
    if(!host)return;
    while(svgLayer.firstChild)svgLayer.removeChild(svgLayer.firstChild);
    while(badgeLayer.firstChild)badgeLayer.removeChild(badgeLayer.firstChild);

    if(!state.enabled){
      host.style.display="none";
      captureLayer.classList.remove("on");
      captureLayer.style.pointerEvents="";
      spacePanActive=false;
      hideSelPill();
      hideTooltip();
      updateInlineComposer(null,0,0);
      return;
    }
    if(!state.drawerCollapsed)hideTooltip();
    host.style.display="";

    var docW=Math.max(document.documentElement.scrollWidth||0,window.innerWidth||0);
    var docH=Math.max(document.documentElement.scrollHeight||0,window.innerHeight||0);
    svgLayer.setAttribute("width",String(docW));
    svgLayer.setAttribute("height",String(docH));
    svgLayer.style.width=docW+"px";
    svgLayer.style.height=docH+"px";

    if(state.canAnnotate&&state.tool!=="pointer"&&!spacePanActive){
      captureLayer.classList.add("on");
      badgeLayer.classList.add("drawing");
      captureLayer.style.pointerEvents="";
      hideSelPill();
    }else{
      captureLayer.classList.remove("on");
      badgeLayer.classList.remove("drawing");
      captureLayer.style.pointerEvents="";
    }

    var sxNow=scrollX(),syNow=scrollY();
    var matchedIds=[];
    var orphanedIds=[];
    var draftBounds=null;

    if(state.showMarks){
      for(var i=0;i<state.items.length;i++){
        var item=state.items[i];
        if((state.currentOnly&&item.id!==state.currentItemId)||onOtherPage(item))continue;
        var palette=resolvePalette(item.color);
        var isActive=item.id===(state.activeItemId||state.currentItemId);
        var isHovered=item.id===state.hoveredItemId;
        var pvInfo={
          badgeText:item.badgeText,
          background:palette.stroke,
          authorName:item.authorName||"",
          replyCount:item.replyCount||0,
          preview:item.preview||""
        };
        var onSelect=(function(id){return function(e){
          if(!e.isTrusted)return;
          e.stopPropagation();
          emit({type:"select-item",itemId:id});
        }})(item.id);

        if(item.anchorType==="annotation_shape"){
          var activePayload=dragging&&dragging.targetKind==="item"&&dragging.itemId===item.id
            ?dragging.workingPayload
            :item.anchorPayload;
          var resolved=resolveContainer(activePayload&&activePayload.container,false);
          if(!resolved){orphanedIds.push(item.id);continue}
          matchedIds.push(item.id);
          if(resolved.hiddenInDetails){
            var dr=docRectOf(resolved.el);
            if(dr.width>0&&dr.height>0){
              badgeLayer.appendChild(makeBadge(dr.right-16,dr.top+16,item.badgeText,palette.stroke,isActive,isHovered,item.resolved,pvInfo,item.id,null));
            }
            continue;
          }
          var rect=docRectOf(resolved.el);
          if(rect.width<2||rect.height<2)continue;
          var g=svgEl("g",{});
          var badgePos=null;
          var shapes=(activePayload&&activePayload.shapes)||[];
          var itemClick=state.tool==="pointer"?onSelect:null;
          for(var s=0;s<shapes.length;s++){
            var editMeta={targetKind:"item",itemId:item.id,shapeIndex:s,payload:activePayload,freeCanvas:resolved.freeCanvas};
            var pos=appendShapeSvg(g,shapes[s],rect,palette,isActive,isHovered,item.resolved,editMeta,itemClick);
            if(!badgePos&&pos)badgePos=pos;
          }
          svgLayer.appendChild(g);
          if(badgePos){
            var pinDrag=badgePos.isPin&&badgePos.pinEdit?{targetKind:"item",itemId:item.id,shapeIndex:0,rect:rect,freeCanvas:resolved.freeCanvas,payload:activePayload}:null;
            badgeLayer.appendChild(makeBadge(badgePos.bx,badgePos.by,item.badgeText,palette.stroke,isActive,isHovered,item.resolved,pvInfo,item.id,pinDrag));
          }
        }else if(item.anchorType==="text_quote"){
          var tq=resolveTextQuote(item.anchorPayload,false);
          if(!tq){orphanedIds.push(item.id);continue}
          matchedIds.push(item.id);
          if(tq.hiddenInDetails){
            var tr=docRectOf(tq.el);
            if(tr.width>0&&tr.height>0){
              badgeLayer.appendChild(makeBadge(tr.right-16,tr.top+16,item.badgeText,palette.stroke,isActive,isHovered,item.resolved,pvInfo,item.id,null));
            }
            continue;
          }
          var rects=tq.range.getClientRects();
          var firstRect=null;
          for(var r=0;r<rects.length;r++){
            var cr=rects[r];
            if(cr.width<1||cr.height<1)continue;
            var dl=cr.left+sxNow,dt=cr.top+syNow,db=cr.bottom+syNow;
            if(!firstRect)firstRect={left:dl,top:dt};
            var hi=svgEl("rect",{x:dl.toFixed(1),y:dt.toFixed(1),width:cr.width.toFixed(1),height:cr.height.toFixed(1),rx:3,fill:palette.hi,"fill-opacity":item.resolved?"0.45":(isActive||isHovered)?"1":"0.75",class:"hit-fill"});
            hi.addEventListener("click",onSelect);
            bindItemInteraction(hi,item.id);
            svgLayer.appendChild(hi);
            var ul=svgEl("line",{x1:dl.toFixed(1),y1:db.toFixed(1),x2:(dl+cr.width).toFixed(1),y2:db.toFixed(1),stroke:palette.stroke,"stroke-width":(isActive||isHovered)?2.2:1.5});
            svgLayer.appendChild(ul);
          }
          if(firstRect){
            badgeLayer.appendChild(makeBadge(firstRect.left,firstRect.top-4,item.badgeText,palette.stroke,isActive,isHovered,item.resolved,pvInfo,item.id,null));
          }
        }else if(item.anchorType==="section"){
          var secEl=resolveSectionAnchor(item.anchorPayload);
          if(!secEl){orphanedIds.push(item.id);continue}
          matchedIds.push(item.id);
          var sr=docRectOf(secEl);
          if(sr.width>0&&sr.height>0){
            badgeLayer.appendChild(makeBadge(sr.left-12,sr.top+sr.height/2,item.badgeText,palette.stroke,isActive,isHovered,item.resolved,pvInfo,item.id,null));
          }
        }else{
          matchedIds.push(item.id);
        }
      }

    }

    arrangeBadges();
    // 隐藏已保存的标记时，仍需显示正在绘制的草稿和输入框。
    if(state.draftAnchor){
      var da=state.draftAnchor;
      if(da.anchorType==="annotation_shape"){
        var dp=dragging&&dragging.targetKind==="draft"?dragging.workingPayload:da.anchorPayload;
        var dPal=resolvePalette(dp.color);
        var dRes=resolveContainer(dp.container,false);
        if(dRes&&!dRes.hiddenInDetails){
          var dRect=docRectOf(dRes.el);
          var dg=svgEl("g",{"data-draft":""});
          var dPinPos=null;
          for(var ds=0;ds<dp.shapes.length;ds++){
            var dMeta={targetKind:"draft",itemId:null,shapeIndex:ds,payload:dp,freeCanvas:dRes.freeCanvas};
            var dPos=appendShapeSvg(dg,dp.shapes[ds],dRect,dPal,true,false,false,dMeta,null);
            if(dPos&&dPos.isPin&&!dPinPos)dPinPos=dPos;
            draftBounds=unionBounds(draftBounds,shapeDocBounds(dp.shapes[ds],dRect));
          }
          svgLayer.appendChild(dg);
          if(dPinPos){
            var dPinDrag=dPinPos.pinEdit?{targetKind:"draft",itemId:null,shapeIndex:0,rect:dRect,freeCanvas:dRes.freeCanvas,payload:dp}:null;
            badgeLayer.appendChild(makeBadge(dPinPos.bx,dPinPos.by,"•",dPal.stroke,true,false,false,null,null,dPinDrag));
          }
        }
      }else if(da.anchorType==="text_quote"){
        var dtPal=resolvePalette(da.anchorPayload.color);
        var dtRes=resolveTextQuote(da.anchorPayload,false);
        if(dtRes&&!dtRes.hiddenInDetails&&dtRes.range){
          var dRects=dtRes.range.getClientRects();
          for(var dr2=0;dr2<dRects.length;dr2++){
            var rr=dRects[dr2];
            if(rr.width<1||rr.height<1)continue;
            var dl2=rr.left+sxNow,dt2=rr.top+syNow;
            svgLayer.appendChild(svgEl("rect",{x:dl2.toFixed(1),y:dt2.toFixed(1),width:rr.width.toFixed(1),height:rr.height.toFixed(1),rx:3,fill:dtPal.hi,stroke:dtPal.stroke,"stroke-width":1.5,"stroke-dasharray":"4 2"}));
            draftBounds=unionBounds(draftBounds,{left:dl2,top:dt2,right:dl2+rr.width,bottom:dt2+rr.height});
          }
        }
      }
    }

    updateInlineComposer(draftBounds,docW,docH);

    if(drawing&&drawing.previewShape){
      var pal=resolvePalette(state.color);
      var pg=svgEl("g",{});
      var unitRect={left:0,top:0,width:1,height:1};
      appendShapeSvg(pg,drawing.previewShape,unitRect,pal,true,false,false,null,null);
      svgLayer.appendChild(pg);
    }

    var reportKey=matchedIds.join(",")+"|"+orphanedIds.join(",");
    if(reportKey!==lastAnchorReport){
      lastAnchorReport=reportKey;
      emit({type:"anchor-status",matchedIds:matchedIds,orphanedIds:orphanedIds});
    }
  }

  function scheduleRender(){
    if(rafId)return;
    rafId=window.requestAnimationFrame(renderOverlay);
  }

  function triggerPulse(docX,docY){
    if(!pulseLayer)return;
    while(pulseLayer.firstChild)pulseLayer.removeChild(pulseLayer.firstChild);
    var ring=document.createElement("div");
    ring.className="pulse-ring";
    ring.style.left=docX.toFixed(1)+"px";
    ring.style.top=docY.toFixed(1)+"px";
    pulseLayer.appendChild(ring);
    window.clearTimeout(focusTimer);
    focusTimer=window.setTimeout(function(){
      if(pulseLayer)while(pulseLayer.firstChild)pulseLayer.removeChild(pulseLayer.firstChild);
    },1900);
  }

  function focusItem(itemId){
    var target=null;
    for(var i=0;i<state.items.length;i++){
      if(state.items[i].id===itemId){target=state.items[i];break}
    }
    if(!target)return;
    rememberPosition();
    var focusEpoch=readingEpoch;
    clearCameraRestoreTimers();
    state.activeItemId=itemId;

    var scrollToPoint=function(docX,docY){
      if(focusEpoch!==readingEpoch)return;
      window.scrollTo({top:Math.max(0,docY-window.innerHeight*0.42),left:state.floatingDrawer?0:Math.max(0,docX-window.innerWidth/2),behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
      if(state.floatingDrawer&&isFinite(docX)){
        emit({type:"reveal-x",x:Math.round(docX)});
      }
      scheduleRender();
      window.setTimeout(function(){
        scheduleRender();
        triggerPulse(docX,docY);
      },320);
    };

    if(target.anchorType==="annotation_shape"){
      var fp=target.anchorPayload&&target.anchorPayload.container;
      // 1) 若标注所属卡片存在分页状态，先翻回原页码（使后续折叠行或表格行进入 DOM）
      var pageFlipped=false;
      if(fp&&fp.pageNumber){
        var cardForPager=resolveSectionRoot(fp.sectionTitle,fp.sectionIndex);
        pageFlipped=restorePageState(cardForPager,fp.pageNumber,fp.pagerIndex||0);
      }
      // 2) 展开所属折叠 <details> 并解析容器；改版失效时降级滚至所属章节
      var res=resolveContainer(fp,true);
      if(!res){
        var fbSec=resolveSectionAnchor({sectionTitle:fp&&fp.sectionTitle,sectionIndex:fp&&fp.sectionIndex,elementId:fp&&fp.elementId});
        if(fbSec){
          var fbR=docRectOf(fbSec);
          scrollToPoint(fbR.left+20,fbR.top+fbR.height/2);
        }
        return;
      }
      // 3) 若含 3Dmol 相机视角快照，自动还原视角（等待懒加载 3Dmol data-ready 就绪）
      if(fp&&fp.cameraView){
        restoreCameraViewIn(res.el,fp);
      }
      var runScroll=function(){
        var rect=docRectOf(res.el);
        var pt=shapeDocAnchorPoint(target.anchorPayload.shapes&&target.anchorPayload.shapes[0],rect);
        scrollToPoint(pt.x,pt.y);
      };
      // 展开折叠行或翻页后等待报告自身 toggle rAF 稳态，避免定位滚动被回调拉回
      if(res.openedDetails||pageFlipped){
        window.setTimeout(function(){window.requestAnimationFrame(runScroll)},70);
      }else{
        window.requestAnimationFrame(runScroll);
      }
    }else if(target.anchorType==="text_quote"){
      var quote=target.anchorPayload;
      if(quote.pageNumber)restorePageState(resolveSectionRoot(quote.sectionTitle,quote.sectionIndex),quote.pageNumber,quote.pagerIndex);
      var tq=resolveTextQuote(quote,true);
      if(!tq||!tq.range){
        var tqSec=resolveSectionAnchor({sectionTitle:target.anchorPayload&&target.anchorPayload.sectionTitle,sectionIndex:target.anchorPayload&&target.anchorPayload.sectionIndex});
        if(tqSec){
          var tqR=docRectOf(tqSec);
          scrollToPoint(tqR.left+20,tqR.top+tqR.height/2);
        }
        return;
      }
      window.requestAnimationFrame(function(){
        var fr=tq.range.getBoundingClientRect();
        scrollToPoint(fr.left+scrollX()+Math.min(40,fr.width/2),fr.top+scrollY()+fr.height/2);
      });
    }else if(target.anchorType==="section"){
      var secEl=resolveSectionAnchor(target.anchorPayload);
      if(!secEl)return;
      var rect=docRectOf(secEl);
      scrollToPoint(rect.left+20,rect.top+rect.height/2);
    }
  }

  function nudgeSelected(dxPx,dyPx){
    if(!state.canAnnotate||(!dxPx&&!dyPx))return;
    var isDraft=Boolean(state.draftAnchor&&state.draftAnchor.anchorType==="annotation_shape");
    var payload=null,itemId=null;
    if(isDraft){
      payload=cloneJson(state.draftAnchor.anchorPayload);
    }else if(state.tool==="pointer"&&state.activeItemId){
      for(var i=0;i<state.items.length;i++){
        if(state.items[i].id===state.activeItemId&&state.items[i].anchorType==="annotation_shape"){
          payload=cloneJson(state.items[i].anchorPayload);
          itemId=state.items[i].id;
          break;
        }
      }
    }
    if(!payload||!payload.shapes||!payload.shapes.length)return;
    var res=resolveContainer(payload.container,false);
    if(!res||res.hiddenInDetails)return;
    var rect=docRectOf(res.el);
    if(rect.width<2||rect.height<2)return;
    var dxN=dxPx/rect.width,dyN=dyPx/rect.height;
    var idx=typeof state.selectedShapeIndex==="number"&&state.selectedShapeIndex>=0&&state.selectedShapeIndex<payload.shapes.length
      ?state.selectedShapeIndex
      :-1;
    if(idx>=0){
      payload.shapes[idx]=applyShapeTransform(payload.shapes[idx],"move",dxN,dyN,res.freeCanvas);
    }else{
      for(var j=0;j<payload.shapes.length;j++){
        payload.shapes[j]=applyShapeTransform(payload.shapes[j],"move",dxN,dyN,res.freeCanvas);
      }
    }
    if(isDraft){
      state.draftAnchor={anchorType:"annotation_shape",anchorPayload:payload};
      emit({type:"update-draft-anchor",anchor:state.draftAnchor});
    }else if(itemId){
      for(var k=0;k<state.items.length;k++){
        if(state.items[k].id===itemId){state.items[k].anchorPayload=payload;break}
      }
      emit({type:"update-item-anchor",itemId:itemId,anchorPayload:payload});
    }
    scheduleRender();
  }

  window.addEventListener("pointermove",function(e){
    if(!dragging)return;
    var curX=e.clientX+scrollX();
    var curY=e.clientY+scrollY();
    var dx=curX-dragging.sx;
    var dy=curY-dragging.sy;
    if(!dragging.moved&&Math.hypot(dx,dy)<3)return;
    dragging.moved=true;
    var w=Math.max(1,dragging.rect.width);
    var h=Math.max(1,dragging.rect.height);
    var origShape=dragging.origPayload.shapes[dragging.shapeIndex];
    if(!origShape)return;
    dragging.workingPayload.shapes[dragging.shapeIndex]=applyShapeTransform(origShape,dragging.mode,dx/w,dy/h,dragging.freeCanvas,dragging.rect,Boolean(e.shiftKey));
    scheduleRender();
  });

  window.addEventListener("pointerup",function(){
    if(!dragging)return;
    var d=dragging;
    dragging=null;
    if(!d.moved){scheduleRender();return}
    if(d.targetKind==="draft"){
      state.draftAnchor={anchorType:"annotation_shape",anchorPayload:d.workingPayload};
      emit({type:"update-draft-anchor",anchor:state.draftAnchor});
    }else if(d.targetKind==="item"&&d.itemId){
      for(var i=0;i<state.items.length;i++){
        if(state.items[i].id===d.itemId){
          state.items[i].anchorPayload=d.workingPayload;
          break;
        }
      }
      emit({type:"update-item-anchor",itemId:d.itemId,anchorPayload:d.workingPayload});
    }
    scheduleRender();
  });

  function bindCaptureEvents(){
    captureLayer.addEventListener("pointermove",function(e){
      if(!drawing||!state.canAnnotate||state.tool==="pointer")return;
      var rawX=e.clientX+scrollX();
      var rawY=e.clientY+scrollY();
      if(drawing.tool==="rect"||drawing.tool==="ellipse"){
        var cp=constrainDrawEnd(drawing.tool,drawing.sx,drawing.sy,rawX,rawY,Boolean(e.shiftKey));
        var x=Math.min(drawing.sx,cp.x);
        var y=Math.min(drawing.sy,cp.y);
        var w=Math.abs(cp.x-drawing.sx);
        var h=Math.abs(cp.y-drawing.sy);
        drawing.previewShape={kind:drawing.tool,x:x,y:y,w:w,h:h};
      }else if(drawing.tool==="arrow"){
        var ap=constrainDrawEnd("arrow",drawing.sx,drawing.sy,rawX,rawY,Boolean(e.shiftKey));
        drawing.previewShape={kind:"arrow",x1:drawing.sx,y1:drawing.sy,x2:ap.x,y2:ap.y};
      }else if(drawing.tool==="freehand"){
        var last=drawing.rawPoints[drawing.rawPoints.length-1];
        if(Math.hypot(rawX-last[0],rawY-last[1])>=3&&drawing.rawPoints.length<240){
          drawing.rawPoints.push([rawX,rawY]);
        }
        drawing.previewShape={kind:"freehand",points:drawing.rawPoints.slice()};
      }
      scheduleRender();
    });

    captureLayer.addEventListener("pointerdown",function(e){
      if(!e.isTrusted||e.button!==0||!state.canAnnotate||state.tool==="pointer")return;
      e.preventDefault();
      var docX=e.clientX+scrollX();
      var docY=e.clientY+scrollY();
      var startEl=elementUnderPoint(e.clientX,e.clientY);
      if(state.tool==="pin"){
        var target=pickAnchorTarget(startEl,startEl,docY);
        var rect=docRectOf(target.el);
        if(rect.width<2||rect.height<2)return;
        var norm=target.freeCanvas?clampCoord:clamp01;
        var shape={kind:"pin",x:norm((docX-rect.left)/rect.width),y:norm((docY-rect.top)/rect.height)};
        emit({
          type:"propose-anchor",
          anchor:{
            anchorType:"annotation_shape",
            anchorPayload:{
              color:state.color,
              container:target.fingerprint,
              shapes:[shape]
            }
          }
        });
        return;
      }
      try{captureLayer.setPointerCapture(e.pointerId)}catch(err){}
      drawing={
        tool:state.tool,
        sx:docX,
        sy:docY,
        startEl:startEl,
        rawPoints:[[docX,docY]],
        previewShape:null
      };
    });

    captureLayer.addEventListener("pointerup",function(e){
      if(!drawing)return;
      var d=drawing;
      drawing=null;
      try{captureLayer.releasePointerCapture(e.pointerId)}catch(err){}
      var rawEndX=e.clientX+scrollX();
      var rawEndY=e.clientY+scrollY();
      var constrainedEnd=constrainDrawEnd(d.tool,d.sx,d.sy,rawEndX,rawEndY,Boolean(e.shiftKey));
      var endX=constrainedEnd.x;
      var endY=constrainedEnd.y;
      var endEl=elementUnderPoint(endX-scrollX(),endY-scrollY());
      var target=pickAnchorTarget(d.startEl,endEl,d.tool==="arrow"?endY:Math.min(d.sy,endY),d.tool==="arrow");
      var rect=docRectOf(target.el);
      if(rect.width<4||rect.height<4){scheduleRender();return}
      var norm=target.freeCanvas?clampCoord:clamp01;

      var shape=null;
      if(d.tool==="rect"||d.tool==="ellipse"){
        var px=Math.min(d.sx,endX),py=Math.min(d.sy,endY);
        var pw=Math.abs(endX-d.sx),ph=Math.abs(endY-d.sy);
        if(pw>=8&&ph>=8){
          shape={
            kind:d.tool,
            x:norm((px-rect.left)/rect.width),
            y:norm((py-rect.top)/rect.height),
            w:Math.round((pw/rect.width)*1000000)/1000000,
            h:Math.round((ph/rect.height)*1000000)/1000000
          };
        }
      }else if(d.tool==="arrow"){
        if(Math.hypot(endX-d.sx,endY-d.sy)>=12){
          shape={
            kind:"arrow",
            x1:norm((d.sx-rect.left)/rect.width),
            y1:norm((d.sy-rect.top)/rect.height),
            x2:norm((endX-rect.left)/rect.width),
            y2:norm((endY-rect.top)/rect.height)
          };
        }
      }else if(d.tool==="freehand"){
        if(d.rawPoints.length>=3){
          var smoothPts=smoothFreehandPoints(d.rawPoints).slice(0,120);
          shape={
            kind:"freehand",
            points:smoothPts.map(function(pt){
              return [norm((pt[0]-rect.left)/rect.width),norm((pt[1]-rect.top)/rect.height)];
            })
          };
        }
      }
      scheduleRender();
      if(!shape)return;
      emit({
        type:"propose-anchor",
        anchor:{
          anchorType:"annotation_shape",
          anchorPayload:{
            color:state.color,
            container:target.fingerprint,
            shapes:[shape]
          }
        }
      });
    });
  }

  function handleSelectionCheck(){
    if(!state.enabled||!state.canAnnotate||state.tool!=="pointer"){
      hideSelPill();
      return;
    }
    var sel=window.getSelection();
    if(!sel||sel.isCollapsed||sel.rangeCount===0){hideSelPill();return}
    var range=sel.getRangeAt(0);
    if(isOwnNode(range.commonAncestorContainer)){hideSelPill();return}
    var exact=normText(sel.toString());
    if(exact.length<2||exact.length>300){hideSelPill();return}
    var rect=range.getBoundingClientRect();
    if(rect.width<2&&rect.height<2){hideSelPill();return}
    var anchorEl=range.startContainer.nodeType===1?range.startContainer:range.startContainer.parentElement;
    var sec=findSectionContextAtY(anchorEl,rect.top+scrollY());
    var map=collectTextMap(sec.root||document.body);
    var idx=map.full.indexOf(exact);
    var prefix=idx>0?map.full.slice(Math.max(0,idx-48),idx).trim():"";
    var suffix=idx>=0?map.full.slice(idx+exact.length,idx+exact.length+48).trim():"";
    pendingSelection={
      ...capturePageState(sec.root),
      sectionY:orderAt(anchorEl,rect.top+scrollY()),
      color:state.color,
      exact:exact,
      prefix:prefix,
      suffix:suffix,
      sectionTitle:sec.sectionTitle,
      sectionIndex:sec.sectionIndex,
      detailsSummary:detailsSummaryOf(anchorEl)
    };
    selPill.style.left=Math.max(76,Math.min(window.innerWidth-76,rect.left+rect.width/2))+"px";
    selPill.style.top=Math.max(44,rect.top-8)+"px";
    selPill.style.display="inline-flex";
  }

  // 跨 iframe 键盘快捷键转发：焦点位于汇报内时同样响应 ⌘Z / ⌘⇧Z / Backspace / Esc / Space 临时穿透 / 工具键 / [ ] / \ / 方向键微调
  window.addEventListener("keydown",function(e){
    if(e.defaultPrevented||e.isComposing||!state.enabled||root?.querySelector("dialog[open]")||document.querySelector("dialog[open]"))return;
    var el=document.activeElement;
    var shadowActive=root&&root.activeElement;
    if(shadowActive&&inlineBox&&inlineBox.contains(shadowActive)){
      return;
    }
    if(el&&(el.tagName==="INPUT"||el.tagName==="TEXTAREA"||el.tagName==="SELECT"||el.isContentEditable)){
      return;
    }
    var key=String(e.key||"").toLowerCase();
    if(e.code==="KeyH"&&!e.metaKey&&!e.altKey&&!e.ctrlKey&&!state.draftAnchor&&!drawing&&!dragging){host?.setAttribute("data-clean","");return}
    if((e.code==="Space"||e.key===" ")&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&state.canAnnotate&&state.tool!=="pointer"&&!drawing&&!dragging){
      e.preventDefault();
      applySpacePan(true);
      return;
    }
    if(!e.metaKey&&!e.ctrlKey&&!e.altKey){
      if(e.key==="["){e.preventDefault();emit({type:"shortcut",action:"prev-item"});return}
      if(e.key==="]"){e.preventDefault();emit({type:"shortcut",action:"next-item"});return}
      if(e.key===String.fromCharCode(92)){e.preventDefault();emit({type:"shortcut",action:"toggle-collapse"});return}
    }
    if(!state.canAnnotate)return;
    if((e.metaKey||e.ctrlKey)&&key==="z"){
      e.preventDefault();
      emit({type:"shortcut",action:e.shiftKey?"redo":"undo"});
      return;
    }
    if((e.metaKey||e.ctrlKey)&&key==="y"){
      e.preventDefault();
      emit({type:"shortcut",action:"redo"});
      return;
    }
    if(e.metaKey||e.ctrlKey||e.altKey)return;
    if(key==="escape"){
      drawing=null;
      emit({type:"shortcut",action:"cancel"});
      scheduleRender();
      return;
    }
    if(key==="backspace"||key==="delete"){
      e.preventDefault();
      emit({type:"shortcut",action:"delete-selected"});
      return;
    }
    var arrowMap={arrowup:"up",arrowdown:"down",arrowleft:"left",arrowright:"right"};
    if(arrowMap[key]){
      var hasEditableShape=Boolean(state.draftAnchor&&state.draftAnchor.anchorType==="annotation_shape");
      if(!hasEditableShape&&state.tool==="pointer"&&state.activeItemId){
        for(var ai=0;ai<state.items.length;ai++){
          if(state.items[ai].id===state.activeItemId&&state.items[ai].anchorType==="annotation_shape"){
            hasEditableShape=true;break;
          }
        }
      }
      if(hasEditableShape){
        e.preventDefault();
        emit({type:"shortcut",action:"nudge:"+arrowMap[key]+(e.shiftKey?"-lg":"")});
        return;
      }
    }
    var toolMap={v:"tool:pointer",r:"tool:rect",o:"tool:ellipse",a:"tool:arrow",p:"tool:freehand",m:"tool:pin"};
    if(toolMap[key]){
      e.preventDefault();
      emit({type:"shortcut",action:toolMap[key]});
    }
  });

  window.addEventListener("keyup",function(e){
    if(e.code==="KeyH")host?.removeAttribute("data-clean");
    if(spacePanActive&&(e.code==="Space"||e.key===" ")){
      applySpacePan(false);
    }
  });

  window.addEventListener("blur",function(){
    host?.removeAttribute("data-clean");if(spacePanActive)applySpacePan(false);
  });

  document.addEventListener("mouseup",function(){setTimeout(handleSelectionCheck,20)});
  document.addEventListener("keyup",function(e){
    if(e.shiftKey)setTimeout(handleSelectionCheck,20);
  });
  document.addEventListener("mousedown",function(e){
    if(selPill&&e.target!==host)hideSelPill();
  });

  function canScrollHorizontally(startEl,dx){
    var cur=startEl&&startEl.nodeType===1?startEl:startEl&&startEl.parentElement;
    while(cur&&cur!==document.documentElement&&cur!==document.body){
      if(cur.scrollWidth>cur.clientWidth+2){
        var ov=getComputedStyle(cur).overflowX;
        if(ov==="auto"||ov==="scroll"){
          if(dx>0&&cur.scrollLeft+cur.clientWidth<cur.scrollWidth-1)return true;
          if(dx<0&&cur.scrollLeft>1)return true;
        }
      }
      cur=cur.parentElement;
    }
    return false;
  }

  // 窄屏悬浮审阅模式下：将触控板横向滑动与 Shift+滚轮转发给父页横向平移 1:1 汇报画布，
  // 若指针位于内部横向可滚表格上方则优先滚动表格本身。
  window.addEventListener("wheel",function(e){
    if(!state.floatingDrawer||e.defaultPrevented||e.ctrlKey||e.metaKey)return;
    var dx=e.deltaX;
    if(e.shiftKey&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){
      dx=e.deltaY;
    }
    if(!dx)return;
    if(!e.shiftKey&&Math.abs(e.deltaY)>Math.abs(dx)*1.15)return;
    if(canScrollHorizontally(e.target,dx))return;
    e.preventDefault();
    emit({type:"pan-x",deltaX:Math.round(dx)});
  },{passive:false});

  window.addEventListener("scroll",function(e){
    hideSelPill();
    hideTooltip();
    var t=e&&e.target;
    if(t&&t!==window&&t!==document&&t!==document.documentElement&&t!==document.body){
      scheduleRender();
    }
  },true);
  window.addEventListener("resize",scheduleRender);
  window.addEventListener("message",function(event){
    if(event.source!==window.parent)return;
    var data=event.data;
    var cmd=data&&data[CMD];
    if(!cmd||typeof cmd!=="object")return;
    ensureLayer();
    if(cmd.type==="visible-area"){
      if(shotPicker&&visibleArea&&(visibleArea.left!==cmd.left||visibleArea.width!==cmd.width))shotPicker.close(true);
      visibleArea={left:cmd.left,width:cmd.width};
      if(state.draftAnchor)scheduleRender();
    }else if(cmd.type==="sync-state"){
      if(!themeReady&&cmd.theme){
        themeRoles.forEach(function(role){
          var value=cmd.theme[role];
          if(value)host.style.setProperty("--"+role,value,"important");
        });
        themeReady=true;
      }
      // 汇报可能早于父页监听器加载完成，进入审阅时重新读取当前章节。
      var firstSync=!readingStarted;
      readingStarted=true;
      if(firstSync||(cmd.enabled&&!state.enabled))sendSections();
      // 服务端直出 iframe 后，父页可能错过初始化消息。首次同步时补发一次。
      if(firstSync&&initialized)emit({type:"ready"});
      state.enabled=Boolean(cmd.enabled);
      state.canAnnotate=Boolean(cmd.canAnnotate);
      state.showMarks=cmd.showMarks!==false;
      state.currentOnly=cmd.currentOnly===true;
      state.floatingDrawer=Boolean(cmd.floatingDrawer);
      state.drawerCollapsed=Boolean(cmd.drawerCollapsed);
      if(!state.drawerCollapsed)hideTooltip();
      state.tool=cmd.tool||"pointer";
      state.color=cmd.color||"danger";
      state.currentItemId=cmd.currentItemId||null;
      state.activeItemId=cmd.activeItemId||null;
      state.hoveredItemId=cmd.hoveredItemId||null;
      state.selectedShapeIndex=typeof cmd.selectedShapeIndex==="number"?cmd.selectedShapeIndex:null;
      state.items=Array.isArray(cmd.items)?cmd.items:[];
      state.draftAnchor=cmd.draftAnchor||null;
      if(typeof cmd.draftBody==="string")state.draftBody=cmd.draftBody;
      state.submittingDraft=Boolean(cmd.submittingDraft);
      if(!state.canAnnotate||state.tool==="pointer"){drawing=null;spacePanActive=false}
      if(!state.enabled){dragging=null;spacePanActive=false;clearCameraRestoreTimers()}
      scheduleRender();
    }else if(cmd.type==="peek-original"){host?.toggleAttribute("data-clean",!!cmd.active);
    }else if(cmd.type==="set-space-pan"){
      applySpacePan(Boolean(cmd.active));
    }else if(cmd.type==="focus-item"&&typeof cmd.itemId==="string"){
      focusItem(cmd.itemId);
    }else if(cmd.type==="nudge-selected"&&typeof cmd.dxPx==="number"&&typeof cmd.dyPx==="number"){
      nudgeSelected(cmd.dxPx,cmd.dyPx);
    }else if(cmd.type==="locate-issue"){
      const target=issueNodes.get(cmd.key);
      if(target){rememberPosition();jumpElement(target)}
    }else if(cmd.type==="find-page"){
      const page=Number(cmd.page);
      if(Number.isInteger(page)&&page>=0)emit({type:"find-page",page:page,rows:findRows.slice(page*40,page*40+40)});
    }else if(cmd.type==="open-entry"){
      if(!openRecord(cmd.id))emit({type:"source-missing"});
    }else if(cmd.type==="preflight"){
      runPreflight();
    }else if(cmd.type==="open-source"&&typeof cmd.id==="string"&&cmd.id.length<=160){
      // 已发布的旧汇报只能通过现有来源按钮打开。升级共享脚本后优先直接打开模板。
      var source=document.getElementById(cmd.id);
      if(!source?.matches("template[data-report-source]")){emit({type:"source-missing"});return}
      if(window.reportUI?.openSource?.(cmd.id))return;
      var control=Array.from(document.querySelectorAll("button[data-source-key],button[data-source-url]")).find(function(b){
        return b.dataset.sourceKey===cmd.id||source.dataset.sourceUrl&&b.dataset.sourceUrl===source.dataset.sourceUrl;
      });
      control?.click();
      if(!document.querySelector("dialog.report-source-dialog[open]"))emit({type:"source-missing"});
    }else if(cmd.type==="find-text"&&typeof cmd.text==="string"&&cmd.text.length<=120){
      revealSearch(cmd.text,cmd.step,cmd.interactive,cmd.hit);
    }else if(cmd.type==="reset-section"){resetSection(cmd.sectionIndex);
    }else if(cmd.type==="watch-reading-entry"){
      window.addEventListener("pointermove",enteredReading,{capture:true,once:true,passive:true});
    }else if(cmd.type==="return-position"){
      returnToReading();
    }else if(cmd.type==="scroll-top"){
      if(scrollY()>=160)rememberPosition();
      window.scrollTo({top:0,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
      scheduleReading();
    }else if(cmd.type==="resume-position"){
      // 自动续读和首次经分享位置打开不产生返回点；阅读中主动跳到明显不同的位置才记录。
      if(!cmd.automatic&&cmd.recordReturn!==false){
        var cur=snapshotPosition();
        var targetY=cmd.position&&Number.isFinite(cmd.position.y)?cmd.position.y:0;
        var targetState=cmd.position?.state||"";
        if(Math.abs(targetY-cur.y)>=160||targetState&&targetState!==readingState(readingRoot(cmd.position.sectionIndex),null)){
          commitReturnPoint(cur,false);
        }
      }
      restoreReading(cmd.position,cmd.automatic===true);
    }else if(cmd.type==="scroll-section"){
      var el=resolveSectionAnchor({sectionIndex:cmd.sectionIndex,sectionTitle:cmd.sectionTitle});
      if(el){
        var r=docRectOf(el);
        var targetTop=Math.max(0,r.top-28);
        if(Math.abs(targetTop-scrollY())>=160)rememberPosition();
        window.scrollTo({top:targetTop,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
      }
    }else if(cmd.type==="set-presentation"){
      setPresentation(cmd.active,cmd.trackPointer,cmd.trackScroll);
    }else if(cmd.type==="scroll-by"){
      if(Number.isFinite(cmd.dx)&&Number.isFinite(cmd.dy))window.scrollBy({left:cmd.dx,top:cmd.dy,behavior:"instant"});
    }else if(cmd.type==="probe-focus-target"){
      if(Number.isFinite(cmd.x)&&Number.isFinite(cmd.y))probeFocusTarget(cmd.x,cmd.y);
    }else if(cmd.type==="step-card"){
      stepPresentCard(cmd.delta,cmd.index);
    }
  });

  function initObservers(){
    initialized=true;
    ensureLayer();
    sendSections();
    if(typeof ResizeObserver==="function"&&document.body){
      new ResizeObserver(scheduleRender).observe(document.body);
    }
    if(typeof MutationObserver==="function"&&document.body){
      new MutationObserver(function(records){
        for(var i=0;i<records.length;i++){
          if(!isOwnNode(records[i].target)){scheduleRender();return}
        }
      }).observe(document.body,{subtree:true,attributes:true,attributeFilter:["open","class","style"],childList:true});
    }
    emit({type:"ready"});
  }

  if(document.readyState==="loading"){
    document.addEventListener("DOMContentLoaded",initObservers);
  }else{
    initObservers();
  }
  window.addEventListener("load",function(){sendSections();scheduleRender();emit({type:"ready"})});
})(${tokenLit});</script>`;
}
