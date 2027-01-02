import type { ReviewIframeEvent } from "@/features/report-protocol/review-event";
import type {
  ReadingPosition,
} from "@/features/report-protocol/report-review-protocol";
import { createPreflight } from "./preflight";
import { docRectOf, normText, closestTarget, isOwnNode, scrollX, scrollY } from "./document-geometry";
import {
  captureCamera,
  viewerNodes,
  parsePagerSpan,
  restorePageState,
  type Camera,
  type createCameraRestorer,
} from "./camera";
import { collectTextMap, rangeForMatch, pagerSel } from "./text-map";
import { textMatches } from "./text-matches";
import { getHeadings, findEnclosingCard, cleanSummaryKey, findDetailsBySummary } from "./anchors";
import { readState, type Filters } from "./reading-state";
type ReturnPoint = {
  filters: Filters;
  x: number;
  y: number;
  pages: [Element, number, number][];
  details: [HTMLDetailsElement, boolean, string, Element | null][];
  cameras: [Element, Camera][];
};

export function createReading({
  emit,
  reviewEnabled,
  layer,
  ready,
  scheduleRender,
  cameras,
}: {
  emit: (event: ReviewIframeEvent) => void;
  reviewEnabled: () => boolean;
  layer: () => ShadowRoot | undefined;
  ready: () => boolean;
  scheduleRender: () => void;
  cameras: ReturnType<typeof createCameraRestorer>;
}) {
  const { restoreCameraViewIn, clearCameraRestores } = cameras;
  let headings: ReturnType<typeof getHeadings> = [],
    readingTimer: number | null = null,
    readingEpoch = 0;
  const returnPoints: ReturnPoint[] = [];
  // 只在正文跨过固定距离时通知父页，独立于章节解析、进度采样和延迟脚本。
  const backToTopDistance = 320;
  let backToTopVisible: boolean | undefined;
  function syncBackToTop(force?: boolean) {
    const visible = window.scrollY >= backToTopDistance;
    if (!force && visible === backToTopVisible) return;
    backToTopVisible = visible;
    emit({ type: "back-to-top-visibility", visible: visible });
  }
  window.addEventListener(
    "scroll",
    function () {
      syncBackToTop(false);
    },
    { passive: true },
  );
  window.addEventListener("pageshow", function () {
    syncBackToTop(true);
  });
  // 优先定位阅读区内有稳定编号的条目，普通内容记录版本内的结构序号。
  function landmarks(root: Element) {
    return controls(
      root,
      "[data-entry-key],article.hit,details:not(.hit > details),tbody > tr,figure,h3,[_echarts_instance_]",
    ).filter(function (e) {
      return !e.closest("dialog,template");
    });
  }
  function landmark(
    root: Element,
  ): { key?: string; index: number; offset: number; name: string } | null {
    let best: { key?: string; index: number; offset: number; name: string } | null = null,
      distance = Infinity;
    landmarks(root).forEach(function (el, i) {
      if (el.closest("[hidden]")) return;
      const r = el.getBoundingClientRect();
      if (!r.height || r.bottom <= 0 || r.top >= innerHeight) return;
      let score = Math.abs(r.top - innerHeight * 0.28);
      if (r.top < innerHeight * 0.28 && r.bottom > innerHeight * 0.28) score = 0;
      // 筛选到单行后，附近的标题不能抢走分享目标。上下边缘刚露出的行除外。
      const key = el.closest<HTMLElement>("[data-entry-key]")?.dataset.entryKey;
      if (key && r.bottom >= innerHeight * 0.15 && r.top <= innerHeight * 0.75) score -= innerHeight;
      if (score >= distance) return;
      distance = score;
      const title = el.querySelector("summary,figcaption,th,td") || el;
      best = {
        key,
        index: i,
        offset: Math.round(r.top),
        name: ((title instanceof HTMLElement ? title.innerText : title.textContent) || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 36),
      };
    });
    return best;
  }
  // 只累计阅读区主动滚动的实际位移，忽略续读、导航定位与浮层内滚动。
  let readingScrollStart: number | null = null;
  function beginReadingScroll(e: WheelEvent | KeyboardEvent | TouchEvent | PointerEvent) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || readingScrollStart !== null) return;
    if (
      e instanceof KeyboardEvent &&
      (!["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(e.key) ||
        closestTarget(e.target, "input,textarea,select,[contenteditable]"))
    )
      return;
    readingScrollStart = scrollY();
  }
  (["wheel", "touchstart", "keydown"] as const).forEach(function (name) {
    window.addEventListener(name, beginReadingScroll, { passive: true });
  });
  function readingSearches(root: Element) {
    return searchInputs(root)
      .slice(0, 32)
      .map(function (e) {
        return e.value.length <= 240 ? e.value : "";
      });
  }
  function readingPosition(jumped?: boolean) {
    if (!ready()) return;
    const y = Math.round(scrollY());
    let index = 0,
      top = 0;
    if (jumped) readingScrollStart = null;
    // 手动滚回栈顶返回点附近且页面状态一致时，说明读者已回到原处，自动清理该返回点。
    if (!jumped && readingScrollStart !== null && returnPoints.length) {
      const topPoint = returnPoints.at(-1);
      if (
        topPoint &&
        Math.abs(y - topPoint.y) <= 120 &&
        Math.abs(y - readingScrollStart) >= 200 &&
        sameViewState(snapshotPosition(), topPoint)
      ) {
        returnPoints.pop();
        readingScrollStart = null;
      }
    }
    // 从主动滚动的起点算净位移，往返查看同段不累计路程。
    const scrollScreens =
      readingScrollStart === null ? null : Math.abs(y - readingScrollStart) / Math.max(1, innerHeight);
    const atEnd = y > 0 && y + innerHeight >= document.documentElement.scrollHeight - 2;
    for (let i = 0; i < headings.length; i++) {
      const r = headings[i].el.getBoundingClientRect();
      if (!atEnd && r.top > Math.min(140, innerHeight * 0.25)) break;
      if (r.height) {
        index = i;
        top = Math.round(r.top + y);
      }
    }
    const root = readingRoot(index),
      target = landmark(root),
      searches = readingSearches(root);
    emit({
      type: "reading-position",
      position: {
        searches: searches,
        label: target?.name,
        y: y,
        sectionIndex: index,
        offset: y - top,
        state: readingState(root, target),
      },
      jumped: !!jumped,
      scrollScreens: scrollScreens,
      depth: returnPoints.length,
    });
  }
  function searchInputs(root: Element) {
    return controls(root, 'input[type="search"]').filter(
      (e): e is HTMLInputElement => e instanceof HTMLInputElement && !e.closest("dialog"),
    );
  }
  const groupSel = ".segments,[role=group]:has(>button[data-value][aria-pressed])";
  function controls<K extends string>(root: Element, sel: K) {
    return Array.from(
      root.querySelectorAll<
        K extends keyof HTMLElementTagNameMap ? HTMLElementTagNameMap[K] : HTMLElement
      >(sel),
    ).filter(function (el) {
      return !isOwnNode(el);
    });
  }
  function readingRoot(i: number) {
    const h = headings[i];
    return (h && findEnclosingCard(h.el)) || document.body;
  }
  function filtersOf(root: Element, local: boolean) {
    return {
      widgets: window.reportUI?.capture?.(root),
      sort: window.reportUI?.sortState?.(root),
      s: controls(root, "select").map(function (s) {
        return s.selectedIndex;
      }),
      g: controls(root, groupSel).map(function (g) {
        return controls(g, "button[aria-pressed]").findIndex(function (b) {
          return b.getAttribute("aria-pressed") === "true";
        });
      }),
      q: local
        ? searchInputs(root).map(function (e) {
            return e.value;
          })
        : [],
    };
  }
  function readingState(root: Element, anchor: ReturnType<typeof landmark>) {
    const data = {
      ...filtersOf(root, false),
      key: anchor?.key,
      a: anchor ? [anchor.index, anchor.offset] : undefined,
      p: controls(root, pagerSel).map(function (b) {
        return parsePagerSpan(b)?.page || 1;
      }),
      open: controls(root, "[data-entry-key] > details[open]").map(
        (d) => d.parentElement?.dataset.entryKey,
      ),
      d: controls(root, "details").flatMap(function (d, i) {
        return d.open ? [i] : [];
      }),
    };
    const target = viewerNodes(root).find(function (v) {
      const r = v.getBoundingClientRect();
      return r.height && r.bottom > 0 && r.top < innerHeight;
    });
    if (target) {
      const fp = captureCamera(target, target, root);
      if (fp.cameraView)
        Object.assign(data, {
          c: [
            fp.viewerIndex,
            fp.cameraView.map(function (v) {
              return +v.toFixed(5);
            }),
            fp.cameraMode || "",
          ],
        });
    }
    const json = JSON.stringify(data);
    return json.length <= 2400 ? json : "";
  }
  function setFilters(root: Element, data: Filters | null) {
    window.reportUI?.applySort?.(root, data?.sort);
    controls(root, groupSel).forEach(function (g, i) {
      const b = controls(g, "button[aria-pressed]")[data ? data.g[i] : 0];
      if (b instanceof HTMLButtonElement && !b.disabled && b.getAttribute("aria-pressed") === "false")
        b.click();
    });
    controls(root, "select").forEach(function (s, i) {
      const j = data ? data.s[i] : 0;
      if (s.options[j] && s.selectedIndex !== j) {
        s.selectedIndex = j;
        s.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    // 先展开所属组件，再填入本机查询。输入事件会重置分页，最后恢复组件的页码。
    const widgets = data?.widgets;
    window.reportUI?.restore?.(root, widgets);
    let searched = false;
    searchInputs(root).forEach(function (e, i) {
      const q = data ? (data.q[i] ?? "") : "";
      if (typeof q === "string" && e.value !== q) {
        searched = true;
        e.value = q;
        e.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    if (searched && widgets) window.reportUI?.restore?.(root, widgets);
  }
  // 分页与折叠会在下一帧补偿布局，随后按更新后的坐标定位。新操作使旧任务失效。
  function afterReadingLayout(epoch: number, fn: () => void) {
    requestAnimationFrame(function () {
      if (epoch !== readingEpoch) return;
      requestAnimationFrame(function () {
        if (epoch === readingEpoch) fn();
      });
    });
  }
  ["wheel", "touchstart", "pointerdown", "keydown"].forEach(function (event) {
    window.addEventListener(
      event,
      function (e) {
        if (e instanceof KeyboardEvent && ["Control", "Meta", "Alt", "Shift"].includes(e.key)) return;
        readingEpoch++;
        clearCameraRestores();
      },
      { passive: true, capture: true },
    );
  });
  function restoreReading(pos: ReadingPosition) {
    readingScrollStart = null;
    const root = readingRoot(pos.sectionIndex),
      data = readState(pos.state),
      h = headings[pos.sectionIndex];
    clearCameraRestores();
    const epoch = ++readingEpoch;
    let anchor: Element | null | undefined = null;
    if (data) {
      const local =
        Array.isArray(pos.searches) &&
        pos.searches.length <= 32 &&
        pos.searches.every(function (t: unknown) {
          return typeof t === "string" && t.length <= 240;
        });
      setFilters(root, { ...data, q: local ? (pos.searches ?? []) : [] });
      data.p.forEach(function (page: number, i: number) {
        restorePageState(root, page, i);
      });
      if (data.a) {
        anchor = data.key ? window.reportUI?.locate?.(data.key) : landmarks(root)[data.a[0]];
        if (data.key && anchor && !local) flashReading(anchor);
        if (anchor && !anchor.getClientRects().length) revealPage(anchor);
      }
      controls(root, "details").forEach(function (d, i) {
        d.open =
          d.parentElement?.hasAttribute("data-entry-key") && Array.isArray(data.open)
            ? data.open.includes(d.parentElement.dataset.entryKey ?? "")
            : data.d.includes(i);
      });
    }
    function align() {
      if (epoch !== readingEpoch) return;
      window.scrollTo({
        top: Math.max(
          0,
          anchor?.getClientRects().length
            ? docRectOf(anchor).top - (data?.a?.[1] ?? 0)
            : h && pos.sectionIndex > 0
              ? docRectOf(h.el).top + pos.offset
              : pos.y,
        ),
        behavior: "instant",
      });
      scheduleReading();
    }
    align();
    readingPosition(false);
    afterReadingLayout(epoch, function () {
      align();
      const c = data?.c;
      if (c) restoreCameraViewIn(root, { viewerIndex: c[0], cameraView: c[1], cameraMode: c[2] }, true);
    });
  }
  function resetSection(index: number) {
    if (!headings[index]) return;
    const beforeSnap = snapshotPosition();
    const root = readingRoot(index),
      before = scrollY(),
      epoch = readingEpoch;
    setFilters(root, null);
    controls(root, pagerSel).forEach(function (_, i) {
      restorePageState(root, 1, i);
    });
    controls(root, "details").forEach(function (d) {
      d.open = false;
    });
    controls(root, '[data-ui-kind="camera-reset"]').forEach(function (b) {
      if (b instanceof HTMLButtonElement && b.offsetWidth && !b.disabled) b.click();
    });
    window.reportUI?.resetCharts?.(root);
    afterReadingLayout(epoch, function () {
      const r = docRectOf(root);
      window.scrollTo({
        top: Math.min(before, Math.max(r.top - 16, r.top + r.height - innerHeight)),
        behavior: "instant",
      });
      const afterSnap = snapshotPosition();
      if (Math.abs(afterSnap.y - beforeSnap.y) >= 160 || !sameViewState(beforeSnap, afterSnap)) {
        commitReturnPoint(beforeSnap, false);
      }
      scheduleReading();
    });
  }
  function revealPage(node: Element) {
    const root = findEnclosingCard(node) || node.closest(".card,section") || document.body;
    function hidden() {
      return !!node.closest("[hidden]") || !node.getClientRects().length;
    }
    if (!hidden()) return true;
    const entry = node.closest<HTMLElement>("[data-entry-key]");
    if (entry?.dataset.entryKey && window.reportUI?.locate?.(entry.dataset.entryKey) && !hidden())
      return true;
    const bars = controls(root, pagerSel);
    if (!bars.length) return false;
    setFilters(root, null);
    for (let i = 0; i < bars.length && hidden(); i++) {
      const pager = parsePagerSpan(bars[i]);
      if (!pager) continue;
      for (let j = 1; j <= Math.min(200, pager.total) && hidden(); j++) {
        restorePageState(root, j, i);
      }
    }
    return !hidden();
  }
  // 短暂高亮由动画层托管，重复定位不会把上一次高亮写回汇报的内联样式。
  function flashReading(node: Element) {
    const outline = "2px solid var(--accent, Highlight)";
    node.animate([{ outline }, { outline }], 1800);
  }
  function jumpElement(node: Element | null | undefined) {
    if (!node) return false;
    for (let parent: Element | null = node; parent; parent = parent.parentElement)
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    revealPage(node);
    node.scrollIntoView({ block: "center", behavior: "instant" });
    flashReading(node);
    return true;
  }
  function openRecord(id: string) {
    if (!id) return false;
    const source = document.getElementById(id);
    if (source?.matches("template[data-report-source]")) return window.reportUI?.openSource?.(id);
    return jumpElement(window.reportUI?.locate?.(id));
  }
  // 快览沿用实际定位。片段只在当前预览框读取，不写入浏览进度。
  window.addEventListener(
    "load",
    function () {
      const hash = new URLSearchParams(location.hash.slice(1));
      if (!hash.has("quick")) return;
      if (hash.has("find"))
        revealSearch((hash.get("find") ?? "").slice(0, 120), 0, false, Number(hash.get("hit")));
      else openRecord(hash.get("entry") || hash.get("source") || "");
    },
    { once: true },
  );
  let findRows: string[] = [],
    findText = "",
    findQuery = "",
    findIndex = -1,
    findStyle: HTMLStyleElement | undefined,
    findTimer: number | undefined,
    findOrigin: ReturnPoint | null = null,
    findActive = false,
    landingY: number | null = null;
  function findResult(current: number, total: number) {
    const changed =
      findOrigin &&
      returnPoints.at(-1) === findOrigin &&
      JSON.stringify(findOrigin.filters) !== JSON.stringify(filtersOf(document.body, true));
    emit({
      type: "find-result",
      query: findText,
      current: current,
      total: total,
      filtersChanged: !!changed,
      rows: findRows.slice(0, 40),
    });
  }
  // 首页命中允许停留核对。离开附近才收起，折返时取消计时。
  function updateLanding() {
    clearTimeout(findTimer);
    if (
      landingY !== null &&
      readingScrollStart !== null &&
      Math.abs(scrollY() - landingY) >= innerHeight
    )
      findTimer = window.setTimeout(clearFind, 1200);
  }
  function clearFind() {
    landingY = null;
    clearTimeout(findTimer);
    if (window.CSS?.highlights) CSS.highlights.delete("viewer-find");
    findStyle?.remove();
  }
  // 查找与划词批注共用原始文本偏移。行内标签连续拼接，块之间才插入分隔。
  function revealSearch(text: string, step?: number, interactive?: boolean, hit?: number) {
    clearFind();
    findRows = [];
    findText = text;
    const needle = normText(text).toLowerCase();
    findActive = !!interactive;
    if (!needle) {
      findQuery = "";
      findIndex = -1;
      if (!interactive) findOrigin = null;
      return;
    }
    const { nodes, content } = collectTextMap(document.body, true);
    const textHits = Array.from(textMatches(content, needle, "gi"));
    const matches: (RegExpExecArray | { id: string })[] = [...textHits];

    if (interactive) {
      let at = 0;
      findRows = textHits.map((m) => {
        while (nodes[at + 1] && nodes[at + 1].at <= m.index) at++;
        const parent = nodes[at].node.parentElement ?? document.body;
        const head = parent.closest(".card")?.querySelector("h2");
        const section = head
          ? normText(head.textContent).slice(0, 28)
          : parent.closest("table")
            ? "表格"
            : "正文";
        return (
          section +
          " · " +
          normText(content.slice(Math.max(0, m.index - 12), m.index + 40))
        ).slice(0, 120);
      });
      const records = [];
      for (const t of document.querySelectorAll(
        "template[data-report-source],template[data-report-entry]",
      )) {
        if (!(t instanceof HTMLTemplateElement)) continue;
        const name = t.dataset.name || "",
          code = t.dataset.sourceId || "";
        const value = normText(code + " " + name + " " + t.content.textContent);
        const i = value.toLowerCase().indexOf(needle);
        if (i < 0) continue;
        const label = t.hasAttribute("data-report-entry") ? "条目" : "来源";
        const rank = window.reportUI?.rank?.([needle], code, name) ?? 3;
        records.push({
          id: t.id,
          rank: rank,
          label: (label + " · " + value.slice(Math.max(0, i - 12), i + 60)).slice(0, 120),
        });
      }
      records.sort((a, b) => a.rank - b.rank);
      const first = records.filter((r) => r.rank <= 1),
        last = records.slice(first.length);
      matches.unshift(...first);
      matches.push(...last);
      findRows.unshift(...first.map((r) => r.label));
      findRows.push(...last.map((r) => r.label));
    }
    if (!matches.length) {
      findQuery = needle;
      findResult(0, 0);
      return;
    }
    if (findIndex < 0 || findQuery !== needle || !step) {
      if (interactive && (!findOrigin || returnPoints.at(-1) !== findOrigin)) {
        rememberPosition(true);
        findOrigin = returnPoints.at(-1) ?? null;
      }
      findIndex =
        hit !== undefined && Number.isInteger(hit) && hit >= 0 && hit < matches.length ? hit : 0;
    } else findIndex = (findIndex + step + matches.length) % matches.length;
    findQuery = needle;
    const match = matches[findIndex];
    if ("id" in match) {
      // 输入时不弹来源或展开条目，确认结果后再跳转。
      if (interactive && !step && !Number.isInteger(hit)) {
        findIndex = -1;
        findResult(0, matches.length);
        return;
      }
      if (!openRecord(match.id)) return findResult(0, matches.length);
      findResult(findIndex + 1, matches.length);
      return;
    }
    const range = rangeForMatch(nodes, match);
    const parent = range.startContainer.parentElement;
    if (!parent) return;
    for (let el: Element | null = parent; el; el = el.parentElement)
      if (el instanceof HTMLDetailsElement && !el.querySelector("summary")?.contains(parent))
        el.open = true;
    revealPage(parent);
    for (let el: Element | null = parent; el; el = el.parentElement)
      if (el instanceof HTMLDetailsElement && !el.querySelector("summary")?.contains(parent))
        el.open = true;
    function align() {
      const box = range.getBoundingClientRect();
      if (box.height)
        window.scrollTo({ top: scrollY() + box.top - innerHeight * 0.35, behavior: "instant" });
    }
    align();
    const epoch = ++readingEpoch;
    // 分页和展开会各自补偿布局。等本轮补偿结束再定位，用户操作优先。
    afterReadingLayout(epoch, function () {
      align();
      if (!interactive && landingY !== null) landingY = scrollY();
    });
    findResult(range.getBoundingClientRect().height ? findIndex + 1 : 0, matches.length);
    if (window.CSS?.highlights && window.Highlight) {
      findStyle = document.createElement("style");
      findStyle.textContent = "::highlight(viewer-find){background:Highlight;color:HighlightText}";
      document.head.append(findStyle);
      CSS.highlights.set("viewer-find", new Highlight(range));
      if (!interactive) landingY = scrollY();
    }
  }
  window.addEventListener("scroll", updateLanding, { passive: true });
  // 在子层收起前记录优先级，避免一次 Esc 关闭两层。
  let nestedEscape: boolean;
  window.addEventListener(
    "keydown",
    function (e) {
      if (e.key !== "Escape") return;
      nestedEscape = !!(
        e.isComposing ||
        layer()?.activeElement ||
        layer()?.querySelector("dialog[open]") ||
        document.querySelector(
          "dialog[open],[aria-haspopup][aria-expanded=true],[role=combobox][aria-expanded=true],[role=dialog]:not([hidden]),[data-interaction=active]",
        )
      );
    },
    true,
  );
  window.addEventListener("keydown", function (e) {
    if (e.isComposing || e.defaultPrevented) return;
    if (e.key === "Escape" && !nestedEscape) {
      if (findActive) {
        e.preventDefault();
        emit({ type: "close-find" });
      } else if (landingY !== null) clearFind();
      return;
    }
    if (
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !reviewEnabled() &&
      ["ArrowUp", "ArrowDown"].includes(e.key) &&
      !closestTarget(e.target, "input,textarea,select,[contenteditable]")
    ) {
      emit({ type: "talk-step", step: e.key === "ArrowUp" ? -1 : 1 });
      return;
    }
    if (
      (e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "f" &&
      !e.shiftKey &&
      !e.altKey &&
      !layer()?.activeElement
    ) {
      e.preventDefault();
      emit({ type: "open-find" });
    }
  });
  window.addEventListener("keydown", function (e) {
    if (
      e.defaultPrevented ||
      reviewEnabled() ||
      e.isComposing ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      layer()?.activeElement ||
      document.querySelector(
        "dialog[open],[data-interaction=active],[role=combobox][aria-expanded=true]",
      ) ||
      closestTarget(e.target, "input,select,textarea,[contenteditable],button,a,summary")
    )
      return;
    if (/^[0-9]$/.test(e.key) || ["Enter", "Escape", "Backspace"].includes(e.key))
      emit({ type: "chapter-key", key: e.key });
  });
  function flushReading() {
    if (!readingTimer) return;
    clearTimeout(readingTimer);
    readingTimer = null;
    readingPosition(false);
  }
  function scheduleReading() {
    if (!readingTimer) readingTimer = window.setTimeout(flushReading, 140);
  }
  function sameViewState(a: ReturnPoint, b: ReturnPoint) {
    if (JSON.stringify(a.filters) !== JSON.stringify(b.filters)) return false;
    if (
      a.pages.length !== b.pages.length ||
      a.pages.some(function (p, i) {
        return p[0] !== b.pages[i][0] || p[1] !== b.pages[i][1] || p[2] !== b.pages[i][2];
      })
    )
      return false;
    if (
      a.details.length !== b.details.length ||
      a.details.some(function (d, i) {
        return d[0] !== b.details[i][0] || d[1] !== b.details[i][1];
      })
    )
      return false;
    return true;
  }
  function snapshotPosition() {
    const point: ReturnPoint = {
      filters: filtersOf(document.body, true),
      x: scrollX(),
      y: scrollY(),
      pages: [],
      details: [],
      cameras: [],
    };
    document.querySelectorAll(".pages,.catalog-pages").forEach(function (bar) {
      const page = parsePagerSpan(bar);
      if (bar.parentElement && page && page.total > 1)
        point.pages.push([
          bar.parentElement,
          page.page,
          Array.from(bar.parentElement.querySelectorAll(".pages,.catalog-pages")).indexOf(bar),
        ]);
    });
    document.querySelectorAll("details").forEach(function (el) {
      if (isOwnNode(el)) return;
      point.details.push([
        el,
        el.open,
        el.open ? cleanSummaryKey(el.querySelector("summary")?.textContent || "") : "",
        findEnclosingCard(el),
      ]);
    });
    viewerNodes(document).forEach(function (el) {
      const r = el.getBoundingClientRect();
      if (!r.height || r.bottom < 0 || r.top > innerHeight) return;
      const root = findEnclosingCard(el) || document.body;
      const camera = captureCamera(el, el, root);
      if (!camera.cameraView) return;
      point.cameras.push([root, camera]);
    });
    return point;
  }
  function commitReturnPoint(point: ReturnPoint, force?: boolean) {
    clearCameraRestores();
    if (landingY !== null) clearFind();
    const last = returnPoints.at(-1);
    if (!force && last && Math.abs(last.y - point.y) < 80 && sameViewState(last, point)) {
      ++readingEpoch;
      readingPosition(false);
      return false;
    }
    returnPoints.push(point);
    if (returnPoints.length > 20) returnPoints.shift();
    ++readingEpoch;
    readingPosition(true);
    return true;
  }
  function rememberPosition(force?: boolean) {
    return commitReturnPoint(snapshotPosition(), force);
  }
  function returnToReading() {
    clearFind();
    findOrigin = null;
    findIndex = -1;
    readingScrollStart = null;
    const point = returnPoints.pop();
    if (!point) return;
    const epoch = ++readingEpoch;
    clearCameraRestores();
    setFilters(document.body, point.filters);
    point.pages.forEach(function (p) {
      if (p[0].isConnected) restorePageState(p[0], p[1], p[2]);
    });
    point.details.forEach(function (d) {
      const el = d[0].isConnected ? d[0] : d[2] && findDetailsBySummary(d[2], d[3] ?? document);
      if (el && el.open !== d[1]) el.open = d[1];
    });
    point.cameras.forEach(function (c) {
      restoreCameraViewIn(c[0], c[1], true);
    });
    const restore = () => {
      if (epoch !== readingEpoch) return;
      window.scrollTo({ top: point.y, left: point.x, behavior: "instant" });
      scheduleRender();
      scheduleReading();
    };
    restore();
    readingPosition(false);
    afterReadingLayout(epoch, restore);
  }
  ["input", "change", "click", "toggle", "pointerup"].forEach(function (kind) {
    document.addEventListener(kind, scheduleReading, true);
  });
  window.addEventListener("scroll", scheduleReading, { passive: true });
  // 滚动结束时立即记下最后一段位移，短滚动后直接离开也能保存。
  document.addEventListener("scrollend", flushReading);
  window.addEventListener("resize", scheduleReading);
  // 指针跨入沙箱时，外层按钮可能收不到离开事件。仅在悬停后监听一次正文移动。
  function enteredReading() {
    emit({ type: "reading-enter" });
  }
  window.addEventListener(
    "pointerdown",
    function () {
      if (landingY !== null) clearFind();
      emit({ type: "reading-dismiss" });
    },
    true,
  );
  window.addEventListener(
    "click",
    function (e) {
      if (!e.isTrusted || e.ctrlKey || e.metaKey || isOwnNode(e.target)) return;
      const link = closestTarget(
        e.target,
        'a[href^="#"],[data-jump],[data-scroll-to],[data-target^="#"]',
      );
      if (!link || link.matches('[data-source-key],[data-source-url],[aria-haspopup="dialog"]')) return;
      const href = link.getAttribute("href") || link.getAttribute("data-target") || "";
      if (href === "#") return;
      if (href.startsWith("#")) {
        let id = href.slice(1);
        try {
          id = decodeURIComponent(id);
        } catch {}
        const target = document.getElementById(id);
        if (!target || target.tagName === "TEMPLATE") return;
        if (
          target.getClientRects().length &&
          !target.closest("details:not([open])") &&
          Math.abs(docRectOf(target).top - scrollY()) < 160
        )
          return;
      }
      rememberPosition();
    },
    true,
  );

  const { issueNodes, runPreflight } = createPreflight(
    isOwnNode,
    (node) => headings.findIndex((_, i) => readingRoot(i).contains(node)),
    emit,
  );
  function sendSections() {
    syncBackToTop(true);
    headings = getHeadings();
    const hs = headings.map(function (h) {
      return { sectionIndex: h.sectionIndex, sectionTitle: h.sectionTitle, elementId: h.elementId };
    });
    emit({ type: "sections", sections: hs });
    // 首次定位不等待滚动节流，父页晚于正文挂载时由首次同步补发。
    readingPosition(false);
  }

  function sendPage(page: number) {
    if (Number.isInteger(page) && page >= 0)
      emit({
        type: "find-page",
        query: findText,
        page: page,
        rows: findRows.slice(page * 40, page * 40 + 40),
      });
  }
  function resume(position: ReadingPosition, recordReturn = true) {
    // 分享直达不创建返回点，目录、续读和讲解跳转按实际距离或视图变化记录。
    if (recordReturn !== false) {
      const pos = position,
        destinationRoot = readingRoot(pos.sectionIndex);
      if (
        Math.abs(pos.y - scrollY()) >= 160 ||
        (pos.state && pos.state !== readingState(destinationRoot, landmark(destinationRoot))) ||
        (pos.searches &&
          JSON.stringify(pos.searches) !== JSON.stringify(readingSearches(destinationRoot)))
      ) {
        rememberPosition();
      }
    }
    restoreReading(position);
  }
  return {
    get epoch() {
      return readingEpoch;
    },
    get headings() {
      return headings;
    },
    scheduleReading,
    sendSections,
    afterReadingLayout,
    rememberPosition,
    issueNodes,
    runPreflight,
    sendPage,
    resume,
    jumpElement,
    openRecord,
    revealSearch,
    resetSection,
    enteredReading,
    returnToReading,
  };
}
