import type { ReportCardView } from "./report-cards";

export function reportTerms(query: string) {
  return [...new Set(query.toLowerCase().trim().split(/\s+/).filter(Boolean))];
}

export function remainingTerms(
  report: Pick<ReportCardView, "title" | "desc" | "tag" | "date" | "keywords">,
  query: string,
) {
  const [year, month, day] = report.date.split("-").map(Number);
  const fields = [
    report.title,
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
