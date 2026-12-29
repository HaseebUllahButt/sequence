import { leafPath } from './art.ts'

type Child = Node | string | null | false | undefined
type Props = Record<string, unknown>
/** Makes one element. Text is always set as text, never as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener)
    else if (k === 'class') e.className = v as string
    else if (k === 'style') e.style.cssText = v as string
    else if (k === 'value') (e as unknown as HTMLInputElement).value = v as string
    else e.setAttribute(k, v === true ? '' : String(v))
  }
  e.append(...kids.filter((x): x is Node | string => !!x))
  return e
}

const svg = (body: string, cls = 'ic', box = 24) => {
  const t = document.createElement('template')
  t.innerHTML = `<svg class="${cls}" viewBox="0 0 ${box} ${box}" aria-hidden="true">${body}</svg>`
  return t.content.firstElementChild as SVGElement
}
const line = (d: string) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
const LEAF = leafPath()
export const leaf = (cls = 'leaf') => svg(`<path d="${LEAF}" fill="currentColor"/>`, cls)
/** A flat picture of a team token. */
export const token = (team: number, cls = 'token') => svg(`<circle cx="12" cy="12" r="11.5" fill="var(--t${team})"/><circle cx="12" cy="12" r="9.6" fill="none" stroke="var(--l${team})" stroke-opacity=".55" stroke-width=".8"/><path d="${LEAF}" fill="var(--l${team})" transform="translate(4 4) scale(.667)"/>`, cls)

export const icon = {
  back: () => svg(line('M15 5l-7 7 7 7')),
  close: () => svg(line('M6 6l12 12M18 6L6 18')),
  chat: () => svg(line('M4 5h16v11H11l-5 4v-4H4Z')),
  sound: () => svg(line('M4 9v6h4l5 4V5L8 9ZM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11')),
  soundOff: () => svg(line('M4 9v6h4l5 4V5L8 9ZM17 10l4 4M21 10l-4 4')),
  send: () => svg(line('M5 12h14M13 6l6 6-6 6')),
  share: () => svg(line('M12 15V4M8 7.5 12 3.5l4 4M5 12v8h14v-8')),
  bot: () => svg(line('M5 9h14v10H5ZM12 9V5M9 13.5v1M15 13.5v1M2.5 13v3M21.5 13v3')),
  crown: () => svg(line('M4 18h16M4 15 3 7l5 4 4-6 4 6 5-4-1 8Z')),
  plus: () => svg(line('M12 5v14M5 12h14')),
  door: () => svg(line('M11 4h8v16h-8M3 12h11M10.5 8.5 14 12l-3.5 3.5')),
  people: () => svg(line('M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6.5 6.5 0 0 1 3.5 5.5')),
  lock: () => svg(line('M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3')),
  swap: () => svg(line('M4 9h14l-4-4M20 15H6l4 4')),
}

/** A message with a close button. It also leaves by itself. */
export function toast(text: string, kind = 'bad') {
  const box = document.getElementById('toasts')!
  if ([...box.children].some((c) => c.firstChild?.textContent === text)) return
  const gone = () => el.remove()
  const el = h('div', { class: 'toast ' + kind, role: 'alert' }, h('span', {}, text), h('button', { 'aria-label': 'Close message', onclick: gone }, icon.close()))
  box.append(el)
  while (box.children.length > 3) box.firstChild!.remove()
  setTimeout(gone, 6000)
}
/** Replaces the children and keeps the keyboard focus on the same control. */
export function fill(el: Element, ...kids: Child[]) {
  const k = el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.k : undefined
  el.replaceChildren(...kids.filter((x): x is Node | string => !!x))
  if (k) el.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`)?.focus({ preventScroll: true })
}
