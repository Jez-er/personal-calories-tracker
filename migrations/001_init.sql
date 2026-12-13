-- Початкова схема бази даних
CREATE TABLE IF NOT EXISTS food (
    id          TEXT PRIMARY KEY,
    date        TEXT NOT NULL,
    time        TEXT,
    meal        TEXT,
    item        TEXT,
    amount      REAL,
    unit        TEXT,
    kcal        REAL NOT NULL,
    protein_g   REAL,
    fat_g       REAL,
    carbs_g     REAL,
    fiber_g     REAL,
    sugar_g     REAL,
    is_drink    INTEGER NOT NULL DEFAULT 0,
    source      TEXT,
    confidence  TEXT,
    note        TEXT,
    row_hash    TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_food_date ON food(date);

CREATE TABLE IF NOT EXISTS days (
    date            TEXT PRIMARY KEY,
    kcal_total      REAL,
    protein_g       REAL,
    fat_g           REAL,
    carbs_g         REAL,
    fiber_g         REAL,
    sugar_g         REAL,
    water_ml        REAL,
    kcal_target     REAL,
    deficit_est     REAL,
    meals_count     INTEGER,
    first_meal_time TEXT,
    last_meal_time  TEXT,
    steps           INTEGER,
    note            TEXT,
    row_hash        TEXT NOT NULL,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS weight (
    id          TEXT PRIMARY KEY,
    date        TEXT NOT NULL,
    time        TEXT,
    weight_kg   REAL NOT NULL,
    note        TEXT,
    row_hash    TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_weight_date ON weight(date);

CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS import_runs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at  TEXT NOT NULL DEFAULT (datetime('now')),
    source      TEXT NOT NULL,
    filenames   TEXT NOT NULL,
    dry_run     INTEGER NOT NULL DEFAULT 0,
    added       INTEGER NOT NULL DEFAULT 0,
    updated     INTEGER NOT NULL DEFAULT 0,
    unchanged   INTEGER NOT NULL DEFAULT 0,
    skipped     INTEGER NOT NULL DEFAULT 0,
    report      TEXT NOT NULL
);
