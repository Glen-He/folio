/** 跨域文档未回执时不能断言请求失败，允许读者继续等待或重新取得访问地址。 */
export const reportLoadCopy = {
  unconfirmed: "暂时无法确认汇报已加载，请稍候或重新加载。",
  reload: "重新加载",
} as const;
