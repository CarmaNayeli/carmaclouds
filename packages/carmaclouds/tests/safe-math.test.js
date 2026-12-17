import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateArithmetic, simplifyBetweenDice } from '../src/common/safe-math.js';

test('arithmetic is worked out with the usual precedence', () => {
  assert.equal(evaluateArithmetic('2+3*4'), 14);
  assert.equal(evaluateArithmetic('(2+3)*4'), 20);
  assert.equal(evaluateArithmetic('-3 + 10 / 4'), -0.5);
  assert.equal(evaluateArithmetic('Math.floor(7/2)'), 3);
  assert.equal(evaluateArithmetic('max(1, min(5, 3)) + ceil(0.2)'), 4);
});

test('anything that is not arithmetic gives null', () => {
  for (const text of ['', '+', '2*', 'alert(1)', 'constructor', '1;2', '(1', '1)', 'Math.random()', '1/0']) {
    assert.equal(evaluateArithmetic(text), null, text);
  }
});

test('pieces between dice keep the operators that join them', () => {
  assert.equal(simplifyBetweenDice('+5'), '+5');
  assert.equal(simplifyBetweenDice('+2*3'), '+6');
  assert.equal(simplifyBetweenDice('4-1+'), '3+');
  assert.equal(simplifyBetweenDice(''), '');
  assert.equal(simplifyBetweenDice(' + '), ' + ');
  assert.equal(simplifyBetweenDice('+ strengthMod'), '+ strengthMod');
});
