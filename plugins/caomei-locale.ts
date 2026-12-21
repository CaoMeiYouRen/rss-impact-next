/**
 * caomei-ui 内建文案语言接入。
 *
 * caomei-ui 1.9.0 已预注册 `zh-CN` / `en-US`，S1.1 启用的语言均在预注册集合内，无需运行时注册。
 * 后续新增非预注册语言时，在此处按语言静态 `import('caomei-ui/locale/<code>')` 并调用
 * `registerLocale()`（必须在 `CaomeiConfigProvider` 首次渲染前完成）；`useCaomeiLocale()` 负责
 * 把当前 i18n locale 映射给 Provider。
 */
export default defineNuxtPlugin(() => {
    // 预留：非预注册语言的静态 loader 注册入口
})
