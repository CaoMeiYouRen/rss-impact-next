/**
 * Token 估算与按 token 切分（无额外依赖的近似实现）
 *
 * 策略：ASCII 字符按 4 字符 ≈ 1 token，非 ASCII 字符按 1 字符 ≈ 1 token（偏保守），
 * 用于控制 AI Hook / 自定义查询的上下文长度，不追求与特定模型 tokenizer 完全一致。
 */

export function estimateTokens(text: string): number {
    if (!text) {
        return 0
    }
    let tokens = 0
    for (const char of text) {
        tokens += char.codePointAt(0)! > 127 ? 1 : 0.25
    }
    return Math.ceil(tokens)
}

/** 截断文本到不超过 maxTokens 个估算 token */
export function limitToken(text: string, maxTokens: number): string {
    if (!text || maxTokens <= 0) {
        return ''
    }
    let tokens = 0
    let result = ''
    for (const char of text) {
        const cost = char.codePointAt(0)! > 127 ? 1 : 0.25
        if (tokens + cost > maxTokens) {
            break
        }
        tokens += cost
        result += char
    }
    return result
}

/** 按估算 token 上限切分文本（优先在换行处切分，保留全部内容） */
export function splitStringByToken(text: string, maxTokens: number): string[] {
    if (!text || maxTokens <= 0) {
        return []
    }
    if (estimateTokens(text) <= maxTokens) {
        return [text]
    }
    const chunks: string[] = []
    let current = ''
    let tokens = 0
    for (const char of text) {
        const cost = char.codePointAt(0)! > 127 ? 1 : 0.25
        if (current && tokens + cost > maxTokens) {
            chunks.push(current)
            current = ''
            tokens = 0
        }
        current += char
        tokens += cost
    }
    if (current) {
        chunks.push(current)
    }
    return chunks
}
