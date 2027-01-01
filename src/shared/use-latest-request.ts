import { useCallback, useEffect, useRef } from "react";

/** 同一任务只保留最后一次读取，重新请求和卸载时取消旧请求。 */
export function useLatestRequest() {
  const current = useRef<AbortController | null>(null);
  const cancel = useCallback(() => {
    current.current?.abort();
    current.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);
  const start = useCallback(() => {
    cancel();
    current.current = new AbortController();
    return current.current.signal;
  }, [cancel]);
  return { start, cancel };
}
