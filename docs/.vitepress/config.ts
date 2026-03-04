import { defineConfig } from 'vitepress'

export default defineConfig({
    lastUpdated: true,
    cleanUrls: true,
    ignoreDeadLinks: true,
    markdown: {
        image: {
            lazyLoading: true,
        },
    },
    lang: 'zh-CN',
    title: 'RSS Impact Next 文档',
    description: 'RSS Impact Next 项目规范、路线图与使用文档',
    themeConfig: {
        nav: [
            { text: '首页', link: '/' },
            { text: '路线图', link: '/plan/roadmap' },
            { text: '待办', link: '/plan/todo' },
            { text: '开发规范', link: '/standards/development' },
            { text: '使用说明', link: '/usage' },
            {
                text: '关于',
                items: [
                    { text: '仓库', link: 'https://github.com/CaoMeiYouRen/rss-impact-next' },
                    { text: '贡献指南', link: 'https://github.com/CaoMeiYouRen/rss-impact-next/blob/master/CONTRIBUTING.md' },
                    { text: '安全政策', link: 'https://github.com/CaoMeiYouRen/rss-impact-next/blob/master/SECURITY.md' },
                ],
            },
        ],
        sidebar: [
            {
                text: '总览',
                items: [
                    { text: '文档总览', link: '/README' },
                    { text: '使用与配置', link: '/usage' },
                ],
            },
            {
                text: '项目规划',
                items: [
                    { text: '路线图', link: '/plan/roadmap' },
                    { text: '当前待办', link: '/plan/todo' },
                    { text: '待办归档', link: '/plan/todo-archive' },
                ],
            },
            {
                text: '规范',
                items: [
                    { text: '开发规范', link: '/standards/development' },
                    { text: '文档规范', link: '/standards/documentation' },
                    { text: '测试规范', link: '/standards/testing' },
                    { text: 'API 规范', link: '/standards/api' },
                    { text: '安全规范', link: '/standards/security' },
                    { text: '规划规范', link: '/standards/planning' },
                ],
            },
        ],
        lastUpdatedText: '最后更新时间',
        docFooter: {
            prev: '上一页',
            next: '下一页',
        },
        outline: {
            label: '页面导航',
        },
        editLink: {
            pattern: 'https://github.com/CaoMeiYouRen/rss-impact-next/edit/master/docs/:path',
            text: '在 GitHub 上编辑此页',
        },
        socialLinks: [
            { icon: 'github', link: 'https://github.com/CaoMeiYouRen/rss-impact-next' },
        ],
        search: {
            provider: 'local',
        },
        footer: {
            message: 'Docs for RSS Impact Next',
            copyright: 'Copyright © 2026 CaoMeiYouRen',
        },
    },
})
