import type { Database } from 'bun:sqlite';
import type { Message, MessageInsert, MessageFilter, MessageSearchResult, SentimentScore, PersonalitySignals, EntityMention } from '../types/message';
import { generateId } from '../utils/crypto';
import { logger } from '../utils/logger';

export class MessageStore {
  constructor(private db: Database) {}

  create(data: MessageInsert): Message {
    const id = data.id || generateId();
    const now = new Date().toISOString();
    
    this.db.run(`
      INSERT INTO messages (
        id, conversation_id, parent_id, timestamp, role, content, tokens,
        embedding_model, topics, entities, sentiment, intent,
        importance_score, recall_count, last_recalled,
        prev_msg_id, next_msg_id, related_msg_ids,
        personality_signals, metadata, created_at, updated_at
      ) VALUES (
        $id, $cid, $pid, $ts, $role, $content, $tokens,
        $emodel, $topics, $entities, $sentiment, $intent,
        $importance, $recall, $lastRecall,
        $prevId, $nextId, $related,
        $pSignals, $meta, $now, $now
      )
    `, {
      $id: id,
      $cid: data.conversation_id,
      $pid: data.parent_id || null,
      $ts: data.timestamp?.toISOString() || now,
      $role: data.role,
      $content: data.content,
      $tokens: data.tokens,
      $emodel: data.embedding_model || null,
      $topics: JSON.stringify(data.topics || []),
      $entities: JSON.stringify(data.entities || []),
      $sentiment: data.sentiment ? JSON.stringify(data.sentiment) : null,
      $intent: data.intent || null,
      $importance: data.importance_score ?? 0.5,
      $recall: data.recall_count ?? 0,
      $lastRecall: data.last_recalled?.toISOString() || null,
      $prevId: data.prev_msg_id || null,
      $nextId: data.next_msg_id || null,
      $related: JSON.stringify(data.related_msg_ids || []),
      $pSignals: data.personality_signals ? JSON.stringify(data.personality_signals) : null,
      $meta: JSON.stringify(data.metadata || {}),
      $now: now
    });

    if (data.prev_msg_id) {
      this.db.run('UPDATE messages SET next_msg_id = $nextId WHERE id = $id', { 
        $nextId: id, 
        $id: data.prev_msg_id 
      });
    }

    this.db.run(
      'UPDATE conversations SET message_count = message_count + 1, total_tokens = total_tokens + $tokens, updated_at = $now WHERE id = $cid',
      { $tokens: data.tokens, $now: now, $cid: data.conversation_id }
    );

    return this.getById(id)!;
  }

  getById(id: string): Message | null {
    const stmt = this.db.query('SELECT * FROM messages WHERE id = $id');
    const row = stmt.get({ $id: id }) as Record<string, unknown> | undefined;
    return row ? this.rowToMessage(row) : null;
  }

  getByConversation(conversationId: string, limit?: number, offset?: number): Message[] {
    let query = 'SELECT * FROM messages WHERE conversation_id = $cid ORDER BY timestamp ASC';
    const params: Record<string, string | number> = { $cid: conversationId };
    
    if (limit) {
      query += ' LIMIT $limit';
      params.$limit = limit;
      if (offset) {
        query += ' OFFSET $offset';
        params.$offset = offset;
      }
    }
    
    const stmt = this.db.query(query);
    const rows = stmt.all(params) as Record<string, unknown>[];
    return rows.map(row => this.rowToMessage(row));
  }

  getRecentMessages(conversationId: string, limit: number = 50): Message[] {
    const stmt = this.db.query(`
      SELECT * FROM messages 
      WHERE conversation_id = $cid 
      ORDER BY timestamp DESC 
      LIMIT $limit
    `);
    const rows = stmt.all({ $cid: conversationId, $limit: limit }) as Record<string, unknown>[];
    return rows.reverse().map(row => this.rowToMessage(row));
  }

  update(id: string, updates: Partial<MessageInsert>): Message | null {
    const allowedFields = [
      'content', 'tokens', 'embedding_model', 'topics', 'entities',
      'sentiment', 'intent', 'importance_score', 'recall_count',
      'last_recalled', 'related_msg_ids', 'personality_signals', 'metadata'
    ] as const;
    
    const setClauses: string[] = [];
    const values: Record<string, string | number | null> = {};
    
    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key as typeof allowedFields[number])) {
        setClauses.push(`${key} = $${key}`);
        if (['topics', 'entities', 'related_msg_ids', 'personality_signals', 'metadata'].includes(key)) {
          values[`$${key}`] = JSON.stringify(value);
        } else if (key === 'sentiment' && value) {
          values[`$${key}`] = JSON.stringify(value);
        } else if (key === 'last_recalled' && value instanceof Date) {
          values[`$${key}`] = (value as Date).toISOString();
        } else {
          values[`$${key}`] = value as string | number | null;
        }
      }
    }
    
    if (setClauses.length === 0) return this.getById(id);
    
    setClauses.push('updated_at = $updated_at');
    values['$updated_at'] = new Date().toISOString();
    values['$id'] = id;
    
    this.db.run(`UPDATE messages SET ${setClauses.join(', ')} WHERE id = $id`, values);
    
    return this.getById(id);
  }

  delete(id: string): boolean {
    const msg = this.getById(id);
    if (!msg) return false;
    
    if (msg.prev_msg_id) {
      this.db.run('UPDATE messages SET next_msg_id = $nextId WHERE id = $id', { 
        $nextId: msg.next_msg_id, 
        $id: msg.prev_msg_id 
      });
    }
    if (msg.next_msg_id) {
      this.db.run('UPDATE messages SET prev_msg_id = $prevId WHERE id = $id', { 
        $prevId: msg.prev_msg_id, 
        $id: msg.next_msg_id 
      });
    }
    
    this.db.run(
      'UPDATE conversations SET message_count = message_count - 1, total_tokens = total_tokens - $tokens WHERE id = $cid',
      { $tokens: msg.tokens, $cid: msg.conversation_id }
    );
    
    const result = this.db.run('DELETE FROM messages WHERE id = $id', { $id: id });
    return result.changes > 0;
  }

  deleteByConversation(conversationId: string): number {
    const result = this.db.run('DELETE FROM messages WHERE conversation_id = $cid', { $cid: conversationId });
    return result.changes;
  }

  searchFullText(query: string, limit: number = 20, conversationId?: string): MessageSearchResult[] {
    const escapedQuery = query.replace(/['"]/g, '').replace(/[^\w\s]/g, ' ').trim();
    if (!escapedQuery) return [];

    let sql = `
      SELECT m.*, bm25(messages_fts) as relevance_score
      FROM messages m
      JOIN messages_fts ON m.rowid = messages_fts.rowid
      WHERE messages_fts MATCH $query
    `;
    const params: Record<string, string | number> = { $query: escapedQuery };
    
    if (conversationId) {
      sql += ' AND m.conversation_id = $cid';
      params.$cid = conversationId;
    }
    
    sql += ' ORDER BY relevance_score DESC LIMIT $limit';
    params.$limit = limit;
    
    try {
      const stmt = this.db.query(sql);
      const rows = stmt.all(params) as Record<string, unknown>[];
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
    const stmt = this.db.query(`
      SELECT * FROM messages
      WHERE timestamp BETWEEN $start AND $end
      ORDER BY timestamp ASC
      LIMIT $limit
    `);
    const rows = stmt.all({ 
      $start: startDate.toISOString(), 
      $end: endDate.toISOString(), 
      $limit: limit 
    }) as Record<string, unknown>[];
    return rows.map(row => this.rowToMessage(row));
  }

  searchByImportance(minImportance: number, limit: number = 100): Message[] {
    const stmt = this.db.query(`
      SELECT * FROM messages
      WHERE importance_score >= $min
      ORDER BY importance_score DESC, timestamp DESC
      LIMIT $limit
    `);
    const rows = stmt.all({ $min: minImportance, $limit: limit }) as Record<string, unknown>[];
    return rows.map(row => this.rowToMessage(row));
  }

  recordRecall(id: string): void {
    this.db.run(`
      UPDATE messages 
      SET recall_count = recall_count + 1, last_recalled = $now, updated_at = $now
      WHERE id = $id
    `, { $now: new Date().toISOString(), $id: id });
  }

  updateEmbedding(id: string, embedding: number[], model: string): void {
    this.db.run('UPDATE messages SET embedding_model = $model, updated_at = $now WHERE id = $id', { 
      $model: model, 
      $now: new Date().toISOString(), 
      $id: id 
    });
    logger.debug(`Embedding metadata updated for message ${id}`);
  }

  getByFilter(filter: MessageFilter): Message[] {
    let sql = 'SELECT * FROM messages WHERE 1=1';
    const params: Record<string, string | number> = {};
    
    if (filter.conversation_id) {
      sql += ' AND conversation_id = $cid';
      params.$cid = filter.conversation_id;
    }
    
    if (filter.role) {
      sql += ' AND role = $role';
      params.$role = filter.role;
    }
    
    if (filter.start_date) {
      sql += ' AND timestamp >= $start';
      params.$start = filter.start_date.toISOString();
    }
    
    if (filter.end_date) {
      sql += ' AND timestamp <= $end';
      params.$end = filter.end_date.toISOString();
    }
    
    if (filter.min_importance !== undefined) {
      sql += ' AND importance_score >= $min';
      params.$min = filter.min_importance;
    }
    
    sql += ' ORDER BY timestamp DESC';
    
    if (filter.limit) {
      sql += ' LIMIT $limit';
      params.$limit = filter.limit;
      if (filter.offset) {
        sql += ' OFFSET $offset';
        params.$offset = filter.offset;
      }
    }
    
    const stmt = this.db.query(sql);
    const rows = stmt.all(params) as Record<string, unknown>[];
    return rows.map(row => this.rowToMessage(row));
  }

  count(conversationId?: string): number {
    if (conversationId) {
      const stmt = this.db.query('SELECT COUNT(*) as count FROM messages WHERE conversation_id = $cid');
      const row = stmt.get({ $cid: conversationId }) as { count: number };
      return row.count;
    }
    const stmt = this.db.query('SELECT COUNT(*) as count FROM messages');
    const row = stmt.get() as { count: number };
    return row.count;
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
