// @vitest-environment happy-dom
import { expect, it } from 'vitest';

it('provides a DOM when a file opts in', () => {
  document.body.innerHTML = '<div id="app"></div>';
  expect(document.querySelector('#app')).not.toBeNull();
});
