import React from 'react';
import { Box, Text } from 'ink';
import type { MemoryStats } from '../../types/config';

interface StatusBarProps {
  conversationId?: string;
  messageCount: number;
  stats: MemoryStats;
  statusMessage?: string | null;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  conversationId,
  messageCount,
  stats,
  statusMessage,
}) => {
  const shortId = conversationId ? conversationId.slice(0, 8) : 'none';
  
  return (
    <Box 
      flexDirection="column" 
      borderStyle="single" 
      borderColor="gray"
      paddingX={1}
    >
      <Box justifyContent="space-between">
        <Box>
          <Text bold color="cyan">🧠 Infinite Memory AI</Text>
          <Text dimColor> v1.0.0</Text>
        </Box>
        <Box>
          <Text dimColor>Session: </Text>
          <Text color="yellow">{shortId}</Text>
        </Box>
      </Box>
      
      <Box justifyContent="space-between">
        <Box>
          <Text dimColor>📚 {stats.total_messages.toLocaleString()} memories</Text>
          <Text dimColor> | </Text>
          <Text dimColor>💬 {stats.total_conversations} convos</Text>
          <Text dimColor> | </Text>
          <Text dimColor>🔢 {stats.vector_count} vectors</Text>
        </Box>
        <Box>
          <Text dimColor>Messages: </Text>
          <Text color="green">{messageCount}</Text>
        </Box>
      </Box>
      
      {statusMessage && (
        <Box marginTop={1}>
          <Text color="yellow">{statusMessage}</Text>
        </Box>
      )}
    </Box>
  );
};
