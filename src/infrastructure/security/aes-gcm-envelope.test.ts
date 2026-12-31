import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { deriveKey } from "./derive-key";
import { openSecret, sealSecret } from "./aes-gcm-envelope";

describe("凭据密文", () => {
  it("每次封装使用新随机数，密钥按用途和版本隔离", () => {
    const root = randomBytes(32).toString("hex");
    const key = deriveKey(root, "test:v2");
    const value = sealSecret("样例", key);
    expect(value).not.toBe(sealSecret("样例", key));
    expect(openSecret(value, key, "invalid")).toBe("样例");
    for (const other of ["test:v3", "other:v2"] as const) {
      expect(() => openSecret(value, deriveKey(root, other), "invalid")).toThrow();
    }
    const [version, iv, tag, data] = value.split(".");
    for (const invalid of [
      value.replace(version, "v1"), value + ".extra", value + "=",
      [version, iv, tag.slice(0, 16), data].join("."),
      [version, iv, tag, data + "AA"].join("."),
    ]) {
      expect(() => openSecret(invalid, key, "invalid")).toThrow();
    }
  });
});
