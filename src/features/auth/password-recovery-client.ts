import { authClient } from "./auth-client";
import { RECOVERY_FAILURE, toChineseError } from "./auth-errors";

export async function requestReset(email: string) {
  try {
    const { error } = await authClient.requestPasswordReset({
      email,
      redirectTo: "/reset",
      fetchOptions: { signal: AbortSignal.timeout(20_000) },
    });
    return error ? toChineseError(error, RECOVERY_FAILURE.request) : null;
  } catch {
    return RECOVERY_FAILURE.network;
  }
}

export async function submitReset(token: string, newPassword: string) {
  try {
    const { error } = await authClient.resetPassword({
      newPassword,
      token,
      fetchOptions: { signal: AbortSignal.timeout(20_000) },
    });
    return error ? toChineseError(error, RECOVERY_FAILURE.reset) : null;
  } catch {
    return RECOVERY_FAILURE.network;
  }
}
