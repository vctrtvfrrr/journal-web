import type { ReactNode } from "react";
import * as agenda from "./agenda/module";
import * as finance from "./demo/finance";
import { RhythmsPage } from "./rhythms/page";
import { OpenLink as RhythmsOpenLink, Widget as RhythmsWidget } from "./rhythms/widget";
import * as weather from "./weather/module";

export type ModuleId = "weather" | "agenda" | "finance" | "rhythms";
export type SideColumn = "left" | "right";

export type DashboardModule = {
  id: ModuleId;
  title: string;
  column: SideColumn;
  demo: boolean;
  Widget: () => ReactNode;
  Page: () => ReactNode;
  OpenLink?: (props: { active?: boolean }) => ReactNode;
  Settings?: () => ReactNode;
};

export function settingsHref(module: DashboardModule) {
  return module.Settings && (`/${module.id}/settings` as const);
}

export type ModuleSettingsHref = NonNullable<ReturnType<typeof settingsHref>>;

export const MODULES: readonly DashboardModule[] = [
  { id: "weather", title: "Weather", column: "left", demo: false, ...weather },
  { id: "agenda", title: "Agenda", column: "left", demo: false, ...agenda },
  { id: "finance", title: "Finance", column: "right", demo: true, ...finance },
  {
    id: "rhythms",
    title: "Rhythms",
    column: "right",
    demo: false,
    Page: RhythmsPage,
    Widget: RhythmsWidget,
    OpenLink: RhythmsOpenLink,
  },
];

export function modulesIn(column: SideColumn) {
  return MODULES.filter((module) => module.column === column);
}
