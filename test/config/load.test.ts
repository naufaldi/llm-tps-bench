import { describe, it, expect } from 'bun:test';
import { parseUserConfig, userConfigToPresets } from '../../src/config/parse-config';

describe('parseUserConfig', () => {
  it('parses providers block from yaml', () => {
    const raw = `
providers:
  custom-agent:
    adapter: acp
    displayName: Custom Agent
    command:
      - my-agent
      - acp
    defaultModel: default
    availableModels:
      - default
`;
    const config = parseUserConfig(raw);
    const presets = userConfigToPresets(config);
    expect(presets).toHaveLength(1);
    expect(presets[0]).toMatchObject({
      id: 'custom-agent',
      adapter: 'acp',
      command: ['my-agent', 'acp'],
      defaultModel: 'default',
    });
  });
});
