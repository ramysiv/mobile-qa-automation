import { sharedConfig } from './wdio.shared.conf';
import { androidOptionsFromEnv, buildAndroidCapabilities } from '../src/utils/capabilities';

export const config: WebdriverIO.Config = {
  ...sharedConfig,
  mochaOpts: { ...sharedConfig.mochaOpts },
  services: [...sharedConfig.services],
  reporters: [...sharedConfig.reporters],
  specs: [...sharedConfig.specs],
  capabilities: [buildAndroidCapabilities(androidOptionsFromEnv(process.env))],
};
