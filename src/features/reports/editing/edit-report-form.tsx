"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ProjectForm,
  type ProjectFormValues,
} from "@/features/reports/upload/project-form";
import { updateReport } from "@/features/reports/upload/report-client";

// 编辑汇报：与新建共用表单；汇报文件可选更换（不传则保留原文件）
export function EditReportForm({
  account,
  slug,
  version,
  initial,
  impact,
}: {
  account: string;
  slug: string;
  version: number;
  initial: ProjectFormValues;
  impact: { links: number; boards: number; open: number };
}) {
  const [baseline] = useState(version);
  const router = useRouter();

  async function submit(values: ProjectFormValues, file: File | null, id: string) {
    const result = await updateReport(slug, values, file, id, baseline);
    if (!result.ok) return result.message;
    router.replace("/view/" + result.slug);
    return null;
  }

  return (
    <ProjectForm
      version={baseline}
      impact={impact}
      account={account}
      heading="编辑汇报"
      initial={initial}
      requireFile={false}
      submitLabel="保存修改"
      submittingLabel="保存中…"
      onSubmit={submit}
    />
  );
}
