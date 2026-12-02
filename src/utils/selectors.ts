/**
 * Typed selector helpers.
 *
 * SauceLabs MyDemoApp exposes its test ids as:
 *  - Android: `accessibilityLabel` -> content-desc
 *  - iOS:     `testID`             -> accessibilityIdentifier
 * Appium's accessibility-id strategy (`~id`) resolves both, so one selector works on both platforms.
 */
export type AccessibilityIdSelector = `~${string}`;

/** Build a cross-platform accessibility-id selector, e.g. `byAccessibilityId('Login button')` -> `~Login button`. */
export function byAccessibilityId(id: string): AccessibilityIdSelector {
  const trimmed = id.trim();
  if (trimmed.length === 0) {
    throw new Error('Accessibility id must not be empty');
  }
  return `~${trimmed}`;
}

/** Android-only UiAutomator selector for an element with the given content description. */
export function byAndroidDescription(description: string): string {
  return `android=new UiSelector().description("${description.replace(/"/g, '\\"')}")`;
}
