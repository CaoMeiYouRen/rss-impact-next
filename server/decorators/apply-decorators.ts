/**
 * 返回一个新装饰器的函数，该类装饰器会应用参数中提供的所有装饰器。
 *
 * 用于构建封装了与同一特性相关的多个装饰器的新装饰器。
 *
 * @param decorators 一个或多个装饰器
 */
export function applyDecorators(
    ...decorators: (ClassDecorator | MethodDecorator | PropertyDecorator)[]
) {
    return (
        target: any,
        propertyKey?: string | symbol,
        descriptor?: TypedPropertyDescriptor<any>,
    ) => {
        for (const decorator of decorators) {
            if (target instanceof Function && !descriptor) {
                (decorator as ClassDecorator)(target)
                continue
            }
            (decorator as MethodDecorator | PropertyDecorator)(
                target,
                propertyKey!,
                descriptor!,
            )
        }
    }
}
