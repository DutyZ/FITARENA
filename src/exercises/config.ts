// ─────────────────────────────────────────────────────────────
// SOGLIE DEGLI ESERCIZI — l'unico file da toccare per regolare il riconoscimento.
// Tutti gli angoli sono in gradi. Dopo una modifica non serve altro: ricarica la pagina.
// ─────────────────────────────────────────────────────────────

// ───────────── Parti comuni ─────────────

/**
 * Soglie di un movimento "su → giù → su" misurato con un angolo che in alto è GRANDE e in basso
 * è PICCOLO (gomito, ginocchio, busto rispetto alla verticale). Ordine obbligatorio:
 *   depthMax  <  attemptBelow  <  downStart  <  upMin
 */
export interface CycleThresholds {
  /** IN ALTO: per chiudere la ripetizione l'angolo deve tornare almeno a questo valore.
   *  Sotto → scartata (es. "non hai esteso le braccia"). */
  upMin: number
  /** In alto, scendere sotto questo angolo fa iniziare una ripetizione. */
  downStart: number
  /** IN BASSO: l'angolo deve scendere almeno fino a questo valore.
   *  Sopra → scartata (es. "non sei sceso abbastanza"). */
  depthMax: number
  /** Discese che non arrivano nemmeno a questo angolo sono tremolii e vengono ignorate
   *  (non contano né come valide né come scartate). */
  attemptBelow: number
  /** Quanto deve cambiare l'angolo per considerare che il movimento ha invertito direzione. */
  turnDelta: number
  /** Durante la risalita, se l'angolo non migliora per questo tempo (ms) la ripetizione
   *  viene chiusa così com'è. */
  stallMs: number
  /** Miglioramento minimo (gradi) per dire che la risalita sta ancora avanzando. */
  stallEps: number
}

/** Riduzione del tremolio degli angoli. */
export interface SmoothingConfig {
  /** Costante di tempo (ms) del filtro: più alta = più stabile ma più in ritardo. 0 = spento. */
  tauMs: number
}

export interface TrackingConfig {
  /** Se la persona sparisce o i punti non sono affidabili per più di questo tempo (ms),
   *  la ripetizione in corso viene annullata. Buchi più brevi vengono ignorati. */
  lostToleranceMs: number
  /** Il lato del corpo in uso cambia solo se l'altro è più visibile di almeno questo margine (0-1). */
  sideSwitchMargin: number
}

// ───────────── Piegamenti ─────────────
// Telecamera di fianco. Angolo principale: gomito (spalla-gomito-polso), 180° = braccio dritto.

export interface PushupConfig {
  elbow: CycleThresholds
  /** Allineamento del corpo (spalla-anca-caviglia). Gradi di scostamento da una linea retta. */
  body: {
    /** Massimo scostamento con il bacino che CEDE verso il pavimento (schiena inarcata). */
    maxSagDeg: number
    /** Massimo scostamento con il bacino TROPPO ALTO (a "V" rovesciata). */
    maxPikeDeg: number
  }
  /** Quando considerare la persona "in posizione di piegamento". */
  position: {
    /** Inclinazione massima della linea spalla-caviglia rispetto all'orizzontale.
     *  Una persona in piedi (90°) non deve mai far contare ripetizioni. */
    maxTiltDeg: number
    /** Visibilità minima (0-1) dei punti usati (spalla, gomito, polso, anca, caviglia). */
    minVisibility: number
  }
  smoothing: SmoothingConfig
  tracking: TrackingConfig
}

export const PUSHUP_CONFIG: PushupConfig = {
  elbow: {
    upMin: 160, // braccia estese "quasi del tutto"
    downStart: 150,
    depthMax: 100, // gomito sotto i 90-100° in basso
    attemptBelow: 135,
    turnDelta: 15,
    stallMs: 800,
    stallEps: 1.5,
  },
  body: {
    maxSagDeg: 20,
    maxPikeDeg: 25,
  },
  position: {
    maxTiltDeg: 45,
    minVisibility: 0.5,
  },
  smoothing: {
    tauMs: 80,
  },
  tracking: {
    lostToleranceMs: 500,
    sideSwitchMargin: 0.15,
  },
}

// ───────────── Squat ─────────────
// Telecamera DAVANTI (o di fianco, ma allora le ginocchia non si possono controllare).
// Angolo principale: ginocchio (anca-ginocchio-caviglia), 180° = gamba dritta. Con due gambe
// visibili si usa la media delle due.

export interface SquatConfig {
  knee: CycleThresholds
  form: {
    /** Quanto possono stringersi le ginocchia rispetto ai piedi. Si misura come
     *  1 - (distanza tra le ginocchia / distanza tra le caviglie): 0 = ginocchia larghe come i piedi,
     *  0.25 = ginocchia più vicine del 25%. Sopra → scartata ("ginocchia che cedono verso l'interno"). */
    maxKneeIn: number
  }
  position: {
    /** Inclinazione minima della linea spalla-caviglia rispetto all'orizzontale: in piedi è ~90°,
     *  una persona sdraiata o carponi non deve far contare ripetizioni. */
    minBodyTiltDeg: number
    /** Con i piedi più vicini di così (metri, 3D) il controllo delle ginocchia non è affidabile
     *  (es. telecamera di fianco) e viene saltato. */
    minAnkleSpanM: number
    /** Visibilità minima (0-1) di spalla, anca, ginocchio e caviglia di una gamba. */
    minVisibility: number
  }
  smoothing: SmoothingConfig
  tracking: TrackingConfig
}

export const SQUAT_CONFIG: SquatConfig = {
  knee: {
    upMin: 160, // in piedi, gambe quasi dritte
    downStart: 150,
    depthMax: 100, // ginocchio a ~90-100° = cosce circa parallele al pavimento
    attemptBelow: 130,
    turnDelta: 15,
    stallMs: 1000,
    stallEps: 1.5,
  },
  form: {
    maxKneeIn: 0.25,
  },
  position: {
    minBodyTiltDeg: 55,
    minAnkleSpanM: 0.08,
    minVisibility: 0.5,
  },
  smoothing: {
    tauMs: 80,
  },
  tracking: {
    lostToleranceMs: 500,
    sideSwitchMargin: 0.15,
  },
}

// ───────────── Addominali (sit-up / crunch) ─────────────
// Telecamera di FIANCO, persona sdraiata. Si misura quanto il busto (linea anca → spalla) si
// solleva da terra: 0° = steso, 90° = seduto dritto. Qui le soglie sono espresse proprio in
// "gradi di sollevamento" (più intuitivo): il codice le converte da solo.
//
// Ordine obbligatorio:  restMax  <  startAbove  <  attemptAbove  <  liftMin

export interface SitupConfig {
  torso: {
    /** GIÙ: per chiudere la ripetizione il busto deve tornare sotto questo sollevamento.
     *  Sopra → scartata ("non sei tornato giù"). */
    restMax: number
    /** Sollevarsi oltre questo valore fa iniziare una ripetizione. */
    startAbove: number
    /** Movimenti che non superano nemmeno questo sollevamento sono tremolii e vengono ignorati. */
    attemptAbove: number
    /** SU: il busto deve arrivare ad almeno questo sollevamento per essere VALIDA.
     *  ~40° = crunch completo, 60-70° = sit-up completo. Sotto → "non ti sei sollevato abbastanza". */
    liftMin: number
    /** Quanto deve cambiare il sollevamento per considerare che il movimento ha invertito direzione. */
    turnDelta: number
    /** Se il busto resta fermo a metà strada per questo tempo (ms), la ripetizione viene chiusa. */
    stallMs: number
    /** Variazione minima (gradi) per dire che il movimento sta ancora avanzando. */
    stallEps: number
  }
  position: {
    /** Inclinazione massima della linea anca-caviglia rispetto all'orizzontale: sdraiato con i piedi
     *  a terra è ~0-30°, in piedi è ~90° e non deve contare. */
    maxLegTiltDeg: number
    /** Visibilità minima (0-1) di spalla, anca e caviglia. */
    minVisibility: number
  }
  smoothing: SmoothingConfig
  tracking: TrackingConfig
}

export const SITUP_CONFIG: SitupConfig = {
  torso: {
    restMax: 15,
    startAbove: 22,
    attemptAbove: 28,
    liftMin: 40,
    turnDelta: 12,
    stallMs: 1200,
    stallEps: 1.5,
  },
  position: {
    maxLegTiltDeg: 60,
    minVisibility: 0.5,
  },
  smoothing: {
    tauMs: 80,
  },
  tracking: {
    lostToleranceMs: 500,
    sideSwitchMargin: 0.15,
  },
}

// ───────────── Plank ─────────────
// Telecamera di FIANCO, corpo intero. Non conta ripetizioni ma SECONDI: il cronometro gira solo
// finché il corpo (spalla-anca-caviglia) resta in linea retta. Se il bacino cala o sale troppo
// il cronometro si ferma (e, se vuoi, perde qualche secondo).

export interface PlankConfig {
  body: {
    /** Massimo scostamento con il bacino che CALA verso il pavimento. Oltre → cronometro fermo. */
    maxSagDeg: number
    /** Massimo scostamento con il bacino TROPPO ALTO. Oltre → cronometro fermo. */
    maxPikeDeg: number
  }
  position: {
    /** Inclinazione massima della linea spalla-caviglia rispetto all'orizzontale. */
    maxTiltDeg: number
    /** Visibilità minima (0-1) di spalla, anca e caviglia. */
    minVisibility: number
  }
  timer: {
    /** Il corpo deve restare in linea per questo tempo (ms) prima che il cronometro parta.
     *  I secondi di questa attesa vengono comunque contati una volta partito. */
    startDelayMs: number
    /** Un errore di postura più breve di così (ms) viene tollerato: il cronometro non si ferma. */
    graceMs: number
    /** Secondi tolti dal totale a ogni cedimento (episodio di errore più lungo di graceMs).
     *  0 = nessuna penalità, il cronometro si limita a fermarsi. */
    penaltySec: number
    /** Tra due frame non si accreditano mai più di questi ms (evita di regalare i buchi nei dati). */
    maxFrameGapMs: number
  }
  smoothing: SmoothingConfig
  tracking: TrackingConfig
}

export const PLANK_CONFIG: PlankConfig = {
  body: {
    maxSagDeg: 15,
    maxPikeDeg: 20,
  },
  position: {
    maxTiltDeg: 45,
    minVisibility: 0.5,
  },
  timer: {
    startDelayMs: 1000,
    graceMs: 600,
    penaltySec: 0,
    maxFrameGapMs: 250,
  },
  smoothing: {
    tauMs: 80,
  },
  tracking: {
    lostToleranceMs: 500,
    sideSwitchMargin: 0.15,
  },
}

// ───────────── Affondi ─────────────
// Telecamera di FRONTE o di FIANCO, persona in piedi. Si misura il ginocchio più piegato (la gamba
// davanti): 180° = gamba tesa. Ogni discesa è una ripetizione, qualunque gamba sia davanti.

export interface LungeConfig {
  knee: CycleThresholds
  position: {
    /** Inclinazione minima della linea spalla-caviglia rispetto all'orizzontale (in piedi ~90°). */
    minBodyTiltDeg: number
    /** Visibilità minima (0-1) di spalla, anca, ginocchio e caviglia di una gamba. */
    minVisibility: number
  }
  smoothing: SmoothingConfig
  tracking: TrackingConfig
}

export const LUNGE_CONFIG: LungeConfig = {
  knee: {
    upMin: 160,
    downStart: 150,
    depthMax: 105, // ginocchio davanti a ~90-105°
    attemptBelow: 130,
    turnDelta: 15,
    stallMs: 1200,
    stallEps: 1.5,
  },
  position: {
    minBodyTiltDeg: 55,
    minVisibility: 0.5,
  },
  smoothing: {
    tauMs: 80,
  },
  tracking: {
    lostToleranceMs: 600,
    sideSwitchMargin: 0.15,
  },
}

// ───────────── Ponte glutei ─────────────
// Telecamera di FIANCO, persona sdraiata a pancia in su, ginocchia piegate, piedi a terra. Si misura
// l'angolo dell'anca (spalla-anca-ginocchio): ~120° a riposo, ~170-180° con il bacino sollevato.
// Come per gli addominali, le soglie sono espresse in gradi "intuitivi" (angolo dell'anca): il codice
// le converte da solo.
//
// Ordine obbligatorio:  restMax  <  startAbove  <  attemptAbove  <  liftMin

export interface BridgeConfig {
  hip: {
    /** GIÙ: per chiudere la ripetizione l'anca deve tornare sotto questo angolo.
     *  Sopra → scartata ("non sei tornato giù"). */
    restMax: number
    /** Salire oltre questo angolo fa iniziare una ripetizione. */
    startAbove: number
    /** Movimenti che non superano nemmeno questo angolo sono tremolii e vengono ignorati. */
    attemptAbove: number
    /** SU: l'anca deve arrivare ad almeno questo angolo per essere VALIDA (corpo quasi in linea retta).
     *  Sotto → "non ti sei sollevato abbastanza". */
    liftMin: number
    turnDelta: number
    stallMs: number
    stallEps: number
  }
  position: {
    /** Inclinazione massima della linea spalla-ginocchio rispetto all'orizzontale: sdraiato è ~20-45°,
     *  in piedi ~90° e non deve contare. */
    maxTiltDeg: number
    /** Visibilità minima (0-1) di spalla, anca e ginocchio. */
    minVisibility: number
  }
  smoothing: SmoothingConfig
  tracking: TrackingConfig
}

export const BRIDGE_CONFIG: BridgeConfig = {
  hip: {
    restMax: 135,
    startAbove: 145,
    attemptAbove: 152,
    liftMin: 165,
    turnDelta: 8,
    stallMs: 1200,
    stallEps: 1.5,
  },
  position: {
    maxTiltDeg: 60,
    minVisibility: 0.5,
  },
  smoothing: {
    tauMs: 80,
  },
  tracking: {
    lostToleranceMs: 500,
    sideSwitchMargin: 0.15,
  },
}
