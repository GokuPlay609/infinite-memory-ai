import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';

interface SettingItem {
  key: string;
  label: string;
  value: unknown;
  type: 'string' | 'number' | 'boolean' | 'select';
  options?: string[];
}

interface SettingsPanelProps {
  onClose: () => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({ onClose }) => {
  const [selectedSection, setSelectedSection] = useState(0);
  const [selectedItem, setSelectedItem] = useState(0);
  const [settings, setSettings] = useState<Record<string, SettingItem[]>>(() => ({
    'LLM': [
      { key: 'llm.provider', label: 'Provider', value: 'groq', type: 'select', options: ['groq', 'openai', 'anthropic', 'ollama'] },
      { key: 'llm.model', label: 'Model', value: 'llama-3.3-70b-versatile', type: 'string' },
      { key: 'llm.max_tokens', label: 'Max Tokens', value: 4096, type: 'number' },
      { key: 'llm.temperature', label: 'Temperature', value: 0.7, type: 'number' },
      { key: 'llm.streaming', label: 'Streaming', value: true, type: 'boolean' },
    ],
    'Embedding': [
      { key: 'embedding.provider', label: 'Provider', value: 'local', type: 'select', options: ['local', 'openai', 'cohere'] },
      { key: 'embedding.model', label: 'Model', value: 'Xenova/all-MiniLM-L6-v2', type: 'string' },
      { key: 'embedding.dimensions', label: 'Dimensions', value: 384, type: 'number' },
      { key: 'embedding.cache_enabled', label: 'Cache Enabled', value: true, type: 'boolean' },
    ],
    'Memory': [
      { key: 'memory.storage_path', label: 'Storage Path', value: 'data/memories.db', type: 'string' },
      { key: 'memory.default_retrieval_limit', label: 'Retrieval Limit', value: 20, type: 'number' },
      { key: 'memory.importance_decay_rate', label: 'Decay Rate', value: 0.01, type: 'number' },
    ],
    'Personality': [
      { key: 'personality.learning_rate', label: 'Learning Rate', value: 0.05, type: 'number' },
      { key: 'personality.adaptation_threshold', label: 'Adapt Threshold', value: 0.1, type: 'number' },
    ],
    'Proactive': [
      { key: 'proactive.enabled', label: 'Enabled', value: true, type: 'boolean' },
      { key: 'proactive.check_interval_ms', label: 'Check Interval (ms)', value: 30000, type: 'number' },
      { key: 'proactive.max_actions_per_session', label: 'Max Actions', value: 3, type: 'number' },
    ],
  }));

  const sections = ['LLM', 'Embedding', 'Memory', 'Personality', 'Proactive'];
  const currentSettings = settings[sections[selectedSection]] || [];

  useInput((input, key) => {
    if (key.escape) {
      onClose();
    } else if (key.leftArrow) {
      setSelectedSection(Math.max(0, selectedSection - 1));
      setSelectedItem(0);
    } else if (key.rightArrow) {
      setSelectedSection(Math.min(sections.length - 1, selectedSection + 1));
      setSelectedItem(0);
    } else if (key.upArrow) {
      setSelectedItem(Math.max(0, selectedItem - 1));
    } else if (key.downArrow) {
      setSelectedItem(Math.min(currentSettings.length - 1, selectedItem + 1));
    } else if (key.return) {
      const item = currentSettings[selectedItem];
      if (item.type === 'boolean') {
        setSettings(prev => ({
          ...prev,
          [sections[selectedSection]]: prev[sections[selectedSection]].map((s, i) =>
            i === selectedItem ? { ...s, value: !s.value } : s
          ),
        }));
      } else if (item.type === 'select' && item.options) {
        const currentIndex = item.options.indexOf(item.value as string);
        const nextIndex = (currentIndex + 1) % item.options.length;
        setSettings(prev => ({
          ...prev,
          [sections[selectedSection]]: prev[sections[selectedSection]].map((s, i) =>
            i === selectedItem ? { ...s, value: item.options![nextIndex] } : s
          ),
        }));
      }
    }
  });

  const formatValue = (item: SettingItem): string => {
    if (item.type === 'boolean') {
      return item.value ? '✓' : '✗';
    }
    return String(item.value);
  };

  return (
    <Box flexDirection="column" padding={1}>
      <Box justifyContent="space-between" marginBottom={1}>
        <Text bold color="cyan">⚙️ Settings</Text>
        <Text dimColor>[Esc to close]</Text>
      </Box>

      <Box marginBottom={1} gap={2}>
        {sections.map((section, index) => (
          <Text
            key={section}
            color={index === selectedSection ? 'cyan' : 'gray'}
            bold={index === selectedSection}
          >
            {section}
          </Text>
        ))}
      </Box>

      <Box flexDirection="column" borderStyle="single" borderColor="gray" padding={1}>
        {currentSettings.map((item, index) => (
          <Box
            key={item.key}
            paddingX={1}
            justifyContent="space-between"
          >
            <Text bold={index === selectedItem} inverse={index === selectedItem}>{item.label}:</Text>
            <Text
              color={
                item.type === 'boolean'
                  ? item.value ? 'green' : 'red'
                  : 'yellow'
              }
            >
              {formatValue(item)}
            </Text>
          </Box>
        ))}
      </Box>

      <Box marginTop={1}>
        <Text dimColor>
          ←→ Sections | ↑↓ Items | Enter: Toggle/Change | Esc: Close
        </Text>
      </Box>

      <Box marginTop={1} flexDirection="column">
        <Text dimColor color="gray">
          Note: Some changes require restart to take effect.
        </Text>
      </Box>
    </Box>
  );
};
