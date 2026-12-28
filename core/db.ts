import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { log } from './logger'

/** Migrações: só acrescente itens ao fim. O índice é o PRAGMA user_version. */
const MIGRATIONS = [`
  CREATE TABLE sessions (id TEXT PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('draft','active','removing')), runtime TEXT NOT NULL, project_path TEXT, ingest_token TEXT NOT NULL, created_at INTEGER NOT NULL) STRICT;
  CREATE TABLE companies (id TEXT PRIMARY KEY, session_id TEXT NOT NULL UNIQUE REFERENCES sessions(id) ON DELETE CASCADE, name TEXT NOT NULL, description TEXT NOT NULL, style TEXT NOT NULL, created_at INTEGER NOT NULL) STRICT;
  CREATE TABLE departments (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, name TEXT NOT NULL, floor INTEGER NOT NULL CHECK (floor BETWEEN 1 AND 10), office_model TEXT NOT NULL, basis TEXT NOT NULL, manager_id TEXT, manager_basis TEXT, UNIQUE (session_id, floor)) STRICT;
  CREATE TABLE agents (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE, key TEXT NOT NULL, seat INTEGER NOT NULL, is_manager INTEGER NOT NULL, appearance_seed INTEGER NOT NULL, data TEXT NOT NULL, UNIQUE (session_id, key)) STRICT;
  CREATE TABLE tasks (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, agent_id TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL, started_at INTEGER NOT NULL, ended_at INTEGER, result TEXT) STRICT;
  CREATE INDEX tasks_agent ON tasks (session_id, agent_id, started_at DESC);
  CREATE TABLE approvals (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, agent_id TEXT, title TEXT NOT NULL, description TEXT NOT NULL, context TEXT NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL, resolved_at INTEGER) STRICT;
  CREATE INDEX approvals_session ON approvals (session_id, status, created_at DESC);
  CREATE TABLE events (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, ts INTEGER NOT NULL, agent_id TEXT, type TEXT NOT NULL, source TEXT NOT NULL, payload TEXT NOT NULL, historical INTEGER NOT NULL, UNIQUE (session_id, id)) STRICT;
  CREATE INDEX events_time ON events (session_id, ts DESC, seq DESC);
  CREATE INDEX events_agent ON events (session_id, agent_id, ts DESC, seq DESC);
  CREATE TABLE agent_status (agent_id TEXT PRIMARY KEY REFERENCES agents(id) ON DELETE CASCADE, session_id TEXT NOT NULL, state TEXT NOT NULL, task TEXT, tool TEXT, since INTEGER NOT NULL, last_event_at INTEGER) STRICT;
  CREATE TABLE chat_messages (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, channel TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL, error TEXT) STRICT;
  CREATE INDEX chat_time ON chat_messages (session_id, channel, created_at);
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;

  -- Seção 27: a estrutura é imutável depois de criada. A trava vive no próprio banco,
  -- então nem um bug em outra camada consegue alterar a empresa.
  CREATE TRIGGER lock_company_u BEFORE UPDATE ON companies BEGIN SELECT RAISE(ABORT, 'ATLAS_READONLY'); END;
  CREATE TRIGGER lock_dept_u BEFORE UPDATE ON departments BEGIN SELECT RAISE(ABORT, 'ATLAS_READONLY'); END;
  CREATE TRIGGER lock_agent_u BEFORE UPDATE ON agents BEGIN SELECT RAISE(ABORT, 'ATLAS_READONLY'); END;
  CREATE TRIGGER lock_company_i BEFORE INSERT ON companies WHEN (SELECT status FROM sessions WHERE id = NEW.session_id) IS NOT 'draft' BEGIN SELECT RAISE(ABORT, 'ATLAS_READONLY'); END;
  CREATE TRIGGER lock_dept_i BEFORE INSERT ON departments WHEN (SELECT status FROM sessions WHERE id = NEW.session_id) IS NOT 'draft' BEGIN SELECT RAISE(ABORT, 'ATLAS_READONLY'); END;
  CREATE TRIGGER lock_agent_i BEFORE INSERT ON agents WHEN (SELECT status FROM sessions WHERE id = NEW.session_id) IS NOT 'draft' BEGIN SELECT RAISE(ABORT, 'ATLAS_READONLY'); END;
  CREATE TRIGGER lock_company_d BEFORE DELETE ON companies WHEN (SELECT status FROM sessions WHERE id = OLD.session_id) = 'active' BEGIN SELECT RAISE(ABORT, 'ATLAS_READONLY'); END;
  CREATE TRIGGER lock_dept_d BEFORE DELETE ON departments WHEN (SELECT status FROM sessions WHERE id = OLD.session_id) = 'active' BEGIN SELECT RAISE(ABORT, 'ATLAS_READONLY'); END;
  CREATE TRIGGER lock_agent_d BEFORE DELETE ON agents WHEN (SELECT status FROM sessions WHERE id = OLD.session_id) = 'active' BEGIN SELECT RAISE(ABORT, 'ATLAS_READONLY'); END;
  CREATE TRIGGER lock_session_status BEFORE UPDATE OF status ON sessions WHEN OLD.status = 'active' AND NEW.status = 'draft' BEGIN SELECT RAISE(ABORT, 'ATLAS_READONLY'); END;
  CREATE TRIGGER lock_session_d BEFORE DELETE ON sessions WHEN OLD.status = 'active' BEGIN SELECT RAISE(ABORT, 'ATLAS_READONLY'); END;
  CREATE TRIGGER max_sessions BEFORE INSERT ON sessions WHEN (SELECT COUNT(*) FROM sessions) >= 3 BEGIN SELECT RAISE(ABORT, 'ATLAS_SESSION_LIMIT'); END;
`]

export type DB = DatabaseSync

export function migrate(db: DB) {
  const { user_version: v } = db.prepare('PRAGMA user_version').get() as { user_version: number }
  if (v > MIGRATIONS.length) throw new Error('O banco foi criado por uma versão mais nova do ATLAS.')
  for (let i = v; i < MIGRATIONS.length; i++) {
    db.exec('BEGIN')
    try { db.exec(MIGRATIONS[i]); db.exec(`PRAGMA user_version = ${i + 1}`); db.exec('COMMIT') } catch (e) { db.exec('ROLLBACK'); throw e }
  }
}

function connect(path: string): DB {
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;')
    const ok = db.prepare('PRAGMA quick_check').get() as { quick_check: string }
    if (ok.quick_check !== 'ok') throw new Error('Banco corrompido: ' + ok.quick_check)
    migrate(db)
    return db
  } catch (e) { db.close(); throw e }
}

const backupsIn = (dir: string) => existsSync(dir) ? readdirSync(dir).filter(f => /^atlas-.*\.db$/.test(f)).sort().reverse() : []

/** Abre o banco; se estiver corrompido, guarda o arquivo ruim e restaura o backup íntegro mais recente. */
export function openDatabase(dir: string): { db: DB; recovered: string | null } {
  mkdirSync(dir, { recursive: true })
  const path = join(dir, 'atlas.db')
  const backups = join(dir, 'backups')
  try { return { db: connect(path), recovered: null } } catch (e) {
    log('error', 'Falha ao abrir o banco; tentando recuperar', e)
    if (e instanceof Error && e.message.includes('versão mais nova')) throw e
    const stamp = Date.now()
    for (const s of ['', '-wal', '-shm']) if (existsSync(path + s)) renameSync(path + s, `${path}.corrompido-${stamp}${s}`)
    for (const f of backupsIn(backups)) {
      try { copyFileSync(join(backups, f), path); return { db: connect(path), recovered: f } } catch { rmSync(path, { force: true }) }
    }
    return { db: connect(path), recovered: 'novo' }
  }
}

export function backupDatabase(db: DB, dir: string, keep = 5): string {
  const backups = join(dir, 'backups')
  mkdirSync(backups, { recursive: true })
  const file = join(backups, `atlas-${new Date().toISOString().replace(/[:.]/g, '-')}.db`)
  db.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`)
  for (const f of backupsIn(backups).slice(keep)) rmSync(join(backups, f), { force: true })
  return file
}
