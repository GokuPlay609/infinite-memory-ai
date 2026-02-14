import React, { useState, useEffect } from 'react';
import { Box, Text, useInput } from 'ink';
import TextInput from 'ink-text-input';

interface Command {
  name: string;
  description: string;
  usage?: string;
}

const COMMANDS: Command[] = [
  { name: 'help', description: 'Show available commands' },
  { name: 'new', description: 'Start a new conversation' },
  { name: 'stats', description: 'Show memory statistics' },
  { name: 'search', description: 'Search memories', usage: 'search <query>' },
  { name: 'export', description: 'Export all data to JSON' },
  { name: 'import', description: 'Import data from JSON', usage: 'import <file>' },
  { name: 'clear', description: 'Clear screen' },
  { name: 'personality', description: 'Show personality profile' },
  { name: 'model', description: 'Switch LLM model', usage: 'model <model-name>' },
  { name: 'forget', description: 'Delete a message', usage: 'forget <message-id>' },
  { name: 'summary', description: 'Generate conversation summary' },
  { name: 'quit', description: 'Exit the application' },
];

interface CommandPaletteProps {
  onCommand: (command: string) => void;
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ onCommand, onClose }) => {
  const [input, setInput] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [filteredCommands, setFilteredCommands] = useState<Command[]>(COMMANDS);

  useEffect(() => {
    if (input) {
      const filtered = COMMANDS.filter(cmd => 
        cmd.name.toLowerCase().includes(input.toLowerCase())
      );
      setFilteredCommands(filtered);
      setSelectedIndex(0);
    } else {
      setFilteredCommands(COMMANDS);
    }
  }, [input]);

  useInput((inputKey, key) => {
    if (key.escape) {
      onClose();
    } else if (key.upArrow) {
      setSelectedIndex(Math.max(0, selectedIndex - 1));
    } else if (key.downArrow) {
      setSelectedIndex(Math.min(filteredCommands.length - 1, selectedIndex + 1));
    } else if (key.return) {
      if (filteredCommands.length > 0) {
        const cmd = filteredCommands[selectedIndex];
        onCommand(cmd.name);
      }
    }
  });

  return (
    <Box flexDirection="column" padding={1}>
      <Box marginBottom={1}>
        <Text color="cyan">:</Text>
        <TextInput
          value={input}
          onChange={setInput}
          placeholder="Type a command..."
        />
      </Box>

      <Box flexDirection="column">
        {filteredCommands.map((cmd, index) => (
          <Box key={cmd.name} paddingX={1}>
            <Text bold color="cyan" inverse={index === selectedIndex}>
              {cmd.name}
            </Text>
            <Text dimColor> - {cmd.description}</Text>
          </Box>
        ))}
      </Box>

      {filteredCommands.length === 0 && (
        <Text dimColor>No matching commands</Text>
      )}

      <Box marginTop={1}>
        <Text dimColor>↑↓ Navigate | Enter: Execute | Esc: Cancel</Text>
      </Box>
    </Box>
  );
};
