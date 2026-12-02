import { describe, expect, it, vi } from 'vitest';
import {
  AdbClient,
  FIREBASE_ANALYTICS_TAGS,
  buildClearAppDataArgs,
  buildDeepLinkArgs,
  buildFirebaseDebugViewArgs,
  buildForceStopArgs,
  buildLaunchAppArgs,
  buildLogcatArgs,
  buildLogcatClearArgs,
  buildNetworkConditionArgs,
  filterLogcat,
  parseLogcatLine,
  type AdbArgs,
} from '../../src/utils/adb-helpers';

const PKG = 'com.saucelabs.mydemoapp.rn';

describe('buildLogcatArgs', () => {
  it('defaults to a threadtime stream', () => {
    expect(buildLogcatArgs()).toEqual(['logcat', '-v', 'threadtime']);
  });

  it('filters by tag and silences everything else', () => {
    expect(
      buildLogcatArgs({ tags: ['ReactNativeJS', 'AndroidRuntime'], minPriority: 'W' }),
    ).toEqual(['logcat', '-v', 'threadtime', 'ReactNativeJS:W', 'AndroidRuntime:W', '*:S']);
  });

  it('supports Firebase Analytics tags, dump mode, pid and serial', () => {
    expect(
      buildLogcatArgs({
        serial: 'emulator-5554',
        tags: FIREBASE_ANALYTICS_TAGS,
        dump: true,
        pid: 4242,
      }),
    ).toEqual([
      '-s',
      'emulator-5554',
      'logcat',
      '-v',
      'threadtime',
      '-d',
      '--pid=4242',
      'FA:V',
      'FA-SVC:V',
      '*:S',
    ]);
  });

  it('applies a global minimum priority when no tags are given', () => {
    expect(buildLogcatArgs({ minPriority: 'E' })).toEqual(['logcat', '-v', 'threadtime', '*:E']);
  });

  it('rejects invalid pids', () => {
    expect(() => buildLogcatArgs({ pid: -1 })).toThrow(/Invalid pid/);
    expect(() => buildLogcatArgs({ pid: 1.5 })).toThrow(/Invalid pid/);
  });

  it('builds the buffer clear command', () => {
    expect(buildLogcatClearArgs()).toEqual(['logcat', '-c']);
    expect(buildLogcatClearArgs({ serial: 'abc' })).toEqual(['-s', 'abc', 'logcat', '-c']);
  });
});

describe('app state commands', () => {
  it('clears app data', () => {
    expect(buildClearAppDataArgs(PKG)).toEqual(['shell', 'pm', 'clear', PKG]);
  });

  it('force-stops the app', () => {
    expect(buildForceStopArgs(PKG, { serial: 'emulator-5554' })).toEqual([
      '-s',
      'emulator-5554',
      'shell',
      'am',
      'force-stop',
      PKG,
    ]);
  });

  it('launches the app through the LAUNCHER category', () => {
    expect(buildLaunchAppArgs(PKG)).toEqual([
      'shell',
      'monkey',
      '-p',
      PKG,
      '-c',
      'android.intent.category.LAUNCHER',
      '1',
    ]);
  });

  it('rejects package names that are not valid (no shell injection through args)', () => {
    expect(() => buildClearAppDataArgs('bad; rm -rf /')).toThrow(/Invalid Android package name/);
    expect(() => buildForceStopArgs('nodots')).toThrow(/Invalid Android package name/);
  });
});

describe('buildDeepLinkArgs', () => {
  it('fires a VIEW intent pinned to the package', () => {
    expect(buildDeepLinkArgs('mydemoapprn://store-overview', PKG)).toEqual([
      'shell',
      'am',
      'start',
      '-W',
      '-a',
      'android.intent.action.VIEW',
      '-d',
      'mydemoapprn://store-overview',
      PKG,
    ]);
  });

  it('omits the package when not provided', () => {
    expect(buildDeepLinkArgs('https://example.com/a?b=1')).not.toContain(PKG);
  });

  it('rejects malformed URLs', () => {
    expect(() => buildDeepLinkArgs('not a url')).toThrow(/Invalid deep link URL/);
  });
});

describe('buildNetworkConditionArgs', () => {
  it('toggles airplane mode', () => {
    expect(buildNetworkConditionArgs({ airplaneMode: true })).toEqual([
      ['shell', 'cmd', 'connectivity', 'airplane-mode', 'enable'],
    ]);
  });

  it('toggles wifi and mobile data independently, in a stable order', () => {
    expect(buildNetworkConditionArgs({ mobileData: false, wifi: false }, { serial: 'x' })).toEqual([
      ['-s', 'x', 'shell', 'svc', 'wifi', 'disable'],
      ['-s', 'x', 'shell', 'svc', 'data', 'disable'],
    ]);
  });

  it('requires at least one condition', () => {
    expect(() => buildNetworkConditionArgs({})).toThrow(/At least one network condition/);
  });
});

describe('buildFirebaseDebugViewArgs', () => {
  it('enables DebugView for the package', () => {
    expect(buildFirebaseDebugViewArgs(PKG, true)).toEqual([
      'shell',
      'setprop',
      'debug.firebase.analytics.app',
      PKG,
    ]);
  });

  it('disables DebugView with .none.', () => {
    expect(buildFirebaseDebugViewArgs(PKG, false).at(-1)).toBe('.none.');
  });
});

const SAMPLE_LOG = [
  '--------- beginning of main',
  '12-01 21:30:01.123  4242  4242 I FA      : Logging event (FE): login, Bundle[{method=password}]',
  '12-01 21:30:01.456  4242  4300 D ReactNativeJS: Running "MyDemoApp"',
  '12-01 21:30:02.789  4242  4242 E AndroidRuntime: FATAL EXCEPTION: main',
  '12-01 21:30:03.000  4242  4242 W FA-SVC  : Unexpected event',
  '    at com.example.Foo.bar(Foo.java:10)',
].join('\n');

describe('parseLogcatLine / filterLogcat', () => {
  it('parses threadtime lines', () => {
    expect(parseLogcatLine(SAMPLE_LOG.split('\n')[1] ?? '')).toEqual({
      timestamp: '12-01 21:30:01.123',
      pid: 4242,
      tid: 4242,
      priority: 'I',
      tag: 'FA',
      message: 'Logging event (FE): login, Bundle[{method=password}]',
    });
  });

  it('ignores headers and stack-trace continuation lines', () => {
    expect(parseLogcatLine('--------- beginning of main')).toBeUndefined();
    expect(parseLogcatLine('    at com.example.Foo.bar(Foo.java:10)')).toBeUndefined();
  });

  it('filters by tag', () => {
    const entries = filterLogcat(SAMPLE_LOG, { tags: FIREBASE_ANALYTICS_TAGS });
    expect(entries.map((e) => e.tag)).toEqual(['FA', 'FA-SVC']);
  });

  it('filters by minimum priority', () => {
    const entries = filterLogcat(SAMPLE_LOG, { minPriority: 'W' });
    expect(entries.map((e) => e.priority)).toEqual(['E', 'W']);
  });

  it('filters by message substring (case-insensitive) and RegExp', () => {
    expect(filterLogcat(SAMPLE_LOG, { contains: 'logging EVENT' })).toHaveLength(1);
    expect(filterLogcat(SAMPLE_LOG, { contains: /FATAL EXCEPTION/ })).toHaveLength(1);
  });
});

describe('AdbClient', () => {
  function createClient(output = ''): { client: AdbClient; calls: AdbArgs[] } {
    const calls: AdbArgs[] = [];
    const run = vi.fn(async (args: AdbArgs) => {
      calls.push(args);
      return output;
    });
    return { client: new AdbClient(PKG, { serial: 'emulator-5554' }, run), calls };
  }

  it('resets app state: force-stop -> pm clear -> launch', async () => {
    const { client, calls } = createClient();
    await client.resetAppState();
    expect(calls.map((c) => c.slice(2, 5).join(' '))).toEqual([
      'shell am force-stop',
      'shell pm clear',
      'shell monkey -p',
    ]);
  });

  it('opens deep links pinned to the app package', async () => {
    const { client, calls } = createClient();
    await client.openDeepLink('mydemoapprn://login');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('mydemoapprn://login');
    expect(calls[0]?.at(-1)).toBe(PKG);
  });

  it('goes offline with airplane mode and restores connectivity', async () => {
    const { client, calls } = createClient();
    await client.setOffline(true);
    expect(calls.at(-1)).toEqual([
      '-s',
      'emulator-5554',
      'shell',
      'cmd',
      'connectivity',
      'airplane-mode',
      'enable',
    ]);

    calls.length = 0;
    await client.setOffline(false);
    expect(calls.map((c) => c.slice(-2).join(' '))).toEqual([
      'airplane-mode disable',
      'wifi enable',
      'data enable',
    ]);
  });

  it('reads and filters logs from a dump', async () => {
    const { client, calls } = createClient(SAMPLE_LOG);
    const entries = await client.readLogs({ tags: ['AndroidRuntime'] });
    expect(entries).toHaveLength(1);
    expect(calls[0]).toContain('-d');
  });

  it('enables Firebase DebugView', async () => {
    const { client, calls } = createClient();
    await client.enableFirebaseDebugView();
    expect(calls[0]?.at(-1)).toBe(PKG);
  });

  it('rejects an invalid package name at construction', () => {
    expect(() => new AdbClient('oops')).toThrow(/Invalid Android package name/);
  });
});
