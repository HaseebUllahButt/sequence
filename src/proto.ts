// The messages between the browser and the room.
import type { Game, Settings } from './rules.ts'

export interface SeatView { kind: 'human' | 'bot'; name: string; pid: string | null; on: boolean }
export interface Person { pid: string; name: string; on: boolean; seat: number }
export type GameView = Omit<Game, 'hands' | 'deck' | 'discard' | 'passes'> & { hand: number[]; deck: number; used: { n: number; top: number }; timeLeft: number | null }
export interface RoomView {
  t: 'room'
  code: string
  you: string
  seat: number // -1 when watching
  host: string
  phase: 'lobby' | 'play' | 'over'
  locked: boolean
  settings: Settings
  seats: (SeatView | null)[]
  people: Person[]
  wins: number[]
  game: GameView | null
}
export interface ChatLine { id: number; pid: string; name: string; seat: number; text: string }
export type FromServer =
  | RoomView
  | { t: 'chat'; lines: ChatLine[]; fresh: boolean }
  | { t: 'no'; why: string }
export type ToServer =
  | { t: 'hi'; key: string; name: string }
  | { t: 'name'; name: string }
  | { t: 'sit'; seat: number }
  | { t: 'stand' }
  | { t: 'set'; patch: Partial<Settings> }
  | { t: 'lock'; on: boolean }
  | { t: 'bot'; seat: number }
  | { t: 'clear'; seat: number }
  | { t: 'move'; from: number; to: number }
  | { t: 'kick'; pid: string }
  | { t: 'host'; pid: string }
  | { t: 'start' }
  | { t: 'lobby' }
  | { t: 'play'; card: number; cell: number; early?: boolean } // early: the player saw that it was not their turn
  | { t: 'draw' }
  | { t: 'shuffle' }
  | { t: 'swap'; card: number }
  | { t: 'chat'; text: string }
  | { t: 'leave' }

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
export const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => LETTERS[n % LETTERS.length]).join('')

/** Close codes: the browser must not reconnect after these. After TAKEN it tries another code. */
export const GONE = 4404, KICKED = 4403, FULL = 4409, OTHER_TAB = 4410, TAKEN = 4411, LEFT = 4400
