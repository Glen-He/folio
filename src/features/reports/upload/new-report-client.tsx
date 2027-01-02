"use client";

import { useRouter } from "next/navigation";
import { ProjectForm, type ProjectFormValues } from "./project-form";
import { createReport } from "./report-client";

export function NewReportClient({
  account,
  defaultDate,
}: {
  account: string;
  defaultDate: string;
}) {
  const router = useRouter();

  async function submit(values: ProjectFormValues, file: File | null, id: string) {
    const result = await createReport(values, file, id);
    if (!result.ok) return result.message;
    router.replace("/view/" + result.slug);
    return null;
  }

  return (
    <ProjectForm
      account={account}
      heading="新建汇报"
      initial={{ date: defaultDate }}
      requireFile
      submitLabel="创建汇报"
      submittingLabel="创建中…"
      onSubmit={submit}
    />
  );
}
