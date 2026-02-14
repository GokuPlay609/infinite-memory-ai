# Infinite Memory AI CLI - Architecture & Implementation Plan

## Executive Summary

A production-grade AI CLI with **truly infinite memory** capabilities. Every conversation, every word, every context is permanently stored, indexed, and retrievable. The system auto-adapts personality and exhibits proactive behavior.

---

## 1. System Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              CLI INTERFACE LAYER                            │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐        │
│  │   Chat UI   │  │ Memory Brow │  │   Config    │  │  Dashboard  │        │
│  │  (Ink/React)│  │   & Search  │  │   Manager   │  │   & Stats   │        │
│  └─────────────┘  └─────────────┘  └─────────────┘  └─────────────┘        │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                              APPLICATION LAYER                              │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                        CONVERSATION ENGINE                          │   │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐  │   │
│  │  │  Input   │ │  Memory  │ │   LLM    │ │  Output  │ │  Action  │  │   │
│  │  │ Processor│ │ Retriever│ │  Client  │ │ Generator│ │ Executor │  │   │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └──────────┘  │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
│  ┌─────────────────────┐  ┌─────────────────────┐  ┌──────────────────┐   │
│  │  PERSONALITY ENGINE │  │  PROACTIVE ENGINE   │  │  CONTEXT ENGINE  │   │
│  │  ┌───────────────┐  │  │  ┌───────────────┐  │  │  ┌────────────┐  │   │
│  │  │ Trait Tracker │  │  │  │ Trigger System│  │  │  │ Summarizer │  │   │
│  │  │ Adaptation    │  │  │  │ Action Queue  │  │  │  │ Compressor │  │   │
│  │  │ Profiler      │  │  │  │ Scheduler     │  │  │  │ Builder    │  │   │
│  │  └───────────────┘  │  │  └───────────────┘  │  │  └────────────┘  │   │
│  └─────────────────────┘  └─────────────────────┘  └──────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                              MEMORY LAYER (INFINITE)                        │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │                     HYBRID STORAGE ENGINE                             │  │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  │  │
│  │  │   Vector    │  │  Full-Text  │  │   Message   │  │  Knowledge  │  │  │
│  │  │   Store     │  │   Search    │  │   Store     │  │   Graph     │  │  │
│  │  │ (LanceDB)   │  │  (SQLite    │  │  (SQLite)   │  │ (SQLite)    │  │  │
│  │  │             │  │   FTS5)     │  │             │  │             │  │  │
│  │  └─────────────┘  └─────────────┘  └─────────────┘  └─────────────┘  │  │
│  └───────────────────────────────────────────────────────────────────────┘  │
│                                                                             │
│  ┌──────────────────────────────────────────────────────────────────────┐   │
│  │                     EMBEDDING ENGINE                                  │   │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐                   │   │
│  │  │   Local     │  │   Remote    │  │   Hybrid    │                   │   │
│  │  │  (ONNX)     │  │   (OpenAI)  │  │   Cache     │                   │   │
│  │  └─────────────┘  └─────────────┘  └─────────────┘                   │   │
│  └──────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                              INFRASTRUCTURE LAYER                           │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐        │
│  │   Config    │  │   Logger    │  │   Event     │  │  Scheduler  │        │
│  │  Manager    │  │   System    │  │   Bus       │  │  (Cron)     │        │
│  └─────────────┘  └─────────────┘  └─────────────┘  └─────────────┘        │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Memory System Architecture

### 2.1 Core Memory Structures

#### Message Schema
```typescript
interface Message {
  id: string;                    // UUID v7 for time-sortable
  conversation_id: string;       // Conversation grouping
  parent_id: string | null;      // For threaded conversations
  timestamp: Date;               // Exact time
  
  // Content
  role: 'user' | 'assistant' | 'system';
  content: string;               // Full message text
  tokens: number;                // Token count
  
  // Embeddings
  embedding: number[];           // Vector embedding (384 or 1536 dim)
  embedding_model: string;       // Model used for embedding
  
  // Semantic Metadata
  topics: string[];              // Extracted topics
  entities: Entity[];            // Named entities
  sentiment: SentimentScore;     // Sentiment analysis
  intent: string;                // Detected intent
  
  // Importance & Recall
  importance_score: number;      // 0-1, determines recall priority
  recall_count: number;          // Times this was retrieved
  last_recalled: Date | null;    // Last retrieval time
  
  // Context Links
  prev_msg_id: string | null;    // Previous message in conversation
  next_msg_id: string | null;    // Next message in conversation
  related_msg_ids: string[];     // Semantically related messages
  
  // Personality Signals
  personality_signals: {
    traits: Record<string, number>;
    emotional_state: string;
    communication_style: string[];
  };
  
  // System
  created_at: Date;
  updated_at: Date;
  metadata: Record<string, any>;
}
```

#### Entity Schema
```typescript
interface Entity {
  id: string;
  name: string;
  type: 'person' | 'place' | 'thing' | 'concept' | 'event' | 'other';
  aliases: string[];
  first_mentioned: Date;
  last_mentioned: Date;
  mention_count: number;
  attributes: Record<string, any>;
  relationships: Relationship[];
}
```

#### Relationship Schema
```typescript
interface Relationship {
  id: string;
  entity_a: string;
  entity_b: string;
  type: string;
  strength: number;
  context: string;
  established_at: Date;
}
```

#### Conversation Schema
```typescript
interface Conversation {
  id: string;
  title: string;                 // Auto-generated or user-set
  started_at: Date;
  ended_at: Date | null;
  message_count: number;
  total_tokens: number;
  summary: string;               // Auto-generated summary
  topics: string[];
  participants: string[];
  metadata: Record<string, any>;
}
```

### 2.2 Storage Strategy

#### Tiered Storage
```
┌─────────────────────────────────────────────────────────────────┐
│                      HOT STORAGE (In-Memory)                    │
│  - Current conversation context (last N messages)               │
│  - Active personality profile                                    │
│  - Cached embeddings for current session                         │
│  - Frequently accessed entities                                  │
│  Size: ~50MB max, LRU eviction                                   │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    WARM STORAGE (SQLite + LanceDB)              │
│  - All messages with full text                                   │
│  - All embeddings in LanceDB                                     │
│  - Entity knowledge graph                                        │
│  - Full-text search index (FTS5)                                 │
│  - Conversation summaries                                         │
│  Size: Unlimited (disk-based)                                    │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    COLD STORAGE (Optional Archive)              │
│  - Compressed older conversations                                │
│  - Exported memories                                             │
│  - Backups                                                       │
│  Format: Parquet/JSONL compressed                                │
└─────────────────────────────────────────────────────────────────┘
```

### 2.3 Retrieval System

#### Hybrid Retrieval Pipeline
```
┌─────────────────────────────────────────────────────────────────┐
│                        QUERY INPUT                               │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                     QUERY PROCESSOR                              │
│  1. Generate query embedding                                    │
│  2. Extract entities from query                                 │
│  3. Determine query intent                                      │
│  4. Apply query expansion                                       │
└─────────────────────────────────────────────────────────────────┘
                              │
              ┌───────────────┼───────────────┐
              ▼               ▼               ▼
┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐
│  VECTOR SEARCH  │ │  FULL-TEXT      │ │  ENTITY SEARCH  │
│  (Semantic)     │ │  SEARCH         │ │  (Knowledge     │
│                 │ │  (Exact Match)  │ │   Graph)        │
│  Top-K similar  │ │  BM25 ranking   │ │  Related msgs   │
└─────────────────┘ └─────────────────┘ └─────────────────┘
              │               │               │
              └───────────────┼───────────────┘
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                     RESULT FUSION                                │
│  1. Reciprocal Rank Fusion (RRF)                                │
│  2. Importance score weighting                                  │
│  3. Recency weighting                                           │
│  4. Context expansion                                           │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                     CONTEXT BUILDER                              │
│  1. Retrieve full messages                                      │
│  2. Expand to include adjacent context                          │
│  3. Order by relevance and chronology                           │
│  4. Fit within token budget                                     │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                     OUTPUT: CONTEXT WINDOW                      │
└─────────────────────────────────────────────────────────────────┘
```

#### Retrieval Types

1. **Exact Match Retrieval**
   - Full-text search using SQLite FTS5
   - Supports phrase queries: `"exact phrase"`
   - Supports wildcards: `word*`
   - Supports fuzzy matching

2. **Semantic Retrieval**
   - Vector similarity search using LanceDB
   - Cosine similarity or dot product
   - Returns top-K most semantically similar

3. **Temporal Retrieval**
   - Query by date range
   - "What did we talk about last Tuesday?"
   - Time-decay weighted results

4. **Entity-Based Retrieval**
   - Query messages mentioning specific entities
   - Traverse knowledge graph for related entities

5. **Conversation Retrieval**
   - Retrieve entire conversations
   - Retrieve summaries for long conversations

---

## 3. Personality Adaptation Engine

### 3.1 Personality Model

Based on the Big Five (OCEAN) model + additional traits:

```typescript
interface PersonalityProfile {
  id: string;
  user_id: string;
  
  // Big Five Traits (0-1 scale)
  openness: number;           // Curiosity, creativity
  conscientiousness: number;  // Organization, dependability
  extraversion: number;       // Sociability, energy
  agreeableness: number;      // Cooperation, trust
  neuroticism: number;        // Emotional instability
  
  // Additional Traits
  humor_style: string;        // witty, dry, playful, sarcastic
  formality: number;          // 0-1 (casual to formal)
  verbosity: number;          // 0-1 (concise to detailed)
  technical_depth: number;    // 0-1 (simple to technical)
  empathy_level: number;      // 0-1
  proactivity: number;        // 0-1
  
  // Communication Style
  preferred_greeting: string;
  common_phrases: string[];
  emoji_usage: number;        // 0-1
  code_style: string;         // concise, verbose, documented
  
  // Adaptation History
  trait_history: TraitChange[];
  adaptation_events: AdaptationEvent[];
  
  // Metadata
  created_at: Date;
  updated_at: Date;
  confidence: number;         // How confident in profile
  sample_size: number;        // Messages analyzed
}
```

### 3.2 Adaptation Mechanism

```
┌─────────────────────────────────────────────────────────────────┐
│                    MESSAGE INPUT                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                  SIGNAL EXTRACTOR                                │
│  Analyze message for:                                           │
│  - Tone (formal, casual, playful, serious)                      │
│  - Vocabulary complexity                                        │
│  - Emoji usage                                                  │
│  - Message length patterns                                      │
│  - Question frequency                                           │
│  - Technical term usage                                         │
│  - Sentiment                                                    │
│  - Humor indicators                                             │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                  TRAIT UPDATER                                   │
│  - Apply Bayesian update to trait probabilities                │
│  - Use exponential moving average for stability                │
│  - Weight recent signals more heavily                          │
│  - Confidence increases with sample size                       │
│                                                                 │
│  Formula: trait_new = α * signal + (1-α) * trait_old          │
│  Where α = learning_rate * signal_confidence                   │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                  STYLE GENERATOR                                 │
│  Generate response style based on:                             │
│  - Current personality profile                                  │
│  - Conversation context                                         │
│  - Topic being discussed                                        │
│  - User's current emotional state                              │
└─────────────────────────────────────────────────────────────────┘
```

### 3.3 Adaptation Rules

1. **Gradual Change**: Personality changes slowly (α = 0.05-0.1)
2. **Context Awareness**: Adapt faster in new conversation contexts
3. **Reversion Protection**: Don't change on single outlier signals
4. **Explicit Override**: User can explicitly set preferences
5. **Domain Specific**: Different traits for different topics

---

## 4. Proactive Behavior Engine

### 4.1 Proactive Action Types

```typescript
type ProactiveActionType =
  | 'follow_up'           // Check on previous discussion
  | 'reminder'            // Time-based reminders
  | 'suggestion'          // Suggest related topics
  | 'question'            // Ask clarifying questions
  | 'context_injection'   // Bring up relevant past info
  | 'task_offer'          // Offer to help with detected tasks
  | 'learning_update'     // Share learned preferences
  | 'connection_notice';  // Notice connections between topics
```

### 4.2 Trigger System

```typescript
interface Trigger {
  id: string;
  type: 'time' | 'event' | 'context' | 'pattern';
  condition: TriggerCondition;
  action: ProactiveAction;
  priority: number;
  cooldown: number;           // Min time between triggers
  last_fired: Date | null;
  enabled: boolean;
}

interface TriggerCondition {
  // Time-based
  time_after?: number;        // Milliseconds since last interaction
  scheduled_time?: Date;
  
  // Event-based
  event_type?: string;
  event_data?: Record<string, any>;
  
  // Context-based
  topics_mentioned?: string[];
  entities_mentioned?: string[];
  sentiment_threshold?: number;
  
  // Pattern-based
  message_pattern?: RegExp;
  conversation_length?: number;
}
```

### 4.3 Proactive Actions

```typescript
interface ProactiveAction {
  id: string;
  type: ProactiveActionType;
  message_template: string;
  context_query?: string;     // Query to fetch relevant context
  requires_response: boolean;
  
  // For follow-ups
  follow_up_after?: number;   // Time to wait before following up
  topic?: string;
  
  // For reminders
  reminder_time?: Date;
  reminder_text?: string;
  
  // For suggestions
  suggestion_topics?: string[];
  
  // Metadata
  created_at: Date;
  scheduled_for: Date | null;
  executed_at: Date | null;
  status: 'pending' | 'scheduled' | 'executed' | 'cancelled';
}
```

### 4.4 Proactive Behavior Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                    TRIGGER EVALUATOR                             │
│  Runs periodically (every N seconds) and after each message    │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    CONDITION CHECKER                             │
│  Evaluate all enabled triggers:                                 │
│  - Check time conditions                                        │
│  - Check event conditions                                       │
│  - Check context conditions                                     │
│  - Check pattern conditions                                     │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    ACTION PRIORITIZER                            │
│  Score and rank potential actions:                             │
│  - Base priority from trigger                                   │
│  - Relevance to current context                                 │
│  - Time since last proactive action                            │
│  - User's proactivity preference                                │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    ACTION EXECUTOR                               │
│  Execute highest priority action:                               │
│  - Generate message with context                                │
│  - Apply personality style                                      │
│  - Deliver to user                                              │
└─────────────────────────────────────────────────────────────────┘
```

---

## 5. Context Engine

### 5.1 Context Building Pipeline

```typescript
interface ContextWindow {
  system_prompt: string;
  personality_context: string;
  conversation_context: Message[];
  retrieved_memories: Message[];
  entity_context: Entity[];
  proactive_context: string;
  total_tokens: number;
  max_tokens: number;
}
```

### 5.2 Context Assembly

```
┌─────────────────────────────────────────────────────────────────┐
│                    CONTEXT REQUEST                               │
│  - Current message                                              │
│  - Token budget                                                 │
│  - Retrieval parameters                                         │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                  MEMORY RETRIEVAL                                │
│  1. Vector search for similar messages                          │
│  2. Full-text search for relevant terms                         │
│  3. Entity search for mentioned entities                        │
│  4. Retrieve adjacent context for top results                   │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                  CONTEXT PRIORITIZATION                          │
│  Score each context piece by:                                   │
│  - Relevance to current query                                   │
│  - Importance score                                             │
│  - Recency                                                      │
│  - Entity overlap                                               │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                  TOKEN BUDGET ALLOCATION                         │
│  Allocate budget:                                               │
│  - System prompt: ~500 tokens                                   │
│  - Personality: ~200 tokens                                     │
│  - Current conversation: ~40% of budget                         │
│  - Retrieved memories: ~40% of budget                           │
│  - Buffer for response: ~20% of budget                          │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                  CONTEXT FORMATTING                              │
│  Format for LLM:                                                │
│  [System]                                                       │
│  [Personality Instructions]                                     │
│  [Relevant Past Context]                                        │
│  [Current Conversation]                                         │
│  [User Message]                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### 5.3 Summarization Strategy

For very long conversations, use hierarchical summarization:

```
Level 0: Raw messages (last 50 messages kept raw)
Level 1: Micro-summaries (5-message chunks → 1 sentence each)
Level 2: Macro-summaries (20 messages → 1 paragraph)
Level 3: Conversation summary (entire conversation → 1 paragraph)
```

---

## 6. LLM Integration

### 6.1 Supported Providers

```typescript
type LLMProvider = 
  | 'openai'
  | 'anthropic'
  | 'ollama'
  | 'lmstudio'
  | 'openai-compatible';

interface LLMConfig {
  provider: LLMProvider;
  model: string;
  api_key?: string;
  base_url?: string;
  max_tokens: number;
  temperature: number;
  system_prompt: string;
}
```

### 6.2 Response Generation

```typescript
interface GenerationOptions {
  include_personality: boolean;
  include_memories: boolean;
  memory_limit: number;
  stream: boolean;
  tools?: Tool[];
}

interface GenerationResult {
  content: string;
  tokens_used: number;
  memories_used: string[];
  personality_applied: boolean;
  proactive_actions_triggered: string[];
}
```

---

## 7. CLI Interface Design

### 7.1 UI Components

```
┌──────────────────────────────────────────────────────────────────────┐
│  🧠 Infinite Memory CLI v1.0.0                    Session: abc123    │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  💭 Personality: Adaptive (92% confidence)  📚 12,847 memories       │
│                                                                      │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  [Conversation Area - Scrollable]                                    │
│                                                                      │
│  ┌─ User (2 hours ago) ──────────────────────────────────────────┐  │
│  │ Can you help me with my React project?                         │  │
│  └────────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  ┌─ Assistant ───────────────────────────────────────────────────┐  │
│  │ Of course! I remember you mentioned last week that you're      │  │
│  │ building a dashboard with real-time updates. Is this the same  │  │
│  │ project? I can help with:                                      │  │
│  │ • WebSocket integration                                        │  │
│  │ • State management (we discussed Redux vs Zustand)            │  │
│  │ • Component architecture                                       │  │
│  └────────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  ┌─ User (now) ──────────────────────────────────────────────────┐  │
│  │ Yes! I decided to go with Zustand. Now I need help with...     │  │
│  └────────────────────────────────────────────────────────────────┘  │
│                                                                      │
├──────────────────────────────────────────────────────────────────────┤
│  🔍 [Ctrl+F: Search] [Ctrl+M: Memory Browser] [Ctrl+P: Settings]    │
│                                                                      │
│  > _                                                                 │
└──────────────────────────────────────────────────────────────────────┘
```

### 7.2 Command Mode

Press `:` to enter command mode:

```
:memory search "exact phrase"     # Search memories
:memory stats                     # Show memory statistics
:personality show                 # Show current personality
:personality set formal=0.8       # Set personality trait
:export conversations             # Export all conversations
:import file.json                 # Import memories
:config set model=gpt-4           # Change configuration
:summary                          # Generate conversation summary
:forget <message-id>              # Delete specific memory
:clear                            # Clear screen
:help                             # Show all commands
:quit                             # Exit
```

### 7.3 Memory Browser

```
┌──────────────────────────────────────────────────────────────────────┐
│  📚 Memory Browser                                    [Esc to close] │
├──────────────────────────────────────────────────────────────────────┤
│  🔍 Search: react zustand________________________ [Enter to search] │
│                                                                      │
│  ┌─ Filters ─────────────────────────────────────────────────────┐  │
│  │ [Today] [This Week] [This Month] [All Time]                   │  │
│  │ [User Only] [Assistant Only] [All]                            │  │
│  └────────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  Found 47 memories:                                                  │
│                                                                      │
│  ┌─ 2024-01-15 14:32 ────────────────────────────────────────────┐  │
│  │ User: "I'm thinking about using Zustand instead of Redux"      │  │
│  │ Context: React dashboard project discussion                    │  │
│  │ [View Full] [Copy] [Related: 3]                                │  │
│  └────────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  ┌─ 2024-01-14 09:15 ────────────────────────────────────────────┐  │
│  │ Assistant: "Based on your requirements, Zustand might be a     │  │
│  │ better fit because..."                                         │  │
│  │ [View Full] [Copy] [Related: 5]                                │  │
│  └────────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  [↑↓ Navigate] [Enter: View] [Tab: Switch Filter]                   │
└──────────────────────────────────────────────────────────────────────┘
```

---

## 8. Project Structure

```
infinite-memory-ai/
├── package.json
├── bunfig.toml
├── tsconfig.json
├── README.md
│
├── src/
│   ├── index.ts                    # Entry point
│   │
│   ├── cli/                        # CLI Interface Layer
│   │   ├── index.ts
│   │   ├── app.tsx                 # Main Ink app
│   │   ├── components/
│   │   │   ├── ChatView.tsx
│   │   │   ├── MessageList.tsx
│   │   │   ├── InputField.tsx
│   │   │   ├── MemoryBrowser.tsx
│   │   │   ├── SettingsPanel.tsx
│   │   │   ├── StatusBar.tsx
│   │   │   └── CommandPalette.tsx
│   │   ├── hooks/
│   │   │   ├── useChat.ts
│   │   │   ├── useMemory.ts
│   │   │   └── useCommands.ts
│   │   └── themes/
│   │       └── default.ts
│   │
│   ├── core/                       # Core Application Layer
│   │   ├── ConversationEngine.ts
│   │   ├── InputProcessor.ts
│   │   ├── OutputGenerator.ts
│   │   └── ActionExecutor.ts
│   │
│   ├── memory/                     # Memory Layer
│   │   ├── index.ts
│   │   ├── MemoryManager.ts
│   │   ├── MessageStore.ts
│   │   ├── VectorStore.ts          # LanceDB integration
│   │   ├── FullTextSearch.ts       # SQLite FTS5
│   │   ├── KnowledgeGraph.ts       # Entity relationships
│   │   ├── HybridRetriever.ts
│   │   └── ContextBuilder.ts
│   │
│   ├── embedding/                  # Embedding Engine
│   │   ├── index.ts
│   │   ├── EmbeddingEngine.ts
│   │   ├── LocalEmbedder.ts        # ONNX runtime
│   │   ├── OpenAIEmbedder.ts
│   │   └── EmbeddingCache.ts
│   │
│   ├── personality/                # Personality Engine
│   │   ├── index.ts
│   │   ├── PersonalityEngine.ts
│   │   ├── TraitExtractor.ts
│   │   ├── StyleGenerator.ts
│   │   └── PersonalityStore.ts
│   │
│   ├── proactive/                  # Proactive Engine
│   │   ├── index.ts
│   │   ├── ProactiveEngine.ts
│   │   ├── TriggerSystem.ts
│   │   ├── ActionQueue.ts
│   │   └── Scheduler.ts
│   │
│   ├── llm/                        # LLM Integration
│   │   ├── index.ts
│   │   ├── LLMClient.ts
│   │   ├── providers/
│   │   │   ├── OpenAIProvider.ts
│   │   │   ├── AnthropicProvider.ts
│   │   │   ├── OllamaProvider.ts
│   │   │   └── GenericProvider.ts
│   │   └── prompts/
│   │       ├── system.ts
│   │       └── templates.ts
│   │
│   ├── storage/                    # Storage Layer
│   │   ├── index.ts
│   │   ├── Database.ts             # SQLite database
│   │   ├── migrations/
│   │   │   ├── 001_initial.ts
│   │   │   ├── 002_entities.ts
│   │   │   └── 003_personality.ts
│   │   └── schemas/
│   │       ├── message.ts
│   │       ├── entity.ts
│   │       └── conversation.ts
│   │
│   ├── utils/                      # Utilities
│   │   ├── logger.ts
│   │   ├── tokenizer.ts
│   │   ├── crypto.ts
│   │   ├── events.ts
│   │   └── config.ts
│   │
│   └── types/                      # TypeScript Types
│       ├── index.ts
│       ├── message.ts
│       ├── entity.ts
│       ├── personality.ts
│       ├── memory.ts
│       └── config.ts
│
├── data/                           # Data directory (user-specific)
│   ├── memories.db                 # SQLite database
│   ├── vectors/                    # LanceDB storage
│   ├── embeddings.cache            # Embedding cache
│   └── config.json                 # User configuration
│
├── tests/                          # Tests
│   ├── memory.test.ts
│   ├── retrieval.test.ts
│   ├── personality.test.ts
│   └── integration.test.ts
│
└── scripts/                        # Utility scripts
    ├── migrate.ts
    └── export.ts
```

---

## 9. Implementation Phases

### Phase 1: Foundation (Week 1)
- [ ] Project setup with Bun
- [ ] TypeScript configuration
- [ ] SQLite database setup with migrations
- [ ] Basic CLI with Ink
- [ ] Configuration management

### Phase 2: Memory Core (Week 2)
- [ ] Message storage with full schema
- [ ] LanceDB integration for vectors
- [ ] SQLite FTS5 for full-text search
- [ ] Embedding engine (local + remote)
- [ ] Basic retrieval (vector + FTS)

### Phase 3: Advanced Retrieval (Week 3)
- [ ] Hybrid retrieval with RRF
- [ ] Entity extraction and knowledge graph
- [ ] Context expansion
- [ ] Summarization pipeline
- [ ] Importance scoring

### Phase 4: LLM Integration (Week 4)
- [ ] OpenAI provider
- [ ] Anthropic provider
- [ ] Ollama/local provider
- [ ] Streaming responses
- [ ] Context window management

### Phase 5: Personality Engine (Week 5)
- [ ] Personality profile schema
- [ ] Trait extraction from messages
- [ ] Bayesian adaptation
- [ ] Style generation
- [ ] Personality persistence

### Phase 6: Proactive Engine (Week 6)
- [ ] Trigger system
- [ ] Action queue
- [ ] Scheduler
- [ ] Follow-up detection
- [ ] Reminder system

### Phase 7: CLI Polish (Week 7)
- [ ] Memory browser
- [ ] Command palette
- [ ] Search interface
- [ ] Settings panel
- [ ] Export/import

### Phase 8: Testing & Documentation (Week 8)
- [ ] Unit tests
- [ ] Integration tests
- [ ] Documentation
- [ ] README
- [ ] Release

---

## 10. Dependencies

### Core Dependencies
```json
{
  "dependencies": {
    "ink": "^4.4.1",
    "react": "^18.2.0",
    "better-sqlite3": "^9.4.3",
    "@lancedb/lancedb": "^0.4.0",
    "onnxruntime-node": "^1.17.0",
    "openai": "^4.28.0",
    "@anthropic-ai/sdk": "^0.18.0",
    "uuid": "^9.0.1",
    "chalk": "^5.3.0",
    "ink-text-input": "^5.0.1",
    "ink-spinner": "^5.0.0",
    "ink-select-input": "^5.0.0",
    "js-tiktoken": "^1.0.10",
    "zod": "^3.22.4",
    "date-fns": "^3.3.1"
  },
  "devDependencies": {
    "@types/better-sqlite3": "^7.6.8",
    "@types/react": "^18.2.55",
    "@types/uuid": "^9.0.8",
    "bun-types": "latest",
    "typescript": "^5.3.3"
  }
}
```

---

## 11. Key Technical Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Runtime | Bun | Fast startup, native TypeScript, built-in package manager |
| Database | SQLite | Embedded, no server, reliable, full-text search |
| Vector DB | LanceDB | Embedded, fast, built for AI workloads |
| CLI Framework | Ink | React-based, familiar patterns, good ecosystem |
| Embeddings | Hybrid (Local ONNX + API) | Flexibility, can work offline or use better models |
| LLM | Multi-provider | User choice, can use local or cloud |

---

## 12. Security Considerations

1. **API Keys**: Store encrypted in config file
2. **Memory Data**: All stored locally, user owns their data
3. **No Telemetry**: No data sent to external servers except LLM API
4. **Export**: User can export all data in standard formats
5. **Deletion**: User can delete specific memories or all data

---

## 13. Future Enhancements

1. **Multi-user Support**: Different profiles and personalities
2. **Sync**: Optional cloud sync for memories
3. **Plugins**: Extension system for custom behaviors
4. **Voice**: Voice input/output
5. **Web Interface**: Optional web UI
6. **Mobile**: React Native mobile companion
7. **Collaboration**: Share memory contexts with other instances
8. **Agent Mode**: Autonomous task execution

---

This architecture provides a solid foundation for building a truly infinite memory AI CLI that goes far beyond basic keyword-based memory systems.
