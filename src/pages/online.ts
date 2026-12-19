import { Client, serverAddress } from '../net/client'
import { ROOM_CODE, validName } from '../net/protocol'
import { cars, type CarId } from '../physics/cars'
import { events, type OnlineMode } from '../simulation/events'
import { icon } from '../ui/icons'
import { byId, mount, reduced, saves, diagnostic } from './shared'
import { link } from '../ui/navigation'
import './online.css'
import './identity.css'

const initial = saves.read(reduced)
const nickname = () => {
  try {
    return localStorage.getItem('liven.nickname') || ''
  } catch {
    return ''
  }
}
mount(`<div class="net-stage">
 <div class="net-lead">
   <p class="kicker">North Quay · 2–4 drivers</p>
   <h1 class="display" id="onlineTitle">Multiplayer</h1>
   <div id="onboard">
    <p>Create a room, then share the code. All drivers need to connect to the same server.</p>
    <div class="driver-form">
     <label>Driver name<input type="text" id="nickname" autocomplete="nickname" class="field" maxlength="18" placeholder="Your name"></label>
     <label>Car<select id="netCar" class="custom-select"><option value="volna">Kestrel S</option><option value="briz">Mica R</option></select></label>
    </div>
    <details id="serverOptions"><summary>Server address</summary><input class="field" id="address" aria-label="WebSocket" spellcheck="false"></details>
   </div>
   <div id="invite" hidden>
    <p id="networkEvent"></p>
    <div class="invite-code"><span class="tiny">Room code</span><b class="digits" id="lobbyCode"></b></div>
    <p class="dim" id="lobbyTip">Share the code and mark yourself ready. The countdown begins when everyone is ready.</p>
   </div>
   <a class="quiet offline" href="/events/">Solo event ${icon('arrow')}</a>
 </div>
 <div id="connectPanel">
   <div class="net-option"><span class="tiny">New room</span><h2>Host a race</h2>
    <div class="controls-row"><select id="netMode" class="custom-select" aria-label="Route"><option value="sprint">Sprint · 780 m</option><option value="race">Circuit · 3 laps</option></select>
    <button id="create" class="action">Create ${icon('arrow')}</button></div>
   </div>
   <div class="net-option"><span class="tiny">Invitation</span><h2>Join with code</h2>
    <div class="controls-row">
     <input class="field" id="code" maxlength="5" autocomplete="off" autocapitalize="characters" aria-label="Room code" placeholder="XXXXX">
     <button class="join" id="join">Join ${icon('arrow')}</button>
    </div>
   </div>
 </div>
 <div id="lobby" hidden>
   <div class="roster-top"><h2>Drivers</h2><span id="seats" class="digits"></span></div>
   <div id="roster" aria-live="polite"></div>
   <div class="ready-row"><button class="action" id="ready" disabled>Ready</button>
   <button id="leave" class="quiet">Leave</button></div>
 </div>
 </div>`)
const name = byId<HTMLInputElement>('nickname')
const code = byId<HTMLInputElement>('code')
const car = byId<HTMLSelectElement>('netCar')
const mode = byId<HTMLSelectElement>('netMode')
const address = byId<HTMLInputElement>('address')
const ready = byId<HTMLButtonElement>('ready')
const status = byId('netStatus')
const info = byId('connectionInfo')
const shell = byId('onlineShell')
const params = new URLSearchParams(location.search)
car.value = initial.car
name.value = nickname() || 'Driver'
address.value = serverAddress(import.meta.env.VITE_LIVEN_SERVER || '/ws')
if (params.has('room')) code.value = (params.get('room') || '').toUpperCase().slice(0, 5)
const say = (text: string) => {
  status.textContent = text
  status.hidden = !text
}
function busy(value: boolean) {
  byId<HTMLButtonElement>('create').disabled = value
  byId<HTMLButtonElement>('join').disabled = value
}
function showLobby(visible: boolean) {
  for (const section of ['invite', 'lobby']) byId(section).hidden = !visible
  for (const section of ['onboard', 'connectPanel']) byId(section).hidden = visible
  byId('onlineTitle').textContent = visible ? 'Room' : 'Multiplayer'
  if (visible) document.body.dataset.inRoom = 'yes'
  else delete document.body.dataset.inRoom
}
const client: Client = new Client(
  {
    async loading() {
      const game = await import('../main')
      const api = await game.run(client)
      if (!api) throw Error('WebGL 2 unavailable')
      return api
    },
    status: say,
    lobby(room, seat) {
      if (!client.playing) showLobby(true)
      const entries = room.roster
      const own = entries[seat]
      if (!own) return
      const want = own.ready
      byId('lobbyCode').textContent = room.code
      byId('networkEvent').textContent = events[room.mode].name
      byId('seats').textContent = entries.length + ' / 4'
      const roster = byId('roster')
      roster.replaceChildren()
      entries.forEach((p, i) => {
        const row = document.createElement('div')
        row.className = 'lobby-row' + (p.ready ? ' is-ready' : '')
        const tag = document.createElement('i')
        tag.style.backgroundColor = '#' + p.entry.look.color.toString(16).padStart(6, '0')
        const label = document.createElement('span')
        label.textContent = p.entry.name + (i === seat ? ' · you' : '')
        const detail = document.createElement('small')
        detail.textContent = cars[p.entry.setup.car].name
        label.append(detail)
        const ping = document.createElement('span')
        ping.className = 'digits'
        ping.textContent = p.connected && p.rtt !== null ? p.rtt + ' ms' : '—'
        const flag = document.createElement('b')
        flag.textContent = p.connected ? (p.ready ? 'Ready' : 'Waiting') : p.departed ? 'Left' : 'Offline'
        row.append(tag, label, ping, flag)
        roster.append(row)
      })
      ready.disabled = !client.ready
      ready.textContent = client.ready ? (want ? 'Not ready' : 'Ready') : 'Loading circuit…'
      const rematch = document.querySelector<HTMLButtonElement>('#finish [data-act=restart]')
      const grid=entries.filter(p=>!p.departed)
      if (rematch && room.stage === 'finish') {
        rematch.disabled=grid.length<2
        rematch.textContent = grid.length<2?'Opponent left':want ? 'Cancel rematch' : 'Rematch'
      }
      if (client.playing) {
        const lost = grid.filter((p) => !p.connected).length
        const count = entries.filter((p) => p.ready).length
        info.textContent =
          room.code +
          ' · ' +
          (room.stage === 'finish' ? (grid.length<2?'Room closed':'Rematch ' + count + ' / ' + grid.length) : (own.rtt ?? '—') + ' ms') +
          (lost ? ' · Opponent disconnected' : '')
      }
    },
    drive() {
      shell.hidden = true
      document.body.dataset.driving = 'yes'
      info.hidden = false
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    },
    closed(message) {
      if (shell.hidden) {
        try {if (message) sessionStorage.setItem('liven.disconnect', message)}catch { /* Storage is optional. */ }
        location.replace(link('/online/'))
        return
      }
      showLobby(false)
      busy(false)
      say(message)
    },
  },
  diagnostic,
)
function open(create: boolean) {
  let server: string
  try {
    server = serverAddress(address.value)
  } catch {
    say('Use an address like ws://192.168.1.10:8788/ws')
    return
  }
  const tag = name.value.trim()
  if (!validName(tag)) {
    say('Use up to 18 letters, numbers, spaces, periods or hyphens.')
    return
  }
  const key = code.value.trim().toUpperCase()
  if (!create && !ROOM_CODE.test(key)) {
    say('Enter the five characters from the invitation')
    return
  }
  const style = mode.value as OnlineMode
  const s = saves.read(reduced, style, car.value as CarId, true)
  const entry = saves.entry(s, tag)
  try {
    localStorage.setItem('liven.nickname', tag)
  } catch {
    /*optional*/
  }
  busy(true)
  client.connect(server, create ? { type: 'create', entry, mode: style } : { type: 'join', entry, code: key })
}
byId('create').onclick = () => open(true)
byId('join').onclick = () => open(false)
code.onkeydown = (e) => {
  if (e.key === 'Enter') open(false)
}
ready.onclick = () => client.readyUp()
byId('leave').onclick = () => client.leave()
try {
  const text = sessionStorage.getItem('liven.disconnect')
  if (text) {
    say(text)
    sessionStorage.removeItem('liven.disconnect')
  }
} catch {
  /*optional*/
}
if (client.resume()) busy(true)
