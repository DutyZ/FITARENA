// La dieta del giorno: dalle calorie del piano, un menu per colazione, pranzo, spuntino e cena.
// Funzioni pure e testate. Le porzioni si adattano da sole per arrivare alle calorie giuste.
import type { Direction } from './body.ts'
import { FOODS, isVegetarian, RECIPES, SLOT_SHARE, SLOTS, type Recipe, type Slot } from './foods.ts'

export interface DietIngredient {
  name: string
  grams: number
  kcal: number
}

export interface DietItem {
  recipeId: string
  slot: Slot
  name: string
  /** Moltiplicatore della porzione base (1 = ricetta originale). */
  scale: number
  kcal: number
  protein: number
  carbs: number
  fat: number
  ingredients: DietIngredient[]
}

export interface DietDay {
  target: number
  items: DietItem[]
  kcal: number
  protein: number
  carbs: number
  fat: number
}

export interface DietOptions {
  vegetarian?: boolean
  direction?: Direction
}

export const MIN_SCALE = 0.6
export const MAX_SCALE = 2
const STEP = 0.05

const round1 = (n: number) => Math.round(n * 10) / 10

/** La ricetta con la porzione moltiplicata per `scale` (grammi arrotondati a 5). */
export function itemAt(recipe: Recipe, scale: number): DietItem {
  const ingredients: DietIngredient[] = []
  let kcal = 0
  let protein = 0
  let carbs = 0
  let fat = 0
  for (const [id, base] of recipe.ingredients) {
    const food = FOODS[id]
    const grams = Math.max(5, Math.round((base * scale) / 5) * 5)
    const k = (grams * food.kcal) / 100
    kcal += k
    protein += (grams * food.protein) / 100
    carbs += (grams * food.carbs) / 100
    fat += (grams * food.fat) / 100
    ingredients.push({ name: food.label, grams, kcal: Math.round(k) })
  }
  return { recipeId: recipe.id, slot: recipe.slot, name: recipe.name, scale, kcal: Math.round(kcal), protein: round1(protein), carbs: round1(carbs), fat: round1(fat), ingredients }
}

/** La porzione che più si avvicina alle calorie volute (entro i limiti). */
export function fitToKcal(recipe: Recipe, targetKcal: number): DietItem {
  const base = itemAt(recipe, 1).kcal
  const ideal = Math.min(MAX_SCALE, Math.max(MIN_SCALE, targetKcal / base))
  let best = itemAt(recipe, Math.round(ideal / STEP) * STEP)
  // l'arrotondamento dei grammi sposta un po' le calorie: provo anche i passi vicini
  for (const d of [-2, -1, 1, 2]) {
    const s = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(ideal / STEP) * STEP + d * STEP))
    const candidate = itemAt(recipe, round2(s))
    if (Math.abs(candidate.kcal - targetKcal) < Math.abs(best.kcal - targetKcal)) best = candidate
  }
  return { ...best, scale: round2(best.scale) }
}

const round2 = (n: number) => Math.round(n * 100) / 100

function pool(slot: Slot, opts: DietOptions): Recipe[] {
  return RECIPES.filter((r) => r.slot === slot && (!opts.vegetarian || isVegetarian(r)))
}

/** Le ricette di un pasto, dalla più adatta alle calorie volute (con porzione già adattata). */
export function rankRecipes(slot: Slot, targetKcal: number, opts: DietOptions = {}, exclude: ReadonlySet<string> = new Set()): DietItem[] {
  const protein = opts.direction === 'gain' ? 1.5 : 0 // chi mette massa preferisce piatti con più proteine
  return pool(slot, opts)
    .filter((r) => !exclude.has(r.id))
    .map((r) => fitToKcal(r, targetKcal))
    .map((item) => ({ item, score: Math.abs(item.kcal - targetKcal) + 80 * Math.abs(item.scale - 1) - protein * item.protein }))
    .sort((a, b) => a.score - b.score)
    .map((x) => x.item)
}

function summarize(target: number, items: DietItem[]): DietDay {
  const sum = (key: 'kcal' | 'protein' | 'carbs' | 'fat') => round1(items.reduce((t, i) => t + i[key], 0))
  return { target, items, kcal: Math.round(sum('kcal')), protein: sum('protein'), carbs: sum('carbs'), fat: sum('fat') }
}

/** Corregge le porzioni perché il totale del giorno torni (il più possibile) alle calorie del piano. */
function balance(target: number, items: DietItem[]): DietItem[] {
  const total = items.reduce((t, i) => t + i.kcal, 0)
  if (total === 0) return items
  const f = target / total
  return items.map((i) => fitToKcal(RECIPES.find((r) => r.id === i.recipeId)!, i.kcal * f))
}

/** Un giorno di dieta con le ricette scelte (`picks`: slot → id); gli altri pasti si scelgono da soli. */
export function buildDietDay(target: number, opts: DietOptions = {}, picks: Partial<Record<Slot, string>> = {}, rotate = 0): DietDay {
  const items = SLOTS.map((slot) => {
    const slotTarget = target * SLOT_SHARE[slot]
    const chosen = picks[slot] ? RECIPES.find((r) => r.id === picks[slot] && r.slot === slot) : undefined
    if (chosen) return fitToKcal(chosen, slotTarget)
    const ranked = rankRecipes(slot, slotTarget, opts)
    return ranked[rotate % Math.min(3, ranked.length)] ?? ranked[0]
  })
  return summarize(target, balance(target, items))
}

/** La settimana (lun-dom): ogni pasto cambia da un giorno all'altro, finché le ricette bastano. `seed` cambia il giro. */
export function buildDietWeek(target: number, opts: DietOptions = {}, seed = 0): DietDay[] {
  const used: Record<Slot, Set<string>> = { breakfast: new Set(), lunch: new Set(), snack: new Set(), dinner: new Set() }
  const days: DietDay[] = []
  for (let d = 0; d < 7; d++) {
    const items = SLOTS.map((slot) => {
      const slotTarget = target * SLOT_SHARE[slot]
      let ranked = rankRecipes(slot, slotTarget, opts, used[slot])
      if (ranked.length === 0) {
        used[slot].clear() // ricette finite: si ricomincia
        ranked = rankRecipes(slot, slotTarget, opts)
      }
      const pick = ranked[(d + seed) % Math.min(3, ranked.length)]
      used[slot].add(pick.recipeId)
      return pick
    })
    days.push(summarize(target, balance(target, items)))
  }
  return days
}

/** Tutte le alternative per un pasto (per "scegli tu"), dalla più vicina alle calorie del pasto. */
export function alternativesFor(slot: Slot, dayTarget: number, opts: DietOptions = {}): DietItem[] {
  return rankRecipes(slot, dayTarget * SLOT_SHARE[slot], opts)
}

/** Obiettivo proteico indicativo (g/giorno): 1,6 g per kg (1,8 per chi mette massa). */
export function proteinGoal(weightKg: number, direction: Direction): number {
  return Math.round(weightKg * (direction === 'gain' ? 1.8 : 1.6))
}
