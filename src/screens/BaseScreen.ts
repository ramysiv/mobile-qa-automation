import { browser, $ } from '@wdio/globals';
import { APP_ID } from '../utils/capabilities';
import type { AccessibilityIdSelector } from '../utils/selectors';

export const DEFAULT_TIMEOUT_MS = 15_000;

/** Custom URL scheme registered by SauceLabs MyDemoApp (see upstream `src/navigation/Linking.ts`). */
export const DEEP_LINK_SCHEME = 'mydemoapprn://';

/**
 * Base class for every screen object.
 * Holds the cross-platform interaction primitives; concrete screens only declare *what* they
 * contain (typed selectors) and *what a user can do* (intent-revealing methods).
 */
export abstract class BaseScreen {
  /** Accessibility id of an element that proves the screen is visible. */
  protected abstract readonly rootSelector: AccessibilityIdSelector;

  protected get isAndroid(): boolean {
    return browser.isAndroid;
  }

  protected element(selector: AccessibilityIdSelector): ReturnType<typeof $> {
    return $(selector);
  }

  protected async tap(selector: AccessibilityIdSelector): Promise<void> {
    const el = this.element(selector);
    await el.waitForDisplayed({ timeout: DEFAULT_TIMEOUT_MS });
    await el.click();
  }

  protected async type(selector: AccessibilityIdSelector, value: string): Promise<void> {
    const el = this.element(selector);
    await el.waitForDisplayed({ timeout: DEFAULT_TIMEOUT_MS });
    await el.setValue(value);
  }

  protected async textOf(selector: AccessibilityIdSelector): Promise<string> {
    const el = this.element(selector);
    await el.waitForDisplayed({ timeout: DEFAULT_TIMEOUT_MS });
    return el.getText();
  }

  protected async isVisible(selector: AccessibilityIdSelector): Promise<boolean> {
    return this.element(selector).isDisplayed();
  }

  /** Resolves once the screen root is displayed; throws with a clear message otherwise. */
  async waitForLoaded(timeout: number = DEFAULT_TIMEOUT_MS): Promise<void> {
    await this.element(this.rootSelector).waitForDisplayed({
      timeout,
      timeoutMsg: `${this.constructor.name} did not load within ${timeout}ms`,
    });
  }

  async isLoaded(): Promise<boolean> {
    return this.isVisible(this.rootSelector);
  }

  /** Open an in-app route through the custom URL scheme, e.g. `openRoute('store-overview')`. */
  async openRoute(route: string): Promise<void> {
    await this.openDeepLink(`${DEEP_LINK_SCHEME}${route.replace(/^\/+/, '')}`);
  }

  /** Cross-platform deep link using Appium's `mobile: deepLink` (Android + XCUITest). */
  async openDeepLink(url: string): Promise<void> {
    await browser.execute(
      'mobile: deepLink',
      this.isAndroid ? { url, package: APP_ID } : { url, bundleId: APP_ID },
    );
  }

  /** Restart the app from a clean state without reinstalling it. */
  async resetApp(): Promise<void> {
    if (this.isAndroid) {
      await browser.execute('mobile: terminateApp', { appId: APP_ID });
      await browser.execute('mobile: clearApp', { appId: APP_ID });
    } else {
      await browser.execute('mobile: terminateApp', { bundleId: APP_ID });
    }
    await browser.execute(
      'mobile: activateApp',
      this.isAndroid ? { appId: APP_ID } : { bundleId: APP_ID },
    );
  }
}
