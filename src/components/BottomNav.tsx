import Logo from './Logo.tsx'

export type TabId = 'home' | 'allenamento' | 'piano' | 'classifica' | 'profilo'

const tabs: { id: TabId; label: string; icon: React.JSX.Element }[] = [
  {
    id: 'home',
    label: 'Home',
    icon: <path d="M3 11.5 12 4l9 7.5M5.5 10v9.5h4.5v-5h4v5h4.5V10" />,
  },
  {
    id: 'allenamento',
    label: 'Allenamento',
    icon: <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />,
  },
  {
    id: 'piano',
    label: 'Piano',
    icon: <path d="M9 4h6M9 4a2 2 0 0 0-2 2H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-1a2 2 0 0 0-2-2M9 11h6M9 15h4" />,
  },
  {
    id: 'classifica',
    label: 'Classifica',
    icon: <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3" />,
  },
  {
    id: 'profilo',
    label: 'Profilo',
    icon: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5a7.5 7.5 0 0 1 15 0" />,
  },
]

type Props = { active: TabId; onChange: (tab: TabId) => void }

export default function BottomNav({ active, onChange }: Props) {
  return (
    // Sul telefono la barra sta in basso; su un computer (schermo largo) diventa il menu a sinistra, con il logo sopra
    <aside className="sidebar">
      <div className="sidebar__brand">
        <Logo size={36} />
      </div>
      <nav className="nav" aria-label="Navigazione principale" style={{ '--idx': tabs.findIndex((t) => t.id === active), '--n': tabs.length } as React.CSSProperties}>
      <span className="nav__pill" aria-hidden="true" />
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          className={'nav__item' + (t.id === active ? ' nav__item--active' : '')}
          aria-current={t.id === active ? 'page' : undefined}
          onClick={() => onChange(t.id)}
        >
          <svg
            className="nav__icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {t.icon}
          </svg>
          <span>{t.label}</span>
        </button>
      ))}
      </nav>
    </aside>
  )
}
