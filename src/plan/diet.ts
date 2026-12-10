// La dieta del giorno: dalle calorie del piano, un menu per i pasti che scegli (da 1 a 4: colazione, pranzo,
// spuntino, cena). Funzioni pure e testate. Le porzioni si adattano da sole per arrivare alle calorie giuste;
// se un pasto è molto abbondante (es. un solo pasto al giorno) si compone con più piatti ("primo + secondo").
import type { Direction } from './body.ts'
import { FOODS, isVegetarian, RECIPES, SLOT_SHARE, SLOTS, type Recipe, type Slot } from './foods.ts'

export interface DietIngredient {
  name: string
  grams: number
  kcal: number
}

export interface DietItem {
  /** Il piatto principale del pasto. */
  recipeId: string
  /** Tutti i piatti del pasto (più d'uno se il pasto è abbondante). */
  recipeIds: string[]
  slot: Slot
  name: string
  /** Moltiplicatore della porzione base (1 = ricetta originale; con più piatti, la media). */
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
  /** Pasti da fare (default tutti e quattro). Almeno uno. */
  slots?: readonly Slot[]
}

export const MIN_SCALE = 0.6
export const MAX_SCALE = 2
/** Oltre queste calorie per pasto si compone con più piatti. */
export const MAX_KCAL_PER_DISH = 900
const MAX_DISHES = 3
const STEP = 0.05

const round1 = (n: number) => Math.round(n * 10) / 10
const round2 = (n: number) => Math.round(n * 100) / 100
const recipeById = (id: string) => RECIPES.find((r) => r.id === id)

/** I pasti attivi, nell'ordine della giornata (se non ne è scelto nessuno, tutti). */
export function activeSlots(opts: DietOptions = {}): Slot[] {
  const chosen = SLOTS.filter((s) => opts.slots?.includes(s))
  return chosen.length > 0 ? chosen : [...SLOTS]
}

/** La quota del giorno di un pasto: le quote dei pasti scelti si "rinormalizzano" fino a fare il 100%. */
export function slotShare(slot: Slot, opts: DietOptions = {}): number {
  const active = activeSlots(opts)
  if (!active.includes(slot)) return 0
  return SLOT_SHARE[slot] / active.reduce((t, s) => t + SLOT_SHARE[s], 0)
}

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
  return {
    recipeId: recipe.id,
    recipeIds: [recipe.id],
    slot: recipe.slot,
    name: recipe.name,
    scale,
    kcal: Math.round(kcal),
    protein: round1(protein),
    carbs: round1(carbs),
    fat: round1(fat),
    ingredients,
  }
}

/** La porzione che più si avvicina alle calorie volute (entro i limiti). */
export function fitToKcal(recipe: Recipe, targetKcal: number): DietItem {
  const base = itemAt(recipe, 1).kcal
  const ideal = Math.min(MAX_SCALE, Math.max(MIN_SCALE, targetKcal / base))
  const center = Math.round(ideal / STEP) * STEP
  let best = itemAt(recipe, round2(center))
  // l'arrotondamento dei grammi sposta un po' le calorie: provo anche i passi vicini
  for (const d of [-2, -1, 1, 2]) {
    const candidate = itemAt(recipe, round2(Math.min(MAX_SCALE, Math.max(MIN_SCALE, center + d * STEP))))
    if (Math.abs(candidate.kcal - targetKcal) < Math.abs(best.kcal - targetKcal)) best = candidate
  }
  return { ...best, scale: round2(best.scale) }
}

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

/** Unisce più piatti in un solo pasto ("A + B"). */
function combine(slot: Slot, parts: DietItem[]): DietItem {
  if (parts.length === 1) return parts[0]
  const sum = (key: 'kcal' | 'protein' | 'carbs' | 'fat') => parts.reduce((t, p) => t + p[key], 0)
  return {
    recipeId: parts[0].recipeId,
    recipeIds: parts.map((p) => p.recipeId),
    slot,
    name: parts.map((p) => p.name).join(' + '),
    scale: round2(parts.reduce((t, p) => t + p.scale, 0) / parts.length),
    kcal: sum('kcal'),
    protein: round1(sum('protein')),
    carbs: round1(sum('carbs')),
    fat: round1(sum('fat')),
    ingredients: parts.flatMap((p) => p.ingredients),
  }
}

/** Quanti piatti servono per arrivare a queste calorie senza porzioni esagerate. */
export const dishesFor = (kcal: number) => Math.min(MAX_DISHES, Math.max(1, Math.ceil(kcal / MAX_KCAL_PER_DISH)))

/** Dopo il piatto principale, i piatti "di compagnia" per un pasto abbondante (un secondo, un altro menu...). */
function companions(slot: Slot, main: string, count: number, target: number, opts: DietOptions, rotate: number): string[] {
  // pranzo e cena si completano a vicenda (primo + secondo); colazione e spuntino con un altro piatto dello stesso tipo
  const from: Slot = slot === 'lunch' ? 'dinner' : slot === 'dinner' ? 'lunch' : slot
  const ranked = rankRecipes(from, target, opts, new Set([main]))
  const ids: string[] = []
  for (let i = 0; i < count && ranked.length > 0; i++) ids.push(ranked.splice((rotate + i) % Math.min(3, ranked.length), 1)[0].recipeId)
  return ids
}

/** Il pasto per le calorie volute: i piatti si scelgono (o si usano quelli indicati) e si adattano alle calorie. */
function buildMeal(slot: Slot, slotTarget: number, opts: DietOptions, ids: readonly string[] | null, rotate: number): DietItem {
  const dishes = dishesFor(slotTarget)
  const per = slotTarget / dishes
  let chosen = (ids ?? []).filter((id) => recipeById(id) !== undefined)
  if (chosen.length === 0) {
    const ranked = rankRecipes(slot, per, opts)
    chosen = [ranked[rotate % Math.min(3, ranked.length)].recipeId]
  }
  if (chosen.length < dishes) chosen = [...chosen, ...companions(slot, chosen[0], dishes - chosen.length, per, opts, rotate)]
  chosen = chosen.slice(0, dishes)
  return combine(slot, chosen.map((id) => fitToKcal(recipeById(id)!, slotTarget / chosen.length)))
}

/** Corregge le porzioni perché il totale del giorno torni (il più possibile) alle calorie del piano. */
function balance(target: number, items: DietItem[], opts: DietOptions): DietItem[] {
  const total = items.reduce((t, i) => t + i.kcal, 0)
  if (total === 0) return items
  const f = target / total
  return items.map((i) => buildMeal(i.slot, i.kcal * f, opts, i.recipeIds, 0))
}

/** Un giorno di dieta con le ricette scelte (`picks`: pasto → id del piatto principale); gli altri si scelgono da soli. */
export function buildDietDay(target: number, opts: DietOptions = {}, picks: Partial<Record<Slot, string>> = {}, rotate = 0): DietDay {
  const items = activeSlots(opts).map((slot) => {
    const main = picks[slot] && recipeById(picks[slot]!)?.slot === slot ? picks[slot]! : null
    return buildMeal(slot, target * slotShare(slot, opts), opts, main ? [main] : null, rotate)
  })
  return summarize(target, balance(target, items, opts))
}

/** La settimana (lun-dom): ogni pasto cambia da un giorno all'altro, finché le ricette bastano. `seed` cambia il giro. */
export function buildDietWeek(target: number, opts: DietOptions = {}, seed = 0): DietDay[] {
  const slots = activeSlots(opts)
  const used = Object.fromEntries(SLOTS.map((s) => [s, new Set<string>()])) as Record<Slot, Set<string>>
  const days: DietDay[] = []
  for (let d = 0; d < 7; d++) {
    const items = slots.map((slot) => {
      const slotTarget = target * slotShare(slot, opts)
      const per = slotTarget / dishesFor(slotTarget)
      let ranked = rankRecipes(slot, per, opts, used[slot])
      if (ranked.length === 0) {
        used[slot].clear() // ricette finite: si ricomincia
        ranked = rankRecipes(slot, per, opts)
      }
      const pick = ranked[(d + seed) % Math.min(3, ranked.length)]
      used[slot].add(pick.recipeId)
      return buildMeal(slot, slotTarget, opts, [pick.recipeId], d + seed)
    })
    days.push(summarize(target, balance(target, items, opts)))
  }
  return days
}

/** Tutte le alternative per un pasto (per "scegli tu"), dalla più vicina alle calorie del piatto. */
export function alternativesFor(slot: Slot, dayTarget: number, opts: DietOptions = {}): DietItem[] {
  const slotTarget = dayTarget * slotShare(slot, opts)
  return rankRecipes(slot, slotTarget / dishesFor(slotTarget), opts)
}

/** Obiettivo proteico indicativo (g/giorno): 1,6 g per kg (1,8 per chi mette massa). */
export function proteinGoal(weightKg: number, direction: Direction): number {
  return Math.round(weightKg * (direction === 'gain' ? 1.8 : 1.6))
}
