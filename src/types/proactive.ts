export type ProactiveActionType =
  | 'follow_up'
  | 'reminder'
  | 'suggestion'
  | 'question'
  | 'context_injection'
  | 'task_offer'
  | 'learning_update'
  | 'connection_notice';

export type TriggerType = 'time' | 'event' | 'context' | 'pattern';

export interface TriggerCondition {
  time_after?: number;
  scheduled_time?: Date;
  event_type?: string;
  event_data?: Record<string, unknown>;
  topics_mentioned?: string[];
  entities_mentioned?: string[];
  sentiment_threshold?: number;
  message_pattern?: string;
  conversation_length?: number;
}

export interface ProactiveAction {
  id: string;
  type: ProactiveActionType;
  message_template: string;
  context_query?: string;
  requires_response: boolean;
  follow_up_after?: number;
  topic?: string;
  reminder_time?: Date;
  reminder_text?: string;
  suggestion_topics?: string[];
  created_at: Date;
  scheduled_for: Date | null;
  executed_at: Date | null;
  status: 'pending' | 'scheduled' | 'executed' | 'cancelled';
  priority: number;
}

export interface Trigger {
  id: string;
  type: TriggerType;
  condition: TriggerCondition;
  action: ProactiveAction;
  priority: number;
  cooldown: number;
  last_fired: Date | null;
  enabled: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface ProactiveState {
  last_check: Date;
  actions_this_session: number;
  last_action_time: Date | null;
  pending_actions: ProactiveAction[];
  active_triggers: Trigger[];
}

export interface FollowUpCandidate {
  conversation_id: string;
  message_id: string;
  topic: string;
  mentioned_at: Date;
  follow_up_recommended: Date;
  priority: number;
}
