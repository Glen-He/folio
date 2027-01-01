"use client";

import { Dialog } from "@base-ui/react/dialog";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { bindScrollBoundary } from "../scroll-boundary";
import { IconClose } from "../icons";

/** 由弹窗管理焦点、模态隔离和关闭事件。业务只决定请求期间和有草稿时能否关闭。 */
export function Modal({
  open,
  onClose,
  title,
  busy = false,
  dirty = false,
  alert = false,
  wide = false,
  lockHeight = false,
  bodyClassName = "",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  /** 有请求 / 自动验证正在执行时传 true，禁止关闭，避免状态混乱 */
  busy?: boolean;
  /** 存在关闭后会丢失的填写内容时传 true，关闭前先确认 */
  dirty?: boolean;
  /** 需要明确回应的操作确认，避免点到背景后误关。 */
  alert?: boolean;
  /** 宽内容（如 PDF 阅读器）使用的大号布局 */
  wide?: boolean;
  /** 多步骤向导锁定外壳高度，避免步骤切换时弹框上下跳动；普通动态内容弹窗默认随内容自适应 */
  lockHeight?: boolean;
  /** 多步骤内容可预留统一高度，后续变化只在 body 内部滚动 */
  bodyClassName?: string;
  children: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const Root = alert ? AlertDialog.Root : Dialog.Root;
  const [confirming, setConfirming] = useState(false);
  const resume = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  // 键盘避让：手机软键盘弹出时 layout viewport 不缩小（iOS 行为），
  // fixed 弹窗会被键盘盖住。用 visualViewport 把容器约束到真实可见区，
  // 配合 items-center 让表单（含获取验证码按钮）始终居中于键盘上方。
  const [visibleRect, setVisibleRect] = useState<{
    top: number;
    height: number;
  } | null>(null);
  const attachPopup = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      rootRef.current = node;
      if (lockHeight) node.style.height = `${node.offsetHeight}px`;
      const body = node.querySelector<HTMLElement>(".security-modal-body")!;
      const heading = node.querySelector<HTMLElement>(".security-modal-title")!;
      const release = bindScrollBoundary(node, (target) =>
        target instanceof Node &&
        heading.contains(target) &&
        heading.scrollHeight > heading.clientHeight
          ? heading
          : body,
      );
      return () => {
        rootRef.current = null;
        release();
      };
    },
    [lockHeight],
  );

  // 同步 visualViewport（键盘弹出 / 地址栏收起都会改变可见区）。
  // 桌面上 top=0、height=视口高，与 inset-0 等价，无副作用。
  useEffect(() => {
    if (!open) return;
    const vv = window.visualViewport;
    if (!vv) return;

    const apply = () => {
      const top = vv.offsetTop;
      const height = vv.height;
      setVisibleRect((prev) =>
        prev?.top === top && prev.height === height ? prev : { top, height },
      );
    };

    apply();
    vv.addEventListener("resize", apply);
    vv.addEventListener("scroll", apply);
    return () => {
      vv.removeEventListener("resize", apply);
      vv.removeEventListener("scroll", apply);
    };
  }, [open]);

  // 可见区提交后只处理当前输入控件，关闭弹窗或切换焦点不会遗留滚动任务。
  useLayoutEffect(() => {
    if (!open || !visibleRect) return;
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active.matches("input, textarea, [contenteditable]") &&
      rootRef.current?.contains(active)
    ) {
      active.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [open, visibleRect]);

  function closeNow() {
    setConfirming(false);
    onClose();
  }

  function requestClose() {
    if (busy) return;
    if (confirming) setConfirming(false);
    else if (dirty) confirmDiscard();
    else closeNow();
  }

  function confirmDiscard() {
    const active = document.activeElement;
    returnTo.current =
      active instanceof HTMLElement && rootRef.current?.contains(active)
        ? active
        : rootRef.current;
    setConfirming(true);
  }

  useLayoutEffect(() => {
    if (!open) {
      returnTo.current = null;
      return;
    }
    if (confirming) resume.current?.focus();
    else if (returnTo.current) {
      const target = returnTo.current;
      returnTo.current = null;
      (target.isConnected ? target : rootRef.current)?.focus({
        preventScroll: true,
      });
    }
  }, [open, confirming]);

  return (
    <Root
      open={open}
      onOpenChange={(next, details) => {
        if (next) return;
        if (busy || dirty || confirming) details.cancel();
        requestClose();
      }}
    >
      <Dialog.Portal
        className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center"
        style={
          visibleRect
            ? { top: visibleRect.top, height: visibleRect.height }
            : undefined
        }
      >
        <Dialog.Backdrop className="security-modal-overlay animate-fade-in absolute inset-0" />
        <Dialog.Popup
          ref={attachPopup}
          initialFocus={rootRef}
          className={`security-modal ${wide ? "security-modal-wide" : ""} animate-fade-up relative z-10 outline-none`}
        >
          <header className="security-modal-header">
            <Dialog.Title className="security-modal-title">
              {title}
            </Dialog.Title>
            <Dialog.Close
              disabled={busy}
              aria-label="关闭"
              className="btn-panel-nav"
            >
              <IconClose className="size-4" />
            </Dialog.Close>
          </header>
          <div className={`security-modal-body ${bodyClassName}`}>
            <div
              hidden={confirming}
              className={confirming ? undefined : "contents"}
            >
              {children}
            </div>
            {confirming && (
              <div className="animate-step">
                <p className="type-subtitle text-[var(--text-primary)]">
                  放弃本次修改？
                </p>
                <p className="mt-1.5 type-body text-[var(--text-secondary)]">
                  当前填写的内容不会保存。
                </p>
                <div className="modal-actions">
                  <button
                    type="button"
                    ref={resume}
                    onClick={() => setConfirming(false)}
                    className="btn-secondary"
                  >
                    继续修改
                  </button>
                  <button
                    type="button"
                    onClick={closeNow}
                    className="btn-danger-soft"
                  >
                    放弃
                  </button>
                </div>
              </div>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Root>
  );
}
