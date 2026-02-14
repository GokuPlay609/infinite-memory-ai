import { Database } from 'bun:sqlite';
import { join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import type { AppConfig } from '../types/config';

const SCHEMA_VERSION = 1;

export function createDatabase(config: AppConfig): Database {
  const dbPath = join(process.cwd(), config.memory.storage_path);
  const dbDir = join(dbPath, '..');
  
  if (!existsSync(dbDir)) {
    mkdirSync(dbDir, { recursive: true });
  }
  
  const db = new Database(dbPath);
  db.run('PRAGMA journal_mode = WAL');
  db.run('PRAGMA foreign_keys = ON');
  db.run('PRAGMA synchronous = NORMAL');
  
  initializeSchema(db);
  
  return db;
}

function initializeSchema(db: Database): void {
  // Schema version table
  db.run(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  
  // Conversations table
  db.run(`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT 'Untitled Conversation',
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      ended_at TEXT,
      message_count INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0,
      summary TEXT,
      topics TEXT NOT NULL DEFAULT '[]',
      participants TEXT NOT NULL DEFAULT '[]',
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  
  // Messages table
  db.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      parent_id TEXT,
      timestamp TEXT NOT NULL DEFAULT (datetime('now')),
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
      content TEXT NOT NULL,
      tokens INTEGER NOT NULL DEFAULT 0,
      embedding_model TEXT,
      topics TEXT NOT NULL DEFAULT '[]',
      entities TEXT NOT NULL DEFAULT '[]',
      sentiment TEXT,
      intent TEXT,
      importance_score REAL NOT NULL DEFAULT 0.5,
      recall_count INTEGER NOT NULL DEFAULT 0,
      last_recalled TEXT,
      prev_msg_id TEXT,
      next_msg_id TEXT,
      related_msg_ids TEXT NOT NULL DEFAULT '[]',
      personality_signals TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      metadata TEXT NOT NULL DEFAULT '{}',
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    )
  `);
  
  // Indexes
  db.run(`CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(timestamp)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_messages_role ON messages(role)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_messages_importance ON messages(importance_score)`);
  
  // FTS5 for messages
  db.run(`
    CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
      content,
      content='messages',
      content_rowid='rowid',
      tokenize='porter unicode61'
    )
  `);
  
  // Entities table
  db.run(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'other' CHECK(type IN ('person', 'place', 'thing', 'concept', 'event', 'other')),
      aliases TEXT NOT NULL DEFAULT '[]',
      first_mentioned TEXT NOT NULL DEFAULT (datetime('now')),
      last_mentioned TEXT NOT NULL DEFAULT (datetime('now')),
      mention_count INTEGER NOT NULL DEFAULT 1,
      attributes TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  
  db.run(`CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type)`);
  
  // FTS5 for entities
  db.run(`
    CREATE VIRTUAL TABLE IF NOT EXISTS entities_fts USING fts5(
      name,
      content='entities',
      content_rowid='rowid'
    )
  `);
  
  // Relationships table
  db.run(`
    CREATE TABLE IF NOT EXISTS relationships (
      id TEXT PRIMARY KEY,
      entity_a TEXT NOT NULL,
      entity_b TEXT NOT NULL,
      type TEXT NOT NULL,
      strength REAL NOT NULL DEFAULT 0.5,
      context TEXT,
      established_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (entity_a) REFERENCES entities(id) ON DELETE CASCADE,
      FOREIGN KEY (entity_b) REFERENCES entities(id) ON DELETE CASCADE
    )
  `);
  
  db.run(`CREATE INDEX IF NOT EXISTS idx_relationships_entity_a ON relationships(entity_a)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_relationships_entity_b ON relationships(entity_b)`);
  
  // Message entities junction table
  db.run(`
    CREATE TABLE IF NOT EXISTS message_entities (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      confidence REAL NOT NULL DEFAULT 1.0,
      context TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    )
  `);
  
  db.run(`CREATE INDEX IF NOT EXISTS idx_message_entities_message ON message_entities(message_id)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_message_entities_entity ON message_entities(entity_id)`);
  
  // Personality profiles table
  db.run(`
    CREATE TABLE IF NOT EXISTS personality_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      openness REAL NOT NULL DEFAULT 0.5,
      conscientiousness REAL NOT NULL DEFAULT 0.5,
      extraversion REAL NOT NULL DEFAULT 0.5,
      agreeableness REAL NOT NULL DEFAULT 0.5,
      neuroticism REAL NOT NULL DEFAULT 0.5,
      humor_style TEXT NOT NULL DEFAULT 'balanced',
      formality REAL NOT NULL DEFAULT 0.5,
      verbosity REAL NOT NULL DEFAULT 0.5,
      technical_depth REAL NOT NULL DEFAULT 0.5,
      empathy_level REAL NOT NULL DEFAULT 0.7,
      proactivity REAL NOT NULL DEFAULT 0.6,
      preferred_greeting TEXT NOT NULL DEFAULT 'Hello!',
      common_phrases TEXT NOT NULL DEFAULT '[]',
      emoji_usage REAL NOT NULL DEFAULT 0.3,
      code_style TEXT NOT NULL DEFAULT 'balanced',
      trait_history TEXT NOT NULL DEFAULT '[]',
      adaptation_events TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      confidence REAL NOT NULL DEFAULT 0.0,
      sample_size INTEGER NOT NULL DEFAULT 0
    )
  `);
  
  // Triggers table
  db.run(`
    CREATE TABLE IF NOT EXISTS triggers (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK(type IN ('time', 'event', 'context', 'pattern')),
      condition TEXT NOT NULL DEFAULT '{}',
      action_type TEXT NOT NULL,
      action_config TEXT NOT NULL DEFAULT '{}',
      priority INTEGER NOT NULL DEFAULT 5,
      cooldown INTEGER NOT NULL DEFAULT 3600000,
      last_fired TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  
  // Proactive actions table
  db.run(`
    CREATE TABLE IF NOT EXISTS proactive_actions (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK(type IN ('follow_up', 'reminder', 'suggestion', 'question', 'context_injection', 'task_offer', 'learning_update', 'connection_notice')),
      message_template TEXT NOT NULL,
      context_query TEXT,
      requires_response INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL DEFAULT 5,
      scheduled_for TEXT,
      executed_at TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'scheduled', 'executed', 'cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  
  // Conversation summaries table
  db.run(`
    CREATE TABLE IF NOT EXISTS conversation_summaries (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      summary_text TEXT NOT NULL,
      message_range_start INTEGER NOT NULL,
      message_range_end INTEGER NOT NULL,
      level INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    )
  `);
  
  db.run(`CREATE INDEX IF NOT EXISTS idx_summaries_conversation ON conversation_summaries(conversation_id)`);
  
  // Check and set schema version
  const versionStmt = db.query('SELECT version FROM schema_version ORDER BY version DESC LIMIT 1');
  const versionRow = versionStmt.get() as { version: number } | undefined;
  
  if (!versionRow) {
    db.run('INSERT INTO schema_version (version) VALUES (?)', [SCHEMA_VERSION]);
  }
  
  // Create FTS triggers
  createFtsTriggers(db);
}

function createFtsTriggers(db: Database): void {
  // Messages FTS triggers
  db.run(`
    CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages BEGIN
      INSERT INTO messages_fts(rowid, content) VALUES (NEW.rowid, NEW.content);
    END
  `);
  
  db.run(`
    CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages BEGIN
      INSERT INTO messages_fts(messages_fts, rowid, content) VALUES('delete', OLD.rowid, OLD.content);
    END
  `);
  
  db.run(`
    CREATE TRIGGER IF NOT EXISTS messages_au AFTER UPDATE ON messages BEGIN
      INSERT INTO messages_fts(messages_fts, rowid, content) VALUES('delete', OLD.rowid, OLD.content);
      INSERT INTO messages_fts(rowid, content) VALUES (NEW.rowid, NEW.content);
    END
  `);
  
  // Entities FTS triggers
  db.run(`
    CREATE TRIGGER IF NOT EXISTS entities_ai AFTER INSERT ON entities BEGIN
      INSERT INTO entities_fts(rowid, name) VALUES (NEW.rowid, NEW.name);
    END
  `);
  
  db.run(`
    CREATE TRIGGER IF NOT EXISTS entities_ad AFTER DELETE ON entities BEGIN
      INSERT INTO entities_fts(entities_fts, rowid, name) VALUES('delete', OLD.rowid, OLD.name);
    END
  `);
  
  db.run(`
    CREATE TRIGGER IF NOT EXISTS entities_au AFTER UPDATE ON entities BEGIN
      INSERT INTO entities_fts(entities_fts, rowid, name) VALUES('delete', OLD.rowid, OLD.name);
      INSERT INTO entities_fts(rowid, name) VALUES (NEW.rowid, NEW.name);
    END
  `);
}

export function closeDatabase(db: Database): void {
  db.close();
}
