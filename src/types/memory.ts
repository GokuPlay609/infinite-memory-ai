import type { MemoryStats } from './config';

export type RetrievalType = 'vector' | 'fulltext' | 'entity' | 'temporal' | 'hybrid';

export interface RetrievalOptions {
  query: string;
  types?: RetrievalType[];
  limit?: number;
  min_score?: number;
  include_context?: boolean;
  context_window?: number;
  date_range?: {
    start?: Date;
    end?: Date;
  };
  entity_filter?: string[];
  conversation_filter?: string[];
  importance_weight?: number;
  recency_weight?: number;
}

export interface RetrievalResult {
  messages: import('./message').MessageSearchResult[];
  total_found: number;
  retrieval_types_used: RetrievalType[];
  query_embedding?: number[];
  expanded_query?: string;
}

export interface ContextWindow {
  system_prompt: string;
  personality_context: string;
  conversation_context: import('./message').Message[];
  retrieved_memories: import('./message').Message[];
  entity_context: import('./entity').Entity[];
  proactive_context: string;
  total_tokens: number;
  max_tokens: number;
}

export interface ContextOptions {
  max_tokens: number;
  current_conversation_id: string;
  include_personality?: boolean;
  include_memories?: boolean;
  memory_limit?: number;
  include_entities?: boolean;
}

export type { MemoryStats };
