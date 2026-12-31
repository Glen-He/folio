export function normalizePasscodeInput(raw: string): string {
  return raw.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 4);
}
