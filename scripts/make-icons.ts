// Rigenera le icone dell'app installata (PWA) e la favicon a partire da src/assets/logo.svg.
//   npm run icons                 → app privata (FitArena): scrive in public/
//   npm run icons -- validrep     → edizione pubblica (ValidRep): usa src/assets/logo-validrep.svg e scrive in
//                                   editions/validrep/public/ (al momento della costruzione sostituisce public/)
// Il logo viene centrato su uno sfondo del colore `bg` di src/theme.ts.
import sharp from 'sharp'
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { theme } from '../src/theme.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const edition = process.argv[2] === 'validrep' ? 'validrep' : 'default'
const logo = join(root, 'src', 'assets', edition === 'validrep' ? 'logo-validrep.svg' : 'logo.svg')
const publicDir = edition === 'validrep' ? join(root, 'editions', 'validrep', 'public') : join(root, 'public')
const outDir = join(publicDir, 'icons')

interface IconSpec {
  file: string
  size: number
  /** Margine attorno al logo, in frazione del lato (0.14 = 14% per parte) */
  padding: number
}

const ICONS: IconSpec[] = [
  { file: 'icon-192.png', size: 192, padding: 0.14 },
  { file: 'icon-512.png', size: 512, padding: 0.14 },
  // "maskable": Android la ritaglia a cerchio/squircle, il logo deve stare nella zona sicura (~80% centrale)
  { file: 'icon-maskable-512.png', size: 512, padding: 0.26 },
  // iOS riempie di nero le trasparenze: qui lo sfondo è sempre pieno
  { file: 'apple-touch-icon.png', size: 180, padding: 0.12 },
]

mkdirSync(outDir, { recursive: true })

for (const icon of ICONS) {
  const inner = Math.round(icon.size * (1 - 2 * icon.padding))
  const mark = await sharp(logo, { density: 600 })
    .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
  await sharp({ create: { width: icon.size, height: icon.size, channels: 4, background: theme.bg } })
    .composite([{ input: mark, gravity: 'centre' }])
    .png()
    .toFile(join(outDir, icon.file))
  console.log(`✓ ${edition === 'validrep' ? 'editions/validrep/public' : 'public'}/icons/${icon.file} (${icon.size}×${icon.size})`)
}

copyFileSync(logo, join(publicDir, 'favicon.svg'))
console.log('✓ favicon.svg')
