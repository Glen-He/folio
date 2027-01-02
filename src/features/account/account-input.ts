import { z } from "zod";

const emailChange = { emailChangeToken: z.string(), newEmail: z.string() };
export const emailInput = z.strictObject(emailChange);
export const completeInput = z.strictObject({ ...emailChange, otp: z.string() });
export const otpInput = z.strictObject({ otp: z.string() });
export const deletionInput = z.strictObject({ code: z.string() });
export const profileInput = z.strictObject({ name: z.string() });
export const passwordInput = z.strictObject({
  passwordChangeToken: z.string(),
  newPassword: z.string(),
});
export const verifyInput = z.discriminatedUnion("method", [
  z.strictObject({ method: z.literal("password"), password: z.string() }),
  z.strictObject({ method: z.literal("otp"), otp: z.string() }),
]);
