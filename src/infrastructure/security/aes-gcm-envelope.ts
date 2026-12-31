import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// 密文版本与业务数据版本分离。认证头绑定格式，严格限制随机数和认证标签长度。
const VERSION = "v2";
const HEADER = Buffer.from(VERSION);
const FORMAT = /^v2\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]+)$/;

/** 以 AES-256-GCM 封装非空凭据，每次加密使用独立的 96 位随机数。 */
export function sealSecret(value: string, key: Buffer): string {
  if (!value) throw new Error("empty secret");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(HEADER);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), ciphertext]
    .map((part) => typeof part === "string" ? part : part.toString("base64url"))
    .join(".");
}

/** 仅接受当前格式与规范的 base64url 编码，认证失败不返回任何明文。 */
export function openSecret(value: string, key: Buffer, invalidMessage: string): string {
  const match = FORMAT.exec(value);
  if (!match) throw new Error(invalidMessage);
  const [iv, tag, ciphertext] = match.slice(1).map((part) => {
    const bytes = Buffer.from(part, "base64url");
    if (bytes.toString("base64url") !== part) throw new Error(invalidMessage);
    return bytes;
  });
  const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  decipher.setAAD(HEADER);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}
