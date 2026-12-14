import { build } from 'esbuild'
await build({
  entryPoints: ['server/main.ts'],
  platform: 'node',
  format: 'esm',
  bundle: true,
  minify: true,
  target: 'node22',
  outfile: 'dist/server/main.mjs',
  banner: {
    js: "import {createRequire as __loader} from 'node:module';const require=__loader(import.meta.url);",
  },
  // Deployment has no dependencies outside the archive, including optional ws accelerators.
  define: { 'process.env.WS_NO_BUFFER_UTIL': '"1"', 'process.env.WS_NO_UTF_8_VALIDATE': '"1"' },
  legalComments: 'eof',
  logLevel: 'info',
})
