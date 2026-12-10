import { useState, type FormEvent } from 'react'
import { APP_NAME } from '../edition.ts'
import { GameApiError, fetchMyWellness } from '../game/api.ts'
import { useAsync } from '../game/useAsync.ts'
import { logWeight, type SavedBody } from '../plan/api.ts'
import { LIMITS } from '../plan/body.ts'
import { buildIcs } from '../plan/calendar.ts'
import Loadable from './Loadable.tsx'

const TIME_KEY = 'fitarena.weighin-time'
const DEFAULT_TIME = '07:30'

/** La pesata di ogni mattina: si registra, dà punti costanza e si può mettere un promemoria all'ora scelta. */
export default function WeighInCard({ body, onLogged }: { body: SavedBody; onLogged: () => void }) {
  const [refresh, setRefresh] = useState(0)
  const wellness = useAsync(fetchMyWellness, [refresh])
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)
  const [time, setTime] = useState(() => {
    try {
      return localStorage.getItem(TIME_KEY) ?? DEFAULT_TIME
    } catch {
      return DEFAULT_TIME
    }
  })

  async function submit(e: FormEvent) {
    e.preventDefault()
    const kg = Number(value.replace(',', '.'))
    if (busy) return
    if (!Number.isFinite(kg) || kg < LIMITS.weightKg.min || kg > LIMITS.weightKg.max) {
      setMsg({ text: `Inserisci un peso tra ${LIMITS.weightKg.min} e ${LIMITS.weightKg.max} kg.`, ok: false })
      return
    }
    setBusy(true)
    setMsg(null)
    try {
      const r = await logWeight(kg)
      setValue('')
      const pts = r.weighin_points + r.streak_bonus
      setMsg({
        text:
          pts > 0
            ? `Pesata registrata: +${r.weighin_points} punti costanza${r.streak_bonus > 0 ? ` e +${r.streak_bonus} di bonus per ${r.streak} giorni di fila! 🔥` : '.'}`
            : 'Peso aggiornato (la pesata di oggi era già contata).',
        ok: true,
      })
      setRefresh((n) => n + 1)
      onLogged()
    } catch (err) {
      setMsg({ text: err instanceof GameApiError ? err.message : 'Non sono riuscito a salvare il peso.', ok: false })
    } finally {
      setBusy(false)
    }
  }

  function remind() {
    try {
      const ics = buildIcs({
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        time,
        summary: `Pesata ${APP_NAME} ⚖️`,
        description: 'Pesati appena sveglio, a digiuno e dopo il bagno: ogni giorno alla stessa ora. Poi scrivi il peso su ' + APP_NAME + '.',
        uidKey: 'pesata',
        durationMin: 5,
        alarmMin: 0,
      })
      try {
        localStorage.setItem(TIME_KEY, time)
      } catch {
        // l'orario non resta, pazienza
      }
      const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }))
      const a = document.createElement('a')
      a.href = url
      a.download = 'fitarena-pesata.ics'
      document.body.append(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      setMsg({ text: 'Apri il file scaricato e conferma: ogni giorno alle ' + time + ' ti arriva il promemoria.', ok: true })
    } catch {
      setMsg({ text: 'Scegli un orario valido.', ok: false })
    }
  }

  return (
    <section className="card weighin" aria-label="Pesata di oggi">
      <h3>Pesata di oggi</h3>
      <Loadable state={wellness}>
        {(w) => (
          <>
            <div className="weighin__status">
              <div className={'weighin__badge' + (w.weighed_today ? ' weighin__badge--done' : '')} aria-hidden="true">
                {w.weighed_today ? '✓' : '⚖️'}
              </div>
              <div>
                <strong>{w.weighed_today ? 'Pesata fatta oggi!' : 'Non ti sei ancora pesato oggi'}</strong>
                <small>
                  {w.weighin_streak > 0 ? `🔥 ${w.weighin_streak} ${w.weighin_streak === 1 ? 'giorno' : 'giorni'} di fila` : 'Inizia la serie: pesati ogni mattina'} · ultimo peso {body.profile.weightKg} kg
                </small>
              </div>
            </div>
            <p className="muted">
              Pesati sempre alla stessa ora (meglio al mattino, a digiuno, dopo il bagno). Ogni pesata vale <b>3 punti costanza</b>, 7 giorni di fila altri <b>10</b>.
            </p>
          </>
        )}
      </Loadable>
      <form onSubmit={submit} className="weighin__form">
        <div className="friends__add">
          <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" placeholder="Il tuo peso di oggi (kg)" aria-label="Peso di oggi in chili" />
          <button type="submit" className="btn btn--small" disabled={busy || !value.trim()}>
            Registra
          </button>
        </div>
      </form>
      <div className="weighin__remind">
        <label>
          <span>Promemoria alle</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="A che ora ti pesi" />
        </label>
        <button type="button" className="btn btn--ghost btn--small" onClick={remind}>
          Promemoria ogni giorno nel calendario
        </button>
      </div>
      {msg && (
        <p className={msg.ok ? 'form__ok' : 'form__error'} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </p>
      )}
    </section>
  )
}
