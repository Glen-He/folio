import { z } from "zod";

export const registrationSettings = z.strictObject({
  enabled: z.boolean(),
  inviteRequired: z.boolean(),
});
