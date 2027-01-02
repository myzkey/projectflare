/**
 * For an assertion that nothing happens: gives React, the editor and pending promises `ms` to do what they should
 * not, before the test checks that they did not. A test that waits for something to happen uses `waitFor`.
 */
export const settle = (ms = 20) => new Promise<void>((resolve) => setTimeout(resolve, ms));
