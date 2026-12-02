export function rhythmReportQueryKey(id?: string) {
  return [{ _id: "getRhythmReport", ...(id ? { path: { id } } : {}) }] as const;
}
