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
    <BaseIcon defaultStrokeWidth={1.8} {...props}>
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
      <path d="M4 15.5v1.5a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-1.5" />
      <path d="M12 15V4.8" />
      <path d="M8.5 8 11.3 5.2a1 1 0 0 1 1.4 0L15.5 8" />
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
      <path d="M5 6.8h14" />
      <path d="M9.5 6.8V5.4A1.4 1.4 0 0 1 10.9 4h2.2a1.4 1.4 0 0 1 1.4 1.4v1.4" />
      <path d="M6.8 6.8l.75 9.7A2.6 2.6 0 0 0 10.15 19h3.7a2.6 2.6 0 0 0 2.6-2.5l.75-9.7" />
      <path d="M10.3 10.6v4.6M13.7 10.6v4.6" />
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
      <rect x="3" y="5" width="18" height="14" rx="3.2" />
      <path d="m4.2 7.2 6.4 4.7a2.4 2.4 0 0 0 2.8 0l6.4-4.7" />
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
      <path d="M3.5 12.6a1.4 1.4 0 0 1 0-1.2C5.1 8.5 8.2 6.2 12 6.2s6.9 2.3 8.5 5.2a1.4 1.4 0 0 1 0 1.2c-1.6 2.9-4.7 5.2-8.5 5.2s-6.9-2.3-8.5-5.2Z" />
      <circle cx="12" cy="12" r="2.6" />
    </BaseIcon>
  );
}

export function IconEyeOff(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4.2 4.2 19.8 19.8" />
      <path d="M10.5 10.6a2.6 2.6 0 0 0 3.2 3.2" />
      <path d="M9.8 6.5A9.2 9.2 0 0 1 12 6.2c3.8 0 6.9 2.3 8.5 5.2a1.4 1.4 0 0 1 0 1.2 11.5 11.5 0 0 1-2.2 2.8" />
      <path d="M14.4 17.4A9 9 0 0 1 12 17.8c-3.8 0-6.9-2.3-8.5-5.2a1.4 1.4 0 0 1 0-1.2 11.8 11.8 0 0 1 2.9-3.4" />
    </BaseIcon>
  );
}

export function IconKey(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="8" cy="14.5" r="3.8" />
      <path d="m10.8 11.7 8-8" />
      <path d="m16.2 6.3 2.5 2.5M13.5 9l2.3 2.3" />
    </BaseIcon>
  );
}

export function IconGift(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="4.5" y="10" width="15" height="10.2" rx="2.6" />
      <rect x="3.5" y="6.8" width="17" height="3.4" rx="1.5" />
      <path d="M12 6.8v13.4" />
      <path d="M12 6.8H9.2a2 2 0 1 1 0-4c1.8 0 2.8 2.2 2.8 4Zm0 0h2.8a2 2 0 1 0 0-4c-1.8 0-2.8 2.2-2.8 4Z" />
    </BaseIcon>
  );
}

export function IconMonitor(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="3" y="4" width="18" height="13" rx="3" />
      <path d="M8.5 20.2h7M12 17v3.2" />
    </BaseIcon>
  );
}

export function IconSmartphone(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="6.2" y="2.8" width="11.6" height="18.4" rx="3" />
      <path d="M10.2 17.8h3.6" />
    </BaseIcon>
  );
}

export function IconClock(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="12" cy="12" r="8.8" />
      <path d="M12 7.5v4.2a1 1 0 0 0 .45.84l2.85 1.9" />
    </BaseIcon>
  );
}

export function IconCalendar(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="3.2" y="5" width="17.6" height="15.8" rx="3.2" />
      <path d="M3.2 9.8h17.6M8 3.2v3.4M16 3.2v3.4" />
    </BaseIcon>
  );
}

// ── 内容、文档与状态图标 ──

export function IconLightbulb(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M9.2 17.2h5.6M10 20.2h4" />
      <path d="M12 3.2a6.2 6.2 0 0 0-3.7 11.17c.58.45.95 1.13 1 1.88v.25a.7.7 0 0 0 .7.7h4a.7.7 0 0 0 .7-.7v-.25c.05-.75.42-1.43 1-1.88A6.2 6.2 0 0 0 12 3.2Z" />
    </BaseIcon>
  );
}

export function IconContents(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M8 5.5h13M8 12h13M8 18.5h13" />
      <path d="M3 5.5h.5M3 12h.5M3 18.5h.5" strokeWidth="2.6" />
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
      <circle cx="12" cy="12" r="8.8" />
      <path d="M12 11.4v4.4" />
      <circle cx="12" cy="8.2" r="1" fill="currentColor" stroke="none" />
    </BaseIcon>
  );
}

export function IconAlertTriangle(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M10.1 4.6a2.2 2.2 0 0 1 3.8 0l6.6 11.6A2.2 2.2 0 0 1 18.6 19.5H5.4a2.2 2.2 0 0 1-1.9-3.3L10.1 4.6Z" />
      <path d="M12 9.2v4.3" />
      <circle cx="12" cy="16.4" r="1" fill="currentColor" stroke="none" />
    </BaseIcon>
  );
}

// ── 审阅与截图式标注工具图标 ──

export function IconMessageSquare(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M5 6.8A2.8 2.8 0 0 1 7.8 4h8.4A2.8 2.8 0 0 1 19 6.8v7.4a2.8 2.8 0 0 1-2.8 2.8h-4.7l-3.6 3a.6.6 0 0 1-.98-.46V17H7.8A2.8 2.8 0 0 1 5 14.2V6.8Z" />
      <path d="M9 9.5h6M9 12.8h3.8" />
    </BaseIcon>
  );
}

export function IconPointer(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M7.3 5.2 17.7 11.8a.75.75 0 0 1-.18 1.36l-4.55 1.18-2.1 4.2a.75.75 0 0 1-1.4-.15L6.3 6.08a.75.75 0 0 1 1-.88Z" />
    </BaseIcon>
  );
}

export function IconRect(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="4.25" y="5.75" width="15.5" height="12.5" rx="2.6" />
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
      <path d="M5.8 18.2 17.8 6.2" />
      <path d="M9.6 6.2h8.2v8.2" />
    </BaseIcon>
  );
}

export function IconSpotlight(props: IconProps) {
  return <BaseIcon {...props}>
    <path d="M8 3H6a3 3 0 0 0-3 3v2m13-5h2a3 3 0 0 1 3 3v2M3 16v2a3 3 0 0 0 3 3h2m13-5v2a3 3 0 0 1-3 3h-2"/>
    <rect x="7" y="8" width="10" height="8" rx="2"/>
  </BaseIcon>;
}

export function IconLaserPointer(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="m3 18 8-8 3 3-8 8-3-3Zm6-6 3 3m3-6 2-2M12 6V3m6 9h3" />
      <circle cx="19.5" cy="4.5" r="1.6" fill="currentColor" stroke="none" />
    </BaseIcon>
  );
}

export function IconPen(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M15.15 6.15a1.91 1.91 0 0 1 2.7 2.7L9.45 17.25 5.6 18.4l1.15-3.85 8.4-8.4Z" />
      <path d="m13.15 8.15 2.7 2.7" />
    </BaseIcon>
  );
}

export function IconPin(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M12 19.7s5.6-4.8 5.6-9.6a5.6 5.6 0 1 0-11.2 0c0 4.8 5.6 9.6 5.6 9.6Z" />
      <circle cx="12" cy="10.1" r="2" />
    </BaseIcon>
  );
}

export function IconUnlock(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="4.5" y="10.5" width="15" height="10" rx="3" />
      <path d="M8 10.5V7.8a4 4 0 0 1 7.6-1.7" />
    </BaseIcon>
  );
}

export function IconDownload(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4 15.5v1.5a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-1.5" />
      <path d="M12 4.8V15" />
      <path d="M8.5 11.8 11.3 14.6a1 1 0 0 0 1.4 0l2.8-2.8" />
    </BaseIcon>
  );
}

export function IconUndo(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M8.6 4.8 5 8.4l3.6 3.6" />
      <path d="M5.4 8.4h9.1a4.3 4.3 0 1 1 0 8.6H11" />
    </BaseIcon>
  );
}

export function IconRedo(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M15.4 4.8 19 8.4l-3.6 3.6" />
      <path d="M18.6 8.4H9.5a4.3 4.3 0 1 0 0 8.6H13" />
    </BaseIcon>
  );
}

export function IconBookmark(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M6.6 6.3a1.5 1.5 0 0 1 1.5-1.5h7.8a1.5 1.5 0 0 1 1.5 1.5v12.9l-5.4-3.3-5.4 3.3V6.3Z" />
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
