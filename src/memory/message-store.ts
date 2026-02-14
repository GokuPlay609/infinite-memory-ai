import type { Database } from '../storage/database';
import type { Message, MessageInsert, MessageFilter, MessageSearchResult, SentimentScore, PersonalitySignals, EntityMention } from '../types/message';
import { generateId } from '../utils/crypto';
import { logger } from '../utils/logger';

export class MessageStore {
  constructor(private db: Database) {}

  create(data: MessageInsert): Message {
    const id = data.id || generateId();
    const now = new Date().toISOString();
    
    const stmt = this.db.prepare(`
      INSERT INTO messages (
        id, conversation_id, parent_id, timestamp, role, content, tokens,
        embedding_model, topics, entities, sentiment, intent,
        importance_score, recall_count, last_recalled,
        prev_msg_id, next_msg_id, related_msg_ids,
        personality_signals, metadata, created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?
      )
    `);

    stmt.run(
      id,
      data.conversation_id,
      data.parent_id || null,
      data.timestamp?.toISOString() || now,
      data.role,
      data.content,
      data.tokens,
      data.embedding_model || null,
      JSON.stringify(data.topics || []),
      JSON.stringify(data.entities || []),
      data.sentiment ? JSON.stringify(data.sentiment) : null,
      data.intent || null,
      data.importance_score ?? 0.5,
      data.recall_count ?? 0,
      data.last_recalled?.toISOString() || null,
      data.prev_msg_id || null,
      data.next_msg_id || null,
      JSON.stringify(data.related_msg_ids || []),
      data.personality_signals ? JSON.stringify(data.personality_signals) : null,
      JSON.stringify(data.metadata || {}),
      now,
      now
    );

    if (data.prev_msg_id) {
      this.db.prepare('UPDATE messages SET next_msg_id = ? WHERE id = ?').run(id, data.prev_msg_id);
    }

    this.db.prepare(
      'UPDATE conversations SET message_count = message_count + 1, total_tokens = total_tokens + ?, updated_at = ? WHERE id = ?'
    ).run(data.tokens, now, data.conversation_id);

    return this.getById(id)!;
  }

  getById(id: string): Message | null {
    const row = this.db.prepare('SELECT * FROM messages WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.rowToMessage(row) : null;
  }

  getByConversation(conversationId: string, limit?: number, offset?: number): Message[] {
    let query = 'SELECT * FROM messages WHERE conversation_id = ? ORDER BY timestamp ASC';
    const params: (string | number)[] = [conversationId];
    
    if (limit) {
      query += ' LIMIT ?';
      params.push(limit);
      if (offset) {
        query += ' OFFSET ?';
        params.push(offset);
      }
    }
    
    const rows = this.db.prepare(query).all(...params) as Record<string, unknown>[];
    return rows.map(row => this.rowToMessage(row));
  }

  getRecentMessages(conversationId: string, limit: number = 50): Message[] {
    const rows = this.db.prepare(`
      SELECT * FROM messages 
      WHERE conversation_id = ? 
      ORDER BY timestamp DESC 
      LIMIT ?
    `).all(conversationId, limit) as Record<string, unknown>[];
    
    return rows.reverse().map(row => this.rowToMessage(row));
  }

  update(id: string, updates: Partial<MessageInsert>): Message | null {
    const allowedFields = [
      'content', 'tokens', 'embedding_model', 'topics', 'entities',
      'sentiment', 'intent', 'importance_score', 'recall_count',
      'last_recalled', 'related_msg_ids', 'personality_signals', 'metadata'
    ];
    
    const setClauses: string[] = [];
    const values: unknown[] = [];
    
    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key)) {
        setClauses.push(`${key} = ?`);
        if (['topics', 'entities', 'related_msg_ids', 'personality_signals', 'metadata'].includes(key)) {
          values.push(JSON.stringify(value));
        } else if (key === 'sentiment' && value) {
          values.push(JSON.stringify(value));
        } else if (key === 'last_recalled' && value instanceof Date) {
          values.push((value as Date).toISOString());
        } else {
          values.push(value);
        }
      }
    }
    
    if (setClauses.length === 0) return this.getById(id);
    
    setClauses.push('updated_at = ?');
    values.push(new Date().toISOString());
    values.push(id);
    
    this.db.prepare(`UPDATE messages SET ${setClauses.join(', ')} WHERE id = ?`).run(...values);
    
    return this.getById(id);
  }

  delete(id: string): boolean {
    const msg = this.getById(id);
    if (!msg) return false;
    
    if (msg.prev_msg_id) {
      this.db.prepare('UPDATE messages SET next_msg_id = ? WHERE id = ?').run(msg.next_msg_id, msg.prev_msg_id);
    }
    if (msg.next_msg_id) {
      this.db.prepare('UPDATE messages SET prev_msg_id = ? WHERE id = ?').run(msg.prev_msg_id, msg.next_msg_id);
    }
    
    this.db.prepare(
      'UPDATE conversations SET message_count = message_count - 1, total_tokens = total_tokens - ? WHERE id = ?'
    ).run(msg.tokens, msg.conversation_id);
    
    const result = this.db.prepare('DELETE FROM messages WHERE id = ?').run(id);
    return result.changes > 0;
  }

  deleteByConversation(conversationId: string): number {
    const result = this.db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(conversationId);
    return result.changes;
  }

  searchFullText(query: string, limit: number = 20, conversationId?: string): MessageSearchResult[] {
    const escapedQuery = query.replace(/['"]/g, '').replace(/[^\w\s]/g, ' ').trim();
    if (!escapedQuery) return [];

    let sql = `
      SELECT m.*, bm25(messages_fts) as relevance_score
      FROM messages m
      JOIN messages_fts ON m.rowid = messages_fts.rowid
      WHERE messages_fts MATCH ?
    `;
    const params: (string | number)[] = [escapedQuery];
    
    if (conversationId) {
      sql += ' AND m.conversation_id = ?';
      params.push(conversationId);
    }
    
    sql += ' ORDER BY relevance_score DESC LIMIT ?';
    params.push(limit);
    
    try {
      const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
      return rows.map(row => ({
        ...this.rowToMessage(row),
        relevance_score: row.relevance_score as number,
        search_type: 'fulltext' as const,
      }));
    } catch (error) {
      logger.warn('Full-text search failed:', error);
      return [];
    }
  }

  searchByDateRange(startDate: Date, endDate: Date, limit: number = 100): Message[] {
    const rows = this.db.prepare(`
      SELECT * FROM messages
      WHERE timestamp BETWEEN ? AND ?
      ORDER BY timestamp ASC
      LIMIT ?
    `).all(startDate.toISOString(), endDate.toISOString(), limit) as Record<string, unknown>[];
    
    return rows.map(row => this.rowToMessage(row));
  }

  searchByImportance(minImportance: number, limit: number = 100): Message[] {
    const rows = this.db.prepare(`
      SELECT * FROM messages
      WHERE importance_score >= ?
      ORDER BY importance_score DESC, timestamp DESC
      LIMIT ?
    `).all(minImportance, limit) as Record<string, unknown>[];
    
    return rows.map(row => this.rowToMessage(row));
  }

  recordRecall(id: string): void {
    this.db.prepare(`
      UPDATE messages 
      SET recall_count = recall_count + 1, last_recalled = ?, updated_at = ?
      WHERE id = ?
    `).run(new Date().toISOString(), new Date().toISOString(), id);
  }

  updateEmbedding(id: string, embedding: number[], model: string): void {
    this.db.prepare(`
      UPDATE messages SET embedding_model = ?, updated_at = ? WHERE id = ?
    `).run(model, new Date().toISOString(), id);
    logger.debug(`Embedding metadata updated for message ${id}`);
  }

  getByFilter(filter: MessageFilter): Message[] {
    let sql = 'SELECT * FROM messages WHERE 1=1';
    const params: unknown[] = [];
    
    if (filter.conversation_id) {
      sql += ' AND conversation_id = ?';
      params.push(filter.conversation_id);
    }
    
    if (filter.role) {
      sql += ' AND role = ?';
      params.push(filter.role);
    }
    
    if (filter.start_date) {
      sql += ' AND timestamp >= ?';
      params.push(filter.start_date.toISOString());
    }
    
    if (filter.end_date) {
      sql += ' AND timestamp <= ?';
      params.push(filter.end_date.toISOString());
    }
    
    if (filter.min_importance !== undefined) {
      sql += ' AND importance_score >= ?';
      params.push(filter.min_importance);
    }
    
    sql += ' ORDER BY timestamp DESC';
    
    if (filter.limit) {
      sql += ' LIMIT ?';
      params.push(filter.limit);
      if (filter.offset) {
        sql += ' OFFSET ?';
        params.push(filter.offset);
      }
    }
    
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map(row => this.rowToMessage(row));
  }

  count(conversationId?: string): number {
    if (conversationId) {
      return (this.db.prepare('SELECT COUNT(*) as count FROM messages WHERE conversation_id = ?').get(conversationId) as { count: number }).count;
    }
    return (this.db.prepare('SELECT COUNT(*) as count FROM messages').get() as { count: number }).count;
  }

  private rowToMessage(row: Record<string, unknown>): Message {
    return {
      id: row.id as string,
      conversation_id: row.conversation_id as string,
      parent_id: row.parent_id as string | null,
      timestamp: new Date(row.timestamp as string),
      role: row.role as 'user' | 'assistant' | 'system',
      content: row.content as string,
      tokens: row.tokens as number,
      embedding: null,
      embedding_model: row.embedding_model as string | null,
      topics: JSON.parse(row.topics as string || '[]') as string[],
      entities: JSON.parse(row.entities as string || '[]') as EntityMention[],
      sentiment: row.sentiment ? JSON.parse(row.sentiment as string) as SentimentScore : null,
      intent: row.intent as string | null,
      importance_score: row.importance_score as number,
      recall_count: row.recall_count as number,
      last_recalled: row.last_recalled ? new Date(row.last_recalled as string) : null,
      prev_msg_id: row.prev_msg_id as string | null,
      next_msg_id: row.next_msg_id as string | null,
      related_msg_ids: JSON.parse(row.related_msg_ids as string || '[]') as string[],
      personality_signals: row.personality_signals ? JSON.parse(row.personality_signals as string) as PersonalitySignals : null,
      created_at: new Date(row.created_at as string),
      updated_at: new Date(row.updated_at as string),
      metadata: JSON.parse(row.metadata as string || '{}') as Record<string, unknown>,
    };
  }
}
