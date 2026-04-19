/**
 * Project Memory MCP - Database Connection
 * Pure JavaScript SQLite using sql.js (no native compilation needed)
 */

import initSqlJs from 'sql.js';
import * as path from 'path';
import * as fs from 'fs';

export interface DatabaseConfig {
  dbPath: string;
  readOnly?: boolean;
}

// SQL.js types
type SqlJsDatabase = any;

// Embedded schema for reliability
const SCHEMA_SQL = `
-- Project Memory MCP Database Schema
-- Version: 1.0.0

PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    path TEXT,
    description TEXT,
    tech_stack TEXT,
    metadata TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    project_id TEXT,
    tool_name TEXT NOT NULL,
    model TEXT,
    started_at TEXT DEFAULT (datetime('now')),
    ended_at TEXT,
    summary TEXT,
    metadata TEXT,
    token_count INTEGER DEFAULT 0,
    message_count INTEGER DEFAULT 0,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    token_count INTEGER DEFAULT 0,
    metadata TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS decisions (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    session_id TEXT,
    decision TEXT NOT NULL,
    rationale TEXT,
    context TEXT,
    impact TEXT,
    made_by TEXT DEFAULT 'agent',
    confidence REAL DEFAULT 0.5,
    metadata TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS learnings (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    pattern_type TEXT NOT NULL,
    pattern TEXT NOT NULL,
    solution TEXT,
    frequency INTEGER DEFAULT 1,
    confidence REAL DEFAULT 0.5,
    last_seen TEXT DEFAULT (datetime('now')),
    first_seen TEXT DEFAULT (datetime('now')),
    metadata TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS code_context (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    file_path TEXT NOT NULL,
    file_hash TEXT,
    summary TEXT,
    key_functions TEXT,
    key_classes TEXT,
    imports TEXT,
    exports TEXT,
    importance REAL DEFAULT 0.5,
    last_analyzed TEXT DEFAULT (datetime('now')),
    last_modified TEXT,
    metadata TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS embeddings (
    id TEXT PRIMARY KEY,
    content_hash TEXT NOT NULL,
    embedding BLOB,
    embedding_model TEXT,
    embedding_dim INTEGER,
    content_type TEXT,
    reference_id TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS knowledge_nodes (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    node_type TEXT NOT NULL,
    name TEXT NOT NULL,
    content TEXT,
    importance REAL DEFAULT 0.5,
    access_count INTEGER DEFAULT 0,
    last_accessed TEXT DEFAULT (datetime('now')),
    metadata TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS knowledge_edges (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL,
    target_id TEXT NOT NULL,
    relationship TEXT NOT NULL,
    weight REAL DEFAULT 1.0,
    metadata TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (source_id) REFERENCES knowledge_nodes(id) ON DELETE CASCADE,
    FOREIGN KEY (target_id) REFERENCES knowledge_nodes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS importance_history (
    id TEXT PRIMARY KEY,
    node_id TEXT NOT NULL,
    node_type TEXT NOT NULL,
    old_score REAL,
    new_score REAL,
    reason TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    stat_type TEXT NOT NULL,
    stat_key TEXT NOT NULL,
    stat_value REAL,
    recorded_at TEXT DEFAULT (datetime('now'))
);

-- IDE log tracking tables
CREATE TABLE IF NOT EXISTS log_sources (
    id TEXT PRIMARY KEY,
    ide_name TEXT NOT NULL,
    path TEXT NOT NULL,
    type TEXT NOT NULL,
    enabled INTEGER DEFAULT 1,
    last_scan TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS log_imports (
    id TEXT PRIMARY KEY,
    log_path TEXT NOT NULL,
    log_hash TEXT NOT NULL,
    import_status TEXT DEFAULT 'pending',
    import_date TEXT DEFAULT (datetime('now')),
    bytes_imported INTEGER DEFAULT 0,
    layer_reached TEXT DEFAULT 'L0',
    error_message TEXT
);

CREATE TABLE IF NOT EXISTS memory_layers (
    id TEXT PRIMARY KEY,
    layer TEXT NOT NULL,
    content TEXT,
    source_id TEXT,
    compressed INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS code_changes (
    id TEXT PRIMARY KEY,
    file_path TEXT NOT NULL,
    operation TEXT NOT NULL,
    diff TEXT,
    session_id TEXT,
    project_id TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS file_operations (
    id TEXT PRIMARY KEY,
    operation TEXT NOT NULL,
    file_path TEXT NOT NULL,
    content_before TEXT,
    content_after TEXT,
    session_id TEXT,
    ide_name TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS search_history (
    id TEXT PRIMARY KEY,
    query TEXT NOT NULL,
    results_count INTEGER,
    session_id TEXT,
    ide_name TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ide_sessions (
    id TEXT PRIMARY KEY,
    ide_name TEXT NOT NULL,
    ide_session_id TEXT NOT NULL,
    mcp_session_id TEXT,
    project_id TEXT,
    started_at TEXT,
    ended_at TEXT,
    message_count INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO settings (key, value) VALUES 
    ('embedding_model', 'all-MiniLM-L6-v2'),
    ('embedding_dim', '384'),
    ('importance_decay_rate', '0.995'),
    ('importance_access_boost', '0.1'),
    ('importance_connection_boost', '0.05'),
    ('prune_threshold', '0.1'),
    ('prune_age_days', '7'),
    ('max_files_per_day', '1000'),
    ('max_bytes_per_day', '10485760'),
    ('import_interval', '86400000');
`;

export class DatabaseConnection {
  private db: SqlJsDatabase | null = null;
  private dbPath: string;
  private SQL: any = null;

  constructor(config: DatabaseConfig) {
    this.dbPath = config.dbPath;
  }

  async connect(): Promise<void> {
    this.SQL = await initSqlJs();
    
    const dbDir = path.dirname(this.dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    if (fs.existsSync(this.dbPath)) {
      const buffer = fs.readFileSync(this.dbPath);
      this.db = new this.SQL.Database(buffer);
    } else {
      this.db = new this.SQL.Database();
    }

    console.log(`[ProjectMemory] Database connected: ${this.dbPath}`);
  }

  migrate(): void {
    if (!this.db) throw new Error('Database not connected');

    // Use embedded schema
    const statements = SCHEMA_SQL
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0 && !s.startsWith('--') && !s.startsWith('PRAGMA'));

    for (const statement of statements) {
      try {
        this.db.run(statement + ';');
      } catch (error: any) {
        // Skip errors for existing tables
      }
    }

    console.log('[ProjectMemory] Schema migrations complete');
  }

  getDb(): SqlJsDatabase {
    if (!this.db) throw new Error('Database not connected');
    return this.db;
  }

  query<T = any>(sql: string, params: any[] = []): T[] {
    if (!this.db) throw new Error('Database not connected');
    
    const stmt = this.db.prepare(sql);
    stmt.bind(params);
    
    const results: T[] = [];
    while (stmt.step()) {
      results.push(stmt.getAsObject() as T);
    }
    stmt.free();
    
    return results;
  }

  queryOne<T = any>(sql: string, params: any[] = []): T | undefined {
    if (!this.db) throw new Error('Database not connected');
    
    const stmt = this.db.prepare(sql);
    stmt.bind(params);
    
    let result: T | undefined;
    if (stmt.step()) {
      result = stmt.getAsObject() as T;
    }
    stmt.free();
    
    return result;
  }

  execute(sql: string, params: any[] = []): { changes: number; lastInsertRowId: number } {
    if (!this.db) throw new Error('Database not connected');
    
    this.db.run(sql, params);
    
    const idResult = this.queryOne<{ id: number }>('SELECT last_insert_rowid() as id');
    
    return {
      changes: this.db.getRowsModified(),
      lastInsertRowId: idResult?.id || 0,
    };
  }

  transaction<T>(fn: () => T): T {
    if (!this.db) throw new Error('Database not connected');
    
    this.db.run('BEGIN TRANSACTION');
    try {
      const result = fn();
      this.db.run('COMMIT');
      return result;
    } catch (error) {
      this.db.run('ROLLBACK');
      throw error;
    }
  }

  save(): void {
    if (!this.db) throw new Error('Database not connected');
    
    const data = this.db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(this.dbPath, buffer);
    
    console.log('[ProjectMemory] Database saved');
  }

  getStats(): { size: number; tables: string[] } {
    if (!this.db) throw new Error('Database not connected');

    const stats = fs.existsSync(this.dbPath) ? fs.statSync(this.dbPath) : { size: 0 };

    const tables = this.query<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
    ).map(t => t.name);

    return { size: stats.size, tables };
  }

  close(): void {
    if (this.db) {
      this.save();
      this.db.close();
      this.db = null;
      console.log('[ProjectMemory] Database closed');
    }
  }
}

let dbInstance: DatabaseConnection | null = null;

export async function getDatabase(dbPath?: string): Promise<DatabaseConnection> {
  if (!dbInstance) {
    const defaultPath = path.join(
      process.env.PROJECT_MEMORY_DB_PATH || path.join(process.cwd(), 'data'),
      'memory.db'
    );
    dbInstance = new DatabaseConnection({ dbPath: dbPath || defaultPath });
    await dbInstance.connect();
    dbInstance.migrate();
  }
  return dbInstance;
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function saveDatabase(): void {
  if (dbInstance) dbInstance.save();
}