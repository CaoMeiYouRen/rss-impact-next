/**
 * 全文提取质量评分（纯函数，不联网）
 *
 * 用于判断静态提取结果是否足以覆盖 RSS 原文：正文过短、链接密度过高、
 * 疑似登录墙/验证码/错误页等低质量结果会被拒绝，调用方保留 RSS 原文。
 * 登录墙/验证码/错误页仅在弱结构页面（文本短且段落少）上生效，避免误伤提及这些词的长文。
 */

import { JSDOM } from 'jsdom'

export interface ContentQualityOptions {
    /** 最低通过分数（0–100），默认 60 */
    minScore?: number
    /** 最低正文长度（字符），默认 120 */
    minTextLength?: number
}

export interface ContentQualityFeatures {
    textLength: number
    paragraphCount: number
    linkTextLength: number
    linkDensity: number
    loginWall: boolean
    captcha: boolean
    errorPage: boolean
}

export interface ContentQualityResult {
    /** 质量评分（0–100） */
    score: number
    /** 是否达到覆盖 RSS 原文的门槛 */
    accepted: boolean
    features: ContentQualityFeatures
    /** 拒绝/扣分原因（便于日志与诊断） */
    reasons: string[]
}

const DEFAULT_MIN_SCORE = 60
const DEFAULT_MIN_TEXT_LENGTH = 120
/** 质量评估允许的最大 HTML 长度（防止超大输入重复解析） */
const MAX_QUALITY_HTML_LENGTH = 2 * 1024 * 1024

const LOGIN_WALL_PATTERN = /(?:请先登录|登录后查看|登录后阅读|sign in to (?:continue|read|view)|log in to (?:continue|read|view)|please (?:sign in|log in))/iu
const CAPTCHA_PATTERN = /(?:验证码|captcha|人机验证|checking your browser|访问验证)/iu
const ERROR_PAGE_PATTERN = /(?:404|not found|页面不存在|access denied|forbidden|访问受限|服务不可用|internal server error)/iu

function normalizeText(value: string | null | undefined): string {
    return (value ?? '').replace(/\s+/gu, ' ').trim()
}

function clampScore(value: number): number {
    return Math.max(0, Math.min(100, Math.round(value * 10) / 10))
}

function emptyFeatures(): ContentQualityFeatures {
    return {
        textLength: 0,
        paragraphCount: 0,
        linkTextLength: 0,
        linkDensity: 0,
        loginWall: false,
        captcha: false,
        errorPage: false,
    }
}

/**
 * 评估提取后的正文 HTML 质量
 *
 * @param contentHtml 提取并过滤后的正文 HTML
 * @param options 阈值覆盖（可选）
 */
export function assessContentQuality(contentHtml: string | null | undefined, options: ContentQualityOptions = {}): ContentQualityResult {
    const minScore = options.minScore ?? DEFAULT_MIN_SCORE
    const minTextLength = options.minTextLength ?? DEFAULT_MIN_TEXT_LENGTH

    if (!contentHtml || contentHtml.trim().length === 0) {
        return {
            score: 0,
            accepted: false,
            features: emptyFeatures(),
            reasons: ['正文为空'],
        }
    }
    if (contentHtml.length > MAX_QUALITY_HTML_LENGTH) {
        return {
            score: 0,
            accepted: false,
            features: emptyFeatures(),
            reasons: ['正文内容过大'],
        }
    }

    const { document } = new JSDOM(contentHtml).window
    const text = normalizeText(document.body?.textContent)
    const textLength = text.length
    const paragraphCount = document.querySelectorAll('p, pre, blockquote').length
    const linkTextLength = Array.from(document.querySelectorAll('a'))
        .reduce((total, anchor) => total + normalizeText(anchor.textContent).length, 0)
    const linkDensity = textLength > 0 ? linkTextLength / textLength : 0
    const loginWall = LOGIN_WALL_PATTERN.test(text)
    const captcha = CAPTCHA_PATTERN.test(text)
    const errorPage = ERROR_PAGE_PATTERN.test(text)
    // 墙/错误页特征仅在弱结构页面上判罚；正常长文可能讨论验证码、404 等词
    const weakStructure = (textLength < 300 && paragraphCount <= 1) || (textLength < 260 && paragraphCount <= 2)
    const wallPenaltyApplies = (loginWall || captcha || errorPage) && weakStructure

    let score = Math.min(50, textLength / 2.5)
        + Math.min(20, paragraphCount * 5)
        + (textLength >= 200 ? 15 : 0)
        + (paragraphCount >= 2 ? 5 : 0)

    const reasons: string[] = []
    if (linkDensity > 0.5) {
        score -= 40
        reasons.push('链接密度过高')
    } else if (linkDensity > 0.35) {
        score -= 25
        reasons.push('链接密度偏高')
    } else if (linkDensity > 0.2) {
        score -= 10
    }
    if (textLength < minTextLength) {
        score = Math.min(score, 30)
        reasons.push('正文过短')
    }
    if (paragraphCount === 0 && textLength < 400) {
        score -= 10
        reasons.push('缺少段落结构')
    }
    if (wallPenaltyApplies) {
        if (loginWall) {
            score -= 40
            reasons.push('疑似登录墙')
        }
        if (captcha) {
            score -= 40
            reasons.push('疑似验证码或人机验证')
        }
        if (errorPage) {
            score -= 35
            reasons.push('疑似错误页')
        }
    }

    const finalScore = clampScore(score)
    return {
        score: finalScore,
        accepted: finalScore >= minScore && textLength >= minTextLength,
        features: {
            textLength,
            paragraphCount,
            linkTextLength,
            linkDensity: Math.round(linkDensity * 1000) / 1000,
            loginWall,
            captcha,
            errorPage,
        },
        reasons,
    }
}
