/**
 * IDE Log Integration - Log Parser
 * Parse different IDE log formats
 * Supports: Cursor, VS Code, Claude Desktop, OpenClaw
 */

import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

export interface ParsedMessage {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  timestamp: string;
  ide_name: string;
  session_id?: string;
  project_id?: string;
  model?: string;
  token_count?: number;
  metadata?: Record<string, any>;
}

export interface ParsedCodeChange {
  file_path: string;
  operation: 'create' | 'edit' | 'delete';
  diff?: string;
  timestamp: string;
  ide_name: string;
  session_id?: string;
}

export interface ParsedDecision {
  decision: string;
  rationale?: string;
  impact?: 'high' | 'medium' | 'low';
  timestamp: string;
  ide_name: string;
  session_id?: string;
}

export interface ParsedLog {
  ide_name: string;
  source_path: string;
  messages: ParsedMessage[];
  codeChanges: ParsedCodeChange[];
  decisions: ParsedDecision[];
  session_id: string;
  timestamp: string;
}

/**
 * Compute SHA-256 hash of content
 */
export function computeHash(content: string): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

/**
 * Detect log format from file extension and content
 */
export function detectFormat(filePath: string): 'cursor' | 'claude' | 'vscode' | 'openclaw' | 'unknown' {
  const ext = path.extname(filePath);
  const basename = path.basename(filePath);
  const dirname = path.dirname(filePath);

  // By path
  if (dirname.includes('.cursor')) return 'cursor';
  if (dirname.includes('.claude')) return 'claude';
  if (dirname.includes('.vscode') || dirname.includes('Code')) return 'vscode';
  if (dirname.includes('.openclaw') || dirname.includes('openclaw')) return 'openclaw';

  // By filename
  if (basename.includes('chat_history')) return 'cursor';
  if (basename.includes('claude_desktop')) return 'claude';
  if (basename.includes('session')) return 'openclaw';

  // By content
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    if (content.includes('"sessionId"') && content.includes('"messages"')) return 'cursor';
    if (content.includes('"conversations"') && content.includes('"human"')) return 'claude';
    if (content.includes('"sessionKey"')) return 'openclaw';
  } catch {}

  return 'unknown';
}

/**
 * Parse Cursor IDE log format
 */
export function parseCursorLog(filePath: string): ParsedLog {
  const content = fs.readFileSync(filePath, 'utf-8');
  const data = JSON.parse(content);

  const messages: ParsedMessage[] = [];
  const codeChanges: ParsedCodeChange[] = [];
  const decisions: ParsedDecision[] = [];

  const sessionId = data.sessionId || computeHash(filePath);
  const timestamp = data.timestamp || fs.statSync(filePath).mtime.toISOString();

  // Parse messages
  if (data.messages && Array.isArray(data.messages)) {
    for (const msg of data.messages) {
      messages.push({
        id: computeHash(msg.content + timestamp),
        role: msg.role as any,
        content: msg.content,
        timestamp: msg.timestamp || timestamp,
        ide_name: 'cursor',
        session_id: sessionId,
        project_id: data.project,
        model: data.model,
        token_count: msg.tokens,
        metadata: { source_file: filePath },
      });

      // Parse code changes
      if (msg.codeChanges && Array.isArray(msg.codeChanges)) {
        for (const change of msg.codeChanges) {
          codeChanges.push({
            file_path: change.file,
            operation: change.operation as any,
            diff: change.diff,
            timestamp: timestamp,
            ide_name: 'cursor',
            session_id: sessionId,
          });
        }
      }
    }
  }

  return {
    ide_name: 'cursor',
    source_path: filePath,
    messages,
    codeChanges,
    decisions,
    session_id: sessionId,
    timestamp,
  };
}

/**
 * Parse Claude Desktop log format
 */
export function parseClaudeLog(filePath: string): ParsedLog {
  const content = fs.readFileSync(filePath, 'utf-8');
  const data = JSON.parse(content);

  const messages: ParsedMessage[] = [];
  const codeChanges: ParsedCodeChange[] = [];
  const decisions: ParsedDecision[] = [];

  const timestamp = fs.statSync(filePath).mtime.toISOString();

  // Parse conversations
  if (data.conversations && Array.isArray(data.conversations)) {
    for (const conv of data.conversations) {
      const sessionId = conv.id || computeHash(filePath + conv.created_at);

      if (conv.messages && Array.isArray(conv.messages)) {
        for (const msg of conv.messages) {
          const role = msg.role === 'human' ? 'user' : 'assistant';

          messages.push({
            id: computeHash(msg.content + conv.created_at),
            role: role as any,
            content: msg.content,
            timestamp: conv.created_at || timestamp,
            ide_name: 'claude',
            session_id: sessionId,
            metadata: {
              source_file: filePath,
              tool_calls: msg.tool_calls,
            },
          });

          // Parse tool calls for code changes
          if (msg.tool_calls && Array.isArray(msg.tool_calls)) {
            for (const tool of msg.tool_calls) {
              if (tool.function?.name === 'write_file' || tool.function?.name === 'edit_file') {
                const args = JSON.parse(tool.function.arguments || '{}');
                codeChanges.push({
                  file_path: args.file_path || args.path,
                  operation: tool.function.name === 'write_file' ? 'create' : 'edit',
                  diff: args.content || args.diff,
                  timestamp: conv.created_at || timestamp,
                  ide_name: 'claude',
                  session_id: sessionId,
                });
              }
            }
          }
        }
      }

      // Parse metadata for decisions
      if (conv.metadata?.files_modified) {
        // Decisions are implicit in Claude - extract from content patterns
      }
    }
  }

  return {
    ide_name: 'claude',
    source_path: filePath,
    messages,
    codeChanges,
    decisions,
    session_id: computeHash(filePath),
    timestamp,
  };
}

/**
 * Parse OpenClaw session format (JSONL)
 */
export function parseOpenClawLog(filePath: string): ParsedLog {
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n').filter(l => l.trim());

  const messages: ParsedMessage[] = [];
  const codeChanges: ParsedCodeChange[] = [];
  const decisions: ParsedDecision[] = [];

  const sessionId = path.basename(filePath).replace('.jsonl', '');
  const timestamp = fs.statSync(filePath).mtime.toISOString();

  for (const line of lines) {
    try {
      const entry = JSON.parse(line);

      if (entry.role && entry.content) {
        messages.push({
          id: computeHash(entry.content + entry.timestamp),
          role: entry.role as any,
          content: entry.content,
          timestamp: entry.timestamp || timestamp,
          ide_name: 'openclaw',
          session_id: entry.sessionKey || sessionId,
          model: entry.model,
          token_count: entry.token_count,
          metadata: {
            source_file: filePath,
            tools_used: entry.tools_used,
          },
        });

        // Parse file modifications
        if (entry.files_modified && Array.isArray(entry.files_modified)) {
          for (const file of entry.files_modified) {
            codeChanges.push({
              file_path: file,
              operation: 'edit',
              timestamp: entry.timestamp || timestamp,
              ide_name: 'openclaw',
              session_id: sessionId,
            });
          }
        }
      }
    } catch (error) {
      // Skip malformed lines
    }
  }

  return {
    ide_name: 'openclaw',
    source_path: filePath,
    messages,
    codeChanges,
    decisions,
    session_id: sessionId,
    timestamp,
  };
}

/**
 * Parse VS Code log format
 */
export function parseVSCodeLog(filePath: string): ParsedLog {
  const content = fs.readFileSync(filePath, 'utf-8');
  
  const messages: ParsedMessage[] = [];
  const codeChanges: ParsedCodeChange[] = [];
  const decisions: ParsedDecision[] = [];

  const timestamp = fs.statSync(filePath).mtime.toISOString();
  const sessionId = computeHash(filePath);

  // VS Code logs are often plain text or structured differently
  // Try JSON first
  try {
    const data = JSON.parse(content);
    
    if (data.entries && Array.isArray(data.entries)) {
      for (const entry of data.entries) {
        if (entry.type === 'chat' && entry.message) {
          messages.push({
            id: computeHash(entry.message + timestamp),
            role: entry.role || 'user',
            content: entry.message,
            timestamp: entry.timestamp || timestamp,
            ide_name: 'vscode',
            session_id: sessionId,
            metadata: { source_file: filePath },
          });
        }
      }
    }
  } catch {
    // Not JSON - parse as text
    const lines = content.split('\n');
    for (const line of lines) {
      if (line.includes('[User]') || line.includes('[Assistant]')) {
        const role = line.includes('[User]') ? 'user' : 'assistant';
        const contentMatch = line.match(/\[(?:User|Assistant)\]\s*(.+)/);
        if (contentMatch) {
          messages.push({
            id: computeHash(contentMatch[1] + timestamp),
            role: role,
            content: contentMatch[1],
            timestamp: timestamp,
            ide_name: 'vscode',
            session_id: sessionId,
            metadata: { source_file: filePath },
          });
        }
      }
    }
  }

  return {
    ide_name: 'vscode',
    source_path: filePath,
    messages,
    codeChanges,
    decisions,
    session_id: sessionId,
    timestamp,
  };
}

/**
 * Parse any log file based on detected format
 */
export function parseLog(filePath: string): ParsedLog | null {
  const format = detectFormat(filePath);

  console.log(`[LogParser] Parsing ${filePath} (format: ${format})`);

  try {
    switch (format) {
      case 'cursor':
        return parseCursorLog(filePath);
      case 'claude':
        return parseClaudeLog(filePath);
      case 'openclaw':
        return parseOpenClawLog(filePath);
      case 'vscode':
        return parseVSCodeLog(filePath);
      default:
        console.log(`[LogParser] Unknown format, attempting generic parse`);
        return parseGenericLog(filePath);
    }
  } catch (error: any) {
    console.error(`[LogParser] Error parsing ${filePath}:`, error.message);
    return null;
  }
}

/**
 * Generic log parser (fallback)
 */
export function parseGenericLog(filePath: string): ParsedLog {
  const content = fs.readFileSync(filePath, 'utf-8');
  const ext = path.extname(filePath);

  const messages: ParsedMessage[] = [];
  const timestamp = fs.statSync(filePath).mtime.toISOString();
  const sessionId = computeHash(filePath);

  if (ext === '.json' || ext === '.jsonl') {
    // Try JSON parse
    try {
      if (ext === '.jsonl') {
        const lines = content.split('\n').filter(l => l.trim());
        for (const line of lines) {
          const entry = JSON.parse(line);
          if (entry.content) {
            messages.push({
              id: computeHash(entry.content + timestamp),
              role: entry.role || 'user',
              content: entry.content,
              timestamp: entry.timestamp || timestamp,
              ide_name: 'unknown',
              session_id: sessionId,
              metadata: { source_file: filePath, raw: entry },
            });
          }
        }
      } else {
        const data = JSON.parse(content);
        // Try to find message-like structures
        if (typeof data === 'object') {
          const contentStr = JSON.stringify(data);
          messages.push({
            id: computeHash(contentStr),
            role: 'system',
            content: contentStr,
            timestamp: timestamp,
            ide_name: 'unknown',
            session_id: sessionId,
            metadata: { source_file: filePath, raw: data },
          });
        }
      }
    } catch {}
  } else {
    // Plain text
    messages.push({
      id: computeHash(content),
      role: 'system',
      content: content,
      timestamp: timestamp,
      ide_name: 'unknown',
      session_id: sessionId,
      metadata: { source_file: filePath },
    });
  }

  return {
    ide_name: 'unknown',
    source_path: filePath,
    messages,
    codeChanges: [],
    decisions: [],
    session_id: sessionId,
    timestamp,
  };
}

/**
 * Parse multiple log files
 */
export function parseLogs(filePaths: string[]): ParsedLog[] {
  const results: ParsedLog[] = [];

  for (const filePath of filePaths) {
    const parsed = parseLog(filePath);
    if (parsed) {
      results.push(parsed);
    }
  }

  return results;
}