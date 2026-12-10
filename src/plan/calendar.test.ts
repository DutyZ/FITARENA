import { describe, expect, it } from 'vitest'
import { buildIcs, nextOccurrence, parseTime } from './calendar.ts'

// Giovedì 10 dicembre 2026, ore 12:00 (ora locale)
const NOW = new Date(2026, 11, 10, 12, 0, 0)
const unfold = (s: string) => s.split('\r\n').filter(Boolean)

describe('nextOccurrence', () => {
  it('oggi se l’ora non è ancora passata', () => {
    const d = nextOccurrence(3, 18, 0, NOW) // giovedì = 3
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 10, 18])
  })

  it('la settimana dopo se l’ora è già passata', () => {
    const d = nextOccurrence(3, 9, 0, NOW)
    expect([d.getMonth(), d.getDate()]).toEqual([11, 17])
  })

  it('i giorni successivi nella stessa settimana e il passaggio di mese', () => {
    expect(nextOccurrence(4, 18, 0, NOW).getDate()).toBe(11) // venerdì
    expect(nextOccurrence(0, 18, 0, NOW).getDate()).toBe(14) // lunedì
    const d = nextOccurrence(1, 18, 0, new Date(2026, 11, 30, 12)) // martedì 29 dic è passato → martedì 5 gennaio
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2027, 0, 5])
  })

  it('cade sempre nel giorno richiesto', () => {
    for (let wd = 0; wd < 7; wd++) {
      const d = nextOccurrence(wd, 7, 30, NOW)
      expect((d.getDay() + 6) % 7).toBe(wd)
    }
  })
})

describe('parseTime', () => {
  it('accetta orari validi e rifiuta gli altri', () => {
    expect(parseTime('18:00')).toEqual({ hour: 18, minute: 0 })
    expect(parseTime('7:05')).toEqual({ hour: 7, minute: 5 })
    for (const bad of ['', '25:00', '12:60', 'abc', '1800']) expect(parseTime(bad)).toBeNull()
  })
})

describe('buildIcs', () => {
  const ics = buildIcs({ weekdays: [0, 2, 4], time: '18:30', now: NOW })
  const lines = unfold(ics)

  it('è un calendario valido con righe CRLF', () => {
    expect(lines[0]).toBe('BEGIN:VCALENDAR')
    expect(lines.at(-1)).toBe('END:VCALENDAR')
    expect(ics.endsWith('\r\n')).toBe(true)
    expect(ics).not.toMatch(/[^\r]\n/)
  })

  it('un evento ripetuto ogni settimana per ogni giorno della scheda', () => {
    expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(3)
    expect(lines.filter((l) => l.startsWith('RRULE:'))).toEqual(['RRULE:FREQ=WEEKLY;BYDAY=MO', 'RRULE:FREQ=WEEKLY;BYDAY=WE', 'RRULE:FREQ=WEEKLY;BYDAY=FR'])
  })

  it('inizio all’ora scelta (ora locale) e prima data corretta', () => {
    // lunedì 14, mercoledì 16, venerdì 11: l'ordine segue i giorni della scheda (lun, mer, ven)
    expect(lines.filter((l) => l.startsWith('DTSTART:'))).toEqual(['DTSTART:20261214T183000', 'DTSTART:20261216T183000', 'DTSTART:20261211T183000'])
    expect(lines.filter((l) => l.startsWith('DTEND:'))[0]).toBe('DTEND:20261214T191500')
  })

  it('sveglia 15 minuti prima', () => {
    expect(lines.filter((l) => l === 'TRIGGER:-PT15M')).toHaveLength(3)
    expect(buildIcs({ weekdays: [1], time: '07:00', alarmMin: 30, now: NOW })).toContain('TRIGGER:-PT30M')
  })

  it('ogni evento ha un UID diverso e stabile (rimportare non crea doppioni)', () => {
    const uids = lines.filter((l) => l.startsWith('UID:'))
    expect(new Set(uids).size).toBe(3)
    expect(unfold(buildIcs({ weekdays: [0, 2, 4], time: '18:30', now: new Date(2027, 0, 3) })).filter((l) => l.startsWith('UID:'))).toEqual(uids)
  })

  it('giorni doppi o fuori scala vengono ignorati; senza giorni nessun evento', () => {
    expect(unfold(buildIcs({ weekdays: [2, 2, 9, -1], time: '08:00', now: NOW })).filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(1)
    expect(unfold(buildIcs({ weekdays: [], time: '08:00', now: NOW })).filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(0)
  })

  it('orario non valido = errore', () => {
    expect(() => buildIcs({ weekdays: [0], time: '99:99', now: NOW })).toThrow()
  })

  it('i caratteri speciali del testo sono protetti', () => {
    expect(ics).toContain('SUMMARY:Allenamento FitArena')
    expect(ics).toContain('DESCRIPTION:Apri FitArena → Piano per vedere la scheda di oggi.')
  })
})

describe('testo protetto', () => {
  it('virgole e punti e virgola nel testo vengono "escapati" con la barra', async () => {
    const { escapeIcsText } = await import('./calendar.ts')
    expect(escapeIcsText('a,b;c\\d')).toBe('a\\,b\\;c\\\\d')
    expect(escapeIcsText('riga1\nriga2')).toBe('riga1\\nriga2')
  })
})

describe('promemoria personalizzato (pesata ogni mattina)', () => {
  const ics = buildIcs({ weekdays: [0, 1, 2, 3, 4, 5, 6], time: '07:30', now: NOW, summary: 'Pesata FitArena ⚖️', description: 'Pesati a digiuno.', uidKey: 'pesata', durationMin: 5, alarmMin: 0 })
  const lines = ics.split('\r\n')

  it('un evento per ogni giorno, con il suo titolo e una durata breve', () => {
    expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(7)
    expect(ics).toContain('SUMMARY:Pesata FitArena')
    expect(ics).toContain('DESCRIPTION:Pesati a digiuno.')
    expect(lines.filter((l) => l.startsWith('DTEND:'))[0]).toMatch(/T073500$/)
    expect(ics).toContain('TRIGGER:-PT0M')
  })

  it('gli UID non si scontrano con quelli degli allenamenti', () => {
    const train = buildIcs({ weekdays: [0], time: '07:30', now: NOW })
    const a = lines.find((l) => l.startsWith('UID:fitarena-pesata-mo'))
    const b = train.split('\r\n').find((l) => l.startsWith('UID:'))
    expect(a).toBeDefined()
    expect(a).not.toBe(b)
  })
})
