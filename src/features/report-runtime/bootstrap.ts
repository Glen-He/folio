import { registry } from "./registry";
import { pdf } from "./pdf";

/** 先于作者脚本登记视图与附件事件。 */
export function mount(token: string) {
  registry();
  pdf(token);
}
