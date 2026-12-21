'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const CSV = require('./csv.js');
const Core = require('./core.js');
const Order = require('./order.js');

function example(kind) {
  return CSV.parse(kind, readFileSync(join(__dirname, 'examples', kind + '.csv'), 'utf8'));
}

const report = Core.join(example('awards'), example('directory'));
const fixed = Core.repair(report, example('approvals'));

test('swapping W02 changes only A02 under first match and leaves the approved export intact', () => {
  const snapshot = JSON.stringify({report, fixed});
  const result = Order.probe(report, fixed);
  assert.deepEqual(result.choices, ['W02', 'W03']);
  assert.equal(result.winner, 'W02');
  assert.deepEqual([result.before.line, result.after.line], [2, 3]);
  assert.equal(result.approved, 'oak-now');
  assert.deepEqual(result.affected, [report.awards[1]]);
  assert.equal(result.cents, 5500);
  const original = Core.verify(fixed, result.originalCsv);
  assert.ok(original.totalsMatch && original.awardsMatch);
  assert.deepEqual(original.issues.map(issue => issue.award_id), ['A02']);
  assert.equal(result.swappedCsv, fixed.csv);
  const reordered = Core.join(report.awards, CSV.parse('directory', result.directoryCsv));
  assert.equal(Core.repair(reordered, fixed.approvals).csv, fixed.csv);
  assert.ok(result.stable);
  assert.equal(JSON.stringify({report, fixed}), snapshot);
});

test('W03 starts with the approved alias and a swap leaves the independent W02 error in place', () => {
  const result = Order.probe(report, fixed, 'W03');
  assert.equal(result.before.payout_alias, result.approved);
  assert.equal(result.after.payout_alias, 'lime-old');
  assert.equal(result.cents, 7500);
  assert.deepEqual(Core.verify(fixed, result.swappedCsv).issues.map(i => i.award_id), ['A02', 'A03']);
  assert.ok(result.stable);
});

test('the approved choice wins over an earlier alternative for every award of one winner', () => {
  const awards = CSV.parse('awards', 'award_id,winner_id,amount_usd\nA,W,1.01\nB,V,2\nC,W,3.04');
  const directory = CSV.parse('directory', 'winner_id,payout_alias\nW,old\nV,b\nW,other\nW,"new, alias"');
  const source = Core.join(awards, directory);
  const approved = Core.repair(source, CSV.parse('approvals', 'winner_id,approved_alias,reference\nW,"new, alias",r'));
  const result = Order.probe(source, approved);
  assert.deepEqual(result.choices, ['W']);
  assert.deepEqual(result.affected.map(a => a.award_id), ['A', 'C']);
  assert.equal(result.cents, 405);
  assert.deepEqual([result.before.line, result.after.line], [2, 5]);
  assert.deepEqual(CSV.parse('directory', result.directoryCsv).map(r => r.payout_alias), ['new, alias', 'b', 'other', 'old']);
  assert.equal(result.swappedCsv, approved.csv);
  assert.equal(Order.probe(source, approved, 'V'), null);
});

test('identical entries and unrelated directory winners offer no distinct destination to swap', () => {
  const directory = CSV.parse('directory', 'winner_id,payout_alias\nW01,elm\nW01,elm\nX,a\nX,b');
  const source = Core.join(report.awards.slice(0, 1), directory);
  const approved = Core.repair(source, [fixed.approvals[0]]);
  assert.equal(Order.probe(source, approved), null);
});

test('all six-row directory orders preserve totals but only a quarter pass first match', () => {
  const snapshot = JSON.stringify(report.directory);
  assert.deepEqual(Order.census(report, fixed), {
    orders: 720, rows: 6, total_cents: 50000, totals_passed: 720, distinct_outputs: 4,
    first_passed: 180, first_failed: 540, wrong_histogram: {0: 180, 1: 360, 2: 180}, approved_passed: 720
  });
  assert.equal(JSON.stringify(report.directory), snapshot);
  assert.throws(() => Order.census({...report, awards: report.awards.slice(1)}, fixed), /six/);
  assert.throws(() => Order.census({...report, directory: report.directory.slice(1)}, fixed), /six/);
});

test('SQLite exports match JavaScript byte for byte and never overwrite a prior run', t => {
  const folder = mkdtempSync(join(tmpdir(), 'false-balance-order-'));
  t.after(() => rmSync(folder, {recursive: true, force: true}));
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const run = () => spawnSync(python, ['-B', join(__dirname, 'order_probe.py'), '--out', folder], {encoding: 'utf8'});
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const probe = Order.probe(report, fixed);
  for (const [name, expected] of Object.entries({
    'first.csv': probe.originalCsv,
    'first-swapped.csv': probe.swappedCsv,
    'directory-swapped.csv': probe.directoryCsv,
    'approved.csv': fixed.csv
  })) assert.equal(readFileSync(join(folder, name), 'utf8'), expected);
  assert.equal(run().status, 2);
});

test('exact order fractions agree with all 720 orders including repeated aliases and multi-award winners', () => {
  function check(source, approved, expected) {
    const result = Order.exposure(source, approved);
    assert.deepEqual(result, expected);
    const census = Order.census(source, approved);
    assert.equal(result.numerator * BigInt(census.orders), result.denominator * BigInt(census.first_passed));
    assert.equal(result.distinct, BigInt(census.distinct_outputs));
  }
  check(report, fixed, {numerator: 1n, denominator: 4n, distinct: 4n, winners: 2, awards: 2, cents: 13000});
  const awards = report.awards.map((row, i) => i === 1 ? {...row, winner_id: 'W01'} : row);
  const directory = CSV.parse('directory', 'winner_id,payout_alias\nW01,a\nW01,a\nW01,b\nW03,c\nW03,d\nX,e');
  const approvals = CSV.parse('approvals', 'winner_id,approved_alias,reference\nW01,a,1\nW03,c,2\nW04,f,3\nW05,g,4\nW06,h,5');
  const source = Core.join(awards, directory);
  check(source, Core.repair(source, approvals),
    {numerator: 1n, denominator: 3n, distinct: 4n, winners: 2, awards: 3, cents: 17000});
});

test('identical aliases, unrelated entries and unique matches cannot change the batch', () => {
  const stable = {numerator: 1n, denominator: 1n, distinct: 1n, winners: 0, awards: 0, cents: 0};
  const directory = fixed.rows.map(({winner_id, payout_alias}) => ({winner_id, payout_alias}));
  const clean = Core.join(report.awards, directory);
  assert.deepEqual(Order.exposure(clean, Core.repair(clean, [])), stable);
  const extra = [{winner_id: 'X', payout_alias: 'a'}, {winner_id: 'X', payout_alias: 'b'}];
  const repeated = Core.join(report.awards, [...directory, directory[0], ...extra]);
  assert.deepEqual(Order.exposure(repeated, Core.repair(repeated, [fixed.approvals[0]])), stable);
});

test('2,500 independent two-way choices remain exact without enumerating orders', () => {
  const awards = Array.from({length: 2500}, (_, i) => ({award_id: 'A' + i, winner_id: 'W' + i, amount_usd: 1}));
  const directory = awards.flatMap(({winner_id}) => ['a', 'b'].map(payout_alias => ({winner_id, payout_alias})));
  const approvals = awards.map(({winner_id}) => ({winner_id, approved_alias: 'a', reference: 'ok'}));
  const source = Core.join(awards, directory);
  assert.deepEqual(Order.exposure(source, Core.repair(source, approvals)), {
    numerator: 1n, denominator: 2n ** 2500n, distinct: 2n ** 2500n, winners: 2500, awards: 2500, cents: 2500
  });
});
