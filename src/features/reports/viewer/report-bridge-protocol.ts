/** 父页与注入脚本共享的消息键。协议升级时两端一起切换。 */
export const REPORT_MESSAGE = {
  headerProbe: "__reportV1HeaderProbe",
  headerReady: "__reportV1HeaderReady",
  documentReady: "__reportV1DocumentReady",
  headerConfig: "__reportV1HeaderConfig",
  headerAction: "__reportV1HeaderAction",
  pdf: "__reportV1Pdf",
  reviewEvent: "__reportV2ReviewEvent",
  reviewCommand: "__reportV2ReviewCmd",
} as const;
