/**
 * 返回一个新装饰器的函数，该类装饰器会应用参数中提供的所有装饰器。
 *
 * 用于构建封装了与同一特性相关的多个装饰器的新装饰器。
 *
 * @param decorators 一个或多个装饰器
 */
export function applyDecorators(
    ...decorators: (ClassDecorator | MethodDecorator | PropertyDecorator)[]
): (target: object, propertyKey?: string | symbol, descriptor?: PropertyDescriptor) => void {
    return (
        target: object,
        propertyKey?: string | symbol,
        descriptor?: PropertyDescriptor,
    ): void => {
        for (const decorator of decorators) {
            if (typeof target === 'function' && !descriptor) {
                (decorator as ClassDecorator)(target)
                continue
            }

            if (!propertyKey) {
                continue
            }

            if (descriptor) {
                (decorator as MethodDecorator)(target, propertyKey, descriptor)
                continue
            }

            (decorator as PropertyDecorator)(target, propertyKey)
        }
    }
}
