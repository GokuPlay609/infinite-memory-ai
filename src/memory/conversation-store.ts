import type { Database } from '../storage/database';
import type { Conversation, ConversationInsert, ConversationFilter } from '../types/conversation';
import { generateId } from '../utils/crypto';
import { logger } from '../utils/logger';

export class ConversationStore {
  constructor(private db: Database) {}

  create(data: ConversationInsert = {}): Conversation {
    const id = data.id || generateId();
    const now = new Date().toISOString();
    
    const stmt = this.db.prepare(`
      INSERT INTO conversations (
        id, title, started_at, ended_at, message_count, total_tokens,
        summary, topics, participants, metadata, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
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
    );

    return this.getById(id)!;
  }

  getById(id: string): Conversation | null {
    const row = this.db.prepare('SELECT * FROM conversations WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.rowToConversation(row) : null;
  }

  getRecent(limit: number = 10): Conversation[] {
    const rows = this.db.prepare(`
      SELECT * FROM conversations 
      ORDER BY started_at DESC 
      LIMIT ?
    `).all(limit) as Record<string, unknown>[];
    
    return rows.map(row => this.rowToConversation(row));
  }

  getActive(): Conversation | null {
    const row = this.db.prepare(`
      SELECT * FROM conversations 
      WHERE ended_at IS NULL 
      ORDER BY started_at DESC 
      LIMIT 1
    `).get() as Record<string, unknown> | undefined;
    
    return row ? this.rowToConversation(row) : null;
  }

  update(id: string, updates: Partial<ConversationInsert>): Conversation | null {
    const allowedFields = [
      'title', 'ended_at', 'message_count', 'total_tokens',
      'summary', 'topics', 'participants', 'metadata'
    ];
    
    const setClauses: string[] = [];
    const values: unknown[] = [];
    
    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key)) {
        setClauses.push(`${key} = ?`);
        if (['topics', 'participants', 'metadata'].includes(key)) {
          values.push(JSON.stringify(value));
        } else if (key === 'ended_at' && value instanceof Date) {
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
    
    this.db.prepare(`UPDATE conversations SET ${setClauses.join(', ')} WHERE id = ?`).run(...values);
    
    return this.getById(id);
  }

  end(id: string): Conversation | null {
    return this.update(id, { ended_at: new Date() });
  }

  delete(id: string): boolean {
    this.db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(id);
    const result = this.db.prepare('DELETE FROM conversations WHERE id = ?').run(id);
    return result.changes > 0;
  }

  getByFilter(filter: ConversationFilter): Conversation[] {
    let sql = 'SELECT * FROM conversations WHERE 1=1';
    const params: unknown[] = [];
    
    if (filter.started_after) {
      sql += ' AND started_at >= ?';
      params.push(filter.started_after.toISOString());
    }
    
    if (filter.started_before) {
      sql += ' AND started_at <= ?';
      params.push(filter.started_before.toISOString());
    }
    
    sql += ' ORDER BY started_at DESC';
    
    if (filter.limit) {
      sql += ' LIMIT ?';
      params.push(filter.limit);
      if (filter.offset) {
        sql += ' OFFSET ?';
        params.push(filter.offset);
      }
    }
    
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map(row => this.rowToConversation(row));
  }

  updateSummary(id: string, summary: string): void {
    this.db.prepare(`
      UPDATE conversations SET summary = ?, updated_at = ? WHERE id = ?
    `).run(summary, new Date().toISOString(), id);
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
    return (this.db.prepare('SELECT COUNT(*) as count FROM conversations').get() as { count: number }).count;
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
