// 在汇报沙箱内检查当前文档。只向外层发送问题类别，不传资源地址、正文或错误堆栈。
export const reportPreflightScript = String.raw`
  var issueNodes=new Map(),preflightErrors=new Set(), preflightRunning=false;
  window.addEventListener("error",function(event){
    if(event instanceof ErrorEvent)preflightErrors.add("script");
    else if(event.target?.matches?.("link[rel=stylesheet],script[src]"))preflightErrors.add("resource");
  },true);
  window.addEventListener("unhandledrejection",function(){preflightErrors.add("script")});
  async function runPreflight(){
    if(preflightRunning)return;
    preflightRunning=true;
    var issues=new Set();
    issueNodes.clear();
    function issue(kind,node){
      const section=node?headings.findIndex((h,i)=>readingRoot(i).contains(node)):-1;
      if(section<0){issues.add(kind);return}
      const key=kind+":"+section+":"+issueNodes.size;
      issues.add(key);issueNodes.set(key,node);
    }
    var controller=new AbortController();
    var deadline=setTimeout(function(){controller.abort()},9000);
    try{
      var origins=new Map(),assets=new Set(),root=new URL("./",location.href);
      var scripts=Array.from(document.scripts).filter(function(el){return el.src});
      var images=Array.from(document.images).filter(function(img){
        return !isOwnNode(img)&&(img.currentSrc||img.getAttribute("src")||img.srcset);
      });
      var jobs=images.map(function(img){
        return async function(){
          // 独立解码延迟图，避免滚动、展开条目或改写图片的加载策略。
          var probe=new Image();
          probe.src=img.currentSrc||img.src;
          const cancel=function(){probe.removeAttribute("src")};
          controller.signal.addEventListener("abort",cancel,{once:true});
          try{await probe.decode()}
          catch{if(!controller.signal.aborted)issue("image",img)}
          finally{controller.signal.removeEventListener("abort",cancel)}
        };
      });
      function include(raw,node){
        if(!raw||raw.startsWith("#"))return;
        var url=URL.parse(raw,document.baseURI);
        if(!url){issue("resource",node);return}
        if(url.origin===root.origin&&url.pathname.startsWith(root.pathname)){assets.add(url.href);if(node)origins.set(url.href,node)}
      }
      document.querySelectorAll('script[src],link[rel="stylesheet"][href],a[download][href],template[data-source-pdf]').forEach(function(el){
        if(!isOwnNode(el))include(el.dataset.downloadSource||el.dataset.sourcePdf||el.getAttribute("src")||el.getAttribute("href"),el);
      });
      // 只探测作者声明的延迟依赖，不执行脚本或模拟点击下载。
      document.querySelectorAll('meta[name="report-assets"]').forEach(function(meta){meta.content.split(/\s+/).forEach(path=>include(path))});
      assets.forEach(function(url){
        jobs.push(async function(){
          try{
            var response=await fetch(url,{method:"HEAD",credentials:"omit",redirect:"error",signal:controller.signal});
            if(!response.ok)issue("resource",origins.get(url)||null);
          }catch{issues.add(controller.signal.aborted?"timeout":"resource")}
        });
      });
      document.querySelectorAll('a[href^="#"]').forEach(function(a){
        if(isOwnNode(a)||!a.hash)return;
        var id=a.hash.slice(1);
        try{id=decodeURIComponent(id)}catch{}
        if(!document.getElementById(id)&&!document.getElementsByName(id).length)issue("link",a);
      });
      document.querySelectorAll("button[data-source-key]").forEach(function(b){
        var t=document.getElementById(b.dataset.sourceKey);
        if(!t?.matches("template[data-report-source]")||!t.content.querySelector("h3"))issue("source",b);
      });
      if(document.querySelector("template[data-report-source]")&&!window.reportUI)issues.add("source");
      if(scripts.some(function(s){return /\/echarts[^/]*\.js/i.test(s.src)})&&!window.echarts)issues.add("chart");
      document.querySelectorAll("[_echarts_instance_]").forEach(function(el){
        var chart=window.echarts?.getInstanceByDom?.(el);
        if(!chart||chart.isDisposed()||el.getClientRects().length&&(!chart.getWidth()||!chart.getHeight()))issue("chart",el);
      });
      var loadedLibrary=scripts.some(function(s){return /\/3dmol[^/]*\.js/i.test(s.src)});
      if(loadedLibrary||Array.from(assets).some(function(url){return /\/3dmol[^/]*\.js/i.test(url)})||document.querySelector(".camera-tools,.view-tools [data-kind=camera]")){
        var gl=document.createElement("canvas").getContext("webgl");
        if(!gl||(loadedLibrary&&!window.$3Dmol?.createViewer))issues.add("webgl");
        gl?.getExtension("WEBGL_lose_context")?.loseContext();
      }
      var cursor=0;
      await Promise.race([
        Promise.all(Array.from({length:4},async function(){
          while(cursor<jobs.length&&!controller.signal.aborted)await jobs[cursor++]();
        })),
        new Promise(function(resolve){controller.signal.addEventListener("abort",function(){issues.add("timeout");resolve()},{once:true})})
      ]);
    }catch{controller.abort();issues.add("timeout")}
    finally{
      clearTimeout(deadline);
      preflightRunning=false;
      preflightErrors.forEach(function(code){issues.add(code)});
      emit({type:"preflight-result",issues:Array.from(issues).slice(0,60)});
    }
  }
`;
