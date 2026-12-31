import type { ReactNode, Ref } from "react";

/** 顶部居中通知的统一容器，与游客模式提示共用同一视觉和进退场节奏。 */
export function TopNotice({
  children,
  ref,
  mounted = true,
  interactive = false,
  className = "",
}: {
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
  mounted?: boolean;
  interactive?: boolean;
  className?: string;
}) {
  return (
    <div
      ref={ref}
      inert={!mounted}
      aria-live="polite"
      className="top-notice-host"
      data-mounted={mounted ? "true" : "false"}
    >
      <div
        className={`top-notice-card ${className}`.trim()}
        data-interactive={interactive ? "true" : "false"}
      >
        {children}
      </div>
    </div>
  );
}
