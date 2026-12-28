import { formatReviewTime } from "./review-format-time";
type Named = { title: string; createdAt: string; id: string };
export function reviewLabel(item: Named, all: Named[]) {
  const peers = all.filter((r) => r.title === item.title);
  if (peers.length < 2) return item.title;
  const fmt = (r: Named) => formatReviewTime(r.createdAt);
  const same = peers
    .filter((r) => fmt(r) === fmt(item))
    .sort(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    );
  return (
    item.title +
    " · " +
    fmt(item).replaceAll(" ", "\u00a0") +
    (same.length > 1
      ? "\u00a0(" + (same.findIndex((r) => r.id === item.id) + 1) + ")"
      : "")
  );
}
