/**
 * Project Memory MCP - Knowledge Compression
 * Updated for sql.js compatibility (async)
 */

import { getDatabase, saveDatabase } from '../database/connection';
import * as uuid from 'uuid';

export interface CompressionConfig {
  afterHours: number;
  keepRecentMessages: number;
  maxSummaryLength: number;
}

const DEFAULT_CONFIG: CompressionConfig = {
  afterHours: 24,
  keepRecentMessages: 10,
  maxSummaryLength: 500,
};

/**
 * Compress old sessions
 */
export async function compressOldSessions(config: CompressionConfig = DEFAULT_CONFIG): Promise<{
  compressed: number;
  savedMessages: number;
  savedBytes: number;
}> {
  const db = await getDatabase();
  
  // Find old sessions
  const oldSessions = db.query<any>(
    `SELECT id, project_id, started_at, ended_at 
     FROM sessions 
     WHERE ended_at IS NOT NULL 
     AND ended_at < datetime('now', '-${config.afterHours} hours')
     AND summary IS NULL`
  );
  
  let compressed = 0;
  let savedMessages = 0;
  let savedBytes = 0;
  
  for (const session of oldSessions) {
    const messages = db.query<any>(
      `SELECT id, content, role, token_count FROM messages 
       WHERE session_id = ? 
       ORDER BY created_at`,
      [session.id]
    );
    
    if (messages.length <= config.keepRecentMessages) continue;
    
    const summary = generateSummary(messages, config.maxSummaryLength);
    const messagesToDelete = messages.slice(0, -config.keepRecentMessages);
    const bytesSaved = messagesToDelete.reduce((sum, m) => sum + m.content.length, 0);
    
    db.transaction(() => {
      db.execute(
        'UPDATE sessions SET summary = ? WHERE id = ?',
        [summary, session.id]
      );
      
      for (const msg of messagesToDelete) {
        db.execute('DELETE FROM messages WHERE id = ?', [msg.id]);
      }
      
      // Save key decisions
      const deletedContent = messagesToDelete.map(m => m.content).join('\n');
      const decisions = extractDecisions(deletedContent);
      for (const decision of decisions) {
        db.execute(
          `INSERT INTO decisions (id, project_id, session_id, decision, impact)
           VALUES (?, ?, ?, ?, 'medium')`,
          [uuid.v4(), session.project_id, session.id, decision]
        );
      }
    });
    
    compressed++;
    savedMessages += messagesToDelete.length;
    savedBytes += bytesSaved;
  }
  
  saveDatabase();
  console.log(`[ProjectMemory] Compression: ${compressed} sessions, ${savedMessages} messages, ${savedBytes} bytes saved`);
  
  return { compressed, savedMessages, savedBytes };
}

function generateSummary(messages: any[], maxLength: number): string {
  const keyPhrases: string[] = [];
  
  for (const msg of messages) {
    if (msg.role === 'user') {
      const question = extractFirstSentence(msg.content);
      if (question) keyPhrases.push(`Q: ${question}`);
    }
  }
  
  for (const msg of messages) {
    if (msg.role === 'assistant') {
      const actions = extractActions(msg.content);
      keyPhrases.push(...actions.slice(0, 2));
    }
  }
  
  let summary = keyPhrases.join('\n');
  if (summary.length > maxLength) {
    summary = summary.substring(0, maxLength - 3) + '...';
  }
  
  return summary || 'Session completed without significant actions.';
}

function extractFirstSentence(text: string): string {
  const match = text.match(/^[^.!?]+[.!?]/);
  return match ? match[0].trim() : text.substring(0, 100);
}

function extractActions(text: string): string[] {
  const actions: string[] = [];
  const actionRegex = /(?:created|added|implemented|fixed|updated|deleted)\s+([^.]+)/gi;
  
  const matches = text.matchAll(actionRegex);
  for (const match of matches) {
    if (match[0]) {
      actions.push(`- ${match[0].trim()}`);
    }
  }
  
  return actions;
}

function extractDecisions(text: string): string[] {
  const decisions: string[] = [];
  const decisionRegex = /(?:decided|chose|selected|opted)\s+to\s+([^.]+)/gi;
  
  const matches = text.matchAll(decisionRegex);
  for (const match of matches) {
    if (match[1]) {
      decisions.push(match[1].trim());
    }
  }
  
  return decisions;
}

/**
 * Get session summary
 */
export async function getSessionSummary(sessionId: string): Promise<string | null> {
  const db = await getDatabase();
  
  const session = db.queryOne<any>(
    'SELECT summary, started_at, ended_at FROM sessions WHERE id = ?',
    [sessionId]
  );
  
  if (!session) return null;
  
  if (session.summary) {
    return session.summary;
  }
  
  const messages = db.query<any>(
    `SELECT content, role FROM messages WHERE session_id = ? ORDER BY created_at`,
    [sessionId]
  );
  
  return generateSummary(messages, DEFAULT_CONFIG.maxSummaryLength);
}