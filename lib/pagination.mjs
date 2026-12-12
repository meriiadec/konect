export const PAGE_SIZE = 24;

export function selectPage(query, page) {
  const start = (page - 1) * PAGE_SIZE;
  return query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(start, start + PAGE_SIZE - 1);
}
