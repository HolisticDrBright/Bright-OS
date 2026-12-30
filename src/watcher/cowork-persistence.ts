// Use the database's existing unique run key, never the recovery request time.
export type ReceiptContent = { outcome: string; report: string };
type WriteResult = { error: { code?: string } | null };
type ReadResult = { data: ReceiptContent | null; error: unknown };
export async function persistReceipt(
  expected: ReceiptContent,
  insert: () => PromiseLike<WriteResult>,
  read: () => PromiseLike<ReadResult>,
): Promise<"inserted" | "already-present"> {
  const result = await insert();
  if (result.error && result.error.code !== "23505") throw Error("receipt insert");
  // Same readback for a successful write, a replay and a simultaneous watcher/recovery run.
  const actual = await read();
  if (actual.error || !actual.data) throw Error("receipt readback");
  if (actual.data.report !== expected.report || actual.data.outcome !== expected.outcome)
    throw Error("conflicting receipt");
  return result.error ? "already-present" : "inserted";
}
