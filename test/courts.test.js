import test from 'node:test';
import assert from 'node:assert/strict';
import { COURTS, defaultCourt, cleanCourt, courtOf } from '../sims/common/courts.js';

test('each game has its first court as the default and a turf court beside it', () => {
  assert.equal(defaultCourt('bocce'), 'shell'); assert.equal(defaultCourt('croquet'), 'yard');
  for (const g of ['bocce', 'croquet']) {
    assert.ok(COURTS[g].some(c => c.id === 'turf'));
    assert.equal(new Set(COURTS[g].map(c => c.id)).size, COURTS[g].length, 'ids are unique');
    for (const c of COURTS[g]) for (const k of ['name', 'surface', 'pace', 'blurb']) assert.ok(typeof c[k] === 'string' && c[k].length > 2, `${g}/${c.id}.${k}`);
  }
});
test('an unknown court falls back to the default', () => {
  assert.equal(cleanCourt('bocce', 'turf'), 'turf'); assert.equal(cleanCourt('bocce', 'yard'), 'shell');
  assert.equal(cleanCourt('croquet', undefined), 'yard'); assert.equal(courtOf('croquet', 'nope').id, 'yard');
});
