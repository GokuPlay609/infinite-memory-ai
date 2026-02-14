import type { LLMConfig } from '../types/config';
import type { ChatMessage, ChatCompletionOptions, ChatCompletionResult, StreamChunk, LLMProvider } from './providers';
import { GroqProvider, OpenAICompatibleProvider, OllamaProvider } from './providers';
import { logger } from '../utils/logger';

export type { ChatMessage, ChatCompletionOptions, ChatCompletionResult, StreamChunk };

export class LLMClient {
  private provider: LLMProvider;
  private systemPrompt: string;

  constructor(config: LLMConfig) {
    this.provider = this.createProvider(config);
    this.systemPrompt = config.system_prompt || '';
  }

  private createProvider(config: LLMConfig): LLMProvider {
    switch (config.provider) {
      case 'groq':
        return new GroqProvider(config);
      case 'openai':
        return new OpenAICompatibleProvider(config, 'openai');
      case 'anthropic':
        return new OpenAICompatibleProvider(
          { ...config, base_url: config.base_url || 'https://api.anthropic.com/v1' },
          'anthropic'
        );
      case 'ollama':
        return new OllamaProvider(config);
      case 'lmstudio':
        return new OpenAICompatibleProvider(
          { ...config, base_url: config.base_url || 'http://localhost:1234/v1' },
          'lmstudio'
        );
      default:
        return new OpenAICompatibleProvider(config, config.provider);
    }
  }

  setConversationId(id: string): void {
    if ('setConversationId' in this.provider) {
      (this.provider as GroqProvider).setConversationId(id);
    }
  }

  setSystemPrompt(prompt: string): void {
    this.systemPrompt = prompt;
  }

  async complete(
    messages: ChatMessage[],
    options?: Partial<ChatCompletionOptions>
  ): Promise<ChatCompletionResult> {
    const allMessages = this.addSystemPrompt(messages);
    
    return this.provider.complete({
      messages: allMessages,
      ...options,
    });
  }

  async stream(
    messages: ChatMessage[],
    onChunk: (chunk: StreamChunk) => void,
    options?: Partial<ChatCompletionOptions>
  ): Promise<ChatCompletionResult> {
    const allMessages = this.addSystemPrompt(messages);
    
    return this.provider.stream({
      messages: allMessages,
      ...options,
    }, onChunk);
  }

  private addSystemPrompt(messages: ChatMessage[]): ChatMessage[] {
    if (!this.systemPrompt) return messages;
    
    const hasSystem = messages.some(m => m.role === 'system');
    if (hasSystem) return messages;
    
    return [{ role: 'system', content: this.systemPrompt }, ...messages];
  }

  getProviderName(): string {
    return this.provider.getName();
  }

  getAvailableModels(): string[] {
    return this.provider.getModels();
  }
}
