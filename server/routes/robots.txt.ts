export default defineEventHandler(() => {
    const robots = [
        'User-agent: *',
        'Allow: /',
        '',
        '# RSS Impact Next',
    ]
    return robots.join('\n')
})
