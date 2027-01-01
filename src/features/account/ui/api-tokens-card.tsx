"use client";

import { submitJson } from "@/shared/json-mutation";
import { accountNetworkError } from "../account-client";

import { API_TOKEN_PREFIX } from "@/features/account/api-token-format";
import { useState } from "react";
import Link from "next/link";
import { CopyIconButton } from "@/shared/ui/copy-feedback-button";
import { IconEye, IconEyeOff } from "@/shared/ui/icons";
import { Modal } from "@/shared/ui/modal/modal";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";
import type { ApiTokenInfo } from "@/features/account/api-tokens";

// API 令牌设置行 + 管理弹窗：列表层直接提供掩码摘要与一键复制，
// 完整查看、更换、撤销与使用说明在自适应高度弹窗内完成。
export function ApiTokensCard({
  isGuest,
  initialToken,
  initialError = "",
}: {
  isGuest: boolean;
  initialToken: ApiTokenInfo | null;
  initialError?: string;
}) {
  const [token, setToken] = useState<ApiTokenInfo | null>(initialToken);
  const [open, setOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);

  async function mutate(method: "POST" | "PATCH") {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/account/tokens", { method, signal: AbortSignal.timeout(30_000) });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "操作失败，请重试");
        return;
      }
      if (typeof data?.token?.id !== "string" || typeof data.token.token !== "string") {
        setError("操作失败，请重试");
        return;
      }
      setToken(data.token);
      setRevealed(true);
    } catch {
      setError(accountNetworkError);
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke() {
    if (busy || !token) return;
    setBusy(true);
    setError("");
    try {
      const result = await submitJson("/api/account/tokens", "DELETE");
      if (!result.ok) {
        setError(result.error ?? "撤销失败，请重试");
        return;
      }
      setToken(null);
      setRevealed(false);
      setConfirmRevoke(false);
    } catch {
      setError(accountNetworkError);
    } finally {
      setBusy(false);
    }
  }

  function closeModal() {
    if (busy) return;
    setOpen(false);
    setConfirmRevoke(false);
    setRevealed(false);
    setError(initialError);
  }

  const shortMask = API_TOKEN_PREFIX + "•".repeat(8);
  const modalMask = API_TOKEN_PREFIX + "•".repeat(20);

  return (
    <>
      <div className="settings-row">
        <div className="settings-row-copy">
          <h3 className="settings-row-title">API 令牌</h3>
          <div className="settings-row-desc">
            {token ? (
              <>
                <code className="truncate font-mono">
                  {token.token ? shortMask : "无法显示"}
                </code>
                {token.token && (
                  <CopyIconButton
                    key={token.token}
                    inline
                    className="-my-0.5"
                    text={token.token}
                    label="复制 API 令牌"
                    copiedLabel="令牌已复制"
                  />
                )}
              </>
            ) : (
              <span>未创建</span>
            )}
          </div>
        </div>
        <div className="settings-row-control">
          <button
            type="button"
            disabled={isGuest}
            onClick={() => {
              setConfirmRevoke(false);
              setOpen(true);
            }}
            className="btn-pill"
          >
            {token ? "管理" : "创建"}
          </button>
        </div>
      </div>

      <Modal
        open={open}
        onClose={closeModal}
        title={confirmRevoke ? "撤销 API 令牌？" : "API 令牌"}
        busy={busy}
      >
        {confirmRevoke ? (
          <div className="animate-step">
            <p className="type-body text-[var(--text-secondary)]">
              撤销后当前令牌立即失效，使用该令牌的脚本或接口将无法通过认证，之后可随时重新创建。
            </p>
            <p
              role="alert"
              className="mt-2 min-h-[var(--line-height-caption)] type-caption text-[var(--danger-text)]"
            >
              {error || null}
            </p>
            <div className="modal-actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setConfirmRevoke(false);
                  setError("");
                }}
                className="btn-secondary"
              >
                返回
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRevoke()}
                className="btn-danger"
              >
                <StableButtonLabel
                  active={busy ? "撤销中…" : "确认撤销"}
                  states={["确认撤销", "撤销中…"]}
                />
              </button>
            </div>
          </div>
        ) : (
          <div className="animate-step">
            {token ? (
              <>
                <div className="flex items-center gap-1 rounded-[var(--radius-control)] bg-[var(--surface-sunken)] px-4 py-3.5">
                  <code className="min-w-0 flex-1 truncate font-mono type-code text-[var(--text-primary)]">
                    {token.token
                      ? revealed
                        ? token.token
                        : modalMask
                      : "令牌无法显示"}
                  </code>
                  {token.token && (
                    <>
                      <button
                        type="button"
                        aria-label={revealed ? "隐藏令牌" : "显示令牌"}
                        onClick={() => setRevealed((v) => !v)}
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-inline)] text-[var(--icon-muted)] transition-colors hover:bg-[var(--control-sunken)] hover:text-[var(--accent)]"
                      >
                        {revealed ? (
                          <IconEyeOff className="h-[15px] w-[15px]" />
                        ) : (
                          <IconEye className="h-[15px] w-[15px]" />
                        )}
                      </button>
                      <CopyIconButton
                        key={token.token}
                        inline
                        text={token.token}
                        label="复制令牌"
                        copiedLabel="令牌已复制"
                        className="h-7 w-7 hover:bg-[var(--control-sunken)]"
                        onCopyError={() => setError("复制失败，请稍后重试")}
                      />
                    </>
                  )}
                </div>
                <p className="mt-3 type-caption text-[var(--text-secondary)]">
                  更换或撤销后旧令牌立即失效。
                </p>
              </>
            ) : (
              <p className="type-body text-[var(--text-secondary)]">
                通过 API 上传或更新汇报
              </p>
            )}

            <p
              role="alert"
              className="mt-2 min-h-[var(--line-height-caption)] type-caption text-[var(--danger-text)]"
            >
              {error || null}
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <Link
                href="/account/api-usage"
                className="btn-action"
                onClick={closeModal}
              >
                API 使用说明
              </Link>
              <div className="action-pair">
                {token ? (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setError("");
                        setConfirmRevoke(true);
                      }}
                      className="btn-danger-soft"
                    >
                      撤销
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void mutate("PATCH")}
                      className="btn-primary"
                    >
                      <StableButtonLabel
                        active={busy ? "处理中…" : "更换令牌"}
                        states={["更换令牌", "处理中…"]}
                      />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={isGuest || busy}
                    onClick={() => void mutate("POST")}
                    className="btn-primary"
                  >
                    <StableButtonLabel
                      active={busy ? "创建中…" : "新建令牌"}
                      states={["新建令牌", "创建中…"]}
                    />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
