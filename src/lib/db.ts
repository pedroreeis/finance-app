import Database, { type Database as DatabaseType } from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

declare global {
  var __financeDb: DatabaseType | undefined;
}

const categorySeeds = [
  ["Alimentação", "alimentacao", "#f97316", "utensils", 1],
  ["Transporte", "transporte", "#0ea5e9", "car", 1],
  ["Lazer", "lazer", "#a855f7", "ticket", 0],
  ["Compras", "compras", "#ec4899", "shopping-bag", 0],
  ["Saúde", "saude", "#10b981", "heart-pulse", 1],
  ["Educação", "educacao", "#6366f1", "graduation-cap", 1],
  ["Carro", "carro", "#f59e0b", "car-front", 1],
  ["Casa", "casa", "#14b8a6", "house", 1],
  ["Assinaturas", "assinaturas", "#8b5cf6", "repeat", 0],
  ["Outros", "outros", "#64748b", "shapes", 0],
  ["Sem categoria", "sem-categoria", "#94a3b8", "circle-help", 0]
] as const;

const paymentSeeds = ["Pix", "Débito", "Crédito", "Dinheiro", "Boleto", "Transferência"];

function initialize(db: DatabaseType) {
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  const migration = fs.readFileSync(path.join(process.cwd(), "migrations", "001_initial.sql"), "utf8");
  db.exec(migration);
  const insertCategory = db.prepare(
    "INSERT OR IGNORE INTO categories (id,name,slug,color,icon,is_essential) VALUES (?,?,?,?,?,?)"
  );
  const insertMethod = db.prepare("INSERT OR IGNORE INTO payment_methods (id,name) VALUES (?,?)");
  db.transaction(() => {
    for (const row of categorySeeds) insertCategory.run(`cat-${row[1]}`, ...row);
    for (const name of paymentSeeds) insertMethod.run(`pay-${name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()}`, name);
    db.prepare("INSERT OR IGNORE INTO settings (key,value) VALUES ('locale','pt-BR')").run();
    db.prepare("INSERT OR IGNORE INTO settings (key,value) VALUES ('currency','BRL')").run();
    db.prepare("INSERT OR IGNORE INTO settings (key,value) VALUES ('timezone','America/Sao_Paulo')").run();
    db.prepare("INSERT OR IGNORE INTO settings (key,value) VALUES ('card_warning','0.5')").run();
    db.prepare("INSERT OR IGNORE INTO settings (key,value) VALUES ('card_critical','0.8')").run();
  })();
}

export function getDb() {
  if (global.__financeDb) return global.__financeDb;
  const configured = process.env.DATABASE_PATH || "./data/finance.db";
  const dbPath = configured === ":memory:" ? configured : path.resolve(/* turbopackIgnore: true */ process.cwd(), configured);
  if (dbPath !== ":memory:") fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  initialize(db);
  global.__financeDb = db;
  return db;
}

export function all<T>(sql: string, ...params: unknown[]) {
  return getDb().prepare(sql).all(...params) as T[];
}

export function one<T>(sql: string, ...params: unknown[]) {
  return getDb().prepare(sql).get(...params) as T | undefined;
}
