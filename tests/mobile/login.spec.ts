import { expect } from '@wdio/globals';
import {
  DEMO_USERS,
  INVALID_CREDENTIALS_MESSAGE,
  LOCKED_OUT_MESSAGE,
  LoginScreen,
} from '../../src/screens/LoginScreen';
import { CatalogScreen } from '../../src/screens/CatalogScreen';

describe('Login', () => {
  const loginScreen = new LoginScreen();
  const catalogScreen = new CatalogScreen();

  beforeEach(async () => {
    await loginScreen.resetApp();
    await catalogScreen.waitForLoaded();
    await loginScreen.open();
  });

  it('logs in with the standard user and lands on the catalog', async () => {
    await loginScreen.login(DEMO_USERS.standard);

    await catalogScreen.waitForLoaded();
    expect(await catalogScreen.isLoaded()).toBe(true);
  });

  it('rejects the locked-out user with a clear message', async () => {
    await loginScreen.login(DEMO_USERS.lockedOut);

    expect(await loginScreen.errorMessage()).toBe(LOCKED_OUT_MESSAGE);
  });

  it('rejects unknown credentials', async () => {
    await loginScreen.login({ username: 'nobody@example.com', password: 'wrong-password' });

    expect(await loginScreen.errorMessage()).toBe(INVALID_CREDENTIALS_MESSAGE);
  });
});
