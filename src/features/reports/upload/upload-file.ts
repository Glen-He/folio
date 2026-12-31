/** 选择、预览、上传共用文件识别规则。明确的文件扩展名优先于浏览器推断的类型。 */
export function uploadFileKind(file: { name: string; type: string }) {
  if (/\.zip$/i.test(file.name)) return "zip";
  if (/\.(html?|xhtml)$/i.test(file.name)) return "html";
  if (file.type === "application/zip") return "zip";
  if (file.type === "text/html") return "html";
  return null;
}
