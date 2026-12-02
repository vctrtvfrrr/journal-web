import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import type {
  Calendar,
  CalendarConnection,
  CalendarEvent,
  CalendarOccurrence,
  CalendarOccurrenceList,
  ContractVersionProblem,
  Device,
  Note,
  Notebook,
  Problem,
  Project,
  RhythmDay,
  Task,
  ValidationProblem,
  WeatherCity,
  WeatherDay,
  WeatherHour,
  WeatherStay,
} from "../src/api/generated";
import { browserTimeZone, todayIn } from "../src/lib/agenda-dates";
import { INBOX_ID } from "../src/lib/projects";
import { currentMinute, periodEnd, periodStart } from "../src/lib/partial-date";

// Like the API, reject any request without Contract-Version before every other handler.
const requireContractVersion = http.all("/api/*", ({ request }) =>
  request.headers.has("contract-version") ? undefined : contractVersionProblem("0.0.0"),
);

export const inbox: Project = { ...aProject("1", "Inbox"), id: INBOX_ID };

export const api = setupServer(
  requireContractVersion,
  http.get("/api/tasks", () => HttpResponse.json([] satisfies Task[])),
  http.get("/api/notes", () => HttpResponse.json([] satisfies Note[])),
  http.get("/api/projects", () => HttpResponse.json([inbox])),
  http.get("/api/notebooks", () => HttpResponse.json([] satisfies Notebook[])),
  http.get("/api/calendar/connection", () => HttpResponse.json(aCalendarConnection())),
  http.get("/api/calendars", () => HttpResponse.json([] satisfies Calendar[])),
  http.get("/api/calendar/occurrences", () =>
    HttpResponse.json({ occurrences: [], incomplete: false } satisfies CalendarOccurrenceList),
  ),
  http.get("/api/rhythm-days/:date", ({ params }) =>
    HttpResponse.json({
      date: String(params.date),
      today: todayIn(browserTimeZone()),
      items: [],
      others: [],
    } satisfies RhythmDay),
  ),
  http.get("/api/weather/stays", () => HttpResponse.json([] satisfies WeatherStay[])),
  http.get("/api/weather/days/today", () => HttpResponse.json(aWeatherDay({}))),
);
const useHandlers = api.use.bind(api);
api.use = (...handlers) => useHandlers(requireContractVersion, ...handlers);

export const device: Device = {
  id: "0193b3a0-0000-7000-8000-000000000001",
  name: "Firefox on Linux",
  user_agent: "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0",
  created_at: "2026-11-23T10:00:00Z",
  last_used_at: "2026-11-23T10:00:00Z",
};

export function problem(status: number, detail: string, headers?: HeadersInit) {
  const body: Problem = { type: "about:blank", title: "Error", status, detail };
  return HttpResponse.json(body, {
    status,
    headers: { "content-type": "application/problem+json", ...headers },
  });
}

export function contractVersionProblem(minimumVersion: string) {
  const body: ContractVersionProblem = {
    type: "tag:journal,2026:contract-version-unsupported",
    title: "Bad Request",
    status: 400,
    detail: `Contract-Version is below the minimum supported version ${minimumVersion}.`,
    minimum_version: minimumVersion,
  };
  return HttpResponse.json(body, {
    status: 400,
    headers: { "content-type": "application/problem+json" },
  });
}

export function validationProblem(errors: ValidationProblem["errors"]) {
  const body: ValidationProblem = {
    type: "about:blank",
    title: "Bad Request",
    status: 400,
    detail: "The request has invalid fields.",
    errors,
  };
  return HttpResponse.json(body, {
    status: 400,
    headers: { "content-type": "application/problem+json" },
  });
}

export function aTask(overrides: Partial<Task>): Task {
  return {
    id: "0193b3a0-0000-7000-8000-000000000101",
    parent_id: null,
    project_id: INBOX_ID,
    date: null,
    title: "Read the journal",
    description: null,
    status: "todo",
    priority: 3,
    created_at: "2026-11-23T10:00:00Z",
    updated_at: "2026-11-23T10:00:00Z",
    ...overrides,
  };
}

export function aTodayTask(overrides: Partial<Task>): Task {
  return aTask({ date: currentMinute().slice(0, 10), ...overrides });
}

export function aNotebook(id: string, name: string): Notebook {
  return {
    id: `0193b3a0-0000-7000-8000-${id.padStart(12, "0")}`,
    name,
    created_at: "2026-11-23T10:00:00Z",
    updated_at: "2026-11-23T10:00:00Z",
  };
}

export function aProject(id: string, name: string): Project {
  return aNotebook(id, name);
}

export function aNote(id: string, date: string, content = `Note ${id}`, notebookId = "1"): Note {
  return {
    id: `0193b3a0-0000-7000-8000-${id.padStart(12, "0")}`,
    notebook_id: aNotebook(notebookId, "").id,
    content,
    date,
    created_at: "2026-11-23T10:00:00Z",
    updated_at: "2026-11-23T10:00:00Z",
  };
}

const searchable = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

function matchesFilters(note: Note, search: URLSearchParams) {
  const q = search.get("q")?.trim();
  const from = search.get("from");
  if (q && !searchable(note.content).includes(searchable(q))) return false;
  if (from && periodEnd(note.date) < periodStart(from)) return false;
  return true;
}

// Like the API, `to` only sets where the first page starts; cursors page both ways from there.
function pageBounds(search: URLSearchParams, matching: Note[], pageSize: number) {
  const cursor = search.get("cursor");
  if (cursor?.startsWith("p")) {
    const end = Number(cursor.slice(1));
    return { start: Math.max(0, end - pageSize), end };
  }
  const to = search.get("to");
  const firstInRange = to
    ? matching.findIndex((note) => periodStart(note.date) <= periodEnd(to))
    : 0;
  const start = cursor ? Number(cursor) : firstInRange === -1 ? matching.length : firstInRange;
  return { start, end: start + pageSize };
}

export function notesPage(request: Request, notes: Note[], pageSize = 50) {
  const url = new URL(request.url);
  const matching = notes.filter(
    (note) =>
      note.notebook_id === url.searchParams.get("notebook") &&
      matchesFilters(note, url.searchParams),
  );
  const { start, end } = pageBounds(url.searchParams, matching, pageSize);
  const links = [
    end < matching.length && `</api/notes?cursor=${end}>; rel="next"`,
    start > 0 && `</api/notes?cursor=p${start}>; rel="prev"`,
  ].filter(Boolean);
  const headers: HeadersInit = links.length > 0 ? { Link: links.join(", ") } : {};
  return HttpResponse.json(matching.slice(start, end), { headers });
}

export function tasksViewResponse(request: Request, projects: Project[], tasks: Task[]) {
  const query = new URL(request.url).searchParams;
  const project = query.get("project");
  const from = query.get("from");
  const to = query.get("to");
  const statuses = query.getAll("status");
  if (project && !projects.some(({ id }) => id === project))
    return problem(404, "The Project was deleted.");
  const included = new Set(
    tasks
      .filter(
        (task) =>
          task.parent_id === null &&
          (!project || task.project_id === project) &&
          (!from || (task.date !== null && periodEnd(task.date) >= periodStart(from))) &&
          (!to || (task.date !== null && periodStart(task.date) <= periodEnd(to))) &&
          (!statuses.length || statuses.includes(task.status)),
      )
      .map(({ id }) => id),
  );
  for (let depth = 1; depth < 4; depth++) {
    for (const task of tasks) {
      if (task.parent_id && included.has(task.parent_id)) included.add(task.id);
    }
  }
  return HttpResponse.json(tasks.filter(({ id }) => included.has(id)).toReversed());
}

export function aWeatherCity(
  id: string,
  name: string,
  overrides?: Partial<WeatherCity>,
): WeatherCity {
  return {
    id: `0193b3a0-0000-7000-8000-${id.padStart(12, "0")}`,
    name,
    region: "Santa Catarina",
    country_code: "BR",
    latitude: -26.3,
    longitude: -48.85,
    time_zone: "America/Sao_Paulo",
    ...overrides,
  };
}

export const joinville = aWeatherCity("301", "Joinville");

const HOUR = 3_600_000;

export function aWeatherHour(start: Date, city: WeatherCity | null): WeatherHour {
  return {
    start: start.toISOString(),
    end: new Date(start.getTime() + HOUR).toISOString(),
    city,
    status: city && "forecast",
    values: city && {
      temperature_c: 20,
      apparent_temperature_c: 21,
      weather_code: 3,
      precipitation_mm: 0,
      precipitation_probability_pct: 10,
      wind_speed_kmh: 8,
      relative_humidity_pct: 80,
    },
  };
}

// A day of `hourCount` hours from `start`, all in `city`; `currentHour` is an index into them.
export function aWeatherDay({
  date = "2026-11-30",
  start = "2026-11-30T00:00:00Z",
  timeZone = "UTC",
  hourCount = 24,
  currentHour = 0,
  city = null,
  hour = (weatherHour) => weatherHour,
}: {
  date?: string;
  start?: string;
  timeZone?: string;
  hourCount?: number;
  currentHour?: number | null;
  city?: WeatherCity | null;
  hour?: (weatherHour: WeatherHour, index: number) => WeatherHour;
}): WeatherDay {
  const first = new Date(start).getTime();
  const hours = Array.from({ length: hourCount }, (_, index) =>
    hour(aWeatherHour(new Date(first + index * HOUR), city), index),
  );
  return {
    date,
    time_zone: timeZone,
    start,
    end: new Date(first + hourCount * HOUR).toISOString(),
    current_hour: currentHour === null ? null : hours[currentHour].start,
    hours,
  };
}

export function aCalendarConnection(overrides: Partial<CalendarConnection> = {}) {
  return {
    status: "not_connected",
    account_email: null,
    sync_in_progress: false,
    has_local_snapshot: false,
    last_synced_at: null,
    last_sync_error: null,
    ...overrides,
  } satisfies CalendarConnection;
}

export function aCalendar(overrides: Partial<Calendar> = {}) {
  return {
    id: "0193b3a0-0000-7000-8000-000000000021",
    name: "Personal",
    color: "#4285f4",
    writable: true,
    primary: true,
    ...overrides,
  } satisfies Calendar;
}

export function anOccurrence(overrides: Partial<CalendarOccurrence> = {}) {
  return {
    event_id: "0193b3a0-0000-7000-8000-000000000022",
    occurrence_start: null,
    calendar_id: aCalendar().id,
    title: "Coffee",
    location: null,
    period: {
      all_day: false,
      start: "2026-11-30T13:00:00Z",
      end: "2026-11-30T14:00:00Z",
      time_zone: "UTC",
    },
    ...overrides,
  } satisfies CalendarOccurrence;
}

export function aCalendarEvent(overrides: Partial<CalendarEvent> = {}) {
  return {
    ...anOccurrence(),
    description: null,
    html_link: null,
    version: "event-version",
    can_edit: true,
    can_delete: true,
    series: null,
    ...overrides,
  } satisfies CalendarEvent;
}
