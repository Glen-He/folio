import { submitJson } from "@/shared/json-mutation";
import type { ManagedBoard } from "./managed-board";
import type { ShareExpiryDays } from "./share-expiry";

export type ShareView = Pick<ManagedBoard, "id" | "token" | "passcode" | "disabled" | "expiresAt"> & { note?: string };
export type BoardView = ShareView & Pick<ManagedBoard, "title" | "hasPassword"> & { included: boolean };

function nullableString(value: unknown) {
  return value === null || typeof value === "string";
}

export function isShare(value: unknown): value is ShareView {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && !!row.id &&
    typeof row.token === "string" && !!row.token &&
    nullableString(row.passcode) && nullableString(row.expiresAt) &&
    typeof row.disabled === "boolean" &&
    (row.note === undefined || typeof row.note === "string");
}

type BoardSettings = Pick<ManagedBoard, "title" | "hasPassword" | "passcode" | "disabled" | "expiresAt">;

export function hasBoardSettings(row: Record<string, unknown>): row is Record<string, unknown> & BoardSettings {
  return typeof row.title === "string" && typeof row.hasPassword === "boolean" &&
    typeof row.disabled === "boolean" && nullableString(row.passcode) && nullableString(row.expiresAt);
}

export function isBoard(value: unknown): value is BoardView {
  return isShare(value) && hasBoardSettings(value) &&
    "included" in value && typeof value.included === "boolean";
}

function isCreatedBoard(value: unknown): value is Omit<ManagedBoard, "items"> {
  return isShare(value) && hasBoardSettings(value) &&
    "viewCount" in value && typeof value.viewCount === "number" &&
    "itemCount" in value && typeof value.itemCount === "number";
}

export async function createShareBoard(input: {
  title: string;
  passwordProtected: boolean;
  reportSlug?: string;
  expiresInDays?: ShareExpiryDays;
  disabled?: boolean;
}) {
  const result = await submitJson("/api/share-boards", "POST", input);
  const board = result.data.board;
  return result.ok && isCreatedBoard(board)
    ? { board }
    : { error: result.error ?? "创建失败，请重试" };
}

export async function rotateShareToken(kind: "shares" | "share-boards", id: string) {
  const result = await submitJson("/api/" + kind + "/" + id + "/rotate-token", "POST");
  const token = result.data.token;
  return result.ok && typeof token === "string" && token
    ? { token }
    : { error: result.error ?? "更换链接失败，请重试" };
}
