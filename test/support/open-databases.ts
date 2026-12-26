/**
 * Closes the PGlite databases tests open. A PGlite that is not closed keeps its WebAssembly memory (about 250 MB)
 * until the test file ends, even when nothing refers to it any more: files that open one per test held gigabytes
 * each, and a full parallel run slowed down until tests went past their timeouts.
 *
 * A database opened during a test (or its beforeEach) is closed after it; one opened outside a test (beforeAll,
 * module scope) when the file ends. setup.ts calls the hooks.
 */
type Closable = { close(): Promise<void> };

const forTest = new Set<Closable>();
const forFile = new Set<Closable>();
let inTest = false;

export function closeWhenDone(database: Closable) {
  (inTest ? forTest : forFile).add(database);
}

export function testStarted() {
  inTest = true;
}

export async function testFinished() {
  inTest = false;
  await closeAll(forTest);
}

export async function fileFinished() {
  await closeAll(forFile);
}

async function closeAll(databases: Set<Closable>) {
  const list = [...databases];
  databases.clear();
  // A database a test already closed itself, or one still busy with a test that timed out, is no reason to fail.
  await Promise.all(list.map((database) => database.close().catch(() => {})));
}
