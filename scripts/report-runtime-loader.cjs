module.exports = function reportRuntimeLoader() {
  const done = this.async();
  import("./build-report-runtime.mjs")
    .then(({ reportRuntimeModule }) => reportRuntimeModule((file) => this.addDependency(file)))
    .then(
      (code) => done(null, code),
      (error) => done(error),
    );
};
