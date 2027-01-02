import type { PresentationRect } from "@/features/report-protocol/report-review-protocol";
import { scrollX, scrollY } from "./document-geometry";
type Crop = { l: number; r: number; t: number; b: number };

export function openCropPicker(
  root: ShadowRoot,
  initialBounds: PresentationRect,
  pane: { left: number; width: number } | null,
  onClose: (restore: boolean) => void,
  onCrop: (region: { x: number; y: number; w: number; h: number }) => void,
) {
  let closed = false;
  const left = Math.max(0, Math.ceil(pane ? pane.left : 0));
  const right = Math.min(innerWidth, Math.floor(pane ? pane.left + pane.width : innerWidth));
  const scrollLeft = scrollX(),
    scrollTop = scrollY();
  const floor = innerHeight,
    min = 32;
  if (right - left < 190 || floor < 120) return null;
  function limit(n: number, a: number, b: number) {
    return Math.max(a, Math.min(b, Math.round(n)));
  }
  // 首截、重截与重选都从空选区开始。确认时才换算为文档坐标。
  let rect: Crop | null = null,
    drag: { id: number; x: number; y: number; base: Crop | null; mode: string } | null = null;
  const picker = document.createElement("div");
  picker.className = "shot-picker";
  picker.tabIndex = -1;
  picker.setAttribute("aria-description", "拖动框选，或按方向键从标注处开始选择。按 Esc 取消。");
  picker.setAttribute("role", "dialog");
  picker.setAttribute("aria-label", "选择截图区域");
  const box = document.createElement("div");
  box.className = "shot-region";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "截图选区");
  box.setAttribute(
    "aria-description",
    "拖动可移动选区，拖动边角可调整大小，在外侧拖动可重新框选。也可用方向键移动、按住 Shift 调整大小，按回车键确认。",
  );
  box.tabIndex = 0;
  picker.appendChild(box);
  for (const side of ["nw", "n", "ne", "e", "se", "s", "sw", "w"]) {
    const handle = document.createElement("span");
    handle.dataset.edge = side;
    handle.style.left = side.includes("w") ? "0" : side.includes("e") ? "100%" : "50%";
    handle.style.top = side.includes("n") ? "0" : side.includes("s") ? "100%" : "50%";
    handle.style.cursor = side + "-resize";
    box.appendChild(handle);
  }
  const bar = document.createElement("div");
  bar.className = "shot-bar";
  const size = document.createElement("span");
  bar.appendChild(size);
  function action(label: string, primary: boolean, fn: () => void) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "inline-btn " + (primary ? "inline-btn-save" : "inline-btn-cancel");
    btn.textContent = label;
    btn.addEventListener("click", function (e) {
      if (e.isTrusted) fn();
    });
    bar.appendChild(btn);
    return btn;
  }
  const reset = action("重选", false, function () {
    rect = null;
    render();
    picker.focus({ preventScroll: true });
  });
  const cancel = action("取消", false, function () {
    close(true);
  });
  const accept = action("完成", true, confirm);
  picker.appendChild(bar);
  function render() {
    box.hidden = !rect;
    picker.classList.toggle("reselect", !rect);
    picker.classList.toggle("drawing", drag?.mode === "draw");
    bar.style.visibility = drag ? "hidden" : "visible";
    size.hidden = !rect || right - left < 292;
    reset.hidden = accept.hidden = !rect;
    if (rect) {
      const width = rect.r - rect.l,
        height = rect.b - rect.t;
      Object.assign(box.style, {
        left: rect.l + "px",
        top: rect.t + "px",
        width: width + "px",
        height: height + "px",
      });
      size.textContent = width + " × " + height;
    }
    if (drag) return;
    const bottom = Math.max(8, floor - 84 - bar.offsetHeight);
    let top = bottom;
    if (rect) {
      top = rect.b + 14 <= bottom ? rect.b + 14 : rect.t - 14 - bar.offsetHeight;
      if (top < 8) top = bottom;
    }
    bar.style.left =
      limit((rect ? rect.r : right - 12) - bar.offsetWidth, left + 6, right - bar.offsetWidth - 6) +
      "px";
    bar.style.top = limit(top, 6, bottom) + "px";
  }
  function close(restore: boolean) {
    if (closed) return;
    closed = true;
    picker.remove();
    root.host.removeAttribute("data-cropping");
    window.removeEventListener("resize", abort);
    window.removeEventListener("scroll", abort);
    onClose(restore);
  }
  function abort() {
    close(true);
  }
  function confirm() {
    if (!rect || drag || closed) return;
    close(true);
    onCrop({ x: rect.l + scrollLeft, y: rect.t + scrollTop, w: rect.r - rect.l, h: rect.b - rect.t });
  }
  function adjust(base: Crop, mode: string, dx: number, dy: number) {
    if (mode === "move") {
      dx = limit(dx, left - base.l, right - base.r);
      dy = limit(dy, -base.t, floor - base.b);
      return { l: base.l + dx, r: base.r + dx, t: base.t + dy, b: base.b + dy };
    }
    return {
      l: mode.includes("w") ? limit(base.l + dx, left, base.r - min) : base.l,
      r: mode.includes("e") ? limit(base.r + dx, base.l + min, right) : base.r,
      t: mode.includes("n") ? limit(base.t + dy, 0, base.b - min) : base.t,
      b: mode.includes("s") ? limit(base.b + dy, base.t + min, floor) : base.b,
    };
  }
  picker.addEventListener("pointerdown", function (e) {
    if (
      !(e.target instanceof HTMLElement) ||
      !e.isPrimary ||
      drag ||
      e.button !== 0 ||
      bar.contains(e.target)
    )
      return;
    e.preventDefault();
    drag = {
      id: e.pointerId,
      x: limit(e.clientX, left, right),
      y: limit(e.clientY, 0, floor),
      base: rect,
      mode: e.target.dataset.edge || (e.target === box ? "move" : "draw"),
    };
    picker.setPointerCapture(e.pointerId);
    render();
  });
  function move(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return;
    const px = limit(e.clientX, left, right),
      py = limit(e.clientY, 0, floor);
    if (drag.mode === "draw") {
      if (px === drag.x || py === drag.y) {
        rect = null;
        render();
        return;
      }
      rect = {
        l: Math.min(px, drag.x),
        r: Math.max(px, drag.x),
        t: Math.min(py, drag.y),
        b: Math.max(py, drag.y),
      };
    } else if (drag.base) rect = adjust(drag.base, drag.mode, px - drag.x, py - drag.y);
    render();
  }
  picker.addEventListener("pointermove", move);
  function finish(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return;
    if (e.type === "pointerup") move(e);
    if (e.type !== "pointerup" || !rect || rect.r - rect.l < min || rect.b - rect.t < min)
      rect = drag.base;
    drag = null;
    render();
    (rect ? box : picker).focus({ preventScroll: true });
  }
  picker.addEventListener("pointerup", finish);
  picker.addEventListener("pointercancel", finish);
  picker.addEventListener("lostpointercapture", finish);
  picker.addEventListener(
    "wheel",
    function (e) {
      e.stopPropagation();
      if (!e.ctrlKey && !e.metaKey) e.preventDefault();
    },
    { passive: false },
  );
  picker.addEventListener("keydown", function (e) {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      close(true);
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const tabs = box.hidden ? [cancel] : [box, reset, cancel, accept];
      const i = tabs.findIndex((tab) => tab === root.activeElement);
      tabs[(i + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length].focus({ preventScroll: true });
      return;
    }
    if (drag || e.target !== (rect ? box : picker)) return;
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.isTrusted) confirm();
      return;
    }
    const step = e.altKey ? 10 : 1;
    const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
    const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
    if (dx || dy) {
      e.preventDefault();
      if (!rect) {
        const x = limit(
          (initialBounds.left + initialBounds.right - min) / 2 - scrollLeft,
          left,
          right - min,
        );
        const y = limit(
          (initialBounds.top + initialBounds.bottom - min) / 2 - scrollTop,
          0,
          floor - min,
        );
        rect = { l: x, t: y, r: x + min, b: y + min };
        render();
        box.focus({ preventScroll: true });
      }
      rect = adjust(rect, e.shiftKey ? "se" : "move", dx, dy);
      render();
    }
  });
  root.host.setAttribute("data-cropping", "");
  root.appendChild(picker);
  render();
  picker.focus({ preventScroll: true });
  window.addEventListener("resize", abort);
  window.addEventListener("scroll", abort);
  return close;
}
