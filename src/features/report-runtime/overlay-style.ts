export const overlayStyle =
  "*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','SF Pro Display','PingFang SC','Microsoft YaHei',sans-serif}" +
  ".capture{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;cursor:crosshair;background:transparent;z-index:1}" +
  ".capture.on{pointer-events:auto}" +
  ".svg{position:absolute;top:0;left:0;pointer-events:none;overflow:visible;z-index:2}" +
  ":host([data-clean]) :is(.svg,.badges,.pulse,.handle,.pin-preview){visibility:hidden} .badges{position:absolute;top:0;left:0;width:0;height:0;pointer-events:none;overflow:visible;z-index:3}" +
  ".badges.drawing .badge{pointer-events:none}" +
  ".pulse{position:absolute;top:0;left:0;width:0;height:0;pointer-events:none;overflow:visible;z-index:4}" +
  ".badge{position:absolute;display:inline-flex;align-items:center;justify-content:center;min-width:21px;height:21px;padding:0 5px;border-radius:var(--radius-pill);border:1.5px solid var(--text-on-fill);color:var(--text-on-fill);font-size:var(--font-size-pin);font-weight:var(--font-weight-bold);line-height:1;letter-spacing:-.01em;font-variant-numeric:tabular-nums;box-shadow:0 2px 6px rgba(0,0,0,0.2);cursor:pointer;pointer-events:auto;user-select:none;-webkit-user-select:none;transform:translate(-50%,-50%);transition:transform .12s ease,opacity .12s ease}" +
  ".badge.movable{cursor:move}" +
  ".badge:hover{transform:translate(-50%,-50%) scale(1.12);z-index:5}" +
  ".badge.active{transform:translate(-50%,-50%) scale(1.14);box-shadow:0 0 0 2.5px var(--accent-border),0 3px 10px rgba(0,0,0,0.2);z-index:6}" +
  ".badge.hovered{transform:translate(-50%,-50%) scale(1.14);box-shadow:0 0 0 2.5px var(--accent-border),0 3px 10px rgba(0,0,0,0.2);z-index:6}" +
  ".inline-ta{overscroll-behavior:none;scrollbar-width:none;scrollbar-gutter:auto}.inline-ta::-webkit-scrollbar{display:none}.inline-btn:focus-visible,.inline-grip:focus-visible,.badge:focus-visible,.sel-pill:focus-visible{outline:2px solid var(--accent);outline-offset:2px}@media(prefers-reduced-motion:reduce){.pulse-ring{animation:none!important}*{transition:none!important}}" +
  ".hit-shape{pointer-events:stroke;cursor:pointer}" +
  ".hit-move{pointer-events:all;cursor:move}" +
  ".hit-move-stroke{pointer-events:stroke;cursor:move}" +
  ".hit-fill{pointer-events:all;cursor:pointer}" +
  ".handle{pointer-events:all;fill:var(--text-on-fill);stroke:var(--accent);stroke-width:1.5;cursor:nwse-resize}" +
  ".handle.nesw{cursor:nesw-resize}" +
  ".handle.move{cursor:move}" +
  ".sel-pill{position:fixed;display:none;align-items:center;gap:6px;height:var(--control-height-row);padding:0 14px;border:0;border-radius:var(--radius-pill);background:var(--text-primary);color:var(--text-on-fill);font-size:var(--font-size-compact);font-weight:var(--font-weight-medium);line-height:1;box-shadow:0 8px 24px rgba(0,0,0,0.22);cursor:pointer;pointer-events:auto;user-select:none;-webkit-user-select:none;transform:translate(-50%,-100%);z-index:10}" +
  ".sel-pill:hover{background:var(--accent)}" +
  ".pin-preview{position:fixed;display:none;flex-direction:column;gap:5px;width:248px;max-width:260px;padding:10px 12px;border-radius:var(--radius-control);background:var(--surface);color:var(--text-primary);box-shadow:var(--shadow-floating);pointer-events:none;user-select:none;-webkit-user-select:none;z-index:12;transform:translate(-50%,-100%);margin-top:-12px}" +
  ".pin-preview-head{display:flex;align-items:center;gap:6px;font-size:var(--font-size-compact);line-height:var(--line-height-compact);color:var(--text-secondary)}" +
  ".pin-preview-num{display:inline-flex;align-items:center;justify-content:center;min-width:19px;height:19px;padding:0 5px;border-radius:var(--radius-pill);color:var(--text-on-fill);font-size:var(--font-size-pin);font-weight:var(--font-weight-bold);line-height:1;font-variant-numeric:tabular-nums;flex:none}" +
  ".pin-preview-name{font-weight:var(--font-weight-medium);color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
  ".pin-preview-meta{margin-left:auto;font-size:var(--font-size-pin);color:var(--text-secondary);flex:none}" +
  ".pin-preview-body{font-size:var(--font-size-caption);line-height:var(--line-height-caption);color:var(--text-primary);word-break:break-word;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}" +
  ":host([data-cropping]) :is(.svg > :not([data-draft]),.handle,.badge:not([data-draft]),.pulse){display:none}" +
  ".shot-picker{position:fixed;inset:0;overflow:hidden;pointer-events:auto;z-index:24;cursor:crosshair;touch-action:none;user-select:none}" +
  ".shot-picker.reselect{background:var(--reading-scrim)}" +
  ".shot-picker.drawing .shot-region span{display:none}" +
  ".shot-region{position:absolute;outline:2px solid var(--accent);box-shadow:0 0 0 150vmax var(--reading-scrim);cursor:move}" +
  ".shot-region span{position:absolute;width:18px;height:18px;transform:translate(-50%,-50%);display:grid;place-items:center}" +
  ".shot-region span::before{content:'';width:8px;height:8px;border-radius:var(--radius-circle);border:2px solid var(--accent);background:var(--surface)}" +
  ".shot-bar{position:absolute;display:flex;align-items:center;padding:4px;gap:6px;border-radius:var(--radius-pill);background:var(--surface);box-shadow:var(--shadow-floating);cursor:default;user-select:none;-webkit-user-select:none}" +
  ".shot-bar span{font-size:var(--font-size-compact);color:var(--text-secondary);font-variant-numeric:tabular-nums;white-space:nowrap;padding-inline:6px}" +
  ".shot-bar [hidden],.shot-preview[hidden]{display:none}" +
  ".shot-preview{position:relative;display:block;cursor:pointer;border:0;padding:0;border-radius:var(--radius-inline);background:var(--surface-sunken);overflow:hidden}" +
  ".shot-preview img{display:block;width:100%;height:84px;object-fit:contain;-webkit-user-drag:none}" +
  ".shot-preview:is(:hover,:focus-visible)::after{content:'放大';position:absolute;right:6px;bottom:6px;color:var(--text-primary);background:var(--surface);border-radius:var(--radius-pill);box-shadow:var(--shadow-floating);font-size:var(--font-size-compact);line-height:var(--line-height-compact);padding:4px 8px}" +
  ".shot-large{position:fixed;inset:0;margin:auto;border:0;border-radius:var(--radius-panel);background:var(--surface);padding:16px;pointer-events:auto;text-align:right;overscroll-behavior:none}.shot-large::backdrop{background:rgba(15,23,42,.28)}.shot-large img{display:block;max-width:82vw;max-height:72vh;margin-bottom:12px}.inline-btn[hidden]{display:none}" +
  ".shot-preview:focus-visible{outline:2px solid var(--accent);outline-offset:2px}" +
  ".inline-composer{position:absolute;display:none;flex-direction:column;gap:8px;width:var(--review-composer-width);min-width:var(--review-composer-min-width);padding:8px;border-radius:var(--radius-panel);background:var(--surface);color:var(--text-primary);box-shadow:var(--shadow-floating);pointer-events:auto;z-index:15}" +
  ".inline-composer[data-folded]{padding:0;min-width:0;border-radius:var(--radius-pill)}.inline-composer[data-folded]>:not(.inline-resume){display:none}.inline-composer .inline-resume{width:auto;padding:0 12px;background:var(--surface);color:var(--accent-text);user-select:none;-webkit-user-select:none}.inline-resume:hover{background:var(--control-bg)}" +
  ".inline-field{position:relative;min-width:0}" +
  ".inline-grip{display:grid;place-items:end;position:absolute;bottom:1px;right:1px;width:24px;height:24px;padding:0 4px 4px 0;cursor:nwse-resize;border:none;background:transparent;color:var(--text-secondary);touch-action:none;border-radius:var(--radius-inline)}" +
  ".inline-grip:hover,.inline-grip:focus-visible{color:var(--accent)}" +
  ".inline-ta{display:block;width:100%;min-height:calc(2 * var(--line-height-body) + 18px);padding:8px 24px 8px 10px;border:1px solid var(--border-control);border-radius:var(--radius-inline);background:var(--surface-sunken);color:var(--text-primary);font-family:inherit;font-size:var(--font-size-body);line-height:var(--line-height-body);resize:none;outline:none;transition:border-color 150ms ease,background-color 150ms ease}" +
  ".inline-ta:focus{border-color:var(--accent);background:var(--surface)}" +
  ".inline-ta[aria-invalid=true]{border-color:var(--danger-text)}" +
  ".inline-ta::placeholder{color:var(--text-secondary)}" +
  ".inline-err{flex:1;min-width:0;min-height:var(--line-height-compact);margin:0;white-space:normal;overflow-wrap:anywhere;font-size:var(--font-size-compact);line-height:var(--line-height-compact);color:var(--danger-text)}" +
  ".inline-foot{display:flex;align-items:center;justify-content:flex-end;gap:8px;white-space:nowrap}" +
  ".inline-btn{display:inline-flex;align-items:center;justify-content:center;height:var(--control-height-compact);width:var(--control-width-short);padding:0;flex:none;border:0;border-radius:var(--radius-pill);font-family:inherit;font-size:var(--font-size-compact);font-weight:var(--font-weight-medium);line-height:1;cursor:pointer;user-select:none;-webkit-user-select:none;transition:background-color 150ms ease,color 150ms ease}" +
  ".inline-btn-cancel{background:var(--control-bg);color:var(--text-primary)}" +
  ".inline-btn-cancel:hover:not(:disabled){background:var(--control-hover)}" +
  ".inline-btn-save{background:var(--accent);color:var(--surface)}" +
  ".inline-btn-save:hover:not(:disabled){background:var(--accent-hover)}" +
  ".inline-btn-save:disabled{background:var(--control-bg);color:var(--text-disabled);cursor:not-allowed}" +
  ".inline-btn-cancel:disabled{opacity:var(--disabled-opacity);cursor:not-allowed}" +
  "@keyframes reviewPulse{0%{transform:translate(-50%,-50%) scale(.75);opacity:.9}100%{transform:translate(-50%,-50%) scale(2.2);opacity:0}}" +
  ".pulse-ring{position:absolute;width:34px;height:34px;border-radius:var(--radius-pill);border:3px solid var(--accent);pointer-events:none;animation:reviewPulse .95s ease-out 2}";
