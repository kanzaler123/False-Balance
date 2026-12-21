'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const CSV = require('./csv.js');
const Core = require('./core.js');

function example(name) {
  return readFileSync(join(__dirname, 'examples', name + '.csv'), 'utf8');
}

const awards = CSV.parse('awards', example('awards'));
const directory = CSV.parse('directory', example('directory'));
const approvals = CSV.parse('approvals', example('approvals'));

test('six rows and $500 mask two missing and two duplicated awards', () => {
  const report = Core.join(awards, directory);
  assert.equal(report.total, 50000);
  assert.equal(report.batchTotal, report.total);
  assert.deepEqual(report.rows, CSV.parse('batch', example('naive')));
  assert.equal(report.missing, 2);
  assert.equal(report.duplicated, 2);
  assert.equal(report.missingAmount, 13000);
  assert.equal(report.extraAmount, 13000);
  assert.deepEqual(report.items.map(item => item.delta), [-4000, 5500, 7500, -9000, 0, 0]);
  assert.deepEqual(report.items[1].matches.map(row => row.line), [2, 3]);
  assert.deepEqual(report.items[1].outputs.map(row => row.line), [2, 3]);
});

test('repair preserves the source, checks the exported bytes and traces approval references', () => {
  const report = Core.join(awards, directory);
  const before = JSON.stringify(report);
  const fixed = Core.repair(report, approvals);
  assert.deepEqual(fixed.rows, CSV.parse('batch', example('correct')));
  assert.equal(Core.verify(fixed, fixed.csv).ok, true);
  assert.equal(Core.verify(fixed, CSV.write('batch', [...fixed.rows].reverse())).ok, true);
  const audit = Core.audit(report, fixed);
  assert.equal(audit.verdict, 'PASS');
  assert.equal(audit.changes[0].approval.reference, 'OK-101');
  assert.equal(audit.changes[0].before.length, 0);
  assert.equal(audit.changes[0].after.payout_alias, 'elm');
  assert.equal(audit.changes[1].before.length, 2);
  assert.equal(JSON.stringify(report), before);
});

test('an absent, extra, duplicate, unreferenced or conflicting approval blocks export', () => {
  const report = Core.join(awards, directory);
  assert.throws(() => Core.repair(report, []), /W01/);
  assert.throws(() => Core.repair(report, approvals.slice(0, 3)), /W04/);
  assert.throws(() => Core.repair(report, [...approvals, approvals[1]]), /W02/);
  for (const change of [{winner_id: 'W05'}, {winner_id: 'W99'}, {reference: ''}, {approved_alias: 'elm'}]) {
    const altered = approvals.map(row => row.winner_id === 'W02' ? {...row, ...change} : row);
    assert.throws(() => Core.repair(report, altered), new RegExp(change.winner_id || 'W02'));
  }
});

test('one winner can earn multiple equal awards and identical directory rows still count twice', () => {
  const sameWinner = [awards[0], {...awards[0], award_id: 'A02', line: 3}];
  const single = {winner_id: 'W01', payout_alias: 'elm', line: 2};
  const report = Core.join(sameWinner, [single, {...single, line: 3}]);
  assert.equal(report.duplicated, 2);
  assert.equal(report.extraAmount, 8000);
  assert.throws(() => Core.repair(report, []), /W01/);
  const fixed = Core.repair(report, [approvals[0]]);
  assert.deepEqual(fixed.rows.map(row => row.award_id), ['A01', 'A02']);
  assert.equal(Core.repair(Core.join(sameWinner, [single]), []).csv, fixed.csv);
});

test('the two swapped destinations fail independently of row count and exact total', () => {
  const fixed = Core.repair(Core.join(awards, directory), approvals);
  const swapped = Core.swap(fixed);
  assert.deepEqual(CSV.parse('batch', swapped), CSV.parse('batch', example('swapped')));
  const review = Core.verify(fixed, swapped);
  assert.equal(review.ok, false);
  assert.equal(review.total, 50000);
  assert.deepEqual(review.issues.map(issue => issue.award_id), ['A05', 'A06']);
  assert.equal(Core.verify(fixed, fixed.csv).ok, true);
});

test('the reviewer identifies missing, unexpected, duplicate, wrong-winner and one-cent edits', () => {
  const fixed = Core.repair(Core.join(awards, directory), approvals);
  const rows = fixed.rows.slice(1).map(row => ({...row}));
  rows[0].award_id = 'unknown';
  rows[1].winner_id = 'wrong';
  rows[2].amount_usd--;
  rows.push(rows[4]);
  const result = Core.verify(fixed, CSV.write('batch', rows));
  assert.equal(result.ok, false);
  assert.deepEqual([...new Set(result.issues.map(issue => issue.award_id))].sort(),
    ['A01', 'A02', 'A03', 'A04', 'A06', 'unknown']);
  assert.equal(result.issues.find(issue => issue.award_id === 'A01').line, null);
  const penny = result.issues.find(issue => issue.award_id === 'A04');
  assert.match(penny.reason, /89\.99/);
  assert.match(penny.reason, /90\.00/);
});

test('sample experiments enumerate both spaces and can reproduce the initial accident', () => {
  const fixed = Core.repair(Core.join(awards, directory), approvals);
  const counts = Core.counts(awards);
  assert.deepEqual([counts.tested, counts.passed, counts.incorrect], [729, 7, 6]);
  assert.equal(new Set(counts.patterns.map(p => p.join(''))).size, 7);
  assert.ok(counts.patterns.some(p => p.join('') === '022011'));
  for (const pattern of counts.patterns) {
    const report = Core.join(awards, Core.simulate(fixed, pattern));
    assert.equal(report.rows.length, awards.length);
    assert.equal(report.batchTotal, report.total);
    assert.deepEqual(report.items.map(item => item.outputs.length), pattern);
  }
  const aliases = Core.permutations(fixed);
  assert.deepEqual([aliases.tested, aliases.passed, aliases.incorrect], [720, 720, 719]);
  assert.deepEqual(aliases.histogram, [1, 0, 15, 40, 135, 264, 265]);
  assert.equal(Core.verify(fixed, fixed.csv).ok, true);
});

test('join agrees with a nested-loop reference on 81 directories including repeat winners', () => {
  const prizes = [...awards.slice(0, 4), {...awards[4], winner_id: 'W02'}];
  for (let n = 0; n < 81; n++) {
    const entries = [];
    for (let i = 0; i < 4; i++) {
      const copies = Math.floor(n / 3 ** i) % 3;
      for (let j = 0; j < copies; j++) {
        entries.push({winner_id: prizes[i].winner_id, payout_alias: 'alias' + j, line: entries.length + 2});
      }
    }
    const expected = [];
    for (const award of prizes) {
      for (const entry of entries) {
        if (entry.winner_id === award.winner_id) {
          expected.push({...award, payout_alias: entry.payout_alias, line: expected.length + 2});
        }
      }
    }
    const report = Core.join(prizes, entries);
    assert.deepEqual(report.rows, expected);
    for (const {award, delta} of report.items) {
      const copies = expected.filter(row => row.award_id === award.award_id).length;
      assert.equal(delta, (copies - 1) * award.amount_usd);
    }
  }
});

test('a many-to-many expansion is rejected before materializing millions of output rows', () => {
  const prizes = Array.from({length: 5000}, (_, i) => ({...awards[1], award_id: 'P' + i, line: i + 2}));
  assert.throws(() => Core.join(prizes, Array(5000).fill(directory[0])), /20,?000/);
});
