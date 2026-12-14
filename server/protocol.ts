import type { Controls } from '../src/physics/vehicle'
import { validSetup, validLook, type Entry } from '../src/simulation/entry'
import { validName, ROOM_CODE, SEND_STEPS, type ClientMessage } from '../src/net/protocol'

function obj(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}
export function control(v: unknown): v is Controls {
  if (!obj(v)) return false
  const axis = (k: string, lo = 0) =>
    typeof v[k] === 'number' && Number.isFinite(v[k]) && v[k] >= lo && v[k] <= 1
  return axis('gas') && axis('brake') && axis('steer', -1) && typeof v.hand === 'boolean'
}
function entry(v: unknown): v is Entry {
  return obj(v) && validName(v.name) && validLook(v.look) && validSetup(v.setup)
}
const integer = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
const code = (v: unknown): v is string => typeof v === 'string' && ROOM_CODE.test(v)
export function parse(data: string): ClientMessage | null {
  let m: unknown
  try {
    m = JSON.parse(data)
  } catch {
    return null
  }
  if (!obj(m)) return null
  switch (m.type) {
    case 'create':
      if (!entry(m.entry) || (m.mode !== 'race' && m.mode !== 'sprint')) return null
      return { type: m.type, entry: m.entry, mode: m.mode }
    case 'join':
      return entry(m.entry) && code(m.code) ? { type: m.type, entry: m.entry, code: m.code } : null
    case 'resume':
      return code(m.code) && typeof m.token === 'string' && /^[a-f0-9]{48}$/.test(m.token)
        ? { type: m.type, code: m.code, token: m.token }
        : null
    case 'leave':
      return { type: m.type }
    case 'pong':
      return integer(m.nonce) ? { type: m.type, nonce: m.nonce } : null
    case 'ready':
      return typeof m.value === 'boolean' ? { type: m.type, value: m.value } : null
    case 'clear':
    case 'reset':
      return integer(m.round) ? { type: m.type, round: m.round } : null
    case 'input':
      if (
        !integer(m.first) ||
        m.first === 0 ||
        !integer(m.round) ||
        !Array.isArray(m.commands) ||
        m.commands.length < 1 ||
        m.commands.length > SEND_STEPS ||
        !m.commands.every(control)
      )
        return null
      return {
        type: 'input',
        first: m.first,
        round: m.round,
        commands: m.commands.map(({ gas, brake, steer, hand }: Controls) => ({ gas, brake, steer, hand })),
      }
    default:
      return null
  }
}
