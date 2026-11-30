import type { ReactNode } from "react";
import { SettingsLink } from "../components/settings-link";
import { DemoBadge } from "./demo-badge";
import type { ModuleSettingsHref } from "./registry";

export function ModulePage({
  title,
  demo,
  settingsHref,
  children,
}: {
  title: string;
  demo: boolean;
  settingsHref?: ModuleSettingsHref;
  children: ReactNode;
}) {
  const headingId = `module-${title.toLowerCase().replaceAll(" ", "-")}-heading`;
  return (
    <section aria-labelledby={headingId} className="grid min-w-0 content-start gap-3 px-[1ch]">
      <header className="flex items-center gap-[1ch]">
        <h2 id={headingId} className="font-bold text-accent-ink uppercase">
          {title}
        </h2>
        {demo && <DemoBadge />}
        {settingsHref && <SettingsLink to={settingsHref} title={title} className="ml-auto" />}
      </header>
      {children}
    </section>
  );
}
