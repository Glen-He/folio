import { z } from "zod";

export const registrationOtp = z.strictObject({ email: z.string(), inviteCode: z.string().optional() });
export const registration = registrationOtp.extend({ otp: z.string(), password: z.string() });
