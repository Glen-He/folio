export function textMatches(content: string, needle: string, flags: string) {
  const pattern = needle
    .split(/\s+/)
    .map(function (s) {
      return s.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&");
    })
    .join("\\s+");
  return content.matchAll(new RegExp(pattern, flags));
}
