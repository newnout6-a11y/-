import { createServer } from 'node:http'
import R from '@dimforge/rapier2d-compat'
import { WebSocket, WebSocketServer } from 'ws'
import { DT } from '../src/physics/vehicle'
import { parse } from './protocol'
import { Room, code, type Connection, type Seat } from './room'
import { serve } from './http'

export interface ServerOptions {
  host?: string
  port?: number
  root?: string
  origins?: string[]
}
export async function startServer({
  host = '127.0.0.1',
  port = 8788,
  root = 'dist',
  origins = [],
}: ServerOptions = {}) {
  await R.init()
  const rooms = new Map<string, Room>()
  const server = createServer((req, res) => {
    void serve(root, req, res).catch(() => {
      if (!res.headersSent) res.writeHead(400)
      res.end()
    })
  })
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 4096 })
  server.on('upgrade', (req, socket, head) => {
    const origin = req.headers.origin
    const same =
      !origin ||
      origin === 'http://' + req.headers.host ||
      origin === 'https://' + req.headers.host ||
      origins.includes(origin)
    if (req.url !== '/ws' || !same || wss.clients.size >= 128) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      socket.destroy()
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
  })
  wss.on('connection', (socket) => {
    const peer: Connection = {
      send(m) {
        if (socket.readyState === WebSocket.OPEN) {
          if (socket.bufferedAmount > 512 * 1024) {
            socket.terminate()
            return
          }
          socket.send(JSON.stringify(m))
        }
      },
      close() {
        socket.close(1000)
      },
    }
    const error = (message: string) => peer.send({ type: 'error', message })
    let room: Room | undefined, seat: Seat | undefined
    let credit = 120,
      last = performance.now()
    const handshake = setTimeout(() => {
      if (!room) socket.close(1008)
    }, 30000)
    socket.on('error', () => socket.terminate())
    socket.on('close', () => {
      clearTimeout(handshake)
      if (room && seat && seat.peer === peer) room.drop(seat, performance.now())
    })
    socket.on('message', (raw, binary) => {
      const now = performance.now()
      credit = Math.min(120, credit + (now - last) * 0.085) - 1
      last = now
      if (credit < 0) {
        socket.close(1008)
        return
      }
      const m = !binary && parse(raw.toString())
      if (!m) {
        error('Некорректная команда')
        return
      }
      if (m.type === 'leave') {
        if (room && seat) room.drop(seat, now, true)
        seat = undefined
        room = undefined
        peer.send({ type: 'left' })
        peer.close()
        return
      }
      if (m.type === 'create' || m.type === 'join' || m.type === 'resume') {
        if (room) {
          error('Вы уже в комнате')
          return
        }
        let next: Room | undefined
        if (m.type === 'create') {
          if (rooms.size >= 48) {
            error('Сервер занят, попробуйте позже')
            return
          }
          let id = code()
          while (rooms.has(id)) id = code()
          next = new Room(id, m.mode)
          rooms.set(id, next)
        } else next = rooms.get(m.code)
        if (!next) {
          error('Комната не найдена')
          return
        }
        const joined = m.type === 'resume' ? next.resume(peer, m.token, now) : next.join(peer, m.entry)
        if (typeof joined === 'string') {
          error(joined)
          return
        }
        room = next
        seat = joined
        clearTimeout(handshake)
        room.pulse(now)
        return
      }
      if (!room || !seat) {
        error('Сначала войдите в комнату')
        return
      }
      room.receive(seat, m, now)
    })
  })
  await new Promise<void>((ok, fail) => {
    server.once('error', fail)
    server.listen(port, host, () => {
      server.off('error', fail)
      ok()
    })
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Нет порта')
  let previous = performance.now(),
    remaining = 0,
    pulse = 0,
    expiry = 0
  const interval = setInterval(() => {
    const now = performance.now()
    remaining += Math.min(0.25, (now - previous) * 0.001)
    previous = now
    while (remaining + 1e-10 >= DT) {
      remaining -= DT
      const at = now - remaining * 1000
      for (const room of rooms.values()) room.step(at)
    }
    if (now > expiry) {
      for (const [id, room] of rooms)
        if (room.expire(now)) {
          room.dispose()
          rooms.delete(id)
        }
      expiry = now + 125
    }
    if (now > pulse) {
      for (const room of rooms.values()) room.pulse(now)
      pulse = now + 1200
    }
  }, 4)
  return {
    port: address.port,
    rooms,
    async close() {
      clearInterval(interval)
      for (const client of wss.clients) client.terminate()
      for (const room of rooms.values()) room.dispose()
      rooms.clear()
      wss.close()
      await new Promise<void>((ok) => {
        server.close(() => ok())
        server.closeAllConnections()
      })
    },
  }
}
