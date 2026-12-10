// Alimenti (valori medi per 100 g) e ricette della dieta. Per aggiungere un piatto basta una riga in RECIPES:
// calorie e macronutrienti si calcolano dagli ingredienti. Sono valori indicativi (tabelle nutrizionali medie).

export interface Food {
  label: string
  /** per 100 g */
  kcal: number
  protein: number
  carbs: number
  fat: number
  /** carne o pesce: serve a riconoscere le ricette vegetariane */
  animal?: boolean
}

export const FOODS = {
  oats: { label: 'Fiocchi d’avena', kcal: 370, protein: 13, carbs: 60, fat: 7 },
  milk: { label: 'Latte parzialmente scremato', kcal: 46, protein: 3.3, carbs: 4.9, fat: 1.6 },
  greek: { label: 'Yogurt greco magro', kcal: 57, protein: 10, carbs: 4, fat: 0.2 },
  banana: { label: 'Banana', kcal: 89, protein: 1.1, carbs: 23, fat: 0.3 },
  apple: { label: 'Mela', kcal: 52, protein: 0.3, carbs: 14, fat: 0.2 },
  orange: { label: 'Arancia / spremuta', kcal: 47, protein: 0.9, carbs: 12, fat: 0.1 },
  berries: { label: 'Frutti di bosco', kcal: 43, protein: 1, carbs: 9, fat: 0.3 },
  bread: { label: 'Pane', kcal: 265, protein: 9, carbs: 49, fat: 3.2 },
  breadWhole: { label: 'Pane integrale', kcal: 247, protein: 13, carbs: 41, fat: 3.4 },
  rusks: { label: 'Fette biscottate', kcal: 410, protein: 11, carbs: 72, fat: 6 },
  crackers: { label: 'Crackers integrali', kcal: 420, protein: 10, carbs: 70, fat: 11 },
  riceCake: { label: 'Gallette di riso', kcal: 380, protein: 8, carbs: 80, fat: 3 },
  jam: { label: 'Marmellata', kcal: 250, protein: 0.4, carbs: 60, fat: 0.1 },
  honey: { label: 'Miele', kcal: 304, protein: 0.3, carbs: 82, fat: 0 },
  egg: { label: 'Uova', kcal: 143, protein: 12.6, carbs: 0.7, fat: 9.5 },
  hamCooked: { label: 'Prosciutto cotto', kcal: 145, protein: 20, carbs: 1, fat: 7, animal: true },
  bresaola: { label: 'Bresaola', kcal: 151, protein: 32, carbs: 0.5, fat: 2.6, animal: true },
  ricotta: { label: 'Ricotta', kcal: 146, protein: 11, carbs: 3.5, fat: 10.9 },
  mozzarella: { label: 'Mozzarella', kcal: 253, protein: 18, carbs: 0.7, fat: 19.5 },
  parmesan: { label: 'Parmigiano', kcal: 392, protein: 33, carbs: 0, fat: 28 },
  cottage: { label: 'Fiocchi di latte', kcal: 98, protein: 11, carbs: 3.4, fat: 4.3 },
  almonds: { label: 'Mandorle', kcal: 575, protein: 21, carbs: 22, fat: 49 },
  walnuts: { label: 'Noci', kcal: 654, protein: 15, carbs: 14, fat: 65 },
  peanutButter: { label: 'Burro di arachidi', kcal: 588, protein: 25, carbs: 20, fat: 50 },
  darkChoc: { label: 'Cioccolato fondente', kcal: 540, protein: 7, carbs: 46, fat: 35 },
  whey: { label: 'Proteine in polvere', kcal: 390, protein: 78, carbs: 8, fat: 6 },
  pasta: { label: 'Pasta (peso a crudo)', kcal: 352, protein: 12, carbs: 72, fat: 1.5 },
  pastaWhole: { label: 'Pasta integrale (a crudo)', kcal: 340, protein: 13, carbs: 65, fat: 2.5 },
  rice: { label: 'Riso (peso a crudo)', kcal: 350, protein: 7, carbs: 78, fat: 0.6 },
  potatoes: { label: 'Patate', kcal: 77, protein: 2, carbs: 17, fat: 0.1 },
  chicken: { label: 'Petto di pollo', kcal: 110, protein: 23, carbs: 0, fat: 1.2, animal: true },
  turkey: { label: 'Fesa di tacchino', kcal: 107, protein: 24, carbs: 0, fat: 1, animal: true },
  beef: { label: 'Manzo magro', kcal: 145, protein: 21, carbs: 0, fat: 6, animal: true },
  salmon: { label: 'Salmone', kcal: 208, protein: 20, carbs: 0, fat: 13, animal: true },
  cod: { label: 'Merluzzo', kcal: 82, protein: 18, carbs: 0, fat: 0.7, animal: true },
  tuna: { label: 'Tonno al naturale', kcal: 110, protein: 25, carbs: 0, fat: 1, animal: true },
  shrimp: { label: 'Gamberi', kcal: 85, protein: 18, carbs: 0.5, fat: 1, animal: true },
  lentils: { label: 'Lenticchie (cotte)', kcal: 116, protein: 9, carbs: 20, fat: 0.4 },
  chickpeas: { label: 'Ceci (cotti)', kcal: 130, protein: 8, carbs: 20, fat: 2.5 },
  beans: { label: 'Fagioli (cotti)', kcal: 110, protein: 7, carbs: 19, fat: 0.5 },
  tofu: { label: 'Tofu', kcal: 76, protein: 8, carbs: 1.9, fat: 4.8 },
  hummus: { label: 'Hummus', kcal: 166, protein: 8, carbs: 14, fat: 10 },
  veg: { label: 'Verdure miste', kcal: 25, protein: 1.8, carbs: 4, fat: 0.3 },
  salad: { label: 'Insalata', kcal: 15, protein: 1.4, carbs: 2, fat: 0.2 },
  tomato: { label: 'Pomodori', kcal: 18, protein: 0.9, carbs: 3.9, fat: 0.2 },
  zucchini: { label: 'Zucchine', kcal: 17, protein: 1.2, carbs: 3, fat: 0.3 },
  spinach: { label: 'Spinaci', kcal: 23, protein: 2.9, carbs: 3.6, fat: 0.4 },
  passata: { label: 'Passata di pomodoro', kcal: 30, protein: 1.5, carbs: 5, fat: 0.2 },
  oil: { label: 'Olio extravergine', kcal: 884, protein: 0, carbs: 0, fat: 100 },
} as const satisfies Record<string, Food>

export type FoodId = keyof typeof FOODS

export type Slot = 'breakfast' | 'lunch' | 'snack' | 'dinner'

export const SLOTS: readonly Slot[] = ['breakfast', 'lunch', 'snack', 'dinner']

export const SLOT_LABEL: Record<Slot, string> = { breakfast: 'Colazione', lunch: 'Pranzo', snack: 'Spuntino', dinner: 'Cena' }

/** Quota delle calorie del giorno per ogni pasto. */
export const SLOT_SHARE: Record<Slot, number> = { breakfast: 0.25, lunch: 0.35, snack: 0.1, dinner: 0.3 }

export interface Recipe {
  id: string
  slot: Slot
  name: string
  /** [alimento, grammi] */
  ingredients: readonly (readonly [FoodId, number])[]
}

const r = (id: string, slot: Slot, name: string, ingredients: Recipe['ingredients']): Recipe => ({ id, slot, name, ingredients })

export const RECIPES: readonly Recipe[] = [
  // ───── Colazione ─────
  r('oat_porridge', 'breakfast', 'Porridge d’avena con frutti di bosco', [['oats', 50], ['milk', 150], ['berries', 80], ['honey', 10]]),
  r('egg_toast', 'breakfast', 'Toast integrale con uova strapazzate', [['breadWhole', 60], ['egg', 120], ['oil', 5]]),
  r('greek_banana', 'breakfast', 'Yogurt greco, banana e mandorle', [['greek', 200], ['banana', 100], ['almonds', 20], ['honey', 10]]),
  r('rusks_ricotta', 'breakfast', 'Fette biscottate con ricotta e marmellata', [['rusks', 40], ['ricotta', 80], ['jam', 30]]),
  r('milk_oats_apple', 'breakfast', 'Latte con fiocchi d’avena e una mela', [['milk', 250], ['oats', 40], ['apple', 150]]),
  r('ham_bread_juice', 'breakfast', 'Pane integrale con prosciutto cotto e spremuta', [['breadWhole', 70], ['hamCooked', 40], ['orange', 200]]),
  r('pb_toast', 'breakfast', 'Toast con burro di arachidi e banana', [['breadWhole', 60], ['peanutButter', 20], ['banana', 100]]),
  r('cottage_fruit', 'breakfast', 'Fiocchi di latte, mela e noci', [['cottage', 150], ['berries', 100], ['apple', 100], ['walnuts', 15]]),
  r('spinach_omelette', 'breakfast', 'Omelette agli spinaci con pane', [['egg', 120], ['spinach', 80], ['breadWhole', 50], ['oil', 5]]),
  r('protein_shake', 'breakfast', 'Frullato di latte, banana, avena e proteine', [['milk', 250], ['banana', 120], ['whey', 25], ['oats', 20]]),

  // ───── Pranzo ─────
  r('pasta_tomato', 'lunch', 'Pasta al pomodoro con parmigiano', [['pasta', 80], ['passata', 150], ['oil', 10], ['parmesan', 15]]),
  r('pasta_tuna', 'lunch', 'Pasta con tonno e pomodorini', [['pasta', 80], ['tuna', 80], ['tomato', 150], ['oil', 10]]),
  r('rice_chicken', 'lunch', 'Riso con pollo e verdure', [['rice', 80], ['chicken', 120], ['veg', 150], ['oil', 10]]),
  r('pasta_lentils', 'lunch', 'Pasta integrale e lenticchie', [['pastaWhole', 60], ['lentils', 200], ['veg', 100], ['oil', 10]]),
  r('chicken_potatoes', 'lunch', 'Pollo al forno con patate e insalata', [['chicken', 150], ['potatoes', 250], ['salad', 100], ['oil', 10]]),
  r('rice_beans', 'lunch', 'Riso e fagioli con zucchine', [['rice', 70], ['beans', 150], ['zucchini', 150], ['oil', 10]]),
  r('bresaola_sandwich', 'lunch', 'Panino con bresaola, mozzarella e insalata', [['bread', 100], ['bresaola', 60], ['mozzarella', 40], ['salad', 50], ['oil', 5]]),
  r('chickpea_tuna', 'lunch', 'Insalatona di ceci e tonno con pane', [['chickpeas', 150], ['tuna', 70], ['tomato', 100], ['salad', 80], ['breadWhole', 50], ['oil', 10]]),
  r('pasta_zucchini', 'lunch', 'Pasta con zucchine e ricotta', [['pasta', 80], ['zucchini', 200], ['ricotta', 60], ['oil', 8]]),
  r('salmon_rice', 'lunch', 'Salmone con riso e spinaci', [['salmon', 130], ['rice', 70], ['spinach', 150], ['oil', 5]]),
  r('tofu_rice', 'lunch', 'Tofu saltato con riso e verdure', [['tofu', 150], ['rice', 80], ['veg', 150], ['oil', 10]]),
  r('rice_salad_egg', 'lunch', 'Insalata di riso con uova e verdure', [['rice', 80], ['egg', 120], ['veg', 150], ['oil', 10]]),
  r('potato_frittata', 'lunch', 'Frittata di patate e zucchine', [['egg', 180], ['potatoes', 200], ['zucchini', 100], ['oil', 8]]),

  // ───── Spuntino ─────
  r('greek_apple', 'snack', 'Yogurt greco e mela', [['greek', 150], ['apple', 100]]),
  r('apple_almonds', 'snack', 'Mela e mandorle', [['apple', 150], ['almonds', 15]]),
  r('ricecakes_pb', 'snack', 'Gallette di riso con burro di arachidi', [['riceCake', 20], ['peanutButter', 15]]),
  r('bread_ricotta_honey', 'snack', 'Pane con ricotta e miele', [['breadWhole', 30], ['ricotta', 40], ['honey', 5]]),
  r('crackers_bresaola', 'snack', 'Crackers e bresaola', [['crackers', 25], ['bresaola', 30]]),
  r('banana_choc', 'snack', 'Banana e cioccolato fondente', [['banana', 100], ['darkChoc', 15]]),
  r('milk_whey', 'snack', 'Shake di latte e proteine', [['milk', 200], ['whey', 20]]),
  r('hummus_veg', 'snack', 'Verdure crude con hummus e crackers', [['hummus', 50], ['veg', 150], ['crackers', 10]]),
  r('walnuts_orange', 'snack', 'Noci e un’arancia', [['walnuts', 15], ['orange', 150]]),
  r('cottage_tomato', 'snack', 'Fiocchi di latte con pomodorini e pane', [['cottage', 120], ['tomato', 100], ['breadWhole', 20]]),

  // ───── Cena ─────
  r('chicken_veg', 'dinner', 'Pollo alla piastra con verdure e pane', [['chicken', 180], ['veg', 250], ['breadWhole', 60], ['oil', 10]]),
  r('salmon_potatoes', 'dinner', 'Salmone con patate e insalata', [['salmon', 140], ['potatoes', 200], ['salad', 100], ['oil', 5]]),
  r('cod_veg', 'dinner', 'Merluzzo con verdure e pane', [['cod', 200], ['veg', 250], ['bread', 70], ['oil', 10]]),
  r('veg_frittata', 'dinner', 'Frittata con zucchine e pane', [['egg', 180], ['zucchini', 200], ['breadWhole', 60], ['oil', 8]]),
  r('legume_soup', 'dinner', 'Zuppa di lenticchie e verdure con pane', [['lentils', 150], ['veg', 200], ['breadWhole', 60], ['oil', 10]]),
  r('beef_salad', 'dinner', 'Manzo magro con insalata e patate', [['beef', 150], ['salad', 120], ['potatoes', 200], ['oil', 8]]),
  r('shrimp_pasta', 'dinner', 'Pasta con gamberi e zucchine', [['pasta', 70], ['shrimp', 150], ['zucchini', 150], ['oil', 10]]),
  r('tuna_egg_salad', 'dinner', 'Insalatona con tonno, uova e pane', [['tuna', 100], ['egg', 60], ['salad', 150], ['tomato', 100], ['breadWhole', 60], ['oil', 10]]),
  r('tofu_veg_rice', 'dinner', 'Tofu e verdure con riso', [['tofu', 150], ['veg', 200], ['rice', 60], ['oil', 10]]),
  r('turkey_potatoes', 'dinner', 'Tacchino con spinaci e patate', [['turkey', 180], ['spinach', 200], ['potatoes', 200], ['oil', 8]]),
  r('caprese', 'dinner', 'Caprese con pane', [['mozzarella', 100], ['tomato', 200], ['bread', 70], ['oil', 8]]),
  r('chickpea_spinach', 'dinner', 'Ceci e spinaci con pane', [['chickpeas', 200], ['spinach', 200], ['breadWhole', 60], ['oil', 10]]),
  r('ricotta_veg', 'dinner', 'Ricotta, verdure e pane', [['ricotta', 120], ['veg', 250], ['breadWhole', 70], ['oil', 5]]),
]

export const isVegetarian = (recipe: Recipe): boolean => recipe.ingredients.every(([food]) => !('animal' in FOODS[food]))
