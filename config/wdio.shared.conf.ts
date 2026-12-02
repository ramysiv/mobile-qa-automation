import type { Options } from '@wdio/types';

/**
 * Settings shared by Android and iOS runs. Platform files only add `capabilities`
 * (and platform-specific Appium args), so the two layers can never drift apart.
 */
export const sharedConfig = {
  runner: 'local',
  specs: ['../tests/mobile/**/*.spec.ts'],
  maxInstances: 1,
  logLevel: 'info',
  waitforTimeout: 15_000,
  connectionRetryTimeout: 120_000,
  connectionRetryCount: 2,
  framework: 'mocha',
  reporters: ['spec'],
  mochaOpts: {
    ui: 'bdd',
    timeout: 180_000,
  },
  services: [
    [
      'appium',
      {
        command: 'appium',
        args: { relaxedSecurity: true, log: './logs/appium.log' },
      },
    ],
  ],
} as const satisfies Partial<Options.Testrunner>;
