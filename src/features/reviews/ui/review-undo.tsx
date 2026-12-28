import { toast } from "sonner";

const UNDO_MS = 5000;

// 撤销按钮与延迟提交使用同一个时钟。悬停与焦点独立判断，避免鼠标离开时误结束键盘操作。
export function showReviewUndo(
  message: string,
  undo: () => void,
  expire?: () => void,
) {
  let remaining = UNDO_MS;
  let started = 0;
  let timer: number | undefined;
  let done = false;
  function finish(action?: () => void) {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    toast.dismiss(id);
    action?.();
  }
  function bind(label: HTMLSpanElement | null) {
    if (!label) return;
    const node = label.closest<HTMLElement>("[data-sonner-toast]") ?? label;
    function update() {
      if (done) return;
      if (node.matches(":hover, :focus-within") || document.hidden) {
        if (timer === undefined) return;
        remaining -= performance.now() - started;
        window.clearTimeout(timer);
        timer = undefined;
      } else if (timer === undefined) {
        started = performance.now();
        timer = window.setTimeout(() => finish(expire), remaining);
      }
    }
    const events = ["pointerenter", "pointerleave", "focusin", "focusout"];
    for (const name of events) node.addEventListener(name, update);
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      for (const name of events) node.removeEventListener(name, update);
      document.removeEventListener("visibilitychange", update);
    };
  }
  const id = toast(<span ref={bind}>{message}</span>, {
    duration: Infinity,
    dismissible: false,
    onDismiss: () => finish(expire),
    action: { label: "撤销", onClick: () => finish(undo) },
  });
  return () => finish();
}
