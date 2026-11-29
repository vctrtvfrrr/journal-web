import { useId, useState } from "react";
import type { Task } from "../api/generated";
import { zTaskChanges } from "../api/generated/zod.gen";
import { describeError, fieldError } from "../lib/problem";
import { useProjects } from "../lib/projects";
import { Field } from "./field";

const projectChanges = zTaskChanges.pick({ project_id: true });

export function TaskProject({
  task,
  onMove,
}: {
  task: Task;
  onMove: (projectId: string) => Promise<unknown>;
}) {
  const id = useId();
  const projects = useProjects();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const current = projects.data?.find((project) => project.id === task.project_id);
  const name = current?.name ?? (projects.data ? "Deleted project" : "—");

  async function move(projectId: string) {
    setError(undefined);
    if (!projectChanges.safeParse({ project_id: projectId }).success) return;
    setSaving(true);
    try {
      await onMove(projectId);
    } catch (failure) {
      setError(fieldError(failure, "project_id") ?? describeError(failure));
    } finally {
      setSaving(false);
    }
  }

  if (task.parent_id !== null)
    return (
      <Field label="Project">
        <span>{name}</span>
      </Field>
    );

  return (
    <Field label="Project" htmlFor={id} error={error}>
      <select
        id={id}
        className="h-7 min-w-0 border border-border-strong bg-background px-[1ch] focus-visible:border-accent"
        value={task.project_id}
        disabled={saving || !projects.data}
        aria-invalid={!!error}
        onChange={(event) => void move(event.target.value)}
      >
        {!current && (
          <option value={task.project_id} disabled>
            {name}
          </option>
        )}
        {projects.data?.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
