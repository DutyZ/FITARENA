// Indici dei 33 punti di MediaPipe Pose (solo quelli che ci servono).
// https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker
export const LM = {
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
} as const

/** Linee dello scheletro da disegnare (solo corpo, senza i dettagli del viso). */
export const BODY_CONNECTIONS: readonly (readonly [number, number])[] = [
  [11, 12], // spalle
  [11, 13], [13, 15], // braccio sinistro
  [12, 14], [14, 16], // braccio destro
  [11, 23], [12, 24], [23, 24], // busto
  [23, 25], [25, 27], // gamba sinistra
  [24, 26], [26, 28], // gamba destra
  [27, 29], [29, 31], [27, 31], // piede sinistro
  [28, 30], [30, 32], [28, 32], // piede destro
]

/** Punti da disegnare: naso + tutto il corpo (11..32, esclusi i dettagli delle mani). */
export const BODY_POINTS: readonly number[] = [
  0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32,
]
