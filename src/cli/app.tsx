import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Box, Text, useInput, useApp } from 'ink';
import TextInput from 'ink-text-input';
import Spinner from 'ink-spinner';
import { MessageList } from './components/MessageList';
import { StatusBar } from './components/StatusBar';
import { CommandPalette } from './components/CommandPalette';
import { MemoryBrowser } from './components/MemoryBrowser';
import { SettingsPanel } from './components/SettingsPanel';
import type { Message } from '../types/message';
import type { MemoryStats } from '../types/config';
import { ConversationEngine } from '../core/conversation-engine';

type ViewMode = 'chat' | 'command' | 'memory' | 'settings';

interface ChatAppProps {
  engine: ConversationEngine;
  getStats: () => MemoryStats;
  onExit: () => void;
  onExport?: () => Promise<void>;
}

export const ChatApp: React.FC<ChatAppProps> = ({ engine, getStats, onExit, onExport }) => {
  const { exit } = useApp();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('chat');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const streamingContentRef = useRef<string>('');
  const currentConversation = engine.getCurrentConversation();

  useEffect(() => {
    const conv = engine.getCurrentConversation();
    if (conv) {
      const history = engine.getConversationHistory(conv.id);
      setMessages(history);
    }
  }, [engine]);

  useEffect(() => {
    if (statusMessage) {
      const timer = setTimeout(() => setStatusMessage(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [statusMessage]);

  useInput((inputKey, key) => {
    if (viewMode === 'chat') {
      if (key.ctrl && inputKey === 'c') {
        handleExit();
      } else if (key.ctrl && inputKey === 'f') {
        setViewMode('memory');
      } else if (key.ctrl && inputKey === 'p') {
        setViewMode('settings');
      } else if (inputKey === ':') {
        setViewMode('command');
        setInput('');
      } else if (key.ctrl && inputKey === 'n') {
        startNewConversation();
      }
    } else if (viewMode === 'command') {
      if (key.escape) {
        setViewMode('chat');
        setInput('');
      }
    } else if (viewMode === 'memory' || viewMode === 'settings') {
      if (key.escape) {
        setViewMode('chat');
      }
    }
  }, { isActive: viewMode === 'chat' });

  const handleExit = useCallback(() => {
    engine.endCurrentConversation();
    onExit();
    exit();
  }, [engine, onExit, exit]);

  const startNewConversation = useCallback(() => {
    engine.endCurrentConversation();
    engine.startConversation();
    setMessages([]);
    setStatusMessage('Started new conversation');
  }, [engine]);

  const handleSubmit = useCallback(async (text: string) => {
    if (!text.trim() || isLoading) return;

    const conversationId = currentConversation?.id || '';
    
    setInput('');
    setIsLoading(true);
    setError(null);
    streamingContentRef.current = '';

    const userMessage: Message = {
      id: 'temp-user',
      conversation_id: conversationId,
      parent_id: null,
      timestamp: new Date(),
      role: 'user',
      content: text,
      tokens: 0,
      embedding: null,
      embedding_model: null,
      topics: [],
      entities: [],
      sentiment: null,
      intent: null,
      importance_score: 0.5,
      recall_count: 0,
      last_recalled: null,
      prev_msg_id: null,
      next_msg_id: null,
      related_msg_ids: [],
      personality_signals: null,
      created_at: new Date(),
      updated_at: new Date(),
      metadata: {},
    };

    setMessages(prev => [...prev, userMessage]);

    const assistantMessage: Message = {
      id: 'temp-assistant',
      conversation_id: conversationId,
      parent_id: null,
      timestamp: new Date(),
      role: 'assistant',
      content: '',
      tokens: 0,
      embedding: null,
      embedding_model: null,
      topics: [],
      entities: [],
      sentiment: null,
      intent: null,
      importance_score: 0.5,
      recall_count: 0,
      last_recalled: null,
      prev_msg_id: null,
      next_msg_id: null,
      related_msg_ids: [],
      personality_signals: null,
      created_at: new Date(),
      updated_at: new Date(),
      metadata: {},
    };

    setMessages(prev => [...prev, assistantMessage]);

    try {
      const result = await engine.sendMessage(text, {
        stream: true,
        onChunk: (chunk) => {
          streamingContentRef.current += chunk;
          setMessages(prev => {
            const updated = [...prev];
            const lastMsg = updated[updated.length - 1];
            if (lastMsg.id === 'temp-assistant') {
              lastMsg.content = streamingContentRef.current;
            }
            return updated;
          });
        },
      });

      setMessages(prev => {
        return prev.filter(m => !m.id.startsWith('temp-'));
      });

      const history = engine.getConversationHistory(result.conversationId);
      setMessages(history);

      if (result.proactiveAction) {
        setStatusMessage(`💡 ${result.proactiveAction}`);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      setMessages(prev => prev.filter(m => !m.id.startsWith('temp-')));
    } finally {
      setIsLoading(false);
      streamingContentRef.current = '';
    }
  }, [engine, currentConversation, isLoading]);

  const handleCommand = useCallback(async (command: string) => {
    const parts = command.split(' ');
    const cmd = parts[0].toLowerCase();
    const args = parts.slice(1).join(' ');

    switch (cmd) {
      case 'help':
        setStatusMessage('Commands: help, new, stats, search <query>, export, clear, quit');
        break;
      case 'new':
        startNewConversation();
        break;
      case 'stats': {
        const stats = getStats();
        setStatusMessage(`Messages: ${stats.total_messages} | Conversations: ${stats.total_conversations} | Vectors: ${stats.vector_count}`);
        break;
      }
      case 'search':
        if (!args) {
          setStatusMessage('Usage: search <query>');
        } else {
          setViewMode('memory');
          setStatusMessage(`Searching for: ${args}`);
        }
        break;
      case 'export':
        setStatusMessage('Exporting data...');
        try {
          if (onExport) {
            await onExport();
            setStatusMessage('Data exported to memory-export.json');
          } else {
            setStatusMessage('Export not available');
          }
        } catch {
          setError('Failed to export data');
        }
        break;
      case 'clear':
        setMessages([]);
        setStatusMessage('Screen cleared');
        break;
      case 'quit':
      case 'exit':
        handleExit();
        break;
      default:
        setStatusMessage(`Unknown command: ${cmd}`);
    }

    setViewMode('chat');
    setInput('');
  }, [getStats, startNewConversation, handleExit, onExport]);

  if (viewMode === 'memory') {
    return <MemoryBrowser onClose={() => setViewMode('chat')} />;
  }

  if (viewMode === 'settings') {
    return <SettingsPanel onClose={() => setViewMode('chat')} />;
  }

  if (viewMode === 'command') {
    return (
      <Box flexDirection="column" padding={1}>
        <Box marginBottom={1}>
          <Text color="cyan">:</Text>
          <TextInput value={input} onChange={setInput} onSubmit={handleCommand} />
        </Box>
        <Text dimColor>Type a command and press Enter. Press Esc to cancel.</Text>
      </Box>
    );
  }

  return (
    <Box flexDirection="column" height="100%">
      <StatusBar
        conversationId={currentConversation?.id}
        messageCount={messages.length}
        stats={getStats()}
        statusMessage={statusMessage}
      />
      
      <Box flexGrow={1} flexDirection="column" padding={1}>
        {messages.length === 0 ? (
          <Box flexDirection="column">
            <Text bold color="cyan">🧠 Infinite Memory AI</Text>
            <Text dimColor>Start typing to begin a conversation</Text>
            <Text dimColor> </Text>
            <Text dimColor>Controls:</Text>
            <Text dimColor>  Ctrl+C - Exit</Text>
            <Text dimColor>  Ctrl+F - Memory Browser</Text>
            <Text dimColor>  Ctrl+P - Settings</Text>
            <Text dimColor>  Ctrl+N - New Conversation</Text>
            <Text dimColor>  :      - Command Mode</Text>
          </Box>
        ) : (
          <MessageList messages={messages} isLoading={isLoading} />
        )}
      </Box>

      {error && (
        <Box paddingX={1}>
          <Text color="red">Error: {error}</Text>
        </Box>
      )}

      <Box padding={1} borderStyle="single" borderColor="gray">
        {isLoading ? (
          <Box>
            <Text color="yellow">
              <Spinner type="dots" />
            </Text>
            <Text dimColor> Thinking...</Text>
          </Box>
        ) : (
          <Box flexGrow={1}>
            <Text color="cyan">&gt; </Text>
            <TextInput
              value={input}
              onChange={setInput}
              onSubmit={handleSubmit}
              placeholder="Type a message..."
            />
          </Box>
        )}
      </Box>
    </Box>
  );
};
