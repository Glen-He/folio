/** 系统头只读取这些平台角色，接收端按对应的 CSS 属性校验。 */
export const REPORT_HEADER_ROLES = {
  surface: "color",
  "control-hover": "color",
  "text-primary": "color",
  "text-secondary": "color",
  "text-on-fill": "color",
  accent: "color",
  "accent-hover": "color",
  "border-subtle": "color",
  "control-height": "height",
  "radius-pill": "border-radius",
  "space-1": "gap",
  "space-4": "padding",
  "font-weight-medium": "font-weight",
  "font-size-body": "font-size",
  "line-height-body": "line-height",
} as const;
