// 在加载业务模块之前绑定显式指定的隔离库，不继承开发或生产连接。
const testDatabase = process.env.TEST_DATABASE_URL?.trim();
if (!testDatabase) {
  throw new Error("TEST_DATABASE_URL must point to an isolated database");
}
process.env.DATABASE_URL = testDatabase;
