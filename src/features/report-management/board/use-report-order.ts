import { submitJson } from "@/shared/json-mutation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { ReportCardView as Report } from "@/features/reports/data/report-cards";
import { reportOrderItems } from "./report-drag-layout";

const REPORT_REORDER_ERROR_KEY = "workspace:v1:report-reorder-error";

type SaveQueue = { base: Report[]; pending: Report[] | null; saving: boolean };

/** 筛选只投影已落位的全量顺序。写入串行合并，始终以最后一次服务器确认的顺序为基准。 */
export function useReportOrder(source: Report[]) {
  const [local, setLocal] = useState<{ source: Report[]; items: Report[] }>();
  const current = useRef<SaveQueue | null>(null);
  useLayoutEffect(() => {
    current.current = { base: source, pending: null, saving: false };
    return () => { current.current = null; };
  }, [source]);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(REPORT_REORDER_ERROR_KEY) !== "1") return;
      sessionStorage.removeItem(REPORT_REORDER_ERROR_KEY);
      toast.error("排序保存失败，已重新同步汇报顺序");
    } catch {
      // sessionStorage 不可用时不影响项目列表渲染。
    }
  }, []);

  async function flushSaves(queue: SaveQueue) {
    if (queue.saving) return;
    queue.saving = true;
    try {
      while (queue.pending) {
        const target = queue.pending;
        queue.pending = null;
        const result = await submitJson("/api/reports/reorder", "POST", {
          baseItems: reportOrderItems(queue.base),
          items: reportOrderItems(target),
        });
        if (!result.ok) throw new Error("Reorder request rejected");
        queue.base = target;
      }
    } catch {
      queue.pending = null;
      // 延迟到达的旧列表错误不能刷新用户已进入的页面。
      if (current.current !== queue) return;
      try {
        sessionStorage.setItem(REPORT_REORDER_ERROR_KEY, "1");
      } catch {
        // 无痕模式拒绝存储时仍继续同步服务器顺序。
      }
      window.location.reload();
    } finally {
      queue.saving = false;
    }
  }

  function reorder(items: Report[]) {
    const queue = current.current;
    if (!queue) return;
    setLocal({ source, items });
    queue.pending = items;
    void flushSaves(queue);
  }

  return { reports: local?.source === source ? local.items : source, reorder };
}
