"use client";

import { toast } from "sonner";
import { ShareLinkMenu } from "./share-link-menu";
import { ShareListViewport } from "./share-list-viewport";
import { availability, expiryLabel } from "./share-expiry";
import { useCallback, useEffect, useRef, useState } from "react";
import { CopyPillButton } from "@/shared/ui/copy-feedback-button";
import { Modal } from "@/shared/ui/modal/modal";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import { SelectMenu } from "@/shared/ui/select-menu";
import { SharePasscodeControl } from "@/features/sharing/share-passcode-control";
import { ShareListPlaceholder } from "@/features/sharing/share-list-placeholder";
import { SHARE_EXPIRY_OPTIONS } from "@/features/sharing/share-expiry";
import type { ShareExpiryDays } from "@/features/sharing/share-expiry";
import { shareClipboardText } from "@/features/sharing/share-copy";

// 分享链接视图模型
import { SharePurpose } from "./share-purpose";
interface ShareView {
  note?: string;
  id: string;
  token: string;
  passcode: string | null;
  expiresAt: string | null;
  disabled: boolean;
}

interface BoardView {
  expiresAt: string | null;
  id: string;
  token: string;
  title: string;
  hasPassword: boolean;
  passcode: string | null;
  disabled: boolean;
  included: boolean;
}

function statusOf(s: ShareView): { label: string; cls: string } {
  const label = availability(s);
  if (label !== "生效中")
    return {
      label,
      cls: "bg-[var(--control-bg)] text-[var(--text-secondary)]",
    };
  return {
    label: "生效中",
    cls: "bg-[var(--success-soft)] text-[var(--success-text)]",
  };
}

// 单报告分享链接上限：撤销（物理删除）后可释放名额重新创建
const MAX_SHARES = 5;

// 单报告分享管理弹窗：创建链接（可选密码/有效期）+ 链接列表（复制/撤销）
export function ShareModal({
  open,
  onClose,
  slug,
  title,
  position,
}: {
  open: boolean;
  onClose: () => void;
  slug: string;
  title: string;
  position?: string;
}) {
  if (!open) return null;
  return (
    <ShareDialog
      position={position}
      onClose={onClose}
      slug={slug}
      title={title}
    />
  );
}

function ShareDialog({
  onClose,
  slug,
  title,
  position,
}: {
  onClose: () => void;
  slug: string;
  title: string;
  position?: string;
}) {
  const [tab, setTab] = useState<"boards" | "links">(
    position ? "links" : "boards",
  );
  const [shares, setShares] = useState<ShareView[]>([]);
  // 切换标签或进入放弃确认时，备注编辑器会卸载，草稿随弹窗保留。
  const [notes, setNotes] = useState<Record<string, string | undefined>>({});
  const [savingNotes, setSavingNotes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [passwordProtected, setPasswordProtected] = useState(false);
  const [days, setDays] = useState<ShareExpiryDays>(0);
  const [rotatingId, setRotatingId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [boards, setBoards] = useState<BoardView[]>([]);
  const [boardsLoading, setBoardsLoading] = useState(true);
  const [boardName, setBoardName] = useState("");
  const [boardPasswordProtected, setBoardPasswordProtected] = useState(false);
  const [boardError, setBoardError] = useState("");
  const [creatingBoard, setCreatingBoard] = useState(false);
  const [changingBoardId, setChangingBoardId] = useState<string | null>(null);
  // 列表滚动容器：创建新链接后回到顶部，确保置顶的新链接可见
  const listRef = useRef<HTMLDivElement>(null);
  // 达到上限：按钮禁用，提示行显示中性说明（非红色错误）
  const limitReached = shares.length >= MAX_SHARES;

  const [linksFailed, setLinksFailed] = useState(false);
  const [boardsFailed, setBoardsFailed] = useState(false);
  const load = useCallback(
    (kind: "boards" | "shares", signal?: AbortSignal) => {
      const board = kind === "boards";
      return fetch("/api/reports/" + slug + "/" + kind, { signal })
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok || !Array.isArray(data?.[kind]))
            throw new Error("Share list unavailable");
          if (signal?.aborted) return;
          if (board) setBoards(data.boards);
          else setShares(data.shares);
        })
        .catch(() => {
          if (signal?.aborted) return;
          if (board) setBoardsFailed(true);
          else setLinksFailed(true);
        })
        .finally(() => {
          if (signal?.aborted) return;
          if (board) setBoardsLoading(false);
          else setLoading(false);
        });
    },
    [slug],
  );
  useEffect(() => {
    const controller = new AbortController();
    void load("shares", controller.signal);
    void load("boards", controller.signal);
    return () => controller.abort();
  }, [load]);
  function reload(kind: "boards" | "shares") {
    if (kind === "shares") {
      setLoading(true);
      setLinksFailed(false);
    } else {
      setBoardsLoading(true);
      setBoardsFailed(false);
    }
    return load(kind);
  }
  const refresh = () => reload("shares");
  function retry(kind: "boards" | "shares") {
    return (
      <ShareListPlaceholder>
        加载失败
        <button
          className="ml-2 text-[var(--accent-text)]"
          onClick={() => void reload(kind)}
        >
          重试
        </button>
      </ShareListPlaceholder>
    );
  }
  async function create() {
    if (creating) return;
    setCreating(true);
    setError("");
    try {
      const res = await fetch(`/api/reports/${slug}/shares`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passwordProtected,
          expiresInDays: days,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "创建失败，请重试");
        return;
      }
      setPasswordProtected(false);
      setDays(0);
      // 乐观更新：直接把新链接前插（置顶），不走 refresh ——
      // refresh 会把列表闪成“加载中”再变回来，正是弹窗内跳动的根源
      if (data?.share) {
        setShares((prev) => [data.share as ShareView, ...prev]);
        if (listRef.current) listRef.current.scrollTop = 0;
      } else {
        await refresh();
      }
    } catch {
      setError("网络异常，请重试");
    } finally {
      setCreating(false);
    }
  }

  async function rotate(id: string) {
    if (rotatingId || revokingId) return;
    setRotatingId(id);
    setError("");
    try {
      const response = await fetch(`/api/shares/${id}/rotate-token`, {
        method: "POST",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.token) {
        setError(data?.error ?? "更换失败，请重试");
        return;
      }
      toast.success("链接已更换");
      setShares((current) =>
        current.map((share) =>
          share.id === id ? { ...share, token: data.token } : share,
        ),
      );
    } catch {
      setError("更换失败，请重试");
    } finally {
      setRotatingId(null);
    }
  }

  async function revoke(id: string) {
    if (revokingId || rotatingId) return;
    setRevokingId(id);
    setError("");
    try {
      const res = await fetch(`/api/shares/${id}`, { method: "DELETE" });
      // 同样乐观更新：本地直接移除，不闪“加载中”
      if (res.ok) setShares((prev) => prev.filter((s) => s.id !== id));
      else {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? "撤销失败，请重试");
        await refresh();
      }
    } catch {
      setError("网络异常，请重试");
    } finally {
      setRevokingId(null);
    }
  }

  async function createBoard() {
    const name = boardName.trim();
    if (!name || creatingBoard) return;
    setCreatingBoard(true);
    setBoardError("");
    try {
      const response = await fetch("/api/share-boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: name,
          passwordProtected: boardPasswordProtected,
          reportSlug: slug,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setBoardError(data?.error ?? "创建失败，请重试");
        return;
      }
      setBoardName("");
      setBoardPasswordProtected(false);
      setBoards((current) => [{ ...data.board, included: true }, ...current]);
    } catch {
      setBoardError("网络异常，请重试");
    } finally {
      setCreatingBoard(false);
    }
  }

  async function toggleBoard(board: BoardView) {
    if (changingBoardId) return;
    setChangingBoardId(board.id);
    setBoardError("");
    const next = !board.included;
    setBoards((current) =>
      current.map((item) =>
        item.id === board.id ? { ...item, included: next } : item,
      ),
    );
    try {
      const response = await fetch(`/api/reports/${slug}/boards/${board.id}`, {
        method: next ? "PUT" : "DELETE",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setBoards((current) =>
          current.map((item) =>
            item.id === board.id ? { ...item, included: board.included } : item,
          ),
        );
        setBoardError(data?.error ?? "更新失败，请重试");
      }
    } catch {
      setBoards((current) =>
        current.map((item) =>
          item.id === board.id ? { ...item, included: board.included } : item,
        ),
      );
      setBoardError("网络异常，请重试");
    } finally {
      setChangingBoardId(null);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      dirty={
        shares.some(
          ({ id, note }) =>
            notes[id] !== undefined && notes[id]?.trim() !== (note ?? ""),
        ) ||
        !!boardName.trim() ||
        boardPasswordProtected ||
        passwordProtected ||
        days !== 0
      }
      busy={
        savingNotes > 0 ||
        creating ||
        creatingBoard ||
        !!rotatingId ||
        !!revokingId ||
        !!changingBoardId
      }
      title={position ? "分享当前位置" : `分享 · ${title}`}
    >
      {!position && (
        <div
          role="tablist"
          aria-label="分享方式"
          className="relative mb-5 grid h-[36px] grid-cols-2 rounded-full bg-[var(--control-bg)] p-[3px]"
        >
          <span
            aria-hidden
            data-testid="share-tab-indicator"
            className="absolute bottom-[3px] left-[3px] top-[3px] rounded-full bg-[var(--surface)]"
            style={{
              width: "calc((100% - 6px) / 2)",
              transform:
                tab === "boards" ? "translateX(0)" : "translateX(100%)",
              transition: "transform 300ms cubic-bezier(0.4, 0, 0.2, 1)",
              boxShadow:
                "0 1px 3px rgba(0, 0, 0, 0.1), 0 1px 2px rgba(0, 0, 0, 0.05)",
            }}
          />
          <button
            type="button"
            role="tab"
            id="share-tab-boards"
            aria-selected={tab === "boards"}
            aria-controls="share-panel-boards"
            disabled={savingNotes > 0}
            onClick={() => setTab("boards")}
            className={`relative z-10 h-[30px] rounded-full type-control transition-colors ${
              tab === "boards"
                ? "font-semibold! text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            分享面板
          </button>
          <button
            type="button"
            role="tab"
            id="share-tab-links"
            aria-selected={tab === "links"}
            aria-controls="share-panel-links"
            onClick={() => setTab("links")}
            className={`relative z-10 h-[30px] rounded-full type-control transition-colors ${
              tab === "links"
                ? "font-semibold! text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            分享链接
          </button>
        </div>
      )}

      {/* 两个面板共用固定内容高度；切换时外层弹窗尺寸不变，列表只在内部滚动。 */}
      <div className="h-[304px] max-sm:h-[384px]">
        {tab === "boards" ? (
          <div
            id="share-panel-boards"
            role="tabpanel"
            aria-labelledby="share-tab-boards"
            className="flex h-full flex-col gap-5"
          >
            <div className="shrink-0 rounded-[var(--radius-md)] bg-[var(--surface-sunken)] p-4">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="new-share-board-name"
                    className="mb-1 block type-label text-[var(--text-secondary)]"
                  >
                    面板名称
                  </label>
                  <input
                    id="new-share-board-name"
                    type="text"
                    {...NO_AUTOFILL_INPUT_PROPS}
                    value={boardName}
                    onChange={(event) => {
                      setBoardName(event.target.value);
                      setBoardError("");
                    }}
                    onKeyDown={(event) =>
                      event.key === "Enter" && void createBoard()
                    }
                    maxLength={40}
                    placeholder="课题组周会"
                    className="h-[var(--field-height-row)] w-full rounded-[var(--radius-md)] border border-[var(--border-control)] bg-[var(--surface)] px-3 type-input text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--accent)]"
                  />
                </div>
                <SharePasscodeControl
                  enabled={boardPasswordProtected}
                  onChange={(enabled) => {
                    setBoardPasswordProtected(enabled);
                    setBoardError("");
                  }}
                  disabled={creatingBoard}
                  labelClassName="mb-1 block type-label text-[var(--text-secondary)]"
                />
              </div>
              <div className="mt-3 flex items-center justify-between gap-3">
                <p role="alert" className="field-message min-w-0">
                  {boardError}
                </p>
                <button
                  type="button"
                  onClick={createBoard}
                  disabled={
                    boardsFailed ||
                    boardsLoading ||
                    !boardName.trim() ||
                    creatingBoard
                  }
                  className="btn-primary"
                >
                  {creatingBoard ? "创建中…" : "新建并加入"}
                </button>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col">
              <p className="mb-2 type-label text-[var(--text-primary)]">
                已有面板 {boards.length > 0 && `（${boards.length}）`}
              </p>
              <ShareListViewport className="min-h-0 flex-1">
                {boardsFailed ? (
                  retry("boards")
                ) : boardsLoading ? (
                  <ShareListPlaceholder>加载中…</ShareListPlaceholder>
                ) : boards.length === 0 ? (
                  <ShareListPlaceholder>暂无面板</ShareListPlaceholder>
                ) : (
                  <ul className="space-y-2">
                    {boards.map((board) => {
                      const status = availability(board);
                      const boardStatus =
                        status !== "生效中"
                          ? {
                              label: status,
                              cls: "bg-[var(--control-bg)] text-[var(--text-secondary)]",
                            }
                          : board.included
                            ? {
                                label: "已加入",
                                cls: "bg-[var(--success-soft)] text-[var(--success-text)]",
                              }
                            : {
                                label: "未加入",
                                cls: "bg-[var(--control-bg)] text-[var(--text-secondary)]",
                              };
                      return (
                        <li
                          key={board.id}
                          className="flex min-h-[50px] flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5"
                        >
                          <span
                            className={`rounded-full px-2.5 py-0.5 type-badge ${boardStatus.cls}`}
                          >
                            {boardStatus.label}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate type-label text-[var(--text-primary)]">
                              {board.title}
                            </span>
                          </span>
                          <span className="ml-auto flex items-center gap-1.5">
                            <CopyPillButton
                              text={() =>
                                shareClipboardText(
                                  `${location.origin}/board/${board.token}`,
                                  board.passcode,
                                )
                              }
                              label="复制链接"
                              disabled={status !== "生效中"}
                              onCopyError={() =>
                                setBoardError("复制失败，请重试")
                              }
                              className="btn-pill-sm"
                            />
                            <button
                              type="button"
                              onClick={() => toggleBoard(board)}
                              disabled={
                                (!board.included && status !== "生效中") ||
                                changingBoardId === board.id
                              }
                              className={
                                board.included
                                  ? "btn-pill-sm-danger"
                                  : "btn-pill-sm"
                              }
                            >
                              {changingBoardId === board.id
                                ? "更新中…"
                                : board.included
                                  ? "移出面板"
                                  : "加入面板"}
                            </button>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </ShareListViewport>
            </div>
          </div>
        ) : (
          <div
            id="share-panel-links"
            role={position ? undefined : "tabpanel"}
            aria-labelledby={position ? undefined : "share-tab-links"}
            className="flex h-full flex-col gap-5"
          >
            {/* 创建区 */}
            <div className="shrink-0 rounded-[var(--radius-md)] bg-[var(--surface-sunken)] p-4">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="share-link-expiry"
                    className="mb-1 block type-label text-[var(--text-secondary)]"
                  >
                    有效期
                  </label>
                  <SelectMenu
                    id="share-link-expiry"
                    value={days}
                    onChange={setDays}
                    disabled={
                      loading || linksFailed || creating || limitReached
                    }
                    options={SHARE_EXPIRY_OPTIONS}
                  />
                </div>
                <SharePasscodeControl
                  enabled={passwordProtected}
                  onChange={(enabled) => {
                    setPasswordProtected(enabled);
                    setError("");
                  }}
                  disabled={loading || linksFailed || creating || limitReached}
                  labelClassName="mb-1 block type-label text-[var(--text-secondary)]"
                />
              </div>
              <div className="mt-3 flex items-center justify-between gap-3">
                <p
                  role="alert"
                  className={`min-w-0 type-caption ${error ? "text-[var(--danger-text)]" : "text-[var(--text-secondary)]"}`}
                >
                  {error ||
                    (limitReached
                      ? `已达 ${MAX_SHARES} 条上限，请先撤销旧链接`
                      : "")}
                </p>
                <button
                  type="button"
                  onClick={create}
                  disabled={loading || linksFailed || creating || limitReached}
                  className="btn-primary"
                >
                  {creating ? "创建中…" : "生成链接"}
                </button>
              </div>
            </div>

            {/* 列表占用固定面板的剩余空间；内容增加时仅列表内部滚动，
            不改变弹窗尺寸。隐藏原生滚动条，滚轮、触控板和触摸滑动仍可用。 */}
            <div className="flex min-h-0 flex-1 flex-col">
              <p className="mb-2 type-label text-[var(--text-primary)]">
                已有链接 {shares.length > 0 && `（${shares.length}）`}
              </p>
              <ShareListViewport listRef={listRef} className="min-h-0 flex-1">
                {linksFailed ? (
                  retry("shares")
                ) : loading ? (
                  <ShareListPlaceholder>加载中…</ShareListPlaceholder>
                ) : shares.length === 0 ? (
                  <ShareListPlaceholder>暂无链接</ShareListPlaceholder>
                ) : (
                  <ul className="space-y-2">
                    {shares.map((s) => {
                      const st = statusOf(s);
                      const active = st.label === "生效中";
                      return (
                        <li
                          key={s.id}
                          className="flex min-h-[50px] flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5"
                        >
                          <span
                            className={`rounded-full px-2.5 py-0.5 type-badge ${st.cls}`}
                          >
                            {st.label}
                          </span>
                          <SharePurpose
                            id={s.id}
                            token={s.token}
                            note={s.note}
                            editor={{
                              draft: notes[s.id],
                              change: (draft) =>
                                setNotes((current) => ({
                                  ...current,
                                  [s.id]: draft,
                                })),
                              saving: (busy) =>
                                setSavingNotes((n) => n + (busy ? 1 : -1)),
                              saved: (note) =>
                                setShares((current) =>
                                  current.map((item) =>
                                    item.id === s.id ? { ...item, note } : item,
                                  ),
                                ),
                            }}
                            active={active}
                            position={position}
                          />
                          {s.expiresAt && (
                            <time
                              dateTime={s.expiresAt}
                              className="type-caption tabular-nums text-[var(--text-secondary)]"
                            >
                              {expiryLabel(s.expiresAt)}
                            </time>
                          )}
                          <span className="ml-auto flex items-center gap-1.5">
                            <CopyPillButton
                              text={() =>
                                shareClipboardText(
                                  `${location.origin}/share/${s.token}${position ? "?at=" + encodeURIComponent(position) : ""}`,
                                  s.passcode,
                                )
                              }
                              label="复制链接"
                              disabled={
                                !active ||
                                rotatingId === s.id ||
                                revokingId === s.id
                              }
                              onCopyError={() => setError("复制失败，请重试")}
                              className="btn-pill-sm"
                            />
                            <ShareLinkMenu
                              busy={!!rotatingId || !!revokingId}
                              onRotate={
                                active ? () => void rotate(s.id) : undefined
                              }
                              onRevoke={() => void revoke(s.id)}
                            />
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </ShareListViewport>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
