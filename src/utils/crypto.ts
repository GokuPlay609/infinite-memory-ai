import { randomUUID, randomBytes, createHash } from 'crypto';

export function generateId(): string {
  return randomUUID();
}

export function generateTimeSortableId(): string {
  const timestamp = Date.now().toString(36).padStart(10, '0');
  const random = randomBytes(8).toString('hex');
  return `${timestamp}-${random}`;
}

export function hashContent(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

export function simpleHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash);
}

export function generateShortId(length: number = 8): string {
  return randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
}
