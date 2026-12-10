// Promemoria sul calendario del telefono: un file .ics con un evento ripetuto ogni settimana nei giorni
// della scheda, con una sveglia 15 minuti prima. Funziona su Android e iPhone senza server né notifiche push.
//
// Nota: la scheda cambia da sola ogni 2 settimane, quindi l'evento dice solo "apri la scheda": gli esercizi
// del giorno si vedono sempre nell'app, sempre aggiornati.

import { APP_NAME } from '../edition.ts'

const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']

export interface IcsOptions {
  /** Giorni della settimana (0 = lunedì … 6 = domenica). */
  weekdays: readonly number[]
  /** Ora di inizio, "HH:MM" (ora locale del telefono). */
  time: string
  /** Durata in minuti. */
  durationMin?: number
  /** Minuti di anticipo della sveglia. */
  alarmMin?: number
  /** Da quando contare (di default adesso). */
  now?: Date
  /** Titolo dell'evento (di default quello degli allenamenti). */
  summary?: string
  /** Testo dell'evento. */
  description?: string
  /** Nome per distinguere più promemoria nello stesso calendario (es. "pesata"). */
  uidKey?: string
}

const pad = (n: number, len = 2) => String(n).padStart(len, '0')

/** "20261214T180000" (ora locale, senza fuso: segue il fuso del telefono). */
function local(date: Date): string {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(date.getHours())}${pad(date.getMinutes())}00`
}

function utc(date: Date): string {
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
}

/** Le virgole, i punti e virgola e gli a capo hanno un significato speciale nel formato .ics. */
export function escapeIcsText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Prima data (da `now`) che cade nel giorno della settimana voluto, all'ora voluta: oggi se non è già passata. */
export function nextOccurrence(weekday: number, hour: number, minute: number, now: Date): Date {
  const result = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0)
  const today = (now.getDay() + 6) % 7 // 0 = lunedì
  let ahead = (weekday - today + 7) % 7
  if (ahead === 0 && result.getTime() <= now.getTime()) ahead = 7
  result.setDate(result.getDate() + ahead)
  return result
}

export function parseTime(time: string): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim())
  if (!m) return null
  const hour = Number(m[1])
  const minute = Number(m[2])
  return hour <= 23 && minute <= 59 ? { hour, minute } : null
}

/** Il testo del file .ics (righe separate da CRLF, come richiede il formato). */
export function buildIcs(opts: IcsOptions): string {
  const t = parseTime(opts.time)
  if (!t) throw new Error('Orario non valido')
  const now = opts.now ?? new Date()
  const duration = opts.durationMin ?? 45
  const alarm = opts.alarmMin ?? 15
  const days = [...new Set(opts.weekdays)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort((a, b) => a - b)

  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//' + APP_NAME + '//Allenamenti//IT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']
  for (const day of days) {
    const start = nextOccurrence(day, t.hour, t.minute, now)
    const end = new Date(start.getTime() + duration * 60_000)
    lines.push(
      'BEGIN:VEVENT',
      `UID:fitarena-${opts.uidKey ? opts.uidKey + '-' : ''}${BYDAY[day].toLowerCase()}-${pad(t.hour)}${pad(t.minute)}@fitarena`,
      `DTSTAMP:${utc(now)}`,
      `DTSTART:${local(start)}`,
      `DTEND:${local(end)}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${BYDAY[day]}`,
      `SUMMARY:${escapeIcsText(opts.summary ?? `Allenamento ${APP_NAME} 💪`)}`,
      `DESCRIPTION:${escapeIcsText(opts.description ?? `Apri ${APP_NAME} → Piano per vedere la scheda di oggi.`)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(opts.summary ?? 'Tra poco si allena!')}`,
      `TRIGGER:-PT${alarm}M`,
      'END:VALARM',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n') + '\r\n'
}
