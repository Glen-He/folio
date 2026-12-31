import { hkdfSync } from "node:crypto";

/** 用途与版本共同决定子密钥。持久化用途升级必须先迁移对应密文或索引。 */
export function deriveKey(root: string, context: `${string}:v${number}`): Buffer {
  return Buffer.from(hkdfSync("sha256", root, "application-keys", context, 32));
}
