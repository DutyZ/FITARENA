import type { SkeletonPlan } from './draw.ts'

/**
 * Per ogni esercizio, i soli punti da mostrare sul corpo (gli stessi che l'esercizio misura).
 * Si modifica qui: niente altro da toccare.
 */
export const SKELETONS: Record<string, SkeletonPlan> = {
  // di profilo: braccio (angolo del gomito) + linea spalla-anca-caviglia (corpo dritto)
  pushup: {
    sides: 'best',
    chains: [
      ['shoulder', 'elbow', 'wrist'],
      ['shoulder', 'hip', 'ankle'],
    ],
    dots: ['elbow', 'hip'],
  },
  // di fronte: le due gambe (angolo del ginocchio, ginocchia che si chiudono)
  squat: {
    sides: 'both',
    chains: [['hip', 'knee', 'ankle']],
    dots: ['knee'],
  },
  // di profilo: busto che si alza e gambe
  situp: {
    sides: 'best',
    chains: [['shoulder', 'hip', 'ankle']],
    dots: ['shoulder', 'hip'],
  },
  // di fronte o di fianco: le gambe (il ginocchio più piegato è quello che conta)
  lunge: {
    sides: 'both',
    chains: [['hip', 'knee', 'ankle']],
    dots: ['knee'],
  },
  // di profilo, sdraiato: spalla-anca-ginocchio (angolo dell'anca)
  bridge: {
    sides: 'best',
    chains: [['shoulder', 'hip', 'knee']],
    dots: ['hip'],
  },
  // di profilo: solo la linea del corpo
  plank: {
    sides: 'best',
    chains: [['shoulder', 'hip', 'ankle']],
    dots: ['hip'],
  },
}

/** Piano di riserva (un esercizio nuovo senza piano): tutta la linea del corpo, senza pallini. */
export const DEFAULT_SKELETON: SkeletonPlan = {
  sides: 'best',
  chains: [['shoulder', 'hip', 'ankle']],
  dots: ['hip'],
}
