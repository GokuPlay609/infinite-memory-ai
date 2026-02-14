export type LLMProvider = 'groq' | 'openai' | 'anthropic' | 'ollama' | 'lmstudio';

export interface LLMConfig {
  provider: LLMProvider;
  model: string;
  api_key?: string;
  base_url?: string;
  max_tokens: number;
  temperature: number;
  system_prompt: string;
  streaming: boolean;
}

export interface EmbeddingConfig {
  provider: 'local' | 'openai' | 'cohere';
  model: string;
  dimensions: number;
  cache_enabled: boolean;
  cache_size_mb: number;
}

export interface MemoryConfig {
  storage_path: string;
  vector_db_path: string;
  max_hot_cache_size_mb: number;
  default_retrieval_limit: number;
  importance_decay_rate: number;
}

export interface PersonalityConfig {
  learning_rate: number;
  min_samples_for_confidence: number;
  adaptation_threshold: number;
}

export interface ProactiveConfig {
  enabled: boolean;
  check_interval_ms: number;
  max_actions_per_session: number;
  min_time_between_actions_ms: number;
}

export interface AppConfig {
  llm: LLMConfig;
  embedding: EmbeddingConfig;
  memory: MemoryConfig;
  personality: PersonalityConfig;
  proactive: ProactiveConfig;
  log_level: 'debug' | 'info' | 'warn' | 'error';
  data_dir: string;
}

export interface ConfigFile {
  version: string;
  config: AppConfig;
  last_updated: Date;
}

export interface MemoryStats {
  total_messages: number;
  total_conversations: number;
  total_entities: number;
  total_tokens: number;
  oldest_message: Date | null;
  newest_message: Date | null;
  average_messages_per_conversation: number;
  storage_size_mb: number;
  vector_count: number;
}

export const DEFAULT_CONFIG: AppConfig = {
  llm: {
    provider: 'groq',
    model: 'moonshotai/kimi-k2-instruct-0905',
    max_tokens: 4096,
    temperature: 0.7,
    system_prompt: '',
    streaming: true,
  },
  embedding: {
    provider: 'local',
    model: 'Xenova/paraphrase-MiniLM-L3-v2',
    dimensions: 384,
    cache_enabled: true,
    cache_size_mb: 100,
  },
  memory: {
    storage_path: 'data/memories.db',
    vector_db_path: 'data/vectors',
    max_hot_cache_size_mb: 50,
    default_retrieval_limit: 20,
    importance_decay_rate: 0.01,
  },
  personality: {
    learning_rate: 0.05,
    min_samples_for_confidence: 10,
    adaptation_threshold: 0.1,
  },
  proactive: {
    enabled: true,
    check_interval_ms: 30000,
    max_actions_per_session: 3,
    min_time_between_actions_ms: 300000,
  },
  log_level: 'info',
  data_dir: 'data',
};
