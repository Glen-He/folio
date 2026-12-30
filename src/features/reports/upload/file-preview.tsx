"use client";
import { useEffect, useState } from "react";
import { Modal } from "@/shared/ui/modal/modal";

export function FilePreview({ file }: { file: File }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="btn-action"
        onClick={() => setOpen(true)}
      >
        预览
      </button>
      {open && (
        <Modal open wide title="本地预览" onClose={() => setOpen(false)}>
          <Preview file={file} />
        </Modal>
      )}
    </>
  );
}

function Preview({ file }: { file: File }) {
  const [html, setHtml] = useState<string>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    void import("./preview-document")
      .then((m) => m.previewDocument(file, abort.signal))
      .then((doc) => {
        if (!abort.signal.aborted) setHtml(doc);
      })
      .catch(() => {
        if (!abort.signal.aborted) setError(true);
      });
    return () => abort.abort();
  }, [file]);
  if (error)
    return (
      <p role="alert">
        无法预览，请检查文件格式、大小及 ZIP 根目录的 report.html
      </p>
    );
  return html ? (
    <>
      <iframe
        title="汇报文件预览"
        sandbox=""
        referrerPolicy="no-referrer"
        className="h-[65dvh] w-full rounded-[var(--radius-control)]"
        srcDoc={html}
      />
      <p className="mt-2 type-caption text-[var(--text-secondary)]">
        静态预览，不运行脚本或加载外部资源
      </p>
    </>
  ) : (
    <p role="status">正在读取文件…</p>
  );
}
