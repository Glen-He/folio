import { deriveKey } from "@/infrastructure/security/derive-key";
import { createHmac } from "node:crypto";
import { serverEnv } from "@/infrastructure/environment/server";
import {
  openSecret,
  sealSecret,
} from "@/infrastructure/security/aes-gcm-envelope";

function encryptionKey(): Buffer {
  return deriveKey(serverEnv.INVITE_CODE_SECRET, "invite-code:v2");
}

export function inviteCodeHash(code: string): string {
  return createHmac("sha256", deriveKey(serverEnv.INVITE_CODE_SECRET, "invite-lookup:v2")).update(code).digest("hex");
}

export function encryptInviteCode(code: string): string {
  return sealSecret(code, encryptionKey());
}

export function decryptInviteCode(value: string): string {
  return openSecret(
    value,
    encryptionKey(),
    "invalid encrypted invite code",
  );
}
