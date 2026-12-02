import { Link, Outlet } from "@tanstack/react-router";
import { buttonVariants } from "../../components/ui/button";
import { ModulePage } from "../module-page";

export function RhythmsPage() {
  return (
    <ModulePage title="Rhythms" demo={false}>
      <nav aria-label="Rhythms" className="flex flex-wrap gap-2">
        <Link
          to="/rhythms"
          activeOptions={{ exact: true }}
          className={buttonVariants({ variant: "outline", size: "sm" })}
          activeProps={{ className: "border-accent text-accent-ink" }}
        >
          Daily
        </Link>
        <Link
          to="/rhythms/manage"
          className={buttonVariants({ variant: "outline", size: "sm" })}
          activeProps={{ className: "border-accent text-accent-ink" }}
        >
          Manage
        </Link>
        <Link
          to="/rhythms/reports"
          className={buttonVariants({ variant: "outline", size: "sm" })}
          activeProps={{ className: "border-accent text-accent-ink" }}
        >
          Reports
        </Link>
      </nav>
      <Outlet />
    </ModulePage>
  );
}
