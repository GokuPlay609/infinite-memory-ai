import type { Database } from 'bun:sqlite';
import type { Entity, EntityInsert, EntityFilter, Relationship } from '../types/entity';
import { generateId } from '../utils/crypto';
import { logger } from '../utils/logger';

export class EntityStore {
  constructor(private db: Database) {}

  create(data: EntityInsert): Entity {
    const id = data.id || generateId();
    const now = new Date().toISOString();
    
    this.db.run(`
      INSERT INTO entities (
        id, name, type, aliases, first_mentioned, last_mentioned,
        mention_count, attributes, created_at, updated_at
      ) VALUES ($id, $name, $type, $aliases, $now, $now, $count, $attrs, $now, $now)
    `, {
      $id: id,
      $name: data.name,
      $type: data.type || 'other',
      $aliases: JSON.stringify(data.aliases || []),
      $now: now,
      $count: data.mention_count ?? 1,
      $attrs: JSON.stringify(data.attributes || {}),
    });

    return this.getById(id)!;
  }

  getById(id: string): Entity | null {
    const stmt = this.db.query('SELECT * FROM entities WHERE id = $id');
    const row = stmt.get({ $id: id }) as Record<string, unknown> | undefined;
    return row ? this.rowToEntity(row) : null;
  }

  getByName(name: string): Entity | null {
    const stmt = this.db.query('SELECT * FROM entities WHERE name = $name COLLATE NOCASE');
    const row = stmt.get({ $name: name }) as Record<string, unknown> | undefined;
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
    
    this.db.run(`
      INSERT INTO message_entities (id, message_id, entity_id, confidence, context, created_at)
      VALUES ($id, $mid, $eid, $conf, $ctx, $now)
    `, {
      $id: generateId(),
      $mid: messageId,
      $eid: entityId,
      $conf: confidence,
      $ctx: context || null,
      $now: now
    });
    
    this.db.run(`
      UPDATE entities 
      SET mention_count = mention_count + 1, last_mentioned = $now, updated_at = $now
      WHERE id = $id
    `, { $now: now, $id: entityId });
  }

  update(id: string, updates: Partial<EntityInsert>): Entity | null {
    const allowedFields = ['name', 'type', 'aliases', 'attributes'] as const;
    
    const setClauses: string[] = [];
    const values: Record<string, string> = {};
    
    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key as typeof allowedFields[number])) {
        setClauses.push(`${key} = $${key}`);
        if (['aliases', 'attributes'].includes(key)) {
          values[`$${key}`] = JSON.stringify(value);
        } else {
          values[`$${key}`] = String(value);
        }
      }
    }
    
    if (setClauses.length === 0) return this.getById(id);
    
    setClauses.push('updated_at = $updated_at');
    values['$updated_at'] = new Date().toISOString();
    values['$id'] = id;
    
    this.db.run(`UPDATE entities SET ${setClauses.join(', ')} WHERE id = $id`, values);
    
    return this.getById(id);
  }

  delete(id: string): boolean {
    this.db.run('DELETE FROM message_entities WHERE entity_id = $id', { $id: id });
    this.db.run('DELETE FROM relationships WHERE entity_a = $id OR entity_b = $id', { $id: id });
    const result = this.db.run('DELETE FROM entities WHERE id = $id', { $id: id });
    return result.changes > 0;
  }

  searchByName(query: string, limit: number = 20): Entity[] {
    const stmt = this.db.query(`
      SELECT * FROM entities 
      WHERE name LIKE $query COLLATE NOCASE
      ORDER BY mention_count DESC
      LIMIT $limit
    `);
    const rows = stmt.all({ $query: `%${query}%`, $limit: limit }) as Record<string, unknown>[];
    return rows.map(row => this.rowToEntity(row));
  }

  getByType(type: EntityInsert['type'], limit: number = 100): Entity[] {
    const stmt = this.db.query(`
      SELECT * FROM entities 
      WHERE type = $type
      ORDER BY mention_count DESC
      LIMIT $limit
    `);
    const rows = stmt.all({ $type: type, $limit: limit }) as Record<string, unknown>[];
    return rows.map(row => this.rowToEntity(row));
  }

  getByMessage(messageId: string): Array<Entity & { confidence: number; context: string | null }> {
    const stmt = this.db.query(`
      SELECT e.*, me.confidence, me.context
      FROM entities e
      JOIN message_entities me ON e.id = me.entity_id
      WHERE me.message_id = $mid
      ORDER BY me.confidence DESC
    `);
    const rows = stmt.all({ $mid: messageId }) as Record<string, unknown>[];
    return rows.map(row => ({
      ...this.rowToEntity(row),
      confidence: row.confidence as number,
      context: row.context as string | null,
    }));
  }

  getMessagesForEntity(entityId: string, limit: number = 50): string[] {
    const stmt = this.db.query(`
      SELECT message_id FROM message_entities 
      WHERE entity_id = $eid
      ORDER BY created_at DESC
      LIMIT $limit
    `);
    const rows = stmt.all({ $eid: entityId, $limit: limit }) as { message_id: string }[];
    return rows.map(r => r.message_id);
  }

  createRelationship(entityAId: string, entityBId: string, type: string, strength: number = 0.5, context?: string): Relationship {
    const id = generateId();
    const now = new Date().toISOString();
    
    this.db.run(`
      INSERT INTO relationships (id, entity_a, entity_b, type, strength, context, established_at)
      VALUES ($id, $a, $b, $type, $str, $ctx, $now)
    `, {
      $id: id,
      $a: entityAId,
      $b: entityBId,
      $type: type,
      $str: strength,
      $ctx: context || null,
      $now: now
    });
    
    return this.getRelationshipById(id)!;
  }

  getRelationshipById(id: string): Relationship | null {
    const stmt = this.db.query('SELECT * FROM relationships WHERE id = $id');
    const row = stmt.get({ $id: id }) as Record<string, unknown> | undefined;
    return row ? this.rowToRelationship(row) : null;
  }

  getRelationships(entityId: string): Relationship[] {
    const stmt = this.db.query(`
      SELECT * FROM relationships 
      WHERE entity_a = $id OR entity_b = $id
      ORDER BY strength DESC
    `);
    const rows = stmt.all({ $id: entityId }) as Record<string, unknown>[];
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
    const params: Record<string, string | number> = {};
    
    if (filter.type) {
      sql += ' AND type = $type';
      params.$type = filter.type;
    }
    
    if (filter.name_contains) {
      sql += ' AND name LIKE $name';
      params.$name = `%${filter.name_contains}%`;
    }
    
    if (filter.min_mentions !== undefined) {
      sql += ' AND mention_count >= $min';
      params.$min = filter.min_mentions;
    }
    
    sql += ' ORDER BY mention_count DESC';
    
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
    return rows.map(row => this.rowToEntity(row));
  }

  count(): number {
    const stmt = this.db.query('SELECT COUNT(*) as count FROM entities');
    const row = stmt.get() as { count: number };
    return row.count;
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
