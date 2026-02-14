export interface Conversation {
  id: string;
  title: string;
  started_at: Date;
  ended_at: Date | null;
  message_count: number;
  total_tokens: number;
  summary: string | null;
  topics: string[];
  participants: string[];
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface ConversationInsert {
  id?: string;
  title?: string;
  started_at?: Date;
  ended_at?: Date | null;
  message_count?: number;
  total_tokens?: number;
  summary?: string | null;
  topics?: string[];
  participants?: string[];
  metadata?: Record<string, unknown>;
}

export interface ConversationSummary {
  id: string;
  conversation_id: string;
  summary_text: string;
  message_range_start: number;
  message_range_end: number;
  level: number;
  created_at: Date;
}

export interface ConversationFilter {
  started_after?: Date;
  started_before?: Date;
  has_topic?: string;
  has_participant?: string;
  limit?: number;
  offset?: number;
}
