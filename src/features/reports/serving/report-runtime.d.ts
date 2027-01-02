declare module "*.runtime" {
  const scripts: { bootstrap: string; mount: string };
  export default scripts;
}
