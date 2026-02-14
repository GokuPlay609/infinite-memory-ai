import type { PersonalityProfile, PersonalityInsert, PersonalityAnalysis, TraitChange, AdaptationEvent, PersonalitySignals, PersonalitySignal } from '../types/personality';
import type { Message } from '../types/message';
import type { PersonalityConfig } from '../types/config';
import { generateId } from '../utils/crypto';
import { logger } from '../utils/logger';

interface InternalSignal {
  trait: string;
  value: number;
  confidence: number;
  source: string;
}

const PERSONALITY_PATTERNS: Array<{
  pattern: RegExp;
  trait: string;
  value: number;
  confidence: number;
}> = [
  { pattern: /\b(please|thank you|would you mind|could you|kindly)\b/gi, trait: 'formality', value: 0.8, confidence: 0.7 },
  { pattern: /\b(yo|hey|sup|gonna|wanna|kinda|sorta)\b/gi, trait: 'formality', value: 0.2, confidence: 0.6 },
  { pattern: /\b(perhaps|maybe|might|possibly|could be)\b/gi, trait: 'agreeableness', value: 0.7, confidence: 0.5 },
  { pattern: /\b(absolutely|definitely|certainly|must|always)\b/gi, trait: 'conscientiousness', value: 0.7, confidence: 0.5 },
  { pattern: /\?{2,}|!{2,}/g, trait: 'extraversion', value: 0.8, confidence: 0.6 },
  { pattern: /[^\w\s,.!?]/g, trait: 'extraversion', value: 0.7, confidence: 0.4 },
  { pattern: /\b(awesome|amazing|incredible|fantastic|love it|great)\b/gi, trait: 'extraversion', value: 0.75, confidence: 0.6 },
  { pattern: /\b(hate|terrible|awful|worst|annoying)\b/gi, trait: 'neuroticism', value: 0.7, confidence: 0.5 },
  { pattern: /\b(react|javascript|typescript|python|code|function|api|database|algorithm)\b/gi, trait: 'technical_depth', value: 0.8, confidence: 0.7 },
  { pattern: /\b(imho|in my opinion|i think|i believe|i feel|personally)\b/gi, trait: 'openness', value: 0.7, confidence: 0.5 },
  { pattern: /\b(help|assist|support|guide|explain|show me)\b/gi, trait: 'empathy_level', value: 0.8, confidence: 0.6 },
  { pattern: /\b(lol|haha|hehe|😄|😂|🤣)/gi, trait: 'humor_style', value: 0.6, confidence: 0.7 },
  { pattern: /\b(hmm|interesting|i see|noted|understood)\b/gi, trait: 'formality', value: 0.6, confidence: 0.5 },
];

const EMOTIONAL_PATTERNS: Array<{
  pattern: RegExp;
  emotion: string;
}> = [
  { pattern: /\b(happy|excited|thrilled|delighted|joyful)\b/gi, emotion: 'happy' },
  { pattern: /\b(sad|disappointed|upset|depressed|unhappy)\b/gi, emotion: 'sad' },
  { pattern: /\b(angry|frustrated|annoyed|irritated|mad)\b/gi, emotion: 'angry' },
  { pattern: /\b(anxious|worried|nervous|stressed|concerned)\b/gi, emotion: 'anxious' },
  { pattern: /\b(curious|interested|intrigued|wondering)\b/gi, emotion: 'curious' },
  { pattern: /\b(confused|uncertain|unsure|puzzled)\b/gi, emotion: 'confused' },
  { pattern: /\b(confident|certain|sure|positive)\b/gi, emotion: 'confident' },
  { pattern: /\b(neutral|okay|fine|alright)\b/gi, emotion: 'neutral' },
];

export class PersonalityEngine {
  private profile: PersonalityProfile;
  private config: PersonalityConfig;
  private onUpdateCallbacks: Array<(profile: PersonalityProfile) => void> = [];

  constructor(config: PersonalityConfig, existingProfile?: PersonalityProfile) {
    this.config = config;
    this.profile = existingProfile || this.createDefaultProfile();
  }

  private createDefaultProfile(): PersonalityProfile {
    return {
      id: generateId(),
      user_id: 'default',
      openness: 0.5,
      conscientiousness: 0.5,
      extraversion: 0.5,
      agreeableness: 0.5,
      neuroticism: 0.3,
      humor_style: 'balanced',
      formality: 0.5,
      verbosity: 0.5,
      technical_depth: 0.5,
      empathy_level: 0.7,
      proactivity: 0.6,
      preferred_greeting: 'Hello!',
      common_phrases: [],
      emoji_usage: 0.2,
      code_style: 'balanced',
      trait_history: [],
      adaptation_events: [],
      created_at: new Date(),
      updated_at: new Date(),
      confidence: 0,
      sample_size: 0,
    };
  }

  analyzeMessage(message: Message): PersonalityAnalysis {
    const content = message.content;
    const signals: InternalSignal[] = [];

    for (const { pattern, trait, value, confidence } of PERSONALITY_PATTERNS) {
      const matches = content.match(pattern);
      if (matches) {
        signals.push({
          trait,
          value,
          confidence: confidence * Math.min(1, matches.length * 0.3),
          source: `pattern:${pattern.source}`,
        });
      }
    }

    const traits: Record<string, number> = {};
    const traitSignals = new Map<string, Array<{ value: number; confidence: number }>>();

    for (const signal of signals) {
      if (!traitSignals.has(signal.trait)) {
        traitSignals.set(signal.trait, []);
      }
      traitSignals.get(signal.trait)!.push({ value: signal.value, confidence: signal.confidence });
    }

    for (const [trait, sigs] of traitSignals) {
      const totalWeight = sigs.reduce((sum, s) => sum + s.confidence, 0);
      const weightedValue = sigs.reduce((sum, s) => sum + s.value * s.confidence, 0) / totalWeight;
      traits[trait] = weightedValue;
    }

    let emotionalState = 'neutral';
    for (const { pattern, emotion } of EMOTIONAL_PATTERNS) {
      if (pattern.test(content)) {
        emotionalState = emotion;
        break;
      }
    }

    const communicationStyle: string[] = [];
    if (this.profile.formality > 0.6) communicationStyle.push('formal');
    else if (this.profile.formality < 0.4) communicationStyle.push('casual');
    
    if (this.profile.verbosity > 0.6) communicationStyle.push('detailed');
    else if (this.profile.verbosity < 0.4) communicationStyle.push('concise');
    
    if (this.profile.technical_depth > 0.6) communicationStyle.push('technical');
    else if (this.profile.technical_depth < 0.4) communicationStyle.push('simple');

    const typedSignals: PersonalitySignal[] = signals.map(s => ({
      trait: s.trait,
      value: s.value,
      confidence: s.confidence,
      source: s.source,
    }));

    return {
      traits,
      emotional_state: emotionalState,
      communication_style: communicationStyle,
      signals: typedSignals,
    };
  }

  adapt(message: Message): TraitChange[] {
    const analysis = this.analyzeMessage(message);
    const changes: TraitChange[] = [];
    const now = new Date();
    const profileAny = this.profile as unknown as Record<string, unknown>;

    for (const [trait, newValue] of Object.entries(analysis.traits)) {
      const currentValue = profileAny[trait] as number | undefined;
      if (currentValue === undefined) continue;

      const learningRate = this.config.learning_rate;
      const adaptedValue = currentValue * (1 - learningRate) + newValue * learningRate;
      
      const delta = Math.abs(adaptedValue - currentValue);
      if (delta < this.config.adaptation_threshold) continue;

      const change: TraitChange = {
        trait,
        old_value: currentValue,
        new_value: adaptedValue,
        timestamp: now,
        confidence: analysis.signals.find(s => s.trait === trait)?.confidence || 0.5,
        trigger_message_id: message.id,
      };
      
      changes.push(change);
      
      profileAny[trait] = adaptedValue;
      this.profile.trait_history.push(change);
    }

    this.profile.sample_size++;
    this.profile.confidence = Math.min(1, this.profile.sample_size / this.config.min_samples_for_confidence);
    this.profile.updated_at = now;

    if (changes.length > 0) {
      const event: AdaptationEvent = {
        id: generateId(),
        timestamp: now,
        type: 'trait_shift',
        description: `Adapted ${changes.length} traits based on message analysis`,
        message_id: message.id,
        details: { changes },
      };
      
      this.profile.adaptation_events.push(event);
      
      logger.debug(`Personality adapted: ${changes.map(c => `${c.trait}: ${Number(c.old_value).toFixed(2)} -> ${Number(c.new_value).toFixed(2)}`).join(', ')}`);
      
      this.notifyUpdate();
    }

    return changes;
  }

  extractSignals(message: Message): PersonalitySignals {
    const analysis = this.analyzeMessage(message);
    
    return {
      traits: analysis.traits,
      emotional_state: analysis.emotional_state,
      communication_style: analysis.communication_style,
    };
  }

  getProfile(): PersonalityProfile {
    return { ...this.profile };
  }

  updateProfile(updates: Partial<PersonalityInsert>): void {
    const profileAny = this.profile as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(updates)) {
      if (key in this.profile && value !== undefined) {
        profileAny[key] = value;
      }
    }
    this.profile.updated_at = new Date();
    this.notifyUpdate();
  }

  reset(): void {
    this.profile = this.createDefaultProfile();
    this.notifyUpdate();
  }

  generateStyleInstructions(): string {
    const p = this.profile;
    const instructions: string[] = [];

    if (p.formality > 0.6) {
      instructions.push('Use formal, professional language.');
    } else if (p.formality < 0.4) {
      instructions.push('Use casual, friendly language.');
    }

    if (p.verbosity > 0.6) {
      instructions.push('Provide detailed, thorough explanations.');
    } else if (p.verbosity < 0.4) {
      instructions.push('Be concise and to the point.');
    }

    if (p.technical_depth > 0.6) {
      instructions.push('Use technical terminology and assume technical knowledge.');
    } else if (p.technical_depth < 0.4) {
      instructions.push('Use simple language and explain technical terms.');
    }

    if (p.empathy_level > 0.7) {
      instructions.push('Be empathetic and acknowledge emotions.');
    }

    if (p.humor_style === 'witty') {
      instructions.push('Include occasional witty remarks when appropriate.');
    } else if (p.humor_style === 'playful') {
      instructions.push('Be playful and lighthearted.');
    }

    if (p.emoji_usage > 0.5) {
      instructions.push('Use emojis occasionally to express tone.');
    }

    return instructions.join(' ');
  }

  generateResponsePreamble(): string {
    const p = this.profile;
    const preamble: string[] = [];

    preamble.push(`Personality: ${this.getPersonalityDescription()}`);
    
    if (p.preferred_greeting) {
      preamble.push(`Preferred greeting: "${p.preferred_greeting}"`);
    }
    
    const styleInstructions = this.generateStyleInstructions();
    if (styleInstructions) {
      preamble.push(`Communication style: ${styleInstructions}`);
    }

    return preamble.join('\n');
  }

  private getPersonalityDescription(): string {
    const p = this.profile;
    const traits: string[] = [];

    if (p.openness > 0.6) traits.push('curious and creative');
    if (p.conscientiousness > 0.6) traits.push('organized and thorough');
    if (p.extraversion > 0.6) traits.push('energetic and outgoing');
    if (p.agreeableness > 0.6) traits.push('cooperative and friendly');
    if (p.neuroticism < 0.3) traits.push('calm and stable');

    return traits.length > 0 ? traits.join(', ') : 'balanced';
  }

  onUpdate(callback: (profile: PersonalityProfile) => void): () => void {
    this.onUpdateCallbacks.push(callback);
    return () => {
      const index = this.onUpdateCallbacks.indexOf(callback);
      if (index > -1) {
        this.onUpdateCallbacks.splice(index, 1);
      }
    };
  }

  private notifyUpdate(): void {
    for (const callback of this.onUpdateCallbacks) {
      callback(this.profile);
    }
  }
}
