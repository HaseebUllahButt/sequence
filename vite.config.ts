import { defineConfig } from 'vite'

// Fetch the table picture and the two fonts together with the first screen, not after it.
export default defineConfig({
  plugins: [{
    name: 'early-files',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const names = Object.keys(ctx.bundle ?? {}), find = (re: RegExp) => names.filter((n) => re.test(n))
        return [
          ...find(/wood-.*\.webp$/).map((n) => ({ tag: 'link', attrs: { rel: 'preload', as: 'image', href: '/' + n }, injectTo: 'head' as const })),
          ...find(/(rubik-latin-wght|lilita-one-latin-400).*\.woff2$/).map((n) => ({ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: '/' + n, crossorigin: true }, injectTo: 'head' as const })),
        ]
      },
    },
  }],
})
