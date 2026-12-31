import { it, expect } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { previewFiles } from "./preview-document";

const unpack = (names: string[]) =>
  previewFiles(
    new File(
      [
        zipSync(
          Object.fromEntries(names.map((name) => [name, strToU8(name)])),
        ).slice(),
      ],
      "report.zip",
    ),
    new AbortController().signal,
  );
it("预览在本地解析压缩和普通条目", async () => {
  const files = await unpack(["report.html", "assets/样式.css"]);
  expect(await files.get("assets/样式.css")?.text()).toBe("assets/样式.css");
});
it("预览拒绝越界路径、超量和已取消的读取", async () => {
  await expect(unpack(["report.html", "../escape"])).rejects.toThrow();
  await expect(unpack(["report.html", "a/b/c/d/e/f/img.png"])).rejects.toThrow();
  await expect(unpack(["report.html", "REPORT.html"])).rejects.toThrow();
  await expect(
    unpack(Array.from({ length: 51 }, (_, i) => String(i))),
  ).rejects.toThrow();
  await expect(
    previewFiles(new File([], "demo.html"), AbortSignal.abort()),
  ).rejects.toThrow();
});

it("预览与上传使用同一套 ZIP 类型识别", async () => {
  const data = zipSync({ "report.html": strToU8("preview") }).slice();
  const archive = new File([data], "demo", { type: "application/zip" });
  const files = await previewFiles(archive, new AbortController().signal);
  expect(await files.get("report.html")?.text()).toBe("preview");
});
