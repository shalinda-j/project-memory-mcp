/**
 * IDE Log Integration - Extended Database Schema
 * Tables for log tracking, imports, code changes
 */

export const EXTENDED_SCHEMA = `
-- IDE log tracking
CREATE TABLE IF NOT EXISTS log_sources (
    id TEXT PRIMARY KEY,
    ide_name TEXT NOT NULL,
    path TEXT NOT NULL,
    type TEXT NOT NULL,
    enabled INTEGER DEFAULT 1,
    last_scan TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_log_sources_ide ON log_sources(ide_name);
CREATE INDEX IF NOT EXISTS idx_log_sources_enabled ON log_sources(enabled);

-- Import tracking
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

CREATE INDEX IF NOT EXISTS idx_log_imports_hash ON log_imports(log_hash);
CREATE INDEX IF NOT EXISTS idx_log_imports_status ON log_imports(import_status);
CREATE INDEX IF NOT EXISTS idx_log_imports_date ON log_imports(import_date);

-- Memory layers
CREATE TABLE IF NOT EXISTS memory_layers (
    id TEXT PRIMARY KEY,
    layer TEXT NOT NULL,
    content TEXT,
    source_id TEXT,
    compressed INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_memory_layers_layer ON memory_layers(layer);

-- Code changes from logs
CREATE TABLE IF NOT EXISTS code_changes (
    id TEXT PRIMARY KEY,
    file_path TEXT NOT NULL,
    operation TEXT NOT NULL,
    diff TEXT,
    session_id TEXT,
    project_id TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_code_changes_file ON code_changes(file_path);
CREATE INDEX IF NOT EXISTS idx_code_changes_session ON code_changes(session_id);

-- File operations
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

CREATE INDEX IF NOT EXISTS idx_file_ops_file ON file_operations(file_path);

-- Search history
CREATE TABLE IF NOT EXISTS search_history (
    id TEXT PRIMARY KEY,
    query TEXT NOT NULL,
    results_count INTEGER,
    session_id TEXT,
    ide_name TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_search_history_query ON search_history(query);

-- Cross-IDE session mapping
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

CREATE INDEX IF NOT EXISTS idx_ide_sessions_ide ON ide_sessions(ide_name);
CREATE INDEX IF NOT EXISTS idx_ide_sessions_project ON ide_sessions(project_id);
`;