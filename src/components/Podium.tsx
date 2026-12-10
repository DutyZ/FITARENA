import type { LeaderRow } from '../game/types.ts'
import { medal, plural } from '../game/scoring.ts'
import Confetti from './Confetti.tsx'

const POSITIONS = [1, 2, 3] as const

/** Podio animato con i primi tre (solo chi ha punti). I blocchi salgono uno dopo l'altro. */
export default function Podium({ rows, countLabel = (r) => plural(r.workouts, 'allenamento', 'allenamenti') }: { rows: LeaderRow[]; countLabel?: (r: LeaderRow) => string }) {
  const top = rows.filter((r) => r.points > 0).slice(0, 3)
  if (top.length === 0) {
    return (
      <div className="notice">
        <strong>Nessun punto in questo periodo</strong>
        <p>Il podio si riempie appena tu o i tuoi amici salvate un allenamento.</p>
      </div>
    )
  }

  const me = rows.find((r) => r.is_me)
  const iWin = top[0].is_me
  const myPlace = me ? rows.findIndex((r) => r.is_me) + 1 : 0

  return (
    <>
      <div className="podium3" role="list" aria-label="Podio">
        {iWin && <Confetti count={28} />}
        {POSITIONS.map((pos) => {
          const r = top[pos - 1]
          if (!r) return <div key={pos} className={`step step--${pos} step--empty`} aria-hidden="true" />
          return (
            <div key={r.user_id} className={`step step--${pos}`} role="listitem">
              <div className="step__who">
                {pos === 1 && (
                  <span className="step__crown" aria-hidden="true">
                    👑
                  </span>
                )}
                <span className="step__avatar" aria-hidden="true">
                  {r.display_name.slice(0, 1).toUpperCase()}
                </span>
                <strong>{r.is_me ? 'Tu' : r.display_name}</strong>
                <small>{r.points} pt</small>
              </div>
              <div className="step__block" aria-label={`${medal(r.rank) || r.rank}° posto`}>
                {r.rank}
              </div>
            </div>
          )
        })}
      </div>

      {me && (
        <p className="podium3__me">
          {iWin ? (
            <>
              🏆 <strong>Sei in testa!</strong> {countLabel(me)} · {me.points} punti
            </>
          ) : (
            <>
              Sei al <strong>{myPlace}° posto</strong> con {me.points} punti
              {top[0] && ` · ${top[0].points - me.points} dal primo`}
            </>
          )}
        </p>
      )}
    </>
  )
}
