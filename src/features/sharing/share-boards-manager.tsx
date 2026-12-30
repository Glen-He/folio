"use client";
import { LinkConfirmation } from "./share-link-menu";

import { BoardAddReports } from "./board-add-reports";
import {
  applyShareFilter,
  ShareGroup,
  type ShareFilterState,
} from "./share-filters";
import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { ManagedBoard } from "./managed-board";
import { ActionMenu } from "@/shared/ui/action-menu";
import { CopyPillButton } from "@/shared/ui/copy-feedback-button";
import { StableButtonLabel } from "@/shared/ui/stable-button-label";
import {
  IconClose,
  IconExternalLink,
  IconMoreHorizontal,
  IconPlus,
  IconSliders,
  IconTrash,
} from "@/shared/ui/icons";
import { Modal } from "@/shared/ui/modal/modal";
import { NO_AUTOFILL_INPUT_PROPS } from "@/shared/ui/no-autofill";
import { SelectMenu } from "@/shared/ui/select-menu";
import { ShareManagementEmptyState } from "@/features/sharing/share-management-empty-state";
import { SharePasscodeControl } from "@/features/sharing/share-passcode-control";
import {
  SHARE_EXPIRY_OPTIONS,
  expiryLabel,
  expiryOptions,
  availability,
  type ExpiryEdit,
  shareExpiryDate,
} from "@/features/sharing/share-expiry";
import type { ShareExpiryDays } from "@/features/sharing/share-expiry";
import { ToggleSwitch } from "@/shared/ui/toggle-switch";
import { shareClipboardText } from "@/features/sharing/share-copy";

function formatShareDate(value: string): string {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function BoardActionsMenu({
  board,
  active,
  busy,
  onSettings,
  onDelete,
}: {
  board: ManagedBoard;
  active: boolean;
  busy: boolean;
  onSettings: () => void;
  onDelete: () => void;
}) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);

  return (
    <>
      <button
        type="button"
        aria-haspopup="menu"
        aria-label={`更多面板操作（${board.title}）`}
        aria-expanded={!!anchor}
        disabled={busy}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className="grid size-[var(--control-height-row)] shrink-0 place-items-center rounded-full text-[var(--text-secondary)] transition-colors enabled:hover:bg-[var(--control-hover)] enabled:hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-[var(--disabled-opacity)]"
      >
        <IconMoreHorizontal className="size-4" />
      </button>
      {anchor && (
        <ActionMenu
          anchor={anchor}
          label="面板操作"
          close={() => setAnchor(null)}
        >
          {active ? (
            <a
              href={`/board/${board.token}`}
              target="_blank"
              rel="noopener noreferrer"
              role="menuitem"
              className="action-menu-item"
              onClick={() => setAnchor(null)}
            >
              <IconExternalLink />
              打开面板
            </a>
          ) : (
            <button
              type="button"
              role="menuitem"
              disabled
              className="action-menu-item"
            >
              <IconExternalLink />
              打开面板
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="action-menu-item"
            onClick={() => {
              setAnchor(null);
              onSettings();
            }}
          >
            <IconSliders />
            面板设置
          </button>
          <button
            type="button"
            role="menuitem"
            data-tone="danger"
            className="action-menu-item"
            onClick={() => {
              setAnchor(null);
              onDelete();
            }}
          >
            <IconTrash />
            删除面板
          </button>
        </ActionMenu>
      )}
    </>
  );
}

export function ShareBoardsManager({
  reports,
  initialBoards,
  filter,
  onResetFilter,
  onBoardCountChange,
  newOpen,
  setNewOpen,
}: {
  newOpen: boolean;
  setNewOpen: (value: boolean) => void;
  reports: { slug: string; title: string; date: string; tag: string }[];
  initialBoards: ManagedBoard[];
  filter: ShareFilterState;
  onResetFilter: () => void;
  onBoardCountChange?: (count: number) => void;
}) {
  const [adding, setAdding] = useState<ManagedBoard | null>(null);
  const [boards, setBoards] = useState(initialBoards);
  useEffect(() => {
    onBoardCountChange?.(boards.length);
  }, [boards.length, onBoardCountChange]);
  const { list: filtered, searching } = applyShareFilter(
    boards,
    filter,
    (b) => [b.title, ...b.items.map((item) => item.title)],
    availability,
    (b) => b.expiresAt,
  );

  const [newTitle, setNewTitle] = useState("");
  const [newPasswordProtected, setNewPasswordProtected] = useState(false);
  const [newExpiryDays, setNewExpiryDays] = useState<ShareExpiryDays>(0);
  const [newDisabled, setNewDisabled] = useState(false);
  const [newError, setNewError] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ManagedBoard | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPasswordProtected, setEditPasswordProtected] = useState(false);
  const [regeneratePassword, setRegeneratePassword] = useState(false);
  const [editDisabled, setEditDisabled] = useState(false);
  const [editExpiryDays, setEditExpiryDays] = useState<ExpiryEdit>(0);
  // 打开设置时的档位快照：只有用户真正改过有效期才提交，避免保存其它字段时重置到期时钟
  const [editExpiryDaysOnOpen, setEditExpiryDaysOnOpen] =
    useState<ExpiryEdit>(0);
  const [editError, setEditError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<ManagedBoard | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  async function createBoard() {
    if (!newTitle.trim() || creating) return;
    setCreating(true);
    setNewError("");
    try {
      const response = await fetch("/api/share-boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle,
          passwordProtected: newPasswordProtected,
          expiresInDays: newExpiryDays,
          disabled: newDisabled,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setNewError(data?.error ?? "创建失败，请重试");
        return;
      }
      setBoards((current) => [{ ...data.board, items: [] }, ...current]);
      onResetFilter();
      setNewTitle("");
      setNewPasswordProtected(false);
      setNewExpiryDays(0);
      setNewDisabled(false);
      setNewOpen(false);
    } catch {
      setNewError("网络异常，请重试");
    } finally {
      setCreating(false);
    }
  }

  function openSettings(board: ManagedBoard) {
    setEditing(board);
    setEditTitle(board.title);
    setEditPasswordProtected(board.hasPassword);
    setRegeneratePassword(false);
    setEditDisabled(board.disabled);
    const preset = board.expiresAt ? "keep" : 0;
    setEditExpiryDays(preset);
    setEditExpiryDaysOnOpen(preset);
    setEditError("");
  }

  async function saveSettings() {
    if (!editing || saving) return;
    setSaving(true);
    setEditError("");
    const body: Record<string, unknown> = {
      title: editTitle,
      disabled: editDisabled,
    };
    // 仅当用户改动过档位才提交有效期，避免「只改名称」顺带把到期时间重新计时
    if (editExpiryDays !== editExpiryDaysOnOpen)
      body.expiresInDays = editExpiryDays;
    if (!editPasswordProtected) body.password = null;
    else if (!editing.hasPassword || regeneratePassword)
      body.regeneratePassword = true;
    try {
      const response = await fetch(`/api/share-boards/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setEditError(data?.error ?? "保存失败，请重试");
        return;
      }
      const expiryChanged =
        editExpiryDays !== "keep" && editExpiryDays !== editExpiryDaysOnOpen;
      const nextExpiresAt = expiryChanged
        ? (shareExpiryDate(editExpiryDays)?.toISOString() ?? null)
        : undefined;
      setBoards((current) =>
        current.map((board) =>
          board.id === editing.id
            ? {
                ...board,
                title: editTitle.trim(),
                disabled: editDisabled,
                hasPassword: editPasswordProtected,
                passcode: !editPasswordProtected
                  ? null
                  : (data?.passcode ?? board.passcode),
                expiresAt:
                  nextExpiresAt === undefined ? board.expiresAt : nextExpiresAt,
              }
            : board,
        ),
      );
      setEditing(null);
    } catch {
      setEditError("网络异常，请重试");
    } finally {
      setSaving(false);
    }
  }

  const [confirmRotation, setConfirmRotation] = useState(false);

  async function rotateToken(board: ManagedBoard) {
    if (busyId) return;
    setBusyId(board.id);
    try {
      const response = await fetch(
        `/api/share-boards/${board.id}/rotate-token`,
        { method: "POST" },
      );
      const data = await response.json().catch(() => null);
      if (response.ok && data?.token) {
        setBoards((current) =>
          current.map((item) =>
            item.id === board.id ? { ...item, token: data.token } : item,
          ),
        );
        if (editing?.id === board.id)
          setEditing({ ...editing, token: data.token });
        toast.success("链接已更换");
      } else {
        setEditError(data?.error ?? "更换链接失败，请重试");
      }
    } catch {
      setEditError("网络异常，请重试");
    } finally {
      setBusyId(null);
    }
  }

  async function removeItem(board: ManagedBoard, slug: string) {
    if (busyId) return;
    setBusyId(`${board.id}:${slug}`);
    try {
      const response = await fetch(`/api/reports/${slug}/boards/${board.id}`, {
        method: "DELETE",
      });
      if (response.ok) {
        setBoards((current) =>
          current.map((item) =>
            item.id === board.id
              ? {
                  ...item,
                  itemCount: item.itemCount - 1,
                  items: item.items.filter((report) => report.slug !== slug),
                }
              : item,
          ),
        );
      } else {
        const data = await response.json().catch(() => null);
        toast.error(data?.error ?? "移除失败，请重试");
      }
    } catch {
      toast.error("网络异常，请重试");
    } finally {
      setBusyId(null);
    }
  }

  async function deleteBoard() {
    if (!deleting || busyId) return;
    setBusyId(deleting.id);
    setDeleteError("");
    try {
      const response = await fetch(`/api/share-boards/${deleting.id}`, {
        method: "DELETE",
      });
      if (response.ok) {
        setBoards((current) =>
          current.filter((board) => board.id !== deleting.id),
        );
        setDeleting(null);
      } else {
        const data = await response.json().catch(() => null);
        setDeleteError(data?.error ?? "删除失败，请重试");
      }
    } catch {
      setDeleteError("网络异常，请重试");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-label="面板列表">
      {adding && (
        <BoardAddReports
          board={adding}
          reports={reports}
          onClose={() => setAdding(null)}
          onAdded={(items) => {
            setBoards((bs) =>
              bs.map((b) =>
                b.id === adding.id
                  ? { ...b, items, itemCount: items.length }
                  : b,
              ),
            );
            setAdding(null);
          }}
        />
      )}
      {boards.length > 0 && !filtered.length ? (
        <p className="type-caption text-[var(--text-secondary)]">
          没有匹配的面板
        </p>
      ) : boards.length === 0 ? (
        <ShareManagementEmptyState
          title="还没有分享面板"
          hint="从汇报的「分享」中加入面板"
        />
      ) : (
        <div className="grid grid-cols-1 gap-5">
          {filtered.map((board) => {
            const status = availability(board);
            const active = status === "生效中";
            return (
              <article
                key={board.id}
                className="flex min-w-0 flex-col rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface)] px-[22px] py-5 shadow-[var(--shadow-card)] md:px-[30px]"
              >
                <div className="flex items-start justify-between gap-3 max-sm:flex-col max-sm:items-stretch">
                  <div className="min-w-0 flex-1">
                    <div>
                      <h3 className="mr-2 inline align-middle type-card-title [overflow-wrap:anywhere]">
                        {active ? (
                          <Link
                            href={`/board/${board.token}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="title-action"
                          >
                            {board.title}
                          </Link>
                        ) : (
                          board.title
                        )}
                      </h3>
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 align-middle type-badge ${active ? "bg-[var(--success-soft)] text-[var(--success-text)]" : "bg-[var(--control-bg)] text-[var(--text-secondary)]"}`}
                      >
                        {status}
                      </span>
                    </div>
                    <p className="mt-2 flex flex-wrap items-center gap-x-2 type-caption tabular-nums text-[var(--text-secondary)]">
                      <span>
                        {board.passcode
                          ? `提取码 ${board.passcode}`
                          : "无需提取码"}
                        {" · "}
                        <span className="whitespace-nowrap">
                          {expiryLabel(board.expiresAt)}
                        </span>
                        {" · "}
                        <span className="whitespace-nowrap">
                          {board.itemCount} 份汇报 · {board.viewCount} 次浏览
                        </span>
                      </span>
                    </p>
                  </div>
                  <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_var(--control-height-row)] items-center gap-2 sm:flex sm:items-center sm:gap-2">
                    <button
                      type="button"
                      className="btn-pill btn-pill-fluid max-sm:w-full"
                      disabled={!active}
                      aria-label={"添加汇报到 " + board.title}
                      onClick={() => setAdding(board)}
                    >
                      <IconPlus className="size-3.5" />
                      添加汇报
                    </button>
                    <CopyPillButton
                      text={() =>
                        shareClipboardText(
                          `${location.origin}/board/${board.token}`,
                          board.passcode,
                        )
                      }
                      label="复制链接"
                      disabled={!active}
                      className="btn-pill btn-pill-fluid max-sm:w-full"
                    />
                    <BoardActionsMenu
                      board={board}
                      active={active}
                      busy={busyId === board.id}
                      onSettings={() => openSettings(board)}
                      onDelete={() => {
                        setDeleteError("");
                        setDeleting(board);
                      }}
                    />
                  </div>
                </div>

                <ShareGroup searching={searching}>
                  {board.items.length === 0 ? (
                    <p className="flex h-9 items-center rounded-[var(--radius-control)] bg-[var(--surface-sunken)] px-3 type-caption text-[var(--text-secondary)]">
                      暂无汇报
                    </p>
                  ) : (
                    board.items.map((report) => (
                      <div
                        key={report.slug}
                        className="flex min-h-11 items-center gap-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/view/${report.slug}`}
                            target={
                              report.displayMode === "bare"
                                ? "_blank"
                                : undefined
                            }
                            rel={
                              report.displayMode === "bare"
                                ? "noopener noreferrer"
                                : undefined
                            }
                            className="block w-fit max-w-full break-words type-label title-action"
                          >
                            {report.title}
                          </Link>
                        </div>
                        {report.displayMode === "bare" && (
                          <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 type-badge text-[var(--accent-text)]">
                            网页
                          </span>
                        )}
                        <time
                          dateTime={report.sharedAt}
                          className="hidden sm:block shrink-0 type-caption tabular-nums text-[var(--text-secondary)]"
                        >
                          {formatShareDate(report.sharedAt)}
                        </time>
                        <button
                          type="button"
                          aria-label={`从面板移除 ${report.title}`}
                          onClick={() => removeItem(board, report.slug)}
                          disabled={busyId === `${board.id}:${report.slug}`}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--icon-muted)] transition-colors enabled:hover:bg-[var(--danger-soft)] enabled:hover:text-[var(--danger-text)] disabled:cursor-not-allowed disabled:opacity-[var(--disabled-opacity)]"
                        >
                          <IconClose className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </ShareGroup>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="新建分享面板"
        busy={creating}
        dirty={
          !!newTitle ||
          newPasswordProtected ||
          newExpiryDays !== 0 ||
          newDisabled
        }
      >
        {/* 2×2 网格：桌面两列（sm+），手机端每列约 142px 放不下「开关框 + 文字」（访问保护框
            开启态需约 188px），退化为 1×4 单列，与分享卡片的 sm:grid-cols-2 模式一致。
            间距口径与新建汇报页对齐：列间距 16px = 基本信息行（日期/展示模式）间距；
            行间距 10px = 汇报名称容器 → 日期容器的间距（说明/错误槽算在上方容器内） */}
        <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
          <div>
            <label htmlFor="new-board-title" className="mb-2 block type-label">
              面板名称
            </label>
            <input
              id="new-board-title"
              {...NO_AUTOFILL_INPUT_PROPS}
              value={newTitle}
              onChange={(event) => {
                setNewTitle(event.target.value);
                setNewError("");
              }}
              maxLength={40}
              placeholder="课题组周会"
              aria-invalid={Boolean(newError)}
              className={`input input-row ${newError ? "input-error" : ""}`}
            />
          </div>
          <div>
            <span className="mb-2 block type-label">有效期</span>
            <SelectMenu
              id="new-board-expiry"
              value={newExpiryDays}
              onChange={(value) => {
                setNewExpiryDays(value);
                setNewError("");
              }}
              disabled={creating}
              options={SHARE_EXPIRY_OPTIONS}
            />
          </div>
          <SharePasscodeControl
            enabled={newPasswordProtected}
            onChange={(enabled) => {
              setNewPasswordProtected(enabled);
              setNewError("");
            }}
            disabled={creating}
          />
          <div>
            <span className="mb-2 block type-label">访问状态</span>
            <div className="flex h-[var(--field-height-row)] items-center justify-between rounded-[var(--radius-control)] border border-[var(--border-control)] bg-[var(--surface)] px-3">
              <span className="type-input text-[var(--text-primary)]">
                {newDisabled ? "已暂停" : "允许公开访问"}
              </span>
              <ToggleSwitch
                checked={!newDisabled}
                label="允许公开访问"
                onChange={(enabled) => {
                  setNewDisabled(!enabled);
                  setNewError("");
                }}
              />
            </div>
          </div>
        </div>
        <p role="alert" className="mt-2 field-message">
          {newError}
        </p>
        <div className="action-pair mt-4">
          <button
            type="button"
            onClick={() => setNewOpen(false)}
            disabled={creating}
            className="btn-secondary"
          >
            取消
          </button>
          <button
            type="button"
            onClick={createBoard}
            disabled={!newTitle.trim() || creating}
            className="btn-primary"
          >
            <StableButtonLabel
              active={creating ? "创建中…" : "创建面板"}
              states={["创建面板", "创建中…"]}
            />
          </button>
        </div>
      </Modal>

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title="面板设置"
        busy={saving || !!busyId}
        dirty={
          !!editing &&
          (editTitle !== editing.title ||
            editPasswordProtected !== editing.hasPassword ||
            regeneratePassword ||
            editDisabled !== editing.disabled ||
            editExpiryDays !== editExpiryDaysOnOpen)
        }
      >
        {editing && (
          <>
            {/* 2×2 网格：上行 面板名称 + 有效期，下行 访问保护 + 访问状态；
                手机端列宽不足（见新建弹窗注释），退化为 1×4 单列。
                间距口径同新建弹窗：列 16px（= 基本信息行）、行 10px（= 汇报名称→日期容器） */}
            <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="edit-board-title"
                  className="mb-2 block type-label"
                >
                  面板名称
                </label>
                <input
                  id="edit-board-title"
                  {...NO_AUTOFILL_INPUT_PROPS}
                  value={editTitle}
                  onChange={(event) => {
                    setEditTitle(event.target.value);
                    setEditError("");
                  }}
                  maxLength={40}
                  aria-invalid={Boolean(editError)}
                  className={`input input-row ${editError ? "input-error" : ""}`}
                />
              </div>
              <div>
                <span className="mb-2 block type-label">有效期</span>
                <SelectMenu
                  id="edit-board-expiry"
                  value={editExpiryDays}
                  onChange={(value) => {
                    setEditExpiryDays(value);
                    setEditError("");
                  }}
                  disabled={saving}
                  options={expiryOptions(editing.expiresAt)}
                />
              </div>
              <SharePasscodeControl
                enabled={editPasswordProtected}
                onChange={(enabled) => {
                  setEditPasswordProtected(enabled);
                  setRegeneratePassword(enabled && !editing.hasPassword);
                  setEditError("");
                }}
                disabled={saving}
              />
              <div>
                <span className="mb-2 block type-label">访问状态</span>
                <div className="flex h-[var(--field-height-row)] items-center justify-between rounded-[var(--radius-control)] border border-[var(--border-control)] bg-[var(--surface)] px-3">
                  <span className="type-input text-[var(--text-primary)]">
                    {editDisabled ? "已暂停" : "允许公开访问"}
                  </span>
                  <ToggleSwitch
                    checked={!editDisabled}
                    label="允许公开访问"
                    onChange={(enabled) => setEditDisabled(!enabled)}
                  />
                </div>
              </div>
            </div>
            <div className="mt-4 rounded-[var(--radius-control)] bg-[var(--surface-sunken)] p-3">
              <div className="flex flex-wrap gap-2">
                {confirmRotation && (
                  <LinkConfirmation
                    action="rotate"
                    onCancel={() => setConfirmRotation(false)}
                    onConfirm={() => {
                      setConfirmRotation(false);
                      void rotateToken(editing);
                    }}
                  />
                )}
                <button
                  type="button"
                  onClick={() => setConfirmRotation(true)}
                  disabled={busyId === editing.id}
                  className="btn-action type-control-sm"
                >
                  <StableButtonLabel
                    active={busyId === editing.id ? "更换中…" : "更换链接"}
                    states={["更换链接", "更换中…"]}
                  />
                </button>
              </div>
            </div>
            <p role="alert" className="mt-2 field-message">
              {editError}
            </p>
            <div className="action-pair mt-4">
              <button
                type="button"
                onClick={() => setEditing(null)}
                disabled={saving || busyId === editing.id}
                className="btn-secondary"
              >
                取消
              </button>
              <button
                type="button"
                onClick={saveSettings}
                disabled={!editTitle.trim() || saving}
                className="btn-primary"
              >
                <StableButtonLabel
                  active={saving ? "保存中…" : "保存设置"}
                  states={["保存设置", "保存中…"]}
                />
              </button>
            </div>
          </>
        )}
      </Modal>

      <Modal
        open={!!deleting}
        onClose={() => {
          setDeleting(null);
          setDeleteError("");
        }}
        title="删除分享面板"
        busy={!!deleting && busyId === deleting.id}
      >
        <p className="type-body">
          删除后，面板链接及已打开的面板汇报会立即失效；原有分享链接不受影响。
        </p>
        <p className="mt-2 h-[var(--line-height-caption)] truncate type-caption text-[var(--text-secondary)]">
          {deleting ? `即将删除：${deleting.title}` : ""}
        </p>
        <p role="alert" className="mt-1 field-message">
          {deleteError}
        </p>
        <div className="action-pair mt-4">
          <button
            type="button"
            onClick={() => {
              setDeleting(null);
              setDeleteError("");
            }}
            disabled={!!deleting && busyId === deleting.id}
            className="btn-secondary"
          >
            取消
          </button>
          <button
            type="button"
            onClick={deleteBoard}
            disabled={!deleting || busyId === deleting?.id}
            className="btn-danger"
          >
            <StableButtonLabel
              active={busyId === deleting?.id ? "删除中…" : "确认删除"}
              states={["确认删除", "删除中…"]}
            />
          </button>
        </div>
      </Modal>
    </section>
  );
}
