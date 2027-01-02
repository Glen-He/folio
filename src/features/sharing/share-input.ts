import { z } from "zod";

const password = z.string().trim().min(1);
const flag = z.boolean().optional();
const expiresInDays = z.number().int().optional();
const creation = { password: password.optional(), passwordProtected: flag, expiresInDays };
function validCreation(input: { password?: string; passwordProtected?: boolean }) {
  return input.password === undefined || input.passwordProtected !== false;
}
const changes = {
  password: password.nullable().optional(),
  regeneratePassword: z.literal(true).optional(),
  disabled: flag,
  expiresInDays,
};
function validPatch(input: z.infer<typeof changeFields>) {
  return Object.keys(input).length > 0 && !(input.regeneratePassword && input.password !== undefined);
}
const changeFields = z.strictObject(changes);
export const sharePatch = z.union([
  z.strictObject({ note: z.string() }),
  changeFields.refine(validPatch),
]);
export const shareInput = z.strictObject(creation).refine(validCreation);
export const unlockInput = z.strictObject({ password: z.string() });
export const boardInput = z
  .strictObject({
    ...creation,
    title: z.string(),
    reportSlug: z.string().optional(),
    disabled: flag,
  })
  .refine(validCreation);
export const boardPatch = z
  .strictObject({ ...changes, title: z.string().optional() })
  .refine(validPatch);
export const membershipInput = z.strictObject({ slugs: z.array(z.string().min(1).max(128)).min(1) });
