import type { ReviewIframeEvent } from "@/features/report-protocol/review-event";
import type { LayerState } from "@/features/report-protocol/overlay-sync";
import { openCropPicker } from "./crop-picker";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import { compressShot, localShot } from "./thumbnail";

import type {
  ReviewDrawTool,
  PresentationRect as Bounds,
} from "@/features/report-protocol/report-review-protocol";
import { docRectOf, isOwnNode, scrollX, scrollY } from "./document-geometry";
import { find3DmolViewerForNode } from "./camera";
import { svgEl, resolvePalette } from "./shape-renderer";
import { resolveContainer } from "./anchors";
import { shapeDocAnchorPoint } from "./shape-transform";

export function createInlineComposer(
  root: ShadowRoot,
  svgLayer: SVGSVGElement,
  state: LayerState,
  emit: (event: ReviewIframeEvent) => void,
  scheduleRender: () => void,
  hideControls: () => void,
) {
  let visibleArea: { left: number; width: number } | null = null;
  let inlineFolded = false;
  let inlineOpen = false,
    inlineSize: { width: number; height: number } | null = null,
    inlineDrag: { id: number; x: number; y: number; width: number; height: number } | null = null,
    inlineAbove = false;
  let shotBounds: Bounds | null,
    shotBusy = false;
  let shotPicker: { signature: string; close: (restore: boolean) => void; tool: ReviewDrawTool } | null =
    null;
  function beginShot() {
    const anchor = state.draftAnchor;
    const initialBounds = shotBounds;
    if (
      shotPicker ||
      shotBusy ||
      state.submittingDraft ||
      !initialBounds ||
      anchor?.anchorType !== "annotation_shape"
    )
      return;

    const close = openCropPicker(
      root,
      initialBounds,
      state.floatingDrawer ? visibleArea : null,
      (restore) => {
        shotPicker = null;
        if (restore) {
          scheduleRender();
          requestAnimationFrame(() => {
            if (!shotPicker && inlineBox.isConnected) inlineTa.focus({ preventScroll: true });
          });
        }
      },
      (region) => void attachShot(null, region),
    );
    if (!close) {
      inlineErrorEl.textContent = "窗口过小，请放大后重试";
      return;
    }
    shotPicker = { signature: JSON.stringify(anchor), close, tool: state.tool };
    inlineBox.style.display = "none";
    hideControls();
  }
  function drawMarks(svg: SVGElement) {
    const marks = svgLayer.querySelector("[data-draft]");
    if (marks) {
      const g = marks.cloneNode(true) as Element;
      g.querySelectorAll(".handle").forEach(function (el) {
        el.remove();
      });
      svg.appendChild(g);
    }
    if (state.draftAnchor?.anchorType !== "annotation_shape") return;
    const payload = state.draftAnchor.anchorPayload,
      target = resolveContainer(payload.container, false);
    if (target)
      payload.shapes.forEach(function (shape) {
        if (shape.kind !== "pin") return;
        const pt = shapeDocAnchorPoint(shape, docRectOf(target.el));
        svg.appendChild(
          svgEl("circle", {
            cx: pt.x,
            cy: pt.y,
            r: 7,
            fill: resolvePalette(payload.color).stroke,
            stroke: "#fff",
            "stroke-width": 2,
          }),
        );
      });
  }
  async function attachShot(
    file?: File | null,
    region?: { x: number; y: number; w: number; h: number },
  ) {
    const anchor = state.draftAnchor;
    if (shotBusy || !anchor || anchor.anchorType !== "annotation_shape") return;
    const signature = JSON.stringify(anchor);
    shotBusy = true;
    inlineErrorEl.textContent = "";
    scheduleRender();
    try {
      let result;
      if (file) {
        if (file.size > 16777216) throw Error("Attachment too large");
        const bitmap = await createImageBitmap(file);
        try {
          result = compressShot(bitmap, bitmap.width, bitmap.height);
        } finally {
          bitmap.close();
        }
      } else if (region) {
        result = await localShot(region, {
          isOwnNode,
          docRectOf,
          find3DmolViewerForNode,
          svgEl,
          drawMarks,
        });
      }
      if (!state.enabled || !state.canAnnotate || signature !== JSON.stringify(state.draftAnchor))
        return;
      const next = structuredClone(anchor);
      if (result) next.anchorPayload.thumbnail = result;
      else delete next.anchorPayload.thumbnail;
      emit({ type: "update-draft-anchor", anchor: next });
    } catch {
      inlineErrorEl.textContent = file ? "图片无法读取" : "截图失败，请直接粘贴图片";
      inlineTa.focus({ preventScroll: true });
    } finally {
      shotBusy = false;
      scheduleRender();
    }
  }

  const inlineBox = document.createElement("div");
  inlineBox.className = "inline-composer";
  inlineBox.addEventListener("pointerdown", function (e) {
    e.stopPropagation();
  });
  inlineBox.addEventListener("mousedown", function (e) {
    e.stopPropagation();
  });
  const field = document.createElement("div");
  field.className = "inline-field";
  const inlineTa = document.createElement("textarea");
  Object.entries(NO_AUTOFILL_INPUT_PROPS).forEach(function (pair) {
    inlineTa.setAttribute(pair[0], pair[1]);
  });
  // 浮卡内只允许输入区滚动，避免长文本到达边界后移动汇报或触发横向平移。
  inlineBox.addEventListener(
    "wheel",
    function (e) {
      if (e.ctrlKey || e.metaKey) return;
      e.stopPropagation();
      const max = inlineTa.scrollHeight - inlineTa.clientHeight;
      if (
        e.target !== inlineTa ||
        e.shiftKey ||
        !e.deltaY ||
        max <= 0 ||
        (e.deltaY < 0 ? inlineTa.scrollTop <= 0 : inlineTa.scrollTop >= max - 0.5)
      )
        e.preventDefault();
    },
    { passive: false },
  );
  inlineTa.rows = 2;
  inlineTa.className = "inline-ta";
  inlineTa.maxLength = 2000;
  inlineTa.placeholder = "输入批注…";
  inlineTa.setAttribute("aria-label", "输入批注内容");
  inlineTa.setAttribute("aria-describedby", "inline-error");
  inlineTa.addEventListener("input", function () {
    state.draftBody = inlineTa.value;
    inlineErrorEl.textContent = "";
    inlineTa.removeAttribute("aria-invalid");
    scheduleRender();
    emit({ type: "draft-body-change", body: inlineTa.value });
  });
  inlineTa.addEventListener("keydown", function (e) {
    if (e.isComposing) return;
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      triggerInlineSubmit();
      return;
    }
  });
  const inlineResume = document.createElement("button");
  inlineResume.type = "button";
  inlineResume.className = "inline-btn inline-resume";
  inlineResume.textContent = "继续批注";
  inlineResume.hidden = true;
  inlineResume.onclick = function () {
    inlineFolded = false;
    inlineOpen = false;
    scheduleRender();
  };
  inlineBox.appendChild(inlineResume);
  inlineBox.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || e.isComposing || state.submittingDraft || shotBusy || inlineFolded) return;
    e.preventDefault();
    e.stopPropagation();
    if (
      !inlineTa.value.trim() &&
      !(
        state.draftAnchor?.anchorType === "annotation_shape" && state.draftAnchor.anchorPayload.thumbnail
      )
    ) {
      emit({ type: "cancel-draft" });
      return;
    }
    inlineFolded = true;
    scheduleRender();
    requestAnimationFrame(function () {
      if (inlineFolded) inlineResume.focus({ preventScroll: true });
    });
  });
  const inlineErrorEl = document.createElement("p");
  inlineErrorEl.id = "inline-error";
  inlineErrorEl.className = "inline-err";
  inlineErrorEl.setAttribute("role", "alert");
  const inlineFoot = document.createElement("div");
  inlineFoot.className = "inline-foot";
  const inlineCancelBtn = document.createElement("button");
  inlineCancelBtn.type = "button";
  inlineCancelBtn.className = "inline-btn inline-btn-cancel";
  inlineCancelBtn.textContent = "取消";
  inlineCancelBtn.addEventListener("click", function (e) {
    if (!e.isTrusted || state.submittingDraft) return;
    emit({ type: "cancel-draft" });
  });
  const inlineSaveBtn = document.createElement("button");
  inlineSaveBtn.type = "button";
  inlineSaveBtn.className = "inline-btn inline-btn-save";
  inlineSaveBtn.textContent = "保存";
  inlineSaveBtn.addEventListener("click", function (e) {
    if (!e.isTrusted || state.submittingDraft) return;
    triggerInlineSubmit();
  });
  const shotButton = document.createElement("button");
  shotButton.type = "button";
  shotButton.className = "inline-btn inline-btn-cancel";
  shotButton.addEventListener("click", function (e) {
    if (!e.isTrusted) return;
    if (
      state.draftAnchor?.anchorType === "annotation_shape" &&
      state.draftAnchor.anchorPayload.thumbnail
    )
      attachShot();
    else beginShot();
  });
  const shotPreview = document.createElement("button");
  shotPreview.type = "button";
  shotPreview.hidden = true;
  shotPreview.className = "shot-preview";
  shotPreview.setAttribute("aria-label", "放大截图预览");
  const thumbnail = new Image();
  thumbnail.alt = "截图预览";
  thumbnail.draggable = false;
  shotPreview.appendChild(thumbnail);
  const retake = shotButton.cloneNode(false) as HTMLButtonElement;
  retake.textContent = "重截";
  retake.setAttribute("aria-label", "重新截图");
  retake.addEventListener("click", function (e) {
    if (e.isTrusted) beginShot();
  });
  inlineFoot.appendChild(retake);
  shotPreview.addEventListener("click", function (e) {
    if (!e.isTrusted || !thumbnail.src) return;
    const dialog = document.createElement("dialog");
    dialog.className = "shot-large";
    dialog.setAttribute("aria-label", "截图预览");
    const close = document.createElement("button");
    close.textContent = "关闭";
    close.className = "inline-btn inline-btn-cancel";
    const full = new Image();
    full.src = thumbnail.src;
    full.alt = "局部截图大图";
    dialog.append(full, close);
    dialog.onclick = function (ev) {
      if (ev.target === dialog || ev.target === close) dialog.close();
    };
    dialog.onclose = function () {
      dialog.remove();
      shotPreview.focus({ preventScroll: true });
    };
    dialog.addEventListener("keydown", function (ev) {
      ev.stopPropagation();
    });
    root.appendChild(dialog);
    dialog.showModal();
  });
  inlineTa.addEventListener("paste", function (e) {
    const file = e.clipboardData && e.clipboardData.files[0];
    if (!file || !file.type.startsWith("image/") || state.draftAnchor?.anchorType !== "annotation_shape")
      return;
    e.preventDefault();
    attachShot(file);
  });
  inlineFoot.appendChild(shotButton);
  inlineFoot.appendChild(inlineErrorEl);
  inlineFoot.appendChild(inlineCancelBtn);
  inlineFoot.appendChild(inlineSaveBtn);
  const inlineGrip = createInlineGrip();
  field.appendChild(inlineTa);
  field.appendChild(inlineGrip);
  inlineBox.appendChild(field);
  inlineBox.appendChild(shotPreview);
  inlineBox.appendChild(inlineFoot);
  root.appendChild(inlineBox);

  // 手动尺寸只在当前草稿生效。指针捕获让拖出把手后仍可连续调节。
  function createInlineGrip() {
    const grip = document.createElement("button");
    grip.type = "button";
    grip.className = "inline-grip";
    grip.setAttribute("aria-label", "调整批注框大小。使用方向键调整，按回车键或双击恢复自动尺寸");
    const icon = svgEl("svg", { viewBox: "0 0 24 24", width: 14, height: 14, "aria-hidden": "true" });
    icon.appendChild(
      svgEl("path", {
        d: "M5 19 19 5M13 19l6-6",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 2,
        "stroke-linecap": "round",
      }),
    );
    grip.appendChild(icon);
    grip.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || !e.isPrimary) return;
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      inlineDrag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        width: inlineBox.offsetWidth,
        height: inlineTa.offsetHeight,
      };
    });
    grip.addEventListener("pointermove", function (e) {
      if (!inlineDrag || inlineDrag.id !== e.pointerId) return;
      inlineSize = {
        width: inlineDrag.width + e.clientX - inlineDrag.x,
        height: inlineDrag.height + e.clientY - inlineDrag.y,
      };
      scheduleRender();
    });
    grip.addEventListener("lostpointercapture", function () {
      inlineDrag = null;
    });
    grip.addEventListener("keydown", function (e) {
      const dx = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      const dy = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      if (!dx && !dy) return;
      e.preventDefault();
      e.stopPropagation();
      inlineSize = { width: inlineBox.offsetWidth + dx * 16, height: inlineTa.offsetHeight + dy * 16 };
      scheduleRender();
    });
    grip.addEventListener("click", function (e) {
      if (e.detail === 0 || e.detail === 2) {
        inlineSize = null;
        scheduleRender();
      }
    });
    return grip;
  }

  function triggerInlineSubmit() {
    if (shotPicker || shotBusy || state.submittingDraft || !state.draftAnchor) return;
    const latest = inlineTa ? String(inlineTa.value || "") : String(state.draftBody || "");
    state.draftBody = latest;
    const trimmed = latest.trim();
    if (state.draftAnchor.anchorType === "text_quote" && trimmed.length === 0) {
      inlineTa.setAttribute("aria-invalid", "true");
      inlineErrorEl.textContent = "请输入批注内容";
      inlineTa.focus({ preventScroll: true });
      return;
    }
    emit({ type: "submit-draft", body: latest });
  }

  function updateInlineComposer(bounds: Bounds | null, docW: number, docH: number, editing: boolean) {
    if (!inlineBox || !inlineTa) return;
    const shouldShow = Boolean(
      state.enabled &&
      state.canAnnotate &&
      bounds &&
      !editing &&
      state.draftAnchor &&
      (state.draftAnchor.anchorType === "annotation_shape" ||
        state.draftAnchor.anchorType === "text_quote"),
    );
    if (shotPicker) {
      if (
        shouldShow &&
        state.tool === shotPicker.tool &&
        shotPicker.signature === JSON.stringify(state.draftAnchor)
      )
        return;
      shotPicker.close(false);
    }
    if (!shouldShow || !state.draftAnchor || !bounds) {
      inlineBox.style.display = "none";
      if (!state.draftAnchor) {
        inlineOpen = false;
        inlineFolded = false;
        thumbnail.removeAttribute("src");
        inlineSize = null;
        inlineDrag = null;
        inlineTa.removeAttribute("aria-invalid");
        inlineErrorEl.textContent = "";
      }
      return;
    }
    if (root.activeElement !== inlineTa && inlineTa.value !== state.draftBody) {
      inlineTa.value = state.draftBody || "";
    }
    inlineTa.disabled =
      inlineGrip.disabled =
      inlineCancelBtn.disabled =
      inlineSaveBtn.disabled =
        Boolean(state.submittingDraft);
    shotBounds = bounds;
    shotButton.style.display = state.draftAnchor.anchorType === "annotation_shape" ? "" : "none";
    const url =
      state.draftAnchor.anchorType === "annotation_shape"
        ? state.draftAnchor.anchorPayload.thumbnail
        : undefined;
    const attached = !!url;
    retake.hidden = shotPreview.hidden = !attached;
    retake.disabled = shotBusy || !!state.submittingDraft;
    if (attached && thumbnail.getAttribute("src") !== url) thumbnail.src = url;
    shotButton.textContent = shotBusy ? "生成中" : attached ? "移除" : "截图";
    shotButton.setAttribute("aria-label", attached ? "移除局部截图" : "附上局部截图");
    shotPreview.disabled =
      inlineSaveBtn.disabled =
      shotButton.disabled =
        shotBusy || Boolean(state.submittingDraft);
    inlineSaveBtn.textContent = state.submittingDraft ? "保存中" : "保存";

    // 先按可见正文限宽，再按实际换行测高。右侧留出收折把手的位置。
    const floating = state.floatingDrawer && visibleArea;
    const minLeft = scrollX() + (floating ? floating.left : 0) + 16;
    const edge = scrollX() + (floating ? floating.left + floating.width : window.innerWidth);
    const right = Math.min(docW, edge) - (floating || state.drawerCollapsed ? 32 : 16);
    const available = Math.max(0, right - minLeft);
    inlineBox.style.maxWidth = "min(" + available + "px,var(--review-composer-max-width))";
    inlineBox.toggleAttribute("data-folded", inlineFolded);
    inlineResume.hidden = !inlineFolded;
    inlineBox.style.width = inlineFolded
      ? "auto"
      : inlineSize
        ? Math.max(0, inlineSize.width) + "px"
        : "";
    inlineBox.style.display = "flex";
    const boxW = inlineBox.offsetWidth;
    if (floating && boxW > available) {
      inlineBox.style.display = "none";
      return;
    }
    const left = Math.max(minLeft, Math.min(right - boxW, bounds.left));
    const minTop = scrollY() + 8;
    const bottom =
      Math.min(docH, scrollY() + window.innerHeight) - (window.innerWidth <= 500 ? 124 : 80);
    const below = bounds.bottom + 12;
    const above = bounds.top - 12;
    const scroll = inlineTa.scrollTop;
    inlineTa.style.height = "auto";
    const base = inlineTa.offsetHeight;
    const frameHeight = inlineBox.offsetHeight - base;
    const border = base - inlineTa.clientHeight;
    const natural = inlineTa.scrollHeight + border;
    // 打开时决定朝向。编辑中只在碰到视口边缘时平移，避免增行时整块翻转。
    if (!inlineOpen)
      inlineAbove = below + base + frameHeight > bottom && above - minTop > bottom - below;
    const limit = Math.max(base, bottom - minTop - frameHeight);
    const autoLimit = base + 8 * parseFloat(getComputedStyle(inlineTa).lineHeight);
    const desired = Math.max(inlineSize ? inlineSize.height : 0, Math.min(autoLimit, natural));
    inlineTa.style.height = Math.max(base, Math.min(desired, limit)) + "px";
    if (inlineTa.scrollHeight > inlineTa.clientHeight) {
      inlineTa.scrollTop =
        inlineTa.selectionEnd === inlineTa.value.length ? inlineTa.scrollHeight : scroll;
    }
    const boxH = inlineBox.offsetHeight;
    let top = inlineAbove ? above - boxH : below;
    if (bounds.bottom >= minTop && bounds.top <= bottom) {
      top = Math.max(minTop, Math.min(top, bottom - boxH));
    }
    inlineBox.style.left = left.toFixed(1) + "px";
    inlineBox.style.top = Math.max(16, Math.min(top, docH - boxH - 16)).toFixed(1) + "px";
    if (!inlineOpen) {
      inlineOpen = true;
      window.requestAnimationFrame(function () {
        if (!inlineFolded && inlineTa && inlineBox.style.display === "flex") {
          try {
            inlineTa.focus({ preventScroll: true });
          } catch {}
        }
      });
    }
  }

  function setVisibleArea(cmd: { left: number; width: number }) {
    if (shotPicker && visibleArea && (visibleArea.left !== cmd.left || visibleArea.width !== cmd.width))
      shotPicker.close(true);
    visibleArea = { left: cmd.left, width: cmd.width };
    if (state.draftAnchor) scheduleRender();
  }
  return {
    updateInlineComposer,
    setVisibleArea,
    contains: (node: Element) => inlineBox.contains(node),
    dispose: () => shotPicker?.close(false),
  };
}
