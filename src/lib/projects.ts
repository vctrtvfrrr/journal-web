import { useQuery } from "@tanstack/react-query";
import { listProjectsOptions } from "../api/generated/@tanstack/react-query.gen";

export const INBOX_ID = "00000000-0000-7000-8000-000000000001";

export function useProjects() {
  return useQuery({
    ...listProjectsOptions(),
    meta: { handledByRoute: true },
    select: (projects) =>
      projects.toSorted(
        (a, b) =>
          Number(b.id === INBOX_ID) - Number(a.id === INBOX_ID) ||
          a.name.localeCompare(b.name, "en-US") ||
          a.id.localeCompare(b.id),
      ),
  });
}
