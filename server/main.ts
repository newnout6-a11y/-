import { spawn } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer } from './game'

const args = new Set(process.argv.slice(2))
const lan = args.has('--lan')
const openBrowser = process.env.LIVEN_OPEN !== '0' && (args.has('--open') || process.env.LIVEN_OPEN === '1')
const host = process.env.LIVEN_HOST || (lan ? '0.0.0.0' : '127.0.0.1')
const explicitPort = process.env.LIVEN_PORT !== undefined
const requestedPort = Number(process.env.LIVEN_PORT || 8788)
const root = process.env.LIVEN_ROOT
  ? resolve(process.env.LIVEN_ROOT)
  : fileURLToPath(new URL(import.meta.url.endsWith('.mjs') ? '../' : '../dist/', import.meta.url))
const origins = (process.env.LIVEN_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

function openURL(url: string) {
  const [cmd, cmdArgs] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]]
  const child = spawn(cmd, cmdArgs, { detached: true, stdio: 'ignore', windowsHide: true })
  child.on('error', () => {})
  child.unref()
}

function lanAddresses(port: number) {
  const urls: string[] = []
  for (const list of Object.values(networkInterfaces())) {
    for (const info of list ?? []) {
      if (info.family === 'IPv4' && !info.internal) urls.push('http://' + info.address + ':' + port + '/')
    }
  }
  return urls
}

async function isLivenRunning(port: number) {
  try {
    const res = await fetch('http://127.0.0.1:' + port + '/api/health', { signal: AbortSignal.timeout(1200) })
    if (!res.ok) return false
    const data = (await res.json()) as { ok?: boolean; version?: string }
    return data.ok === true && data.version === '2.0'
  } catch {
    return false
  }
}

let service: Awaited<ReturnType<typeof startServer>>
try {
  service = await startServer({ host, port: requestedPort, root, origins })
} catch (error) {
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  if (code !== 'EADDRINUSE' || explicitPort) throw error
  if (!lan && openBrowser && (await isLivenRunning(requestedPort))) {
    const url = 'http://127.0.0.1:' + requestedPort + '/'
    console.log('ЛИВЕНЬ 2.0 уже запущен · ' + url)
    openURL(url)
    process.exit(0)
  }
  service = await startServer({ host, port: 0, root, origins })
}

const localUrl = 'http://' + (host === '0.0.0.0' ? '127.0.0.1' : host) + ':' + service.port + '/'
console.log('ЛИВЕНЬ 2.0 · ' + localUrl)
if (host === '0.0.0.0') {
  const urls = lanAddresses(service.port)
  if (urls.length) console.log('В локальной сети · ' + urls.join('  |  '))
}
console.log('Адрес прослушивания ' + host + ' · Для остановки нажмите Ctrl+C')
if (openBrowser) openURL(localUrl)
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, async () => {
    await service.close()
    process.exit(0)
  })
