(function () {
  'use strict';

  const CSV = typeof module === 'object' ? require('./csv.js') : globalThis.CSV;

  function total(rows) {
    return rows.reduce((sum, row) => sum + row.amount_usd, 0);
  }

  function transfer(award, alias, line) {
    return {...award, payout_alias: alias, line};
  }

  function join(awards, directory) {
    const byWinner = new Map();
    for (const entry of directory) {
      if (!byWinner.has(entry.winner_id)) byWinner.set(entry.winner_id, []);
      byWinner.get(entry.winner_id).push(entry);
    }

    // Bound the product before expanding a many-to-many join.
    const size = awards.reduce((n, award) => n + (byWinner.get(award.winner_id)?.length || 0), 0);
    if (size > 20000) {
      throw new Error('Joining these files would produce ' + size + ' rows. Limit 20,000. Check repeated winner IDs.');
    }

    const rows = [];
    let missing = 0, duplicated = 0, missingAmount = 0, extraAmount = 0;
    const items = awards.map(award => {
      const matches = byWinner.get(award.winner_id) || [];
      const outputs = matches.map(entry => {
        const row = transfer(award, entry.payout_alias, rows.length + 2);
        rows.push(row);
        return row;
      });
      const delta = (matches.length - 1) * award.amount_usd;
      let status = 'ok';
      if (!matches.length) {
        status = 'missing';
        missing++;
        missingAmount -= delta;
      } else if (matches.length > 1) {
        status = 'duplicate';
        duplicated++;
        extraAmount += delta;
      }
      return {award, matches, outputs, delta, status};
    });
    return {
      awards, directory, items, rows, total: total(awards), batchTotal: total(rows),
      missing, duplicated, missingAmount, extraAmount
    };
  }

  function checkApprovals(report, approvals) {
    const exceptions = new Map();
    for (const {award, matches} of report.items) {
      if (matches.length !== 1) exceptions.set(award.winner_id, matches);
    }
    const approved = new Map();
    for (const row of approvals) {
      const {winner_id: id, approved_alias: alias, reference, line} = row;
      const label = 'Approvals line ' + line + ' (' + id + ')';
      const matches = exceptions.get(id);
      if (!matches) throw new Error(label + ' does not refer to an unresolved winner.');
      if (approved.has(id)) throw new Error(label + ' duplicates line ' + approved.get(id).line + '.');
      if (!reference?.trim()) throw new Error(label + ' needs a reference.');
      if (!alias?.trim()) throw new Error(label + ' needs an approved alias.');
      if (matches.length && !matches.some(option => option.payout_alias === alias)) {
        throw new Error(label + ' must select an alias from the directory candidates.');
      }
      approved.set(id, row);
    }
    for (const id of exceptions.keys()) {
      if (!approved.has(id)) throw new Error('Missing approval for ' + id + '.');
    }
    return approved;
  }

  function repair(report, approvals) {
    const approved = checkApprovals(report, approvals);
    const rows = report.items.map(({award, matches}, index) => {
      const alias = matches.length === 1 ? matches[0].payout_alias : approved.get(award.winner_id).approved_alias;
      return transfer(award, alias, index + 2);
    });
    const fixed = {rows, approvals, csv: CSV.write('batch', rows)};
    const review = verify(fixed, fixed.csv);
    if (!review.ok) throw new Error('Export failed validation. ' + review.issues[0].reason);
    return fixed;
  }

  function dollars(cents) {
    return '$' + Math.floor(cents / 100) + '.' + String(cents % 100).padStart(2, '0');
  }

  function verify(fixed, csvText) {
    const rows = CSV.parse('batch', csvText);
    const expected = new Map(fixed.rows.map(row => [row.award_id, row]));
    const firstLine = new Map();
    const issues = [];
    let awardsMatch = rows.length === fixed.rows.length;
    let aliasesMatch = awardsMatch;
    for (const actual of rows) {
      const {award_id, line} = actual;
      const wanted = expected.get(award_id);
      const problems = [];
      if (firstLine.has(award_id)) {
        problems.push('Duplicate award, first seen on line ' + firstLine.get(award_id));
      } else {
        firstLine.set(award_id, line);
      }
      if (!wanted || problems.length) awardsMatch = aliasesMatch = false;
      if (!wanted) {
        problems.push('Unknown award ID');
      } else {
        if (actual.winner_id !== wanted.winner_id) {
          problems.push('Expected winner ' + wanted.winner_id + ', found ' + actual.winner_id);
        }
        if (actual.amount_usd !== wanted.amount_usd) {
          problems.push('Expected ' + dollars(wanted.amount_usd) + ', found ' + dollars(actual.amount_usd));
        }
        if (problems.length) awardsMatch = false;
        if (actual.payout_alias !== wanted.payout_alias) {
          aliasesMatch = false;
          problems.push('Expected alias ' + wanted.payout_alias + ', found ' + actual.payout_alias);
        }
      }
      if (problems.length) issues.push({award_id, line, reason: problems.join('. ') + '.'});
    }
    for (const award_id of expected.keys()) {
      if (!firstLine.has(award_id)) issues.push({award_id, line: null, reason: 'Missing award.'});
    }
    const sum = total(rows);
    const totalsMatch = rows.length === fixed.rows.length && sum === total(fixed.rows);
    return {ok: issues.length === 0, rows, total: sum, uniqueIds: firstLine.size, totalsMatch, awardsMatch, aliasesMatch, issues};
  }

  function audit(report, fixed) {
    const review = verify(fixed, fixed.csv);
    const approvals = new Map(fixed.approvals.map(row => [row.winner_id, row]));
    return {
      verdict: review.ok ? 'PASS' : 'HOLD',
      scope: 'Export compared with the supplied awards, directory and approvals. Sources are not authenticated.',
      units: 'Integer US cents for all amounts, including amount_usd. Line 1 is the header of each CSV.',
      expected: {rows: report.awards.length, total: report.total},
      before: {
        rows: report.rows.length, total: report.batchTotal,
        missing: report.missing, duplicated: report.duplicated,
        missingAmount: report.missingAmount, extraAmount: report.extraAmount
      },
      after: {rows: review.rows.length, total: review.total, issues: review.issues},
      changes: report.items.map(({award, matches, outputs, delta, status}, index) => ({
        award, directory: matches, status, delta, before: outputs,
        approval: approvals.get(award.winner_id) || null, after: review.rows[index]
      }))
    };
  }

  function swap(fixed, first = 'A05', second = 'A06') {
    const rows = fixed.rows.map(row => ({...row}));
    const a = rows.find(row => row.award_id === first);
    const b = rows.find(row => row.award_id === second);
    if (!a || !b || a.payout_alias === b.payout_alias) {
      throw new Error('Choose two awards with different destinations.');
    }
    [a.payout_alias, b.payout_alias] = [b.payout_alias, a.payout_alias];
    return CSV.write('batch', rows);
  }

  function counts(awards) {
    if (awards.length !== 6 || new Set(awards.map(row => row.winner_id)).size !== 6) {
      throw new Error('The matching experiment requires six distinct winners.');
    }
    const target = total(awards);
    const patterns = [];
    const tested = 3 ** awards.length;
    let incorrect = 0;
    for (let n = 0; n < tested; n++) {
      const pattern = awards.map((_, i) => Math.floor(n / 3 ** i) % 3);
      if (pattern.reduce((sum, m) => sum + m, 0) !== awards.length) continue;
      if (awards.reduce((sum, row, i) => sum + row.amount_usd * pattern[i], 0) !== target) continue;
      patterns.push(pattern);
      if (pattern.some(m => m !== 1)) incorrect++;
    }
    return {tested, passed: patterns.length, incorrect, patterns};
  }

  function simulate(fixed, pattern) {
    const directory = [];
    fixed.rows.forEach(({winner_id, payout_alias}, i) => {
      if (pattern[i]) directory.push({winner_id, payout_alias, line: directory.length + 2});
      if (pattern[i] === 2) {
        const alternate = 'other-' + winner_id;
        directory.push({winner_id, payout_alias: alternate === payout_alias ? alternate + '-2' : alternate,
          line: directory.length + 2});
      }
    });
    return directory;
  }

  function permutations(fixed) {
    const aliases = fixed.rows.map(row => row.payout_alias);
    if (aliases.length !== 6 || new Set(aliases).size !== 6) {
      throw new Error('The destination experiment requires six distinct aliases.');
    }
    const histogram = Array(aliases.length + 1).fill(0);
    const target = total(fixed.rows);
    let tested = 0, passed = 0, incorrect = 0;
    function visit(index) {
      if (index < aliases.length) {
        for (let i = index; i < aliases.length; i++) {
          [aliases[index], aliases[i]] = [aliases[i], aliases[index]];
          visit(index + 1);
          [aliases[index], aliases[i]] = [aliases[i], aliases[index]];
        }
        return;
      }
      const rows = fixed.rows.map((row, i) => transfer(row, aliases[i], i + 2));
      const review = verify(fixed, CSV.write('batch', rows));
      tested++;
      if (review.rows.length === fixed.rows.length && review.total === target &&
          review.uniqueIds === fixed.rows.length) passed++;
      if (!review.ok) incorrect++;
      histogram[review.issues.length]++;
    }
    visit(0);
    return {tested, passed, incorrect, histogram};
  }

  const Core = {join, checkApprovals, repair, verify, audit, swap, counts, simulate, permutations};
  if (typeof module === 'object') module.exports = Core;
  else globalThis.Core = Core;
})();
