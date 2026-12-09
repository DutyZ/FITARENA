/** Segnaposto per le schermate che richiedono un account (in modalità prova senza Supabase). */
export default function NeedsAccount({ title }: { title: string }) {
  return (
    <section className="screen">
      <h1 className="screen__title">{title}</h1>
      <div className="notice">
        <strong>Serve un account</strong>
        <p>Configura Supabase (guida in <code>docs/SUPABASE.md</code>) per vedere questa schermata.</p>
      </div>
    </section>
  )
}
