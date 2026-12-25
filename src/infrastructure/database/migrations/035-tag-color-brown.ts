import type { Migration } from "./migration";

// ── v35：标签色板第 7 色由灰（#F1F5F9）切换为暖棕（#F3E8DD）──
// 先移除旧约束再迁移存量记录，最后以同名重建约束，确保线上存量数据无缝升级。
export const TAG_COLOR_BROWN: Migration = {
  version: 35,
  name: "tag-color-brown",
  statements: [
    `ALTER TABLE reports DROP CONSTRAINT reports_tag_color_palette`,
    `UPDATE reports SET tag_color = '#F3E8DD' WHERE tag_color = '#F1F5F9'`,
    `ALTER TABLE reports
       ADD CONSTRAINT reports_tag_color_palette
       CHECK (tag_color IN (
         '#FEE2E2', '#FFEDD5', '#FEF3C7', '#DCFCE7',
         '#DBEAFE', '#F3E8FF', '#F3E8DD'
       ))`,
  ],
};
