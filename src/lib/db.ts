import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export type DB = Database.Database;

const MIGRATIONS_DIR = path.join(process.cwd(), "migrations");

export function dbPath(): string {
  return process.env.TRACKER_DB || path.join(process.cwd(), "data", "tracker.db");
}

/** Застосовує всі migrations/*.sql, яких ще немає в schema_version. */
export function migrate(db: DB): void {
  db.exec(
    "CREATE TABLE IF NOT EXISTS schema_version (version TEXT PRIMARY KEY, applied_at TEXT DEFAULT (datetime('now')))",
  );
  const applied = new Set(
    (db.prepare("SELECT version FROM schema_version").all() as { version: string }[]).map((r) => r.version),
  );
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    const version = file.replace(/\.sql$/, "");
    if (applied.has(version)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
    db.transaction(() => {
      db.exec(sql);
      db.prepare("INSERT INTO schema_version(version) VALUES (?)").run(version);
    })();
  }
}

export function openDb(file: string = dbPath()): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  // SQLite lower()/LIKE не знають кирилиці — реєструємо Unicode-версію
  db.function("ulower", { deterministic: true }, (v: unknown) =>
    v === null || v === undefined ? null : String(v).toLocaleLowerCase("uk"),
  );
  migrate(db);
  return db;
}

const g = globalThis as unknown as { __trackerDb?: DB };

/** Одне з'єднання на процес сервера (переживає hot-reload у dev). */
export function getDb(): DB {
  if (!g.__trackerDb) g.__trackerDb = openDb();
  return g.__trackerDb;
}
