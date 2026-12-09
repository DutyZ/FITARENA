// Controlla che la build in dist/ sia un'app installabile (PWA) e che nulla di essenziale manchi.
//   npm run build && npm run check:pwa
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')

let failures = 0
const ok = (msg: string) => console.log(`  ✓ ${msg}`)
const fail = (msg: string) => {
  failures++
  console.log(`  ✗ ${msg}`)
}
const check = (cond: boolean, good: string, bad: string) => (cond ? ok(good) : fail(bad))
const section = (title: string) => console.log(`\n${title}`)

/** Larghezza e altezza di un PNG, lette dall'intestazione del file. */
function pngSize(file: string): { w: number; h: number } | null {
  const buf = readFileSync(file)
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }
}

if (!existsSync(dist)) {
  console.error('dist/ non esiste: esegui prima `npm run build`')
  process.exit(1)
}

// ───────────── Manifest ─────────────
section('Manifest (manifest.webmanifest)')
interface Icon {
  src: string
  sizes: string
  type?: string
  purpose?: string
}
let manifest: Record<string, unknown> = {}
try {
  manifest = JSON.parse(readFileSync(join(dist, 'manifest.webmanifest'), 'utf8'))
  ok('presente e valido')
} catch {
  fail('manifest.webmanifest mancante o non è JSON valido')
}
for (const key of ['name', 'short_name', 'start_url', 'scope', 'background_color', 'theme_color', 'id']) {
  check(typeof manifest[key] === 'string' && manifest[key] !== '', `${key}: ${String(manifest[key])}`, `manca "${key}"`)
}
check(['standalone', 'fullscreen', 'minimal-ui'].includes(String(manifest.display)), `display: ${String(manifest.display)}`, 'display deve essere standalone')

const icons = (manifest.icons ?? []) as Icon[]
const pickIcon = (size: number, purposeIncludes: string) =>
  icons.find((i) => i.sizes === `${size}x${size}` && (i.purpose ?? 'any').split(' ').includes(purposeIncludes))
for (const [size, purpose] of [[192, 'any'], [512, 'any'], [512, 'maskable']] as const) {
  const icon = pickIcon(size, purpose)
  if (!icon) {
    fail(`manca l'icona ${size}×${size} (${purpose})`)
    continue
  }
  const file = join(dist, icon.src)
  const dim = existsSync(file) ? pngSize(file) : null
  check(dim !== null && dim.w === size && dim.h === size, `icona ${size}×${size} ${purpose}: ${icon.src}`, `icona ${icon.src}: file mancante, non PNG o dimensioni diverse da ${size}×${size}`)
}

// ───────────── index.html ─────────────
section('Pagina (index.html)')
const html = existsSync(join(dist, 'index.html')) ? readFileSync(join(dist, 'index.html'), 'utf8') : ''
check(/<link rel="manifest" href="\/manifest\.webmanifest"/.test(html), 'collegamento al manifest', 'index.html non collega il manifest')
// [^>]* attraversa anche gli a capo: il tag può essere scritto su più righe
check(/<meta[^>]*name="viewport"[^>]*width=device-width/.test(html), 'viewport mobile', 'manca il meta viewport')
check(/<meta name="theme-color"/.test(html), 'theme-color', 'manca theme-color')
check(!html.includes('__THEME_'), 'segnaposto del tema sostituiti', 'in index.html restano segnaposto __THEME_*')
const apple = /<link rel="apple-touch-icon" href="([^"]+)"/.exec(html)
check(Boolean(apple) && existsSync(join(dist, apple![1])), 'apple-touch-icon (iPhone) presente', 'manca apple-touch-icon')
check(/registerSW\.js/.test(html), 'registrazione del service worker inclusa', 'registerSW.js non è incluso')

// ───────────── Service worker ─────────────
section('Service worker (funzionamento offline)')
const sw = existsSync(join(dist, 'sw.js')) ? readFileSync(join(dist, 'sw.js'), 'utf8') : ''
check(sw.length > 0, 'sw.js presente', 'manca sw.js')
check(/precache/i.test(sw), 'precache dell\'app', 'sw.js non precarica i file dell\'app')
check(sw.includes('pose-engine'), 'cache del motore di riconoscimento (wasm + modello)', 'sw.js non mette in cache wasm e modello')
check(existsSync(join(dist, 'registerSW.js')), 'registerSW.js presente', 'manca registerSW.js')
let syntaxOk = true
try {
  new vm.Script(sw)
} catch {
  syntaxOk = false
}
check(syntaxOk, 'sw.js: sintassi valida', 'sw.js contiene errori di sintassi')
check(sw.includes('url:"index.html"'), "index.html nella precache (l'app si apre anche offline)", 'index.html non è nella precache')
const builtAssets = existsSync(join(dist, 'assets')) ? readdirSync(join(dist, 'assets')).filter((f) => /\.(js|css)$/.test(f)) : []
const missingAssets = builtAssets.filter((f) => !sw.includes(`assets/${f}`))
check(builtAssets.length > 0 && missingAssets.length === 0, `tutti i ${builtAssets.length} file JS/CSS sono nella precache`, `fuori dalla precache: ${missingAssets.join(', ')}`)
check(sw.includes('NavigationRoute'), 'navigazione offline (pagina di ripiego)', 'manca la pagina di ripiego offline')
check(sw.includes('clientsClaim') && sw.includes('skipWaiting'), 'aggiornamenti automatici (skipWaiting + clientsClaim)', 'gli aggiornamenti non sono automatici')

// ───────────── Motore di riconoscimento ─────────────
section('Riconoscimento (MediaPipe, tutto sul dispositivo)')
const assets: [string, number][] = [
  ['models/pose_landmarker_lite.task', 1_000_000],
  ['mediapipe/wasm/vision_wasm_internal.wasm', 1_000_000],
  ['mediapipe/wasm/vision_wasm_internal.js', 10_000],
  ['mediapipe/wasm/vision_wasm_module_internal.wasm', 1_000_000],
  ['mediapipe/wasm/vision_wasm_module_internal.js', 10_000],
]
for (const [file, min] of assets) {
  const path = join(dist, file)
  check(existsSync(path) && statSync(path).size >= min, `${file} (${existsSync(path) ? (statSync(path).size / 1e6).toFixed(1) + ' MB' : ''})`, `${file} mancante o troppo piccolo`)
}

// ───────────── Vercel ─────────────
section('Pubblicazione (vercel.json)')
try {
  const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')) as { outputDirectory?: string; headers?: unknown[] }
  ok('vercel.json valido')
  check(vercel.outputDirectory === 'dist', 'cartella di output: dist', 'outputDirectory deve essere "dist"')
  check(Array.isArray(vercel.headers) && vercel.headers.length > 0, 'intestazioni di sicurezza e cache', 'nessuna intestazione definita')
} catch {
  fail('vercel.json mancante o non valido')
}
check(!existsSync(join(root, '.env')) || readFileSync(join(root, '.gitignore'), 'utf8').split(/\r?\n/).includes('.env'), '.env (se esiste) è escluso da git', '.env esiste ma NON è in .gitignore')

console.log(failures === 0 ? '\n✅ Tutto a posto: l\'app è installabile come PWA.\n' : `\n❌ ${failures} problemi da sistemare.\n`)
process.exit(failures === 0 ? 0 : 1)
