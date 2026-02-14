import React from 'react';
import { Box, Text } from 'ink';
import type { Message } from '../../types/message';

interface MessageListProps {
  messages: Message[];
  isLoading: boolean;
}

const formatTimestamp = (date: Date): string => {
  return date.toLocaleTimeString('en-US', { 
    hour: '2-digit', 
    minute: '2-digit',
    hour12: true 
  });
};

const formatRelativeTime = (date: Date): string => {
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return `${days}d ago`;
  if (hours > 0) return `${hours}h ago`;
  if (minutes > 0) return `${minutes}m ago`;
  return 'now';
};

export const MessageList: React.FC<MessageListProps> = ({ messages, isLoading }) => {
  const maxMessages = 50;
  const displayMessages = messages.slice(-maxMessages);

  return (
    <Box flexDirection="column" width="100%">
      {messages.length > maxMessages && (
        <Box marginBottom={1}>
          <Text dimColor>... {messages.length - maxMessages} earlier messages ...</Text>
        </Box>
      )}
      
      {displayMessages.map((message, index) => {
        const isUser = message.role === 'user';
        const isSystem = message.role === 'system';
        
        return (
          <Box 
            key={message.id || index} 
            flexDirection="column" 
            marginBottom={1}
          >
            <Box>
              <Text 
                bold 
                color={isUser ? 'green' : isSystem ? 'gray' : 'blue'}
              >
                {isUser ? '👤 You' : isSystem ? '⚙ System' : '🤖 Assistant'}
              </Text>
              <Text dimColor> • {formatTimestamp(message.timestamp)}</Text>
              {message.topics.length > 0 && (
                <Text dimColor> • {message.topics.slice(0, 3).join(', ')}</Text>
              )}
            </Box>
            
            <Box paddingLeft={2} flexDirection="column">
              <Text wrap="wrap">{message.content}</Text>
            </Box>
          </Box>
        );
      })}
      
      {isLoading && (
        <Box marginBottom={1}>
          <Text color="blue">🤖 Assistant</Text>
          <Text dimColor> • typing...</Text>
        </Box>
      )}
    </Box>
  );
};
