import { readUploadForm } from "./upload-request";
import { metaFromForm } from "./validate-report-meta";
import { createReport, replaceReportFile } from "./upload-report";
import { updateReportMeta } from "./update-report-meta";
import { uploadFailure, uploadFailureResponse } from "./upload-errors";

/** 两种认证入口只负责识别身份，写入条件、解析、回执和资源释放共用。 */
export async function submitReportRequest(req: Request, userId: string, id: string, slug?: string) {
  const version = Number(req.headers.get("If-Match")?.match(/^"([1-9]\d*)"$/)?.[1]);
  if (slug !== undefined && !Number.isSafeInteger(version))
    return Response.json({ error: "请先获取汇报的编辑版本" }, { status: 428 });

  const parsed = await readUploadForm(req);
  if (!parsed.ok) return uploadFailureResponse(parsed);
  const { form, file, cleanup } = parsed.value;
  try {
    const fields = new Set([
      "title",
      "date",
      "tag",
      "tagColor",
      "keywords",
      "description",
      "displayMode",
    ]);
    for (const name of form.keys())
      if (!fields.has(name)) return uploadFailureResponse(uploadFailure("FORM_INVALID"));
    const meta = metaFromForm(form);
    const operation = { id, version };
    const result =
      slug === undefined
        ? file
          ? await createReport(userId, meta, file, id)
          : uploadFailure("UPLOAD_INVALID")
        : file
          ? await replaceReportFile(userId, slug, file, operation, meta)
          : await updateReportMeta(userId, slug, meta, operation);
    if (!result.ok) return uploadFailureResponse(result);
    return Response.json(result, { headers: { ETag: `"${result.writeVersion}"` } });
  } finally {
    await cleanup();
  }
}
