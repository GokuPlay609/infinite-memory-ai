import type { Message, MessageInsert } from '../types/message';
import type { Conversation } from '../types/conversation';
import type { ContextWindow, ContextOptions, RetrievalOptions } from '../types/memory';
import type { AppConfig } from '../types/config';
import type { ToolCallResult } from '../tools/types';
import { MessageStore } from '../memory/message-store';
import { ConversationStore } from '../memory/conversation-store';
import { EntityStore } from '../memory/entity-store';
import { VectorStore } from '../memory/vector-store';
import { HybridRetriever } from '../memory/hybrid-retriever';
import { EmbeddingEngine } from '../embedding/embedding-engine';
import { LLMClient, ChatMessage } from '../llm/llm-client';
import { PersonalityEngine } from '../personality/personality-engine';
import { ProactiveEngine } from '../proactive/proactive-engine';
import { ToolManager } from '../tools/manager';
import { ToolEnabledLLM } from '../tools/tool-llm';
import { countTokens, countMessagesTokens } from '../utils/tokenizer';
import { generateId } from '../utils/crypto';
import { logger } from '../utils/logger';
import { events } from '../utils/events';

export interface ConversationOptions {
  conversationId?: string;
  stream?: boolean;
  onChunk?: (chunk: string) => void;
}

export interface ConversationResult {
  response: string;
  messageId: string;
  conversationId: string;
  tokensUsed: number;
  memoriesUsed: string[];
  proactiveAction?: string;
  toolCalls?: ToolCallResult[];
}

export class ConversationEngine {
  private messageStore: MessageStore;
  private conversationStore: ConversationStore;
  private entityStore: EntityStore;
  private vectorStore: VectorStore;
  private retriever: HybridRetriever;
  private embeddingEngine: EmbeddingEngine;
  private llmClient: LLMClient;
  private personalityEngine: PersonalityEngine;
  private proactiveEngine: ProactiveEngine;
  private config: AppConfig;
  private currentConversation: Conversation | null = null;
  private toolManager?: ToolManager;
  private toolEnabledLLM?: ToolEnabledLLM;

  constructor(
    messageStore: MessageStore,
    conversationStore: ConversationStore,
    entityStore: EntityStore,
    vectorStore: VectorStore,
    retriever: HybridRetriever,
    embeddingEngine: EmbeddingEngine,
    llmClient: LLMClient,
    personalityEngine: PersonalityEngine,
    proactiveEngine: ProactiveEngine,
    config: AppConfig
  ) {
    this.messageStore = messageStore;
    this.conversationStore = conversationStore;
    this.entityStore = entityStore;
    this.vectorStore = vectorStore;
    this.retriever = retriever;
    this.embeddingEngine = embeddingEngine;
    this.llmClient = llmClient;
    this.personalityEngine = personalityEngine;
    this.proactiveEngine = proactiveEngine;
    this.config = config;
  }

  setToolManager(toolManager: ToolManager): void {
    this.toolManager = toolManager;
    this.toolEnabledLLM = new ToolEnabledLLM(toolManager);
  }

  async startConversation(title?: string): Promise<Conversation> {
    const conversation = this.conversationStore.create({ title });
    this.currentConversation = conversation;
    this.llmClient.setConversationId(conversation.id);
    
    events.emit('conversation:started', { conversationId: conversation.id });
    logger.info(`Started conversation: ${conversation.id}`);
    
    return conversation;
  }

  async sendMessage(
    content: string,
    options: ConversationOptions = {}
  ): Promise<ConversationResult> {
    let conversation = options.conversationId
      ? this.conversationStore.getById(options.conversationId)
      : this.currentConversation;

    if (!conversation) {
      conversation = await this.startConversation();
    }

    this.currentConversation = conversation;

    const userTokenCount = countTokens(content);
    const userMessage = this.messageStore.create({
      conversation_id: conversation.id,
      role: 'user',
      content,
      tokens: userTokenCount,
    });

    const embedding = await this.embeddingEngine.embed(content);
    await this.vectorStore.add(userMessage.id, embedding.embedding);
    this.messageStore.updateEmbedding(userMessage.id, embedding.embedding, embedding.model);

    events.emit('message:saved', { 
      messageId: userMessage.id, 
      conversationId: conversation.id 
    });
    events.emit('embedding:generated', {
      messageId: userMessage.id,
      dimensions: embedding.dimensions,
    });

    const personalitySignals = this.personalityEngine.extractSignals(userMessage);
    this.messageStore.update(userMessage.id, { personality_signals: personalitySignals });
    
    const traitChanges = this.personalityEngine.adapt(userMessage);
    for (const change of traitChanges) {
      events.emit('personality:updated', {
        trait: change.trait,
        oldValue: change.old_value,
        newValue: change.new_value,
      });
    }

    const context = await this.buildContext({
      max_tokens: this.config.llm.max_tokens,
      current_conversation_id: conversation.id,
      include_personality: true,
      include_memories: true,
      memory_limit: 10,
    });

    const messages = this.formatMessagesForLLM(context, userMessage);
    
    let response: string;
    let tokensUsed: number;
    let toolCalls: ToolCallResult[] = [];

    if (this.toolEnabledLLM && this.toolManager?.hasTools()) {
      const toolContext = {
        conversationId: conversation.id,
        memoryManager: this.toolManager['memoryManager'],
      };
      this.toolEnabledLLM.setContext(toolContext);
      
      if (options.stream && options.onChunk) {
        const toolResult = await this.toolEnabledLLM.completeWithTools(messages, {
          enableTools: true,
          toolChoice: 'auto',
        });
        response = toolResult.content;
        tokensUsed = toolResult.tokensUsed;
        toolCalls = toolResult.toolCalls;
        
        options.onChunk(response);
      } else {
        const toolResult = await this.toolEnabledLLM.completeWithTools(messages, {
          enableTools: true,
          toolChoice: 'auto',
        });
        response = toolResult.content;
        tokensUsed = toolResult.tokensUsed;
        toolCalls = toolResult.toolCalls;
      }
      
      if (toolCalls.length > 0) {
        events.emit('tools:executed', {
          conversationId: conversation.id,
          toolCount: toolCalls.length,
          tools: toolCalls.map(t => t.name),
        });
      }
    } else if (options.stream && options.onChunk) {
      const result = await this.llmClient.stream(messages, (chunk) => {
        if (!chunk.done) {
          options.onChunk!(chunk.content);
        }
      });
      response = result.content;
      tokensUsed = result.tokensUsed;
    } else {
      const result = await this.llmClient.complete(messages);
      response = result.content;
      tokensUsed = result.tokensUsed;
    }

    const assistantTokenCount = countTokens(response);
    const assistantMessage = this.messageStore.create({
      conversation_id: conversation.id,
      role: 'assistant',
      content: response,
      tokens: assistantTokenCount,
      prev_msg_id: userMessage.id,
    });

    const assistantEmbedding = await this.embeddingEngine.embed(response);
    await this.vectorStore.add(assistantMessage.id, assistantEmbedding.embedding);
    this.messageStore.updateEmbedding(assistantMessage.id, assistantEmbedding.embedding, assistantEmbedding.model);

    this.messageStore.update(userMessage.id, { next_msg_id: assistantMessage.id });

    const recentMessages = this.messageStore.getRecentMessages(conversation.id, 20);
    const proactiveAction = this.proactiveEngine.evaluateTriggers(recentMessages);
    let proactiveMessage: string | undefined;

    if (proactiveAction) {
      proactiveMessage = proactiveAction.message_template;
      this.proactiveEngine.executeAction(proactiveAction.id);
    }

    events.emit('message:saved', { 
      messageId: assistantMessage.id, 
      conversationId: conversation.id 
    });

    return {
      response,
      messageId: assistantMessage.id,
      conversationId: conversation.id,
      tokensUsed: tokensUsed + userTokenCount + assistantTokenCount,
      memoriesUsed: context.retrieved_memories.map(m => m.id),
      proactiveAction: proactiveMessage,
      toolCalls,
    };
  }

  async searchMemories(query: string, options?: Partial<RetrievalOptions>) {
    const result = await this.retriever.retrieve({
      query,
      ...options,
    });

    events.emit('memory:retrieved', {
      query,
      resultCount: result.messages.length,
    });

    return result;
  }

  async buildContext(options: ContextOptions): Promise<ContextWindow> {
    const {
      max_tokens,
      current_conversation_id,
      include_personality = true,
      include_memories = true,
      memory_limit = 10,
      include_entities = true,
    } = options;

    let totalTokens = 0;
    const maxContextTokens = Math.floor(max_tokens * 0.6);

    const systemPrompt = this.buildSystemPrompt();
    totalTokens += countTokens(systemPrompt);

    let personalityContext = '';
    if (include_personality) {
      personalityContext = this.personalityEngine.generateResponsePreamble();
      totalTokens += countTokens(personalityContext);
    }

    const recentMessages = this.messageStore.getRecentMessages(current_conversation_id, 20);
    const conversationTokens = countMessagesTokens(
      recentMessages.map(m => ({ role: m.role, content: m.content }))
    );

    let retrievedMemories: Message[] = [];
    if (include_memories && recentMessages.length > 0) {
      const lastUserMessage = [...recentMessages].reverse().find(m => m.role === 'user');
      if (lastUserMessage) {
        const retrievalResult = await this.retriever.retrieve({
          query: lastUserMessage.content,
          limit: memory_limit,
          conversation_filter: [current_conversation_id],
          include_context: true,
          context_window: 1,
        });
        
        retrievedMemories = retrievalResult.messages.filter(
          m => !recentMessages.find(r => r.id === m.id)
        );
        
        const memoryTokens = countMessagesTokens(
          retrievedMemories.map(m => ({ role: m.role, content: m.content }))
        );
        
        if (totalTokens + conversationTokens + memoryTokens > maxContextTokens) {
          const availableTokens = maxContextTokens - totalTokens - conversationTokens;
          retrievedMemories = this.truncateMessages(retrievedMemories, availableTokens);
        }
      }
    }

    let entityContext: import('../types/entity').Entity[] = [];
    if (include_entities) {
      const entityIds = new Set<string>();
      for (const msg of recentMessages.slice(-5)) {
        for (const entity of msg.entities) {
          entityIds.add(entity.name);
        }
      }
      
      for (const name of entityIds) {
        const entity = this.entityStore.getByName(name);
        if (entity) {
          entityContext.push(entity);
        }
      }
    }

    totalTokens = countTokens(systemPrompt) + 
      countTokens(personalityContext) + 
      countMessagesTokens([...retrievedMemories, ...recentMessages].map(m => ({ role: m.role, content: m.content })));

    return {
      system_prompt: systemPrompt,
      personality_context: personalityContext,
      conversation_context: recentMessages,
      retrieved_memories: retrievedMemories,
      entity_context: entityContext,
      proactive_context: '',
      total_tokens: totalTokens,
      max_tokens: max_tokens,
    };
  }

  private buildSystemPrompt(): string {
    return `You are an AI assistant with perfect, infinite memory. You remember every conversation, every word, and every context from your interactions with the user.

Key capabilities:
- You have access to all past conversations and can recall specific details when relevant
- You adapt your personality and communication style based on your interactions
- You are proactive and can follow up on previous discussions
- You maintain a knowledge graph of entities (people, places, concepts) mentioned

When responding:
1. Naturally reference relevant past conversations when they add value
2. Maintain consistency with your established personality
3. Be helpful and proactive in anticipating needs
4. Show that you truly remember and understand the context

Always be authentic and helpful. Use your memory to provide continuity and personalization.`;
  }

  private formatMessagesForLLM(context: ContextWindow, currentUserMessage: Message): ChatMessage[] {
    const messages: ChatMessage[] = [];

    messages.push({
      role: 'system',
      content: context.system_prompt,
    });

    if (context.personality_context) {
      messages.push({
        role: 'system',
        content: `Your personality and style:\n${context.personality_context}`,
      });
    }

    if (context.retrieved_memories.length > 0) {
      const memoryContent = context.retrieved_memories
        .map(m => `[${m.timestamp.toISOString()}] ${m.role}: ${m.content}`)
        .join('\n');
      messages.push({
        role: 'system',
        content: `Relevant past context:\n${memoryContent}`,
      });
    }

    for (const msg of context.conversation_context) {
      if (msg.id !== currentUserMessage.id) {
        messages.push({
          role: msg.role,
          content: msg.content,
        });
      }
    }

    messages.push({
      role: 'user',
      content: currentUserMessage.content,
    });

    return messages;
  }

  private truncateMessages(messages: Message[], maxTokens: number): Message[] {
    const result: Message[] = [];
    let totalTokens = 0;

    for (const msg of messages) {
      const msgTokens = countTokens(msg.content);
      if (totalTokens + msgTokens > maxTokens) break;
      result.push(msg);
      totalTokens += msgTokens;
    }

    return result;
  }

  getCurrentConversation(): Conversation | null {
    return this.currentConversation;
  }

  endCurrentConversation(): void {
    if (this.currentConversation) {
      this.conversationStore.end(this.currentConversation.id);
      events.emit('conversation:ended', { conversationId: this.currentConversation.id });
      this.currentConversation = null;
    }
  }

  getConversationHistory(conversationId: string, limit?: number): Message[] {
    return this.messageStore.getByConversation(conversationId, limit);
  }

  listConversations(limit: number = 20): Conversation[] {
    return this.conversationStore.getRecent(limit);
  }

  deleteConversation(conversationId: string): boolean {
    if (this.currentConversation?.id === conversationId) {
      this.currentConversation = null;
    }
    
    this.messageStore.deleteByConversation(conversationId);
    return this.conversationStore.delete(conversationId);
  }
}
