import { z } from "zod";
import { isOrderItem, type ReportOrderItem } from "./report-order";

const order = z.array(z.custom<ReportOrderItem>(isOrderItem));
export const reorderInput = z.strictObject({ items: order, baseItems: order });
