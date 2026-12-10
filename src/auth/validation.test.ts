import { describe, expect, it } from 'vitest'
import { describeAuthError, USERNAME_RE, validateEmail, validateNewPassword, validateSignIn, validateSignUp } from './validation.ts'

const ok = { email: 'a@b.it', password: 'segreta1', username: 'Mario_88' }

describe('validateSignUp', () => {
  it('accetta dati corretti', () => {
    expect(validateSignUp(ok)).toBeNull()
  })
  it('nome utente: 3-20 caratteri, solo lettere, numeri e _', () => {
    for (const bad of ['ab', 'a'.repeat(21), 'mario rossi', 'mario!', 'èric', '']) {
      expect(validateSignUp({ ...ok, username: bad }), bad).toMatch(/nome utente/)
    }
    for (const good of ['abc', 'a'.repeat(20), 'Mario_88', '___']) expect(USERNAME_RE.test(good), good).toBe(true)
  })
  it('spazi attorno al nome utente vengono ignorati', () => {
    expect(validateSignUp({ ...ok, username: '  Mario_88  ' })).toBeNull()
  })
  it('email non valida', () => {
    for (const bad of ['', 'mario', 'mario@', '@x.it', 'a b@x.it']) expect(validateSignUp({ ...ok, email: bad }), bad).toMatch(/email/)
  })
  it('password troppo corta', () => {
    expect(validateSignUp({ ...ok, password: '12345' })).toMatch(/almeno 6/)
  })
})

describe('validateSignIn', () => {
  it('serve email valida e password', () => {
    expect(validateSignIn({ email: 'a@b.it', password: 'x' })).toBeNull()
    expect(validateSignIn({ email: 'a@b', password: 'x' })).toMatch(/email/)
    expect(validateSignIn({ email: 'a@b.it', password: '' })).toMatch(/password/i)
  })
})

describe('describeAuthError', () => {
  it('traduce i messaggi di Supabase', () => {
    expect(describeAuthError('Invalid login credentials')).toBe('Email o password non corrette.')
    expect(describeAuthError('User already registered')).toBe('Esiste già un account con questa email.')
    expect(describeAuthError('Email not confirmed')).toMatch(/conferma la tua email/)
    expect(describeAuthError('email rate limit exceeded')).toMatch(/Troppi tentativi/)
    expect(describeAuthError('Database error saving new user')).toMatch(/nome utente/)
    expect(describeAuthError('qualcosa di strano')).toBe('Operazione non riuscita. Riprova.')
  })
})


describe('password dimenticata / cambio password', () => {
  it('validateEmail', () => {
    expect(validateEmail('a@b.it')).toBeNull()
    expect(validateEmail('  a@b.it ')).toBeNull()
    expect(validateEmail('a@b')).not.toBeNull()
    expect(validateEmail('')).not.toBeNull()
  })

  it('validateNewPassword: lunghezza minima e ripetizione uguale', () => {
    expect(validateNewPassword('abcdef', 'abcdef')).toBeNull()
    expect(validateNewPassword('abc', 'abc')).toMatch(/almeno/)
    expect(validateNewPassword('abcdef', 'abcdeg')).toMatch(/coincidono/)
  })

  it('traduce gli errori nuovi di Supabase', () => {
    expect(describeAuthError('New password should be different from the old password.')).toMatch(/diversa/)
    expect(describeAuthError('Auth session missing!')).toMatch(/scaduto/)
  })
})
