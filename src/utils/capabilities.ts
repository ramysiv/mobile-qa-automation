/**
 * Pure builders for Appium 2 capabilities (W3C, `appium:` vendor prefix).
 * Keeping them free of side effects makes them trivially unit-testable without a device.
 */

export const APP_ID = 'com.saucelabs.mydemoapp.rn';

export interface AndroidCapabilityOptions {
  /** Path to the .apk. Optional when the app is already installed (`appPackage` is used instead). */
  app?: string;
  deviceName?: string;
  platformVersion?: string;
  /** Wipe app data between sessions. Defaults to true for deterministic tests. */
  fullReset?: boolean;
  newCommandTimeout?: number;
}

export interface IosCapabilityOptions {
  /** Path to the Simulator .app bundle. Optional when the app is already installed (`bundleId` is used). */
  app?: string;
  deviceName?: string;
  platformVersion?: string;
  noReset?: boolean;
  newCommandTimeout?: number;
}

export interface AndroidCapabilities {
  platformName: 'Android';
  'appium:automationName': 'UiAutomator2';
  'appium:deviceName': string;
  'appium:platformVersion'?: string;
  'appium:app'?: string;
  'appium:appPackage': string;
  'appium:appActivity': string;
  'appium:autoGrantPermissions': boolean;
  'appium:fullReset': boolean;
  'appium:noReset': boolean;
  'appium:newCommandTimeout': number;
}

export interface IosCapabilities {
  platformName: 'iOS';
  'appium:automationName': 'XCUITest';
  'appium:deviceName': string;
  'appium:platformVersion'?: string;
  'appium:app'?: string;
  'appium:bundleId': string;
  'appium:autoAcceptAlerts': boolean;
  'appium:noReset': boolean;
  'appium:newCommandTimeout': number;
}

export const DEFAULT_ANDROID_DEVICE = 'Pixel_7_API_34';
export const DEFAULT_IOS_DEVICE = 'iPhone 15';
export const DEFAULT_NEW_COMMAND_TIMEOUT_SECONDS = 240;

export function buildAndroidCapabilities(
  options: AndroidCapabilityOptions = {},
): AndroidCapabilities {
  const fullReset = options.fullReset ?? true;
  return {
    platformName: 'Android',
    'appium:automationName': 'UiAutomator2',
    'appium:deviceName': options.deviceName ?? DEFAULT_ANDROID_DEVICE,
    ...(options.platformVersion ? { 'appium:platformVersion': options.platformVersion } : {}),
    ...(options.app ? { 'appium:app': options.app } : {}),
    'appium:appPackage': APP_ID,
    'appium:appActivity': `${APP_ID}.MainActivity`,
    'appium:autoGrantPermissions': true,
    'appium:fullReset': fullReset,
    // Appium requires noReset=false when fullReset=true.
    'appium:noReset': !fullReset,
    'appium:newCommandTimeout': options.newCommandTimeout ?? DEFAULT_NEW_COMMAND_TIMEOUT_SECONDS,
  };
}

export function buildIosCapabilities(options: IosCapabilityOptions = {}): IosCapabilities {
  return {
    platformName: 'iOS',
    'appium:automationName': 'XCUITest',
    'appium:deviceName': options.deviceName ?? DEFAULT_IOS_DEVICE,
    ...(options.platformVersion ? { 'appium:platformVersion': options.platformVersion } : {}),
    ...(options.app ? { 'appium:app': options.app } : {}),
    'appium:bundleId': APP_ID,
    'appium:autoAcceptAlerts': true,
    'appium:noReset': options.noReset ?? false,
    'appium:newCommandTimeout': options.newCommandTimeout ?? DEFAULT_NEW_COMMAND_TIMEOUT_SECONDS,
  };
}

type Env = Readonly<Record<string, string | undefined>>;

/** Read non-empty env values (`ANDROID_*`) into typed options. */
export function androidOptionsFromEnv(env: Env): AndroidCapabilityOptions {
  const options: AndroidCapabilityOptions = {};
  if (env['ANDROID_APP']) options.app = env['ANDROID_APP'];
  if (env['ANDROID_DEVICE_NAME']) options.deviceName = env['ANDROID_DEVICE_NAME'];
  if (env['ANDROID_PLATFORM_VERSION']) options.platformVersion = env['ANDROID_PLATFORM_VERSION'];
  return options;
}

/** Read non-empty env values (`IOS_*`) into typed options. */
export function iosOptionsFromEnv(env: Env): IosCapabilityOptions {
  const options: IosCapabilityOptions = {};
  if (env['IOS_APP']) options.app = env['IOS_APP'];
  if (env['IOS_DEVICE_NAME']) options.deviceName = env['IOS_DEVICE_NAME'];
  if (env['IOS_PLATFORM_VERSION']) options.platformVersion = env['IOS_PLATFORM_VERSION'];
  return options;
}
