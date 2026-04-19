/**
 * IDE Log Integration - Layer Builder
 * Process data through memory layers: L0 → L1 → L2 → L3
 * L0: Raw logs (preserve original)
 * L1: Extracted data (structured)
 * L2: Patterns & knowledge
 * L3: Context ready (for AI)
 */

import { getDatabase, saveDatabase } from '../database/connection';
import { parseLog, ParsedLog, ParsedMessage, ParsedCodeChange } from '../parser/logParser';
import { v4 as uuidv4 } from 'uuid';
import * as crypto from 'crypto';

export interface LayerConfig {
  l0PreserveDays: number;      // Keep raw logs for N days
  l1CompressionRatio: number;   // Compress L1 by ratio
  l2PatternThreshold: number;   // Min frequency for patterns
  l3ContextBudget: number;      // Token budget for L3
}

const DEFAULT_CONFIG: LayerConfig = {
  l0PreserveDays: 30,
  l1CompressionRatio: 0.5,
  l2PatternThreshold: 2,
  l3ContextBudget: 2000,
};

export interface LayerResult {
  layer: string;
  processed: number;
  compressed: number;
  stored: number;
  errors: number;
}

/**
 * Layer 0: Raw Log Storage
 * Preserve original log content
 */
export async function processLayer0(parsedLog: ParsedLog): Promise<LayerResult> {
  const db = await getDatabase();
  const result: LayerResult = { layer: 'L0', processed: 0, compressed: 0, stored: 0, errors: 0 };

  try {
    // Store raw content in memory_layers
    const rawContent = JSON.stringify(parsedLog);
    const hash = crypto.createHash('sha256').update(rawContent).digest('hex');

    // Check if already stored
    const existing = db.queryOne<any>(
      'SELECT id FROM memory_layers WHERE layer = "L0" AND content LIKE ?',
      [`%${hash.slice(0, 16)}%`]
    );

    if (existing) {
      result.processed = 1;
      result.compressed = 0;
      return result;
    }

    // Store L0
    db.execute(
      `INSERT INTO memory_layers (id, layer, content, source_id, compressed, created_at)
       VALUES (?, "L0", ?, ?, 0, datetime("now"))`,
      [uuidv4(), rawContent, parsedLog.session_id]
    );

    result.processed = 1;
    result.stored = 1;
    saveDatabase();
  } catch (error: any) {
    result.errors = 1;
    console.error('[LayerBuilder] L0 error:', error.message);
  }

  return result;
}

/**
 * Layer 1: Extracted Data Storage
 * Convert raw logs to structured messages, code changes
 */
export async function processLayer1(parsedLog: ParsedLog): Promise<LayerResult> {
  const db = await getDatabase();
  const result: LayerResult = { layer: 'L1', processed: 0, compressed: 0, stored: 0, errors: 0 };

  try {
    // Store messages
    for (const msg of parsedLog.messages) {
      try {
        // Check duplicate
        const hash = crypto.createHash('sha256').update(msg.content).digest('hex');
        const existing = db.queryOne<any>(
          'SELECT id FROM messages WHERE content = ? AND role = ?',
          [msg.content, msg.role]
        );

        if (!existing) {
          // Create session if needed
          let sessionId = msg.session_id;
          if (!sessionId) {
            sessionId = uuidv4();
            db.execute(
              `INSERT INTO sessions (id, tool_name, model, started_at)
               VALUES (?, ?, ?, datetime("now"))`,
              [sessionId, parsedLog.ide_name, msg.model || 'unknown']
            );
          }

          // Store message
          db.execute(
            `INSERT INTO messages (id, session_id, role, content, token_count, metadata, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [uuidv4(), sessionId, msg.role, msg.content, msg.token_count || 0, JSON.stringify(msg.metadata || {}), msg.timestamp]
          );

          result.stored++;
        } else {
          result.compressed++;
        }
        result.processed++;
      } catch (error: any) {
        result.errors++;
      }
    }

    // Store code changes
    for (const change of parsedLog.codeChanges) {
      try {
        db.execute(
          `INSERT INTO code_changes (id, file_path, operation, diff, created_at)
           VALUES (?, ?, ?, ?, ?)`,
          [uuidv4(), change.file_path, change.operation, change.diff || null, change.timestamp]
        );
        result.stored++;
        result.processed++;
      } catch (error: any) {
        result.errors++;
      }
    }

    // Store L1 summary
    const summary = {
      total_messages: parsedLog.messages.length,
      total_changes: parsedLog.codeChanges.length,
      ide_name: parsedLog.ide_name,
      timestamp: parsedLog.timestamp,
    };

    db.execute(
      `INSERT INTO memory_layers (id, layer, content, source_id, compressed, created_at)
       VALUES (?, "L1", ?, ?, ?, datetime("now"))`,
      [uuidv4(), JSON.stringify(summary), parsedLog.session_id, result.compressed]
    );

    saveDatabase();
  } catch (error: any) {
    result.errors++;
    console.error('[LayerBuilder] L1 error:', error.message);
  }

  return result;
}

/**
 * Layer 2: Pattern & Knowledge Extraction
 * Extract patterns, build knowledge graph
 */
export async function processLayer2(parsedLog: ParsedLog): Promise<LayerResult> {
  const db = await getDatabase();
  const result: LayerResult = { layer: 'L2', processed: 0, compressed: 0, stored: 0, errors: 0 };

  try {
    // Extract patterns from messages
    const patterns = extractPatternsFromMessages(parsedLog.messages);

    for (const pattern of patterns) {
      try {
        // Check if pattern exists
        const existing = db.queryOne<any>(
          'SELECT id, frequency FROM learnings WHERE pattern = ? AND pattern_type = ?',
          [pattern.pattern, pattern.type]
        );

        if (existing) {
          // Update frequency
          db.execute(
            `UPDATE learnings SET frequency = frequency + 1, last_seen = datetime("now")
             WHERE id = ?`,
            [existing.id]
          );
          result.compressed++;
        } else {
          // Create new learning
          db.execute(
            `INSERT INTO learnings (id, project_id, pattern_type, pattern, solution, frequency, confidence, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, datetime("now"))`,
            [uuidv4(), null, pattern.type, pattern.pattern, pattern.solution || null, 1, pattern.confidence || 0.5]
          );
          result.stored++;
        }
        result.processed++;
      } catch (error: any) {
        result.errors++;
      }
    }

    // Build knowledge nodes
    const concepts = extractConceptsFromMessages(parsedLog.messages);

    for (const concept of concepts) {
      try {
        const existing = db.queryOne<any>(
          'SELECT id FROM knowledge_nodes WHERE name = ? AND node_type = "concept"',
          [concept]
        );

        if (!existing) {
          db.execute(
            `INSERT INTO knowledge_nodes (id, project_id, node_type, name, importance, created_at)
             VALUES (?, ?, "concept", ?, ?, datetime("now"))`,
            [uuidv4(), null, concept, 0.5]
          );
          result.stored++;
        }
        result.processed++;
      } catch (error: any) {
        result.errors++;
      }
    }

    // Store L2 summary
    const summary = {
      patterns_found: patterns.length,
      concepts_found: concepts.length,
      ide_name: parsedLog.ide_name,
    };

    db.execute(
      `INSERT INTO memory_layers (id, layer, content, source_id, compressed, created_at)
       VALUES (?, "L2", ?, ?, ?, datetime("now"))`,
      [uuidv4(), JSON.stringify(summary), parsedLog.session_id, result.compressed]
    );

    saveDatabase();
  } catch (error: any) {
    result.errors++;
    console.error('[LayerBuilder] L2 error:', error.message);
  }

  return result;
}

/**
 * Layer 3: Context Ready
 * Select top important items for context
 */
export async function processLayer3(parsedLog: ParsedLog): Promise<LayerResult> {
  const db = await getDatabase();
  const result: LayerResult = { layer: 'L3', processed: 0, compressed: 0, stored: 0, errors: 0 };

  try {
    // Get top knowledge nodes
    const topNodes = db.query<any>(
      `SELECT id, name, content, importance FROM knowledge_nodes
       WHERE importance > 0.5
       ORDER BY importance DESC
       LIMIT 20`
    );

    // Get top learnings
    const topLearnings = db.query<any>(
      `SELECT id, pattern, solution, frequency FROM learnings
       WHERE frequency > 1 AND confidence > 0.5
       ORDER BY frequency DESC, confidence DESC
       LIMIT 10`
    );

    // Build context
    const context = {
      knowledge: topNodes.map(n => ({ name: n.name, importance: n.importance })),
      patterns: topLearnings.map(l => ({ pattern: l.pattern, frequency: l.frequency })),
      ide_source: parsedLog.ide_name,
      timestamp: new Date().toISOString(),
    };

    // Store L3
    db.execute(
      `INSERT INTO memory_layers (id, layer, content, source_id, compressed, created_at)
       VALUES (?, "L3", ?, ?, ?, datetime("now"))`,
      [uuidv4(), JSON.stringify(context), parsedLog.session_id, result.compressed]
    );

    result.processed = topNodes.length + topLearnings.length;
    result.stored = 1;
    saveDatabase();
  } catch (error: any) {
    result.errors++;
    console.error('[LayerBuilder] L3 error:', error.message);
  }

  return result;
}

/**
 * Full pipeline: L0 → L1 → L2 → L3
 */
export async function processAllLayers(parsedLog: ParsedLog): Promise<{
  l0: LayerResult;
  l1: LayerResult;
  l2: LayerResult;
  l3: LayerResult;
}> {
  console.log(`[LayerBuilder] Processing ${parsedLog.source_path} through all layers`);

  const l0 = await processLayer0(parsedLog);
  console.log(`  L0: ${l0.stored} stored, ${l0.errors} errors`);

  const l1 = await processLayer1(parsedLog);
  console.log(`  L1: ${l1.stored} stored, ${l1.compressed} compressed, ${l1.errors} errors`);

  const l2 = await processLayer2(parsedLog);
  console.log(`  L2: ${l2.stored} stored, ${l2.compressed} compressed, ${l2.errors} errors`);

  const l3 = await processLayer3(parsedLog);
  console.log(`  L3: ${l3.processed} processed, ${l3.errors} errors`);

  return { l0, l1, l2, l3 };
}

/**
 * Process multiple logs through layers
 */
export async function batchProcessLayers(parsedLogs: ParsedLog[]): Promise<{
  totalProcessed: number;
  totalStored: number;
  totalCompressed: number;
  totalErrors: number;
  byLayer: { l0: number; l1: number; l2: number; l3: number };
}> {
  const stats = {
    totalProcessed: 0,
    totalStored: 0,
    totalCompressed: 0,
    totalErrors: 0,
    byLayer: { l0: 0, l1: 0, l2: 0, l3: 0 },
  };

  for (const log of parsedLogs) {
    const results = await processAllLayers(log);

    stats.totalProcessed += results.l0.processed + results.l1.processed + results.l2.processed + results.l3.processed;
    stats.totalStored += results.l0.stored + results.l1.stored + results.l2.stored + results.l3.stored;
    stats.totalCompressed += results.l0.compressed + results.l1.compressed + results.l2.compressed + results.l3.compressed;
    stats.totalErrors += results.l0.errors + results.l1.errors + results.l2.errors + results.l3.errors;
    stats.byLayer.l0 += results.l0.stored;
    stats.byLayer.l1 += results.l1.stored;
    stats.byLayer.l2 += results.l2.stored;
    stats.byLayer.l3 += results.l3.stored;
  }

  return stats;
}

/**
 * Extract patterns from messages
 */
function extractPatternsFromMessages(messages: ParsedMessage[]): Array<{
  type: string;
  pattern: string;
  solution?: string;
  confidence: number;
}> {
  const patterns: Array<{ type: string; pattern: string; solution?: string; confidence: number }> = [];

  // Error patterns
  const errorRegex = /error[:\s]+([^.]+)/gi;
  for (const msg of messages) {
    const matches = msg.content.matchAll(errorRegex);
    for (const match of matches) {
      if (match[1]) {
        patterns.push({
          type: 'error',
          pattern: match[1].trim(),
          confidence: 0.7,
        });
      }
    }
  }

  // Success patterns
  const successRegex = /(?:successfully|completed|implemented|created|fixed)\s+([^.]+)/gi;
  for (const msg of messages) {
    if (msg.role === 'assistant') {
      const matches = msg.content.matchAll(successRegex);
      for (const match of matches) {
        if (match[0]) {
          patterns.push({
            type: 'success',
            pattern: match[0].trim(),
            confidence: 0.8,
          });
        }
      }
    }
  }

  // Preference patterns
  const preferenceRegex = /i\s+(?:want|prefer|need|like)\s+([^.]+)/gi;
  for (const msg of messages) {
    if (msg.role === 'user') {
      const matches = msg.content.matchAll(preferenceRegex);
      for (const match of matches) {
        if (match[1]) {
          patterns.push({
            type: 'preference',
            pattern: match[1].trim(),
            confidence: 0.9,
          });
        }
      }
    }
  }

  return patterns;
}

/**
 * Extract concepts from messages (TF-based)
 */
function extractConceptsFromMessages(messages: ParsedMessage[]): string[] {
  const STOP_WORDS = new Set([
    'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
    'of', 'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been',
    'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
    'should', 'may', 'might', 'must', 'can', 'this', 'that', 'these', 'those',
    'i', 'you', 'he', 'she', 'it', 'we', 'they', 'what', 'which', 'who',
  ]);

  const allText = messages.map(m => m.content).join(' ');
  const tokens = allText
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 3 && !STOP_WORDS.has(t));

  const freq: Record<string, number> = {};
  for (const token of tokens) {
    freq[token] = (freq[token] || 0) + 1;
  }

  return Object.entries(freq)
    .filter(([_, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([word]) => word);
}