// Draws src/wood.webp, the walnut table. Run it again only to change the wood:
//   node tools/wood.ts <folder that has playwright-core> <browser>
import { createRequire, stripTypeScriptTypes } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { traceLeaf } from '../src/art.ts'

/** Walnut with a few leaves carved into it. */
function drawWood(size: number, rnd: () => number): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = size
  const g = c.getContext('2d')!
  g.fillStyle = '#4a2c1b'; g.fillRect(0, 0, size, size)
  for (let i = 0; i < 520; i++) {
    const y = rnd() * size, a = 5 + rnd() * 16, f = 1 + Math.floor(rnd() * 2), p = rnd() * 6.28
    g.strokeStyle = rnd() < 0.62 ? `rgba(24,11,5,${0.05 + rnd() * 0.16})` : `rgba(158,98,56,${0.04 + rnd() * 0.1})`
    g.lineWidth = (0.5 + rnd() * 3.4) * (size / 1024)
    for (const oy of [0, -size, size]) {
      g.beginPath()
      for (let x = 0; x <= size; x += size / 32) { const yy = y + oy + Math.sin((x / size) * 6.283 * f + p) * a; x ? g.lineTo(x, yy) : g.moveTo(x, yy) }
      g.stroke()
    }
  }
  for (const [x, y, r, t] of [[0.2, 0.26, 0.12, 0.5], [0.72, 0.17, 0.08, -0.7], [0.52, 0.62, 0.1, 2.5], [0.14, 0.78, 0.075, -0.2], [0.85, 0.7, 0.12, 0.9]]) {
    for (const [d, col] of [[0.004, 'rgba(190,126,78,.3)'], [0, 'rgba(18,7,3,.62)']] as const) {
      g.strokeStyle = col; g.lineWidth = size * 0.0032; g.beginPath(); traceLeaf(g, (x + d) * size, (y + d) * size, r * size, -1, t); g.closePath(); g.stroke()
    }
  }
  return c
}

const seeded = (a: number) => () => { a = (a * 16807) % 2147483647; return a / 2147483647 }
if (process.argv[2]) {
  const { chromium } = createRequire(process.argv[2] + '/')('playwright-core')
  const browser = await chromium.launch({ executablePath: process.argv[3], headless: true }), page = await browser.newPage()
  const art = stripTypeScriptTypes(readFileSync(new URL('../src/art.ts', import.meta.url), 'utf8')).replace(/^import .*$/gm, '').replace(/^export /gm, '')
  const url: string = await page.evaluate(`(() => { ${art}\n${drawWood}\nconst seeded = ${seeded}\nreturn drawWood(1024, seeded(77)).toDataURL('image/webp', 0.72) })()`)
  writeFileSync(new URL('../src/wood.webp', import.meta.url), Buffer.from(url.split(',')[1], 'base64'))
  await browser.close()
}
