/**
 * Project Memory MCP - Integration Tests
 */

import { getDatabase, closeDatabase } from './database/connection';
import { createProject, getProject, listProjects, createSession, saveMessage, recallContext } from './tools/memory';

async function test() {
  console.log('=== Project Memory MCP Integration Test ===\n');

  try {
    // Initialize database
    const db = await getDatabase();
    console.log('✅ Database initialized');
    console.log('   Tables:', db.getStats().tables.join(', '));
    console.log('');

    // Create a project
    const projectId = await createProject({
      name: 'Test Project',
      path: '/test/path',
      description: 'A test project for MCP validation',
      tech_stack: ['TypeScript', 'Node.js', 'SQLite'],
    });
    console.log('✅ Project created:', projectId);

    // Get project
    const project = await getProject(projectId);
    console.log('✅ Project retrieved:', project?.name);

    // List projects
    const projects = await listProjects();
    console.log('✅ Projects listed:', projects.length);

    // Create session
    const sessionId = await createSession({
      project_id: projectId,
      tool_name: 'test-runner',
      model: 'test-model',
    });
    console.log('✅ Session created:', sessionId);

    // Save messages
    await saveMessage({
      session_id: sessionId,
      role: 'user',
      content: 'Hello, this is a test message',
      token_count: 10,
    });
    await saveMessage({
      session_id: sessionId,
      role: 'assistant',
      content: 'I received your test message. Everything is working!',
      token_count: 15,
    });
    console.log('✅ Messages saved');

    // Recall context
    const context = await recallContext(projectId, 5);
    console.log('✅ Context recalled:');
    console.log('   Decisions:', context.decisions.length);
    console.log('   Learnings:', context.learnings.length);
    console.log('   Messages:', context.recentMessages.length);

    // Close
    closeDatabase();
    console.log('✅ Database closed');

    console.log('\n=== All tests passed! ===');
  } catch (error: any) {
    console.error('❌ Test failed:', error.message);
    closeDatabase();
    process.exit(1);
  }
}

test();