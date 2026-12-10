// Costruzione dell'edizione pubblica: parte pura (provata con i test) e parte che tocca i file.
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP_NAMES, editionOf } from '../src/editionNames.ts'

/** Sostituisce il nome dell'app privata con quello dell'edizione pubblica (parola intera, anche in maiuscolo). */
export function renameApp(text: string, from: string, to: string): string {
  return text.replaceAll(from, to).replaceAll(from.toUpperCase(), to.toUpperCase())
}

export const BUILD_PUBLIC_DIR = '.build-public'

/**
 * Prepara la cartella dei file statici dell'edizione pubblica: una copia di `public/` in cui
 *  1) i file di `editions/validrep/public/` (icone, favicon) prendono il posto degli originali;
 *  2) nelle pagine .html (privacy, termini…) il nome FitArena diventa ValidRep.
 * Per l'edizione privata non fa nulla e restituisce "public".
 */
export function prepareStaticDir(root: string, editionValue: unknown): string {
  if (editionOf(editionValue) !== 'public') return 'public'
  const out = join(root, BUILD_PUBLIC_DIR)
  rmSync(out, { recursive: true, force: true })
  cpSync(join(root, 'public'), out, { recursive: true })
  const overrides = join(root, 'editions', 'validrep', 'public')
  if (existsSync(overrides)) cpSync(overrides, out, { recursive: true, force: true })
  for (const file of readdirSync(out)) {
    if (!file.endsWith('.html')) continue
    const path = join(out, file)
    writeFileSync(path, renameApp(readFileSync(path, 'utf8'), APP_NAMES.private, APP_NAMES.public))
  }
  return BUILD_PUBLIC_DIR
}
