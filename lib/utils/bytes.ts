/**
 * 数据体积解析与格式化（对齐旧版 better-bytes 常用输入输出）
 */

const KILO_BINARY_UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB', 'ZiB', 'YiB'] as const
const KILOBYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'] as const

const PARSE_REGEXP = /^((\+)?(\d+(?:\.\d+)?)) *((k|m|g|t|p|e|z|y)?i?b)$/i
const NUMBER_REGEXP = /^\+?\d+(\.\d+)?$/

const BIN_INDEX = new Map(KILO_BINARY_UNITS.map((unit, index) => [unit.toLowerCase(), index]))
const DEC_INDEX = new Map(KILOBYTE_UNITS.map((unit, index) => [unit.toLowerCase(), index]))

/**
 * 解析体积表达式（如 `1 GiB`、`2 MB`、`+2048`），非法输入返回 NaN
 */
export function parseDataSize(value: number | string): number {
    if (typeof value === 'number') {
        return Number.isFinite(value) && value >= 0 ? value : Number.NaN
    }
    if (NUMBER_REGEXP.test(value)) {
        const numeric = Number.parseFloat(value)
        return Number.isFinite(numeric) && numeric >= 0 ? Math.floor(numeric) : Number.NaN
    }
    const match = PARSE_REGEXP.exec(value)
    if (!match) {
        return Number.NaN
    }
    const numeric = Number.parseFloat(match[1] ?? '')
    if (!Number.isFinite(numeric) || numeric < 0) {
        return Number.NaN
    }
    const unit = (match[4] ?? '').toLowerCase()
    const binaryIndex = BIN_INDEX.get(unit)
    const decimalIndex = DEC_INDEX.get(unit)
    let index: number
    let base: number
    if (binaryIndex !== undefined) {
        index = binaryIndex
        base = 1024
    } else if (decimalIndex !== undefined) {
        index = decimalIndex
        base = 1000
    } else {
        return Number.NaN
    }
    const result = numeric * base ** index
    return Number.isFinite(result) ? Math.floor(result) : Number.NaN
}

/**
 * 是否为合法非负体积值
 */
export function isValidDataSize(value: number | string): boolean {
    return Number.isFinite(parseDataSize(value))
}

/**
 * 格式化体积为二进制单位（保留两位小数，单位与数值间单空格）
 */
export function formatDataSize(bytes: number): string {
    if (!Number.isFinite(bytes)) {
        throw new Error('体积必须为有限数值')
    }
    if (!Number.isInteger(bytes)) {
        throw new Error('体积必须为整数')
    }
    if (bytes < 0) {
        throw new Error('体积不能为负数')
    }
    let value = bytes
    let unitIndex = 0
    while (value >= 1024 && unitIndex < KILO_BINARY_UNITS.length - 1) {
        value /= 1024
        unitIndex++
    }
    const unit = KILO_BINARY_UNITS[unitIndex]
    if (unitIndex === 0) {
        return `${value} ${unit}`
    }
    return `${value.toFixed(2)} ${unit}`
}
