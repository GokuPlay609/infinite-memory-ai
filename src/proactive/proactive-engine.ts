import type { Trigger, ProactiveAction, ProactiveActionType, TriggerCondition, FollowUpCandidate, ProactiveState } from '../types/proactive';
import type { Message } from '../types/message';
import type { ProactiveConfig } from '../types/config';
import { generateId } from '../utils/crypto';
import { logger } from '../utils/logger';
import { events } from '../utils/events';

export class ProactiveEngine {
  private config: ProactiveConfig;
  private state: ProactiveState;
  private triggers: Map<string, Trigger> = new Map();
  private actionQueue: ProactiveAction[] = [];
  private checkInterval: ReturnType<typeof setInterval> | null = null;
  private onActionCallbacks: Array<(action: ProactiveAction) => void | Promise<void>> = [];

  constructor(config: ProactiveConfig) {
    this.config = config;
    this.state = {
      last_check: new Date(),
      actions_this_session: 0,
      last_action_time: null,
      pending_actions: [],
      active_triggers: [],
    };

    this.initializeDefaultTriggers();
  }

  private initializeDefaultTriggers(): void {
    this.addTrigger({
      type: 'time',
      condition: { time_after: 3600000 },
      action: {
        id: generateId(),
        type: 'follow_up',
        message_template: 'I wanted to check in about our previous discussion on {topic}. Have you made any progress?',
        requires_response: true,
        priority: 3,
        created_at: new Date(),
        scheduled_for: null,
        executed_at: null,
        status: 'pending',
      },
      priority: 3,
      cooldown: 7200000,
      last_fired: null,
      enabled: true,
    });

    this.addTrigger({
      type: 'context',
      condition: { topics_mentioned: ['project', 'deadline', 'todo', 'task'] },
      action: {
        id: generateId(),
        type: 'task_offer',
        message_template: 'It seems like you have some tasks to work on. Would you like me to help you organize or track them?',
        requires_response: true,
        priority: 4,
        created_at: new Date(),
        scheduled_for: null,
        executed_at: null,
        status: 'pending',
      },
      priority: 4,
      cooldown: 1800000,
      last_fired: null,
      enabled: true,
    });

    this.addTrigger({
      type: 'pattern',
      condition: { message_pattern: '\\b(remind me|don\'t forget|remember to)\\b' },
      action: {
        id: generateId(),
        type: 'reminder',
        message_template: 'I\'ll set a reminder for you. When would you like me to remind you about this?',
        requires_response: true,
        priority: 2,
        created_at: new Date(),
        scheduled_for: null,
        executed_at: null,
        status: 'pending',
      },
      priority: 2,
      cooldown: 60000,
      last_fired: null,
      enabled: true,
    });
  }

  addTrigger(trigger: Omit<Trigger, 'id' | 'created_at' | 'updated_at'>): Trigger {
    const newTrigger: Trigger = {
      ...trigger,
      id: generateId(),
      created_at: new Date(),
      updated_at: new Date(),
    };
    
    this.triggers.set(newTrigger.id, newTrigger);
    this.state.active_triggers.push(newTrigger);
    
    return newTrigger;
  }

  removeTrigger(triggerId: string): boolean {
    const trigger = this.triggers.get(triggerId);
    if (!trigger) return false;
    
    this.triggers.delete(triggerId);
    this.state.active_triggers = this.state.active_triggers.filter(t => t.id !== triggerId);
    
    return true;
  }

  enableTrigger(triggerId: string): void {
    const trigger = this.triggers.get(triggerId);
    if (trigger) {
      trigger.enabled = true;
      trigger.updated_at = new Date();
    }
  }

  disableTrigger(triggerId: string): void {
    const trigger = this.triggers.get(triggerId);
    if (trigger) {
      trigger.enabled = false;
      trigger.updated_at = new Date();
    }
  }

  evaluateTriggers(messages: Message[]): ProactiveAction | null {
    if (!this.config.enabled) return null;
    
    if (this.state.actions_this_session >= this.config.max_actions_per_session) {
      logger.debug('Max proactive actions reached for this session');
      return null;
    }

    if (this.state.last_action_time) {
      const timeSinceLastAction = Date.now() - this.state.last_action_time.getTime();
      if (timeSinceLastAction < this.config.min_time_between_actions_ms) {
        logger.debug('Too soon for another proactive action');
        return null;
      }
    }

    this.state.last_check = new Date();
    
    const lastMessage = messages[messages.length - 1];
    if (!lastMessage) return null;

    const candidateActions: Array<{ action: ProactiveAction; score: number }> = [];

    for (const trigger of this.triggers.values()) {
      if (!trigger.enabled) continue;
      
      if (trigger.last_fired) {
        const timeSinceFired = Date.now() - trigger.last_fired.getTime();
        if (timeSinceFired < trigger.cooldown) continue;
      }

      const matchResult = this.matchCondition(trigger.condition, lastMessage, messages);
      if (matchResult.matched) {
        candidateActions.push({
          action: { ...trigger.action },
          score: trigger.priority * matchResult.confidence,
        });
      }
    }

    const followUpCandidates = this.detectFollowUpCandidates(messages);
    for (const candidate of followUpCandidates) {
      const now = Date.now();
      const timeSinceMention = now - candidate.mentioned_at.getTime();
      
      if (timeSinceMention >= candidate.follow_up_recommended.getTime()) {
        candidateActions.push({
          action: {
            id: generateId(),
            type: 'follow_up',
            message_template: `I was thinking about what you mentioned earlier about "${candidate.topic}". Would you like to continue that discussion?`,
            requires_response: true,
            priority: candidate.priority,
            created_at: new Date(),
            scheduled_for: null,
            executed_at: null,
            status: 'pending',
          },
          score: candidate.priority * 0.8,
        });
      }
    }

    if (candidateActions.length === 0) return null;

    candidateActions.sort((a, b) => b.score - a.score);
    const selectedAction = candidateActions[0].action;
    
    this.state.pending_actions.push(selectedAction);
    
    return selectedAction;
  }

  private matchCondition(
    condition: TriggerCondition,
    lastMessage: Message,
    allMessages: Message[]
  ): { matched: boolean; confidence: number } {
    if (condition.time_after) {
      const lastInteraction = allMessages[allMessages.length - 2];
      if (lastInteraction) {
        const timeSince = Date.now() - lastInteraction.timestamp.getTime();
        if (timeSince >= condition.time_after) {
          return { matched: true, confidence: 0.8 };
        }
      }
    }

    if (condition.topics_mentioned && condition.topics_mentioned.length > 0) {
      const recentTopics = new Set<string>();
      for (const msg of allMessages.slice(-10)) {
        for (const topic of msg.topics) {
          recentTopics.add(topic.toLowerCase());
        }
      }
      
      const matchedTopics = condition.topics_mentioned.filter(t => 
        recentTopics.has(t.toLowerCase())
      );
      
      if (matchedTopics.length > 0) {
        return { 
          matched: true, 
          confidence: matchedTopics.length / condition.topics_mentioned.length 
        };
      }
    }

    if (condition.entities_mentioned && condition.entities_mentioned.length > 0) {
      const recentEntities = new Set<string>();
      for (const msg of allMessages.slice(-10)) {
        for (const entity of msg.entities) {
          recentEntities.add(entity.name.toLowerCase());
        }
      }
      
      const matchedEntities = condition.entities_mentioned.filter(e => 
        recentEntities.has(e.toLowerCase())
      );
      
      if (matchedEntities.length > 0) {
        return { 
          matched: true, 
          confidence: matchedEntities.length / condition.entities_mentioned.length 
        };
      }
    }

    if (condition.sentiment_threshold !== undefined) {
      const sentiment = lastMessage.sentiment;
      if (sentiment) {
        if (condition.sentiment_threshold > 0 && sentiment.compound >= condition.sentiment_threshold) {
          return { matched: true, confidence: 0.7 };
        }
        if (condition.sentiment_threshold < 0 && sentiment.compound <= condition.sentiment_threshold) {
          return { matched: true, confidence: 0.7 };
        }
      }
    }

    if (condition.message_pattern) {
      const regex = new RegExp(condition.message_pattern, 'gi');
      const matches = lastMessage.content.match(regex);
      if (matches) {
        return { matched: true, confidence: Math.min(1, matches.length * 0.5) };
      }
    }

    if (condition.conversation_length !== undefined) {
      if (allMessages.length >= condition.conversation_length) {
        return { matched: true, confidence: 0.9 };
      }
    }

    return { matched: false, confidence: 0 };
  }

  private detectFollowUpCandidates(messages: Message[]): FollowUpCandidate[] {
    const candidates: FollowUpCandidate[] = [];
    const processedTopics = new Set<string>();

    for (let i = 0; i < messages.length - 1; i++) {
      const msg = messages[i];
      
      for (const topic of msg.topics) {
        if (processedTopics.has(topic)) continue;
        processedTopics.add(topic);
        
        const followUpTime = new Date(msg.timestamp.getTime() + 3600000);
        
        candidates.push({
          conversation_id: msg.conversation_id,
          message_id: msg.id,
          topic,
          mentioned_at: msg.timestamp,
          follow_up_recommended: followUpTime,
          priority: msg.importance_score * 5,
        });
      }
    }

    return candidates;
  }

  createAction(type: ProactiveActionType, config: Partial<ProactiveAction>): ProactiveAction {
    const action: ProactiveAction = {
      id: generateId(),
      type,
      message_template: config.message_template || '',
      context_query: config.context_query,
      requires_response: config.requires_response ?? true,
      priority: config.priority ?? 5,
      scheduled_for: config.scheduled_for || null,
      executed_at: null,
      status: 'pending',
      created_at: new Date(),
    };
    
    return action;
  }

  scheduleAction(action: ProactiveAction, scheduledFor: Date): void {
    action.scheduled_for = scheduledFor;
    action.status = 'scheduled';
    this.actionQueue.push(action);
    this.actionQueue.sort((a, b) => {
      if (!a.scheduled_for || !b.scheduled_for) return 0;
      return a.scheduled_for.getTime() - b.scheduled_for.getTime();
    });
  }

  executeAction(actionId: string): ProactiveAction | null {
    const action = this.state.pending_actions.find(a => a.id === actionId);
    if (!action) return null;
    
    action.executed_at = new Date();
    action.status = 'executed';
    
    this.state.actions_this_session++;
    this.state.last_action_time = new Date();
    
    this.state.pending_actions = this.state.pending_actions.filter(a => a.id !== actionId);
    
    events.emit('proactive:executed', { actionId: action.id });
    
    logger.info(`Proactive action executed: ${action.type}`);
    
    for (const callback of this.onActionCallbacks) {
      callback(action);
    }
    
    return action;
  }

  cancelAction(actionId: string): boolean {
    const index = this.state.pending_actions.findIndex(a => a.id === actionId);
    if (index === -1) return false;
    
    const action = this.state.pending_actions[index];
    action.status = 'cancelled';
    this.state.pending_actions.splice(index, 1);
    
    return true;
  }

  startPeriodicCheck(callback: () => void): void {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
    }
    
    this.checkInterval = setInterval(() => {
      callback();
    }, this.config.check_interval_ms);
  }

  stopPeriodicCheck(): void {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
  }

  getState(): ProactiveState {
    return { ...this.state };
  }

  getTriggers(): Trigger[] {
    return Array.from(this.triggers.values());
  }

  getPendingActions(): ProactiveAction[] {
    return [...this.state.pending_actions];
  }

  onAction(callback: (action: ProactiveAction) => void | Promise<void>): () => void {
    this.onActionCallbacks.push(callback);
    return () => {
      const index = this.onActionCallbacks.indexOf(callback);
      if (index > -1) {
        this.onActionCallbacks.splice(index, 1);
      }
    };
  }

  resetSession(): void {
    this.state.actions_this_session = 0;
    this.state.last_action_time = null;
    this.state.pending_actions = [];
  }
}
