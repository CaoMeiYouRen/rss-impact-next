/**
 * 三态主题（light / dark / system）纯逻辑，供 composable、首帧内联脚本与单测共用。
 */

export type ThemeMode = 'light' | 'dark' | 'system'

export const THEME_COOKIE_KEY = 'ri-theme'

export const THEME_STORAGE_KEY = 'ri-theme'

/** S1.0 旧版存储键，仅用于迁移读取 */
export const LEGACY_THEME_STORAGE_KEY = 'theme'

export function normalizeThemeMode(value: unknown): ThemeMode {
    if (value === 'light' || value === 'dark' || value === 'system') {
        return value
    }
    return 'system'
}

export function resolveThemeIsDark(mode: ThemeMode, systemDark: boolean): boolean {
    return mode === 'dark' || (mode === 'system' && systemDark)
}

/**
 * 将主题状态同步到 `<html>`：
 * - 显式 light / dark 分别写 `.light` / `.dark`；
 * - system 写 `data-scheme="auto"`，并在系统暗色时附加 `.dark`（保证项目 `html:root.dark` 覆盖生效）。
 */
export function applyThemeToElement(root: HTMLElement, mode: ThemeMode, systemDark: boolean): void {
    const dark = resolveThemeIsDark(mode, systemDark)

    root.classList.toggle('dark', dark)
    root.classList.toggle('light', mode === 'light')

    if (mode === 'system') {
        root.setAttribute('data-scheme', 'auto')
    } else {
        root.removeAttribute('data-scheme')
    }

    root.style.colorScheme = dark ? 'dark' : 'light'
}

/**
 * 首帧内联脚本：在 hydration / 首屏绘制前读取 cookie（兼容旧 localStorage）并设置 `<html>` 状态，避免 FOUC。
 * 只使用 ES5 语法以兼容所有目标浏览器。
 */
export function getThemeInitScript(): string {
    return `(function(){try{var C=${JSON.stringify(THEME_COOKIE_KEY)},S=${JSON.stringify(THEME_STORAGE_KEY)},L=${JSON.stringify(LEGACY_THEME_STORAGE_KEY)};var m=null;var parts=document.cookie?document.cookie.split('; '):[];for(var i=0;i<parts.length;i++){var p=parts[i];if(p.indexOf(C+'=')===0){m=decodeURIComponent(p.slice(C.length+1));break;}}if(!m){try{m=window.localStorage.getItem(S);}catch(e){}}if(!m){try{m=window.localStorage.getItem(L);}catch(e){}}if(m!=='light'&&m!=='dark'&&m!=='system'){m='system';}var dark=m==='dark'||(m==='system'&&!!window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);var el=document.documentElement;el.classList.toggle('dark',dark);el.classList.toggle('light',m==='light');if(m==='system'){el.setAttribute('data-scheme','auto');}else{el.removeAttribute('data-scheme');}el.style.colorScheme=dark?'dark':'light';}catch(e){}})();`
}
