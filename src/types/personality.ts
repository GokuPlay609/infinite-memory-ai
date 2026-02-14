export interface TraitChange {
  trait: string;
  old_value: number;
  new_value: number;
  timestamp: Date;
  confidence: number;
  trigger_message_id: string;
}

export interface AdaptationEvent {
  id: string;
  timestamp: Date;
  type: 'trait_shift' | 'style_change' | 'preference_update';
  description: string;
  message_id: string;
  details: Record<string, unknown>;
}

export interface PersonalityProfile {
  id: string;
  user_id: string;
  
  openness: number;
  conscientiousness: number;
  extraversion: number;
  agreeableness: number;
  neuroticism: number;
  
  humor_style: string;
  formality: number;
  verbosity: number;
  technical_depth: number;
  empathy_level: number;
  proactivity: number;
  
  preferred_greeting: string;
  common_phrases: string[];
  emoji_usage: number;
  code_style: string;
  
  trait_history: TraitChange[];
  adaptation_events: AdaptationEvent[];
  
  created_at: Date;
  updated_at: Date;
  confidence: number;
  sample_size: number;
}

export interface PersonalityInsert {
  user_id?: string;
  openness?: number;
  conscientiousness?: number;
  extraversion?: number;
  agreeableness?: number;
  neuroticism?: number;
  humor_style?: string;
  formality?: number;
  verbosity?: number;
  technical_depth?: number;
  empathy_level?: number;
  proactivity?: number;
  preferred_greeting?: string;
  common_phrases?: string[];
  emoji_usage?: number;
  code_style?: string;
}

export interface PersonalitySignal {
  trait: string;
  value: number;
  confidence: number;
  source: string;
}

export interface PersonalitySignals {
  traits: Record<string, number>;
  emotional_state: string;
  communication_style: string[];
}

export interface PersonalityAnalysis {
  traits: Record<string, number>;
  emotional_state: string;
  communication_style: string[];
  signals: PersonalitySignal[];
}
