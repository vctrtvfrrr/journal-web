import { useId, type ReactNode } from "react";

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="grid min-w-0 content-start gap-2 border border-border p-[1ch]"
    >
      <h3 id={headingId} className="text-xs font-bold text-accent-ink uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}
