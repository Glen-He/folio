/** 只观察作者库创建的视图，不替换其绘制、相机或交互实现。 */
export function registry() {
  document.currentScript?.remove();
  const map: NonNullable<Window["__viewer3DmolRegistry"]> = new WeakMap();
  window.__viewer3DmolRegistry = map;
  const wrapped = new WeakSet();
  function wrap(lib: unknown) {
    if (!lib || typeof lib !== "object" || wrapped.has(lib)) return lib;
    const proxy = new Proxy(lib, {
      get(target, prop) {
        const original = Reflect.get(target, prop);
        if (prop !== "createViewer" || typeof original !== "function") return original;
        return (...args: unknown[]) => {
          const viewer = original.apply(target, args);
          try {
            const el = args[0];
            const node =
              typeof el === "string"
                ? document.getElementById(el)
                : el instanceof Element
                  ? el
                  : el && typeof el === "object" && "0" in el
                    ? el[0]
                    : null;
            if (node instanceof Element && viewer) {
              map.set(node, viewer);
              window.dispatchEvent(new Event("viewer-camera-registered"));
            }
          } catch {
            /* 观察失败不影响作者视图 */
          }
          return viewer;
        };
      },
    });
    wrapped.add(proxy);
    return proxy;
  }
  for (const name of ["$3Dmol", "3Dmol"]) {
    let value = wrap(Reflect.get(window, name));
    try {
      Object.defineProperty(window, name, {
        configurable: true,
        get: () => value,
        set: (next: unknown) => {
          value = wrap(next);
        },
      });
    } catch {
      /* 作者已锁定全局属性 */
    }
  }
}
