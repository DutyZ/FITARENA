// Calcoli sul corpo: fabbisogno calorico, obiettivo e tempo per raggiungerlo (sgarri compresi).
// Funzioni pure, senza React né rete: sono tutte coperte da test. Sono stime orientative, NON consigli medici.

export type Sex = 'male' | 'female'
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active'
export type FitnessLevel = 'beginner' | 'intermediate' | 'advanced'
export type Pace = 'gentle' | 'normal' | 'fast'

export interface BodyProfile {
  sex: Sex
  /** Età in anni (nel database si salva l'anno di nascita, così non invecchia). */
  age: number
  heightCm: number
  weightKg: number
  targetWeightKg: number
  /** Stile di vita fuori dagli allenamenti (lavoro, spostamenti). */
  activity: Activity
  level: FitnessLevel
  /** Giorni di allenamento a settimana. */
  workoutDays: number
  /** Quanti esercizi in ogni allenamento (anche chi comincia può sceglierne di più). */
  exercisesPerSession: number
  pace: Pace
  /** Pasti "fuori dieta" a settimana. */
  cheatMealsPerWeek: number
  /** Calorie IN PIÙ di un pasto normale per ogni sgarro. */
  cheatExtraKcal: number
}

// ───────────── Costanti (tutte modificabili qui) ─────────────

/** Calorie in un kg di peso corporeo (regola classica, approssimata). */
export const KCAL_PER_KG = 7700

export const ACTIVITY_FACTOR: Record<Activity, number> = {
  sedentary: 1.2, // scrivania, poco movimento
  light: 1.375, // in piedi/cammini ogni tanto
  moderate: 1.55, // lavoro in movimento
  active: 1.725, // lavoro fisico
}

/** Chili a settimana: perdere è più lento e prudente che prendere massa. */
export const PACE_KG_WEEK: Record<'lose' | 'gain', Record<Pace, number>> = {
  lose: { gentle: 0.25, normal: 0.5, fast: 0.75 },
  gain: { gentle: 0.15, normal: 0.25, fast: 0.35 },
}

/**
 * Massa "pulita": oltre circa 0,35 kg a settimana in più, il surplus finisce soprattutto in grasso.
 * Serve a giudicare gli sgarri di chi vuole mettere muscoli.
 */
export const LEAN_GAIN_MAX_KG_WEEK = 0.35

/** Sotto queste calorie al giorno non si scende mai. */
export const MIN_KCAL: Record<Sex, number> = { male: 1500, female: 1200 }
/** Il deficit non supera il 25% del fabbisogno né questo valore. */
export const MAX_DEFICIT_KCAL = 1000
export const MAX_DEFICIT_SHARE = 0.25
export const MAX_SURPLUS_KCAL = 400

export const LIMITS = {
  age: { min: 14, max: 90 },
  heightCm: { min: 120, max: 230 },
  weightKg: { min: 35, max: 250 },
  workoutDays: { min: 1, max: 6 },
  exercisesPerSession: { min: 3, max: 6 },
  cheatMeals: { min: 0, max: 7 },
  cheatExtraKcal: { min: 100, max: 2000 },
  /** Sotto questo indice di massa corporea non si imposta un obiettivo. */
  minTargetBmi: 18.5,
  /** Oltre questa età/sotto questa età l'obiettivo di peso è solo di mantenimento. */
  adultAge: 18,
} as const

export const DEFAULT_CHEAT_EXTRA_KCAL = 600

export const bmi = (weightKg: number, heightCm: number) => weightKg / (heightCm / 100) ** 2

/** Peso minimo "sano" (BMI 18,5) per quell'altezza. */
export const minHealthyWeightKg = (heightCm: number) => Math.ceil(LIMITS.minTargetBmi * (heightCm / 100) ** 2 * 10) / 10

// ───────────── Controllo dei dati inseriti ─────────────

export type ProfileErrors = Partial<Record<keyof BodyProfile, string>>

const inRange = (v: number, r: { min: number; max: number }) => Number.isFinite(v) && v >= r.min && v <= r.max

export function validateBodyProfile(p: BodyProfile): ProfileErrors {
  const e: ProfileErrors = {}
  if (p.sex !== 'male' && p.sex !== 'female') e.sex = 'Scegli un’opzione.'
  if (!Number.isInteger(p.age) || !inRange(p.age, LIMITS.age)) e.age = `Età tra ${LIMITS.age.min} e ${LIMITS.age.max} anni.`
  if (!inRange(p.heightCm, LIMITS.heightCm)) e.heightCm = `Altezza tra ${LIMITS.heightCm.min} e ${LIMITS.heightCm.max} cm.`
  if (!inRange(p.weightKg, LIMITS.weightKg)) e.weightKg = `Peso tra ${LIMITS.weightKg.min} e ${LIMITS.weightKg.max} kg.`
  if (!inRange(p.targetWeightKg, LIMITS.weightKg)) e.targetWeightKg = `Obiettivo tra ${LIMITS.weightKg.min} e ${LIMITS.weightKg.max} kg.`
  if (!Number.isInteger(p.workoutDays) || !inRange(p.workoutDays, LIMITS.workoutDays)) {
    e.workoutDays = `Da ${LIMITS.workoutDays.min} a ${LIMITS.workoutDays.max} giorni a settimana.`
  }
  if (!Number.isInteger(p.exercisesPerSession) || !inRange(p.exercisesPerSession, LIMITS.exercisesPerSession)) {
    e.exercisesPerSession = `Da ${LIMITS.exercisesPerSession.min} a ${LIMITS.exercisesPerSession.max} esercizi.`
  }
  if (!Number.isInteger(p.cheatMealsPerWeek) || !inRange(p.cheatMealsPerWeek, LIMITS.cheatMeals)) {
    e.cheatMealsPerWeek = `Da ${LIMITS.cheatMeals.min} a ${LIMITS.cheatMeals.max} a settimana.`
  }
  if (!inRange(p.cheatExtraKcal, LIMITS.cheatExtraKcal)) {
    e.cheatExtraKcal = `Tra ${LIMITS.cheatExtraKcal.min} e ${LIMITS.cheatExtraKcal.max} kcal.`
  }
  if (!(p.activity in ACTIVITY_FACTOR)) e.activity = 'Scegli un’opzione.'
  if (!(p.pace in PACE_KG_WEEK.lose)) e.pace = 'Scegli un’opzione.'
  if (!['beginner', 'intermediate', 'advanced'].includes(p.level)) e.level = 'Scegli un’opzione.'

  // Obiettivo troppo basso: indice di massa corporea sotto la soglia di salute
  if (!e.heightCm && !e.targetWeightKg && bmi(p.targetWeightKg, p.heightCm) < LIMITS.minTargetBmi && p.targetWeightKg < p.weightKg) {
    e.targetWeightKg = `Troppo basso per la tua altezza: il minimo sano è circa ${minHealthyWeightKg(p.heightCm)} kg.`
  }
  return e
}

// ───────────── Calorie ─────────────

/** Metabolismo basale (formula di Mifflin-St Jeor), kcal/giorno. */
export function bmr(p: Pick<BodyProfile, 'sex' | 'age' | 'heightCm'> & { weightKg: number }): number {
  return 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161)
}

/** Fabbisogno per mantenere il peso, kcal/giorno. */
export const maintenanceKcal = (p: Pick<BodyProfile, 'sex' | 'age' | 'heightCm' | 'activity'> & { weightKg: number }) =>
  bmr(p) * ACTIVITY_FACTOR[p.activity]

export type Direction = 'lose' | 'gain' | 'maintain'

/** Sotto mezzo chilo di differenza si considera "mantenimento". */
export function directionOf(p: Pick<BodyProfile, 'weightKg' | 'targetWeightKg' | 'age'>): Direction {
  if (p.age < LIMITS.adultAge) return 'maintain' // minorenni: niente diete, solo mantenimento
  const diff = p.targetWeightKg - p.weightKg
  if (Math.abs(diff) < 0.5) return 'maintain'
  return diff < 0 ? 'lose' : 'gain'
}

export interface Eta {
  /** Settimane per arrivare all'obiettivo. */
  weeks: number
  /** Data stimata. */
  date: Date
}

export interface CheatScenario {
  meals: number
  /** null = con questa dieta non si arriva all'obiettivo. */
  eta: Eta | null
  /** Calorie dei giorni "normali" per restare sul ritmo con questi sgarri. */
  normalDayKcal: number
  /** false se per restare sul ritmo si scenderebbe troppo (minimo di sicurezza; per la massa: sotto il mantenimento). */
  feasible: boolean
  /** Surplus (o deficit se negativo) della settimana se gli sgarri si mangiano IN PIÙ, in kcal. */
  weeklyBalanceIfExtra: number
}

export interface NutritionPlan {
  direction: Direction
  bmr: number
  maintenance: number
  /** Calorie al giorno consigliate (media, senza sgarri). */
  dailyKcal: number
  /** Differenza rispetto al mantenimento: negativa = deficit. */
  dailyDelta: number
  /** Chili a settimana effettivi (con segno positivo, al netto dei limiti di sicurezza). */
  kgPerWeek: number
  /** Budget della settimana: calorie giornaliere × 7. */
  weeklyKcal: number
  /**
   * Tempo all'obiettivo con gli sgarri impostati.
   * Dimagrire: gli sgarri sono calorie in più, quindi allungano i tempi.
   * Massa: gli sgarri NON accorciano i tempi (sono calorie grasse): vanno "spesi" dentro il budget settimanale.
   */
  eta: Eta | null
  /** 'extra' = gli sgarri si sommano alle calorie del piano; 'budgeted' = rientrano nel budget (massa). */
  cheatsMode: 'extra' | 'budgeted'
  /** Massa: limite di surplus settimanale oltre il quale l'eccesso diventa soprattutto grasso, in kcal. */
  leanSurplusCapWeek: number | null
  /** Massa: gli sgarri impostati, mangiati in più, superano il limite? */
  cheatsOverLeanCap: boolean
  /** Tempo all'obiettivo senza sgarri. */
  etaNoCheats: Eta | null
  /** Quante calorie al giorno servono per non allungare i tempi nonostante gli sgarri. */
  compensatedKcal: number
  /** false se per compensare si scenderebbe sotto il minimo di sicurezza. */
  compensationPossible: boolean
  /** ETA con 0, 1, 2, 3, 4 sgarri a settimana. */
  scenarios: CheatScenario[]
  warnings: string[]
}

const MAX_WEEKS = 260 // 5 anni: oltre non ha senso promettere una data

/** Simula settimana per settimana (il fabbisogno cala/cresce col peso). null = non si arriva mai. */
export function weeksToGoal(p: BodyProfile, dailyKcal: number, cheats: number): Eta | null {
  const direction = directionOf(p)
  if (direction === 'maintain') return { weeks: 0, date: new Date() }
  let weight = p.weightKg
  const weeklyIn = dailyKcal * 7 + cheats * p.cheatExtraKcal
  for (let week = 1; week <= MAX_WEEKS; week++) {
    const out = maintenanceKcal({ ...p, weightKg: weight }) * 7
    const net = weeklyIn - out
    // Direzione sbagliata o troppo lenta (<20 g a settimana): non ci arrivi
    if (direction === 'lose' ? net > -(KCAL_PER_KG * 0.02) : net < KCAL_PER_KG * 0.02) return null
    const next = weight + net / KCAL_PER_KG
    const done = direction === 'lose' ? next <= p.targetWeightKg : next >= p.targetWeightKg
    if (done) {
      // Frazione dell'ultima settimana (interpolazione lineare)
      const fraction = (weight - p.targetWeightKg) / (weight - next)
      const weeks = week - 1 + Math.min(1, Math.max(0, fraction))
      return { weeks, date: new Date(Date.now() + weeks * 7 * 86_400_000) }
    }
    weight = next
  }
  return null
}

export function computeNutrition(p: BodyProfile): NutritionPlan {
  const warnings: string[] = []
  const direction = directionOf(p)
  const base = bmr(p)
  const maintenance = maintenanceKcal(p)

  let delta = 0
  if (direction === 'lose') {
    const wanted = (PACE_KG_WEEK.lose[p.pace] * KCAL_PER_KG) / 7
    const cap = Math.min(maintenance * MAX_DEFICIT_SHARE, MAX_DEFICIT_KCAL)
    delta = -Math.min(wanted, cap)
    if (wanted > cap) warnings.push('Ho rallentato il ritmo: un deficit più grande non sarebbe sicuro.')
    const floor = MIN_KCAL[p.sex]
    if (maintenance + delta < floor) {
      delta = -Math.max(0, maintenance - floor)
      warnings.push(`Non scendo sotto ${floor} kcal al giorno: il ritmo è limitato dal minimo di sicurezza.`)
    }
  } else if (direction === 'gain') {
    delta = Math.min((PACE_KG_WEEK.gain[p.pace] * KCAL_PER_KG) / 7, MAX_SURPLUS_KCAL)
  } else if (p.age < LIMITS.adultAge) {
    warnings.push('Sotto i 18 anni l’app non propone diete per cambiare peso: ti mostro solo il fabbisogno per mantenerlo. Per un obiettivo di peso parlane con un medico.')
  }

  const dailyKcal = Math.round(maintenance + delta)
  const etaNoCheats = weeksToGoal(p, dailyKcal, 0)
  const floor = MIN_KCAL[p.sex]
  const leanCap = direction === 'gain' ? LEAN_GAIN_MAX_KG_WEEK * KCAL_PER_KG : null
  const cheatsMode: NutritionPlan['cheatsMode'] = direction === 'gain' ? 'budgeted' : 'extra'

  /** Per ogni numero di sgarri: tempo, calorie dei giorni normali e se il piano regge. */
  const scenario = (meals: number): CheatScenario => {
    const extraPerDay = (meals * p.cheatExtraKcal) / 7
    const ideal = dailyKcal - extraPerDay
    return {
      meals,
      // Massa: gli sgarri non accorciano i tempi (sono calorie grasse): si "spendono" dentro il budget
      eta: direction === 'gain' ? etaNoCheats : weeksToGoal(p, dailyKcal, meals),
      normalDayKcal: Math.round(direction === 'gain' ? ideal : Math.max(ideal, floor)),
      // Massa: i giorni normali non devono scendere sotto il mantenimento, o il surplus sparisce
      feasible: direction === 'gain' ? ideal >= maintenance : ideal >= floor,
      weeklyBalanceIfExtra: Math.round(7 * (dailyKcal - maintenance) + meals * p.cheatExtraKcal),
    }
  }
  const scenarios = [0, 1, 2, 3, 4].map(scenario)
  const mine = scenario(p.cheatMealsPerWeek)
  const eta = mine.eta
  const cheatsOverLeanCap = leanCap !== null && p.cheatMealsPerWeek > 0 && mine.weeklyBalanceIfExtra > leanCap

  if (direction !== 'maintain' && !etaNoCheats) {
    warnings.push('Con questo ritmo non arrivi all’obiettivo: prova ad alzare il ritmo o a cambiare obiettivo.')
  } else if (direction === 'lose' && !eta) {
    warnings.push('Con questi sgarri non arrivi all’obiettivo: riducili o compensa con meno calorie negli altri giorni.')
  }
  if (direction === 'gain' && p.cheatMealsPerWeek > 0) {
    if (cheatsOverLeanCap) {
      warnings.push('Se mangi gli sgarri IN PIÙ delle calorie del piano, il surplus supera quello utile per i muscoli: l’eccesso diventa soprattutto grasso. Conta lo sgarro dentro il budget della settimana.')
    }
    if (!mine.feasible) warnings.push('Con tanti sgarri i giorni normali scenderebbero sotto il mantenimento: per mettere massa riduci gli sgarri.')
  }
  if (eta && eta.weeks > 104) warnings.push('Ci vuole più di un anno e mezzo: un obiettivo più vicino aiuta a restare motivati.')

  return {
    direction,
    bmr: Math.round(base),
    maintenance: Math.round(maintenance),
    dailyKcal,
    dailyDelta: Math.round(delta),
    kgPerWeek: Math.abs(delta * 7) / KCAL_PER_KG,
    weeklyKcal: dailyKcal * 7,
    eta,
    cheatsMode,
    leanSurplusCapWeek: leanCap === null ? null : Math.round(leanCap),
    cheatsOverLeanCap,
    etaNoCheats,
    compensatedKcal: mine.normalDayKcal,
    compensationPossible: mine.feasible,
    scenarios,
    warnings,
  }
}

/** "circa 12 settimane" / "circa 5 mesi" / "circa 1 anno e 2 mesi". */
export function formatWeeks(weeks: number): string {
  if (weeks < 1) return 'meno di una settimana'
  if (weeks < 9) return `circa ${Math.round(weeks)} ${Math.round(weeks) === 1 ? 'settimana' : 'settimane'}`
  const months = Math.round(weeks / 4.345)
  if (months < 12) return `circa ${months} mesi`
  const years = Math.floor(months / 12)
  const rest = months % 12
  const y = `${years} ${years === 1 ? 'anno' : 'anni'}`
  return rest === 0 ? `circa ${y}` : `circa ${y} e ${rest} ${rest === 1 ? 'mese' : 'mesi'}`
}
