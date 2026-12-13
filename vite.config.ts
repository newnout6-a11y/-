import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { readFileSync } from 'node:fs'

// Ship all licence notices with the game, even when only the standalone
// HTML is copied out of the archive. A plain-text data block stays inert.
const notices = ['third-party-three', 'rapier', 'golos-text', 'roboto-condensed']
  .map(
    (name) => name + '\n\n' + readFileSync(new URL('./licenses/' + name + '.txt', import.meta.url), 'utf8'),
  )
  .join('\n\n')

export default defineConfig({
  base: './',
  plugins: [
    viteSingleFile(),
    {
      name: 'liven-notices',
      transformIndexHtml() {
        return [
          {
            tag: 'script',
            attrs: { type: 'text/plain', id: 'licenses' },
            children: notices,
            injectTo: 'body' as const,
          },
        ]
      },
    },
  ],
  build: { target: 'es2022', reportCompressedSize: true },
})
