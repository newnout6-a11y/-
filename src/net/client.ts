import type { ClientMessage, Credentials, Lobby, ServerMessage } from './protocol'
import { REJOIN_MS } from './protocol'
import type { Frame } from './state'

export function serverAddress(value: string, base = location.href) {
  const url = new URL(value.trim() || '/ws', base)
  if (url.protocol === 'http:') url.protocol = 'ws:'
  if (url.protocol === 'https:') url.protocol = 'wss:'
  if (!['ws:', 'wss:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw Error('Укажите адрес WebSocket')
  if (url.pathname === '/') url.pathname = '/ws'
  if (url.pathname !== '/ws') throw Error('Путь сервера должен заканчиваться на /ws')
  return url.href
}
export type GameBridge = {
  start: (room: Lobby, seat: number, sequence: number) => void
  update: (f: Frame) => void
  lost: () => void
  enable: () => void
}
type Callbacks = {
  lobby: (state: Lobby, seat: number) => void
  loading: () => Promise<GameBridge>
  status: (text: string) => void
  drive: () => void
  closed: (text: string) => void
}
export class Client {
  private socket?: WebSocket
  private readonly ui: Callbacks
  private readonly key: string
  private credentials?: Credentials
  private reconnectAt = 0
  private timeout = 0
  private retry = 0
  private hello = 0
  private lastPacket = 0
  private frame?: Frame
  private bridge?: GameBridge
  private load?: Promise<GameBridge>
  private stopped = false
  private timer = 0
  private watchdog = 0
  private generation = 0
  room?: Lobby
  seat = 0
  playing = false
  connected = false
  constructor(callbacks: Callbacks, diagnostic = false) {
    this.ui = callbacks
    this.key = diagnostic ? 'liven.test.room' : 'liven.room'
    window.addEventListener('pagehide', () => {
      this.stopped = true
      this.sendClear(false)
      this.socket?.close()
      this.cancel()
    })
    window.addEventListener('pointerdown', () => {
      if (this.playing) this.bridge?.enable()
    })
    window.addEventListener('keydown', () => {
      if (this.playing) this.bridge?.enable()
    })
  }
  get ready() {
    return !!this.bridge && this.connected
  }
  get rtt() {
    return this.room?.roster[this.seat]?.rtt
  }
  private persist(data?: Credentials) {
    this.credentials = data
    try {
      if (data) sessionStorage.setItem(this.key, JSON.stringify(data))
      else sessionStorage.removeItem(this.key)
    } catch {
      /* Private browsing may only support reconnection inside this document. */
    }
  }
  resume() {
    try {
      const d = JSON.parse(sessionStorage.getItem(this.key) ?? 'null')
      if (!d || typeof d.address !== 'string' || typeof d.token !== 'string' || typeof d.code !== 'string')
        return false
      this.persist({ address: serverAddress(d.address), code: d.code, token: d.token })
      this.reconnectAt = performance.now()
      this.restore()
      return true
    } catch {
      return false
    }
  }
  connect(address: string, m: ClientMessage) {
    this.stopped = false
    this.connected = false
    const generation = ++this.generation
    this.cancel()
    this.socket?.close()
    let socket: WebSocket
    try {
      socket = this.socket = new WebSocket(address)
    } catch {
      this.closed('Сервер недоступен. Проверьте адрес.')
      return
    }
    const resuming = m.type === 'resume'
    this.ui.status(resuming ? 'Восстанавливаем соединение…' : 'Подключаемся к серверу…')
    this.timeout = window.setTimeout(() => socket.close(), 3700)
    socket.onopen = () => {
      if (generation === this.generation) this.send(m)
    }
    socket.onmessage = (event) => {
      if (this.stopped || generation !== this.generation) return
      this.lastPacket = performance.now()
      let msg: ServerMessage
      try {
        msg = JSON.parse(event.data)
      } catch {
        this.closed('Сервер ответил в неизвестном формате')
        return
      }
      if (msg.type === 'ping') {
        this.send({ type: 'pong', nonce: msg.nonce })
        return
      }
      if (msg.type === 'error') {
        if (!this.connected) this.closed(msg.message)
        else this.ui.status(msg.message)
        return
      }
      if (msg.type === 'joined') {
        clearTimeout(this.timeout)
        this.connected = true
        this.retry = this.reconnectAt = 0
        this.seat = msg.seat
        this.persist({ address, code: msg.room.code, token: msg.token })
        this.room = msg.room
        this.frame = undefined
        this.ui.lobby(msg.room, this.seat)
        this.ui.status(this.bridge ? 'Соединение установлено' : 'Подготовка трассы…')
        const hello = ++this.hello
        void (this.load ??= this.ui.loading())
          .then((api) => {
            if (hello !== this.hello || generation !== this.generation || this.stopped) return
            this.bridge = api
            if (!this.room) return
            if (this.room.stage !== 'lobby') {
              api.start(this.room, this.seat, msg.seq)
              this.playing = true
              this.ui.drive()
              if (this.frame) api.update(this.frame)
            }
            this.ui.status('')
            this.ui.lobby(this.room, this.seat)
          })
          .catch((e) => {
            console.error(e)
            this.closed('Не удалось загрузить трассу. Проверьте поддержку WebGL 2.')
          })
        clearInterval(this.watchdog)
        this.watchdog = window.setInterval(() => {
          if (performance.now() - this.lastPacket > 4800 && !document.hidden) socket.close()
        }, 1600)
        return
      }
      if (msg.type === 'room') {
        this.room = msg.room
        this.ui.lobby(msg.room, this.seat)
      }
      if (msg.type === 'frame') {
        this.frame = msg.frame
        if (this.playing) this.bridge?.update(msg.frame)
      }
    }
    socket.onclose = () => {
      if (generation !== this.generation || this.stopped) return
      this.connected = false
      this.bridge?.lost()
      clearInterval(this.watchdog)
      if (!this.credentials) {
        this.closed('Сервер недоступен. Проверьте адрес или выберите одиночный заезд.')
        return
      }
      if (!this.reconnectAt) this.reconnectAt = performance.now()
      if (performance.now() - this.reconnectAt > REJOIN_MS - 500) {
        this.closed('Время возврата истекло')
        return
      }
      this.ui.status('Связь потеряна · возвращаемся в комнату…')
      this.timer = window.setTimeout(() => this.restore(), Math.min(1400, 340 + this.retry++ * 190))
    }
  }
  private restore() {
    const d = this.credentials
    if (!d || this.stopped) return
    this.connect(d.address, { type: 'resume', code: d.code, token: d.token })
  }
  private cancel() {
    clearTimeout(this.timeout)
    clearTimeout(this.timer)
    clearInterval(this.watchdog)
  }
  private closed(message: string) {
    this.stopped = true
    this.persist()
    this.connected = this.playing = false
    this.socket?.close()
    this.room = undefined
    this.cancel()
    this.ui.closed(message)
  }
  send(m: ClientMessage) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m))
  }
  sendClear(reset: boolean) {
    this.send({ type: reset ? 'reset' : 'clear', round: this.room?.round ?? 0 })
  }
  readyUp() {
    if (!this.ready) return
    this.bridge?.enable()
    this.send({ type: 'ready', value: !this.room?.roster[this.seat]?.ready })
  }
  leave() {
    this.send({ type: 'leave' })
    this.closed('')
  }
}
