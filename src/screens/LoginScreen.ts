import { BaseScreen } from './BaseScreen';
import { byAccessibilityId } from '../utils/selectors';

export interface Credentials {
  username: string;
  password: string;
}

/** Public demo credentials documented on the app's login screen. */
export const DEMO_USERS = {
  standard: { username: 'bob@example.com', password: '10203040' },
  lockedOut: { username: 'alice@example.com', password: '10203040' },
} as const satisfies Record<string, Credentials>;

export const LOCKED_OUT_MESSAGE = 'Sorry, this user has been locked out.';
export const INVALID_CREDENTIALS_MESSAGE =
  'Provided credentials do not match any user in this service.';

export class LoginScreen extends BaseScreen {
  protected readonly rootSelector = byAccessibilityId('login screen');

  private readonly selectors = {
    // Android: header menu button. iOS: bottom tab bar.
    openMenuAndroid: byAccessibilityId('open menu'),
    openMenuIos: byAccessibilityId('tab bar option menu'),
    menuLogin: byAccessibilityId('menu item log in'),
    username: byAccessibilityId('Username input field'),
    password: byAccessibilityId('Password input field'),
    submit: byAccessibilityId('Login button'),
    genericError: byAccessibilityId('generic-error-message'),
  } as const;

  /** Navigate Menu -> Log In. */
  async open(): Promise<void> {
    await this.tap(this.isAndroid ? this.selectors.openMenuAndroid : this.selectors.openMenuIos);
    await this.tap(this.selectors.menuLogin);
    await this.waitForLoaded();
  }

  async login({ username, password }: Credentials): Promise<void> {
    await this.type(this.selectors.username, username);
    await this.type(this.selectors.password, password);
    await this.tap(this.selectors.submit);
  }

  /** Text of the generic error banner shown after a rejected login. */
  async errorMessage(): Promise<string> {
    return this.textOf(this.selectors.genericError);
  }
}
