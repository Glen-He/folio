/** 父页与注入脚本共享的消息键。协议升级时两端一起切换。 */
export const REPORT_MESSAGE = {
  headerReady: "__reportV1HeaderReady",
  documentReady: "__reportV1DocumentReady",
  headerConfig: "__reportV1HeaderConfig",
  headerAction: "__reportV1HeaderAction",
  pdf: "__reportV1Pdf",
  reviewEvent: "__reportV1ReviewEvent",
  reviewCommand: "__reportV1ReviewCmd",
} as const;
