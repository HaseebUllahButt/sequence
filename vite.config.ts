import { defineConfig } from 'vite'

// Fetch the 3D table and the two fonts together with the first screen, not after it.
export default defineConfig({
  build: { chunkSizeWarningLimit: 700 },
  plugins: [{
    name: 'early-files',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const names = Object.keys(ctx.bundle ?? {}), find = (re: RegExp) => names.filter((n) => re.test(n))
        return [
          ...find(/scene-.*\.js$/).map((n) => ({ tag: 'link', attrs: { rel: 'modulepreload', href: '/' + n, crossorigin: true, fetchpriority: 'low' }, injectTo: 'head' as const })),
          ...find(/(anek-latin-latin-wght|rozha-one-latin-400).*\.woff2$/).map((n) => ({ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: '/' + n, crossorigin: true }, injectTo: 'head' as const })),
        ]
      },
    },
  }],
})
