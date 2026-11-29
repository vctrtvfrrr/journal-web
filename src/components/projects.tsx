import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { Project } from "../api/generated";
import {
  createProjectMutation,
  deleteProjectMutation,
  listProjectsQueryKey,
  listTasksQueryKey,
  updateProjectMutation,
} from "../api/generated/@tanstack/react-query.gen";
import { zCreateProjectBody, zUpdateProjectBody } from "../api/generated/zod.gen";
import { describeError, fieldError } from "../lib/problem";
import { INBOX_ID } from "../lib/projects";
import { ConfirmDialog } from "./confirm-dialog";
import { NotebookNameInput } from "./notebook-name-input";
import { Button } from "./ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "./ui/context-menu";
import { TabsList, TabsTrigger } from "./ui/tabs";

function ProjectTab({ project, selected }: { project: Project; selected: boolean }) {
  const tab = useRef<HTMLButtonElement>(null);
  const queryClient = useQueryClient();
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const rename = useMutation({
    ...updateProjectMutation(),
    meta: { showsOwnError: true },
    onSuccess: (saved) => {
      queryClient.setQueryData(listProjectsQueryKey(), (projects: Project[] | undefined) =>
        projects?.map((item) => (item.id === saved.id ? saved : item)),
      );
      void queryClient.invalidateQueries({ queryKey: listProjectsQueryKey() });
    },
  });
  const remove = useMutation({
    ...deleteProjectMutation(),
    meta: { showsOwnError: true },
    onSuccess: () => {
      setDeleting(false);
      queryClient.setQueryData(listProjectsQueryKey(), (projects: Project[] | undefined) =>
        projects?.filter(({ id }) => id !== project.id),
      );
      void queryClient.invalidateQueries({ queryKey: listProjectsQueryKey() });
      void queryClient.invalidateQueries({ queryKey: listTasksQueryKey() });
    },
  });

  useEffect(() => {
    if (selected && !renaming)
      tab.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [selected, renaming]);

  if (project.id === INBOX_ID)
    return (
      <TabsTrigger ref={tab} value={project.id}>
        {project.name}
      </TabsTrigger>
    );
  if (renaming) {
    return (
      <NotebookNameInput
        label="Project name"
        defaultValue={project.name}
        onDone={() => setRenaming(false)}
        onSave={async (name) => {
          if (name === project.name) return;
          const parsed = zUpdateProjectBody.safeParse({ name });
          if (!parsed.success) return parsed.error.issues[0]?.message ?? parsed.error.message;
          try {
            await rename.mutateAsync({ path: { id: project.id }, body: parsed.data });
          } catch (failure) {
            return fieldError(failure, "name") ?? describeError(failure);
          }
        }}
      />
    );
  }

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <TabsTrigger
            ref={tab}
            value={project.id}
            onDoubleClick={() => setRenaming(true)}
            onKeyDown={(event) => {
              if (event.key === "F2") setRenaming(true);
            }}
          >
            {project.name}
          </TabsTrigger>
        </ContextMenuTrigger>
        <ContextMenuContent onCloseAutoFocus={(event) => event.preventDefault()}>
          <ContextMenuItem onSelect={() => setRenaming(true)}>Rename</ContextMenuItem>
          <ContextMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
            Delete
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete project?"
        description={`Delete ${project.name}? Its tasks will disappear from the project views and remain available by direct link.`}
        confirmLabel="delete project"
        status={remove}
        onConfirm={() => remove.mutate({ path: { id: project.id } })}
      />
    </>
  );
}

function ProjectCreate({ onCreated }: { onCreated: (id: string) => void }) {
  const [naming, setNaming] = useState(false);
  const queryClient = useQueryClient();
  const create = useMutation({
    ...createProjectMutation(),
    meta: { showsOwnError: true },
    onSuccess: (saved) => {
      queryClient.setQueryData(
        listProjectsQueryKey(),
        (projects: Project[] | undefined) =>
          projects && [...projects.filter(({ id }) => id !== saved.id), saved],
      );
      onCreated(saved.id);
      void queryClient.invalidateQueries({ queryKey: listProjectsQueryKey() });
    },
  });

  if (naming) {
    return (
      <NotebookNameInput
        label="New project name"
        placeholder="Project name"
        onDone={() => setNaming(false)}
        onSave={async (name) => {
          if (!name) return;
          const parsed = zCreateProjectBody.safeParse({ name });
          if (!parsed.success) return parsed.error.issues[0]?.message ?? parsed.error.message;
          try {
            await create.mutateAsync({ body: parsed.data });
          } catch (failure) {
            return fieldError(failure, "name") ?? describeError(failure);
          }
        }}
      />
    );
  }

  return (
    <Button
      type="button"
      variant="ghost"
      aria-label="New project"
      title="New project"
      className="h-7 shrink-0 px-[1.5ch] text-muted-foreground hover:bg-transparent hover:text-foreground"
      onClick={() => setNaming(true)}
    >
      <span aria-hidden>+</span>
    </Button>
  );
}

export function ProjectTabs({
  projects,
  selectedId,
  onSelect,
}: {
  projects: Project[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="flex min-w-0 items-end shadow-[inset_0_-1px_0_0_var(--border-strong)]">
      <TabsList aria-label="Projects" className="min-w-0 shadow-none">
        {projects.map((project) => (
          <ProjectTab key={project.id} project={project} selected={project.id === selectedId} />
        ))}
      </TabsList>
      <ProjectCreate onCreated={onSelect} />
    </div>
  );
}
