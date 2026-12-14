import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'

// Each entry works on a direct HTTP request. The browser only fetches the
// renderer and the physics WASM on pages that actually use them.
const paths = ['', 'garage/', 'events/', 'race/', 'profile/', 'online/']
const notices = ['third-party-three', 'rapier', 'archivo', 'barlow-condensed', 'dm-mono', 'ws']
  .map(
    (name) => name + '\n\n' + readFileSync(new URL('./licenses/' + name + '.txt', import.meta.url), 'utf8'),
  )
  .join('\n\n')
export default defineConfig({
  appType: 'mpa',
  base: '/',
  plugins: [
    {
      name: 'kerbline-notices',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: notices })
      },
    },
  ],
  build: {
    target: 'es2022',
    reportCompressedSize: true,
    // The physics compatibility package contains the full WASM payload.
    chunkSizeWarningLimit: 2800,
    rolldownOptions: { input: paths.map((path) => path + 'index.html') },
  },
})
