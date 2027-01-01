/** @type {import('@docusaurus/types').Config} */
module.exports = {
  title: 'code-align',
  tagline: 'Turn decisions into proof.',
  url: 'https://code-align.alvst.chatgpt.site',
  baseUrl: '/',
  favicon: 'mark.svg',
  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',
  trailingSlash: true,
  markdown: { hooks: { onBrokenMarkdownLinks: 'throw' } },
  presets: [
    [
      'classic',
      {
        blog: false,
        docs: { sidebarPath: require.resolve('./sidebars.js') },
        theme: { customCss: require.resolve('./src/css/site.css') },
        sitemap: false,
      },
    ],
  ],
  themeConfig: {
    colorMode: { defaultMode: 'dark', disableSwitch: true },
    navbar: {
      title: 'code-align',
      logo: { src: 'mark.svg', alt: '' },
      items: [
        { label: 'Playground', to: '/#playground', position: 'left' },
        { label: 'How it works', to: '/#how-it-works', position: 'left' },
        { label: 'Documentation', to: '/docs/quick-start/', position: 'left' },
        {
          label: 'GitHub',
          href: 'https://github.com/alvis/code-align',
          position: 'right',
          className: 'github-nav',
        },
        {
          label: 'Get started',
          to: '/docs/quick-start/',
          position: 'right',
          className: 'start-nav',
        },
      ],
    },
  },
};
