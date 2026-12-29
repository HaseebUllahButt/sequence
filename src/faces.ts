// One small picture for each bot, drawn from its name. People get their first letter.
import { h } from './ui.ts'
const L = 'fill="none" stroke-linecap="round" stroke-linejoin="round"'
const petals = (n: number, d: string, fill: string, turn = 0) => Array.from({ length: n }, (_, i) => `<path d="${d}" fill="${fill}" transform="rotate(${turn + (360 / n) * i} 24 24)"/>`).join('')
const waves = `<path d="M6 39q4.5-4 9 0t9 0 9 0 9 0" stroke="#1f6f94" stroke-width="2.6" ${L}/>`
const ART: Record<string, string> = {
  Kesar: `<path d="M24 42V29" stroke="#4d7a4a" stroke-width="2.6" ${L}/><path d="M24 31C13 28 9 18 12 8c7 3 11 10 12 23Z" fill="#8fb4dc"/><path d="M24 31c11-3 15-13 12-23-7 3-11 10-12 23Z" fill="#8fb4dc"/><path d="M24 32c-7-7-7-18 0-27 7 9 7 20 0 27Z" fill="#4f7fb8"/><path d="M24 27V13M24 24l-5-8M24 24l5-8" stroke="#e07a1c" stroke-width="2.4" ${L}/>`,
  Badam: `<path d="M23 44C10 40 8 23 23 6c16 14 16 32 0 38Z" fill="#a8642e"/><path d="M23 6c16 14 16 32 0 38 5-11 5-26 0-38Z" fill="#874a1e"/><path d="M17 22c-2 5-1 11 2 15M23 16c-1 8-1 16 0 23M29 22c2 5 1 11-1 15" stroke="#dba46a" stroke-width="1.6" ${L}/><path d="M24 8c4-5 10-6 15-4-2 6-8 8-15 4Z" fill="#4d7a4a"/>`,
  Kahwa: `<path d="M35 22c9-2 9 11-2 11" stroke="#b8291f" stroke-width="3" ${L}/><path d="M9 19h28c0 13-5 20-14 20S9 32 9 19Z" fill="#b8291f"/><ellipse cx="23" cy="19" rx="14" ry="3.6" fill="#e3a63a"/><path d="M12 27q5.5 5 11 0t11 0" stroke="#f0c9a0" stroke-width="1.6" ${L}/><path d="M10 42h26" stroke="#7d2419" stroke-width="3" ${L}/><path d="M18 13q-3-3 0-6M27 13q-3-3 0-6" stroke="#9b8f78" stroke-width="2" ${L}/>`,
  Wular: `<path d="M24 33C12 34 6 28 4 20c9 0 16 4 20 13Zm0 0c12 1 18-5 20-13-9 0-16 4-20 13Z" fill="#e9a3a0"/><path d="M24 34c-9-3-12-12-11-21 7 4 11 11 11 21Zm0 0c9-3 12-12 11-21-7 4-11 11-11 21Z" fill="#d96f70"/><path d="M24 34c-6-7-6-18 0-26 6 8 6 19 0 26Z" fill="#f4c3bd"/>${waves}`,
  Zoji: `<circle cx="35" cy="13" r="5.5" fill="#e3a63a"/><path d="M2 40 18 12l15 28Z" fill="#35576a"/><path d="M20 40 33 20l13 20Z" fill="#4f7a8c"/><path d="m18 12-6.5 11.5 4-1.5 3 3 3-3 3 1Z" fill="#fff"/><path d="m33 20-4 6 3-.5 2 2 3-2Z" fill="#fff"/>`,
  Shikara: `<path d="M13 17h20l3 6H10Z" fill="#b8291f"/><path d="M13 17q10-7 20 0" fill="#e3a63a"/><path d="M14 23v8M23 23v8M32 23v8" stroke="#6d3f1d" stroke-width="2.2" ${L}/><path d="M3 27c5 4 10 4 20 4s16 0 22-6c-1 8-7 12-14 12H15C9 37 5 33 3 27Z" fill="#874a1e"/>${waves}`,
  Gulmarg: petals(9, 'M24 24C18 16 19 8 24 4c5 4 6 12 0 20Z', '#fff') + petals(9, 'M24 24C21 17 22 11 24 8c2 3 3 9 0 16Z', '#f1dfc0', 20) + `<circle cx="24" cy="24" r="6" fill="#e3a63a"/><circle cx="24" cy="24" r="2.8" fill="#b9741b"/>`,
  Kangri: `<path d="M12 20C10 4 38 4 36 20" stroke="#874a1e" stroke-width="3" ${L}/><path d="M9 21h30c0 6-3 9-5 12l2 9H12l2-9c-2-3-5-6-5-12Z" fill="#c98a45"/><path d="M12 27h24M14 33h20M13 38h22M19 22l-1 19M24 22v19M29 22l1 19" stroke="#874a1e" stroke-width="1.5" ${L}/><ellipse cx="24" cy="21" rx="15" ry="4" fill="#4a2415"/><circle cx="19" cy="21" r="2" fill="#e8622a"/><circle cx="25" cy="20" r="2.3" fill="#f2a03a"/><circle cx="30" cy="21.5" r="1.8" fill="#e8622a"/>`,
}
export function face(name: string, bot: boolean): HTMLElement {
  if (!bot) return h('i', { class: 'face letter' }, Array.from(name)[0]?.toUpperCase() ?? '?')
  const e = h('i', { class: 'face' })
  // Fixed drawings from this file only. A name never becomes part of the page code.
  e.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${Object.hasOwn(ART, name) ? ART[name] : ART.Gulmarg}</svg>`
  return e
}
