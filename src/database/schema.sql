-- Project Memory MCP Database Schema
-- Version: 1.0.0
-- SQLite Optimized for Storage-First Design

-- Enable WAL mode for better concurrent reads
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA cache_size = -64000;
PRAGMA foreign_keys = ON;

-- ============================================
-- PROJECT MANAGEMENT
-- ============================================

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

CREATE INDEX IF NOT EXISTS idx_projects_name ON projects(name);
CREATE INDEX IF NOT EXISTS idx_projects_path ON projects(path);

-- ============================================
-- SESSION TRACKING
-- ============================================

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

CREATE INDEX IF NOT EXISTS idx_sessions_project ON sessions(project_id);
CREATE INDEX IF NOT EXISTS idx_sessions_tool ON sessions(tool_name);
CREATE INDEX IF NOT EXISTS idx_sessions_started ON sessions(started_at);

-- ============================================
-- MESSAGE HISTORY
-- ============================================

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

CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id);
CREATE INDEX IF NOT EXISTS idx_messages_role ON messages(role);
CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at);

-- Full-text search index for messages
CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
    content,
    content='messages',
    content_rowid='rowid',
    tokenize='porter unicode61'
);

-- ============================================
-- DECISIONS
-- ============================================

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

CREATE INDEX IF NOT EXISTS idx_decisions_project ON decisions(project_id);
CREATE INDEX IF NOT EXISTS idx_decisions_impact ON decisions(impact);
CREATE INDEX IF NOT EXISTS idx_decisions_created ON decisions(created_at);

-- ============================================
-- LEARNINGS
-- ============================================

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

CREATE INDEX IF NOT EXISTS idx_learnings_project ON learnings(project_id);
CREATE INDEX IF NOT EXISTS idx_learnings_type ON learnings(pattern_type);
CREATE INDEX IF NOT EXISTS idx_learnings_frequency ON learnings(frequency DESC);

-- ============================================
-- CODE CONTEXT
-- ============================================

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

CREATE INDEX IF NOT EXISTS idx_code_project ON code_context(project_id);
CREATE INDEX IF NOT EXISTS idx_code_path ON code_context(file_path);
CREATE INDEX IF NOT EXISTS idx_code_importance ON code_context(importance DESC);

-- ============================================
-- EMBEDDINGS (Pre-computed)
-- ============================================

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

CREATE INDEX IF NOT EXISTS idx_embeddings_hash ON embeddings(content_hash);
CREATE INDEX IF NOT EXISTS idx_embeddings_type ON embeddings(content_type);
CREATE INDEX IF NOT EXISTS idx_embeddings_ref ON embeddings(reference_id);

-- ============================================
-- KNOWLEDGE GRAPH
-- ============================================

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

CREATE INDEX IF NOT EXISTS idx_knodes_project ON knowledge_nodes(project_id);
CREATE INDEX IF NOT EXISTS idx_knodes_type ON knowledge_nodes(node_type);
CREATE INDEX IF NOT EXISTS idx_knodes_importance ON knowledge_nodes(importance DESC);
CREATE INDEX IF NOT EXISTS idx_knodes_name ON knowledge_nodes(name);

-- Full-text search for knowledge
CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_fts USING fts5(
    name,
    content,
    content='knowledge_nodes',
    content_rowid='rowid',
    tokenize='porter unicode61'
);

-- Knowledge edges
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

CREATE INDEX IF NOT EXISTS idx_kedges_source ON knowledge_edges(source_id);
CREATE INDEX IF NOT EXISTS idx_kedges_target ON knowledge_edges(target_id);
CREATE INDEX IF NOT EXISTS idx_kedges_rel ON knowledge_edges(relationship);

-- ============================================
-- IMPORTANCE HISTORY
-- ============================================

CREATE TABLE IF NOT EXISTS importance_history (
    id TEXT PRIMARY KEY,
    node_id TEXT NOT NULL,
    node_type TEXT NOT NULL,
    old_score REAL,
    new_score REAL,
    reason TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_importance_node ON importance_history(node_id);
CREATE INDEX IF NOT EXISTS idx_importance_created ON importance_history(created_at);

-- ============================================
-- SETTINGS
-- ============================================

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
);

-- Default settings
INSERT OR IGNORE INTO settings (key, value) VALUES 
    ('embedding_model', 'all-MiniLM-L6-v2'),
    ('embedding_dim', '384'),
    ('importance_decay_rate', '0.995'),
    ('importance_access_boost', '0.1'),
    ('importance_connection_boost', '0.05'),
    ('prune_threshold', '0.1'),
    ('prune_age_days', '7'),
    ('compress_after_hours', '24'),
    ('pattern_extract_interval', '300000'),
    ('compress_interval', '3600000'),
    ('importance_interval', '21600000');

-- ============================================
-- VIEWS
-- ============================================

CREATE VIEW IF NOT EXISTS v_important_context AS
SELECT 
    'knowledge' as source,
    kn.id,
    kn.name,
    kn.content,
    kn.importance,
    kn.last_accessed
FROM knowledge_nodes kn
WHERE kn.importance > 0.5
UNION ALL
SELECT 
    'learning' as source,
    l.id,
    l.pattern as name,
    l.solution as content,
    l.confidence as importance,
    l.last_seen as last_accessed
FROM learnings l
WHERE l.confidence > 0.5
ORDER BY importance DESC, last_accessed DESC;

CREATE VIEW IF NOT EXISTS v_project_activity AS
SELECT 
    p.id as project_id,
    p.name as project_name,
    COUNT(DISTINCT s.id) as total_sessions,
    COUNT(DISTINCT m.id) as total_messages,
    COUNT(DISTINCT d.id) as total_decisions,
    COUNT(DISTINCT l.id) as total_learnings,
    MAX(s.started_at) as last_session
FROM projects p
LEFT JOIN sessions s ON p.id = s.project_id
LEFT JOIN messages m ON s.id = m.session_id
LEFT JOIN decisions d ON p.id = d.project_id
LEFT JOIN learnings l ON p.id = l.project_id
GROUP BY p.id, p.name;