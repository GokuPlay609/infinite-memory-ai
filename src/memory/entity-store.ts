import type { Database } from '../storage/database';
import type { Entity, EntityInsert, EntityFilter, Relationship } from '../types/entity';
import { generateId } from '../utils/crypto';
import { logger } from '../utils/logger';

export class EntityStore {
  constructor(private db: Database) {}

  create(data: EntityInsert): Entity {
    const id = data.id || generateId();
    const now = new Date().toISOString();
    
    const stmt = this.db.prepare(`
      INSERT INTO entities (
        id, name, type, aliases, first_mentioned, last_mentioned,
        mention_count, attributes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      id,
      data.name,
      data.type || 'other',
      JSON.stringify(data.aliases || []),
      now,
      now,
      data.mention_count ?? 1,
      JSON.stringify(data.attributes || {}),
      now,
      now
    );

    return this.getById(id)!;
  }

  getById(id: string): Entity | null {
    const row = this.db.prepare('SELECT * FROM entities WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.rowToEntity(row) : null;
  }

  getByName(name: string): Entity | null {
    const row = this.db.prepare('SELECT * FROM entities WHERE name = ? COLLATE NOCASE').get(name) as Record<string, unknown> | undefined;
    return row ? this.rowToEntity(row) : null;
  }

  findOrCreate(name: string, type: EntityInsert['type'] = 'other'): Entity {
    let entity = this.getByName(name);
    if (!entity) {
      entity = this.create({ name, type });
      logger.debug(`Created new entity: ${name}`);
    }
    return entity;
  }

  recordMention(entityId: string, messageId: string, confidence: number = 1.0, context?: string): void {
    const now = new Date().toISOString();
    
    this.db.prepare(`
      INSERT INTO message_entities (id, message_id, entity_id, confidence, context, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(generateId(), messageId, entityId, confidence, context || null, now);
    
    this.db.prepare(`
      UPDATE entities 
      SET mention_count = mention_count + 1, last_mentioned = ?, updated_at = ?
      WHERE id = ?
    `).run(now, now, entityId);
  }

  update(id: string, updates: Partial<EntityInsert>): Entity | null {
    const allowedFields = ['name', 'type', 'aliases', 'attributes'];
    
    const setClauses: string[] = [];
    const values: unknown[] = [];
    
    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key)) {
        setClauses.push(`${key} = ?`);
        if (['aliases', 'attributes'].includes(key)) {
          values.push(JSON.stringify(value));
        } else {
          values.push(value);
        }
      }
    }
    
    if (setClauses.length === 0) return this.getById(id);
    
    setClauses.push('updated_at = ?');
    values.push(new Date().toISOString());
    values.push(id);
    
    this.db.prepare(`UPDATE entities SET ${setClauses.join(', ')} WHERE id = ?`).run(...values);
    
    return this.getById(id);
  }

  delete(id: string): boolean {
    this.db.prepare('DELETE FROM message_entities WHERE entity_id = ?').run(id);
    this.db.prepare('DELETE FROM relationships WHERE entity_a = ? OR entity_b = ?').run(id, id);
    const result = this.db.prepare('DELETE FROM entities WHERE id = ?').run(id);
    return result.changes > 0;
  }

  searchByName(query: string, limit: number = 20): Entity[] {
    const rows = this.db.prepare(`
      SELECT * FROM entities 
      WHERE name LIKE ? COLLATE NOCASE
      ORDER BY mention_count DESC
      LIMIT ?
    `).all(`%${query}%`, limit) as Record<string, unknown>[];
    
    return rows.map(row => this.rowToEntity(row));
  }

  getByType(type: EntityInsert['type'], limit: number = 100): Entity[] {
    const rows = this.db.prepare(`
      SELECT * FROM entities 
      WHERE type = ?
      ORDER BY mention_count DESC
      LIMIT ?
    `).all(type, limit) as Record<string, unknown>[];
    
    return rows.map(row => this.rowToEntity(row));
  }

  getByMessage(messageId: string): Array<Entity & { confidence: number; context: string | null }> {
    const rows = this.db.prepare(`
      SELECT e.*, me.confidence, me.context
      FROM entities e
      JOIN message_entities me ON e.id = me.entity_id
      WHERE me.message_id = ?
      ORDER BY me.confidence DESC
    `).all(messageId) as Record<string, unknown>[];
    
    return rows.map(row => ({
      ...this.rowToEntity(row),
      confidence: row.confidence as number,
      context: row.context as string | null,
    }));
  }

  getMessagesForEntity(entityId: string, limit: number = 50): string[] {
    const rows = this.db.prepare(`
      SELECT message_id FROM message_entities 
      WHERE entity_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `).all(entityId, limit) as { message_id: string }[];
    
    return rows.map(r => r.message_id);
  }

  createRelationship(entityAId: string, entityBId: string, type: string, strength: number = 0.5, context?: string): Relationship {
    const id = generateId();
    const now = new Date().toISOString();
    
    this.db.prepare(`
      INSERT INTO relationships (id, entity_a, entity_b, type, strength, context, established_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, entityAId, entityBId, type, strength, context || null, now);
    
    return this.getRelationshipById(id)!;
  }

  getRelationshipById(id: string): Relationship | null {
    const row = this.db.prepare('SELECT * FROM relationships WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.rowToRelationship(row) : null;
  }

  getRelationships(entityId: string): Relationship[] {
    const rows = this.db.prepare(`
      SELECT * FROM relationships 
      WHERE entity_a = ? OR entity_b = ?
      ORDER BY strength DESC
    `).all(entityId, entityId) as Record<string, unknown>[];
    
    return rows.map(row => this.rowToRelationship(row));
  }

  getRelatedEntities(entityId: string, maxDepth: number = 2): Entity[] {
    const visited = new Set<string>();
    const result: Entity[] = [];
    const queue: string[] = [entityId];
    let depth = 0;
    
    while (queue.length > 0 && depth < maxDepth) {
      const currentId = queue.shift()!;
      if (visited.has(currentId)) continue;
      visited.add(currentId);
      
      const relationships = this.getRelationships(currentId);
      for (const rel of relationships) {
        const relatedId = rel.entity_a === currentId ? rel.entity_b : rel.entity_a;
        if (!visited.has(relatedId)) {
          const entity = this.getById(relatedId);
          if (entity) {
            result.push(entity);
            queue.push(relatedId);
          }
        }
      }
      depth++;
    }
    
    return result;
  }

  getByFilter(filter: EntityFilter): Entity[] {
    let sql = 'SELECT * FROM entities WHERE 1=1';
    const params: unknown[] = [];
    
    if (filter.type) {
      sql += ' AND type = ?';
      params.push(filter.type);
    }
    
    if (filter.name_contains) {
      sql += ' AND name LIKE ?';
      params.push(`%${filter.name_contains}%`);
    }
    
    if (filter.min_mentions !== undefined) {
      sql += ' AND mention_count >= ?';
      params.push(filter.min_mentions);
    }
    
    sql += ' ORDER BY mention_count DESC';
    
    if (filter.limit) {
      sql += ' LIMIT ?';
      params.push(filter.limit);
      if (filter.offset) {
        sql += ' OFFSET ?';
        params.push(filter.offset);
      }
    }
    
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map(row => this.rowToEntity(row));
  }

  count(): number {
    return (this.db.prepare('SELECT COUNT(*) as count FROM entities').get() as { count: number }).count;
  }

  private rowToEntity(row: Record<string, unknown>): Entity {
    return {
      id: row.id as string,
      name: row.name as string,
      type: row.type as Entity['type'],
      aliases: JSON.parse(row.aliases as string || '[]') as string[],
      first_mentioned: new Date(row.first_mentioned as string),
      last_mentioned: new Date(row.last_mentioned as string),
      mention_count: row.mention_count as number,
      attributes: JSON.parse(row.attributes as string || '{}') as Record<string, unknown>,
      relationships: [],
      created_at: new Date(row.created_at as string),
      updated_at: new Date(row.updated_at as string),
    };
  }

  private rowToRelationship(row: Record<string, unknown>): Relationship {
    return {
      id: row.id as string,
      entity_a: row.entity_a as string,
      entity_b: row.entity_b as string,
      type: row.type as string,
      strength: row.strength as number,
      context: row.context as string,
      established_at: new Date(row.established_at as string),
    };
  }
}
