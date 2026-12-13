/**
 * CLI-імпорт даних «Food Tracker» у локальну базу.
 *
 *   npm run import -- "Food Tracker.xlsx"
 *   npm run import -- їжа.csv дні.csv вага.csv
 *   npm run import -- data.xlsx --dry-run --json
 *   npm run import -- data.xlsx --db ./data/tracker.db
 *
 * У Docker:  docker compose exec app npm run import -- /app/import/файл.xlsx
 */
import fs from "node:fs";
import path from "node:path";
import { openDb } from "../src/lib/db";
import { formatReport, importFiles } from "../src/lib/importer";

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  if (!args.length || args.includes("-h") || args.includes("--help")) {
    console.log(`Використання: npm run import -- <файл.xlsx | файл.csv ...> [--dry-run] [--json] [--db шлях]

  --dry-run   лише перевірити, нічого не записувати
  --json      вивести звіт у JSON
  --db        шлях до SQLite (за замовчуванням data/tracker.db або $TRACKER_DB)`);
    return args.length ? 0 : 2;
  }
  const dryRun = args.includes("--dry-run");
  const asJson = args.includes("--json");
  const dbIdx = args.indexOf("--db");
  const dbFile = dbIdx >= 0 ? args[dbIdx + 1] : undefined;
  const files = args.filter((a, i) => !a.startsWith("--") && !(dbIdx >= 0 && i === dbIdx + 1));

  const missing = files.filter((f) => !fs.existsSync(f));
  if (missing.length) {
    console.error(`Файл не знайдено: ${missing.join(", ")}`);
    return 2;
  }
  const db = openDb(dbFile);
  try {
    const report = await importFiles(
      db,
      files.map((f) => ({ name: path.basename(f), data: fs.readFileSync(f) })),
      { source: "cli", dryRun },
    );
    console.log(asJson ? JSON.stringify(report, null, 2) : formatReport(report));
  } finally {
    db.close();
  }
  return 0;
}

main().then((code) => process.exit(code), (e) => { console.error(e); process.exit(1); });
