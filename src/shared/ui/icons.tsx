// 全站共享苹果风圆润线形图标库（对应 docs/standards/ui-foundations.md 第五节）：
// 统一 24×24 视口、round 端头与 round 拐角、大圆角外框（rx 2.5–3.2）与平滑圆弧倒角；
// 所有图标默认 aria-hidden="true"，纯图标按钮由调用方提供中文 aria-label。

import type { ReactNode } from "react";

/** 沙箱内通过 SVG 节点绘制右下角的尺寸把手。 */
export const resizeGripPath = "M5 19 19 5M13 19l6-6";

export type IconProps = {
  className?: string;
  strokeWidth?: number;
};

type BaseIconProps = IconProps & {
  defaultStrokeWidth?: number;
  children: ReactNode;
};

function BaseIcon({
  className,
  strokeWidth,
  defaultStrokeWidth = 1.8,
  children,
}: BaseIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth ?? defaultStrokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {children}
    </svg>
  );
}

// ── 导航与方向指示符（默认线宽 2.0，小尺寸下圆角拐点更清晰）──

export function IconChevronLeft(props: IconProps) {
  return (
    <BaseIcon defaultStrokeWidth={2} {...props}>
      <path d="M14.1 6.5 9.3 11.3a1 1 0 0 0 0 1.4l4.8 4.8" />
    </BaseIcon>
  );
}

export function IconChevronRight(props: IconProps) {
  return (
    <BaseIcon defaultStrokeWidth={2} {...props}>
      <path d="M9.9 6.5 14.7 11.3a1 1 0 0 1 0 1.4l-4.8 4.8" />
    </BaseIcon>
  );
}

export function IconChevronDown(props: IconProps) {
  return (
    <BaseIcon defaultStrokeWidth={2} {...props}>
      <path d="M6.5 9.5 11.3 14.3a1 1 0 0 0 1.4 0l4.8-4.8" />
    </BaseIcon>
  );
}

export function IconClose(props: IconProps) {
  return (
    <BaseIcon defaultStrokeWidth={2} {...props}>
      <path d="M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5" />
    </BaseIcon>
  );
}

export function IconPlus(props: IconProps) {
  return (
    <BaseIcon defaultStrokeWidth={2} {...props}>
      <path d="M12 5.5v13M5.5 12h13" />
    </BaseIcon>
  );
}

/** 24×24 整数坐标系对称折叠加减号（展开态通过 `.disclosure-plus-v` 隐藏竖笔，与汇报端同源） */
export function IconDisclosurePlus(props: IconProps) {
  return (
    <BaseIcon defaultStrokeWidth={2} {...props}>
      <path d="M8 12h8" />
      <path className="disclosure-plus-v" d="M12 8v8" />
    </BaseIcon>
  );
}

export function IconArrowUp(props: IconProps) {
  return (
    <BaseIcon defaultStrokeWidth={2} {...props}>
      <path d="M12 18V6.2" />
      <path d="M7.6 10.6 11.3 6.9a1 1 0 0 1 1.4 0l3.7 3.7" />
    </BaseIcon>
  );
}

export function IconArrowDown(props: IconProps) {
  return (
    <BaseIcon defaultStrokeWidth={2} {...props}>
      <path d="M12 6v11.8" />
      <path d="M7.6 13.4 11.3 17.1a1 1 0 0 0 1.4 0l3.7-3.7" />
    </BaseIcon>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <BaseIcon defaultStrokeWidth={2} {...props}>
      <path d="M5.5 12.6 9.6 16.6a1 1 0 0 0 1.42-.02L18.5 8" />
    </BaseIcon>
  );
}

// ── 常用操作图标（默认线宽 1.8）──

export function IconSearch(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m16 16 4 4" />
    </BaseIcon>
  );
}

export function IconCopy(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="9" y="9" width="11" height="11" rx="2.8" />
      <path d="M6.5 15H6a2 2 0 0 1-2-2V6.8A2.8 2.8 0 0 1 6.8 4H13a2 2 0 0 1 2 2v.5" />
    </BaseIcon>
  );
}

export function IconExternalLink(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M18.5 13.5V17a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8.5a3 3 0 0 1 3-3h3.5" />
      <path d="M14 4.5h4.5a1 1 0 0 1 1 1V10" />
      <path d="M11.5 12.5 19 5" />
    </BaseIcon>
  );
}

// 苹果风分享（square.and.arrow.up，视觉重心居中于 12,12）
export function IconShare(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M8.5 9.5H7a2.8 2.8 0 0 0-2.8 2.8v4.9A2.8 2.8 0 0 0 7 20h10a2.8 2.8 0 0 0 2.8-2.8v-4.9A2.8 2.8 0 0 0 17 9.5h-1.5" />
      <path d="M12 14V4.2" />
      <path d="M8.6 7.4 11.3 4.7a1 1 0 0 1 1.4 0l2.7 2.7" />
    </BaseIcon>
  );
}

export function IconUpload(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4.4 15.2v1.6a2.8 2.8 0 0 0 2.8 2.8h9.6a2.8 2.8 0 0 0 2.8-2.8v-1.6" />
      <path d="M12 14.8V4.6" />
      <path d="M8.6 8 11.3 5.3a1 1 0 0 1 1.4 0L15.4 8" />
    </BaseIcon>
  );
}

// 苹果风编辑（square.and.pencil）
export function IconEdit(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M11.5 5H7a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3v-4.5" />
      <path d="M16.5 4.5a2.12 2.12 0 0 1 3 3l-7.8 7.8a2 2 0 0 1-.95.52l-2.6.6a.6.6 0 0 1-.72-.72l.6-2.6a2 2 0 0 1 .52-.95l7.95-7.65Z" />
    </BaseIcon>
  );
}

export function IconTrash(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M5 7.2h14" />
      <path d="M9.5 7.2V5.8a1.4 1.4 0 0 1 1.4-1.4h2.2a1.4 1.4 0 0 1 1.4 1.4v1.4" />
      <path d="M6.8 7.2l.75 9.8a2.6 2.6 0 0 0 2.6 2.5h3.7a2.6 2.6 0 0 0 2.6-2.5l.75-9.8" />
      <path d="M10.3 11v4.6M13.7 11v4.6" />
    </BaseIcon>
  );
}

export function IconSliders(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4 6.5h9.5M18 6.5h2M4 12h2M10.5 12H20M4 17.5h6.5M15 17.5h5" />
      <circle cx="15.75" cy="6.5" r="2" />
      <circle cx="8.25" cy="12" r="2" />
      <circle cx="12.75" cy="17.5" r="2" />
    </BaseIcon>
  );
}

// ── 账号、安全与设备图标 ──

export function IconUser(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="12" cy="8" r="3.8" />
      <path d="M4.8 19.6c1-3.2 3.7-5.1 7.2-5.1s6.2 1.9 7.2 5.1" />
    </BaseIcon>
  );
}

export function IconCamera(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4 9a2.8 2.8 0 0 1 2.8-2.8h1.3a1.6 1.6 0 0 0 1.3-.7l.7-1.1a1.6 1.6 0 0 1 1.3-.7h1.2a1.6 1.6 0 0 1 1.3.7l.7 1.1a1.6 1.6 0 0 0 1.3.7h1.3A2.8 2.8 0 0 1 20 9v8.2a2.8 2.8 0 0 1-2.8 2.8H6.8A2.8 2.8 0 0 1 4 17.2V9Z" />
      <circle cx="12" cy="13" r="3.2" />
    </BaseIcon>
  );
}

export function IconMail(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="3.8" y="5.4" width="16.4" height="13.2" rx="2.8" />
      <path d="m4.8 7.6 5.8 4.2a2.4 2.4 0 0 0 2.8 0l5.8-4.2" />
    </BaseIcon>
  );
}

export function IconLock(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="4.5" y="10.5" width="15" height="10" rx="3" />
      <path d="M8 10.5V7.8a4 4 0 1 1 8 0v2.7" />
    </BaseIcon>
  );
}

export function IconEye(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4.2 12.6a1.4 1.4 0 0 1 0-1.2C5.7 8.7 8.6 6.6 12 6.6s6.3 2.1 7.8 4.8a1.4 1.4 0 0 1 0 1.2c-1.5 2.7-4.4 4.8-7.8 4.8s-6.3-2.1-7.8-4.8Z" />
      <circle cx="12" cy="12" r="2.4" />
    </BaseIcon>
  );
}

export function IconEyeOff(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4.4 4.4 19.6 19.6" />
      <path d="M10.6 10.7a2.4 2.4 0 0 0 2.8 2.8" />
      <path d="M10 6.9a8.6 8.6 0 0 1 2-.3c3.4 0 6.3 2.1 7.8 4.8a1.4 1.4 0 0 1 0 1.2 10.8 10.8 0 0 1-2.1 2.6" />
      <path d="M14.2 17a8.6 8.6 0 0 1-2.2.4c-3.4 0-6.3-2.1-7.8-4.8a1.4 1.4 0 0 1 0-1.2 11 11 0 0 1 2.7-3.1" />
    </BaseIcon>
  );
}

export function IconGift(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="4.8" y="10.2" width="14.4" height="9.4" rx="2.4" />
      <rect x="4" y="7" width="16" height="3.2" rx="1.4" />
      <path d="M12 7v12.6" />
      <path d="M12 7H9.4a1.7 1.7 0 1 1 0-3.4c1.6 0 2.6 1.8 2.6 3.4Zm0 0h2.6a1.7 1.7 0 1 0 0-3.4c-1.6 0-2.6 1.8-2.6 3.4Z" />
    </BaseIcon>
  );
}

export function IconMonitor(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="3.8" y="4.6" width="16.4" height="11.6" rx="2.6" />
      <path d="M8.8 19.6h6.4M12 16.2v3.4" />
    </BaseIcon>
  );
}

export function IconSmartphone(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="6.4" y="3.8" width="11.2" height="16.4" rx="2.6" />
      <path d="M10.4 17.2h3.2" />
    </BaseIcon>
  );
}

export function IconClock(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="12" cy="12" r="7.8" />
      <path d="M12 7.8v4.1a.9.9 0 0 0 .42.76l2.68 1.74" />
    </BaseIcon>
  );
}

export function IconCalendar(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="4" y="5.6" width="16" height="14.2" rx="2.8" />
      <path d="M4 10h16M8.4 3.8v3.2M15.6 3.8v3.2" />
    </BaseIcon>
  );
}

// ── 内容、文档与状态图标 ──

export function IconLightbulb(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M9.4 17.2h5.2M10.2 19.8h3.6" />
      <path d="M12 4a5.6 5.6 0 0 0-3.4 10.05c.54.42.88 1.04.92 1.73v.22a.7.7 0 0 0 .7.7h3.56a.7.7 0 0 0 .7-.7v-.22c.04-.69.38-1.31.92-1.73A5.6 5.6 0 0 0 12 4Z" />
    </BaseIcon>
  );
}

export function IconContents(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M9 6.5h10.5M9 12h10.5M9 17.5h10.5" />
      <circle cx="5.2" cy="6.5" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="5.2" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="5.2" cy="17.5" r="1.15" fill="currentColor" stroke="none" />
    </BaseIcon>
  );
}

export function IconDocument(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M13.6 3.5H7.5A2.5 2.5 0 0 0 5 6v12a2.5 2.5 0 0 0 2.5 2.5h9A2.5 2.5 0 0 0 19 18V8.9a2.5 2.5 0 0 0-.73-1.77l-2.9-2.9a2.5 2.5 0 0 0-1.77-.73Z" />
      <path d="M13.8 3.8v3.4A1.8 1.8 0 0 0 15.6 9h3.1" />
      <path d="M9 13.5h6M9 16.8h4" />
    </BaseIcon>
  );
}

export function IconTag(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h4.1a2.5 2.5 0 0 1 1.77.73l6.9 6.9a2.5 2.5 0 0 1 0 3.54l-4.1 4.1a2.5 2.5 0 0 1-3.54 0l-6.9-6.9A2.5 2.5 0 0 1 4 10.6V6.5Z" />
      <circle cx="8.6" cy="8.6" r="1.2" fill="currentColor" stroke="none" />
    </BaseIcon>
  );
}

export function IconAlignLeft(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4.5 6.8h15M4.5 12h15M4.5 17.2h9.5" />
    </BaseIcon>
  );
}

export function IconInfo(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="12" cy="12" r="7.8" />
      <path d="M12 11.4v4.2" />
      <circle cx="12" cy="8.4" r="1.05" fill="currentColor" stroke="none" />
    </BaseIcon>
  );
}

export function IconAlertTriangle(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M10.25 5.1a2 2 0 0 1 3.5 0l6 10.8a2 2 0 0 1-1.75 3H6a2 2 0 0 1-1.75-3l6-10.8Z" />
      <path d="M12 9.4v4" />
      <circle cx="12" cy="16.1" r="1" fill="currentColor" stroke="none" />
    </BaseIcon>
  );
}

// ── 审阅与截图式标注工具图标（统一 16×16 光学基准框与 1.8 线宽，重心居中于 12,12）──

export function IconMessageSquare(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4.4 7.2A2.8 2.8 0 0 1 7.2 4.4h9.6a2.8 2.8 0 0 1 2.8 2.8v7a2.8 2.8 0 0 1-2.8 2.8h-4.9l-3.6 2.8a.6.6 0 0 1-.97-.47V17H7.2a2.8 2.8 0 0 1-2.8-2.8v-7Z" />
      <path d="M8.6 9.5h6.8M8.6 12.7h4.2" />
    </BaseIcon>
  );
}

export function IconPointer(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M6.4 4.5 18.2 11.7a.75.75 0 0 1-.18 1.36l-4.92 1.24-2.25 4.65a.75.75 0 0 1-1.4-.15L5.4 5.4a.75.75 0 0 1 1-.9Z" />
    </BaseIcon>
  );
}

export function IconRect(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="4.2" y="5.4" width="15.6" height="13.2" rx="2.8" />
    </BaseIcon>
  );
}

export function IconEllipse(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="12" cy="12" r="7.4" />
    </BaseIcon>
  );
}

export function IconArrowUpRight(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M5.4 18.6 18.4 5.6" />
      <path d="M9.8 5.6h8.6v8.6" />
    </BaseIcon>
  );
}

export function IconArrowUpToLine(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M6 5.5h12" />
      <path d="M12 19V9.6" />
      <path d="M7.8 13.4 11.3 9.9a1 1 0 0 1 1.4 0l3.5 3.5" />
    </BaseIcon>
  );
}

export function IconSpotlight(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M8.4 4.4H6.8A2.4 2.4 0 0 0 4.4 6.8v1.6m11.2-4h1.6a2.4 2.4 0 0 1 2.4 2.4v1.6M4.4 15.6v1.6a2.4 2.4 0 0 0 2.4 2.4h1.6m11.2-4v1.6a2.4 2.4 0 0 1-2.4 2.4h-1.6" />
      <rect x="8" y="8.6" width="8" height="6.8" rx="1.8" />
    </BaseIcon>
  );
}

export function IconLaserPointer(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M11.6 9.5a2 2 0 0 1 2.83 0l.07.07a2 2 0 0 1 0 2.83l-7.2 7.2a1.8 1.8 0 0 1-2.55 0l-.35-.35a1.8 1.8 0 0 1 0-2.55l7.2-7.2Z" />
      <path d="m9.7 11.4 2.9 2.9" />
      <circle cx="18.2" cy="5.8" r="1.5" fill="currentColor" stroke="none" />
      <path d="M14.6 4.2v1.6M19.8 9.4h-1.6" />
    </BaseIcon>
  );
}

export function IconPen(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M15.8 4.8a2.35 2.35 0 0 1 3.32 3.32L9.2 18.04a2.2 2.2 0 0 1-1.02.56l-3.28.82a.65.65 0 0 1-.79-.79l.82-3.28a2.2 2.2 0 0 1 .56-1.02L15.8 4.8Z" />
      <path d="m13.6 7 3.32 3.32" />
    </BaseIcon>
  );
}

export function IconPin(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M12 20s5.8-4.9 5.8-9.9a5.8 5.8 0 1 0-11.6 0C6.2 15.1 12 20 12 20Z" />
      <circle cx="12" cy="10.1" r="2.1" />
    </BaseIcon>
  );
}

export function IconDownload(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4.4 15.2v1.6a2.8 2.8 0 0 0 2.8 2.8h9.6a2.8 2.8 0 0 0 2.8-2.8v-1.6" />
      <path d="M12 4.6v10.2" />
      <path d="M8.6 11.6 11.3 14.3a1 1 0 0 0 1.4 0l2.7-2.7" />
    </BaseIcon>
  );
}

export function IconUndo(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M8.6 5.8 5 9.4 8.6 13" />
      <path d="M5.4 9.4h9.1a4.3 4.3 0 1 1 0 8.6H11" />
    </BaseIcon>
  );
}

export function IconRedo(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M15.4 5.8 19 9.4 15.4 13" />
      <path d="M18.6 9.4H9.5a4.3 4.3 0 1 0 0 8.6H13" />
    </BaseIcon>
  );
}

export function IconBookmark(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M6 6.2A2 2 0 0 1 8 4.2h8a2 2 0 0 1 2 2v13.4l-6-3.6-6 3.6V6.2Z" />
    </BaseIcon>
  );
}

export function IconMoreHorizontal(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </BaseIcon>
  );
}

export function IconLink(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M10.4 13.6a3.8 3.8 0 0 0 5.4 0l2.6-2.6a3.8 3.8 0 1 0-5.4-5.4l-1.3 1.3" />
      <path d="M13.6 10.4a3.8 3.8 0 0 0-5.4 0l-2.6 2.6a3.8 3.8 0 0 0 5.4 5.4l1.3-1.3" />
    </BaseIcon>
  );
}

// ── 演讲演示控场与退出图标 ──

export function IconPresentation(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="3.8" y="4.6" width="16.4" height="11.6" rx="2.6" />
      <path d="M12 16.2v3.4M8.8 19.6h6.4" />
      <path d="m10.4 8.4 4 2-4 2V8.4Z" fill="currentColor" stroke="none" />
    </BaseIcon>
  );
}

export function IconEraser(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="m7.6 19.2-2.9-2.9a2 2 0 0 1 0-2.8l7.6-7.6a2 2 0 0 1 2.8 0l4.2 4.2a2 2 0 0 1 0 2.8l-6.3 6.3H7.6Z" />
      <path d="m10.3 8 5.7 5.7M13 19.2h6.4" />
    </BaseIcon>
  );
}

export function IconBlackout(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="3.8" y="4.6" width="16.4" height="11.6" rx="2.6" />
      <path d="M8.8 19.6h6.4M5 4.8l14 11.2" />
    </BaseIcon>
  );
}

export function IconMaximize(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4.5 9V6.5a2 2 0 0 1 2-2H9M15 4.5h2.5a2 2 0 0 1 2 2V9M19.5 15v2.5a2 2 0 0 1-2 2H15M9 19.5H6.5a2 2 0 0 1-2-2V15" />
    </BaseIcon>
  );
}

export function IconMinimize(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M9 4.5V7a2 2 0 0 1-2 2H4.5M19.5 9H17a2 2 0 0 1-2-2V4.5M15 19.5V17a2 2 0 0 1 2-2h2.5M4.5 15H7a2 2 0 0 1 2 2v2.5" />
    </BaseIcon>
  );
}

export function IconTarget(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="12" cy="12" r="7.6" />
      <circle cx="12" cy="12" r="2.6" />
    </BaseIcon>
  );
}

export function IconRefresh(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M19.2 11a7.4 7.4 0 1 0-1.9 5.9" />
      <path d="M19.4 6.4v4.8h-4.8" />
    </BaseIcon>
  );
}

export function IconLogOut(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M11 4.6H7a2.6 2.6 0 0 0-2.6 2.6v9.6A2.6 2.6 0 0 0 7 19.4h4" />
      <path d="M10.5 12h9.1" />
      <path d="M16.2 8.6 19.6 12l-3.4 3.4" />
    </BaseIcon>
  );
}
