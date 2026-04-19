# Project Memory MCP - Complete User Guide

## 📋 Quick Start

**MCP Location**: `D:\Autoboost\project-memory-mcp`
**Server**: `node dist/index.js`
**Tools**: 28 MCP tools
**Database**: SQLite (19 tables)

---

## 🚀 How MCP Works in Chat

When you chat with OpenClaw, the MCP provides **28 tools** that I can use automatically. You don't need to call them directly - just ask me naturally and I'll use the appropriate tool.

---

## 🛠️ MCP Tool Categories

### 1. PROJECT MANAGEMENT (3 tools)

| Tool | Purpose | Example Request |
|------|---------|-----------------|
| `project_create` | Create new project | "Create a project called 'MyApp'" |
| `project_get` | Get project details | "Show me project details" |
| `project_list` | List all projects | "What projects do we have?" |

**Example Chat**:
```
You: "Create a new project for my website"
Me: [Uses project_create tool]
Result: Project created with ID: abc-123
```

---

### 2. SESSION MANAGEMENT (2 tools)

| Tool | Purpose | Example Request |
|------|---------|-----------------|
| `session_create` | Start new session | "Start a coding session" |
| `session_end` | End session | "End this session" |

**Example Chat**:
```
You: "I'm starting to work on the dashboard feature"
Me: [Uses session_create tool]
Result: Session started, tracking your work
```

---

### 3. MEMORY OPERATIONS (5 tools)

| Tool | Purpose | Example Request |
|------|---------|-----------------|
| `memory_save` | Save content | "Remember this: we use React" |
| `memory_recall` | Recall context | "What did we discuss yesterday?" |
| `memory_search` | Search memory | "Find all mentions of 'API'" |
| `memory_summarize` | Get summary | "Summarize what we've done" |
| `memory_learn` | Extract patterns | "Learn from this session" |

**Example Chat**:
```
You: "Remember that we decided to use PostgreSQL for the database"
Me: [Uses memory_save tool]
Result: Saved decision to knowledge base

You: "What database did we choose?"
Me: [Uses memory_recall tool]
Result: You decided to use PostgreSQL on April 19th
```

---

### 4. IDE LOG INTEGRATION (7 tools)

| Tool | Purpose | Example Request |
|------|---------|-----------------|
| `ide_detect` | Detect installed IDEs | "What IDEs do I have?" |
| `ide_scan` | Scan IDE logs | "Scan my Cursor logs" |
| `ide_register` | Register log sources | "Register all IDE sources" |
| `ide_import` | Import logs to database | "Import my recent logs" |
| `ide_status` | Get integration status | "Show IDE integration status" |
| `ide_sources` | List registered sources | "What log sources exist?" |
| `ide_clear` | Clear IDE data | "Clear all IDE imports" |

**Example Chat**:
```
You: "What IDEs are installed on my system?"
Me: [Uses ide_detect tool]
Result: 
- VS Code ✓ Installed
- Claude Desktop ✓ Installed
- OpenClaw ✓ Installed

You: "Import my OpenClaw session history"
Me: [Uses ide_import tool]
Result: Imported 2806 messages from 5 sessions
```

---

### 5. LAYER PROCESSING (2 tools)

| Tool | Purpose | Example Request |
|------|---------|-----------------|
| `layers_process` | Process logs through L0→L1→L2→L3 | "Process these log files" |
| `layers_status` | Get layer statistics | "Show layer compression stats" |

**Memory Layers**:
```
L0: Raw Logs      → Original content (30 days)
L1: Extracted     → Structured data (50% compression)
L2: Patterns      → Knowledge graph (90% compression)
L3: Context Ready → For AI use (99% compression)
```

**Example Chat**:
```
You: "Show me the compression status"
Me: [Uses layers_status tool]
Result:
L0: 2 entries
L1: 2 entries (50% compressed)
L2: 2 entries (90% compressed)
L3: 2 entries (99% compressed)
```

---

### 6. IMPORT SCHEDULER (3 tools)

| Tool | Purpose | Example Request |
|------|---------|-----------------|
| `import_start` | Start background imports | "Start auto-importing logs" |
| `import_stop` | Stop scheduler | "Stop the import scheduler" |
| `import_run` | Run one-time import | "Import logs now" |

**Example Chat**:
```
You: "Start importing my IDE logs every hour"
Me: [Uses import_start tool with interval_minutes=60]
Result: Import scheduler started, will run every 60 minutes
```

---

### 7. CROSS-IDE CONTEXT (2 tools)

| Tool | Purpose | Example Request |
|------|---------|-----------------|
| `crosside_context` | Get unified memory | "Build context from all IDEs" |
| `crosside_activity` | Get activity summary | "Show IDE activity stats" |

**Example Chat**:
```
You: "What have I been working on across all IDEs?"
Me: [Uses crosside_context tool]
Result:
Sources: OpenClaw (2806 messages), VS Code (150)
Recent Activity: Working on Project Memory MCP
Key Decisions: Use sql.js, 4-layer compression
Patterns: 728 errors tracked, 386 MCP mentions
```

---

### 8. KNOWLEDGE GRAPH (2 tools)

| Tool | Purpose | Example Request |
|------|---------|-----------------|
| `knowledge_create_node` | Create knowledge node | "Add concept: 'React Components'" |
| `knowledge_create_edge` | Link concepts | "Connect React to Components" |

---

### 9. STATS (1 tool)

| Tool | Purpose | Example Request |
|------|---------|-----------------|
| `stats_get` | Get database stats | "Show system statistics" |

---

## 💬 NATURAL LANGUAGE EXAMPLES

### Starting a Project
```
You: "I'm building a new e-commerce website"
Me: 
  → project_create(name="e-commerce", path="D:\projects\ecommerce")
  → session_create(project_id, tool_name="openclaw")
  → memory_save(type="plan", content="Building e-commerce website")
  
Result: Project tracked, session started, plan saved
```

### Making Decisions
```
You: "Let's use Stripe for payment processing"
Me:
  → memory_save(type="decision", content="Use Stripe for payments")
  → knowledge_create_node(name="Stripe", type="service")
  
Result: Decision saved, knowledge graph updated
```

### Recalling Context
```
You: "What decisions have we made so far?"
Me:
  → memory_recall(project_id, type="decision")
  
Result: List of all decisions with timestamps
```

### Importing IDE History
```
You: "Import my coding history from Cursor"
Me:
  → ide_detect() → Find Cursor
  → ide_scan(ide_name="cursor") → Find log files
  → ide_import(ide_name="cursor") → Import to database
  
Result: All Cursor sessions imported into memory
```

### Getting Cross-IDE Context
```
You: "Summarize everything I've done this week"
Me:
  → crosside_context(max_tokens=2000)
  → format result for you
  
Result: Unified summary from all IDEs and sessions
```

---

## 🔄 WORKFLOW EXAMPLES

### Workflow 1: New Project Setup
```
1. You: "Create project: MyBlog"
2. Me: project_create → ID created
3. You: "Start session"
4. Me: session_create → Session tracking
5. You: "We'll use Next.js and Tailwind"
6. Me: memory_save → Tech stack saved
7. You: "Import my similar projects from Cursor"
8. Me: ide_import → Previous work imported
9. You: "Show me context"
10. Me: crosside_context → Unified knowledge
```

### Workflow 2: Daily Work
```
1. Morning: "Start today's session"
2. Me: session_create → Tracking started
3. Work: Natural conversation → Auto-saved
4. Evening: "End session and summarize"
5. Me: session_end + memory_summarize → Summary saved
```

### Workflow 3: Learning from History
```
1. You: "Import my OpenClaw history"
2. Me: ide_import → 2806 messages imported
3. Me: layers_process → Compressed through L0→L1→L2→L3
4. You: "What patterns did you find?"
5. Me: memory_search(type="pattern") → Patterns extracted
6. Result: 728 errors, 386 MCP mentions, 350 database refs
```

---

## 📊 WHAT GETS STORED

| Data Type | Storage | Retention |
|-----------|---------|-----------|
| Messages | `messages` table | Forever |
| Decisions | `decisions` table | Forever |
| Patterns | `learnings` table | Forever |
| Knowledge | `knowledge_nodes` table | Forever |
| Sessions | `sessions` table | Forever |
| IDE Logs | `log_imports` table | Forever (compressed) |

---

## 🔍 SEARCHING MEMORY

```
You: "Find all mentions of 'error'"
Me: memory_search(query="error")
Result: 728 matches found across sessions

You: "Show me React decisions"
Me: memory_search(query="React", type="decision")
Result: 3 decisions about React usage
```

---

## 🎯 KEY FEATURES

### 1. Automatic Learning
- Patterns extracted every 5 minutes
- Knowledge compressed every hour
- Importance scores updated every 6 hours

### 2. Cross-IDE Memory
- Works with: Cursor, VS Code, Claude Desktop, OpenClaw
- Unified context from all sources
- No duplication (hash-based)

### 3. Compression
- Raw logs: 1GB
- After L3: 5MB (99% reduction)
- Token-efficient for AI

### 4. No Limits
- Local storage = unlimited history
- No API token limits
- Works offline

---

## 📁 DATABASE STRUCTURE

```
D:\Autoboost\project-memory-mcp\data\memory.db

Tables (19):
├── projects         → Project metadata
├── sessions         → Work sessions
├── messages         → Chat history
├── decisions        → Key decisions
├── learnings        → Patterns learned
├── knowledge_nodes  → Knowledge graph
├── knowledge_edges  → Relationships
├── log_sources      → IDE tracking
├── log_imports      → Import history
├── memory_layers    → L0/L1/L2/L3
├── code_changes     → File operations
├── ide_sessions     → Cross-IDE mapping
└── ... (7 more)
```

---

## 🚨 TROUBLESHOOTING

| Issue | Solution |
|-------|----------|
| MCP not responding | Restart OpenClaw session |
| Database locked | Close other connections |
| Import failed | Check file permissions |
| Context empty | Run ide_import first |

---

## 📖 ADVANCED USAGE

### Bulk Import
```
You: "Import all my IDE logs from the past month"
Me: ide_import(max_files=100, max_bytes_mb=20)
Result: All recent logs imported
```

### Knowledge Graph Building
```
You: "Create knowledge nodes for: React, TypeScript, Next.js"
Me: 
  → knowledge_create_node(name="React", importance=0.8)
  → knowledge_create_node(name="TypeScript", importance=0.9)
  → knowledge_create_node(name="Next.js", importance=0.7)
  
Result: Knowledge graph expanded
```

### Pattern Analysis
```
You: "What errors do I encounter most?"
Me: 
  → memory_search(type="error")
  → Analyze frequency
  
Result: Top errors: null reference (50), type mismatch (30)
```

---

## ✅ QUICK COMMANDS

Just say these naturally:
- "Remember this: [content]"
- "What did we decide about [topic]?"
- "Import my [IDE] logs"
- "Show me [project] status"
- "What have I been working on?"
- "Summarize today's session"
- "Find all [keyword] mentions"

---

## 🦞 Summary

**You don't need to learn tool names.**

Just chat naturally with me. I'll automatically:
1. Save important decisions
2. Track your sessions
3. Import your IDE history
4. Build knowledge graphs
5. Recall context when needed
6. Provide cross-IDE memory

**The MCP works transparently in background.**

---

**Author**: Shalinda Jayasinghe
**GitHub**: https://github.com/shalinda-j/project-memory-mcp
**Location**: D:\Autoboost\project-memory-mcp