import { Link } from "@tanstack/react-router";
import { Settings } from "lucide-react";
import { cn } from "../lib/utils";
import type { ModuleSettingsHref } from "../modules/registry";

export function SettingsLink({
  to,
  title,
  className,
}: {
  to: ModuleSettingsHref;
  title: string;
  className?: string;
}) {
  return (
    <Link
      to={to}
      search={(previous) => previous}
      aria-label={`${title} settings`}
      title={`${title} settings`}
      className={cn("font-normal", className)}
    >
      <Settings className="size-3.5" aria-hidden />
    </Link>
  );
}
