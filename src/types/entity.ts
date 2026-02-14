export type EntityType = 'person' | 'place' | 'thing' | 'concept' | 'event' | 'other';

export interface Relationship {
  id: string;
  entity_a: string;
  entity_b: string;
  type: string;
  strength: number;
  context: string;
  established_at: Date;
}

export interface Entity {
  id: string;
  name: string;
  type: EntityType;
  aliases: string[];
  first_mentioned: Date;
  last_mentioned: Date;
  mention_count: number;
  attributes: Record<string, unknown>;
  relationships: Relationship[];
  created_at: Date;
  updated_at: Date;
}

export interface EntityInsert {
  id?: string;
  name: string;
  type?: EntityType;
  aliases?: string[];
  mention_count?: number;
  attributes?: Record<string, unknown>;
}

export interface EntityFilter {
  type?: EntityType;
  name_contains?: string;
  min_mentions?: number;
  limit?: number;
  offset?: number;
}
