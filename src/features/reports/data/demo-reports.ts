import type { PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { newRevisionId } from "../report-capability";
import type { DemoTemplateKey } from "../storage/report-storage";

export interface DemoTemplate {
  tplDir: DemoTemplateKey; // 服务端掌管的模板白名单 key
  title: string;
  date: string; // YYYY-MM-DD
  tag: string;
  tagColor: string; // features/reports/tag-colors.ts 7 色板之一
  description: string;
  keywords: string;
}

/** 在创建访客租约的事务里写入模板引用。 */
export async function insertDemoReports(
  client: PoolClient,
  userId: string,
  ordered: readonly DemoTemplate[],
) {
  const values: unknown[] = [];
  const rows = ordered.map((template, sortOrder) => {
    const offset = values.length;
    values.push(
      randomUUID(),
      userId,
      `demo_${randomUUID().slice(0, 8)}`,
      newRevisionId(),
      template.title,
      template.date,
      template.tag,
      template.tagColor,
      template.description,
      template.keywords,
      sortOrder,
      template.tplDir,
    );
    return `(${Array.from({ length: 12 }, (_, i) => `$${offset + i + 1}`).join(", ")})`;
  });
  await client.query(
    `INSERT INTO reports
         (id, user_id, slug, revision_id, title, date, tag, tag_color,
          description, keywords, sort_order, template_key)
       VALUES ${rows.join(", ")}`,
    values,
  );
}
