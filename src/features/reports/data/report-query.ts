import type { ReportCardView } from "./report-cards";

export function reportTerms(query: string) {
  return [...new Set(query.toLowerCase().trim().split(/\s+/).filter(Boolean))];
}

export function remainingTerms(
  report: Pick<
    ReportCardView,
    "title" | "desc" | "tag" | "date" | "keywords"
  > & { slug?: string },
  query: string,
) {
  const [year, month, day] = report.date.split("-").map(Number);
  const fields = [
    report.title,
    report.slug ?? "",
    report.desc,
    report.tag,
    report.date,
    ...report.keywords,
  ]
    .join(" ")
    .toLowerCase();
  return reportTerms(query).filter((term) => {
    const date = term.match(
      /^(?:(\d{4})年)?(?:(\d{1,2})月)?(?:(\d{1,2})[日号])?$/,
    );
    if (date)
      return !(
        (!date[1] || +date[1] === year) &&
        (!date[2] || +date[2] === month) &&
        (!date[3] || +date[3] === day)
      );
    return !fields.includes(term);
  });
}

export type ReportMatch = {
  snippet: string;
  sourceId?: string;
  entryId?: string;
  rank?: number;
};

export function matchFragment(match: ReportMatch, term: string, hit = 0) {
  const hash = new URLSearchParams();
  if (match.entryId) hash.set("entry", match.entryId);
  else if (match.sourceId) hash.set("source", match.sourceId);
  else {
    hash.set("find", term);
    if (hit) hash.set("hit", String(hit));
  }
  return "#" + hash;
}
export function reportRank(
  r: ReportCardView,
  query: string,
  first?: ReportMatch,
) {
  const term = query.trim().toLowerCase(),
    title = r.title.toLowerCase();
  return Math.min(
    first?.rank ?? 5,
    r.slug.toLowerCase() === term
      ? 0
      : title === term
        ? 1
        : title.includes(term)
          ? 2
          : remainingTerms(r, query).length === 0
            ? 3
            : 5,
  );
}
