export function byCreationOrder(
  a: { created_at: string; id: string },
  b: { created_at: string; id: string },
) {
  return Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id);
}
