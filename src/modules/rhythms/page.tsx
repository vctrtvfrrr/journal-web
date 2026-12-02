import { Link, Outlet, useLocation } from "@tanstack/react-router";
import { buttonVariants } from "../../components/ui/button";
import { ModulePage } from "../module-page";

export function RhythmsPage() {
  const { pathname } = useLocation();
  return (
    <ModulePage title="Rhythms" demo={pathname.replace(/\/$/, "") === "/rhythms"}>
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
      </nav>
      <Outlet />
    </ModulePage>
  );
}
