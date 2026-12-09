export type CameraErrorKind =
  | 'insecure' // pagina non in HTTPS: il browser blocca la telecamera
  | 'unsupported' // il browser non ha le API della telecamera
  | 'denied' // permesso negato dall'utente (o dal sistema)
  | 'not-found' // nessuna telecamera
  | 'in-use' // telecamera occupata da un'altra app
  | 'unknown'

export class CameraError extends Error {
  readonly kind: CameraErrorKind

  constructor(kind: CameraErrorKind, cause?: unknown) {
    super(`Camera error: ${kind}`, { cause })
    this.name = 'CameraError'
    this.kind = kind
  }
}

function classify(err: unknown): CameraErrorKind {
  const name = err instanceof DOMException ? err.name : ''
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
    case 'PermissionDeniedError':
      return 'denied'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'not-found'
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'in-use'
    default:
      return 'unknown'
  }
}

/** Apre la telecamera frontale. Lancia CameraError con un `kind` che l'interfaccia sa spiegare. */
export async function openFrontCamera(): Promise<MediaStream> {
  if (!window.isSecureContext) throw new CameraError('insecure')
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('unsupported')

  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30 },
      },
    })
  } catch (err) {
    // Vincoli troppo stretti per questa telecamera: riprovo senza.
    if (err instanceof DOMException && err.name === 'OverconstrainedError') {
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: false, video: true })
      } catch (err2) {
        throw new CameraError(classify(err2), err2)
      }
    }
    throw new CameraError(classify(err), err)
  }
}

export function stopStream(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((t) => t.stop())
}
