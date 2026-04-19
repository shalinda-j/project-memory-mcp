/**
 * Project Memory MCP - Main Entry Point
 * Updated for sql.js (async database)
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

import { getDatabase, closeDatabase } from './database/connection';
import { getScheduler, stopScheduler } from './learning/scheduler';
import {
  createProject,
  getProject,
  listProjects,
  createSession,
  endSession,
  saveMessage,
  saveDecision,
  saveLearning,
  recallContext,
  searchMemory,
  summarizeProject,
  extractPatterns,
} from './tools/memory';
import { buildContext, formatContext } from './context/builder';
import { updateImportance, createKnowledgeNode, createKnowledgeEdge } from './learning/importance';
import { DEFAULT_CONFIG, ContextConfig } from './context/builder';
import {
  toolIDEDetect,
  toolIDEScan,
  toolIDERegister,
  toolIDEImport,
  toolIDEStatus,
  toolIDESources,
  toolIDEClear,
} from './ideTools';
import { stopImportScheduler } from './import/importScheduler';
import { parseLogs } from './parser/logParser';
import { batchProcessLayers } from './layers/layerBuilder';
import { getImportScheduler, oneTimeImport } from './import/importScheduler';
import { buildCrossIDEContext, formatCrossIDEContext, getIDEActivitySummary } from './crosside/crossIDEContext';

// ============================================
// MCP SERVER SETUP
// ============================================

const server = new Server(
  {
    name: 'project-memory-mcp',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
      resources: {},
    },
  }
);

// ============================================
// TOOLS LIST
// ============================================

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'project_create',
        description: 'Create a new project in memory',
        inputSchema: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Project name' },
            path: { type: 'string', description: 'Project path' },
            description: { type: 'string', description: 'Project description' },
            tech_stack: { type: 'array', items: { type: 'string' }, description: 'Technology stack' },
          },
          required: ['name'],
        },
      },
      {
        name: 'project_get',
        description: 'Get project details',
        inputSchema: {
          type: 'object',
          properties: {
            project_id: { type: 'string', description: 'Project ID' },
          },
          required: ['project_id'],
        },
      },
      {
        name: 'project_list',
        description: 'List all projects',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'session_create',
        description: 'Create a new session',
        inputSchema: {
          type: 'object',
          properties: {
            project_id: { type: 'string', description: 'Project ID' },
            tool_name: { type: 'string', description: 'Tool name (claude, cursor, openclaw)' },
            model: { type: 'string', description: 'Model being used' },
          },
          required: ['tool_name'],
        },
      },
      {
        name: 'session_end',
        description: 'End a session with optional summary',
        inputSchema: {
          type: 'object',
          properties: {
            session_id: { type: 'string', description: 'Session ID' },
            summary: { type: 'string', description: 'Session summary' },
          },
          required: ['session_id'],
        },
      },
      {
        name: 'memory_save',
        description: 'Save a message, decision, or learning to memory',
        inputSchema: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['message', 'decision', 'learning'], description: 'Type of content' },
            project_id: { type: 'string', description: 'Project ID' },
            session_id: { type: 'string', description: 'Session ID (for messages)' },
            content: { type: 'object', description: 'Content to save' },
          },
          required: ['type', 'content'],
        },
      },
      {
        name: 'memory_recall',
        description: 'Recall relevant context for current task',
        inputSchema: {
          type: 'object',
          properties: {
            project_id: { type: 'string', description: 'Project ID' },
            limit: { type: 'number', description: 'Max items to recall (default: 10)' },
          },
          required: ['project_id'],
        },
      },
      {
        name: 'memory_search',
        description: 'Search across all project memory',
        inputSchema: {
          type: 'object',
          properties: {
            project_id: { type: 'string', description: 'Project ID' },
            query: { type: 'string', description: 'Search query' },
            limit: { type: 'number', description: 'Max results (default: 10)' },
          },
          required: ['project_id', 'query'],
        },
      },
      {
        name: 'memory_summarize',
        description: 'Get summarized project knowledge',
        inputSchema: {
          type: 'object',
          properties: {
            project_id: { type: 'string', description: 'Project ID' },
            scope: { type: 'string', enum: ['full', 'recent', 'decisions', 'learnings'], description: 'Scope of summary' },
          },
          required: ['project_id'],
        },
      },
      {
        name: 'memory_learn',
        description: 'Extract and save patterns from a session',
        inputSchema: {
          type: 'object',
          properties: {
            session_id: { type: 'string', description: 'Session ID to analyze' },
          },
          required: ['session_id'],
        },
      },
      {
        name: 'context_build',
        description: 'Build context for AI agent query',
        inputSchema: {
          type: 'object',
          properties: {
            project_id: { type: 'string', description: 'Project ID' },
            query: { type: 'string', description: 'Current query (optional)' },
            max_tokens: { type: 'number', description: 'Token budget (default: 2000)' },
          },
          required: ['project_id'],
        },
      },
      {
        name: 'knowledge_create_node',
        description: 'Create a knowledge node',
        inputSchema: {
          type: 'object',
          properties: {
            project_id: { type: 'string', description: 'Project ID' },
            node_type: { type: 'string', enum: ['concept', 'file', 'function', 'class', 'pattern'], description: 'Node type' },
            name: { type: 'string', description: 'Node name' },
            content: { type: 'string', description: 'Node content' },
          },
          required: ['project_id', 'node_type', 'name'],
        },
      },
      {
        name: 'knowledge_create_edge',
        description: 'Create relationship between knowledge nodes',
        inputSchema: {
          type: 'object',
          properties: {
            source_id: { type: 'string', description: 'Source node ID' },
            target_id: { type: 'string', description: 'Target node ID' },
            relationship: { type: 'string', enum: ['imports', 'calls', 'extends', 'depends_on', 'relates_to'], description: 'Relationship type' },
          },
          required: ['source_id', 'target_id', 'relationship'],
        },
      },
      {
        name: 'stats_get',
        description: 'Get database and scheduler statistics',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      // IDE Integration Tools
      {
        name: 'ide_detect',
        description: 'Detect installed IDEs on system (Cursor, VS Code, Claude, OpenClaw)',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'ide_scan',
        description: 'Scan IDE folders for log files',
        inputSchema: {
          type: 'object',
          properties: {
            ide_name: { type: 'string', description: 'Specific IDE to scan (optional)' },
          },
        },
      },
      {
        name: 'ide_register',
        description: 'Register detected log sources in database',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'ide_import',
        description: 'Import logs from IDE folders to database (with daily limits)',
        inputSchema: {
          type: 'object',
          properties: {
            max_files: { type: 'number', description: 'Max files to import (default: 100)' },
            max_bytes: { type: 'number', description: 'Max bytes to import (default: 5MB)' },
            ide_name: { type: 'string', description: 'Specific IDE to import (optional)' },
          },
        },
      },
      {
        name: 'ide_status',
        description: 'Get IDE integration status and statistics',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'ide_sources',
        description: 'Get registered log sources',
        inputSchema: {
          type: 'object',
          properties: {
            ide_name: { type: 'string', description: 'Filter by IDE name (optional)' },
          },
        },
      },
      {
        name: 'ide_clear',
        description: 'Clear IDE integration data',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      // Layer Processing Tools
      {
        name: 'layers_process',
        description: 'Process logs through memory layers (L0 → L1 → L2 → L3)',
        inputSchema: {
          type: 'object',
          properties: {
            file_paths: { type: 'array', items: { type: 'string' }, description: 'Log files to process' },
          },
          required: ['file_paths'],
        },
      },
      {
        name: 'layers_status',
        description: 'Get layer processing statistics',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      // Import Scheduler Tools
      {
        name: 'import_start',
        description: 'Start background import scheduler',
        inputSchema: {
          type: 'object',
          properties: {
            interval_minutes: { type: 'number', description: 'Import interval in minutes (default: 60)' },
            max_files: { type: 'number', description: 'Max files per run (default: 100)' },
          },
        },
      },
      {
        name: 'import_stop',
        description: 'Stop import scheduler',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'import_run',
        description: 'Run one-time import',
        inputSchema: {
          type: 'object',
          properties: {
            max_files: { type: 'number', description: 'Max files (default: 100)' },
            max_bytes_mb: { type: 'number', description: 'Max bytes in MB (default: 5)' },
          },
        },
      },
      // Cross-IDE Context Tools
      {
        name: 'crosside_context',
        description: 'Build cross-IDE memory context (aggregate from all IDEs)',
        inputSchema: {
          type: 'object',
          properties: {
            project_id: { type: 'string', description: 'Project ID (optional)' },
            max_tokens: { type: 'number', description: 'Token budget (default: 2000)' },
          },
        },
      },
      {
        name: 'crosside_activity',
        description: 'Get IDE activity summary',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
    ],
  };
});

// ============================================
// TOOL HANDLERS
// ============================================

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  
  // Safety check for args
  if (!args) {
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: 'No arguments provided' }) }],
      isError: true,
    };
  }

  try {
    let result: any;

    switch (name) {
      case 'project_create':
        result = {
          project_id: await createProject({
            name: args.name as string,
            path: args.path as string | undefined,
            description: args.description as string | undefined,
            tech_stack: args.tech_stack as string[] | undefined,
          }),
          message: 'Project created'
        };
        break;

      case 'project_get':
        const project = await getProject(args.project_id as string);
        result = project || { error: 'Project not found' };
        break;

      case 'project_list':
        const projects = await listProjects();
        result = { projects, count: projects.length };
        break;

      case 'session_create':
        result = {
          session_id: await createSession({
            project_id: args.project_id as string | undefined,
            tool_name: args.tool_name as string,
            model: args.model as string | undefined,
          }),
          message: 'Session created'
        };
        break;

      case 'session_end':
        await endSession(args.session_id as string, args.summary as string | undefined);
        result = { message: 'Session ended' };
        break;

      case 'memory_save':
        const saveType = args.type as string;
        const content = args.content as any;
        
        if (saveType === 'message') {
          result = {
            id: await saveMessage({
              session_id: content.session_id,
              role: content.role,
              content: content.content,
              token_count: content.token_count,
              metadata: content.metadata,
            }),
            type: 'message'
          };
        } else if (saveType === 'decision') {
          result = {
            id: await saveDecision({
              project_id: args.project_id as string,
              session_id: content.session_id,
              decision: content.decision,
              rationale: content.rationale,
              impact: content.impact,
            }),
            type: 'decision'
          };
        } else if (saveType === 'learning') {
          result = {
            id: await saveLearning({
              project_id: args.project_id as string,
              pattern_type: content.pattern_type,
              pattern: content.pattern,
              solution: content.solution,
            }),
            type: 'learning'
          };
        } else {
          result = { error: 'Unknown save type' };
        }
        break;

      case 'memory_recall':
        result = await recallContext(
          args.project_id as string,
          (args.limit as number) || 10
        );
        break;

      case 'memory_search':
        const searchResults = await searchMemory(
          args.query as string,
          args.project_id as string,
          (args.limit as number) || 10
        );
        result = { results: searchResults, count: searchResults.length };
        break;

      case 'memory_summarize':
        const scope = (args.scope as 'full' | 'recent' | 'decisions' | 'learnings') || 'full';
        result = await summarizeProject(args.project_id as string, scope);
        break;

      case 'memory_learn':
        const patterns = await extractPatterns(args.session_id as string);
        result = { patterns_learned: patterns.length, patterns };
        break;

      case 'context_build':
        const contextConfig: ContextConfig = {
          ...DEFAULT_CONFIG,
          maxTokens: (args.max_tokens as number) || 2000,
        };
        const context = await buildContext(
          args.project_id as string,
          args.query as string | undefined,
          contextConfig
        );
        result = { context, formatted: formatContext(context), tokens: context.totalTokens };
        break;

      case 'knowledge_create_node':
        result = {
          node_id: await createKnowledgeNode(
            args.project_id as string,
            args.node_type as 'concept' | 'file' | 'function' | 'class' | 'pattern',
            args.name as string,
            args.content as string | undefined
          ),
          message: 'Knowledge node created'
        };
        break;

      case 'knowledge_create_edge':
        result = {
          edge_id: await createKnowledgeEdge(
            args.source_id as string,
            args.target_id as string,
            args.relationship as 'imports' | 'calls' | 'extends' | 'depends_on' | 'relates_to'
          ),
          message: 'Knowledge edge created'
        };
        break;

      case 'stats_get':
        const dbStats = await getDatabase();
        const schedulerStats = getScheduler();
        result = { database: dbStats.getStats(), scheduler: schedulerStats.getStats() };
        break;

      // IDE Integration Tools
      case 'ide_detect':
        const ideDetectResult = await toolIDEDetect();
        result = ideDetectResult.success ? ideDetectResult.data : { error: ideDetectResult.error };
        break;

      case 'ide_scan':
        const ideScanResult = await toolIDEScan(args.ide_name as string | undefined);
        result = ideScanResult.success ? ideScanResult.data : { error: ideScanResult.error };
        break;

      case 'ide_register':
        const ideRegisterResult = await toolIDERegister();
        result = ideRegisterResult.success ? ideRegisterResult.data : { error: ideRegisterResult.error };
        break;

      case 'ide_import':
        const ideImportResult = await toolIDEImport({
          maxFiles: (args.max_files as number) || 100,
          maxBytes: (args.max_bytes as number) || 5 * 1024 * 1024,
          ideName: args.ide_name as string | undefined,
        });
        result = ideImportResult.success ? ideImportResult.data : { error: ideImportResult.error };
        break;

      case 'ide_status':
        const ideStatusResult = await toolIDEStatus();
        result = ideStatusResult.success ? ideStatusResult.data : { error: ideStatusResult.error };
        break;

      case 'ide_sources':
        const ideSourcesResult = await toolIDESources(args.ide_name as string | undefined);
        result = ideSourcesResult.success ? ideSourcesResult.data : { error: ideSourcesResult.error };
        break;

      case 'ide_clear':
        const ideClearResult = await toolIDEClear();
        result = ideClearResult.success ? ideClearResult.data : { error: ideClearResult.error };
        break;

      // Layer Processing
      case 'layers_process':
        const filePaths = (args.file_paths as string[]) || [];
        if (filePaths.length > 0) {
          const parsedLogs = parseLogs(filePaths);
          const layerStats = await batchProcessLayers(parsedLogs);
          result = {
            processed: parsedLogs.length,
            layers: layerStats.byLayer,
            stored: layerStats.totalStored,
            errors: layerStats.totalErrors,
          };
        } else {
          result = { error: 'No file paths provided' };
        }
        break;

      case 'layers_status':
        const dbLayers = await getDatabase();
        const layerData = dbLayers.query<any>(
          'SELECT layer, COUNT(*) as count FROM memory_layers GROUP BY layer'
        );
        result = {
          layers: layerData.reduce((acc: any, row: any) => {
            acc[row.layer] = row.count;
            return acc;
          }, {}),
        };
        break;

      // Import Scheduler
      case 'import_start':
        const scheduler = getImportScheduler({
          importInterval: ((args.interval_minutes as number) || 60) * 60 * 1000,
          maxFilesPerRun: (args.max_files as number) || 100,
          maxBytesPerRun: 5 * 1024 * 1024,
          enableAutoImport: true,
          priority: 'recent',
        });
        scheduler.start((r) => console.log('[ImportScheduler] Run completed:', r));
        result = { message: 'Import scheduler started', config: scheduler.getStats().config };
        break;

      case 'import_stop':
        stopImportScheduler();
        result = { message: 'Import scheduler stopped' };
        break;

      case 'import_run':
        const runResult = await oneTimeImport({
          maxFilesPerRun: (args.max_files as number) || 100,
          maxBytesPerRun: ((args.max_bytes_mb as number) || 5) * 1024 * 1024,
          priority: 'recent',
        });
        result = runResult;
        break;

      // Cross-IDE Context
      case 'crosside_context':
        const crossContext = await buildCrossIDEContext(
          args.project_id as string || null,
          { maxTokens: (args.max_tokens as number) || 2000 }
        );
        result = {
          context: crossContext,
          formatted: formatCrossIDEContext(crossContext),
        };
        break;

      case 'crosside_activity':
        const activitySummary = await getIDEActivitySummary();
        result = activitySummary;
        break;

      default:
        result = { error: `Unknown tool: ${name}` };
    }

    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
    };
  } catch (error: any) {
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: error.message }, null, 2) }],
      isError: true,
    };
  }
});

// ============================================
// RESOURCES
// ============================================

server.setRequestHandler(ListResourcesRequestSchema, async () => {
  const db = await getDatabase();
  const projects = db.query<any>('SELECT id, name FROM projects');

  return {
    resources: projects.map((p: any) => ({
      uri: `project://${p.id}`,
      name: p.name,
      mimeType: 'application/json',
    })),
  };
});

server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  const uri = request.params.uri;
  
  if (uri.startsWith('project://')) {
    const projectId = uri.replace('project://', '');
    const summary = await summarizeProject(projectId);
    return {
      contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(summary, null, 2) }],
    };
  }
  
  throw new Error(`Unknown resource: ${uri}`);
});

// ============================================
// MAIN
// ============================================

async function main() {
  console.log('[ProjectMemory] Starting MCP server...');
  
  const db = await getDatabase();
  console.log('[ProjectMemory] Database initialized');
  console.log('[ProjectMemory] DB stats:', db.getStats());
  
  const scheduler = getScheduler();
  scheduler.start();
  
  const transport = new StdioServerTransport();
  await server.connect(transport);
  
  console.log('[ProjectMemory] MCP server running');
}

process.on('SIGINT', () => {
  console.log('[ProjectMemory] Shutting down...');
  stopScheduler();
  closeDatabase();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('[ProjectMemory] Shutting down...');
  stopScheduler();
  closeDatabase();
  process.exit(0);
});

main().catch((error) => {
  console.error('[ProjectMemory] Fatal error:', error);
  process.exit(1);
});