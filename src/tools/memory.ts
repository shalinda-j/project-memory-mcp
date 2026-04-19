/**
 * Project Memory MCP - MCP Tools Implementation
 * 5 core tools: save, recall, search, summarize, learn
 * Updated for sql.js compatibility
 */

import { v4 as uuidv4 } from 'uuid';
import { getDatabase, saveDatabase } from '../database/connection';

// ============================================
// TYPES
// ============================================

export interface Message {
  id?: string;
  session_id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  token_count?: number;
  metadata?: Record<string, any>;
}

export interface Decision {
  id?: string;
  project_id: string;
  session_id?: string;
  decision: string;
  rationale?: string;
  context?: string;
  impact?: 'high' | 'medium' | 'low';
  made_by?: 'user' | 'agent';
  confidence?: number;
  metadata?: Record<string, any>;
}

export interface Learning {
  id?: string;
  project_id: string;
  pattern_type: 'success' | 'error' | 'preference' | 'anti-pattern';
  pattern: string;
  solution?: string;
  frequency?: number;
  confidence?: number;
  metadata?: Record<string, any>;
}

export interface Project {
  id?: string;
  name: string;
  path?: string;
  description?: string;
  tech_stack?: string[];
  metadata?: Record<string, any>;
}

export interface Session {
  id?: string;
  project_id?: string;
  tool_name: string;
  model?: string;
  started_at?: string;
  ended_at?: string;
  summary?: string;
  metadata?: Record<string, any>;
}

export interface SearchResult {
  id: string;
  type: string;
  content: string;
  score: number;
  metadata?: Record<string, any>;
}

// Helper to parse JSON safely
function safeParse<T>(json: string | null, fallback: T): T {
  if (!json) return fallback;
  try {
    return JSON.parse(json);
  } catch {
    return fallback;
  }
}

// ============================================
// PROJECT TOOLS
// ============================================

export async function createProject(project: Project): Promise<string> {
  const db = await getDatabase();
  const id = project.id || uuidv4();
  
  db.execute(
    `INSERT INTO projects (id, name, path, description, tech_stack, metadata)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      id,
      project.name,
      project.path || null,
      project.description || null,
      JSON.stringify(project.tech_stack || []),
      JSON.stringify(project.metadata || {}),
    ]
  );
  
  saveDatabase();
  return id;
}

export async function getProject(projectId: string): Promise<Project | null> {
  const db = await getDatabase();
  const row = db.queryOne<any>(
    'SELECT * FROM projects WHERE id = ?',
    [projectId]
  );
  
  if (!row) return null;
  
  return {
    id: row.id,
    name: row.name,
    path: row.path,
    description: row.description,
    tech_stack: safeParse(row.tech_stack, []),
    metadata: safeParse(row.metadata, {}),
  };
}

export async function listProjects(): Promise<Project[]> {
  const db = await getDatabase();
  const rows = db.query<any>('SELECT * FROM projects ORDER BY updated_at DESC');
  
  return rows.map(row => ({
    id: row.id,
    name: row.name,
    path: row.path,
    description: row.description,
    tech_stack: safeParse(row.tech_stack, []),
    metadata: safeParse(row.metadata, {}),
  }));
}

// ============================================
// SESSION TOOLS
// ============================================

export async function createSession(session: Session): Promise<string> {
  const db = await getDatabase();
  const id = session.id || uuidv4();
  
  db.execute(
    `INSERT INTO sessions (id, project_id, tool_name, model, metadata)
     VALUES (?, ?, ?, ?, ?)`,
    [
      id,
      session.project_id || null,
      session.tool_name,
      session.model || null,
      JSON.stringify(session.metadata || {}),
    ]
  );
  
  saveDatabase();
  return id;
}

export async function endSession(sessionId: string, summary?: string): Promise<void> {
  const db = await getDatabase();
  
  db.execute(
    `UPDATE sessions 
     SET ended_at = datetime('now'), summary = ?
     WHERE id = ?`,
    [summary || null, sessionId]
  );
  
  saveDatabase();
}

export async function getSessionStats(sessionId: string): Promise<{
  message_count: number;
  token_count: number;
  duration_minutes: number;
}> {
  const db = await getDatabase();
  
  const stats = db.queryOne<any>(
    `SELECT 
       COUNT(*) as message_count,
       SUM(token_count) as token_count
     FROM messages WHERE session_id = ?`,
    [sessionId]
  );
  
  const session = db.queryOne<any>(
    'SELECT started_at, ended_at FROM sessions WHERE id = ?',
    [sessionId]
  );
  
  let duration = 0;
  if (session) {
    const start = new Date(session.started_at);
    const end = session.ended_at ? new Date(session.ended_at) : new Date();
    duration = Math.floor((end.getTime() - start.getTime()) / 60000);
  }
  
  return {
    message_count: stats?.message_count || 0,
    token_count: stats?.token_count || 0,
    duration_minutes: duration,
  };
}

// ============================================
// MEMORY SAVE TOOL
// ============================================

export async function saveMessage(message: Message): Promise<string> {
  const db = await getDatabase();
  const id = message.id || uuidv4();
  
  db.execute(
    `INSERT INTO messages (id, session_id, role, content, token_count, metadata)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      id,
      message.session_id,
      message.role,
      message.content,
      message.token_count || 0,
      JSON.stringify(message.metadata || {}),
    ]
  );
  
  // Update session message count
  db.execute(
    `UPDATE sessions 
     SET message_count = message_count + 1,
         token_count = token_count + ?
     WHERE id = ?`,
    [message.token_count || 0, message.session_id]
  );
  
  saveDatabase();
  return id;
}

export async function saveDecision(decision: Decision): Promise<string> {
  const db = await getDatabase();
  const id = decision.id || uuidv4();
  
  db.execute(
    `INSERT INTO decisions (id, project_id, session_id, decision, rationale, 
     context, impact, made_by, confidence, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      decision.project_id,
      decision.session_id || null,
      decision.decision,
      decision.rationale || null,
      decision.context || null,
      decision.impact || 'medium',
      decision.made_by || 'agent',
      decision.confidence || 0.5,
      JSON.stringify(decision.metadata || {}),
    ]
  );
  
  saveDatabase();
  return id;
}

export async function saveLearning(learning: Learning): Promise<string> {
  const db = await getDatabase();
  const id = learning.id || uuidv4();
  
  // Check if pattern already exists
  const existing = db.queryOne<any>(
    `SELECT id, frequency FROM learnings 
     WHERE project_id = ? AND pattern_type = ? AND pattern = ?`,
    [learning.project_id, learning.pattern_type, learning.pattern]
  );
  
  if (existing) {
    // Update frequency
    db.execute(
      `UPDATE learnings 
       SET frequency = frequency + 1, 
           last_seen = datetime('now'),
           confidence = ?
       WHERE id = ?`,
      [learning.confidence || 0.6, existing.id]
    );
    saveDatabase();
    return existing.id;
  }
  
  // Create new learning
  db.execute(
    `INSERT INTO learnings (id, project_id, pattern_type, pattern, solution, 
     frequency, confidence, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      learning.project_id,
      learning.pattern_type,
      learning.pattern,
      learning.solution || null,
      learning.frequency || 1,
      learning.confidence || 0.5,
      JSON.stringify(learning.metadata || {}),
    ]
  );
  
  saveDatabase();
  return id;
}

// ============================================
// MEMORY RECALL TOOL
// ============================================

export async function recallContext(
  projectId: string,
  limit: number = 10
): Promise<{
  decisions: Decision[];
  learnings: Learning[];
  recentMessages: Message[];
}> {
  const db = await getDatabase();
  
  // Get recent decisions
  const decisionRows = db.query<any>(
    `SELECT * FROM decisions 
     WHERE project_id = ? 
     ORDER BY created_at DESC 
     LIMIT ?`,
    [projectId, limit]
  );
  
  const decisions: Decision[] = decisionRows.map(row => ({
    id: row.id,
    project_id: row.project_id,
    session_id: row.session_id,
    decision: row.decision,
    rationale: row.rationale,
    context: row.context,
    impact: row.impact,
    made_by: row.made_by,
    confidence: row.confidence,
    metadata: safeParse(row.metadata, {}),
  }));
  
  // Get top learnings
  const learningRows = db.query<any>(
    `SELECT * FROM learnings 
     WHERE project_id = ? 
     ORDER BY frequency DESC, confidence DESC 
     LIMIT ?`,
    [projectId, limit]
  );
  
  const learnings: Learning[] = learningRows.map(row => ({
    id: row.id,
    project_id: row.project_id,
    pattern_type: row.pattern_type,
    pattern: row.pattern,
    solution: row.solution,
    frequency: row.frequency,
    confidence: row.confidence,
    metadata: safeParse(row.metadata, {}),
  }));
  
  // Get recent messages from project sessions
  const messageRows = db.query<any>(
    `SELECT m.* FROM messages m
     JOIN sessions s ON m.session_id = s.id
     WHERE s.project_id = ?
     ORDER BY m.created_at DESC
     LIMIT ?`,
    [projectId, limit * 2]
  );
  
  const recentMessages: Message[] = messageRows.map(row => ({
    id: row.id,
    session_id: row.session_id,
    role: row.role,
    content: row.content,
    token_count: row.token_count,
    metadata: safeParse(row.metadata, {}),
  }));
  
  return { decisions, learnings, recentMessages };
}

// ============================================
// MEMORY SEARCH TOOL (Keyword-based for sql.js)
// ============================================

export async function searchMemory(
  query: string,
  projectId: string,
  limit: number = 10
): Promise<SearchResult[]> {
  const db = await getDatabase();
  
  const results: SearchResult[] = [];
  
  // Search messages using LIKE (sql.js doesn't support FTS5)
  const messageRows = db.query<any>(
    `SELECT m.id, m.content, m.role, m.created_at
     FROM messages m
     JOIN sessions s ON m.session_id = s.id
     WHERE s.project_id = ? AND m.content LIKE ?
     ORDER BY m.created_at DESC
     LIMIT ?`,
    [projectId, `%${query}%`, limit]
  );
  
  for (const row of messageRows) {
    results.push({
      id: row.id,
      type: 'message',
      content: row.content,
      score: 1.0,
      metadata: { role: row.role, created_at: row.created_at },
    });
  }
  
  // Search knowledge nodes
  const knowledgeRows = db.query<any>(
    `SELECT id, name, content, node_type, importance
     FROM knowledge_nodes
     WHERE project_id = ? AND (name LIKE ? OR content LIKE ?)
     ORDER BY importance DESC
     LIMIT ?`,
    [projectId, `%${query}%`, `%${query}%`, limit / 2]
  );
  
  for (const row of knowledgeRows) {
    results.push({
      id: row.id,
      type: 'knowledge',
      content: `${row.name}: ${row.content || ''}`,
      score: row.importance || 0.5,
      metadata: { node_type: row.node_type },
    });
  }
  
  // Search decisions
  const decisionRows = db.query<any>(
    `SELECT id, decision, rationale, impact, created_at
     FROM decisions
     WHERE project_id = ? AND (decision LIKE ? OR rationale LIKE ?)
     ORDER BY created_at DESC
     LIMIT ?`,
    [projectId, `%${query}%`, `%${query}%`, limit / 2]
  );
  
  for (const row of decisionRows) {
    results.push({
      id: row.id,
      type: 'decision',
      content: row.decision,
      score: 1.0,
      metadata: { rationale: row.rationale, impact: row.impact },
    });
  }
  
  // Sort by score
  results.sort((a, b) => b.score - a.score);
  
  return results.slice(0, limit);
}

// ============================================
// MEMORY SUMMARIZE TOOL
// ============================================

export async function summarizeProject(
  projectId: string,
  scope: 'full' | 'recent' | 'decisions' | 'learnings' = 'full'
): Promise<{
  project: Project | null;
  summary: string;
  stats: {
    total_sessions: number;
    total_messages: number;
    total_decisions: number;
    total_learnings: number;
  };
}> {
  const db = await getDatabase();
  
  const project = await getProject(projectId);
  
  // Get stats
  const sessionStats = db.queryOne<any>(
    `SELECT COUNT(*) as total_sessions FROM sessions WHERE project_id = ?`,
    [projectId]
  );
  
  const messageStats = db.queryOne<any>(
    `SELECT COUNT(*) as total_messages FROM messages m
     JOIN sessions s ON m.session_id = s.id
     WHERE s.project_id = ?`,
    [projectId]
  );
  
  const decisionStats = db.queryOne<any>(
    `SELECT COUNT(*) as total_decisions FROM decisions WHERE project_id = ?`,
    [projectId]
  );
  
  const learningStats = db.queryOne<any>(
    `SELECT COUNT(*) as total_learnings FROM learnings WHERE project_id = ?`,
    [projectId]
  );
  
  const stats = {
    total_sessions: sessionStats?.total_sessions || 0,
    total_messages: messageStats?.total_messages || 0,
    total_decisions: decisionStats?.total_decisions || 0,
    total_learnings: learningStats?.total_learnings || 0,
  };
  
  let summaryParts: string[] = [];
  
  if (scope === 'full' || scope === 'decisions') {
    const decisionRows = db.query<any>(
      `SELECT decision, impact FROM decisions 
       WHERE project_id = ? 
       ORDER BY created_at DESC 
       LIMIT 5`,
      [projectId]
    );
    
    if (decisionRows.length > 0) {
      summaryParts.push(`Key Decisions:\n${decisionRows.map(d => `- [${d.impact}] ${d.decision}`).join('\n')}`);
    }
  }
  
  if (scope === 'full' || scope === 'learnings') {
    const learningRows = db.query<any>(
      `SELECT pattern_type, pattern, solution FROM learnings 
       WHERE project_id = ? 
       ORDER BY frequency DESC 
       LIMIT 5`,
      [projectId]
    );
    
    if (learningRows.length > 0) {
      summaryParts.push(`Learned Patterns:\n${learningRows.map(l => `- [${l.pattern_type}] ${l.pattern}`).join('\n')}`);
    }
  }
  
  if (scope === 'recent') {
    const recentSession = db.queryOne<any>(
      `SELECT id, started_at, summary FROM sessions 
       WHERE project_id = ? 
       ORDER BY started_at DESC 
       LIMIT 1`,
      [projectId]
    );
    
    if (recentSession) {
      summaryParts.push(`Last Session: ${recentSession.started_at}\nSummary: ${recentSession.summary || 'No summary available'}`);
    }
  }
  
  const summary = summaryParts.join('\n\n');
  
  return {
    project,
    summary,
    stats,
  };
}

// ============================================
// MEMORY LEARN TOOL (Pattern Extraction)
// ============================================

export async function extractPatterns(sessionId: string): Promise<Learning[]> {
  const db = await getDatabase();
  
  // Get session messages
  const messages = db.query<any>(
    `SELECT content, role FROM messages 
     WHERE session_id = ? 
     ORDER BY created_at`,
    [sessionId]
  );
  
  const session = db.queryOne<any>(
    'SELECT project_id FROM sessions WHERE id = ?',
    [sessionId]
  );
  
  if (!session || messages.length === 0) return [];
  
  const projectId = session.project_id;
  const learnings: Learning[] = [];
  
  // Simple pattern extraction (no GPU)
  
  // 1. Error patterns
  const errorPatterns = extractErrorPatterns(messages);
  for (const pattern of errorPatterns) {
    const learning = await saveLearning({
      project_id: projectId,
      pattern_type: 'error',
      pattern: pattern.pattern,
      solution: pattern.solution,
      confidence: 0.7,
    });
    learnings.push({
      id: learning,
      project_id: projectId,
      pattern_type: 'error',
      pattern: pattern.pattern,
      solution: pattern.solution,
    });
  }
  
  // 2. Success patterns
  const successPatterns = extractSuccessPatterns(messages);
  for (const pattern of successPatterns) {
    const learning = await saveLearning({
      project_id: projectId,
      pattern_type: 'success',
      pattern: pattern.pattern,
      solution: pattern.solution,
      confidence: 0.8,
    });
    learnings.push({
      id: learning,
      project_id: projectId,
      pattern_type: 'success',
      pattern: pattern.pattern,
      solution: pattern.solution,
    });
  }
  
  return learnings;
}

function extractErrorPatterns(messages: any[]): { pattern: string; solution?: string }[] {
  const patterns: { pattern: string; solution?: string }[] = [];
  
  const errorRegex = /error|exception|failed|bug|issue|fix/i;
  const solutionRegex = /fixed|resolved|solved|solution|working now/i;
  
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (errorRegex.test(msg.content)) {
      let solution: string | undefined;
      for (let j = i + 1; j < messages.length; j++) {
        if (solutionRegex.test(messages[j].content)) {
          solution = messages[j].content.substring(0, 200);
          break;
        }
      }
      
      const errorMatch = msg.content.match(/error[:\s]+([^.]+)/i);
      const pattern = errorMatch ? errorMatch[1] : msg.content.substring(0, 100);
      
      patterns.push({ pattern, solution });
    }
  }
  
  return patterns.slice(0, 5);
}

function extractSuccessPatterns(messages: any[]): { pattern: string; solution?: string }[] {
  const patterns: { pattern: string; solution?: string }[] = [];
  
  const successRegex = /completed|implemented|added|created|working|success/i;
  
  for (const msg of messages) {
    if (successRegex.test(msg.content) && msg.role === 'assistant') {
      const match = msg.content.match(/(?:completed|implemented|added|created)\s+([^.]+)/i);
      if (match) {
        patterns.push({
          pattern: `Successfully ${match[0]}`,
          solution: msg.content.substring(0, 200),
        });
      }
    }
  }
  
  return patterns.slice(0, 5);
}