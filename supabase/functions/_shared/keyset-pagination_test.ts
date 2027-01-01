import { processKeysetPages } from "./keyset-pagination.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("processes every row across multiple keyset pages", async () => {
  const source = Array.from({ length: 237 }, (_, i) => ({
    id: String(i + 1).padStart(4, "0"),
  }));
  const cursors: (string | null)[] = [];
  const processed: string[] = [];

  const count = await processKeysetPages(
    async (afterId) => {
      cursors.push(afterId);
      const rows = source.filter((row) => afterId === null || row.id > afterId).slice(0, 100);
      return { data: rows, error: null };
    },
    async (row) => { processed.push(row.id); },
  );

  assert(count === 237, "expected 237 processed rows");
  assert(processed.length === 237, "expected every row to be processed");
  assert(cursors.length === 3, "expected three page requests");
  assert(cursors[0] === null && cursors[1] === "0100" && cursors[2] === "0200", "unexpected cursor progression");
});

Deno.test("does not request an unnecessary page for a short result", async () => {
  let calls = 0;
  const count = await processKeysetPages(
    async () => {
      calls += 1;
      return { data: [{ id: "a" }, { id: "b" }], error: null };
    },
    async () => {},
    3,
  );
  assert(count === 2 && calls === 1, "short page should finish in one request");
});

Deno.test("propagates page-loading errors", async () => {
  let threw = false;
  try {
    await processKeysetPages(
      async () => ({ data: null, error: new Error("database unavailable") }),
      async () => {},
    );
  } catch (error) {
    threw = error instanceof Error && error.message === "database unavailable";
  }
  assert(threw, "expected page-loading error to propagate");
});

Deno.test("rejects non-increasing cursors to prevent infinite pagination", async () => {
  let calls = 0;
  let threw = false;
  try {
    await processKeysetPages(
      async () => {
        calls += 1;
        return { data: [{ id: "same" }, { id: "same" }], error: null };
      },
      async () => {},
      2,
    );
  } catch (error) {
    threw = error instanceof Error && error.message.includes("strictly ordered");
  }
  assert(threw && calls === 1, "expected invalid page to fail immediately");
});
