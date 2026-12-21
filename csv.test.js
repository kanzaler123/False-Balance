const test = require('node:test');
const assert = require('node:assert/strict');
const CSV = require('./csv.js');

const awards = 'award_id,winner_id,amount_usd\n';
const directory = 'winner_id,payout_alias\n';
const approvals = 'winner_id,approved_alias,reference\n';
const batch = 'award_id,winner_id,amount_usd,payout_alias\n';

test('BOM, reordered columns, CRLF, commas and doubled quotes round-trip', () => {
  const input = '\uFEFF"amount_usd",winner_id,payout_alias,award_id\r\n' +
    '0004.5,001,"oak, ""main""",01\r\n0,002,雪,1';
  const rows = CSV.parse('batch', input);
  assert.deepEqual(rows, [
    { award_id: '01', winner_id: '001', amount_usd: 450, payout_alias: 'oak, "main"', line: 2 },
    { award_id: '1', winner_id: '002', amount_usd: 0, payout_alias: '雪', line: 3 }
  ]);
  assert.equal(CSV.write('batch', rows), batch.trim() + '\r\n' +
    '01,001,4.50,"oak, ""main"""\r\n1,002,0.00,雪\r\n');
});

test('exact cents at both ends of the allowed range', () => {
  const rows = CSV.parse('awards', awards + 'A,W,0.01\nB,W,999999999.99\nC,W,1');
  assert.deepEqual(rows.map(row => row.amount_usd), [1, 99999999999, 100]);
  assert.deepEqual(CSV.parse('awards', CSV.write('awards', rows)), rows);
  for (const value of ['', '-1', '1.001', '.5', '1.', ' 1', '1e3', 'NaN', 'Infinity',
    '1000000000', '+5', '１.０', '"1,000"']) {
    assert.throws(() => CSV.parse('awards', awards + 'A,W,' + value), /line 2.*amount_usd/i, value);
  }
});

test('invalid headers, blank records and malformed quoting report a source line', () => {
  for (const header of ['', 'winner_id', 'winner_id,winner_id', 'winner_id,alias',
    'winner_id,payout_alias,reference', 'winner_id, payout_alias']) {
    assert.throws(() => CSV.parse('directory', header + '\nW,x'), /line 1/i, header);
  }
  for (const row of ['W', 'W,a,b', '"W" ,a', 'W,"a', 'W,a"', 'W,"a"b', 'W,"a\nb"', '\nW,x', 'W,x\rX,y']) {
    assert.throws(() => CSV.parse('directory', directory + 'P,p\n' + row), /line 3/i, row);
  }
});

test('identifiers and aliases reject unsafe cells and count Unicode code points', () => {
  for (const item of ['', '""', ' foo', 'foo ', 'a\tb', 'a\u0000b', 'a\u0085b', '=1', '"@x"',
    '-cmd', '+x', '\u200b', '\u2060', '\u200d', '\u2800', '\ufe0f', '\u200b=1', 'oak\u202enow',
    'A'.repeat(129), '🌿'.repeat(129)]) {
    assert.throws(() => CSV.parse('directory', directory + 'W,' + item), /line 2/i, item);
  }
  assert.equal(CSV.parse('directory', directory + 'W,' + '🌿'.repeat(128)).length, 1);
});

test('only award inputs must have unique award IDs and only approvals can be empty', () => {
  assert.deepEqual(CSV.parse('approvals', approvals), []);
  for (const [kind, header] of Object.entries({ awards, directory, batch })) {
    assert.throws(() => CSV.parse(kind, header));
  }
  assert.throws(() => CSV.parse('awards', awards + 'A,W,1\nA,X,2'), /line 3.*A/i);
  assert.equal(CSV.parse('batch', batch + 'A,W,1,x\nA,W,1,x').length, 2);
  assert.equal(CSV.parse('directory', directory + 'W,x\nW,x').length, 2);
});

test('file and record limits apply before processing oversized inputs', () => {
  assert.equal(CSV.parse('directory', directory + 'W,x\n'.repeat(5000)).length, 5000);
  assert.throws(() => CSV.parse('directory', directory + 'W,x\n'.repeat(5001)), /5000/);
  assert.throws(() => CSV.parse('batch', batch + 'A,W,1,x\n'.repeat(20001)), /20000/);
  assert.throws(() => CSV.parse('awards', awards + 'A,W,' + '0'.repeat(4194304)), /4 MiB/);
  assert.throws(() => CSV.parse('directory', directory + 'W,' + '界'.repeat(1400000)), /4 MiB/);
});
