export type PageResult<T> = { data: T[] | null; error: unknown | null };

export async function processKeysetPages<T extends { id: string }>(
  loadPage: (afterId: string | null) => Promise<PageResult<T>>,
  processRow: (row: T) => Promise<void>,
  pageSize = 100,
): Promise<number> {
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new Error("pageSize must be a positive integer");
  }

  let afterId: string | null = null;
  let processed = 0;

  while (true) {
    const { data, error } = await loadPage(afterId);
    if (error) throw error;

    const rows = data ?? [];
    let pageCursor = afterId;
    for (const row of rows) {
      if (!row.id || (pageCursor !== null && row.id <= pageCursor)) {
        throw new Error("Keyset page is not strictly ordered by id");
      }
      await processRow(row);
      processed += 1;
      pageCursor = row.id;
    }

    if (rows.length < pageSize) break;
    afterId = rows[rows.length - 1].id;
  }

  return processed;
}
