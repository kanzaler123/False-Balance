'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const CSV = require('./csv.js');
const Core = require('./core.js');
const Order = require('./order.js');
const python = process.platform === 'win32' ? 'python' : 'python3';

function example(kind, file = kind) {
  return CSV.parse(kind, readFileSync(join(__dirname, 'examples', file + '.csv'), 'utf8'));
}

const awards = example('awards');
const correct = example('batch', 'correct');
const report = Core.join(awards, example('directory'));
const fixed = Core.repair(report, example('approvals'));
assert.deepEqual(CSV.parse('batch', fixed.csv), correct, 'Repair differs from examples/correct.csv');
assert.equal(correct.length, 6);
const sum = rows => rows.reduce((n, row) => n + row.amount_usd, 0);
const target = sum(correct);

function* orders(rows) {
  if (!rows.length) yield [];
  for (const [i, row] of rows.entries()) {
    const rest = rows.filter((_, j) => j !== i);
    for (const tail of orders(rest)) yield [row, ...tail];
  }
}

function* matches() {
  for (let n = 0; n < 3 ** correct.length; n++) {
    const pattern = correct.map((_, i) => Math.floor(n / 3 ** i) % 3);
    const directory = Core.simulate(fixed, pattern);
    const bad = correct.filter((_, i) => pattern[i] !== 1);
    yield {rows: Core.join(awards, directory).rows, bad};
  }
}

function* destinations() {
  for (const order of orders(correct)) {
    const rows = correct.map((row, i) => ({...row, payout_alias: order[i].payout_alias}));
    yield {rows, bad: correct.filter((row, i) => row.payout_alias !== order[i].payout_alias)};
  }
}

function* rowOrders() {
  for (const rows of orders(correct)) yield {rows, bad: []};
}

const groups = [
  ['Directory matches', matches(), [729, 7, 1, 1, 1]],
  ['Destinations', destinations(), [720, 720, 720, 1, 1]],
  ['Row order', rowOrders(), [720, 720, 720, 720, 720]]
];

function run(name, candidates) {
  const files = new Set();
  const ids = [];
  let totals = 0, awardsPass = 0, jsPass = 0;
  for (const {rows, bad} of candidates) {
    const csv = CSV.write('batch', rows);
    assert.ok(!files.has(csv), name + ' repeated a candidate');
    files.add(csv);
    if (!rows.length) {
      assert.throws(() => Core.verify(fixed, csv), /Missing data/);
      ids.push(null);
      continue;
    }
    const review = Core.verify(fixed, csv);
    const actual = [...new Set(review.issues.map(issue => issue.award_id))].sort();
    assert.deepEqual(actual, bad.map(row => row.award_id).sort(), name + ' JS case ' + files.size);
    assert.equal(review.ok, !bad.length);
    ids.push(actual);
    if (review.ok) jsPass++;
    if (review.rows.length !== correct.length || sum(review.rows) !== target) continue;
    totals++;
    const byId = new Map(review.rows.map(row => [row.award_id, row]));
    if (correct.every(({award_id, winner_id, amount_usd}) => {
      const row = byId.get(award_id);
      return row?.winner_id === winner_id && row.amount_usd === amount_usd;
    })) awardsPass++;
  }

  const args = ['-B', join(__dirname, 'check_experiments.py')];
  const input = JSON.stringify([...files]);
  const verdicts = JSON.parse(execFileSync(python, args, {input, encoding: 'utf8'}));
  assert.equal(verdicts.length, ids.length);
  ids.forEach((issues, i) => assert.deepEqual(verdicts[i], issues, name + ' Python case ' + (i + 1)));
  const pyPass = verdicts.filter(issues => issues?.length === 0).length;
  return [files.size, totals, awardsPass, jsPass, pyPass];
}

console.log('Experiment          Cases    Totals    Awards    Full JS    Full Python');
let tested = 0;
for (const [name, candidates, expected] of groups) {
  const counts = run(name, candidates);
  assert.deepEqual(counts, expected, name);
  tested += counts[0];
  console.log(name.padEnd(18) + counts.map((n, i) => String(n).padStart([7, 10, 10, 11, 15][i])).join(''));
}
console.log('Totals = count and sum. Awards adds one row per award, correct winner and amount.');
console.log('Full adds destination. Both verifiers reject the header-only batch.');
console.log('PASS: all ' + tested + ' verdicts and affected award IDs agree.');

const {cases, witness, ...sql} = JSON.parse(execFileSync(python,
  ['-B', join(__dirname, 'order_probe.py'), '--json'], {encoding: 'utf8'}));
const stats = Order.census(report, fixed, (directory, first, approved) => {
  const key = directory.map(row => row.line).join(',');
  const aliases = [first, approved].map(batch => batch.map(row => row.payout_alias));
  assert.deepEqual(aliases, cases[key], 'SQLite and JS disagree for directory lines ' + key);
  delete cases[key];
});
assert.deepEqual(cases, {});
assert.deepEqual(stats, sql);
assert.equal(stats.orders, 720);
assert.equal(stats.first_failed, 540);
assert.equal(stats.approved_passed, stats.orders);
console.log('Directory orders | JS and SQLite agree on every destination for both policies.');
console.log(`First match: ${stats.first_failed}/${stats.orders} fail. Approval: ${stats.approved_passed}/${stats.orders} pass.`);
console.log(`${witness.award_id} changes from ${witness.first} to ${witness.first_swapped} when only directory line order changes.`);
