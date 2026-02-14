import { logger } from './logger';

let encoder: { encode: (text: string) => number[] } | null = null;

function getEncoder(): { encode: (text: string) => number[] } {
  if (!encoder) {
    encoder = {
      encode: (text: string) => {
        return text.split('').map((_, i) => i);
      }
    };
  }
  return encoder;
}

export function countTokens(text: string): number {
  try {
    return Math.ceil(text.length / 4);
  } catch (error) {
    logger.warn('Token counting failed, using estimate:', error);
    return Math.ceil(text.length / 4);
  }
}

export function countMessagesTokens(messages: Array<{ role: string; content: string }>): number {
  let total = 0;
  for (const msg of messages) {
    total += countTokens(msg.role) + countTokens(msg.content) + 4;
  }
  return total + 3;
}

export function truncateToTokens(text: string, maxTokens: number): string {
  const estimatedTokens = Math.ceil(text.length / 4);
  if (estimatedTokens <= maxTokens) {
    return text;
  }
  return text.slice(0, maxTokens * 4);
}

export function splitByTokens(text: string, maxTokens: number, overlap: number = 0): string[] {
  const chunkSize = maxTokens * 4;
  const overlapSize = overlap * 4;
  const chunks: string[] = [];
  
  for (let i = 0; i < text.length; i += chunkSize - overlapSize) {
    const chunk = text.slice(i, i + chunkSize);
    chunks.push(chunk);
    if (i + chunkSize >= text.length) break;
  }
  
  return chunks;
}
