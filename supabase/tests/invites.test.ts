import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asAnon, asUser, createDb, mkUser, rpc, type Db } from './harness.ts'

let db: Db
let ann: string
let bob: string
let cat: string

beforeAll(async () => {
  db = await createDb()
  ann = await mkUser(db, 'ann_inv')
  bob = await mkUser(db, 'bob_inv')
  cat = await mkUser(db, 'cat_inv')
}, 60_000)
afterAll(() => db.close())

const code = (uid: string) => rpc<string>(db, uid, 'get_my_invite_code')
const accept = (uid: string, c: string) => rpc<any>(db, uid, 'accept_invite', c)
const friends = async (uid: string) => (await rpc<any[]>(db, uid, 'list_friends')).filter((f) => f.status === 'accepted').map((f) => f.username)

describe('link d’invito', () => {
  it('ognuno ha un codice di 12 caratteri, sempre lo stesso finché non lo cambia', async () => {
    const a = await code(ann)
    expect(a).toMatch(/^[a-f0-9]{12}$/)
    expect(await code(ann)).toBe(a)
    expect(await code(bob)).not.toBe(a)
  })

  it('chi apre il link diventa subito amico di chi l’ha mandato (e viceversa)', async () => {
    const r = await accept(bob, await code(ann))
    expect(r).toMatchObject({ result: 'accepted', username: 'ann_inv' })
    expect(await friends(ann)).toContain('bob_inv')
    expect(await friends(bob)).toContain('ann_inv')
  })

  it('l’invito conta come uso e il maiuscolo/spazi non contano', async () => {
    const r = await accept(cat, `  ${(await code(ann)).toUpperCase()} `)
    expect(r.result).toBe('accepted')
    const { rows } = await db.query(`select uses from public.invite_codes where user_id = $1`, [ann])
    expect(rows[0]).toEqual({ uses: 2 })
  })

  it('di nuovo lo stesso invito: già amici, senza doppioni', async () => {
    const r = await accept(bob, await code(ann))
    expect(r.result).toBe('already_friends')
    const { rows } = await db.query(`select count(*)::int as n from public.friendships where (requester_id = $1 and addressee_id = $2) or (requester_id = $2 and addressee_id = $1)`, [ann, bob])
    expect(rows[0]).toEqual({ n: 1 })
  })

  it('il proprio link, codici inventati o sbagliati', async () => {
    expect((await accept(ann, await code(ann))).result).toBe('self')
    for (const bad of ['', 'abc', 'zzzzzzzzzzzz', '000000000000', "'; drop table x; --", null as unknown as string]) {
      expect((await accept(bob, bad)).result, String(bad)).toBe('not_found')
    }
  })

  it('una richiesta di amicizia in attesa diventa accettata col link', async () => {
    const dan = await mkUser(db, 'dan_inv')
    const eve = await mkUser(db, 'eve_inv')
    await rpc(db, dan, 'send_friend_request', 'eve_inv')
    expect(await friends(eve)).not.toContain('dan_inv')
    expect((await accept(eve, await code(dan))).result).toBe('accepted')
    expect(await friends(eve)).toContain('dan_inv')
    const { rows } = await db.query(`select count(*)::int as n from public.friendships where requester_id in ($1, $2) and addressee_id in ($1, $2)`, [dan, eve])
    expect(rows[0]).toEqual({ n: 1 })
  })

  it('gli amici nuovi compaiono nelle classifiche', async () => {
    const board = await rpc<any[]>(db, bob, 'leaderboard', 'week')
    expect(board.map((r) => r.username)).toContain('ann_inv')
  })

  it('cambiare codice: il vecchio link smette di funzionare', async () => {
    const fay = await mkUser(db, 'fay_inv')
    const gus = await mkUser(db, 'gus_inv')
    const old = await code(fay)
    const next = await rpc<string>(db, fay, 'regenerate_invite_code')
    expect(next).not.toBe(old)
    expect((await accept(gus, old)).result).toBe('not_found')
    expect((await accept(gus, next)).result).toBe('accepted')
    // chi era già amico resta amico
    expect(await friends(fay)).toContain('gus_inv')
  })
})

describe('anteprima e sicurezza', () => {
  it('senza accedere si vede solo il nome di chi ha invitato, e solo con il codice giusto', async () => {
    const c = await code(ann)
    const rows = await asAnon<any>(db, `select public.invite_preview($1) as p`, [c])
    expect(rows[0].p).toEqual({ display_name: 'ann_inv' })
    expect((await asAnon<any>(db, `select public.invite_preview($1) as p`, ['aaaaaaaaaaaa']))[0].p).toBeNull()
    expect((await asAnon<any>(db, `select public.invite_preview($1) as p`, ['x']))[0].p).toBeNull()
  })

  it('senza login non si accetta né si legge il proprio codice', async () => {
    await expect(asAnon(db, `select public.accept_invite('aaaaaaaaaaaa')`)).rejects.toThrow(/permission denied/i)
    await expect(asAnon(db, `select public.get_my_invite_code()`)).rejects.toThrow(/permission denied/i)
  })

  it('la tabella dei codici è chiusa, e nessuno può leggere il codice di un altro', async () => {
    await expect(asUser(db, bob, `select * from public.invite_codes`)).rejects.toThrow(/permission denied/i)
    await expect(asUser(db, bob, `select public.new_invite_code()`)).rejects.toThrow(/permission denied/i)
    expect(await code(bob)).not.toBe(await code(ann))
  })

  it('cancellando l’account il codice sparisce con lui', async () => {
    const hal = await mkUser(db, 'hal_inv')
    const c = await code(hal)
    await rpc(db, hal, 'delete_my_account', 'hal_inv')
    expect((await accept(bob, c)).result).toBe('not_found')
  })
})
