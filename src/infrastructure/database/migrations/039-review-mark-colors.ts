import type { Migration } from "./migration";

// 冻结本次迁移的色板与平局顺序，后续 UI 换色不改变已发布迁移的校验和。
function normalizeColor(path: string): string {
  return `WITH source AS (
    SELECT id, anchor_payload #>> '{${path}}' AS color FROM report_review_items
  ), mapped AS (
    SELECT id, CASE color
      WHEN 'ochre' THEN 'warning'
      WHEN 'brown' THEN 'danger'
      ELSE (
        SELECT name FROM (VALUES
          (1,'danger','ff3b30'), (2,'warning','fa6500'), (3,'rose','ff2d69'),
          (4,'magenta','e337ca'), (5,'purple','914bff'), (6,'indigo','5d5fff'), (7,'accent','0084ff')
        ) AS palette(position, name, hex)
        ORDER BY (
          SELECT sum(power(get_byte(decode(substr(color, 2), 'hex'), channel)
                         - get_byte(decode(hex, 'hex'), channel), 2))
          FROM generate_series(0, 2) AS channel
        ), position LIMIT 1
      ) END AS name
    FROM source WHERE color IN ('ochre', 'brown') OR color ~ '^#[a-fA-F0-9]{6}$'
  )
  UPDATE report_review_items AS item
     SET anchor_payload = jsonb_set(item.anchor_payload, '{${path}}', to_jsonb(mapped.name))
    FROM mapped WHERE item.id = mapped.id`;
}

export const REVIEW_MARK_COLORS: Migration = {
  version: 39,
  name: "review-mark-colors",
  statements: [normalizeColor("color"), normalizeColor("previousAnchor,payload,color")],
};
