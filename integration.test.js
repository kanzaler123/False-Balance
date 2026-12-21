'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, readFileSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const CSV = require('./csv.js');
const Core = require('./core.js');

function example(name) {
  return readFileSync(join(__dirname, 'examples', name + '.csv'), 'utf8');
}

const sample = {
  awards: example('awards'),
  directory: example('directory'),
  approvals: example('approvals')
};

function repair({ awards, directory, approvals }) {
  const report = Core.join(CSV.parse('awards', awards), CSV.parse('directory', directory));
  return Core.repair(report, CSV.parse('approvals', approvals));
}

function checkCLI(t, sources, batch, expected, ...labels) {
  const folder = mkdtempSync(join(tmpdir(), 'false-balance-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const files = { ...sources, batch };
  const paths = ['awards', 'directory', 'approvals', 'batch'].map(name => {
    const path = join(folder, name + '.csv');
    writeFileSync(path, files[name]);
    return path;
  });
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const result = spawnSync(python, [join(__dirname, 'verify.py'), ...paths], { encoding: 'utf8' });
  assert.ifError(result.error);
  const message = result.stdout + result.stderr;
  assert.equal(result.status, expected, message);
  for (const label of labels) assert.ok(message.includes(label), message);
}

test('Python rebuilds the ledger and accepts the browser export in either row order', t => {
  const fixed = repair(sample);
  checkCLI(t, sample, fixed.csv, 0, 'PASS', '$500.00');
  checkCLI(t, sample, CSV.write('batch', [...fixed.rows].reverse()), 0);
  checkCLI(t, sample, example('naive'), 1, 'A01', 'A02', 'A03', 'A04');
});

test('Python confirms both additional repairs and locates the published amount difference', t => {
  const Cases = require('./cases.js');
  const data = require('./nea.js');
  const cup = Cases.championship();
  checkCLI(t, cup, repair(cup).csv, 0, '$2000.00');
  const grants = Cases.grants(data.release);
  const fixed = repair(grants);
  checkCLI(t, grants, fixed.csv, 0, '1288 rows', '$32223055.00');
  checkCLI(t, grants, Cases.revision(fixed, data.updated), 1, 'G0299', '$32213055.00', '1 differences');
});

test('Python detects a deletion, a duplicate, a penny edit and a destination swap', t => {
  const fixed = repair(sample);
  const rows = fixed.rows;
  checkCLI(t, sample, CSV.write('batch', rows.slice(1)), 1, 'A01');
  checkCLI(t, sample, CSV.write('batch', [...rows, rows[1]]), 1, 'A02');
  const edited = rows.map(row => row.award_id === 'A03' ? { ...row, amount_usd: row.amount_usd - 1 } : row);
  checkCLI(t, sample, CSV.write('batch', edited), 1, 'A03', '74.99');
  checkCLI(t, sample, Core.swap(fixed), 1, 'A05', 'A06', '$500.00');
});

test('both implementations preserve quoted Unicode aliases and leading zeros', t => {
  const sources = {
    awards: '\uFEFFwinner_id,award_id,amount_usd\r\n01,01,0.01\r\n01,1,0.01\r\n',
    directory: 'winner_id,payout_alias\r\n01,"雪, ""oak"" 👩\u200d💻"\r\n',
    approvals: 'winner_id,approved_alias,reference\n'
  };
  const fixed = repair(sources);
  checkCLI(t, sources, fixed.csv, 0, '$0.02');
  checkCLI(t, sources, fixed.csv.replace('01,01,', '01,1,'), 1, 'winner_id');
});

test('both readers reject invisible approvals, hidden formula prefixes and directional controls', t => {
  for (const [field, value] of [['OK-101', '\u200b'], ['elm', '\u200d'], ['elm', '\u2060=1'], ['elm', 'e\u202elm']]) {
    const sources = { ...sample, approvals: sample.approvals.replace(field, value) };
    assert.throws(() => repair(sources), /approvals.csv line 2/);
    checkCLI(t, sources, example('correct'), 2, 'approvals line 2');
  }
});

test('invalid approvals, malformed batches and excessive joins are input errors', t => {
  const batch = example('correct');
  for (const approvals of [
    sample.approvals.trimEnd() + '\nW02,oak-now,another\n',
    sample.approvals.replace('oak-now', 'unknown')
  ]) {
    const sources = { ...sample, approvals };
    assert.throws(() => repair(sources), /W02/);
    checkCLI(t, sources, batch, 2, 'W02');
  }
  const malformed = batch.replace('40.00', '40.001');
  assert.throws(() => Core.verify(repair(sample), malformed));
  checkCLI(t, sample, malformed, 2, 'line 2');
  const oversized = {
    awards: 'award_id,winner_id,amount_usd\n' + Array.from({ length: 201 }, (_, i) => i + ',W,1\n').join(''),
    directory: 'winner_id,payout_alias\n' + 'W,oak\n'.repeat(100),
    approvals: 'winner_id,approved_alias,reference\nW,oak,OK'
  };
  assert.throws(() => repair(oversized), /20,?000/);
  checkCLI(t, oversized, batch, 2, '20000');
});
