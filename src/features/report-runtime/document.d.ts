interface Window {
  __viewer3DmolRegistry?: WeakMap<
    Element,
    { getView(): number[]; setView(view: number[]): void; render?(): void }
  >;
  $3Dmol?: { createViewer?: unknown };
  echarts?: {
    getInstanceByDom(
      node: Element,
    ): { isDisposed(): boolean; getWidth(): number; getHeight(): number } | undefined;
  };
  reportUI?: {
    capture?(node: Element): unknown;
    sortState?(node: Element): unknown;
    applySort?(node: Element, sort: unknown): void;
    restore?(node: Element, widgets: unknown): void;
    locate?(key: string): HTMLElement | null;
    resetCharts?(node: Element): void;
    openSource?(id: string): boolean;
    rank?(terms: string[], code: string, name: string): number;
  };
}
