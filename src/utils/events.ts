type EventHandler<T = unknown> = (data: T) => void | Promise<void>;

interface EventMap {
  'message:saved': { messageId: string; conversationId: string };
  'message:recalled': { messageId: string };
  'conversation:started': { conversationId: string };
  'conversation:ended': { conversationId: string };
  'entity:created': { entityId: string; name: string };
  'entity:mentioned': { entityId: string; messageId: string };
  'personality:updated': { trait: string; oldValue: number; newValue: number };
  'proactive:triggered': { actionType: string; triggerId: string };
  'proactive:executed': { actionId: string };
  'config:changed': { key: string; value: unknown };
  'llm:request': { conversationId: string; prompt: string };
  'llm:response': { conversationId: string; response: string; tokens: number };
  'llm:error': { conversationId: string; error: Error };
  'embedding:generated': { messageId: string; dimensions: number };
  'memory:retrieved': { query: string; resultCount: number };
}

class EventEmitter {
  private handlers: Map<keyof EventMap, Set<EventHandler<unknown>>> = new Map();

  on<K extends keyof EventMap>(event: K, handler: EventHandler<EventMap[K]>): () => void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    this.handlers.get(event)!.add(handler as EventHandler<unknown>);
    
    return () => this.off(event, handler);
  }

  off<K extends keyof EventMap>(event: K, handler: EventHandler<EventMap[K]>): void {
    this.handlers.get(event)?.delete(handler as EventHandler<unknown>);
  }

  emit<K extends keyof EventMap>(event: K, data: EventMap[K]): void {
    const handlers = this.handlers.get(event);
    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(data);
        } catch (error) {
          console.error(`Error in event handler for ${event}:`, error);
        }
      }
    }
  }

  async emitAsync<K extends keyof EventMap>(event: K, data: EventMap[K]): Promise<void> {
    const handlers = this.handlers.get(event);
    if (handlers) {
      await Promise.all(
        Array.from(handlers).map(handler =>
          Promise.resolve(handler(data)).catch(error => {
            console.error(`Error in async event handler for ${event}:`, error);
          })
        )
      );
    }
  }

  once<K extends keyof EventMap>(event: K, handler: EventHandler<EventMap[K]>): () => void {
    const wrapper: EventHandler<EventMap[K]> = (data) => {
      this.off(event, wrapper);
      return handler(data);
    };
    return this.on(event, wrapper);
  }

  clear(event?: keyof EventMap): void {
    if (event) {
      this.handlers.delete(event);
    } else {
      this.handlers.clear();
    }
  }
}

export const events = new EventEmitter();
export type { EventMap };
