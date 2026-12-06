// Calm, phase-specific cautions for real profiles. Renders nothing for the
// sample (and nothing when the list is empty), so sample output is unchanged.
export default function Cautions({ isSample, cautions }: { isSample: boolean; cautions: string[] }) {
  if (isSample || cautions.length === 0) return null;
  return (
    <section className="card mt-4" aria-label="Things to be careful about">
      <h2 className="eyebrow text-mute">Be careful with</h2>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink">
        {cautions.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <p className="note mt-3">From your protocol phase — when in doubt, ask your physio.</p>
    </section>
  );
}
