import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { APP_NAMES } from '../../src/editionNames.ts'
import { prepareStaticDir, renameApp } from '../../scripts/editionBuild.ts'

describe('nomi delle edizioni', () => {
  it('privata = FitArena (come ora), pubblica = ValidRep', () => {
    expect(APP_NAMES).toEqual({ private: 'FitArena', public: 'ValidRep' })
  })

  it('renameApp cambia il nome ovunque, anche in maiuscolo', () => {
    expect(renameApp('Benvenuto in FitArena. FITARENA', 'FitArena', 'ValidRep')).toBe('Benvenuto in ValidRep. VALIDREP')
    expect(renameApp('niente da cambiare', 'FitArena', 'ValidRep')).toBe('niente da cambiare')
  })
})

describe('cartella dei file statici', () => {
  const sandbox = () => {
    const root = mkdtempSync(join(tmpdir(), 'edition-'))
    mkdirSync(join(root, 'public', 'icons'), { recursive: true })
    mkdirSync(join(root, 'editions', 'validrep', 'public', 'icons'), { recursive: true })
    writeFileSync(join(root, 'public', 'privacy.html'), '<h1>Privacy FitArena</h1>')
    writeFileSync(join(root, 'public', 'icons', 'icon-192.png'), 'ORIGINALE')
    writeFileSync(join(root, 'public', 'altro.txt'), 'FitArena resta qui')
    writeFileSync(join(root, 'editions', 'validrep', 'public', 'icons', 'icon-192.png'), 'VALIDREP')
    return root
  }

  it('edizione privata (o valore mancante/sbagliato): non si tocca nulla, si usa public/', () => {
    const root = sandbox()
    for (const v of [undefined, '', 'private', 'Public']) expect(prepareStaticDir(root, v)).toBe('public')
    expect(existsSync(join(root, '.build-public'))).toBe(false)
    rmSync(root, { recursive: true, force: true })
  })

  it('edizione pubblica: copia public/, mette le icone di ValidRep e rinomina le pagine html', () => {
    const root = sandbox()
    expect(prepareStaticDir(root, 'public')).toBe('.build-public')
    const out = join(root, '.build-public')
    expect(readFileSync(join(out, 'icons', 'icon-192.png'), 'utf8')).toBe('VALIDREP')
    expect(readFileSync(join(out, 'privacy.html'), 'utf8')).toBe('<h1>Privacy ValidRep</h1>')
    // gli originali non cambiano (e i file non html restano com'erano)
    expect(readFileSync(join(root, 'public', 'icons', 'icon-192.png'), 'utf8')).toBe('ORIGINALE')
    expect(readFileSync(join(root, 'public', 'privacy.html'), 'utf8')).toBe('<h1>Privacy FitArena</h1>')
    expect(readFileSync(join(out, 'altro.txt'), 'utf8')).toBe('FitArena resta qui')
    // rifarlo dà lo stesso risultato (niente file rimasti dalla volta prima)
    expect(prepareStaticDir(root, 'public')).toBe('.build-public')
    rmSync(root, { recursive: true, force: true })
  })

  it('le icone di ValidRep esistono davvero nel progetto', () => {
    for (const f of ['favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png']) {
      expect(existsSync(`editions/validrep/public/${f}`), f).toBe(true)
    }
  })
})
