"use client";

// 汇报新建、编辑与删除的客户端提交：表单装配、请求与错误映射统一收在这里，
// 页面与表单组件只负责渲染与跳转，不再各自拼 FormData 或写死中文兜底。

import { publicationReceipt, writeReceipt } from "./report-receipt";
import { submitJson } from "@/shared/json-mutation";
import { networkFailureCopy, uploadErrorCopy } from "./upload-errors";
import type { ProjectFormValues } from "./project-form";

type ReportSubmitResult = { ok: true; slug: string } | { ok: false; message: string };

/** 表单值与文件装配为 multipart 请求体；编辑不传文件时保留原报告。 */
function buildFormData(values: ProjectFormValues, file: File | null): FormData {
  const fd = new FormData();
  fd.set("displayMode", values.displayMode);
  fd.set("title", values.title);
  fd.set("date", values.date);
  fd.set("tag", values.tag);
  fd.set("tagColor", values.tagColor);
  fd.set("description", values.description);
  fd.set("keywords", values.keywords);
  if (file) fd.set("file", file);
  return fd;
}

async function submitReport(
  target: { slug: string; version: number } | null,
  values: ProjectFormValues,
  file: File | null,
  id: string,
): Promise<ReportSubmitResult> {
  const version = target?.version;
  const url = target ? "/api/reports/" + encodeURIComponent(target.slug) : "/api/reports";
  try {
    const res = await fetch(url, {
      method: target ? "PATCH" : "POST",
      headers: {
        "Idempotency-Key": id,
        ...(version === undefined ? {} : { "If-Match": `"${version}"` }),
      },
      body: buildFormData(values, file),
    });
    if (!res.ok) {
      // 服务端已按错误码翻译成中文；响应体不可解析时退回领域文案。
      const data = await res.json().catch(() => ({}));
      return {
        ok: false,
        message: typeof data?.error === "string" ? data.error : uploadErrorCopy("UNKNOWN_RESULT"),
      };
    }
    const parsed = (file ? publicationReceipt : writeReceipt).safeParse(await res.json());
    if (
      !parsed.success ||
      parsed.data.writeVersion !== (version ?? 0) + 1 ||
      (target && target.slug !== parsed.data.slug)
    ) {
      return { ok: false, message: uploadErrorCopy("UNKNOWN_RESULT") };
    }
    return { ok: true, slug: parsed.data.slug };
  } catch {
    return {
      ok: false,
      message: networkFailureCopy(version ? "update" : "create"),
    };
  }
}

/** 新建项目（POST /api/reports）；文件由表单的 requireFile 保证存在。 */
export function createReport(
  values: ProjectFormValues,
  file: File | null,
  id: string,
): Promise<ReportSubmitResult> {
  return submitReport(null, values, file, id);
}

/** 更新既有项目（PATCH /api/reports/{slug}）；不传文件即仅改元信息。 */
export function updateReport(
  slug: string,
  values: ProjectFormValues,
  file: File | null,
  id: string,
  version: number,
): Promise<ReportSubmitResult> {
  return submitReport({ slug, version }, values, file, id);
}

/** 删除必须收到服务端明确确认，网络中断时不自动重放。 */
export async function requestReportDeletion(slug: string): Promise<string | null> {
  try {
    const result = await submitJson("/api/reports/" + encodeURIComponent(slug), "DELETE");
    return result.ok ? null : (result.error ?? uploadErrorCopy("DELETE_FAILED"));
  } catch {
    return networkFailureCopy("delete");
  }
}
