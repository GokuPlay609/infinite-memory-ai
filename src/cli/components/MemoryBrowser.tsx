import React, { useState, useEffect } from 'react';
import { Box, Text, useInput } from 'ink';
import TextInput from 'ink-text-input';
import type { Message, MessageSearchResult } from '../../types/message';

interface MemoryBrowserProps {
  onClose: () => void;
  onSearch?: (query: string) => Promise<MessageSearchResult[]>;
}

export const MemoryBrowser: React.FC<MemoryBrowserProps> = ({ onClose, onSearch }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MessageSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [filter, setFilter] = useState<'all' | 'user' | 'assistant'>('all');

  useInput((input, key) => {
    if (key.escape) {
      onClose();
    } else if (key.upArrow) {
      setSelectedIndex(Math.max(0, selectedIndex - 1));
    } else if (key.downArrow) {
      setSelectedIndex(Math.min(results.length - 1, selectedIndex + 1));
    } else if (key.tab) {
      setFilter(f => f === 'all' ? 'user' : f === 'user' ? 'assistant' : 'all');
    } else if (key.return && results.length > 0) {
      const selected = results[selectedIndex];
      console.log('\n' + '-'.repeat(60));
      console.log(`[${selected.timestamp.toISOString()}]`);
      console.log(`${selected.role.toUpperCase()}: ${selected.content}`);
      console.log('-'.repeat(60));
    }
  });

  const handleSearch = async (searchQuery: string) => {
    if (!searchQuery.trim() || !onSearch) {
      setResults([]);
      return;
    }

    setIsSearching(true);
    try {
      const searchResults = await onSearch(searchQuery);
      const filtered = filter === 'all' 
        ? searchResults 
        : searchResults.filter(m => m.role === filter);
      setResults(filtered);
      setSelectedIndex(0);
    } catch (error) {
      console.error('Search failed:', error);
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      if (query) handleSearch(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query, filter]);

  const formatDate = (date: Date) => {
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <Box flexDirection="column" padding={1}>
      <Box justifyContent="space-between" marginBottom={1}>
        <Text bold color="cyan">📚 Memory Browser</Text>
        <Text dimColor>[Esc to close]</Text>
      </Box>

      <Box marginBottom={1}>
        <Text color="green">🔍 Search: </Text>
        <TextInput
          value={query}
          onChange={setQuery}
          placeholder="Enter search query..."
        />
      </Box>

      <Box marginBottom={1} gap={2}>
        <Text dimColor>Filter: </Text>
        <Text color={filter === 'all' ? 'cyan' : 'gray'}>[All]</Text>
        <Text color={filter === 'user' ? 'cyan' : 'gray'}>[User]</Text>
        <Text color={filter === 'assistant' ? 'cyan' : 'gray'}>[Assistant]</Text>
        <Text dimColor>(Tab to switch)</Text>
      </Box>

      {isSearching ? (
        <Text dimColor>Searching...</Text>
      ) : results.length > 0 ? (
        <Box flexDirection="column">
          <Text dimColor>Found {results.length} results:</Text>
          <Box flexDirection="column" marginTop={1}>
            {results.slice(0, 10).map((msg, index) => (
              <Box
                key={msg.id}
                flexDirection="column"
                paddingX={1}
                borderStyle={index === selectedIndex ? 'single' : undefined}
                borderColor={index === selectedIndex ? 'cyan' : undefined}
                marginBottom={1}
              >
                <Box>
                  <Text 
                    color={msg.role === 'user' ? 'green' : 'blue'}
                    bold
                  >
                    {msg.role === 'user' ? '👤' : '🤖'} {msg.role.toUpperCase()}
                  </Text>
                  <Text dimColor> • {formatDate(msg.timestamp)}</Text>
                  <Text dimColor> • Score: {msg.relevance_score.toFixed(2)}</Text>
                </Box>
                <Text wrap="wrap">
                  {msg.content.slice(0, 150)}
                  {msg.content.length > 150 ? '...' : ''}
                </Text>
              </Box>
            ))}
          </Box>
          
          {results.length > 10 && (
            <Text dimColor>... and {results.length - 10} more results</Text>
          )}
        </Box>
      ) : query ? (
        <Text dimColor>No results found</Text>
      ) : (
        <Text dimColor>Type to search your memories</Text>
      )}

      <Box marginTop={1}>
        <Text dimColor>
          ↑↓ Navigate | Enter: View Full | Tab: Filter | Esc: Close
        </Text>
      </Box>
    </Box>
  );
};
