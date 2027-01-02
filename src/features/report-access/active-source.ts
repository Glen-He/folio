/** 授权查询统一以 r 为汇报别名，$2、$3、$4 分别为来源类型、标识与授权纪元。
 * 属主校验取决于入口身份，必须由调用方单独处理。
 */
export const ACTIVE_SOURCE_SQL = `($2 = 'share' AND EXISTS (
            SELECT 1 FROM report_shares s
             WHERE s.id = $3 AND s.report_id = r.id
               AND s.access_epoch = $4 AND s.disabled_at IS NULL
               AND (s.expires_at IS NULL OR s.expires_at > NOW())
          ))
          OR ($2 = 'board' AND EXISTS (
            SELECT 1 FROM share_board_items i
            JOIN share_boards b ON b.id = i.board_id
             WHERE i.access_id = $3 AND i.report_id = r.id
               AND b.access_epoch = $4 AND b.disabled_at IS NULL
               AND (b.expires_at IS NULL OR b.expires_at > NOW())
          ))`;
