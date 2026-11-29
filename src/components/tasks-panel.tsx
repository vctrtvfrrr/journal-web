import { useQuery } from "@tanstack/react-query";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { listTasksOptions } from "../api/generated/@tanstack/react-query.gen";
import { isProblem } from "../lib/problem";
import { INBOX_ID, useProjects } from "../lib/projects";
import { useStoredState } from "../lib/stored-state";
import {
  taskCreationDate,
  taskDays,
  taskViewQuery,
  taskViewTree,
  type TaskView,
} from "../lib/task-views";
import { LoadError } from "./load-error";
import { ProjectTabs } from "./projects";
import { TaskCreateForm } from "./task-create-form";
import { TaskList } from "./task-list";
import { Skeleton } from "./ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";

function useLocalDays() {
  const [days, setDays] = useState(() => taskDays(new Date()));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(timer);
      const now = new Date();
      const next = taskDays(now);
      setDays((current) => (current.today === next.today ? current : next));
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(update, midnight.getTime() - now.getTime());
    };
    update();
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  return days;
}

function usePanelState() {
  const projects = useProjects();
  const [storedId, setStoredId] = useStoredState<string>("journal-project", INBOX_ID);
  const [selectedView, setView] = useState<TaskView>("today");
  const days = useLocalDays();
  const selectedId = projects.data?.some(({ id }) => id === storedId) ? storedId : INBOX_ID;
  const view = selectedId === storedId ? selectedView : "today";

  function selectProject(id: string) {
    setStoredId(id);
    setView("today");
  }

  const tasks = useQuery({
    ...listTasksOptions({ query: taskViewQuery(selectedId, view, days) }),
    enabled: projects.data !== undefined,
    meta: { handledByRoute: true },
  });
  const refreshProjects = projects.refetch;
  const missingProject =
    selectedId !== INBOX_ID && isProblem(tasks.error) && tasks.error.status === 404;

  useEffect(() => {
    if (missingProject) void refreshProjects();
  }, [missingProject, refreshProjects, tasks.errorUpdatedAt]);

  useEffect(() => {
    if (projects.data && selectedId !== storedId) selectProject(INBOX_ID);
  }, [projects.data, selectedId, storedId]);

  return { projects, selectedId, selectProject, tasks, view, setView, days };
}

const TasksPanelContext = createContext<ReturnType<typeof usePanelState> | null>(null);

export function TasksPanelProvider({ children }: { children: ReactNode }) {
  const state = usePanelState();
  return <TasksPanelContext value={state}>{children}</TasksPanelContext>;
}

export function useTasksPanelState() {
  const state = useContext(TasksPanelContext);
  if (!state) throw new Error("Tasks panel state is unavailable.");
  return state;
}

const views = { backlog: "Backlog", today: "Today", upcoming: "Upcoming" } as const;

export function TasksPanel() {
  const { projects, selectedId, selectProject, tasks, view, setView, days } = useTasksPanelState();
  const tree = useMemo(
    () => tasks.data && taskViewTree(tasks.data, view, days),
    [tasks.data, view, days],
  );
  return (
    <section
      aria-labelledby="tasks-heading"
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3"
    >
      <h2 id="tasks-heading" className="sr-only">
        Tasks
      </h2>
      {projects.isPending && <Skeleton className="h-24" aria-hidden />}
      {projects.isError && (
        <LoadError error={projects.error} onRetry={() => void projects.refetch()} />
      )}
      {projects.data && (
        <Tabs value={selectedId} onValueChange={selectProject} className="gap-2">
          <ProjectTabs projects={projects.data} selectedId={selectedId} onSelect={selectProject} />
          <TabsContent value={selectedId} className="min-w-0">
            <Tabs
              value={view}
              onValueChange={(next) => setView(next as TaskView)}
              className="gap-2"
            >
              <TabsList aria-label="Task view" variant="group" className="w-fit max-w-full">
                {Object.entries(views).map(([value, label]) => (
                  <TabsTrigger key={value} value={value}>
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
              <TabsContent value={view} className="min-w-0">
                {tasks.isPending && <Skeleton className="h-24" aria-hidden />}
                {tasks.isError && (
                  <LoadError error={tasks.error} onRetry={() => void tasks.refetch()} />
                )}
                {tree && !tasks.isError && (
                  <TaskCreateForm
                    key={selectedId}
                    projectId={selectedId}
                    initialDate={taskCreationDate(view, days)}
                  />
                )}
                {tree && <TaskList tree={tree} />}
              </TabsContent>
            </Tabs>
          </TabsContent>
        </Tabs>
      )}
    </section>
  );
}
