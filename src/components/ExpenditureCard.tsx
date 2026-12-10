import { useState } from 'react'
import { useAsync } from '../game/useAsync.ts'
import { fetchMealsWeek, fetchWeightHistory } from '../plan/api.ts'
import type { NutritionPlan } from '../plan/body.ts'
import { estimateExpenditure, judgeProgress, WINDOW_DAYS } from '../plan/expenditure.ts'
import { isoDay } from '../plan/dietPrefs.ts'
import Loadable from './Loadable.tsx'

/** Quante calorie consumi davvero, ricavato da pesate e pasti, e se stai andando bene. */
export default function ExpenditureCard({ plan, refreshKey }: { plan: NutritionPlan; refreshKey: unknown }) {
  const data = useAsync(async () => ({ weights: await fetchWeightHistory(WINDOW_DAYS + 3), meals: await fetchMealsWeek(WINDOW_DAYS + 3) }), [refreshKey])
  const [today] = useState(() => isoDay(new Date()))

  return (
    <section className="card" aria-label="Consumo stimato">
      <h3>Quante calorie consumi</h3>
      <Loadable state={data}>
        {({ weights, meals }) => {
          const e = estimateExpenditure(weights, meals, today)
          if (!e) {
            const days = new Set(weights.map((w) => w.day)).size
            return (
              <p className="muted">
                Servono almeno un paio di settimane di dati: pesati ogni mattina e registra i pasti. Per ora hai {days} {days === 1 ? 'pesata' : 'pesate'}. Intanto il tuo fabbisogno stimato dalla formula è di circa <b>{plan.maintenance} kcal</b> al giorno.
              </p>
            )
          }
          const verdict = judgeProgress(e, plan.direction, plan.kgPerWeek)
          return (
            <>
              <p className="expend__big">
                ~{e.kcalPerDay} <span>kcal al giorno</span>
              </p>
              <p className="muted">
                In {e.spanDays} giorni il peso è {e.deltaKg === 0 ? 'rimasto uguale' : `${e.deltaKg > 0 ? 'salito' : 'sceso'} di ${Math.abs(e.deltaKg).toFixed(1).replace('.', ',')} kg`} mangiando in media {e.avgIntake} kcal ({e.loggedDays} giorni registrati). La formula ne prevedeva {plan.maintenance}.
                {e.confidence === 'low' ? ' Pochi dati: prendila come un’idea.' : ''}
              </p>
              <p className={'expend__verdict expend__verdict--' + verdict.level}>{verdict.text}</p>
            </>
          )
        }}
      </Loadable>
    </section>
  )
}
