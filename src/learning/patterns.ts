/**
 * Project Memory MCP - Pattern Extraction
 * Updated for sql.js compatibility (async)
 */

import { getDatabase, saveDatabase } from '../database/connection';
import * as uuid from 'uuid';

export interface ExtractedPattern {
  type: 'concept' | 'error' | 'success' | 'preference';
  content: string;
  frequency: number;
  confidence: number;
}

/**
 * Extract concepts using simple frequency analysis
 */
export function extractConcepts(text: string, minFrequency: number = 2): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 3 && !isStopWord(t));
  
  const freq: Record<string, number> = {};
  for (const token of tokens) {
    freq[token] = (freq[token] || 0) + 1;
  }
  
  return Object.entries(freq)
    .filter(([_, count]) => count >= minFrequency)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([word]) => word);
}

/**
 * Extract patterns from session
 */
export async function extractSessionPatterns(sessionId: string): Promise<ExtractedPattern[]> {
  const db = await getDatabase();
  
  const messages = db.query<any>(
    `SELECT content, role FROM messages WHERE session_id = ? ORDER BY created_at`,
    [sessionId]
  );
  
  if (messages.length === 0) return [];
  
  const patterns: ExtractedPattern[] = [];
  const allText = messages.map(m => m.content).join(' ');
  
  // Extract concepts
  const concepts = extractConcepts(allText);
  for (const concept of concepts) {
    patterns.push({
      type: 'concept',
      content: concept,
      frequency: 1,
      confidence: 0.6,
    });
  }
  
  // Extract error patterns
  const errorPatterns = detectErrorPatterns(messages);
  patterns.push(...errorPatterns);
  
  // Extract success patterns
  const successPatterns = detectSuccessPatterns(messages);
  patterns.push(...successPatterns);
  
  // Extract preferences
  const preferences = detectPreferences(messages);
  patterns.push(...preferences);
  
  return patterns;
}

function detectErrorPatterns(messages: any[]): ExtractedPattern[] {
  const patterns: ExtractedPattern[] = [];
  
  const errorRegex = [
    /error[:\s]+([^.]+)/gi,
    /exception[:\s]+([^.]+)/gi,
    /failed[:\s]+([^.]+)/gi,
  ];
  
  for (const msg of messages) {
    for (const regex of errorRegex) {
      const matches = msg.content.matchAll(regex);
      for (const match of matches) {
        if (match[1]) {
          patterns.push({
            type: 'error',
            content: match[1].trim(),
            frequency: 1,
            confidence: 0.7,
          });
        }
      }
    }
  }
  
  return patterns.slice(0, 5);
}

function detectSuccessPatterns(messages: any[]): ExtractedPattern[] {
  const patterns: ExtractedPattern[] = [];
  
  const successRegex = [
    /(?:successfully|completed|implemented|created|fixed)\s+([^.]+)/gi,
  ];
  
  for (const msg of messages) {
    if (msg.role === 'assistant') {
      for (const regex of successRegex) {
        const matches = msg.content.matchAll(regex);
        for (const match of matches) {
          if (match[0]) {
            patterns.push({
              type: 'success',
              content: match[0].trim(),
              frequency: 1,
              confidence: 0.8,
            });
          }
        }
      }
    }
  }
  
  return patterns.slice(0, 5);
}

function detectPreferences(messages: any[]): ExtractedPattern[] {
  const patterns: ExtractedPattern[] = [];
  
  const preferenceRegex = [
    /i\s+(?:want|prefer|need|like)\s+([^.]+)/gi,
    /please\s+([^.]+)/gi,
  ];
  
  for (const msg of messages) {
    if (msg.role === 'user') {
      for (const regex of preferenceRegex) {
        const matches = msg.content.matchAll(regex);
        for (const match of matches) {
          if (match[1]) {
            patterns.push({
              type: 'preference',
              content: match[1].trim(),
              frequency: 1,
              confidence: 0.9,
            });
          }
        }
      }
    }
  }
  
  return patterns.slice(0, 5);
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
  'of', 'with', 'by', 'from', 'up', 'about', 'into', 'over', 'after',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has',
  'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
  'may', 'might', 'must', 'shall', 'can', 'need', 'this', 'that',
  'these', 'those', 'i', 'you', 'he', 'she', 'it', 'we', 'they',
  'what', 'which', 'who', 'when', 'where', 'why', 'how', 'all',
]);

function isStopWord(word: string): boolean {
  return STOP_WORDS.has(word);
}

/**
 * Save extracted patterns
 */
export async function savePatterns(projectId: string, sessionId: string, patterns: ExtractedPattern[]): Promise<void> {
  const db = await getDatabase();
  
  db.transaction(() => {
    for (const pattern of patterns) {
      if (pattern.type === 'concept') {
        db.execute(
          `INSERT INTO knowledge_nodes (id, project_id, node_type, name, importance)
           VALUES (?, ?, 'concept', ?, ?)`,
          [uuid.v4(), projectId, pattern.content, pattern.confidence]
        );
      } else {
        db.execute(
          `INSERT INTO learnings (id, project_id, pattern_type, pattern, frequency, confidence)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [uuid.v4(), projectId, pattern.type, pattern.content, pattern.frequency, pattern.confidence]
        );
      }
    }
  });
  
  saveDatabase();
  console.log(`[ProjectMemory] Saved ${patterns.length} patterns from session ${sessionId}`);
}