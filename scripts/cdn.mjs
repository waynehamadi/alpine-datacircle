// dist/cdn.js and dist/cdn.min.js: the script-tag build, one file that registers the plugin on alpine:init, for jsDelivr.
import { build } from 'esbuild'

const banner = { js: '/* @datacircle/alpine: an Alpine.js plugin on Datacircle\'s open API. https://datacircle.dev MIT */' }
for (const minify of [false, true]) {
  await build({
    entryPoints: [new URL('../src/cdn.ts', import.meta.url).pathname],
    outfile: new URL(`../dist/cdn${minify ? '.min' : ''}.js`, import.meta.url).pathname,
    bundle: true,
    format: 'iife',
    target: 'es2020',
    platform: 'browser',
    minify,
    banner,
    legalComments: 'none',
  })
}
