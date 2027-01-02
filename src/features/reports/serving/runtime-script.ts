import runtime from "./report.runtime";

/** 构建产物不含请求数据。令牌仅传给局部入口，不能改变脚本或标签边界。 */
export function runtimeScript(entry: keyof typeof runtime, token: string): string {
  const argument = JSON.stringify(token).replaceAll("<", "\\u003c");
  return `<script>(()=>{${runtime[entry]}\nbridge.mount(${argument});})();</script>`;
}
