import { $, expect } from '@wdio/globals';
import { CatalogScreen } from '../../src/screens/CatalogScreen';

describe('Catalog', () => {
  const catalogScreen = new CatalogScreen();

  beforeEach(async () => {
    await catalogScreen.resetApp();
    await catalogScreen.waitForLoaded();
  });

  it('lists the demo products', async () => {
    const names = await catalogScreen.productNames();

    expect(names).toContain('Sauce Labs Backpack');
    expect(names.length).toBeGreaterThan(1);
  });

  it('adds a product to the cart and updates the cart badge', async () => {
    expect(await catalogScreen.cartBadgeCount()).toBe(0);

    await catalogScreen.openProduct('Sauce Labs Backpack');
    await catalogScreen.addToCart();

    expect(await catalogScreen.cartBadgeCount()).toBe(1);
  });

  it('opens a product through a deep link', async () => {
    await catalogScreen.openRoute('product-details/1');

    await expect($('~product screen')).toBeDisplayed();
  });
});
