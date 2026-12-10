import { useMemo, useState, type FormEvent } from 'react'
import { GameApiError } from '../game/api.ts'
import { useAsync } from '../game/useAsync.ts'
import { fetchWeightHistory, logWeight, type SavedBody } from '../plan/api.ts'
import { computeNutrition, formatWeeks, LIMITS, type Eta, type NutritionPlan } from '../plan/body.ts'
import Loadable from './Loadable.tsx'
import WeightChart from './WeightChart.tsx'

const dateFmt = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })

const etaText = (eta: Eta | null) => (eta ? `${formatWeeks(eta.weeks)} · ${dateFmt.format(eta.date)}` : 'non ci arrivi')

/** Calorie al giorno, obiettivo, simulatore di sgarri e registro del peso. */
export default function NutritionView({ body, onWeightLogged }: { body: SavedBody; onWeightLogged: () => void }) {
  const p = body.profile
  const [cheats, setCheats] = useState(Math.min(4, p.cheatMealsPerWeek))
  const plan = useMemo(() => computeNutrition(p), [p])
  // Il piano con il numero di sgarri che sto provando (serve per le calorie "compensate")
  const preview = useMemo(() => computeNutrition({ ...p, cheatMealsPerWeek: cheats }), [p, cheats])
  const history = useAsync(() => fetchWeightHistory(180), [p.weightKg])

  const goal =
    plan.direction === 'lose'
      ? `Perdere ${(p.weightKg - p.targetWeightKg).toFixed(1)} kg`
      : plan.direction === 'gain'
        ? `Prendere ${(p.targetWeightKg - p.weightKg).toFixed(1)} kg`
        : 'Mantenere il peso'

  return (
    <div className="stack">
      <section className="card kcal" aria-label="Calorie al giorno">
        <small>{goal}</small>
        <strong className="kcal__big">
          {plan.dailyKcal} <span>kcal al giorno</span>
        </strong>
        <dl className="kcal__facts">
          <div>
            <dt>Mantenimento</dt>
            <dd>{plan.maintenance}</dd>
          </div>
          <div>
            <dt>{plan.dailyDelta < 0 ? 'Deficit' : plan.dailyDelta > 0 ? 'Extra' : 'Differenza'}</dt>
            <dd>{plan.dailyDelta > 0 ? `+${plan.dailyDelta}` : plan.dailyDelta}</dd>
          </div>
          <div>
            <dt>Ritmo</dt>
            <dd>{plan.direction === 'maintain' ? '–' : `${plan.kgPerWeek.toFixed(2).replace('.', ',')} kg/sett.`}</dd>
          </div>
        </dl>
        {plan.direction !== 'maintain' && (
          <p className="kcal__eta">
            Obiettivo {p.targetWeightKg} kg: <b>{etaText(plan.etaNoCheats)}</b>
          </p>
        )}
        {plan.warnings.map((w) => (
          <p key={w} className="notice notice--bad kcal__warning" role="note">
            {w}
          </p>
        ))}
      </section>

      {plan.direction !== 'maintain' && (
        <CheatsCard
          plan={plan}
          preview={preview}
          cheats={cheats}
          extraKcal={p.cheatExtraKcal}
          onChange={setCheats}
        />
      )}

      <section className="card" aria-label="Peso">
        <h3>Il tuo peso</h3>
        <Loadable state={history}>{(points) => <WeightChart points={points} target={p.targetWeightKg} />}</Loadable>
        <WeightForm
          current={p.weightKg}
          onLogged={() => {
            history.reload()
            onWeightLogged()
          }}
        />
      </section>
    </div>
  )
}

function WeightForm({ current, onLogged }: { current: number; onLogged: () => void }) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)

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
      await logWeight(kg)
      setValue('')
      setMsg({ text: 'Peso registrato: ho aggiornato il piano.', ok: true })
      onLogged()
    } catch (err) {
      setMsg({ text: err instanceof GameApiError ? err.message : 'Non sono riuscito a salvare il peso.', ok: false })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="weightform">
      <div className="friends__add">
        <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" placeholder={`Oggi peso… (ora ${current} kg)`} aria-label="Peso di oggi in chili" />
        <button type="submit" className="btn btn--small" disabled={busy || !value.trim()}>
          Registra
        </button>
      </div>
      {msg && <p className={msg.ok ? 'form__ok' : 'form__error'}>{msg.text}</p>}
    </form>
  )
}

/** Simulatore degli sgarri. Per dimagrire allungano i tempi; per mettere massa NON li accorciano. */
function CheatsCard({
  plan,
  preview,
  cheats,
  extraKcal,
  onChange,
}: {
  plan: NutritionPlan
  preview: NutritionPlan
  cheats: number
  extraKcal: number
  onChange: (n: number) => void
}) {
  const gain = plan.direction === 'gain'
  const scenario = plan.scenarios[cheats]
  const cap = plan.leanSurplusCapWeek

  return (
    <section className="card" aria-label="Sgarri">
      <h3>E se faccio degli sgarri?</h3>
      <p className="muted">
        {gain
          ? 'Per mettere muscoli gli sgarri non accorciano i tempi: di solito sono cibi grassi e le calorie in più vanno soprattutto in grasso. La soluzione è tenerli dentro il budget della settimana.'
          : 'Un pranzo fuori o una pizza ogni tanto va bene: vediamo quanto cambia il traguardo.'}
      </p>
      <div className="seg seg--small cheats" role="radiogroup" aria-label="Sgarri a settimana">
        {[0, 1, 2, 3, 4].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={n === cheats} className={'seg__item' + (n === cheats ? ' seg__item--active' : '')} onClick={() => onChange(n)}>
            {n === 0 ? 'Nessuno' : n === 1 ? '1 sgarro' : `${n} sgarri`}
          </button>
        ))}
      </div>

      <p className="cheats__result">
        {cheats === 0 ? 'Senza sgarri' : `Con ${cheats} a settimana (+${extraKcal} kcal l’uno)`}: <b>{etaText(preview.eta)}</b>
      </p>

      {!gain && cheats > 0 && plan.etaNoCheats && preview.eta && (
        <p className="muted">
          Arrivi {formatWeeks(preview.eta.weeks - plan.etaNoCheats.weeks).replace('circa ', '')} più tardi.
        </p>
      )}

      {cheats > 0 && (
        <p className="cheats__comp">
          {scenario.feasible ? (
            <>
              {gain ? 'Per restare sul ritmo, nei giorni normali mangia' : 'Per non allungare i tempi, nei giorni normali scendi a'} <b>{scenario.normalDayKcal} kcal</b> invece di {plan.dailyKcal}.
            </>
          ) : gain ? (
            <>Con tanti sgarri i giorni normali scenderebbero sotto il mantenimento ({plan.maintenance} kcal): per mettere massa riduci gli sgarri.</>
          ) : (
            <>Per compensare dovresti mangiare troppo poco: meglio accettare qualche settimana in più o ridurre gli sgarri.</>
          )}
        </p>
      )}

      {gain && cheats > 0 && cap !== null && (
        <p className={scenario.weeklyBalanceIfExtra > cap ? 'form__error' : 'muted'}>
          Se invece li mangi in più senza togliere nulla: surplus di {scenario.weeklyBalanceIfExtra} kcal a settimana (utile per i muscoli fino a circa {cap}).
          {scenario.weeklyBalanceIfExtra > cap ? ' Oltre quel limite l’eccesso diventa soprattutto grasso.' : ' Per ora ci stai dentro.'}
        </p>
      )}

      {!gain && cheats > 0 && !preview.eta && <p className="form__error">Con questi sgarri non arrivi all’obiettivo.</p>}
    </section>
  )
}
