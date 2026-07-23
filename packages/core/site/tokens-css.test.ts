import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { injectTokensCss } from './tokens-css.ts';

describe('injectTokensCss', () => {
  it('prepends the generated token CSS ahead of the static structural rules', () => {
    const source = 'html { margin: 0; }\n';
    const tokensCss = ':root {\n  --color-bg: #ffffff;\n}\n';
    const result = injectTokensCss(source, tokensCss);
    assert.ok(result.startsWith(tokensCss));
    assert.ok(result.endsWith(source));
  });
});
