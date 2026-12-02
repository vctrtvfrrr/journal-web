import { useIsMutating } from "@tanstack/react-query";
import { Link, Outlet, useMatches, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { ConnectedDevices } from "../components/connected-devices";
import { DaySummary } from "../components/day-summary";
import { DashboardColumns, SidebarToggles } from "../components/dashboard-columns";
import { JournalShell } from "../components/journal-shell";
import { NotesPanel } from "../components/notes-panel";
import { SectionStack, type StackSection } from "../components/section-stack";
import { TasksPanel, TasksPanelProvider, useTasksPanelState } from "../components/tasks-panel";
import { WidgetList } from "../components/widget-list";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import { useDesktopShortcuts } from "../lib/desktop-shortcuts";
import { useNotebooks } from "../lib/notebooks";
import { NotesSearchProvider, useNotesSearch } from "../lib/notes-search";
import { PanelFocusProvider } from "../lib/panel-focus";
import { RevealNoteProvider, useRevealNote } from "../lib/reveal-note";
import { useStoredState } from "../lib/stored-state";
import { useSidebars } from "../lib/sidebars";
import { useMediaQuery } from "../lib/use-media-query";
import { AgendaEventOverlay } from "../modules/agenda/event-dialog";
import { RhythmsWidgetDateProvider } from "../modules/rhythms/widget";
import type { DashboardModule } from "../modules/registry";
import { useActiveModule } from "../modules/use-active-module";

function SyncStatus() {
  const { tasks, projects } = useTasksPanelState();
  const notebooks = useNotebooks();
  const saving = useIsMutating() > 0;
  const failed = tasks.isError || projects.isError || notebooks.isError;
  const status = saving
    ? "Saving..."
    : tasks.isFetching || projects.isFetching || notebooks.isFetching
      ? "Loading..."
      : failed
        ? "Couldn't load"
        : "Up to date";

  return <span className={failed ? "text-red-ink" : "text-green-ink"}>{status}</span>;
}

function useSubpage() {
  return useMatches({
    select: (matches) => matches.find((match) => match.staticData.subpage)?.staticData.subpage,
  });
}

function ModuleBreadcrumb({ module, compact }: { module: DashboardModule; compact: boolean }) {
  const subpage = useSubpage();
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-[1ch] px-[1ch]">
      <Link to="/" aria-label={compact ? "Back" : "Back to Tasks & Notes"}>
        {compact ? "←" : "← Tasks & Notes"}
      </Link>
      {!compact && <span aria-hidden>/</span>}
      {subpage ? (
        <>
          <Link to={`/${module.id}`}>{module.title}</Link>
          <span aria-hidden>/</span>
          <span>{subpage}</span>
        </>
      ) : (
        <span>{module.title}</span>
      )}
    </nav>
  );
}

const mobileViews = ["widgets", "tasks", "notes"] as const;
type MobileView = (typeof mobileViews)[number];

function MobileHome() {
  const [storedView, setView] = useStoredState<MobileView>("journal-home-view", "tasks");
  const view = mobileViews.find((name) => name === storedView) ?? "tasks";
  const active = useActiveModule();
  const notesSearch = useNotesSearch();
  const navigate = useNavigate();
  const revealPending = useRevealNote().target !== undefined;
  useEffect(() => {
    if (revealPending) setView("notes");
  }, [revealPending]);
  useEffect(() => {
    if (active) setView("widgets");
  }, [active]);

  const chooseView = (next: string) => {
    setView(mobileViews.find((name) => name === next) ?? "tasks");
    if (active) void navigate({ to: "/" });
  };

  return (
    <Tabs value={view} onValueChange={chooseView} className="contents">
      <JournalShell
        status={<SyncStatus />}
        footerAction={<ConnectedDevices />}
        breadcrumb={active && <ModuleBreadcrumb module={active} compact />}
        tabBar={
          <TabsList aria-label="View" variant="group" className="px-[1ch]">
            <TabsTrigger value="widgets">Widgets</TabsTrigger>
            <TabsTrigger value="tasks">Tasks</TabsTrigger>
            <TabsTrigger value="notes">Notes</TabsTrigger>
          </TabsList>
        }
      >
        {active ? (
          <Outlet />
        ) : (
          <>
            <TabsContent value="widgets">
              <WidgetList />
            </TabsContent>
            <TabsContent value="tasks">
              <DaySummary onOpen={() => setView("widgets")} />
              <TasksPanel />
            </TabsContent>
            <TabsContent value="notes">
              <NotesPanel onKeyDown={notesSearch.openOnSlash} />
            </TabsContent>
            <Outlet />
          </>
        )}
      </JournalShell>
    </Tabs>
  );
}

function useCenterSections(): StackSection[] {
  const notesSearch = useNotesSearch();
  return [
    { id: "tasks", title: "Tasks", content: <TasksPanel />, defaultSize: "67%", panel: "tasks" },
    {
      id: "notes",
      title: "Notes",
      content: <NotesPanel />,
      defaultSize: "33%",
      panel: "notes",
      onExpandedKeyDown: notesSearch.openOnSlash,
    },
  ];
}

function DesktopHome() {
  const sidebars = useSidebars();
  const active = useActiveModule();
  useDesktopShortcuts({ sidebars, activeModule: active });
  const centerSections = useCenterSections();
  return (
    <JournalShell
      status={<SyncStatus />}
      footerAction={<ConnectedDevices />}
      breadcrumb={active && <ModuleBreadcrumb module={active} compact={false} />}
      headerActions={<SidebarToggles sidebars={sidebars} />}
      scroll="panes"
    >
      <DashboardColumns
        sidebars={sidebars}
        activeModule={active?.id}
        center={
          <>
            <div hidden={!!active} className="h-full">
              <SectionStack id="center" sections={centerSections} />
            </div>
            {active && (
              <div className="h-full overflow-y-auto py-2">
                <Outlet />
              </div>
            )}
          </>
        }
      />
      {!active && <Outlet />}
    </JournalShell>
  );
}

export function HomePage() {
  const desktop = useMediaQuery("(min-width: 1024px)");
  return (
    <RevealNoteProvider>
      <NotesSearchProvider>
        <TasksPanelProvider>
          <RhythmsWidgetDateProvider>
            {desktop ? (
              <PanelFocusProvider>
                <DesktopHome />
              </PanelFocusProvider>
            ) : (
              <MobileHome />
            )}
          </RhythmsWidgetDateProvider>
          <AgendaEventOverlay />
        </TasksPanelProvider>
      </NotesSearchProvider>
    </RevealNoteProvider>
  );
}
