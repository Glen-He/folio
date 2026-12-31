import { deriveKey } from "@/infrastructure/security/derive-key";
import { serverEnv } from "@/infrastructure/environment/server";
import {
  openSecret,
  sealSecret,
} from "@/infrastructure/security/aes-gcm-envelope";

function encryptionKey(): Buffer {
  return deriveKey(serverEnv.API_TOKEN_ENCRYPTION_KEY, "api-token:v2");
}

/** 使用独立派生密钥加密 API 令牌，供令牌所有者再次查看。 */
export function encryptApiToken(token: string): string {
  return sealSecret(token, encryptionKey());
}

/** 解密 API 令牌；格式错误、密文损坏或密钥不匹配时拒绝返回明文。 */
export function decryptApiToken(value: string): string {
  return openSecret(value, encryptionKey(), "invalid encrypted API token");
}
