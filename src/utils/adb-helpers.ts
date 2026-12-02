/**
 * ADB helpers for Android QA / debugging.
 *
 * Design: every operation has a *pure command builder* (returns the argv for `adb`) and a thin
 * executor that runs it through an injectable runner. Builders are unit-tested offline; the
 * executor is what the Appium specs call against a real emulator/device.
 *
 * Mirrors a real debugging workflow: filtered logcat, resetting app state, firing deep links,
 * toggling network conditions and enabling Firebase Analytics DebugView.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type LogcatPriority = 'V' | 'D' | 'I' | 'W' | 'E' | 'F' | 'S';

const PRIORITY_ORDER: readonly LogcatPriority[] = ['V', 'D', 'I', 'W', 'E', 'F', 'S'];

/** Argument vector for the `adb` binary (never a shell string, so no injection / quoting issues). */
export type AdbArgs = readonly string[];

export interface AdbTarget {
  /** Device serial (`adb devices`). Omit when exactly one device/emulator is attached. */
  serial?: string | undefined;
}

export interface LogcatOptions extends AdbTarget {
  /** Only these tags are shown (everything else silenced). */
  tags?: readonly string[];
  /** Minimum priority applied to the listed tags (default `V`) or to `*` when no tags are given. */
  minPriority?: LogcatPriority;
  /** Dump the buffer and exit (`-d`) instead of streaming. */
  dump?: boolean;
  /** Restrict to a process id (`--pid`). */
  pid?: number;
  /** Output format, `threadtime` by default (parsable by {@link parseLogcatLine}). */
  format?: 'threadtime' | 'brief' | 'time' | 'long';
}

/** Common Firebase Analytics logcat tags (events are logged under `FA` / `FA-SVC`). */
export const FIREBASE_ANALYTICS_TAGS = ['FA', 'FA-SVC'] as const;

function withSerial(target: AdbTarget, args: readonly string[]): AdbArgs {
  return target.serial ? ['-s', target.serial, ...args] : args;
}

function assertPackageName(packageName: string): void {
  if (!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(packageName)) {
    throw new Error(`Invalid Android package name: "${packageName}"`);
  }
}

/** `adb [-s serial] logcat -v threadtime [-d] [--pid=N] -s TAG:P ...` */
export function buildLogcatArgs(options: LogcatOptions = {}): AdbArgs {
  const priority = options.minPriority ?? 'V';
  const args: string[] = ['logcat', '-v', options.format ?? 'threadtime'];
  if (options.dump) args.push('-d');
  if (options.pid !== undefined) {
    if (!Number.isInteger(options.pid) || options.pid <= 0) {
      throw new Error(`Invalid pid: ${options.pid}`);
    }
    args.push(`--pid=${options.pid}`);
  }
  if (options.tags && options.tags.length > 0) {
    // `*:S` silences everything not explicitly listed.
    args.push(...options.tags.map((tag) => `${tag}:${priority}`), '*:S');
  } else if (priority !== 'V') {
    args.push(`*:${priority}`);
  }
  return withSerial(options, args);
}

/** `adb logcat -c` - clear the log buffers before a test run. */
export function buildLogcatClearArgs(target: AdbTarget = {}): AdbArgs {
  return withSerial(target, ['logcat', '-c']);
}

/** `adb shell pm clear <package>` - wipe app data (reset to first-launch state). */
export function buildClearAppDataArgs(packageName: string, target: AdbTarget = {}): AdbArgs {
  assertPackageName(packageName);
  return withSerial(target, ['shell', 'pm', 'clear', packageName]);
}

/** `adb shell am force-stop <package>` */
export function buildForceStopArgs(packageName: string, target: AdbTarget = {}): AdbArgs {
  assertPackageName(packageName);
  return withSerial(target, ['shell', 'am', 'force-stop', packageName]);
}

/** `adb shell monkey -p <package> -c android.intent.category.LAUNCHER 1` - launch without knowing the activity. */
export function buildLaunchAppArgs(packageName: string, target: AdbTarget = {}): AdbArgs {
  assertPackageName(packageName);
  return withSerial(target, [
    'shell',
    'monkey',
    '-p',
    packageName,
    '-c',
    'android.intent.category.LAUNCHER',
    '1',
  ]);
}

/**
 * `adb shell am start -W -a android.intent.action.VIEW -d <url> [package]`
 * `-W` waits for the launch to complete. Passing the package pins the intent to the app under test
 * (avoids the "Open with" chooser).
 */
export function buildDeepLinkArgs(
  url: string,
  packageName?: string,
  target: AdbTarget = {},
): AdbArgs {
  if (!/^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(url)) {
    throw new Error(`Invalid deep link URL: "${url}"`);
  }
  if (packageName) assertPackageName(packageName);
  return withSerial(target, [
    'shell',
    'am',
    'start',
    '-W',
    '-a',
    'android.intent.action.VIEW',
    '-d',
    url,
    ...(packageName ? [packageName] : []),
  ]);
}

export interface NetworkConditions {
  wifi?: boolean;
  mobileData?: boolean;
  airplaneMode?: boolean;
}

/**
 * Translate desired network conditions into a sequence of ADB commands.
 * - Wi-Fi / data: `adb shell svc wifi|data enable|disable`
 * - Airplane mode: `adb shell cmd connectivity airplane-mode enable|disable` (Android 11+)
 */
export function buildNetworkConditionArgs(
  conditions: NetworkConditions,
  target: AdbTarget = {},
): AdbArgs[] {
  const commands: AdbArgs[] = [];
  const toggle = (value: boolean): 'enable' | 'disable' => (value ? 'enable' : 'disable');
  if (conditions.airplaneMode !== undefined) {
    commands.push(
      withSerial(target, [
        'shell',
        'cmd',
        'connectivity',
        'airplane-mode',
        toggle(conditions.airplaneMode),
      ]),
    );
  }
  if (conditions.wifi !== undefined) {
    commands.push(withSerial(target, ['shell', 'svc', 'wifi', toggle(conditions.wifi)]));
  }
  if (conditions.mobileData !== undefined) {
    commands.push(withSerial(target, ['shell', 'svc', 'data', toggle(conditions.mobileData)]));
  }
  if (commands.length === 0) {
    throw new Error('At least one network condition (wifi, mobileData, airplaneMode) is required');
  }
  return commands;
}

/**
 * Firebase Analytics DebugView: events from the given app show up live in the Firebase console.
 * `adb shell setprop debug.firebase.analytics.app <package>` (enable) / `.none.` (disable).
 */
export function buildFirebaseDebugViewArgs(
  packageName: string,
  enabled: boolean,
  target: AdbTarget = {},
): AdbArgs {
  assertPackageName(packageName);
  return withSerial(target, [
    'shell',
    'setprop',
    'debug.firebase.analytics.app',
    enabled ? packageName : '.none.',
  ]);
}

export interface LogcatEntry {
  timestamp: string;
  pid: number;
  tid: number;
  priority: LogcatPriority;
  tag: string;
  message: string;
}

const THREADTIME_REGEX =
  /^(\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d{3})\s+(\d+)\s+(\d+)\s+([VDIWEFS])\s+(.+?)\s*:\s(.*)$/;

/** Parse one `logcat -v threadtime` line, or return `undefined` for headers/continuations. */
export function parseLogcatLine(line: string): LogcatEntry | undefined {
  const match = THREADTIME_REGEX.exec(line);
  if (!match) return undefined;
  const [, timestamp, pid, tid, priority, tag, message] = match;
  if (!timestamp || !pid || !tid || !priority || !tag || message === undefined) return undefined;
  return {
    timestamp,
    pid: Number(pid),
    tid: Number(tid),
    priority: priority as LogcatPriority,
    tag,
    message,
  };
}

export interface LogFilter {
  tags?: readonly string[];
  minPriority?: LogcatPriority;
  /** Case-insensitive substring or RegExp that the message must match. */
  contains?: string | RegExp;
}

/** Filter parsed logcat output in-process (e.g. assert that a Firebase event or crash was logged). */
export function filterLogcat(output: string, filter: LogFilter = {}): LogcatEntry[] {
  const minIndex = PRIORITY_ORDER.indexOf(filter.minPriority ?? 'V');
  return output
    .split(/\r?\n/)
    .map(parseLogcatLine)
    .filter((entry): entry is LogcatEntry => entry !== undefined)
    .filter((entry) => PRIORITY_ORDER.indexOf(entry.priority) >= minIndex)
    .filter((entry) => !filter.tags || filter.tags.includes(entry.tag))
    .filter((entry) => {
      if (filter.contains === undefined) return true;
      return typeof filter.contains === 'string'
        ? entry.message.toLowerCase().includes(filter.contains.toLowerCase())
        : filter.contains.test(entry.message);
    });
}

/** Runs `adb <args>` and resolves with stdout. Injectable for tests. */
export type AdbRunner = (args: AdbArgs) => Promise<string>;

export const defaultAdbRunner: AdbRunner = async (args) => {
  const { stdout } = await execFileAsync('adb', [...args], { maxBuffer: 16 * 1024 * 1024 });
  return stdout;
};

/** Small facade used by specs. All methods run against one device (`serial`) and one app package. */
export class AdbClient {
  constructor(
    private readonly packageName: string,
    private readonly target: AdbTarget = {},
    private readonly run: AdbRunner = defaultAdbRunner,
  ) {
    assertPackageName(packageName);
  }

  /** Clear logcat, so later assertions only see logs from the current scenario. */
  async clearLogs(): Promise<void> {
    await this.run(buildLogcatClearArgs(this.target));
  }

  /** Dump + filter the current logcat buffer. */
  async readLogs(filter: LogFilter = {}): Promise<LogcatEntry[]> {
    const options: LogcatOptions = { ...this.target, dump: true };
    const stdout = await this.run(buildLogcatArgs(options));
    return filterLogcat(stdout, filter);
  }

  /** Force-stop and wipe app data, then relaunch: a deterministic "fresh install" state. */
  async resetAppState(): Promise<void> {
    await this.run(buildForceStopArgs(this.packageName, this.target));
    await this.run(buildClearAppDataArgs(this.packageName, this.target));
    await this.run(buildLaunchAppArgs(this.packageName, this.target));
  }

  async openDeepLink(url: string): Promise<void> {
    await this.run(buildDeepLinkArgs(url, this.packageName, this.target));
  }

  async setNetwork(conditions: NetworkConditions): Promise<void> {
    for (const args of buildNetworkConditionArgs(conditions, this.target)) {
      await this.run(args);
    }
  }

  /** Go fully offline (airplane mode on) or restore connectivity (Wi-Fi + data on). */
  async setOffline(offline: boolean): Promise<void> {
    await this.setNetwork(
      offline ? { airplaneMode: true } : { airplaneMode: false, wifi: true, mobileData: true },
    );
  }

  async enableFirebaseDebugView(enabled = true): Promise<void> {
    await this.run(buildFirebaseDebugViewArgs(this.packageName, enabled, this.target));
  }
}
