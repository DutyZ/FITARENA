import { LEGAL_LINKS } from '../edition.ts'

/** "Privacy · Termini · Elimina account": le pagine legali che gli store richiedono, sempre a portata di mano. */
export default function LegalLinks() {
  return (
    <nav className="legal" aria-label="Pagine legali">
      {LEGAL_LINKS.map((l, i) => (
        <span key={l.href}>
          {i > 0 && ' · '}
          <a href={l.href} target="_blank" rel="noopener noreferrer">
            {l.label}
          </a>
        </span>
      ))}
    </nav>
  )
}
