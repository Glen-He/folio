"use client";

import { useState, useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** 每次挂载只取一次浏览器初值。服务端和水合首帧共用 undefined，之后由用户操作接管。 */
export function useClientSnapshot<T>(read: () => T) {
  const [snapshot] = useState(() => typeof window === "undefined" ? undefined : read());
  return useSyncExternalStore(subscribe, () => snapshot, () => undefined);
}
