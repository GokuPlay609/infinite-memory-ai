import { join } from 'path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import type { AppConfig, ConfigFile } from '../types/config';
import { DEFAULT_CONFIG } from '../types/config';
import { logger } from './logger';

const CONFIG_VERSION = '1.0.0';
const CONFIG_FILE_NAME = 'config.json';

export class ConfigManager {
  private configPath: string;
  private config: AppConfig;

  constructor(dataDir: string = 'data') {
    this.configPath = join(dataDir, CONFIG_FILE_NAME);
    this.config = { ...DEFAULT_CONFIG };
    this.ensureDataDir(dataDir);
    this.load();
  }

  private ensureDataDir(dataDir: string): void {
    if (!existsSync(dataDir)) {
      mkdirSync(dataDir, { recursive: true });
    }
  }

  load(): AppConfig {
    try {
      if (existsSync(this.configPath)) {
        const content = readFileSync(this.configPath, 'utf-8');
        const configFile = JSON.parse(content) as ConfigFile;
        this.config = { ...DEFAULT_CONFIG, ...configFile.config };
        logger.debug('Configuration loaded from', this.configPath);
      }
    } catch (error) {
      logger.warn('Failed to load config, using defaults:', error);
      this.config = { ...DEFAULT_CONFIG };
    }
    return this.config;
  }

  save(): void {
    const configFile: ConfigFile = {
      version: CONFIG_VERSION,
      config: this.config,
      last_updated: new Date(),
    };
    
    try {
      writeFileSync(this.configPath, JSON.stringify(configFile, null, 2));
      logger.debug('Configuration saved to', this.configPath);
    } catch (error) {
      logger.error('Failed to save config:', error);
    }
  }

  get(): AppConfig {
    return { ...this.config };
  }

  getLLMConfig(): AppConfig['llm'] {
    return { ...this.config.llm };
  }

  getEmbeddingConfig(): AppConfig['embedding'] {
    return { ...this.config.embedding };
  }

  getMemoryConfig(): AppConfig['memory'] {
    return { ...this.config.memory };
  }

  getPersonalityConfig(): AppConfig['personality'] {
    return { ...this.config.personality };
  }

  getProactiveConfig(): AppConfig['proactive'] {
    return { ...this.config.proactive };
  }

  set<K extends keyof AppConfig>(key: K, value: AppConfig[K]): void {
    this.config[key] = value;
    this.save();
  }

  updateLLMConfig(updates: Partial<AppConfig['llm']>): void {
    this.config.llm = { ...this.config.llm, ...updates };
    this.save();
  }

  updateEmbeddingConfig(updates: Partial<AppConfig['embedding']>): void {
    this.config.embedding = { ...this.config.embedding, ...updates };
    this.save();
  }

  reset(): void {
    this.config = { ...DEFAULT_CONFIG };
    this.save();
  }
}

let configManager: ConfigManager | null = null;

export function getConfigManager(dataDir?: string): ConfigManager {
  if (!configManager) {
    configManager = new ConfigManager(dataDir);
  }
  return configManager;
}
