import { $$ } from '@wdio/globals';
import { BaseScreen } from './BaseScreen';
import { byAccessibilityId } from '../utils/selectors';

export class CatalogScreen extends BaseScreen {
  protected readonly rootSelector = byAccessibilityId('products screen');

  private readonly selectors = {
    productLabel: byAccessibilityId('store item text'),
    productScreen: byAccessibilityId('product screen'),
    addToCart: byAccessibilityId('Add To Cart button'),
    // Android: header cart button. iOS: cart tab (its accessibilityLabel is the item count).
    cartAndroid: byAccessibilityId('cart badge'),
    cartIos: byAccessibilityId('tab bar option cart'),
  } as const;

  /** Names of the products currently rendered in the catalog list. */
  async productNames(): Promise<string[]> {
    await this.waitForLoaded();
    const labels = await $$(this.selectors.productLabel);
    const names: string[] = [];
    for (const label of labels) {
      names.push(await label.getText());
    }
    return names;
  }

  /** Open a product's details page by its visible name, e.g. `Sauce Labs Backpack`. */
  async openProduct(name: string): Promise<void> {
    await this.waitForLoaded();
    const labels = await $$(this.selectors.productLabel);
    for (const label of labels) {
      if ((await label.getText()) === name) {
        await label.click();
        await this.element(this.selectors.productScreen).waitForDisplayed();
        return;
      }
    }
    throw new Error(`Product "${name}" was not found in the catalog`);
  }

  async addToCart(): Promise<void> {
    await this.tap(this.selectors.addToCart);
  }

  /** Number of items shown on the cart badge (0 when the badge is hidden). */
  async cartBadgeCount(): Promise<number> {
    if (this.isAndroid) {
      // The badge `Text` is a child of the (non-accessible) cart button.
      const badge = this.element(this.selectors.cartAndroid).$('android.widget.TextView');
      return (await badge.isExisting()) ? Number(await badge.getText()) : 0;
    }
    const tab = this.element(this.selectors.cartIos);
    return Number(await tab.getAttribute('label')) || 0;
  }
}
