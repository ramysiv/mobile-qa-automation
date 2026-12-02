import { describe, expect, it } from 'vitest';
import {
  APP_ID,
  DEFAULT_ANDROID_DEVICE,
  DEFAULT_IOS_DEVICE,
  androidOptionsFromEnv,
  buildAndroidCapabilities,
  buildIosCapabilities,
  iosOptionsFromEnv,
} from '../../src/utils/capabilities';
import { config as androidConfig } from '../../config/wdio.android.conf';
import { config as iosConfig } from '../../config/wdio.ios.conf';
import { byAccessibilityId } from '../../src/utils/selectors';

describe('buildAndroidCapabilities', () => {
  it('targets UiAutomator2 with the app under test', () => {
    const caps = buildAndroidCapabilities();
    expect(caps).toMatchObject({
      platformName: 'Android',
      'appium:automationName': 'UiAutomator2',
      'appium:deviceName': DEFAULT_ANDROID_DEVICE,
      'appium:appPackage': APP_ID,
      'appium:appActivity': `${APP_ID}.MainActivity`,
      'appium:autoGrantPermissions': true,
    });
    expect(caps).not.toHaveProperty('appium:app');
    expect(caps).not.toHaveProperty('appium:platformVersion');
  });

  it('applies overrides and only sets optional keys when provided', () => {
    const caps = buildAndroidCapabilities({
      app: './apps/app.apk',
      deviceName: 'Pixel_8',
      platformVersion: '14',
      newCommandTimeout: 60,
    });
    expect(caps['appium:app']).toBe('./apps/app.apk');
    expect(caps['appium:deviceName']).toBe('Pixel_8');
    expect(caps['appium:platformVersion']).toBe('14');
    expect(caps['appium:newCommandTimeout']).toBe(60);
  });

  it('keeps fullReset and noReset consistent (Appium forbids both being true)', () => {
    expect(buildAndroidCapabilities({ fullReset: true })).toMatchObject({
      'appium:fullReset': true,
      'appium:noReset': false,
    });
    expect(buildAndroidCapabilities({ fullReset: false })).toMatchObject({
      'appium:fullReset': false,
      'appium:noReset': true,
    });
  });

  it('prefixes every vendor capability with appium:', () => {
    for (const key of Object.keys(buildAndroidCapabilities({ app: 'a', platformVersion: '14' }))) {
      expect(key === 'platformName' || key.startsWith('appium:')).toBe(true);
    }
  });
});

describe('buildIosCapabilities', () => {
  it('targets XCUITest with the bundle id', () => {
    expect(buildIosCapabilities()).toMatchObject({
      platformName: 'iOS',
      'appium:automationName': 'XCUITest',
      'appium:deviceName': DEFAULT_IOS_DEVICE,
      'appium:bundleId': APP_ID,
      'appium:autoAcceptAlerts': true,
      'appium:noReset': false,
    });
  });

  it('applies overrides', () => {
    const caps = buildIosCapabilities({
      app: './apps/MyDemoApp.app',
      deviceName: 'iPhone 15 Pro',
      platformVersion: '17.5',
      noReset: true,
    });
    expect(caps['appium:app']).toBe('./apps/MyDemoApp.app');
    expect(caps['appium:deviceName']).toBe('iPhone 15 Pro');
    expect(caps['appium:platformVersion']).toBe('17.5');
    expect(caps['appium:noReset']).toBe(true);
  });

  it('does not leak Android-only capabilities', () => {
    const keys = Object.keys(buildIosCapabilities());
    expect(keys).not.toContain('appium:appPackage');
    expect(keys).not.toContain('appium:appActivity');
  });
});

describe('environment mapping', () => {
  it('maps ANDROID_* variables and ignores empty values', () => {
    expect(
      androidOptionsFromEnv({
        ANDROID_APP: './a.apk',
        ANDROID_DEVICE_NAME: 'Pixel',
        ANDROID_PLATFORM_VERSION: '',
      }),
    ).toEqual({ app: './a.apk', deviceName: 'Pixel' });
  });

  it('maps IOS_* variables', () => {
    expect(
      iosOptionsFromEnv({
        IOS_APP: './a.app',
        IOS_DEVICE_NAME: 'iPhone 15',
        IOS_PLATFORM_VERSION: '17.5',
      }),
    ).toEqual({ app: './a.app', deviceName: 'iPhone 15', platformVersion: '17.5' });
  });
});

describe('WebdriverIO configs', () => {
  it('Android config runs mocha against the mobile specs with UiAutomator2', () => {
    expect(androidConfig.framework).toBe('mocha');
    expect(androidConfig.specs).toEqual(['../tests/mobile/**/*.spec.ts']);
    expect(androidConfig.capabilities).toEqual([
      expect.objectContaining({ platformName: 'Android', 'appium:automationName': 'UiAutomator2' }),
    ]);
  });

  it('iOS config runs mocha against the mobile specs with XCUITest', () => {
    expect(iosConfig.framework).toBe('mocha');
    expect(iosConfig.specs).toEqual(['../tests/mobile/**/*.spec.ts']);
    expect(iosConfig.capabilities).toEqual([
      expect.objectContaining({ platformName: 'iOS', 'appium:automationName': 'XCUITest' }),
    ]);
  });

  it('both configs start the Appium service', () => {
    for (const config of [androidConfig, iosConfig]) {
      expect(JSON.stringify(config.services)).toContain('appium');
    }
  });
});

describe('byAccessibilityId', () => {
  it('prefixes ids with ~', () => {
    expect(byAccessibilityId('Login button')).toBe('~Login button');
  });

  it('rejects empty ids', () => {
    expect(() => byAccessibilityId('  ')).toThrow(/must not be empty/);
  });
});
