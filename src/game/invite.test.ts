import { describe, expect, it } from 'vitest'
import { captureInviteFromUrl, clearInvite, INVITE_RE, inviteMessage, inviteUrl, parseInviteCode, pendingInvite, rememberInvite, whatsappUrl, withoutInvite, type Store } from './invite.ts'

const CODE = 'a1b2c3d4e5f6'

const memory = (): Store => {
  const m = new Map<string, string>()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }
}

describe('parseInviteCode', () => {
  it('legge il codice valido (anche maiuscolo o con spazi)', () => {
    expect(parseInviteCode(`?invite=${CODE}`)).toBe(CODE)
    expect(parseInviteCode(`?x=1&invite=${CODE.toUpperCase()}`)).toBe(CODE)
    expect(parseInviteCode(`?invite=%20${CODE}%20`)).toBe(CODE)
  })

  it('scarta tutto il resto', () => {
    for (const bad of ['', '?', '?invite=', '?invite=abc', '?invite=zzzzzzzzzzzz', `?invite=${CODE}00`, '?invite=<script>', '?other=' + CODE]) {
      expect(parseInviteCode(bad), bad).toBeNull()
    }
  })

  it('INVITE_RE accetta solo 12 esadecimali', () => {
    expect(INVITE_RE.test(CODE)).toBe(true)
    expect(INVITE_RE.test('A1B2C3D4E5F6')).toBe(false)
  })
})

describe('link e messaggio', () => {
  it('inviteUrl e whatsappUrl', () => {
    expect(inviteUrl('https://fitarena-seven.vercel.app', CODE)).toBe(`https://fitarena-seven.vercel.app/?invite=${CODE}`)
    expect(inviteUrl('https://fitarena-seven.vercel.app/', CODE)).toBe(`https://fitarena-seven.vercel.app/?invite=${CODE}`)
    const text = inviteMessage('Marco', 'https://x.it/?invite=' + CODE)
    expect(text).toContain('Marco')
    expect(text).toContain(CODE)
    expect(whatsappUrl(text)).toMatch(/^https:\/\/wa\.me\/\?text=/)
    expect(decodeURIComponent(whatsappUrl(text).split('text=')[1])).toBe(text)
  })

  it('withoutInvite toglie solo il parametro dell’invito', () => {
    expect(withoutInvite(`https://x.it/?invite=${CODE}`)).toBe('/')
    expect(withoutInvite(`https://x.it/?a=1&invite=${CODE}#top`)).toBe('/?a=1#top')
    expect(withoutInvite('https://x.it/percorso')).toBe('/percorso')
  })
})

describe('invito in sospeso', () => {
  it('si ricorda, si rilegge e si cancella', () => {
    const s = memory()
    expect(pendingInvite(s)).toBeNull()
    rememberInvite(CODE, s)
    expect(pendingInvite(s)).toBe(CODE)
    clearInvite(s)
    expect(pendingInvite(s)).toBeNull()
  })

  it('un valore rovinato nella memoria viene ignorato', () => {
    const s = memory()
    s.setItem('fitarena.pending-invite', 'boh')
    expect(pendingInvite(s)).toBeNull()
    expect(pendingInvite(null)).toBeNull()
  })

  it('all’avvio: ricorda il codice e ripulisce la barra degli indirizzi', () => {
    const s = memory()
    let replaced: string | null = null
    const win = {
      location: { search: `?invite=${CODE}`, href: `https://x.it/?invite=${CODE}` },
      history: { replaceState: (_a: unknown, _b: string, url: string) => void (replaced = url) },
    } as unknown as Window
    expect(captureInviteFromUrl(win, s)).toBe(CODE)
    expect(pendingInvite(s)).toBe(CODE)
    expect(replaced).toBe('/')
  })

  it('senza invito nell’indirizzo non tocca nulla', () => {
    const s = memory()
    rememberInvite(CODE, s)
    const win = { location: { search: '', href: 'https://x.it/' }, history: { replaceState: () => { throw new Error('non deve chiamarlo') } } } as unknown as Window
    expect(captureInviteFromUrl(win, s)).toBeNull()
    expect(pendingInvite(s)).toBe(CODE) // quello già ricordato resta
  })
})
