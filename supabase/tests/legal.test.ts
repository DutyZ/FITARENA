import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const page = (name: string) => readFileSync(`public/${name}`, 'utf8')
const source = (path: string) => readFileSync(path, 'utf8')

describe('pagine legali (richieste dagli store)', () => {
  it('i link dell’app puntano a file che esistono', () => {
    const edition = source('src/edition.ts')
    for (const m of edition.matchAll(/href: '\/([a-z-]+\.html)'/g)) expect(existsSync(`public/${m[1]}`), m[1]).toBe(true)
  })

  it('la pagina "Elimina account" descrive i passi che l’app ha davvero', () => {
    const app = source('src/components/MyDataCard.tsx')
    const html = page('delete-account.html')
    for (const label of ['Cancella account', 'Cancella tutto', 'Scarica i miei dati']) {
      expect(app, label).toContain(label)
      expect(html, label).toContain(label)
    }
  })

  it('la privacy dichiara le cose vere: video solo sul telefono, amici senza dati fisici, fornitori, diritti', () => {
    const html = page('privacy.html')
    for (const text of ['non lascia mai il tuo telefono', 'non vedono peso', 'Supabase', 'Vercel', 'Google (Gemini)', 'consenso esplicito', 'Garante', 'Cancella account']) {
      expect(html, text).toContain(text)
    }
  })

  it('i termini avvertono che non è un consiglio medico', () => {
    expect(page('terms.html')).toContain('non è un dispositivo medico')
  })

  it('l’email di contatto è quella vera dell’app in tutte le pagine (nessun indirizzo di prova rimasto)', () => {
    for (const f of ['privacy.html', 'terms.html', 'delete-account.html']) {
      expect(page(f), f).toContain('mailto:validrepit@gmail.com')
      expect(page(f), f).not.toContain('example.com')
    }
  })

  it('restano evidenziati i segnaposto ancora da completare (titolare e data), così non si pubblicano senza vederli', () => {
    for (const f of ['privacy.html', 'terms.html']) expect(page(f), f).toContain('DA COMPLETARE')
  })
})
