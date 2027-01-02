import { z } from "zod";

const text = z.string().optional();
const passcode = z.string().trim().min(1);
const settings = {
  title: text,
  summary: text,
  verdict: text,
  passcode: passcode.nullable().optional(),
  ownerOnly: z.boolean().optional(),
};
const anchor = z.record(z.string(), z.unknown());
export const itemInput = z.strictObject({
  anchorType: z.string(),
  anchorPayload: anchor,
  category: text,
  body: text,
});
export const createInput = z.strictObject({
  ...settings,
  title: z.string(),
  passcode: passcode.optional(),
  initialItem: itemInput.optional(),
});
export const updateInput = z
  .strictObject({ ...settings, locked: z.boolean().optional() })
  .refine((value) => Object.keys(value).length > 0);
export const unlockInput = z.strictObject({ passcode: z.string() });
export const replyInput = z.strictObject({ body: z.string(), authorName: text });
export const editInput = z
  .strictObject({
    expectedUpdate: z.iso.datetime(),
    category: text,
    body: text,
    resolution: text,
    anchorType: text,
    anchorPayload: anchor.optional(),
    reanchor: z.literal(true).optional(),
    undoReanchor: z.literal(true).optional(),
  })
  .refine((value) => {
    if (value.undoReanchor) return Object.keys(value).length === 2;
    if ((value.anchorType !== undefined || value.reanchor) && !value.anchorPayload) return false;
    return [value.body, value.category, value.resolution, value.anchorPayload].some(
      (field) => field !== undefined,
    );
  });
