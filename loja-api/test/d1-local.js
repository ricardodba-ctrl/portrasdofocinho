// Adaptador mínimo com a mesma interface do Cloudflare D1, sobre o SQLite embutido do Node 24.
// Usado só nos testes locais (o Worker em produção usa o D1 de verdade).
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

class Stmt {
  constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Stmt(this.db, this.sql, args.map(a => (a === undefined ? null : typeof a === "boolean" ? Number(a) : a))); }
  async first(col) { const r = this.db.prepare(this.sql).get(...this.args); return r ? (col ? r[col] : { ...r }) : null; }
  async all() { return { results: this.db.prepare(this.sql).all(...this.args).map(r => ({ ...r })), success: true }; }
  async run() { const r = this.db.prepare(this.sql).run(...this.args); return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; }
}

export function criarD1(dirMigracoes) {
  const db = new DatabaseSync(":memory:");
  for (const f of readdirSync(dirMigracoes).filter(f => f.endsWith(".sql")).sort()) db.exec(readFileSync(join(dirMigracoes, f), "utf8"));
  return {
    raw: db,
    prepare: sql => new Stmt(db, sql),
    async batch(stmts) { db.exec("BEGIN"); try { const out = []; for (const s of stmts) out.push(await s.run()); db.exec("COMMIT"); return out; } catch (e) { db.exec("ROLLBACK"); throw e; } },
    async exec(sql) { db.exec(sql); },
  };
}
