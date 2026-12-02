/**
 * Offline validator for Maestro flows.
 *
 * Maestro has no "lint" command, so a typo in a command name or a broken `runFlow` path is only
 * discovered when a flow runs on a device. This module parses the YAML and checks the structural
 * rules this repo relies on, so CI catches them in milliseconds without an emulator.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parse, parseAllDocuments } from 'yaml';

export interface MaestroHeader {
  appId?: unknown;
  name?: unknown;
  tags?: unknown;
  env?: unknown;
  [key: string]: unknown;
}

/** A Maestro command is either a bare string (`back`) or a single-key object (`tapOn: ...`). */
export type MaestroCommand = string | Record<string, unknown>;

export interface ParsedFlow {
  file: string;
  header: MaestroHeader;
  commands: MaestroCommand[];
}

export interface MaestroWorkspaceConfig {
  flows?: string[];
  includeTags?: string[];
  excludeTags?: string[];
  [key: string]: unknown;
}

/** Commands supported by Maestro 1.x/2.x that this repo accepts. Unknown names fail validation. */
export const KNOWN_COMMANDS: ReadonlySet<string> = new Set([
  'addMedia',
  'assertNoDefectsWithAI',
  'assertNotVisible',
  'assertTrue',
  'assertVisible',
  'assertWithAI',
  'back',
  'clearKeychain',
  'clearState',
  'copyTextFrom',
  'doubleTapOn',
  'eraseText',
  'evalScript',
  'extendedWaitUntil',
  'hideKeyboard',
  'inputRandomCityName',
  'inputRandomEmail',
  'inputRandomNumber',
  'inputRandomPersonName',
  'inputRandomText',
  'inputText',
  'killApp',
  'launchApp',
  'longPressOn',
  'openLink',
  'pasteText',
  'pressKey',
  'repeat',
  'retry',
  'runFlow',
  'runScript',
  'scroll',
  'scrollUntilVisible',
  'setAirplaneMode',
  'setLocation',
  'setOrientation',
  'startRecording',
  'stopApp',
  'stopRecording',
  'swipe',
  'takeScreenshot',
  'tapOn',
  'toggleAirplaneMode',
  'travel',
  'waitForAnimationToEnd',
]);

export const SUPPORTED_PLATFORMS: ReadonlySet<string> = new Set(['Android', 'iOS', 'Web']);

const APP_ID_REGEX = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;
const ENV_REFERENCE_REGEX = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `tapOn`, `runFlow`, ... for either command shape. */
export function commandName(command: MaestroCommand): string {
  if (typeof command === 'string') return command;
  const keys = Object.keys(command);
  if (keys.length !== 1 || keys[0] === undefined) {
    throw new Error(`A Maestro command must have exactly one key, got: ${JSON.stringify(keys)}`);
  }
  return keys[0];
}

export function commandArgs(command: MaestroCommand): unknown {
  return typeof command === 'string' ? undefined : command[commandName(command)];
}

/** Parse a flow file (`header --- commands`). Throws with the file name on malformed YAML. */
export function parseFlowFile(file: string): ParsedFlow {
  const source = readFileSync(file, 'utf8');
  const documents = parseAllDocuments(source);
  for (const doc of documents) {
    if (doc.errors.length > 0) {
      throw new Error(`${file}: invalid YAML - ${doc.errors.map((e) => e.message).join('; ')}`);
    }
  }
  if (documents.length !== 2) {
    throw new Error(
      `${file}: expected a header and a command list separated by '---' (found ${documents.length} YAML documents)`,
    );
  }
  const header: unknown = documents[0]?.toJS();
  const commands: unknown = documents[1]?.toJS();
  if (!isRecord(header)) throw new Error(`${file}: the header document must be a mapping`);
  if (!Array.isArray(commands)) throw new Error(`${file}: the command section must be a list`);
  return { file, header, commands: commands as MaestroCommand[] };
}

export function loadWorkspaceConfig(file: string): MaestroWorkspaceConfig {
  const config: unknown = parse(readFileSync(file, 'utf8'));
  if (!isRecord(config)) throw new Error(`${file}: config must be a mapping`);
  return config as MaestroWorkspaceConfig;
}

export interface WalkedCommand {
  name: string;
  args: unknown;
}

/** Depth-first walk over every command, descending into `runFlow`/`repeat`/`retry` inline blocks. */
export function* walkCommands(commands: readonly MaestroCommand[]): Generator<WalkedCommand> {
  for (const command of commands) {
    const name = commandName(command);
    const args = commandArgs(command);
    yield { name, args };
    if (isRecord(args) && Array.isArray(args['commands'])) {
      yield* walkCommands(args['commands'] as MaestroCommand[]);
    }
  }
}

export interface RunFlowReference {
  /** Path as written in the flow. */
  path: string;
  /** Env keys passed by the caller. */
  envKeys: string[];
}

/** Every `runFlow` that points at a file (string form or `{ file }` form). */
export function collectRunFlowReferences(commands: readonly MaestroCommand[]): RunFlowReference[] {
  const references: RunFlowReference[] = [];
  for (const { name, args } of walkCommands(commands)) {
    if (name !== 'runFlow') continue;
    if (typeof args === 'string') {
      references.push({ path: args, envKeys: [] });
    } else if (isRecord(args) && typeof args['file'] === 'string') {
      const env = isRecord(args['env']) ? Object.keys(args['env']) : [];
      references.push({ path: args['file'], envKeys: env });
    }
  }
  return references;
}

/** Names used as `${NAME}` anywhere in the commands. */
export function collectEnvReferences(commands: readonly MaestroCommand[]): Set<string> {
  const names = new Set<string>();
  for (const match of JSON.stringify(commands).matchAll(ENV_REFERENCE_REGEX)) {
    if (match[1]) names.add(match[1]);
  }
  return names;
}

export function listYamlFiles(directory: string): string[] {
  return readdirSync(directory)
    .filter((file) => /\.ya?ml$/.test(file))
    .sort()
    .map((file) => join(directory, file));
}

export interface ValidateFlowOptions {
  expectedAppId: string;
  /** Tags allowed by `maestro/config.yaml`. Top-level flows must declare at least one. */
  allowedTags: readonly string[];
  /** Top-level flows need a name + tags; subflows don't. */
  kind: 'flow' | 'subflow';
}

/** Returns a list of human-readable problems (empty list = valid). */
export function validateFlow(flow: ParsedFlow, options: ValidateFlowOptions): string[] {
  const problems: string[] = [];
  const at = (message: string): void => void problems.push(`${flow.file}: ${message}`);

  if (typeof flow.header.appId !== 'string' || !APP_ID_REGEX.test(flow.header.appId)) {
    at(`header.appId must be a valid app id, got ${JSON.stringify(flow.header.appId)}`);
  } else if (flow.header.appId !== options.expectedAppId) {
    at(`header.appId must be "${options.expectedAppId}", got "${flow.header.appId}"`);
  }

  if (options.kind === 'flow') {
    if (typeof flow.header.name !== 'string' || flow.header.name.trim() === '') {
      at('header.name is required for top-level flows');
    }
    const tags = flow.header.tags;
    if (!Array.isArray(tags) || tags.length === 0) {
      at('header.tags must be a non-empty list');
    } else {
      for (const tag of tags) {
        if (typeof tag !== 'string' || !options.allowedTags.includes(tag)) {
          at(`unknown tag ${JSON.stringify(tag)} (allowed: ${options.allowedTags.join(', ')})`);
        }
      }
    }
  }

  if (flow.commands.length === 0) at('the flow has no commands');

  for (const command of flow.commands) {
    let name: string;
    try {
      name = commandName(command);
    } catch (error) {
      at((error as Error).message);
      continue;
    }
    if (!KNOWN_COMMANDS.has(name)) at(`unknown Maestro command "${name}"`);
  }

  for (const { name, args } of walkCommands(flow.commands.filter(isValidCommand))) {
    if (!KNOWN_COMMANDS.has(name)) {
      at(`unknown Maestro command "${name}" (nested)`);
    }
    if (name === 'runFlow' && isRecord(args)) {
      const when = args['when'];
      if (
        isRecord(when) &&
        typeof when['platform'] === 'string' &&
        !SUPPORTED_PLATFORMS.has(when['platform'])
      ) {
        at(
          `runFlow.when.platform "${when['platform']}" is not one of ${[...SUPPORTED_PLATFORMS].join(', ')}`,
        );
      }
      if (typeof args['file'] !== 'string' && !Array.isArray(args['commands'])) {
        at('runFlow needs either `file` or inline `commands`');
      }
    }
  }
  return problems;
}

function isValidCommand(command: MaestroCommand): boolean {
  try {
    commandName(command);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve every `runFlow` file reference relative to the calling flow, verify the file exists,
 * that the callee gets every `${VAR}` it needs, and that there are no circular references.
 */
export function validateRunFlowReferences(
  flow: ParsedFlow,
  seen: readonly string[] = [],
): string[] {
  const problems: string[] = [];
  const self = resolve(flow.file);
  if (seen.includes(self)) {
    return [`${flow.file}: circular runFlow reference (${[...seen, self].join(' -> ')})`];
  }
  for (const reference of collectRunFlowReferences(flow.commands)) {
    const target = resolve(dirname(flow.file), reference.path);
    if (!existsSync(target)) {
      problems.push(`${flow.file}: runFlow target "${reference.path}" does not exist`);
      continue;
    }
    const callee = parseFlowFile(target);
    const declared = isRecord(callee.header.env) ? Object.keys(callee.header.env) : [];
    const provided = new Set([...declared, ...reference.envKeys]);
    for (const variable of collectEnvReferences(callee.commands)) {
      if (!provided.has(variable)) {
        problems.push(
          `${flow.file}: runFlow "${reference.path}" uses \${${variable}} but the caller does not pass it`,
        );
      }
    }
    problems.push(...validateRunFlowReferences(callee, [...seen, self]));
  }
  return problems;
}

/** Flow-level variables (`${X}`) must be declared in the header `env` of the same flow. */
export function validateOwnEnvReferences(flow: ParsedFlow, kind: 'flow' | 'subflow'): string[] {
  // Subflows receive variables from their caller; that is checked by `validateRunFlowReferences`.
  if (kind === 'subflow') return [];
  const declared = new Set(isRecord(flow.header.env) ? Object.keys(flow.header.env) : []);
  return [...collectEnvReferences(flow.commands)]
    .filter((name) => !declared.has(name))
    .map((name) => `${flow.file}: uses \${${name}} but it is not declared in header.env`);
}
