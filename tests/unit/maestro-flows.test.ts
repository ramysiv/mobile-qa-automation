import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_ID } from '../../src/utils/capabilities';
import {
  collectRunFlowReferences,
  commandName,
  listYamlFiles,
  loadWorkspaceConfig,
  parseFlowFile,
  validateFlow,
  validateOwnEnvReferences,
  validateRunFlowReferences,
  walkCommands,
  type ParsedFlow,
} from '../../src/utils/maestro-validator';

const MAESTRO_DIR = resolve(__dirname, '../../maestro');
const CONFIG_FILE = join(MAESTRO_DIR, 'config.yaml');
const config = loadWorkspaceConfig(CONFIG_FILE);
const allowedTags = config.includeTags ?? [];

const flowFiles = listYamlFiles(join(MAESTRO_DIR, 'flows'));
const subflowFiles = listYamlFiles(join(MAESTRO_DIR, 'subflows'));

function commandNames(flow: ParsedFlow): Set<string> {
  return new Set([...walkCommands(flow.commands)].map((c) => c.name));
}

describe('maestro/config.yaml', () => {
  it('declares the smoke and regression tags', () => {
    expect(allowedTags).toEqual(expect.arrayContaining(['smoke', 'regression']));
  });

  it('only runs files from flows/ (subflows are reachable through runFlow only)', () => {
    expect(config.flows).toEqual(['flows/*']);
  });

  it('has flows on disk', () => {
    expect(flowFiles.length).toBeGreaterThanOrEqual(3);
  });
});

describe.each(flowFiles)('flow %s', (file) => {
  const flow = parseFlowFile(file);

  it('matches the schema (appId, name, known tags, known commands)', () => {
    expect(validateFlow(flow, { expectedAppId: APP_ID, allowedTags, kind: 'flow' })).toEqual([]);
  });

  it('resolves every runFlow reference with all variables provided', () => {
    expect(validateRunFlowReferences(flow)).toEqual([]);
  });

  it('declares every ${VARIABLE} it uses', () => {
    expect(validateOwnEnvReferences(flow, 'flow')).toEqual([]);
  });
});

describe.each(subflowFiles)('subflow %s', (file) => {
  const flow = parseFlowFile(file);

  it('matches the schema', () => {
    expect(validateFlow(flow, { expectedAppId: APP_ID, allowedTags, kind: 'subflow' })).toEqual([]);
  });

  it('resolves its own runFlow references', () => {
    expect(validateRunFlowReferences(flow)).toEqual([]);
  });
});

describe('required flows and commands', () => {
  const load = (name: string): ParsedFlow => parseFlowFile(join(MAESTRO_DIR, 'flows', name));

  it('login.yaml uses launchApp, tapOn, inputText and assertVisible', () => {
    const names = commandNames(load('login.yaml'));
    for (const required of ['launchApp', 'tapOn', 'inputText', 'assertVisible']) {
      expect(names, `login.yaml is missing ${required}`).toContain(required);
    }
  });

  it('checkout-smoke.yaml reuses subflows/login-standard.yaml via runFlow', () => {
    const flow = load('checkout-smoke.yaml');
    const targets = collectRunFlowReferences(flow.commands).map((ref) =>
      resolve(MAESTRO_DIR, 'flows', ref.path),
    );
    const subflow = resolve(MAESTRO_DIR, 'subflows', 'login-standard.yaml');
    expect(targets).toContain(subflow);
    expect(existsSync(subflow)).toBe(true);
  });

  it('checkout-smoke.yaml verifies the cart badge and the checkout screen', () => {
    const flow = load('checkout-smoke.yaml');
    const asserted = [...walkCommands(flow.commands)]
      .filter((c) => c.name === 'assertVisible')
      .map((c) => String(c.args));
    expect(asserted).toEqual(expect.arrayContaining(['1', 'Enter a shipping address']));
  });

  it('deep-link-navigation.yaml opens only the app scheme via openLink', () => {
    const flow = load('deep-link-navigation.yaml');
    const links = [...walkCommands(flow.commands)]
      .filter((c) => c.name === 'openLink')
      .map((c) => String(c.args));
    expect(links.length).toBeGreaterThanOrEqual(2);
    for (const link of links) expect(link).toMatch(/^mydemoapprn:\/\//);
  });

  it('smoke and regression tags are both in use', () => {
    const tags = flowFiles.flatMap((file) => {
      const header = parseFlowFile(file).header.tags;
      return Array.isArray(header) ? (header as string[]) : [];
    });
    expect(new Set(tags)).toEqual(new Set(['smoke', 'regression']));
  });
});

describe('validator negative cases (the checks actually catch mistakes)', () => {
  const base: ParsedFlow = {
    file: join(MAESTRO_DIR, 'flows', 'synthetic.yaml'),
    header: { appId: APP_ID, name: 'Synthetic', tags: ['smoke'] },
    commands: [{ tapOn: 'x' }],
  };
  const options = { expectedAppId: APP_ID, allowedTags, kind: 'flow' as const };

  it('rejects unknown commands', () => {
    const problems = validateFlow({ ...base, commands: [{ tapOnn: 'x' }] }, options);
    expect(problems.join('\n')).toContain('unknown Maestro command "tapOnn"');
  });

  it('rejects a wrong appId', () => {
    const problems = validateFlow(
      { ...base, header: { ...base.header, appId: 'com.other.app' } },
      options,
    );
    expect(problems.join('\n')).toContain('header.appId must be');
  });

  it('rejects unknown tags and missing tags', () => {
    expect(
      validateFlow({ ...base, header: { ...base.header, tags: ['nightly'] } }, options).join(),
    ).toContain('unknown tag');
    expect(
      validateFlow({ ...base, header: { appId: APP_ID, name: 'x' } }, options).join(),
    ).toContain('header.tags');
  });

  it('rejects an unsupported runFlow platform', () => {
    const commands = [{ runFlow: { when: { platform: 'Symbian' }, commands: [{ back: null }] } }];
    expect(validateFlow({ ...base, commands }, options).join()).toContain('Symbian');
  });

  it('detects a runFlow that points to a missing file', () => {
    const commands = [{ runFlow: '../subflows/does-not-exist.yaml' }];
    expect(validateRunFlowReferences({ ...base, commands }).join()).toContain('does not exist');
  });

  it('detects a subflow variable that the caller does not pass', () => {
    const commands = [{ runFlow: { file: '../subflows/tap-test-id.yaml' } }];
    expect(validateRunFlowReferences({ ...base, commands }).join()).toContain('${TEST_ID}');
  });

  it('commandName supports bare-string and object commands', () => {
    expect(commandName('back')).toBe('back');
    expect(commandName({ tapOn: 'x' })).toBe('tapOn');
    expect(() => commandName({ a: 1, b: 2 })).toThrow(/exactly one key/);
  });
});
