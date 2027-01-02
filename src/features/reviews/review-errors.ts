/**
 * 审阅与批注领域错误码与唯一中文文案源（对应 docs/standards/code-and-i18n.md）。
 * 业务层抛出结构化错误码与强类型 params，仅在 API 边界与客户端兜底处翻译为中文。
 */

type ReviewErrorParams = {
  OPERATION_CONFLICT: undefined;
  ACCESS_DENIED: undefined;
  REPORT_CHANGED: undefined;
  REVIEW_NOT_FOUND: undefined;
  REVIEW_PASSCODE_REQUIRED: undefined;
  REVIEW_PASSCODE_INVALID: undefined;
  REVIEW_UNLOCK_RATE_LIMITED: { retryAfter: number };
  REVIEW_WRITE_RATE_LIMITED: { retryAfter: number };
  REVIEW_LOCKED: undefined;
  REVIEW_LIMIT_REACHED: { max: number };
  ITEM_LIMIT_REACHED: { max: number };
  REPLY_LIMIT_REACHED: { max: number };
  ITEM_NOT_FOUND: undefined;
  ITEM_CHANGED: undefined;
  REPLY_NOT_FOUND: undefined;
  INVALID_TITLE: undefined;
  INVALID_PASSCODE_FORMAT: undefined;
  INVALID_ANCHOR: undefined;
  INVALID_BODY: undefined;
  BODY_REQUIRED: undefined;
  INVALID_CATEGORY: undefined;
  INVALID_RESOLUTION: undefined;
  INVALID_VERDICT: undefined;
  INVALID_SUMMARY: undefined;
  OWNER_ONLY_FORBIDDEN: undefined;
};

type ReviewErrorCode = keyof ReviewErrorParams;

type ParamsArg<C extends ReviewErrorCode> =
  ReviewErrorParams[C] extends undefined ? [] : [params: ReviewErrorParams[C]];

export class ReviewError<
  C extends ReviewErrorCode = ReviewErrorCode,
> extends Error {
  readonly code: C;
  readonly params: ReviewErrorParams[C];

  constructor(code: C, ...args: ParamsArg<C>) {
    super(`review error: ${code}`);
    this.name = "ReviewError";
    this.code = code;
    this.params = (args[0] ?? undefined) as ReviewErrorParams[C];
  }
}

/** 将结构化错误码映射为 HTTP 状态码与用户可读中文提示。 */
export function reviewErrorResponse<C extends ReviewErrorCode>(
  code: C,
  params: ReviewErrorParams[C],
): { status: number; message: string; retryAfter?: number } {
  switch (code) {
    case "OPERATION_CONFLICT":
      return { status: 409, message: "该操作已提交，请刷新核对当前记录" };
    case "REPORT_CHANGED":
      return {
        status: 409,
        message: "汇报已更新，请先复制未保存的内容，刷新后重新定位批注",
      };
    case "ACCESS_DENIED":
      return { status: 403, message: "当前链接已失效或无权访问该汇报" };
    case "REVIEW_NOT_FOUND":
      return { status: 404, message: "审阅记录不存在或已删除" };
    case "REVIEW_PASSCODE_REQUIRED":
      return { status: 403, message: "该审阅记录已加密，请输入 4 位密码解锁" };
    case "REVIEW_PASSCODE_INVALID":
      return { status: 401, message: "密码不正确，请核对后重试" };
    case "REVIEW_UNLOCK_RATE_LIMITED": {
      const p = params as ReviewErrorParams["REVIEW_UNLOCK_RATE_LIMITED"];
      return {
        status: 429,
        message: `密码尝试次数过多，请 ${p.retryAfter} 秒后再试`,
        retryAfter: p.retryAfter,
      };
    }
    case "REVIEW_WRITE_RATE_LIMITED": {
      const p = params as ReviewErrorParams["REVIEW_WRITE_RATE_LIMITED"];
      return {
        status: 429,
        message: `操作过于频繁，请 ${p.retryAfter} 秒后再试`,
        retryAfter: p.retryAfter,
      };
    }
    case "REVIEW_LOCKED":
      return {
        status: 409,
        message: "该审阅记录已归档，取消归档后方可编辑",
      };
    case "REVIEW_LIMIT_REACHED": {
      const p = params as ReviewErrorParams["REVIEW_LIMIT_REACHED"];
      return {
        status: 409,
        message: `每份汇报最多创建 ${p.max} 条审阅记录，请先清理旧记录`,
      };
    }
    case "ITEM_LIMIT_REACHED": {
      const p = params as ReviewErrorParams["ITEM_LIMIT_REACHED"];
      return {
        status: 409,
        message: `单条审阅记录最多添加 ${p.max} 条批注`,
      };
    }
    case "REPLY_LIMIT_REACHED": {
      const p = params as ReviewErrorParams["REPLY_LIMIT_REACHED"];
      return {
        status: 409,
        message: `单条批注最多添加 ${p.max} 条回复`,
      };
    }
    case "ITEM_CHANGED":
      return { status: 409, message: "批注已变更，请重新打开审阅记录" };
    case "ITEM_NOT_FOUND":
      return { status: 404, message: "批注不存在或已删除" };
    case "REPLY_NOT_FOUND":
      return { status: 404, message: "回复不存在或已删除" };
    case "INVALID_TITLE":
      return { status: 400, message: "审阅人姓名需为 1–40 字" };
    case "INVALID_PASSCODE_FORMAT":
      return { status: 400, message: "密码需为 4 位数字或字母" };
    case "INVALID_ANCHOR":
      return { status: 400, message: "标注位置无效，请重新在页面中框选或定位" };
    case "INVALID_BODY":
      return { status: 400, message: "批注内容不能超过 2000 字" };
    case "BODY_REQUIRED":
      return { status: 400, message: "请输入批注或回复内容" };
    case "INVALID_CATEGORY":
      return { status: 400, message: "批注类型无效" };
    case "INVALID_RESOLUTION":
      return { status: 400, message: "处理状态无效" };
    case "INVALID_VERDICT":
      return { status: 400, message: "审阅结论无效" };
    case "INVALID_SUMMARY":
      return { status: 400, message: "审阅总评不能超过 2000 字" };
    case "OWNER_ONLY_FORBIDDEN":
      return { status: 403, message: "仅汇报作者可设置仅自己可见" };
  }
}

/** 客户端在网络异常或响应不可解析时的统一兜底中文文案。 */
export const REVIEW_CLIENT_FALLBACK_COPY = {
  unknownResult: "暂时无法确认提交结果，请用相同内容重试或刷新核对",
  networkError: "网络异常，请稍后重试",
  loadFailed: "审阅记录加载失败，请重试",
  saveFailed: "保存失败，请稍后重试",
  deleteFailed: "删除失败，请稍后重试",
  unlockFailed: "解锁失败，请稍后重试",
  copyFailed: "复制失败，请手动复制",
} as const;
