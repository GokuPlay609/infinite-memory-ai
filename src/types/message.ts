import type { PersonalitySignals } from './personality';

export type { PersonalitySignals };

export type MessageRole = 'user' | 'assistant' | 'system';

export interface SentimentScore {
  positive: number;
  negative: number;
  neutral: number;
  compound: number;
}

export interface EntityMention {
  name: string;
  type: string;
  confidence: number;
}

export interface Message {
  id: string;
  conversation_id: string;
  parent_id: string | null;
  timestamp: Date;
  
  role: MessageRole;
  content: string;
  tokens: number;
  
  embedding: number[] | null;
  embedding_model: string | null;
  
  topics: string[];
  entities: EntityMention[];
  sentiment: SentimentScore | null;
  intent: string | null;
  
  importance_score: number;
  recall_count: number;
  last_recalled: Date | null;
  
  prev_msg_id: string | null;
  next_msg_id: string | null;
  related_msg_ids: string[];
  
  personality_signals: PersonalitySignals | null;
  
  created_at: Date;
  updated_at: Date;
  metadata: Record<string, unknown>;
}

export interface MessageInsert {
  id?: string;
  conversation_id: string;
  parent_id?: string | null;
  timestamp?: Date;
  role: MessageRole;
  content: string;
  tokens: number;
  embedding?: number[] | null;
  embedding_model?: string | null;
  topics?: string[];
  entities?: EntityMention[];
  sentiment?: SentimentScore | null;
  intent?: string | null;
  importance_score?: number;
  recall_count?: number;
  last_recalled?: Date | null;
  prev_msg_id?: string | null;
  next_msg_id?: string | null;
  related_msg_ids?: string[];
  personality_signals?: PersonalitySignals | null;
  metadata?: Record<string, unknown>;
}

export interface MessageSearchResult extends Message {
  relevance_score: number;
  search_type: 'vector' | 'fulltext' | 'entity' | 'temporal';
}

export interface MessageFilter {
  conversation_id?: string;
  role?: MessageRole;
  start_date?: Date;
  end_date?: Date;
  topics?: string[];
  entities?: string[];
  min_importance?: number;
  limit?: number;
  offset?: number;
}
