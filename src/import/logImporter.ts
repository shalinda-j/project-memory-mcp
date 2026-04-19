/**
 * IDE Log Integration - Log Importer
 * Import parsed logs into database
 * Daily limits and queue management
 */

import { getDatabase, saveDatabase } from '../database/connection';
import { parseLog, ParsedLog } from '../parser/logParser';
import { computeHash } from '../parser/logParser';
import { createProject, createSession, saveMessage, saveDecision, saveLearning } from '../tools/memory';
import { v4 as uuidv4 } from 'uuid';

export interface ImportConfig {
  maxFilesPerDay: number;
  maxBytesPerDay: number;
  priority: 'recent' | 'oldest' | 'important';
  enabledIDEs: string[];
}

const DEFAULT_CONFIG: ImportConfig = {
  maxFilesPerDay: 1000,
  maxBytesPerDay: 10 * 1024 * 1024, // 10MB
  priority: 'recent',
  enabledIDEs: ['cursor', 'claude', 'vscode', 'openclaw'],
};

export interface ImportResult {
  filesImported: number;
  messagesImported: number;
  codeChangesImported: number;
  bytesImported: number;
  skipped: number;
  duplicates: number;
}

export interface ImportStatus {
  date: string;
  filesImported: number;
  bytesImported: number;
  remaining: number;
  queue: string[];
}

/**
 * Check if log was already imported
 */
async function wasImported(db: any, filePath: string): Promise<boolean> {
  const hash = computeHash(fs.readFileSync(filePath, 'utf-8'));

  const existing = db.queryOne<any>(
    'SELECT id FROM log_imports WHERE log_hash = ?',
    [hash]
  );

  return !!existing;
}

/**
 * Record import in database
 */
async function recordImport(db: any, filePath: string, status: string, layer: string): Promise<void> {
  const content = fs.readFileSync(filePath, 'utf-8');
  const hash = computeHash(content);
  const stats = fs.statSync(filePath);

  db.execute(
    `INSERT OR IGNORE INTO log_imports (id, log_path, log_hash, import_status, import_date, bytes_imported, layer_reached)
     VALUES (?, ?, ?, ?, datetime("now"), ?, ?)`,
    [uuidv4(), filePath, hash, status, stats.size, layer]
  );
}

/**
 * Import a single parsed log
 */
async function importParsedLog(parsed: ParsedLog): Promise<{
  messages: number;
  codeChanges: number;
  decisions: number;
}> {
  const db = await getDatabase();
  const stats = { messages: 0, codeChanges: 0, decisions: 0 };

  // Create or find project
  let projectId: string | null = null;
  if (parsed.messages.length > 0 && parsed.messages[0].project_id) {
    const existing = db.queryOne<any>(
      'SELECT id FROM projects WHERE path = ?',
      [parsed.messages[0].project_id]
    );
    if (existing) {
      projectId = existing.id;
    } else {
      projectId = await createProject({
        name: `Project from ${parsed.ide_name}`,
        path: parsed.messages[0].project_id,
        description: 'Auto-detected from IDE logs',
      });
    }
  }

  // Create session
  const sessionId = await createSession({
    project_id: projectId || undefined,
    tool_name: parsed.ide_name,
    model: parsed.messages[0]?.model,
  });

  // Import messages
  for (const msg of parsed.messages) {
    await saveMessage({
      session_id: sessionId,
      role: msg.role,
      content: msg.content,
      token_count: msg.token_count || 0,
      metadata: msg.metadata,
    });
    stats.messages++;
  }

  // Import code changes
  for (const change of parsed.codeChanges) {
    db.execute(
      `INSERT INTO code_changes (id, file_path, operation, diff, session_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [uuidv4(), change.file_path, change.operation, change.diff || null, sessionId, change.timestamp]
    );
    stats.codeChanges++;
  }

  // Import decisions
  for (const decision of parsed.decisions) {
    if (projectId) {
      await saveDecision({
        project_id: projectId,
        session_id: sessionId,
        decision: decision.decision,
        rationale: decision.rationale,
        impact: decision.impact || 'medium',
      });
      stats.decisions++;
    }
  }

  saveDatabase();
  return stats;
}

/**
 * Import logs with daily limits
 */
export async function importLogs(
  filePaths: string[],
  config: ImportConfig = DEFAULT_CONFIG
): Promise<ImportResult> {
  const db = await getDatabase();
  const result: ImportResult = {
    filesImported: 0,
    messagesImported: 0,
    codeChangesImported: 0,
    bytesImported: 0,
    skipped: 0,
    duplicates: 0,
  };

  // Get today's imports
  const todayImports = db.queryOne<{ count: number; bytes: number }>(
    `SELECT COUNT(*) as count, SUM(bytes_imported) as bytes 
     FROM log_imports 
     WHERE import_date >= datetime("now", "-24 hours") 
     AND import_status = 'done'`
  );

  const todayCount = todayImports?.count || 0;
  const todayBytes = todayImports?.bytes || 0;

  console.log(`[LogImporter] Today: ${todayCount}/${config.maxFilesPerDay} files, ${todayBytes}/${config.maxBytesPerDay} bytes`);

  // Filter by daily limits
  const available = filePaths.filter(fp => {
    // Check IDE filter
    const ideMatch = config.enabledIDEs.some(ide => fp.includes(ide));
    if (!ideMatch) {
      result.skipped++;
      return false;
    }

    // Check limits
    if (todayCount + result.filesImported >= config.maxFilesPerDay) {
      return false;
    }

    const fileSize = fs.existsSync(fp) ? fs.statSync(fp).size : 0;
    if (todayBytes + result.bytesImported + fileSize > config.maxBytesPerDay) {
      return false;
    }

    return true;
  });

  // Sort by priority
  if (config.priority === 'recent') {
    available.sort((a, b) => {
      const aTime = fs.statSync(a).mtime.getTime();
      const bTime = fs.statSync(b).mtime.getTime();
      return bTime - aTime; // Most recent first
    });
  } else if (config.priority === 'oldest') {
    available.sort((a, b) => {
      const aTime = fs.statSync(a).mtime.getTime();
      const bTime = fs.statSync(b).mtime.getTime();
      return aTime - bTime; // Oldest first
    });
  }

  // Import
  for (const filePath of available) {
    try {
      // Check duplicate
      if (await wasImported(db, filePath)) {
        result.duplicates++;
        continue;
      }

      // Parse
      const parsed = parseLog(filePath);
      if (!parsed || parsed.messages.length === 0) {
        await recordImport(db, filePath, 'skipped', 'L0');
        result.skipped++;
        continue;
      }

      // Import
      const importStats = await importParsedLog(parsed);
      result.messagesImported += importStats.messages;
      result.codeChangesImported += importStats.codeChanges;

      // Record
      await recordImport(db, filePath, 'done', 'L3');
      result.filesImported++;
      result.bytesImported += fs.statSync(filePath).size;

      console.log(`[LogImporter] Imported: ${filePath} (${importStats.messages} msgs)`);
    } catch (error: any) {
      console.error(`[LogImporter] Error importing ${filePath}:`, error.message);
      await recordImport(db, filePath, 'error', 'L0');
      result.skipped++;
    }
  }

  console.log(`[LogImporter] Result: ${result.filesImported} files, ${result.messagesImported} messages`);
  return result;
}

/**
 * Get import status for today
 */
export async function getImportStatus(): Promise<ImportStatus> {
  const db = await getDatabase();

  const today = db.queryOne<{ count: number; bytes: number }>(
    `SELECT COUNT(*) as count, SUM(bytes_imported) as bytes 
     FROM log_imports 
     WHERE import_date >= datetime("now", "-24 hours") 
     AND import_status = 'done'`
  );

  const pending = db.query<{ log_path: string }>(
    `SELECT log_path FROM log_imports 
     WHERE import_status = 'pending' 
     ORDER BY import_date`
  );

  return {
    date: new Date().toISOString().split('T')[0],
    filesImported: today?.count || 0,
    bytesImported: today?.bytes || 0,
    remaining: pending.length,
    queue: pending.map(p => p.log_path),
  };
}

/**
 * Clear import history
 */
export async function clearImportHistory(): Promise<void> {
  const db = await getDatabase();
  db.execute('DELETE FROM log_imports');
  saveDatabase();
  console.log('[LogImporter] Import history cleared');
}

// Import fs for file operations
import * as fs from 'fs';