import test from 'node:test';
import assert from 'node:assert/strict';
import { ftIn, feet, mph, ft } from '../lib/units.js';

test('feet and inches', () => {
  assert.equal(ftIn(0.3048), '1 ft');
  assert.equal(ftIn(0.1778), '7 in');
  assert.equal(ftIn(3.76), '12 ft 4 in');
  assert.equal(ftIn(0.3048 * 2 - 0.001), '2 ft');   // rounds to the nearest inch, never "1 ft 12 in"
  assert.equal(feet(15.24), '50 ft');
});
test('miles per hour', () => { assert.equal(mph(4.4704), '10.0 mph'); assert.equal(mph(0), '0.0 mph'); });
test('feet to metres', () => assert.ok(Math.abs(ft(50) - 15.24) < 1e-9));
