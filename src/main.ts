import '@fontsource/lilita-one/latin-400.css'
import '@fontsource-variable/rubik/wght.css'
import './style.css'
import { TEAMS, cardImage, fullName, setFaces, warmCards } from './art.ts'
import facesUrl from './faces.webp'
import { DEFAULTS, autoHand, findLines, isDead, isWild, isWind, lineCount, makeLayout, targets, type Line, type Settings } from './rules.ts'
import { frames, review, type Kind, type Moment } from './review.ts'
import { newCode, type Saved, type ChatLine, type Person, type RoomView } from './proto.ts'
import { Scene } from './scene.ts'
import { Net, myKey } from './net.ts'
import { leafFall } from './leaves.ts'
import { play as sound, setSound, soundOn } from './sound.ts'
import { fill, h, icon, toast, token } from './ui.ts'
import { flat, type Rect } from './camera.ts'

const $ = (id: string) => document.getElementById(id)!
const app = $('app'), canvas = $('table') as HTMLCanvasElement
const wide = matchMedia('(min-width: 1000px)')

let scene: Scene | null = null
let net: Net | null = null
let view: RoomView | null = null
let linkUp = false
let chat: ChatLine[] = []
let unread = 0
let chatOpen = false
let picked = -1 // place of the chosen card in the hand
let hovered = -1
let waiting = false // a move is on its way to the room
let shownGame = -1
let turnEnds = 0
let myName = localStorage.getItem('name') ?? ''
const roomInPath = () => /^\/([A-Za-z]{4})\/?$/.exec(location.pathname)?.[1].toUpperCase() ?? null

// ---------- the 3D table loads beside the first screen

const fonts = Promise.all([document.fonts.load('800 40px "Rubik Variable"', 'A10'), document.fonts.load('40px "Lilita One"', 'C')])
const faceArt = new Image()
faceArt.fetchPriority = 'low' // the first picture of the board goes first
faceArt.src = facesUrl
const faces = faceArt.decode().then(() => createImageBitmap(faceArt)).then((art) => {
  setFaces(art)
  if (view?.game && !looking) { document.getElementById('hand')?.replaceChildren(); document.getElementById('bank')?.removeAttribute('data-key'); paint() }
}).catch(() => {})
const failed = (e: unknown) => { console.error(e); toast('The 3D table could not start. Turn on graphics acceleration in this browser.') }
const CLASSIC = makeLayout('classic')
try {
  scene = new Scene(canvas, $('poster') as HTMLImageElement, CLASSIC.join(), Promise.all([fonts, faces]))
  void Promise.all([fonts, faces]).then(warmCards)
  scene.onLand = (k) => sound(k)
  scene.onFail = failed
  scene.onReady = () => { canvas.classList.add('ready'); setTimeout(() => $('poster').remove(), 500) }
  ;(window as unknown as { scene: Scene }).scene = scene
} catch (e) { failed(e) }

/** The first screen: the real board, seen low across the table, with a line being made. */
function showcase() {
  if (!scene || view) return
  const b = new Array<number>(100).fill(-1)
  scene.highlight(null)
  scene.setLayout(CLASSIC)
  for (const [c, t] of [[33, 1], [34, 1], [43, 2], [25, 2], [64, 1], [57, 1], [47, 2], [72, 2], [66, 0], [18, 0], [81, 1], [58, 2]]) b[c] = t
  scene.sync(b, [], -1, true)
  const run = [35, 44, 53, 62, 71]
  run.forEach((c, i) => setTimeout(() => {
    if (view || !scene) return
    b[c] = 0
    scene.sync([...b], i === 4 ? [{ team: 0, cells: run }] : [], -1, false)
  }, 500 + i * 330))
}

function aim(jump = false) {
  const st = document.getElementById('stage'), w = innerWidth, ht = innerHeight
  let to: Rect, tilt: number
  if (st && app.classList.contains('lobby') && !wide.matches) { to = { x: -w * 0.04, y: st.getBoundingClientRect().y, w: w * 1.08, h: w * 1.24 }; tilt = 0.5 } // the room sheet lies on the board
  else if (st) { const r = st.getBoundingClientRect(); to = { x: r.x, y: r.y, w: r.width, h: r.height }; tilt = app.classList.contains('lobby') ? 0.42 : wide.matches ? 0.3 : 0.1 }
  else if (w < 700) { to = { x: -w * 0.18, y: ht * 0.2, w: w * 1.36, h: ht * 0.48 }; tilt = 0.86 }
  else { to = { x: w * 0.5 - Math.min(w * 0.42, ht * 0.95), y: ht * 0.16, w: Math.min(w * 0.84, ht * 1.9), h: ht * 0.6 }; tilt = 0.98 }
  scene?.look(to, tilt, jump)
  // Until the 3D table is ready, a flat picture of the board stands in the same place.
  const poster = document.getElementById('poster')
  if (poster && to.w > 20 && to.h > 20) { poster.style.transform = flat(to, tilt, 1024); poster.classList.toggle('on', !view?.game || view.game.layout.join() === CLASSIC.join()) }
}
new ResizeObserver(() => aim(true)).observe(document.documentElement)
// The board follows its free space, which changes when the team boxes fill up.
const room = new ResizeObserver(() => aim())

// ---------- first screen

function saveName(v: string) { myName = v.trim().slice(0, 16); localStorage.setItem('name', myName) }
const nameField = (done?: () => void) =>
  h('label', { class: 'name' }, h('span', { class: 'hush' }, 'Your name'),
    h('input', { id: 'name', value: myName, maxlength: 16, placeholder: 'Your name', autocomplete: 'nickname', enterkeyhint: 'go', oninput: (e: Event) => saveName((e.target as HTMLInputElement).value), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') done?.() } }))

function home() {
  document.title = 'Sequence'
  app.className = 'home'
  const act = (art: Node, text: string, go: () => void) => h('button', { class: 'deal', onclick: go }, h('i', {}, art), h('b', {}, text))
  fill(app,
    h('h1', {}, 'Sequence'),
    h('div', { class: 'dock' },
      h('div', { class: 'fan' },
        act(h('span', { class: 'duo' }, token(0), token(2)), 'Play bots', () => create(true)),
        act(icon.people(), 'New room', () => create(false)),
        act(icon.door(), 'Join room', askCode)),
      nameField(),
      h('button', { class: 'plain', onclick: () => void myGames() }, 'My games')))
}

/** Opens a new room at once. The browser picks the code, and the server confirms the room a moment later. */
function create(bots: boolean) {
  const code = newCode(), s = { ...DEFAULTS }
  history.pushState(null, '', '/' + code)
  if (!myName) saveName('Player')
  connect(code, bots ? 'bots' : 'room')
  const bot = (name: string) => (bots ? { kind: 'bot' as const, name, pid: null, on: true } : null)
  take({ t: 'room', code, you: '', seat: 0, host: '', phase: 'lobby', locked: false, settings: s, wins: [0, 0, 0], game: null,
    seats: [{ kind: 'human', name: myName, pid: '', on: true }, bot('Bot 1'), bot('Bot 2')], people: [{ pid: '', name: myName, on: true, seat: 0 }] })
}

function sheet(cls: string, label: string, ...kids: (Node | null)[]) {
  const d = h('dialog', { class: 'sheet paper ' + cls, 'aria-label': label, onclick: (e: Event) => { if (e.target === d) d.close() }, onclose: () => d.remove() },
    h('div', { class: 'in' }, h('button', { class: 'round x', 'aria-label': 'Close', onclick: () => d.close() }, icon.close()), ...kids))
  document.body.append(d)
  d.showModal()
  return d
}

function askCode() {
  const inp = h('input', { class: 'code', maxlength: 4, 'aria-label': 'Room code', placeholder: 'CODE', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'go',
    oninput: () => { inp.value = inp.value.toUpperCase().replace(/[^A-Z]/g, ''); if (inp.value.length === 4) { const c = inp.value; d.close(); history.pushState(null, '', '/' + c); route() } } })
  const d = sheet('small', 'Join room', h('h2', {}, 'Room code'), inp)
  inp.focus()
}

function invite(code: string) {
  app.className = 'home'
  const go = () => { if (!myName) { $('name').focus(); return } enter(code) }
  fill(app, h('h1', {}, 'Sequence'), h('div', { class: 'dock' }, h('p', { class: 'bigcode' }, code), nameField(go), h('button', { class: 'main', onclick: go }, 'Join room')))
  $('name').focus()
}

function route() {
  const code = roomInPath()
  if (net) { net.leave(); reset() }
  if (!code) { home(); showcase() } else if (myName) enter(code)
  else { invite(code); showcase() }
}
function reset() { looking = null; queue.length = 0; net = null; view = null; chat = []; unread = 0; chatOpen = false; picked = -1; shownGame = -1; waiting = false; document.querySelectorAll('dialog').forEach((d) => d.close()) }
function goHome() { history.pushState(null, '', '/'); reset(); home(); showcase() }
addEventListener('popstate', route)

function enter(code: string) {
  if (!myName) saveName('Player')
  app.className = 'home wait'
  fill(app, h('h1', {}, 'Sequence'), h('p', { class: 'bigcode', role: 'status' }, code))
  connect(code, '')
}
function connect(code: string, make: '' | 'room' | 'bots') {
  net = new Net(code, make, () => myName, {
    code: (c) => { history.replaceState(null, '', '/' + c); if (view) { view = { ...view, code: c }; paint() } },
    link: (up) => { linkUp = up; document.body.classList.toggle('offline', !up); if (!up) waiting = false },
    end: (why) => { toast(why); goHome() },
    message: (m) => afterTap(() => {
      if (!net) return
      if (m.t === 'room') {
        take(m)
      } else if (m.t === 'no') { waiting = false; toast(m.why) }
      else {
        chat = m.fresh ? [...chat, ...m.lines] : m.lines
        if (m.fresh && m.lines[0].pid !== view?.you) { sound('chat'); if (!chatShown()) { unread++; bubble(m.lines[0]) } }
        paintChat()
      }
    }),
  })
}

// A new picture that arrives in the middle of a tap would replace the button under the finger, and the tap would be lost.
// So it waits until the tap is over, for half a second at most.
let tapping = 0
const queue: (() => void)[] = []
function afterTap(go: () => void) { if (tapping) queue.push(go); else go() }
function tapEnds(ms: number) { clearTimeout(tapping); tapping = window.setTimeout(() => { tapping = 0; for (const go of queue.splice(0)) go() }, ms) }
addEventListener('pointerdown', () => tapEnds(500), true)
addEventListener('pointerup', () => { if (tapping) tapEnds(40) }, true)
addEventListener('pointercancel', () => { if (tapping) tapEnds(0) }, true)

// ---------- a new picture of the room arrives

let wasTurn = false
function take(v: RoomView) {
  const old = view
  // An old picture must not undo a move that this player just made.
  if (waiting && v.game && old?.game && v.game.n < old.game.n && v.phase === old.phase) return
  waiting = false
  view = v
  // Somebody looks back at the finished game: the room waits behind it until something new starts.
  if (looking && v.phase === 'over') return
  if (looking) { looking = null; mode = '' }
  if (!old || old.phase !== v.phase || old.seat !== v.seat) { picked = -1 }
  turnEnds = v.game?.timeLeft != null ? performance.now() + v.game.timeLeft : 0
  hovered = -1
  if (picked >= 0 && (!v.game || old?.game?.hand[picked] !== v.game.hand[picked])) picked = -1
  // After a swap, the next dead card is ready to go too.
  if (swapping && v.phase === 'play' && v.game!.turn === v.seat) picked = v.game!.hand.findIndex((c) => isDead(v.game!, c))
  swapping = false
  paint()
  const act = v.game?.act, was = old?.game
  if (act && was && v.phase !== 'lobby' && act.id !== (was.act?.id ?? 0)) {
    const me = act.seat === v.seat, who = v.seats[act.seat]?.name ?? 'A player'
    if (act.kind === 'shuffle') { sound('shuffle'); toast(me ? 'You shuffled the bank' : `${who} shuffled the bank`, 'good') }
    else if (act.kind === 'early') { if (me) sound('lost'); toast(me ? `Too early. You lost the ${fullName(act.card)}.` : `${who} played too early and lost the ${fullName(act.card)}.`, me ? 'bad' : 'good') }
    else if (me) sound('pick')
  }
  const mine = v.phase === 'play' && v.game!.turn === v.seat
  if (mine && !wasTurn) sound('turn')
  wasTurn = mine
  if (v.phase === 'over' && old && old.phase !== 'over') finish()
}
const myTurn = () => !!view && view.phase === 'play' && view.game!.turn === view.seat && !waiting
const teamOf = (seat: number) => seat % view!.settings.teams
const isHost = () => view!.host === view!.you

function finish() {
  const w = view!.game!.winner!
  setTimeout(() => { if (view?.phase === 'over' && !looking) { sound('win'); if (w >= 0) leafFall() } }, 900)
}

let mode = ''
function paint() {
  const v = view!
  const want = v.phase === 'lobby' ? 'lobby' : 'game'
  if (mode !== want || !document.getElementById('side')) { document.querySelectorAll<HTMLDialogElement>('dialog.rules').forEach((d) => d.close()); build(want) }
  document.title = v.phase === 'play' && v.game!.turn === v.seat ? 'Your turn · Sequence' : `${v.code} · Sequence`
  if (want === 'lobby') { paintLobby(); if (scene) { shownGame = 0; scene.highlight(null); scene.setLayout(CLASSIC); scene.sync(new Array(100).fill(-1), [], -1, true) } }
  else paintGame()
  paintPeople()
}

function build(want: string) {
  mode = want
  app.className = want
  const tools = h('div', { id: 'tools' })
  const side = h('section', { id: 'side', 'aria-label': 'Chat' }, h('div', { id: 'talk' }), h('ol', { id: 'log' }),
    h('form', { id: 'say', onsubmit: (e: Event) => { e.preventDefault(); const i = $('msg') as HTMLInputElement, text = i.value.trim(); if (text && net?.send({ t: 'chat', text })) i.value = '' } },
      h('input', { id: 'msg', maxlength: 200, placeholder: 'Message', 'aria-label': 'Message', autocomplete: 'off', enterkeyhint: 'send' }), h('button', { class: 'round', 'aria-label': 'Send' }, icon.send())))
  if (want === 'lobby') fill(app, tools, h('div', { id: 'stage' }), h('main', { id: 'room', class: 'paper' }), side)
  else fill(app, tools, h('div', { id: 'teams' }), h('div', { id: 'stage' }), h('div', { id: 'foot' }, h('button', { id: 'bank', class: 'pile', onclick: tapBank }), h('p', { id: 'note' }), h('button', { id: 'spent', class: 'pile', onclick: tapSpent }), h('div', { id: 'hand' }), h('div', { id: 'end' })), side)
  app.classList.toggle('chatting', chatOpen)
  paintChat()
  room.disconnect()
  room.observe($('stage'))
  aim(shownGame < 0)
}

// ---------- top buttons and chat

const chatShown = () => wide.matches || chatOpen
function toggleChat(on = !chatOpen) {
  chatOpen = on
  if (on) unread = 0
  app.classList.toggle('chatting', on)
  if (on && !wide.matches) $('msg').focus()
  if (view) paintPeople()
  paintChat()
}
function paintTools() {
  const v = view!
  const b = (k: string, label: string, art: Node, go: () => void, cls = '', extra: Node | null = null) => h('button', { class: 'round ' + cls, 'aria-label': label, title: label, 'data-k': k, onclick: go }, art, extra)
  fill($('tools'),
    b('leave', 'Leave', icon.back(), askLeave),
    v.phase === 'lobby' ? h('span', { class: 'gap' }) : h('button', { class: 'code', 'data-k': 'code', title: 'Share', 'aria-label': `Share room ${v.code}`, onclick: share }, v.code, icon.share()),
    v.phase !== 'lobby' && isHost() ? b('people', 'Players and room', icon.people(), manage) : null,
    b('sound', soundOn ? 'Sound off' : 'Sound on', soundOn ? icon.sound() : icon.soundOff(), () => { setSound(!soundOn); paintTools() }),
    b('chat', 'Chat', icon.chat(), () => toggleChat(), 'narrow', unread ? h('em', {}, String(unread)) : null))
}
async function share() {
  const url = `${location.origin}/${view!.code}`
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: 'Sequence', url }) } catch { /* the player closed it */ } return }
  try { await navigator.clipboard.writeText(url); toast('Link copied', 'good') } catch { toast(url, 'good') }
}
function askLeave() {
  if (view?.phase === 'lobby') { net?.leave(); goHome(); return }
  const d = sheet('small', 'Leave', h('h2', {}, 'Leave the game?'), h('button', { class: 'main', onclick: () => { d.close(); net?.leave(); goHome() } }, 'Leave'))
}

function paintPeople() {
  paintTools()
  fill($('talk'), h('h2', {}, 'Chat'), h('button', { class: 'round x narrow', 'aria-label': 'Close chat', 'data-k': 'x', onclick: () => toggleChat(false) }, icon.close()))
}

function paintChat() {
  const log = document.getElementById('log')
  if (!log || !view) return
  const t = view.settings.teams
  log.replaceChildren(...chat.map((c) => h('li', { class: c.pid === view!.you ? 'me' : '' }, h('b', { style: c.seat >= 0 ? `color:var(--i${c.seat % t})` : '' }, c.name), h('span', {}, c.text))))
  log.scrollTop = log.scrollHeight
}
function bubble(c: ChatLine) {
  document.querySelector('.bubble')?.remove()
  const b = h('button', { class: 'bubble', onclick: () => { b.remove(); toggleChat(true) } }, h('b', {}, c.name), h('span', {}, c.text))
  document.body.append(b)
  setTimeout(() => b.remove(), 4500)
}

const letter = (name: string) => h('i', { class: 'face' }, name.startsWith('Bot ') ? name.slice(4) : Array.from(name)[0]?.toUpperCase() ?? '?')

// ---------- the room before a game

function paintLobby() {
  const v = view!, host = isHost(), s = v.settings
  const empty = v.seats.filter((x) => !x).length
  const watching = v.people.filter((p) => p.seat < 0)
  const two = s.perTeam === 2
  const seat = (i: number) => {
    const x = v.seats[i], me = i === v.seat, k = 'seat' + i
    if (!x) return h('div', { class: 'seat free' },
      h('button', { class: 'sit', 'data-k': k, 'aria-label': 'Sit here', onclick: () => net?.send({ t: 'sit', seat: i }) }, two ? 'Sit' : 'Sit here'),
      host ? h('button', { class: 'addbot', 'data-k': k + 'b', 'aria-label': 'Add bot', onclick: () => net?.send({ t: 'bot', seat: i }) }, two ? 'Bot' : 'Add bot') : null)
    return h('button', { class: 'seat' + (x.on ? '' : ' away'), 'data-k': k, 'data-pid': x.pid, disabled: !(me || host), onclick: () => seatMenu(i) },
      h('span', {}, x.name), x.on ? null : h('small', {}, 'away'), x.kind === 'human' && v.host === x.pid ? h('em', { title: 'Host' }, icon.crown()) : null)
  }
  fill($('room'),
    h('header', {}, h('h1', { class: 'code' }, v.code), h('button', { class: 'plain', 'data-k': 'bigcode', 'aria-label': `Share room ${v.code}`, onclick: share }, icon.share(), 'Share')),
    h('div', { class: 'tables' + (two ? ' two' : ''), style: `--p:${s.perTeam}` }, ...Array.from({ length: s.teams }, (_, t) =>
      h('div', { class: 'team', role: 'group', 'aria-label': `${TEAMS[t].name} team`, style: `--t:var(--t${t});--on:${t === 1 ? 'var(--ink)' : 'var(--ivory)'}` }, token(t), ...Array.from({ length: s.perTeam }, (_, k) => seat(t + k * s.teams)), v.wins[t] ? h('small', {}, `${v.wins[t]} won`) : null))),
    watching.length ? h('p', { class: 'watch' }, 'Watching: ', ...watching.flatMap((p, i) => [i ? ', ' : null, host && p.pid !== v.you ? h('button', { class: 'link', onclick: () => personMenu(p) }, p.name) : p.name])) : null,
    h('div', { class: 'bar' },
      h('div', { class: 'both' },
        row('Teams', s.teams, [[2, '2'], [3, '3']], (x) => set({ teams: x as 2 | 3 })),
        row('Players in a team', s.perTeam, [[1, '1'], [2, '2']], (x) => set({ perTeam: x as 1 | 2 }), 'Per team')),
      row('Mode', s.mode ?? 'normal', [['normal', 'Normal'], ['manual', 'Manual']], (x) => set({ mode: x })),
      s.mode === 'manual' ? h('p', { class: 'help' }, 'You draw your own cards from the bank. Play too early and you lose the card.') : null,
      row('Bots', s.level, [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], (x) => set({ level: x }))),
    h('div', { class: 'go' },
      h('button', { class: 'plain', 'data-k': 'rules', onclick: openRules }, host ? 'More rules' : 'Rules'),
      host
        ? h('button', { class: 'main', 'data-k': 'start', onclick: () => net?.send({ t: 'start' }) }, empty ? `Start with ${empty} ${empty > 1 ? 'bots' : 'bot'}` : 'Start')
        : h('p', { class: 'wait', role: 'status' }, `${v.people.find((p) => p.pid === v.host)?.name ?? 'The host'} starts the game`)))
  paintRules()
}
const set = (patch: Partial<Settings>) => { net?.send({ t: 'set', patch }) }
function row<T extends string | number>(label: string, now: T, opts: [T, string][], go: (x: T) => void, text = label) {
  const host = isHost()
  return h('div', { class: 'opt', role: 'group', 'aria-label': label }, h('span', {}, text), h('div', { class: 'seg' }, ...opts.map(([x, name]) => h('button', { 'data-k': label + x, 'aria-pressed': String(x === now), disabled: !host && x !== now, onclick: () => host && x !== now && go(x) }, name))))
}
function openRules() { sheet('rules', 'Rules', h('h2', {}, 'Rules'), h('div', { id: 'rules' })); paintRules() }
function paintRules() {
  const box = document.getElementById('rules'), v = view!, s = v.settings
  if (box) fill(box,
    row('Rows to win', s.lines, [[1, '1'], [2, '2'], [3, '3']], (x) => set({ lines: x })),
    row('Cards each', s.hand || autoHand(v.seats.length), [[4, '4'], [5, '5'], [6, '6'], [7, '7']], (x) => set({ hand: x })),
    row('Seconds per turn', s.timer, [[0, 'Off'], [15, '15'], [30, '30'], [60, '60']], (x) => set({ timer: x })),
    row('Board', s.board, [['classic', 'Classic'], ['shuffled', 'Shuffled']], (x) => set({ board: x })),
    row('New players', v.locked ? 'no' : 'yes', [['yes', 'Open'], ['no', 'Locked']], (x) => net?.send({ t: 'lock', on: x === 'no' })))
}

/** What the host can do with one person. */
function personActions(p: Person, close: () => void): Node[] {
  const v = view!, out: Node[] = [], me = p.pid === v.you
  const b = (text: string, go: () => void, cls = 'plain') => h('button', { class: cls, onclick: () => { go(); close() } }, text)
  if (!me && isHost()) out.push(b('Make host', () => net?.send({ t: 'host', pid: p.pid })), b('Kick', () => net?.send({ t: 'kick', pid: p.pid }), 'plain red'))
  return out
}
function personMenu(p: Person) {
  const d = sheet('small', p.name, h('h2', {}, p.name))
  d.firstElementChild!.append(...personActions(p, () => d.close()))
}
function seatMenu(i: number) {
  const v = view!, x = v.seats[i]
  if (!x) return
  const p = v.people.find((q) => q.pid === x.pid), me = i === v.seat, s = v.settings, acts: Node[] = []
  const d = sheet('small', x.name, me ? nameField(() => d.close()) : h('h2', {}, x.name))
  const was = myName
  if (me) d.addEventListener('close', () => { if (myName && myName !== was) net?.send({ t: 'name', name: myName }) })
  const b = (go: () => void, cls: string, ...kids: (Node | string)[]) => acts.push(h('button', { class: cls, onclick: () => { go(); d.close() } }, ...kids))
  if (v.phase === 'lobby') {
    if (isHost()) for (let t = 0; t < s.teams; t++) {
      if (t === i % s.teams) continue
      const seats = v.seats.map((_, k) => k).filter((k) => k % s.teams === t), to = seats.find((k) => !v.seats[k]) ?? seats.find((k) => v.seats[k]!.kind === 'bot') ?? seats[0]
      b(() => net?.send({ t: 'move', from: i, to }), 'plain', token(t), `Move to ${TEAMS[t].name}`)
    }
    if (me) b(() => net?.send({ t: 'stand' }), 'plain', 'Watch only')
    if (x.kind === 'bot' && isHost()) b(() => net?.send({ t: 'clear', seat: i }), 'plain red', 'Remove bot')
  } else if (x.kind === 'bot' && v.seat < 0 && v.phase === 'play') b(() => net?.send({ t: 'sit', seat: i }), 'main', 'Take this seat')
  if (p) acts.push(...personActions(p, () => d.close()))
  d.firstElementChild!.append(...acts)
  if (!acts.length && !me) d.close()
}
function manage() {
  const v = view!
  const d = sheet('small', 'Players', h('h2', {}, 'Players'),
    h('ul', { class: 'folk' }, ...v.people.map((p) => h('li', {}, p.seat >= 0 ? token(teamOf(p.seat)) : icon.people(), h('span', {}, p.name), p.pid === v.you ? null : h('button', { class: 'plain', onclick: () => { d.close(); personMenu(p) } }, 'Change')))),
    h('button', { class: 'plain', onclick: () => { d.close(); net?.send({ t: 'lock', on: !v.locked }) } }, icon.lock(), v.locked ? 'Open the room' : 'Lock the room'),
    h('button', { class: 'plain red', onclick: () => { d.close(); net?.send({ t: 'lobby' }) } }, 'End game'))
}

// ---------- looking back at a finished game

let looking: Saved | null = null
/** The game that just ended, as this player saw it. */
function lastGame(): Saved | null {
  const v = view!, p = v.played
  if (!p || v.seat < 0 || !p.steps.some((x) => x.h && x.s === v.seat)) return null
  return { id: '', at: p.at, seat: v.seat, names: v.seats.map((x) => x?.name ?? 'Player'), settings: v.settings, winner: v.game!.winner, layout: v.game!.layout, steps: p.steps }
}
const LABEL: Record<Kind, [string, string]> = { row: ['missed row', 'missed rows'], block: ['missed block', 'missed blocks'], jack: ['wasted jack', 'wasted jacks'], stuck: ['wasted token', 'wasted tokens'] }
const TIP: Record<Kind, string> = {
  row: 'Before each turn, look for a line where you need one more token.',
  block: 'Block a rival as soon as they have three in a line.',
  jack: 'Keep a jack to finish a row or to stop one.',
  stuck: 'Do not place a token where rivals already closed every line.',
}
const counts = (list: Moment[]) => (['row', 'block', 'jack', 'stuck'] as const).map((k) => [k, list.filter((m) => m.kind === k).length] as const).filter(([, n]) => n)
const inWords = (list: Moment[]) => counts(list).map(([k, n]) => `${n} ${LABEL[k][n > 1 ? 1 : 0]}`).join(', ')
const result = (g: Saved) => (g.winner === null ? 'Not finished' : g.winner < 0 ? 'Draw' : g.winner === g.seat % g.settings.teams ? 'You won' : 'You lost')

async function myGames() {
  const head = h('h2', {}, 'My games'), body = h('div', { class: 'list', role: 'status' }, 'Loading')
  const d = sheet('games', 'My games', head, body)
  let games: Saved[]
  try {
    const r = await fetch('/api/games', { method: 'POST', body: JSON.stringify({ key: myKey }) })
    if (!r.ok) throw new Error(((await r.json()) as { error?: string }).error)
    games = (await r.json()) as Saved[]
  } catch (e) { d.close(); return toast((e as Error).message || 'Your games did not load. Try again.') }
  if (!games.length) { body.textContent = 'Your games show here after you play one.'; return }
  const found = games.map((g) => review(g).moments), ended = games.filter((g) => g.winner !== null)
  const worst = counts(found.flat()).sort((a, b) => b[1] - a[1])[0]
  if (ended.length) head.textContent = `You won ${ended.filter((g) => result(g) === 'You won').length} of ${ended.length}`
  body.replaceWith(...[worst ? h('p', {}, h('b', {}, `Most often: ${LABEL[worst[0]][1]}. `), TIP[worst[0]]) : null,
    h('ul', { class: 'folk' }, ...games.map((g, i) => h('li', {}, h('button', { class: 'plain', onclick: () => { d.close(); look(g) } },
      h('b', {}, result(g)), h('span', {}, inWords(found[i]) || 'No clear mistakes'), h('time', {}, new Date(g.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }))))))].filter((x) => x !== null))
}

/** Shows a finished game move by move. It stops at each move that could be better. */
function look(g: Saved) {
  const all = frames(g), { moments, unlucky } = review(g), end = g.steps.length, sum = inWords(moments)
  looking = g
  app.className = 'game look'
  mode = ''
  room.disconnect()
  const leave = () => { looking = null; if (view) { shownGame = 0; paint() } else { home(); showcase(); aim() } }
  const title = h('strong', {}), text = h('p', { role: 'status' }), hand = h('div', { id: 'held' })
  const bar = h('input', { type: 'range', min: 0, max: end, 'aria-label': 'Move', oninput: () => show(+bar.value) })
  const back = h('button', { class: 'plain', onclick: () => show(prev()) }, 'Back'), next = h('button', { class: 'main', onclick: () => show(after()) }, 'Next')
  let k = end
  const prev = () => [...moments].reverse().find((m) => m.at < k)?.at ?? 0, after = () => moments.find((m) => m.at > k || (k === end && m.at >= 0))?.at ?? end
  const name = (seat: number) => (seat === g.seat ? 'You' : g.names[seat] ?? 'Player')
  const did = (x: Saved['steps'][number]) => (x.p < 0 ? 'swapped' : isWind(x.c) ? 'took a token away with' : 'played') + ` the ${fullName(x.c)}`
  const why = (m: Moment) => {
    const card = `Your ${fullName(m.card)}`, you = `You ${did(g.steps[m.at])}.`
    if (m.kind === 'row') return `${you} ${card} could finish ${m.win ? 'the row and win the game' : 'a row'}.`
    if (m.kind === 'block') return `${name(m.rival)} had ${m.have} of 5 here, and ${m.win ? 'won with this row' : 'finished the row'} ${m.later > 1 ? `${m.later} turns later` : 'on the next turn'}. ${you} ${card} could stop it.`
    if (m.kind === 'jack') return `${you} That did not make or stop a strong line. Keep a jack for later. ${card} could go here.`
    return `${you} No row was possible there. ${card} could build a line here.`
  }
  function show(to: number) {
    k = Math.max(0, Math.min(end, to))
    const f = all[k], m = moments.find((x) => x.at === k), last = k ? g.steps[k - 1] : null, step = g.steps[k]
    scene?.setLayout(f.layout)
    scene?.sync(f.board, f.lines, last?.p ?? -1, true)
    const won = [...new Set(f.lines.filter((l) => l.team === g.winner).flatMap((l) => l.cells))]
    scene?.highlight(m ? [...new Set([...m.line, ...m.cells])] : k === end && won.length ? won : null, -1, m?.cells)
    bar.value = String(k)
    title.textContent = m ? { row: 'Missed row', block: 'Missed block', jack: 'Wasted jack', stuck: 'Wasted token' }[m.kind] : k === end ? result(g) : `Move ${k} of ${end}`
    text.textContent = m ? why(m)
      : k === end ? (sum ? `${sum[0].toUpperCase()}${sum.slice(1)}.` : 'No clear mistakes.') + (unlucky ? ` You had no card to stop ${unlucky > 1 ? `${unlucky} other rows` : `${moments.some((x) => x.kind === 'block') ? 'one other row' : 'their row'}`}.` : '')
      : last ? `${name(last.s)} ${did(last)}.` : 'The start of the game.'
    const cards = step?.s === g.seat && step.h ? step.h : []
    hand.replaceChildren(...cards.map((c) => h('img', { src: cardImage(c), alt: fullName(c), class: m && c === m.card ? 'on' : undefined })))
    back.disabled = k === 0
    next.textContent = k !== end ? 'Next' : moments.length ? 'Show me' : 'Next'
    next.disabled = k === end && !moments.length
  }
  fill(app, h('div', { id: 'tools' }, h('button', { class: 'round', 'aria-label': 'Close the review', onclick: leave }, icon.back()), h('h2', {}, 'Review')),
    h('div', { id: 'stage' }), h('div', { id: 'foot', class: 'paper' }, title, text, hand, bar, h('div', { class: 'go' }, back, next)))
  room.observe($('stage'))
  show(end)
  aim()
}

// ---------- the game

function paintGame() {
  const v = view!, g = v.game!, s = v.settings
  if (scene) {
    const fresh = shownGame <= 0
    scene.setLayout(g.layout)
    scene.sync(g.board, g.lines, g.last && g.last.kind !== 'swap' ? g.last.cell : -1, fresh)
    shownGame = 1
  }
  if (g.last && g.last.seat !== v.seat) say(g.last.kind === 'swap' ? '' : `${v.seats[g.last.seat]?.name ?? 'Player'} played ${fullName(g.last.card)}`)
  const need = s.lines
  $('teams').classList.toggle('two', s.perTeam === 2)
  const teams = $('teams')
  const boxes = Array.from({ length: s.teams }, (_, t) => {
    const n = lineCount(g, t)
    return h('div', { class: 'team' + (v.phase === 'play' && teamOf(g.turn) === t ? ' now' : ''), style: `--t:var(--t${t});--i:var(--i${t})` },
      h('div', { class: 'score', role: 'img', 'aria-label': `${TEAMS[t].name}: ${n} of ${need} rows` }, h('b', {}, TEAMS[t].name), ...Array.from({ length: need }, (_, k) => k < n ? token(t, 'got') : h('i', {}))),
      ...Array.from({ length: s.perTeam }, (_, k) => {
        const i = t + k * s.teams, x = v.seats[i], card = g.shown[i], now = v.phase === 'play' && g.turn === i
        const can = !!x && ((x.kind === 'human' && i !== v.seat && isHost()) || (x.kind === 'bot' && v.seat < 0 && v.phase === 'play'))
        return h('button', { class: 'mate' + (now ? ' now' : '') + (x?.on === false ? ' away' : ''), 'data-k': 'mate' + i, 'data-pid': x?.pid ?? undefined, disabled: !can, 'aria-current': now ? 'true' : undefined, onclick: () => seatMenu(i) },
          x ? letter(x.name) : null,
          h('span', {}, i === v.seat ? 'You' : x?.name ?? 'Empty'),
          card != null ? h('img', { src: cardImage(card), alt: `Last card: ${fullName(card)}`, width: 30, height: 42 }) : null,
          now && turnEnds ? h('i', { class: 'clock', style: `--s:${s.timer}s;--d:${Math.min(0, (turnEnds - performance.now()) / 1000 - s.timer)}s` }) : null)
      }))
  })
  // A team box that did not change stays as it is.
  if (teams.children.length !== boxes.length) fill(teams, ...boxes)
  else boxes.forEach((e, t) => {
    const was = teams.children[t]
    if (was.isEqualNode(e)) return
    const k = was.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.k : undefined
    was.replaceWith(e)
    if (k) e.querySelector<HTMLElement>(`[data-k="${k}"]`)?.focus({ preventScroll: true })
  })
  paintHand()
}

function paintHand() {
  const v = view!, g = v.game!, over = v.phase === 'over', turn = myTurn()
  const note = $('note'), end = $('end'), hand = $('hand')
  app.classList.toggle('over', over)
  app.classList.toggle('myturn', turn)
  if (over) {
    const w = g.winner!
    fill(end, w >= 0 ? token(w) : null, h('strong', {}, w < 0 ? 'Draw' : v.seat >= 0 && teamOf(v.seat) === w ? 'You win' : `${TEAMS[w].name} wins`),
      isHost() ? h('button', { class: 'main', 'data-k': 'again', onclick: () => net?.send({ t: 'start' }) }, 'Play again') : null,
      isHost() ? h('button', { class: 'plain', 'data-k': 'room', onclick: () => net?.send({ t: 'lobby' }) }, 'Room') : null,
      lastGame() ? h('button', { class: 'plain', 'data-k': 'review', onclick: () => { const g = lastGame(); if (g) look(g) } }, 'Review') : null)
    note.textContent = ''
    paintPiles(-1)
    hand.replaceChildren()
    const won = [...new Set(g.lines.filter((l) => l.team === w).flatMap((l) => l.cells))]
    scene?.highlight(won.length ? won : null)
    return
  }
  end.replaceChildren()
  const card = picked >= 0 ? g.hand[picked] : -1
  const dead = card >= 0 && isDead(g, card)
  const due = owe(), get = g.deck ? 'Draw a card from the bank' : 'Shuffle the bank'
  paintPiles(card)
  note.textContent = v.seat < 0 ? `${v.seats[g.turn]?.name ?? ''} is playing`
    : due && card < 0 ? (turn ? `Your turn. ${get}` : get)
    : !turn ? (waiting ? '' : `${v.seats[g.turn]?.name ?? ''} is playing`)
    : card < 0 ? 'Your turn'
    : dead ? (manual() ? 'Both places are taken. Put it on Dispense' : 'Both places are taken')
    : isWild(card) ? 'Place it on any free card' : isWind(card) ? 'Take away a rival token' : 'Tap a lit card'
  const old = new Map([...hand.children].map((e) => [(e as HTMLElement).dataset.id, e as HTMLButtonElement]))
  const seen = new Map<number, number>()
  const kids = g.hand.map((c, i) => {
    const n = seen.get(c) ?? 0
    seen.set(c, n + 1)
    const id = `${c}-${n}`
    let e = old.get(id)
    old.delete(id)
    if (!e) {
      e = h('button', { class: 'card in', 'data-id': id }, h('img', { src: cardImage(c), alt: '', draggable: 'false' }))
      e.addEventListener('click', () => choose([...hand.children].indexOf(e!)))
      e.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse') { hovered = [...hand.children].indexOf(e!); lightUp() } })
      e.addEventListener('pointerleave', () => { hovered = -1; lightUp() })
      e.addEventListener('animationend', () => e!.classList.remove('in'))
    }
    const d = isDead(g, c)
    e.classList.toggle('up', i === picked)
    e.classList.toggle('dead', d)
    e.setAttribute('aria-pressed', String(i === picked))
    e.setAttribute('aria-label', fullName(c) + (isWild(c) ? ', place anywhere' : isWind(c) ? ', take one away' : d ? ', no free place' : ''))
    return e
  })
  // Touch only what changed, so that the cards keep their motion.
  for (const e of old.values()) e.remove()
  kids.forEach((e, i) => { if (hand.children[i] !== e) hand.insertBefore(e, hand.children[i] ?? null) })
  hand.style.setProperty('--n', String(kids.length))
  if (dead && turn && !manual()) fill(end, h('button', { class: 'main', 'data-k': 'swap', onclick: swapCard }, icon.swap(), 'Swap card'))
  lightUp()
}

const manual = () => view?.settings.mode === 'manual'
/** Manual: how many cards this player must still draw. */
function owe() {
  const v = view!, g = v.game!
  return manual() && v.seat >= 0 && v.phase === 'play' ? Math.max(0, Math.min((v.settings.hand || autoHand(v.seats.length)) - g.hand.length, g.deck + g.used.n)) : 0
}
let swapping = false
function swapCard() { swapping = true; waiting = net?.send({ t: 'swap', card: view!.game!.hand[picked] }) ?? false; picked = -1; paintHand() }
function tapBank() {
  const g = view!.game!
  if (!g.deck && g.used.n) net?.send({ t: 'shuffle' })
  else if (owe()) net?.send({ t: 'draw' })
  else $('note').textContent = 'Your hand is full'
}
function tapSpent() { if (myTurn() && picked >= 0 && isDead(view!.game!, view!.game!.hand[picked])) swapCard() }

let topCard = -1
/** The two piles: the bank to draw from, and the cards that were played. */
function paintPiles(card: number) {
  const v = view!, g = v.game!, own = manual() && v.seat >= 0, shuffleNow = own && !g.deck && g.used.n > 0, drop = own && card >= 0 && myTurn() && isDead(g, card)
  const bank = $('bank') as HTMLButtonElement, spent = $('spent') as HTMLButtonElement
  bank.disabled = !own
  bank.classList.toggle('call', shuffleNow || owe() > 0)
  spent.disabled = !drop
  spent.classList.toggle('call', drop)
  spent.setAttribute('aria-label', `Dispense, ${g.used.n} cards${g.used.top >= 0 ? `, top card ${fullName(g.used.top)}` : ''}`)
  bank.setAttribute('aria-label', shuffleNow ? 'Shuffle the bank' : `Bank, ${g.deck} cards`)
  const key = `${g.deck} ${g.used.n} ${g.used.top} ${shuffleNow}`
  if (bank.dataset.key === key) return
  bank.dataset.key = key
  bank.replaceChildren(h('i', { class: g.deck ? 'back' : 'gone' }, shuffleNow ? icon.shuffle() : null), h('span', {}, shuffleNow ? 'Shuffle' : 'Bank', h('b', {}, String(g.deck))))
  spent.replaceChildren(g.used.top >= 0 ? h('img', { src: cardImage(g.used.top), alt: '', class: g.used.top !== topCard ? 'drop' : undefined }) : h('i', { class: 'gone' }), h('span', {}, 'Dispense', h('b', {}, String(g.used.n))))
  topCard = g.used.top
}

function choose(i: number) {
  sound('pick')
  picked = picked === i ? -1 : i
  hovered = -1
  cursor = -1
  paintHand()
}
const spots = (i: number) => (view?.game && view.seat >= 0 && i >= 0 && i < view.game.hand.length ? targets(view.game, view.game.hand[i], teamOf(view.seat)) : [])
function lightUp() {
  if (!scene || view?.phase !== 'play') return
  const i = hovered >= 0 ? hovered : picked, cells = spots(i)
  scene.highlight(i >= 0 && cells.length ? cells : null, cursor)
}

function put(cell: number) {
  const v = view!, g = v.game!, card = g.hand[picked]
  if (card === undefined || !spots(picked).includes(cell)) return
  if (!myTurn()) {
    if (waiting) return
    if (!manual() || g.early.includes(v.seat)) { $('note').textContent = 'Wait for your turn'; return }
    net?.send({ t: 'play', card, cell, early: true })
    picked = hovered = cursor = -1
    paintHand()
    return
  }
  if (!net?.send({ t: 'play', card, cell })) { toast('No connection. Your move was not sent.'); return }
  // Show the move now. The room confirms it a moment later.
  const team = teamOf(v.seat), board = [...g.board], lines: Line[] = [...g.lines]
  if (isWind(card)) board[cell] = -1
  else { board[cell] = team; for (const cells of findLines(board, lines, cell, team)) lines.push({ team, cells }) }
  const hand = [...g.hand], shown = [...g.shown], used = { n: g.used.n + 1, top: card }
  hand.splice(picked, 1)
  shown[v.seat] = card
  waiting = true
  picked = hovered = cursor = -1
  view = { ...v, game: { ...g, board, lines, hand, shown, used, n: g.n + 1, last: { seat: v.seat, card, cell, kind: isWind(card) ? 'remove' : 'place', team, lines: [] } } }
  paintGame()
}

function tapCell(cell: number) {
  if (cell < 0 || view?.phase !== 'play' || view.seat < 0) return
  const allowed = picked >= 0 ? spots(picked) : []
  if (allowed.includes(cell)) return put(cell)
  // A tap on a board card picks the same card in the hand.
  const g = view.game!, i = g.hand.findIndex((c) => c === g.layout[cell] && g.board[cell] < 0)
  if (i >= 0 && i !== picked) choose(i)
  else if (picked >= 0) choose(picked)
}
canvas.addEventListener('click', (e) => { if (scene) tapCell(scene.cellAt(e.clientX, e.clientY, picked >= 0 ? spots(picked) : undefined)) })
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || !scene || view?.phase !== 'play') return
  canvas.style.cursor = picked >= 0 && spots(picked).includes(scene.cellAt(e.clientX, e.clientY, spots(picked))) ? 'pointer' : ''
})

// Keyboard: 1 to 7 choose a card, arrows go through its places, Enter plays.
let cursor = -1
addEventListener('keydown', (e) => {
  if (view?.phase !== 'play' || (e.target as HTMLElement).closest?.('input,dialog') || e.ctrlKey || e.metaKey || e.altKey) return
  const g = view.game!
  if (/^[1-7]$/.test(e.key) && +e.key <= g.hand.length) return choose(+e.key - 1)
  if (e.key === 'Escape' && picked >= 0) return choose(picked)
  const list = spots(picked)
  if (!list.length) return
  if (e.key.startsWith('Arrow')) {
    e.preventDefault()
    const step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1
    cursor = list[(list.indexOf(cursor) + step + list.length + (cursor < 0 && step < 0 ? 1 : 0)) % list.length]
    scene?.highlight([cursor])
    const at = g.layout[cursor]
    say(`${fullName(at)}, row ${Math.floor(cursor / 10) + 1}, column ${(cursor % 10) + 1}`)
  } else if (e.key === 'Enter' && cursor >= 0) { e.preventDefault(); put(cursor) }
})
function say(t: string) { const l = $('live'); if (t && l.textContent !== t) l.textContent = t }
wide.addEventListener('change', () => { if (view && !looking) { paint(); requestAnimationFrame(() => aim(true)) } })

route()
aim()
