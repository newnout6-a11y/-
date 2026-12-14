import type { Controls } from '../physics/vehicle'
import type { Entry } from '../simulation/entry'
import type { OnlineMode } from '../simulation/events'
import type { Frame } from './state'

export const REJOIN_MS = 15000
export const SEND_STEPS = 4
export const SNAPSHOT_STEPS = 6
export const MAX_QUEUE = 12
export const ROOM_CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/
export type Stage = 'lobby' | 'countdown' | 'racing' | 'finish'
export type DriverView = { entry: Entry; connected: boolean; departed: boolean; ready: boolean; rtt: number | null }
export type Lobby = { code: string; stage: Stage; mode: OnlineMode; round: number; roster: DriverView[] }
export type ClientMessage =
  | { type: 'create'; entry: Entry; mode: OnlineMode }
  | { type: 'join'; entry: Entry; code: string }
  | { type: 'resume'; token: string; code: string }
  | { type: 'leave' }
  | { type: 'pong'; nonce: number }
  | { type: 'ready'; value: boolean }
  | { type: 'input'; round: number; first: number; commands: Controls[] }
  | { type: 'clear' | 'reset'; round: number }
export type ServerMessage =
  | { type: 'error'; message: string }
  | { type: 'joined'; token: string; seat: number; room: Lobby; seq: number }
  | { type: 'room'; room: Lobby }
  | { type: 'frame'; frame: Frame }
  | { type: 'ping'; nonce: number }
  | { type: 'left' }
export type Credentials = { code: string; token: string; address: string }
export const validName = (name: unknown): name is string =>
  typeof name === 'string' && name.trim().length > 0 && name.length <= 18 && /^[\p{L}\p{N} _.-]+$/u.test(name)
