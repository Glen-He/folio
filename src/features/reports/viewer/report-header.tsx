import Link from "next/link";
import { IconChevronLeft, IconShare } from "@/shared/ui/icons";

export type HeaderActions = {
  backHref?: string;
  onShare?: (position?: string) => void;
};

/** 首帧与沙箱顶栏使用同一组可执行操作。 */
export function ReportHeader({ title, backHref, onShare }: HeaderActions & { title: string }) {
  const back = backHref && (
    <Link href={backHref} className="rpt-sys-back btn-light">
      <IconChevronLeft />
      返回
    </Link>
  );
  return (
    <header className="rpt-sys-head">
      <h1 className="rpt-sys-title">{title}</h1>
      {onShare ? (
        <div className="flex shrink-0 items-center gap-2.5">
          <button type="button" className="rpt-sys-back btn-light" onClick={() => onShare()}>
            <IconShare />
            分享
          </button>
          {back}
        </div>
      ) : (
        back
      )}
    </header>
  );
}
