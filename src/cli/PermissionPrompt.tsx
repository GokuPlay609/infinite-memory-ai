import React, { useState, useEffect } from 'react';
import { Box, Text, useInput, useApp } from 'ink';
import type { PermissionRequest, PermissionResponse, PermissionLevel } from '../tools/types';

interface PermissionPromptProps {
  request: PermissionRequest;
  onRespond: (response: PermissionResponse) => void;
}

export const PermissionPrompt: React.FC<PermissionPromptProps> = ({ request, onRespond }) => {
  const { exit } = useApp();
  const [selected, setSelected] = useState(0);
  
  const levelColors: Record<PermissionLevel, string> = {
    safe: 'green',
    moderate: 'yellow',
    dangerous: 'red',
  };

  const levelEmojis: Record<PermissionLevel, string> = {
    safe: '🟢',
    moderate: '🟡',
    dangerous: '🔴',
  };

  const options = [
    { label: 'Deny', scope: 'once' as const, granted: false },
    { label: 'Allow once', scope: 'once' as const, granted: true },
    { label: 'Allow for session', scope: 'session' as const, granted: true },
  ];

  if (request.level === 'safe') {
    options.push({ label: 'Always allow (session)', scope: 'session' as const, granted: true });
  }

  useInput((input, key) => {
    if (key.upArrow) {
      setSelected(Math.max(0, selected - 1));
    } else if (key.downArrow) {
      setSelected(Math.min(options.length - 1, selected + 1));
    } else if (key.return || input === ' ') {
      const option = options[selected];
      onRespond({
        granted: option.granted,
        permissions: request.permissions,
        scope: option.scope,
      });
    } else if (key.escape || input === 'q') {
      onRespond({
        granted: false,
        permissions: request.permissions,
        scope: 'once',
      });
    } else if (input === 'a') {
      onRespond({
        granted: true,
        permissions: request.permissions,
        scope: 'session',
        rememberForSession: true,
      });
    } else if (input === 'd') {
      onRespond({
        granted: false,
        permissions: request.permissions,
        scope: 'once',
      });
    }
  });

  return (
    <Box flexDirection="column" borderStyle="double" borderColor={levelColors[request.level]} padding={1}>
      <Box marginBottom={1}>
        <Text bold color={levelColors[request.level]}>
          {levelEmojis[request.level]} Permission Request
        </Text>
      </Box>

      <Box marginBottom={1} flexDirection="column">
        <Text>
          <Text bold>Tool: </Text>
          <Text color="cyan">{request.tool}</Text>
        </Text>
        <Text>
          <Text bold>Level: </Text>
          <Text color={levelColors[request.level]}>{request.level}</Text>
        </Text>
        <Text>
          <Text bold>Permissions: </Text>
          <Text>{request.permissions.join(', ')}</Text>
        </Text>
        {request.resource && (
          <Text>
            <Text bold>Resource: </Text>
            <Text color="gray">{request.resource}</Text>
          </Text>
        )}
      </Box>

      <Box marginBottom={1}>
        <Text dimColor>{request.reason}</Text>
      </Box>

      <Box flexDirection="column" marginTop={1}>
        <Text bold underline>Options:</Text>
        {options.map((option, index) => (
          <Box key={index}>
            <Text color={selected === index ? 'cyan' : 'gray'}>
              {selected === index ? '► ' : '  '}
              {option.label}
            </Text>
          </Box>
        ))}
      </Box>

      <Box marginTop={1}>
        <Text dimColor>
          ↑↓ Navigate | Enter/Space Select | A Allow | D Deny | Esc Quit
        </Text>
      </Box>
    </Box>
  );
};

export function createPermissionPrompter(): (request: PermissionRequest) => Promise<PermissionResponse> {
  return (request: PermissionRequest): Promise<PermissionResponse> => {
    return new Promise((resolve) => {
      console.log('\n' + '═'.repeat(60));
      console.log(`🔒 Permission Request`);
      console.log('═'.repeat(60));
      console.log(`Tool: ${request.tool}`);
      console.log(`Level: ${request.level}`);
      console.log(`Permissions: ${request.permissions.join(', ')}`);
      if (request.resource) {
        console.log(`Resource: ${request.resource}`);
      }
      console.log(`Reason: ${request.reason}`);
      console.log('─'.repeat(60));
      console.log('Options:');
      console.log('  [y] Yes (once)');
      console.log('  [s] Yes (for this session)');
      console.log('  [n] No (deny)');
      console.log('  [a] Always allow for this resource (session)');
      console.log('─'.repeat(60));
      console.log('Waiting for input...');
      
      const stdin = process.stdin;
      const wasRaw = stdin.isRaw;
      
      if (stdin.isTTY) {
        stdin.setRawMode(true);
      }
      stdin.resume();
      stdin.setEncoding('utf8');

      const cleanup = () => {
        if (stdin.isTTY && wasRaw !== undefined) {
          stdin.setRawMode(wasRaw);
        }
        stdin.pause();
      };

      const handler = (key: string) => {
        cleanup();
        stdin.removeListener('data', handler);
        
        switch (key.toLowerCase()) {
          case 'y':
          case ' ':
            console.log('✓ Allowed (once)\n');
            resolve({ granted: true, permissions: request.permissions, scope: 'once' });
            break;
          case 's':
            console.log('✓ Allowed (session)\n');
            resolve({ granted: true, permissions: request.permissions, scope: 'session' });
            break;
          case 'a':
            console.log('✓ Always allowed (session)\n');
            resolve({ granted: true, permissions: request.permissions, scope: 'session', rememberForSession: true });
            break;
          case 'n':
          case 'q':
          case '\u001b':
            console.log('✗ Denied\n');
            resolve({ granted: false, permissions: request.permissions, scope: 'once' });
            break;
          default:
            console.log('Invalid key, denying...\n');
            resolve({ granted: false, permissions: request.permissions, scope: 'once' });
        }
      };

      stdin.on('data', handler);
    });
  };
}
