// Draws src/wood.webp (the walnut table) and src/board.webp and src/board-small.webp (the first picture of the board).
// Run it again after a change to the art:
//   node tools/pictures.ts <folder that has playwright-core> <browser> [deck]
// With a deck folder it also makes src/faces.webp from JS.svg ... KD.svg of the public domain deck at
// https://github.com/notpeter/Vector-Playing-Cards (by Byron Knoll).
import { createRequire, stripTypeScriptTypes } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { makeLayout } from '../src/rules.ts'

/** Plain walnut. */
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
  return c
}

const seeded = (a: number) => () => { a = (a * 16807) % 2147483647; return a / 2147483647 }
if (process.argv[2]) {
  const { chromium } = createRequire(process.argv[2] + '/')('playwright-core')
  const browser = await chromium.launch({ executablePath: process.argv[3], headless: true }), page = await browser.newPage()
  const art = stripTypeScriptTypes(readFileSync(new URL('../src/art.ts', import.meta.url), 'utf8')).replace(/^import .*$/gm, '').replace(/^export /gm, '')
  const rules = stripTypeScriptTypes(readFileSync(new URL('../src/rules.ts', import.meta.url), 'utf8')).replace(/^export /gm, '')
  const font = readFileSync(new URL('../node_modules/@fontsource-variable/anek-latin/files/anek-latin-latin-wght-normal.woff2', import.meta.url)).toString('base64')
  const save = async (name: string, code: string) => {
    const url: string = await page.evaluate(`(async () => { ${rules}\n${art}\n${drawWood}\nconst seeded = ${seeded}
      const f = new FontFace('Anek Latin Variable', 'url(data:font/woff2;base64,${font})', { weight: '100 800' }); document.fonts.add(await f.load())
      return (${code}).toDataURL('image/webp', ${name === 'faces.webp' ? 0.6 : 0.74}) })()`)
    writeFileSync(new URL('../src/' + name, import.meta.url), Buffer.from(url.split(',')[1], 'base64'))
  }
  const data = (file: string | URL, type: string) => `data:${type};base64,${readFileSync(file).toString('base64')}`
  if (process.argv[4]) {
    const cards = ['J', 'Q', 'K'].flatMap((r) => ['S', 'H', 'C', 'D'].map((x) => data(`${process.argv[4]}/${r}${x}.svg`, 'image/svg+xml')))
    await save('faces.webp', `await (async () => {
      const c = document.createElement('canvas'); c.width = FACE_W * 4; c.height = FACE_H * 3; const g = c.getContext('2d')
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'
      let i = 0
      for (const src of ${JSON.stringify(cards)}) {
        const m = new Image(); m.src = src; await m.decode()
        // Only the framed picture in the middle of the card.
        const W = FACE_W / 0.703, H = W * (242.667 / 167.087), x = (i % 4) * FACE_W, y = Math.floor(i / 4) * FACE_H
        g.save(); g.beginPath(); g.rect(x, y, FACE_W, FACE_H); g.clip(); g.drawImage(m, x + FACE_W / 2 - W / 2, y + FACE_H / 2 - H / 2, W, H); g.restore(); i++
      }
      return c })()`)
  }
  await save('wood.webp', 'drawWood(1024, seeded(77))')
  for (const [name, size] of [['board.webp', 1024], ['board-small.webp', 640]] as const) await save(name, `await (async () => { const m = new Image(); m.src = '${data(new URL('../src/faces.webp', import.meta.url), 'image/webp')}'; await m.decode(); setFaces(m); return drawBoard(${JSON.stringify(makeLayout('classic'))}, ${size}) })()`)
  await browser.close()
}
