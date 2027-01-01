"use client";

import { useShareClock } from "./use-share-clock";
import {
  MAX_BOARD_TITLE_LENGTH,
  MAX_SHARES_PER_REPORT,
} from "./share-settings";
import { toast } from "sonner";
import { ShareLinkMenu } from "./share-link-menu";
import { ShareListViewport } from "./share-list-viewport";
import { availability, expiryLabel } from "./share-expiry";
import { useEffect, useRef, useState } from "react";
import { CopyPillButton } from "@/shared/ui/copy-feedback-button";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";
import { Modal } from "@/shared/ui/modal/modal";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import { SegmentedControl } from "@/shared/ui/segmented-control";
import { SelectMenu } from "@/shared/ui/select-menu";
import { SharePasscodeControl } from "@/features/sharing/share-passcode-control";
import { ShareListPlaceholder } from "@/features/sharing/share-list-placeholder";
import { SHARE_EXPIRY_OPTIONS } from "@/features/sharing/share-expiry";
import type { ShareExpiryDays } from "@/features/sharing/share-expiry";
import { shareClipboardText } from "@/features/sharing/share-copy";

import { SharePurpose, useShareNotes } from "./share-purpose";
import { submitJson } from "@/shared/json-mutation";
import {
  createShareBoard, rotateShareToken, isShare, isBoard, type ShareView, type BoardView,
} from "./share-client";

function useShareList<T>(slug: string, kind: "shares" | "boards", valid: (row: unknown) => row is T) {
  const [rows, setRows] = useState<T[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const owner = new AbortController();
    const signal = AbortSignal.any([owner.signal, AbortSignal.timeout(30_000)]);
    void fetch("/api/reports/" + slug + "/" + kind, { signal })
      .then(async (res) => {
        const data: unknown = (await res.json())?.[kind];
        signal.throwIfAborted();
        if (!res.ok || !Array.isArray(data) || !data.every(valid))
          throw new Error("Share list unavailable");
        setRows(data);
        setState("ready");
      })
      .catch(() => {
        if (!owner.signal.aborted) setState("failed");
      });
    return () => owner.abort();
  }, [slug, kind, valid, attempt]);
  function retry() {
    setState("loading");
    setAttempt((current) => current + 1);
  }
  return { rows, setRows, loading: state === "loading", failed: state === "failed", retry };
}

function statusOf(s: ShareView, now: number): { label: string; cls: string } {
  const label = availability(s, now);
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
  const {
    rows: shares, setRows: setShares, loading, failed: linksFailed, retry: retryLinks,
  } = useShareList(slug, "shares", isShare);
  const notes = useShareNotes();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [passwordProtected, setPasswordProtected] = useState(false);
  const [days, setDays] = useState<ShareExpiryDays>(0);
  const [rotatingId, setRotatingId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const {
    rows: boards, setRows: setBoards, loading: boardsLoading, failed: boardsFailed, retry: retryBoards,
  } = useShareList(slug, "boards", isBoard);
  const now = useShareClock(
    [...shares, ...boards].map((entry) => entry.expiresAt),
  );
  const [boardName, setBoardName] = useState("");
  const [boardPasswordProtected, setBoardPasswordProtected] = useState(false);
  const [boardError, setBoardError] = useState("");
  const [creatingBoard, setCreatingBoard] = useState(false);
  const [changingBoardId, setChangingBoardId] = useState<string | null>(null);
  // 列表滚动容器：创建新链接后回到顶部，确保置顶的新链接可见
  const listRef = useRef<HTMLDivElement>(null);
  // 达到上限：按钮禁用，提示行显示中性说明（非红色错误）
  const limitReached = shares.length >= MAX_SHARES_PER_REPORT;

  function retry(reload: () => void) {
    return (
      <ShareListPlaceholder>
        加载失败
        <button
          className="ml-2 btn-action type-control-sm"
          onClick={reload}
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
      const result = await submitJson("/api/reports/" + slug + "/shares", "POST", {
        passwordProtected,
        expiresInDays: days,
      });
      const share = result.data.share;
      if (!result.ok || !isShare(share)) {
        setError(result.error ?? "创建失败，请重试");
        return;
      }
      setPasswordProtected(false);
      setDays(0);
      setShares((prev) => [share, ...prev]);
      if (listRef.current) listRef.current.scrollTop = 0;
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
      const { token, error } = await rotateShareToken("shares", id);
      if (token === undefined) {
        setError(error);
        return;
      }
      toast.success("链接已更换");
      setShares((current) =>
        current.map((share) =>
          share.id === id ? { ...share, token } : share,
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
      const result = await submitJson("/api/shares/" + id, "DELETE");
      if (result.ok) setShares((prev) => prev.filter((s) => s.id !== id));
      else setError(result.error ?? "撤销失败，请重试");
    } catch {
      setError("网络异常，请重试");
    } finally {
      setRevokingId(null);
    }
  }

  const canCreateBoard =
    !boardsFailed && !boardsLoading && !!boardName.trim() && !creatingBoard;
  async function createBoard() {
    if (!canCreateBoard) return;
    const name = boardName.trim();
    setCreatingBoard(true);
    setBoardError("");
    try {
      const result = await createShareBoard({
        title: name,
        passwordProtected: boardPasswordProtected,
        reportSlug: slug,
      });
      if (!result.board) {
        setBoardError(result.error);
        return;
      }
      setBoardName("");
      setBoardPasswordProtected(false);
      setBoards((current) => [{ ...result.board, included: true }, ...current]);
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
    try {
      const result = await submitJson(
        "/api/reports/" + slug + "/boards/" + board.id, next ? "PUT" : "DELETE",
      );
      if (!result.ok) {
        setBoardError(result.error ?? "更新失败，请重试");
        return;
      }
      setBoards((current) =>
        current.map((item) => item.id === board.id ? { ...item, included: next } : item),
      );
    } catch {
      setBoardError("网络异常，请重试");
    } finally {
      setChangingBoardId(null);
    }
  }

  const links = (
    <div className="flex h-[366px] flex-col gap-5 max-sm:h-[444px]">
      {/* 创建区 */}
      <div className="shrink-0 rounded-[var(--radius-control)] bg-[var(--surface-sunken)] p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
              disabled={loading || linksFailed || creating || limitReached}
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
                ? `已达 ${MAX_SHARES_PER_REPORT} 条上限，请先撤销旧链接`
                : "")}
          </p>
          <button
            type="button"
            onClick={create}
            disabled={loading || linksFailed || creating || limitReached}
            className="btn-primary"
          >
            <StableButtonLabel
              active={creating ? "创建中…" : "生成链接"}
              states={["生成链接", "创建中…"]}
            />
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
            retry(retryLinks)
          ) : loading ? (
            <ShareListPlaceholder>加载中…</ShareListPlaceholder>
          ) : shares.length === 0 ? (
            <ShareListPlaceholder>暂无链接</ShareListPlaceholder>
          ) : (
            <ul className="space-y-2 pb-5">
              {shares.map((s) => {
                const st = statusOf(s, now);
                const active = st.label === "生效中";
                return (
                  <li
                    key={s.id}
                    className="flex min-h-[50px] flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5"
                  >
                    <span
                      className={`rounded-full px-2.5 py-0.5 type-badge ${st.cls}`}
                    >
                      {st.label}
                    </span>
                    <SharePurpose inDialog editor={notes.editorFor(s)} />
                    {s.expiresAt && (
                      <time
                        dateTime={s.expiresAt}
                        className="type-caption tabular-nums text-[var(--text-secondary)]"
                      >
                        {expiryLabel(s.expiresAt, false, now)}
                      </time>
                    )}
                    <span className="ml-auto flex items-center gap-2">
                      <CopyPillButton
                        text={() =>
                          shareClipboardText(
                            `${location.origin}/share/${s.token}${position ? "?at=" + encodeURIComponent(position) : ""}`,
                            s.passcode,
                          )
                        }
                        label="复制链接"
                        disabled={
                          !active || rotatingId === s.id || revokingId === s.id
                        }
                        onCopyError={() => setError("复制失败，请重试")}
                        className="btn-pill-sm"
                      />
                      <ShareLinkMenu
                        busy={!!rotatingId || !!revokingId}
                        previewHref={
                          active
                            ? `/share/${s.token}?preview=1${position ? `&at=${encodeURIComponent(position)}` : ""}`
                            : undefined
                        }
                        onRotate={active ? () => void rotate(s.id) : undefined}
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
  );

  const boardsPanel = (
    <div className="flex h-[366px] flex-col gap-5 max-sm:h-[444px]">
      <div className="shrink-0 rounded-[var(--radius-control)] bg-[var(--surface-sunken)] p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
              readOnly={creatingBoard}
              onChange={(event) => {
                setBoardName(event.target.value);
                setBoardError("");
              }}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.nativeEvent.isComposing &&
                  !event.repeat
                )
                  void createBoard();
              }}
              maxLength={MAX_BOARD_TITLE_LENGTH}
              placeholder="课题组周会"
              aria-invalid={Boolean(boardError)}
              className={`input input-row ${boardError ? "input-error" : ""}`}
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
            disabled={!canCreateBoard}
            className="btn-primary"
          >
            <StableButtonLabel
              active={creatingBoard ? "创建中…" : "新建并加入"}
              states={["新建并加入", "创建中…"]}
            />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <p className="mb-2 type-label text-[var(--text-primary)]">
          已有面板 {boards.length > 0 && `（${boards.length}）`}
        </p>
        <ShareListViewport className="min-h-0 flex-1">
          {boardsFailed ? (
            retry(retryBoards)
          ) : boardsLoading ? (
            <ShareListPlaceholder>加载中…</ShareListPlaceholder>
          ) : boards.length === 0 ? (
            <ShareListPlaceholder>暂无面板</ShareListPlaceholder>
          ) : (
            <ul className="space-y-2 pb-5">
              {boards.map((board) => {
                const status = availability(board, now);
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
                    className="flex min-h-[50px] flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5"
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
                    <span className="ml-auto flex items-center gap-2">
                      <CopyPillButton
                        text={() =>
                          shareClipboardText(
                            `${location.origin}/board/${board.token}`,
                            board.passcode,
                          )
                        }
                        label="复制链接"
                        disabled={status !== "生效中"}
                        onCopyError={() => setBoardError("复制失败，请重试")}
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
                          board.included ? "btn-pill-sm-danger" : "btn-pill-sm"
                        }
                      >
                        <StableButtonLabel
                          active={
                            changingBoardId === board.id
                              ? "更新中…"
                              : board.included
                                ? "移出面板"
                                : "加入面板"
                          }
                          states={["移出面板", "加入面板", "更新中…"]}
                        />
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
  );

  return (
    <Modal
      open
      onClose={onClose}
      dirty={
        shares.some(notes.dirty) ||
        !!boardName.trim() ||
        boardPasswordProtected ||
        passwordProtected ||
        days !== 0
      }
      busy={
        notes.busy ||
        creating ||
        creatingBoard ||
        !!rotatingId ||
        !!revokingId ||
        !!changingBoardId
      }
      bodyClassName="security-modal-body-flush"
      title={position ? "分享当前位置" : `分享 · ${title}`}
    >
      {position ? (
        links
      ) : (
        <SegmentedControl
          ariaLabel="分享方式"
          value={tab}
          onChange={setTab}
          className="mb-5"
          indicatorTestId="share-tab-indicator"
          options={[
            { value: "boards", label: "分享面板", disabled: notes.busy },
            { value: "links", label: "分享链接" },
          ]}
          tabs={{ panels: { boards: boardsPanel, links } }}
        />
      )}
    </Modal>
  );
}
