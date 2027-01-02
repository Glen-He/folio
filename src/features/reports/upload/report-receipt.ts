import { z } from "zod";

/** 发布与纯元信息编辑共用回执。带文件的写入必须确认新快照。 */
export const writeReceipt = z.strictObject({
  ok: z.literal(true),
  slug: z.string().regex(/^(?:r|demo)_[a-f0-9]{8}$/),
  writeVersion: z.int().positive(),
});
export const publicationReceipt = writeReceipt.extend({
  versionNumber: z.int().positive(),
  snapshotId: z.string().regex(/^[a-f0-9]{8,16}$/),
  contentSha256: z.string().regex(/^[a-f0-9]{64}$/),
});
export type WriteReceipt = z.output<typeof writeReceipt>;
export type PublicationReceipt = z.output<typeof publicationReceipt>;
