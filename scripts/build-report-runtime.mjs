import { rolldown } from "rolldown";

async function compile(entry, register) {
  const bundle = await rolldown({
    input: `src/features/report-runtime/${entry}.ts`,
    resolve: { alias: { "@": process.cwd() + "/src" } },
    platform: "browser",
    onLog(level, log, handler) {
      if (level === "warn") throw new Error(log.message);
      handler(level, log);
    },
  });
  try {
    const { output } = await bundle.generate({ format: "iife", name: "bridge" });
    const [chunk] = output;
    if (
      output.length !== 1 ||
      chunk.type !== "chunk" ||
      chunk.imports.length ||
      chunk.dynamicImports.length ||
      chunk.moduleIds.some(
        (id) =>
          !/\/src\/(?:features\/report-(?:runtime|protocol)\/|shared\/ui\/no-autofill\.ts$)/.test(id),
      ) ||
      /<\/script|<!--/i.test(chunk.code)
    ) {
      throw new Error("unsafe report runtime bundle");
    }
    for (const id of chunk.moduleIds) register(id);
    return chunk.code;
  } finally {
    await bundle.close();
  }
}
/** 由框架加载器和测试插件共用，依赖全部交给调用方跟踪。 */
export async function reportRuntimeModule(register) {
  const bootstrap = await compile("bootstrap", register);
  const mount = await compile("mount", register);
  return `export default ${JSON.stringify({ bootstrap, mount })};`;
}
