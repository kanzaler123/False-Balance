(function () {
  'use strict';

  const CSV = typeof module === 'object' ? require('./csv.js') : globalThis.CSV;
  const Core = typeof module === 'object' ? require('./core.js') : globalThis.Core;

  function firstCsv(report, fixed) {
    return CSV.write('batch', report.items.map((item, i) => item.outputs[0] || fixed.rows[i]));
  }

  function probe(report, fixed, winnerId) {
    const candidates = new Map();
    for (const {award, matches} of report.items) {
      if (matches.some(row => row.payout_alias !== matches[0].payout_alias)) {
        candidates.set(award.winner_id, matches);
      }
    }
    const choices = [...candidates.keys()];
    const winner = winnerId ?? choices[0];
    const matches = candidates.get(winner);
    if (!matches) return null;
    const before = matches[0];
    const approved = fixed.rows.find(row => row.winner_id === winner).payout_alias;
    const after = matches.find(row => before.payout_alias === approved ?
      row.payout_alias !== approved : row.payout_alias === approved);
    const directory = [...report.directory];
    const first = directory.indexOf(before), second = directory.indexOf(after);
    [directory[first], directory[second]] = [after, before];
    const directoryCsv = CSV.write('directory', directory);
    const swapped = Core.join(report.awards, directory);
    const affected = report.awards.filter(row => row.winner_id === winner);
    return {
      winner, choices, before, after, approved, affected,
      cents: affected.reduce((sum, row) => sum + row.amount_usd, 0),
      originalCsv: firstCsv(report, fixed), swappedCsv: firstCsv(swapped, fixed), directoryCsv,
      stable: Core.repair(swapped, fixed.approvals).csv === fixed.csv
    };
  }

  function census(report, fixed, observe) {
    if (report.awards.length !== 6 || report.directory.length !== 6) {
      throw new Error('The directory experiment requires six awards and six directory entries.');
    }
    const directory = [...report.directory];
    const outputs = new Set();
    const wrong = {};
    let orders = 0, totals = 0, passed = 0, stable = 0;
    function visit(index) {
      if (index < directory.length) {
        for (let i = index; i < directory.length; i++) {
          [directory[index], directory[i]] = [directory[i], directory[index]];
          visit(index + 1);
          [directory[index], directory[i]] = [directory[i], directory[index]];
        }
        return;
      }
      const joined = Core.join(report.awards, directory);
      const csv = firstCsv(joined, fixed);
      const first = Core.verify(fixed, csv);
      const approved = Core.repair(joined, fixed.approvals);
      if (observe) observe(directory, first.rows, approved.rows);
      orders++;
      outputs.add(csv);
      if (first.totalsMatch && Core.verify(fixed, approved.csv).totalsMatch) totals++;
      if (first.ok) passed++;
      if (approved.csv === fixed.csv) stable++;
      const count = first.issues.length;
      wrong[count] = (wrong[count] || 0) + 1;
    }
    visit(0);
    return {
      orders, rows: report.awards.length, total_cents: report.total, totals_passed: totals,
      distinct_outputs: outputs.size, first_passed: passed, first_failed: orders - passed,
      wrong_histogram: wrong, approved_passed: stable
    };
  }

  function exposure(report, fixed) {
    const seen = new Set(), variable = new Set();
    let numerator = 1n, denominator = 1n, distinct = 1n;
    for (const [i, {award, matches}] of report.items.entries()) {
      if (matches.length < 2 || seen.has(award.winner_id)) continue;
      seen.add(award.winner_id);
      const aliases = new Set(matches.map(row => row.payout_alias));
      if (aliases.size === 1) continue;
      variable.add(award.winner_id);
      // Each winner has an independent relative order. Repeated aliases count as separate rows.
      const approved = fixed.rows[i].payout_alias;
      numerator *= BigInt(matches.filter(row => row.payout_alias === approved).length);
      denominator *= BigInt(matches.length);
      distinct *= BigInt(aliases.size);
    }
    let a = numerator, b = denominator;
    while (b) [a, b] = [b, a % b];
    const affected = report.awards.filter(row => variable.has(row.winner_id));
    return {
      numerator: numerator / a, denominator: denominator / a, distinct,
      winners: variable.size, awards: affected.length,
      cents: affected.reduce((sum, row) => sum + row.amount_usd, 0)
    };
  }

  const Order = {probe, census, exposure};
  if (typeof module === 'object') module.exports = Order;
  else globalThis.Order = Order;
})();
