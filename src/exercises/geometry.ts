/** Un punto 3D (o 2D con z = 0). I landmark di MediaPipe hanno già questa forma. */
export interface Point {
  x: number
  y: number
  z?: number
}

const RAD_TO_DEG = 180 / Math.PI

/**
 * Angolo in gradi (0-180) nel vertice `b`, formato dai segmenti b→a e b→c.
 * 180 = a, b, c su una linea retta; 90 = angolo retto.
 * Restituisce NaN se due punti coincidono (angolo indefinito).
 */
export function angleAt(a: Point, b: Point, c: Point): number {
  const v1 = [a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0)]
  const v2 = [c.x - b.x, c.y - b.y, (c.z ?? 0) - (b.z ?? 0)]
  const dot = v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]
  const norm = Math.hypot(v1[0], v1[1], v1[2]) * Math.hypot(v2[0], v2[1], v2[2])
  if (norm === 0) return NaN
  // il clamp evita NaN per errori di arrotondamento (es. 1.0000000002)
  return Math.acos(Math.max(-1, Math.min(1, dot / norm))) * RAD_TO_DEG
}

/**
 * Scostamento firmato del bacino dalla linea spalla→caviglia, nel piano dell'immagine.
 * Positivo = bacino PIÙ BASSO della linea (verso il pavimento → schiena inarcata);
 * negativo = bacino più alto (a "V" rovesciata). Si usa solo il segno: il lato di una
 * retta non cambia se si stirano gli assi, quindi non serve conoscere le proporzioni del video.
 * Con y dell'immagine che cresce verso il basso. NaN se spalla e caviglia sono sulla stessa verticale.
 */
export function hipSide(shoulder: Point, hip: Point, ankle: Point): number {
  const dx = ankle.x - shoulder.x
  if (Math.abs(dx) < 1e-6) return NaN
  const t = (hip.x - shoulder.x) / dx
  const lineY = shoulder.y + t * (ankle.y - shoulder.y)
  return hip.y - lineY
}

/** Distanza tra due punti (3D). */
export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0))
}

/** Inclinazione in gradi (0-90) del segmento a→b rispetto all'orizzontale (asse y = verticale). */
export function tiltFromHorizontal(a: Point, b: Point): number {
  const dy = Math.abs(b.y - a.y)
  const horizontal = Math.hypot(b.x - a.x, (b.z ?? 0) - (a.z ?? 0))
  return Math.atan2(dy, horizontal) * RAD_TO_DEG
}
