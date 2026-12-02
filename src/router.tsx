import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  parseSearchWith,
  redirect,
  retainSearchParams,
  type RouterHistory,
  stringifySearchWith,
} from "@tanstack/react-router";
import { zCivilDate, zOccurrenceStart, zUuidv7 } from "./api/generated/zod.gen";
import { isAgendaMonth } from "./lib/agenda-dates";
import { hasSession } from "./lib/session";
import { AgendaPage } from "./modules/agenda/page";
import { Daily } from "./modules/rhythms/daily";
import { EditRhythm } from "./modules/rhythms/manage-edit";
import { NewRhythm } from "./modules/rhythms/manage-new";
import { RhythmList } from "./modules/rhythms/manage";
import { RhythmsPage } from "./modules/rhythms/page";
import { ReportDetailPage, ReportListPage, validateReportSearch } from "./modules/rhythms/reports";
import { MODULES, type ModuleId } from "./modules/registry";
import { TIMELINE_SEARCH_KEYS } from "./lib/home-search";
import { validateTimelineSearch } from "./lib/timeline-filters";
import { ErrorPage } from "./routes/error";
import { HomePage } from "./routes/home";
import { LoginPage } from "./routes/login";
import { NotePage } from "./routes/note";
import { TaskPage } from "./routes/task";

type AgendaEventSearch = { occurrence_start?: string };
type HomeSearch = ReturnType<typeof validateTimelineSearch> &
  AgendaEventSearch & { event?: string };

type RouterContext = { queryClient: QueryClient };

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  errorComponent: ErrorPage,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  beforeLoad: async ({ context }) => {
    if (await hasSession(context.queryClient)) throw redirect({ to: "/" });
  },
  component: LoginPage,
});

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "home",
  validateSearch: (search: Record<string, unknown>): HomeSearch => ({
    ...validateTimelineSearch(search),
    event: zUuidv7.safeParse(search.event).data,
    occurrence_start: zOccurrenceStart.safeParse(search.occurrence_start).data,
  }),
  search: { middlewares: [retainSearchParams([...TIMELINE_SEARCH_KEYS])] },
  beforeLoad: async ({ context }) => {
    if (!(await hasSession(context.queryClient))) throw redirect({ to: "/login" });
  },
  component: HomePage,
});

const taskListRoute = createRoute({
  getParentRoute: () => homeRoute,
  path: "/",
});

const taskRoute = createRoute({
  getParentRoute: () => homeRoute,
  path: "tasks/$taskId",
  component: TaskPage,
});

const noteRoute = createRoute({
  getParentRoute: () => homeRoute,
  path: "notes/$noteId",
  component: NotePage,
});

const agendaRoute = createRoute({
  getParentRoute: () => homeRoute,
  path: "agenda",
  staticData: { moduleId: "agenda" },
  validateSearch: ({ month }: Record<string, unknown>): { month?: string } => ({
    month: isAgendaMonth(month) ? month : undefined,
  }),
  component: AgendaPage,
});

export const agendaEventRoute = createRoute({
  getParentRoute: () => agendaRoute,
  path: "events/$eventId",
  validateSearch: (search: Record<string, unknown>): AgendaEventSearch => ({
    occurrence_start: zOccurrenceStart.safeParse(search.occurrence_start).data,
  }),
});

const rhythmsRoute = createRoute({
  getParentRoute: () => homeRoute,
  path: "rhythms",
  staticData: { moduleId: "rhythms" },
  validateSearch: (search: Record<string, unknown>): { date?: string } => ({
    date: zCivilDate.safeParse(search.date).data,
  }),
  component: RhythmsPage,
});

const rhythmsDailyRoute = createRoute({
  getParentRoute: () => rhythmsRoute,
  path: "/",
  component: () => <Daily selectedDate={rhythmsRoute.useSearch().date} />,
});

const rhythmsManageRoute = createRoute({
  getParentRoute: () => rhythmsRoute,
  path: "manage",
  staticData: { subpage: "Manage" },
  component: RhythmList,
});

const rhythmNewRoute = createRoute({
  getParentRoute: () => rhythmsRoute,
  path: "manage/new",
  component: NewRhythm,
  staticData: { subpage: "Manage" },
});

const rhythmEditRoute = createRoute({
  getParentRoute: () => rhythmsRoute,
  path: "manage/$rhythmId",
  component: EditRhythm,
  staticData: { subpage: "Manage" },
});

const rhythmReportsRoute = createRoute({
  getParentRoute: () => rhythmsRoute,
  path: "reports",
  validateSearch: validateReportSearch,
  staticData: { subpage: "Reports" },
  component: ReportListPage,
});

const rhythmReportRoute = createRoute({
  getParentRoute: () => rhythmsRoute,
  path: "reports/$rhythmId",
  validateSearch: validateReportSearch,
  staticData: { subpage: "Reports" },
  component: ReportDetailPage,
});

const moduleRoutes = MODULES.flatMap(({ id, Page }) =>
  id === "agenda" || id === "rhythms"
    ? []
    : [
        createRoute({
          getParentRoute: () => homeRoute,
          path: id,
          staticData: { moduleId: id },
          component: Page,
        }),
      ],
);

const moduleSettingsRoutes = MODULES.flatMap(({ id, Settings }) =>
  Settings
    ? [
        createRoute({
          getParentRoute: () => homeRoute,
          path: `${id}/settings`,
          staticData: { moduleId: id, subpage: "Settings" },
          component: Settings,
        }),
      ]
    : [],
);

export function createAppRouter(queryClient: QueryClient, history?: RouterHistory) {
  return createRouter({
    routeTree: rootRoute.addChildren([
      loginRoute,
      homeRoute.addChildren([
        taskListRoute,
        taskRoute,
        noteRoute,
        agendaRoute.addChildren([agendaEventRoute]),
        rhythmsRoute.addChildren([
          rhythmsDailyRoute,
          rhythmsManageRoute,
          rhythmNewRoute,
          rhythmEditRoute,
          rhythmReportsRoute,
          rhythmReportRoute,
        ]),
        ...moduleRoutes,
        ...moduleSettingsRoutes,
      ]),
    ]),
    context: { queryClient },
    history,
    parseSearch: parseSearchWith((value) => value),
    stringifySearch: stringifySearchWith(JSON.stringify),
  });
}

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    moduleId?: ModuleId;
    subpage?: string;
  }
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
