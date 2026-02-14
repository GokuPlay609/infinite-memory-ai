import type { Database } from 'bun:sqlite';
import type { Conversation, ConversationInsert, ConversationFilter } from '../types/conversation';
import { generateId } from '../utils/crypto';
import { logger } from '../utils/logger';

export class ConversationStore {
  constructor(private db: Database) {}

  create(data: ConversationInsert = {}): Conversation {
    const id = data.id || generateId();
    const now = new Date().toISOString();
    
    this.db.run(`
      INSERT INTO conversations (
        id, title, started_at, ended_at, message_count, total_tokens,
        summary, topics, participants, metadata, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      id,
      data.title || 'New Conversation',
      data.started_at?.toISOString() || now,
      data.ended_at?.toISOString() || null,
      data.message_count ?? 0,
      data.total_tokens ?? 0,
      data.summary || null,
      JSON.stringify(data.topics || []),
      JSON.stringify(data.participants || []),
      JSON.stringify(data.metadata || {}),
      now,
      now
    ]);

    return this.getById(id)!;
  }

  getById(id: string): Conversation | null {
    const stmt = this.db.query('SELECT * FROM conversations WHERE id = $id');
    const row = stmt.get({ $id: id }) as Record<string, unknown> | undefined;
    return row ? this.rowToConversation(row) : null;
  }

  getRecent(limit: number = 10): Conversation[] {
    const stmt = this.db.query('SELECT * FROM conversations ORDER BY started_at DESC LIMIT $limit');
    const rows = stmt.all({ $limit: limit }) as Record<string, unknown>[];
    return rows.map(row => this.rowToConversation(row));
  }

  getActive(): Conversation | null {
    const stmt = this.db.query('SELECT * FROM conversations WHERE ended_at IS NULL ORDER BY started_at DESC LIMIT 1');
    const row = stmt.get() as Record<string, unknown> | undefined;
    return row ? this.rowToConversation(row) : null;
  }

  update(id: string, updates: Partial<ConversationInsert>): Conversation | null {
    const allowedFields = [
      'title', 'ended_at', 'message_count', 'total_tokens',
      'summary', 'topics', 'participants', 'metadata'
    ] as const;
    
    const setClauses: string[] = [];
    const values: Record<string, string | number | null> = {};
    
    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key as typeof allowedFields[number])) {
        setClauses.push(`${key} = $${key}`);
        if (['topics', 'participants', 'metadata'].includes(key)) {
          values[`$${key}`] = JSON.stringify(value);
        } else if (key === 'ended_at' && value instanceof Date) {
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
    
    this.db.run(`UPDATE conversations SET ${setClauses.join(', ')} WHERE id = $id`, values);
    
    return this.getById(id);
  }

  end(id: string): Conversation | null {
    return this.update(id, { ended_at: new Date() });
  }

  delete(id: string): boolean {
    this.db.run('DELETE FROM messages WHERE conversation_id = $id', { $id: id });
    const result = this.db.run('DELETE FROM conversations WHERE id = $id', { $id: id });
    return result.changes > 0;
  }

  getByFilter(filter: ConversationFilter): Conversation[] {
    let sql = 'SELECT * FROM conversations WHERE 1=1';
    const params: Record<string, string | number> = {};
    
    if (filter.started_after) {
      sql += ' AND started_at >= $started_after';
      params.$started_after = filter.started_after.toISOString();
    }
    
    if (filter.started_before) {
      sql += ' AND started_at <= $started_before';
      params.$started_before = filter.started_before.toISOString();
    }
    
    sql += ' ORDER BY started_at DESC';
    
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
    return rows.map(row => this.rowToConversation(row));
  }

  updateSummary(id: string, summary: string): void {
    this.db.run('UPDATE conversations SET summary = $summary, updated_at = $updated_at WHERE id = $id', {
      $summary: summary,
      $updated_at: new Date().toISOString(),
      $id: id
    });
  }

  addTopic(id: string, topic: string): void {
    const conv = this.getById(id);
    if (conv && !conv.topics.includes(topic)) {
      conv.topics.push(topic);
      this.update(id, { topics: conv.topics });
    }
  }

  addParticipant(id: string, participant: string): void {
    const conv = this.getById(id);
    if (conv && !conv.participants.includes(participant)) {
      conv.participants.push(participant);
      this.update(id, { participants: conv.participants });
    }
  }

  count(): number {
    const stmt = this.db.query('SELECT COUNT(*) as count FROM conversations');
    const row = stmt.get() as { count: number };
    return row.count;
  }

  private rowToConversation(row: Record<string, unknown>): Conversation {
    return {
      id: row.id as string,
      title: row.title as string,
      started_at: new Date(row.started_at as string),
      ended_at: row.ended_at ? new Date(row.ended_at as string) : null,
      message_count: row.message_count as number,
      total_tokens: row.total_tokens as number,
      summary: row.summary as string | null,
      topics: JSON.parse(row.topics as string || '[]') as string[],
      participants: JSON.parse(row.participants as string || '[]') as string[],
      metadata: JSON.parse(row.metadata as string || '{}') as Record<string, unknown>,
      created_at: new Date(row.created_at as string),
      updated_at: new Date(row.updated_at as string),
    };
  }
}
