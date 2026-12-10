import { describe, expect, it } from 'vitest'
import { buildTimeline, type CoachItem, type Done } from './plan.ts'
import { amountRange, itemFromCatalog, itemFromPlan, loadOptions, saveOptions, starterItems, swapExercise, workoutsToSave } from './results.ts'
import { buildWorkoutPlan } from '../plan/workoutPlan.ts'

const memory = () => {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
}

const item = (over: Partial<CoachItem>): CoachItem => ({ exercise: 'pushup', label: 'Piegamenti', kind: 'reps', sets: 3, amount: 10, perSide: false, trackAs: 'pushup', ...over })

describe('cosa si salva', () => {
  it('ripetizioni e secondi per esercizio del gioco', () => {
    const items = [item({}), item({ exercise: 'plank', label: 'Plank', kind: 'hold', amount: 30, trackAs: 'plank' })]
    const done: Done[] = [
      { reps: 30, seconds: 90, sets: 3 },
      { reps: 0, seconds: 60, sets: 2 },
    ]
    expect(workoutsToSave(items, done)).toEqual([
      { exercise: 'pushup', validReps: 30, seconds: 90 },
      { exercise: 'plank', validReps: 0, seconds: 60 },
    ])
  })

  it('varianti dello stesso esercizio si sommano', () => {
    const items = [item({ exercise: 'wide_pushup' }), item({ exercise: 'diamond_pushup' })]
    const done: Done[] = [
      { reps: 20, seconds: 60, sets: 2 },
      { reps: 10, seconds: 30, sets: 1 },
    ]
    expect(workoutsToSave(items, done)).toEqual([{ exercise: 'pushup', validReps: 30, seconds: 90 }])
  })

  it('senza conteggio o non fatto: niente da salvare', () => {
    const items = [item({ trackAs: undefined, exercise: 'v_up' }), item({}), item({ exercise: 'plank', kind: 'hold', trackAs: 'plank' })]
    const done: Done[] = [
      { reps: 12, seconds: 36, sets: 1 },
      { reps: 0, seconds: 0, sets: 0 },
      { reps: 0, seconds: 0, sets: 0 },
    ]
    expect(workoutsToSave(items, done)).toEqual([])
  })

  it('se mi fermo a metà vale quello che ho fatto davvero', () => {
    const items = [item({})]
    const tl = buildTimeline(items)
    // dentro la 1ª serie: numeri a 1, 4, 7 s dopo il via
    const t = tl.segments.find((s) => s.kind === 'work')!.start + 8
    // (progressAt è provato a parte: qui basta che i numeri passino fino al salvataggio)
    expect(workoutsToSave(items, [{ reps: 3, seconds: 8, sets: 0 }])).toEqual([{ exercise: 'pushup', validReps: 3, seconds: 8 }])
    expect(t).toBeGreaterThan(0)
  })
})

describe('la lista degli esercizi', () => {
  it('dal catalogo: quantità del livello', () => {
    expect(itemFromCatalog('pushup', 'beginner')).toMatchObject({ kind: 'reps', amount: 6, sets: 3, trackAs: 'pushup' })
    expect(itemFromCatalog('plank', 'advanced')).toMatchObject({ kind: 'hold', amount: 75 })
    expect(itemFromCatalog('reverse_lunge')).toMatchObject({ perSide: true, trackAs: 'lunge' })
  })

  it('dalla scheda: stesse serie e quantità', () => {
    const plan = buildWorkoutPlan({ level: 'beginner', workoutDays: 3, exercisesPerSession: 4, weightKg: 70, targetWeightKg: 65, age: 30 })
    const day = plan.days[0]
    for (const it of day.items) {
      const c = itemFromPlan(it)
      expect(c.sets).toBe(it.sets)
      expect(c.amount).toBe(it.reps ?? it.seconds)
      expect(c.kind).toBe(it.reps !== undefined ? 'reps' : 'hold')
      expect(c.label).toBe(it.label)
    }
    // e la linea del tempo si costruisce senza problemi
    expect(buildTimeline(day.items.map(itemFromPlan)).total).toBeGreaterThan(60)
  })

  it('senza scheda: tre esercizi di base', () => {
    expect(starterItems().map((i) => i.exercise)).toEqual(['pushup', 'squat', 'plank'])
  })

  it('cambiando esercizio si tengono le serie e, nello stesso tipo, la quantità', () => {
    const base = item({ amount: 14, sets: 4 })
    expect(swapExercise(base, 'squat')).toMatchObject({ exercise: 'squat', sets: 4, amount: 14 })
    expect(swapExercise(base, 'plank')).toMatchObject({ exercise: 'plank', kind: 'hold', sets: 4 })
    expect(swapExercise(base, 'plank').amount).toBe(20)
  })

  it('limiti dei selettori', () => {
    expect(amountRange({ kind: 'reps' })).toEqual({ min: 1, max: 100, step: 1 })
    expect(amountRange({ kind: 'hold' }).step).toBe(5)
  })
})

describe('scelte ricordate', () => {
  it('salva e rilegge', () => {
    const store = memory()
    saveOptions({ tempo: 'slow', restSeconds: 60, positionSeconds: 15 }, store)
    expect(loadOptions(store)).toEqual({ tempo: 'slow', restSeconds: 60, positionSeconds: 15 })
  })

  it('dati rovinati o strani: valori di partenza', () => {
    const store = memory()
    expect(loadOptions(store)).toEqual({ tempo: 'normal', restSeconds: 30, positionSeconds: 10 })
    store.setItem('fitarena.coach-options', 'non json')
    expect(loadOptions(store)).toEqual({ tempo: 'normal', restSeconds: 30, positionSeconds: 10 })
    store.setItem('fitarena.coach-options', JSON.stringify({ tempo: 'turbo', restSeconds: 41, positionSeconds: 'x' }))
    expect(loadOptions(store)).toEqual({ tempo: 'normal', restSeconds: 45, positionSeconds: 10 })
  })
})
