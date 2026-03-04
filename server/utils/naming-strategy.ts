import { DefaultNamingStrategy, type NamingStrategyInterface } from 'typeorm'
import { snakeCase } from 'lodash-es'

/**
 * 蛇形命名策略 (SnakeCaseNamingStrategy)
 * 自动将 CamelCase 的实体类名和属性名转换为 数据库常用的 snake_case。
 */
export class SnakeCaseNamingStrategy extends DefaultNamingStrategy implements NamingStrategyInterface {
    override tableName(className: string, customName: string): string {
        return customName ? snakeCase(customName) : snakeCase(className)
    }

    override columnName(propertyName: string, customName: string, embeddedPrefixes: string[]): string {
        if (embeddedPrefixes.length) {
            return `${snakeCase(embeddedPrefixes.join('_'))}_${customName ? snakeCase(customName) : snakeCase(propertyName)}`
        }
        return customName ? snakeCase(customName) : snakeCase(propertyName)
    }

    override relationName(propertyName: string): string {
        return snakeCase(propertyName)
    }

    override joinColumnName(relationName: string, referencedColumnName: string): string {
        return snakeCase(`${relationName}_${referencedColumnName}`)
    }

    override joinTableName(firstTableName: string, secondTableName: string, firstPropertyName: string, secondPropertyName: string): string {
        return snakeCase(`${firstTableName}_${firstPropertyName.replace(/\./gi, '_')}_${secondTableName}_${secondPropertyName.replace(/\./gi, '_')}`)
    }

    override joinTableColumnName(tableName: string, propertyName: string, columnName?: string): string {
        return snakeCase(`${tableName}_${columnName ? columnName : propertyName}`)
    }

    override classTableInheritanceParentColumnName(parentTableName: any, parentTableIdPropertyName: any): string {
        return snakeCase(`${parentTableName}_${parentTableIdPropertyName}`)
    }

    override eagerJoinRelationAlias(alias: string, propertyPath: string): string {
        return snakeCase(`${alias}_${propertyPath.replace('.', '_')}`)
    }
}
