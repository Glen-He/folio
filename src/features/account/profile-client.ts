import { AVATAR_OUTPUT_SIZE, ownedAvatarPath } from "./profile-display";
import { profileErrorCopy, PROFILE_FAILURE } from "./profile-errors";
import { renderCroppedAvatarJpeg, type CropPixelArea } from "./ui/avatar-crop-utils";

type Failure = { ok: false; error: string };

function failure(error: unknown, fallback: string): Failure {
  return { ok: false, error: typeof error === "string" && error ? error : fallback };
}

export async function saveDisplayName(name: string): Promise<{ ok: true; name: string } | Failure> {
  try {
    const response = await fetch("/api/account/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
      signal: AbortSignal.timeout(20_000),
    });
    const data = await response.json().catch(() => null);
    if (response.ok && typeof data?.name === "string" && data.name) return { ok: true, name: data.name };
    return failure(data?.error, profileErrorCopy("NAME_SAVE"));
  } catch {
    return { ok: false, error: PROFILE_FAILURE.network };
  }
}

export async function saveAvatar(file: File, area: CropPixelArea): Promise<{ ok: true; image: string } | Failure> {
  try {
    const body = await renderCroppedAvatarJpeg(file, area, AVATAR_OUTPUT_SIZE);
    const response = await fetch("/api/account/avatar", {
      method: "POST", headers: { "Content-Type": "image/jpeg" }, body, signal: AbortSignal.timeout(30_000),
    });
    const data = await response.json().catch(() => null);
    const image = typeof data?.image === "string" && ownedAvatarPath(data.image);
    if (response.ok && image) return { ok: true, image };
    return failure(data?.error, PROFILE_FAILURE.upload);
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    return { ok: false, error: timedOut ? PROFILE_FAILURE.uploadTimeout : PROFILE_FAILURE.uploadNetwork };
  }
}

export async function removeAvatar(): Promise<{ ok: true } | Failure> {
  try {
    const response = await fetch("/api/account/avatar", { method: "DELETE", signal: AbortSignal.timeout(20_000) });
    const data = await response.json().catch(() => null);
    if (response.ok && data?.ok === true) return { ok: true };
    return failure(data?.error, profileErrorCopy("REMOVE_FAILED"));
  } catch {
    return { ok: false, error: PROFILE_FAILURE.remove };
  }
}
