'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Cases = require('./cases.js');
const Core = require('./core.js');
const CSV = require('./csv.js');

function trace(inputs) {
  const report = Core.join(CSV.parse('awards', inputs.awards), CSV.parse('directory', inputs.directory));
  assert.equal(report.total, report.batchTotal);
  assert.equal(report.rows.length, report.awards.length);
  const fixed = Core.repair(report, CSV.parse('approvals', inputs.approvals));
  assert.ok(Core.verify(fixed, fixed.csv).ok);
  assert.ok(!Core.verify(fixed, CSV.write('batch', report.rows)).ok);
  return {report, fixed};
}

test('the fictional champion keeps both legitimate awards while the other winners are repaired', () => {
  const { report, fixed } = trace(Cases.championship());
  assert.equal(report.total, 200000);
  assert.equal(report.missingAmount, 30000);
  assert.equal(fixed.rows.length, 5);
  assert.deepEqual(fixed.rows.filter(r => r.winner_id === 'Team-C').map(r => r.amount_usd), [30000, 80000]);
});

test('two public amount snapshots differ at one position and both match the published category counts', () => {
  const data = require('./nea.js');
  const list = snapshots => snapshots.flatMap(section => section.amounts);
  const release = list(data.release), updated = list(data.updated);
  assert.equal(release.length, 1288);
  assert.equal(updated.length, 1288);
  assert.equal(release.reduce((a, b) => a + b), 32223055);
  assert.equal(updated.reduce((a, b) => a + b), 32213055);
  for (const [i, section] of data.release.entries()) {
    assert.equal(section.category, data.updated[i].category);
    assert.equal(section.amounts.length, data.updated[i].amounts.length);
  }
  const {report, fixed} = trace(Cases.grants(data.release));
  assert.equal(report.missing, 2);
  assert.equal(report.duplicated, 2);
  const compared = Core.verify(fixed, Cases.revision(fixed, data.updated));
  assert.deepEqual(compared.issues.map(r => r.award_id), ['G0299']);
  assert.ok(!compared.totalsMatch && !compared.awardsMatch && compared.aliasesMatch && !compared.ok);
  assert.equal(Core.verify(fixed, fixed.csv).ok, true);
});

test('increasingly strict checks distinguish a duplicate, a swap and a harmless reorder', () => {
  const {report, fixed} = trace(Cases.championship());
  function checks(text) {
    const result = Core.verify(fixed, text);
    return [result.totalsMatch, result.awardsMatch, result.aliasesMatch];
  }
  assert.deepEqual(checks(CSV.write('batch', report.rows)), [true, false, false]);
  assert.deepEqual(checks(Core.swap(fixed, 'Sprint', 'Precision')), [true, true, false]);
  assert.deepEqual(checks(CSV.write('batch', [...fixed.rows].reverse())), [true, true, true]);
  assert.throws(() => Core.swap(fixed, 'Overall', 'Endurance'), /different destinations/);
});

test('a counterexample keeps every award for the same winner together', () => {
  function find(values) {
    return Cases.find(values.map(([winner_id, dollars], index) => ({
      award_id: 'A' + index, winner_id, amount_usd: dollars * 100
    })));
  }
  const proof = find([['x', 40], ['x', 20], ['y', 55], ['z', 5]]);
  assert.deepEqual(proof.missing.map(w => w.id), ['x']);
  assert.equal(proof.duplicated.length, 2);
  assert.equal(proof.cents, 6000);
  assert.equal(find([['x', 40], ['x', 20], ['y', 60]]).cents, null);
  assert.equal(find([['x', 15], ['y', 15]]).cents, 1500);
  assert.equal(find([['x', 3], ['y', 7], ['z', 9]]).cents, null);
  const four = find([['a', 40], ['b', 55], ['c', 75], ['d', 90]]);
  assert.equal(four.cents, 13000);
  assert.deepEqual(four.missing.map(w => w.id).sort(), ['a', 'd']);
});

test('counterexample search reports its bound and never mutates the original report', () => {
  const awards = Array.from({length: 5000}, (_, i) =>
    ({award_id: 'P' + i, winner_id: 'W' + i, amount_usd: i + 1}));
  const before = JSON.stringify(awards);
  const proof = Cases.find(awards);
  assert.ok(proof.scanned < awards.length);
  const inputs = Cases.inject(awards, proof);
  const { report } = trace(inputs);
  assert.equal(report.missingAmount, proof.cents);
  assert.equal(JSON.stringify(awards), before);
});
