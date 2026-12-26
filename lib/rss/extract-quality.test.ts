import { describe, expect, it } from 'vitest'
import { assessContentQuality } from './extract-quality'

const paragraph = '<p>这是一段用于质量评估的正文内容，包含足够长度的自然语言文本与标点符号，能够稳定通过静态提取后的正文质量门槛；同时补充更多描述性文字，确保多段正文在拼接后达到最小正文长度要求，并保持较低链接密度与清晰段落结构。</p>'
const longArticle = `<article><h1>标题</h1>${paragraph}${paragraph}</article>`
const wallParagraphA = '<p>请先登录后阅读全文。这是一段用于构造短墙页面的说明文字，长度足以超过最小正文长度门槛，页面由两个短段落组成，用于验证登录墙特征扣分本身足以拒绝原本可达标的结果，并避免误伤正常长文。</p>'
const wallParagraphB = '<p>第二段补充说明文字同样用于模拟登录墙提示区域，包含登录按钮附近的引导文案，确保两段式短墙页面也会被质量门槛识别并拒绝，而不会覆盖 RSS 原文。</p>'
const mediumText = '这是一段用于构造短墙页面的说明文字，长度足以超过最小正文长度门槛，但页面仍然只有单个段落，用于验证登录墙与错误页特征判定是否生效，并避免误伤正常长文。'

describe('assessContentQuality', () => {
    it('正常文章正文通过质量门槛', () => {
        const result = assessContentQuality(longArticle)
        expect(result.accepted).toBe(true)
        expect(result.score).toBeGreaterThanOrEqual(60)
        expect(result.features.textLength).toBeGreaterThanOrEqual(120)
        expect(result.features.paragraphCount).toBe(2)
        expect(result.reasons).toEqual([])
    })

    it('空内容或超大内容返回拒绝', () => {
        expect(assessContentQuality('').reasons).toContain('正文为空')
        expect(assessContentQuality('')).toMatchObject({ accepted: false, score: 0 })
        const oversized = assessContentQuality(`<article>${'字'.repeat(2 * 1024 * 1024 + 1)}</article>`)
        expect(oversized.accepted).toBe(false)
        expect(oversized.reasons).toContain('正文内容过大')
    })

    it('正文过短或空壳页拒绝', () => {
        const result = assessContentQuality('<article><p>太短</p></article>')
        expect(result.accepted).toBe(false)
        expect(result.reasons).toContain('正文过短')
    })

    it('短墙页面的登录墙、验证码与错误页特征拒绝并给出原因', () => {
        const login = assessContentQuality(`<article><p>请先登录后阅读全文。${mediumText}</p></article>`)
        expect(login.accepted).toBe(false)
        expect(login.features.loginWall).toBe(true)
        expect(login.reasons).toContain('疑似登录墙')

        const captcha = assessContentQuality(`<article><p>请完成人机验证。${mediumText}</p></article>`)
        expect(captcha.accepted).toBe(false)
        expect(captcha.features.captcha).toBe(true)
        expect(captcha.reasons).toContain('疑似验证码或人机验证')

        const errorPage = assessContentQuality(`<article><p>404 Not Found。${mediumText}</p></article>`)
        expect(errorPage.accepted).toBe(false)
        expect(errorPage.features.errorPage).toBe(true)
        expect(errorPage.reasons).toContain('疑似错误页')

        // 两段式短墙页面（长度与段落本可通过门槛，仅因墙特征扣分被拒绝）
        const twoParagraphWall = assessContentQuality(`<article>${wallParagraphA}${wallParagraphB}</article>`)
        expect(twoParagraphWall.features.textLength).toBeGreaterThanOrEqual(120)
        expect(twoParagraphWall.features.paragraphCount).toBe(2)
        expect(twoParagraphWall.features.loginWall).toBe(true)
        expect(twoParagraphWall.reasons).toContain('疑似登录墙')
        expect(twoParagraphWall.accepted).toBe(false)
    })

    it('正常长文提及验证码/404/请先登录仍通过质量门槛', () => {
        const article = `<article>${'<p>本文讨论登录流程、验证码、HTTP 404 Not Found 与 please sign in 等技术细节，但整体是结构完整、段落丰富且正文足够长的正常文章，不应被登录墙或错误页特征误伤。</p>'.repeat(5)}</article>`
        const result = assessContentQuality(article)
        expect(result.features.loginWall || result.features.captcha || result.features.errorPage).toBe(true)
        expect(result.reasons).toEqual([])
        expect(result.accepted).toBe(true)
    })

    it('高链接密度页面拒绝', () => {
        const links = `<p>${'<a href="/x">链接文字</a>'.repeat(20)}</p>`
        const result = assessContentQuality(`<article>${links}${links}</article>`)
        expect(result.accepted).toBe(false)
        expect(result.features.linkDensity).toBeGreaterThan(0.5)
        expect(result.reasons).toContain('链接密度过高')
    })

    it('链接密度分级阈值生效', () => {
        const articleWithRatio = (ratio: number): string => {
            const total = 200
            const linkLength = Math.round(total * ratio)
            return `<article><p><a href="/x">${'链'.repeat(linkLength)}</a>${'文'.repeat(total - linkLength)}</p><p>补充</p></article>`
        }
        expect(assessContentQuality(articleWithRatio(0.4)).reasons).toContain('链接密度偏高')
        expect(assessContentQuality(articleWithRatio(0.52)).reasons).toContain('链接密度过高')
        expect(assessContentQuality(articleWithRatio(0.25)).reasons).not.toContain('链接密度偏高')
        expect(assessContentQuality(articleWithRatio(0.25)).reasons).not.toContain('链接密度过高')
    })

    it('最小正文长度边界与自定义阈值', () => {
        const twoParas = (total: number): string => {
            const half = Math.floor(total / 2)
            return `<article><p>${'字'.repeat(half)}</p><p>${'字'.repeat(total - half)}</p></article>`
        }
        expect(assessContentQuality(twoParas(120)).accepted).toBe(true)
        expect(assessContentQuality(twoParas(119)).accepted).toBe(false)
        expect(assessContentQuality(twoParas(119)).reasons).toContain('正文过短')
        const base = assessContentQuality(longArticle)
        expect(assessContentQuality(longArticle, { minScore: base.score }).accepted).toBe(true)
        expect(assessContentQuality(longArticle, { minScore: base.score + 0.1 }).accepted).toBe(false)
        expect(assessContentQuality(longArticle, { minTextLength: 1000 }).accepted).toBe(false)
    })
})
