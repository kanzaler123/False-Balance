(function () {
  'use strict';

  const CSV = typeof module === 'object' ? require('./csv.js') : globalThis.CSV;

  function championship() {
    return {
      awards: 'award_id,winner_id,amount_usd\nSprint,Team-A,300\nPrecision,Team-B,300\nEndurance,Team-C,300\nFreestyle,Team-D,300\nOverall,Team-C,800\n',
      directory: 'winner_id,payout_alias\nTeam-B,birch\nTeam-C,cedar\nTeam-D,maple-now\nTeam-D,maple-old\n',
      approvals: 'winner_id,approved_alias,reference\nTeam-A,oak,DEMO-1\nTeam-D,maple-now,DEMO-2\n'
    };
  }

  // A directory error affects every award belonging to that winner together.
  function find(awards) {
    const winners = new Map();
    for (const row of awards) {
      const id = row.winner_id;
      if (!winners.has(id)) winners.set(id, {id, count: 0, cents: 0});
      const w = winners.get(id);
      w.count++;
      w.cents += row.amount_usd;
    }
    const single = new Map();
    let equal = null;
    for (const w of winners.values()) {
      const key = w.count + '/' + w.cents;
      if (single.has(key)) equal ||= [single.get(key), w];
      else single.set(key, w);
    }

    // One representative per distinct (count, cents) keeps equal-sum pairs disjoint.
    const pool = [...single.values()].slice(0, 400);
    const bounds = {scanned: pool.length, distinct: single.size, winners: winners.size};
    const pairs = new Map();
    for (let i = 0; i < pool.length; i++) {
      for (let j = i + 1; j < pool.length; j++) {
        const a = pool[i], b = pool[j];
        const cents = a.cents + b.cents;
        const key = (a.count + b.count) + '/' + cents;
        if (single.has(key)) return {...bounds, missing: [single.get(key)], duplicated: [a, b], cents};
        if (pairs.has(key)) return {...bounds, missing: pairs.get(key), duplicated: [a, b], cents};
        pairs.set(key, [a, b]);
      }
    }
    if (equal) return {...bounds, missing: [equal[0]], duplicated: [equal[1]], cents: equal[0].cents};
    return {...bounds, cents: null};
  }

  function inject(awards, proof) {
    const directory = [], approvals = [];
    const winners = new Set(awards.map(row => row.winner_id));
    let index = 0;
    for (const winner_id of winners) {
      const payout_alias = 'route-' + (++index);
      const missing = proof.missing.some(w => w.id === winner_id);
      const duplicate = proof.duplicated.some(w => w.id === winner_id);
      if (!missing) directory.push({winner_id, payout_alias, line: directory.length + 2});
      if (duplicate) directory.push({winner_id, payout_alias: 'other-' + index, line: directory.length + 2});
      if (missing || duplicate) approvals.push({winner_id, approved_alias: payout_alias, reference: 'DEMO-' + index});
    }
    return {awards: CSV.write('awards', awards), directory: CSV.write('directory', directory),
      approvals: CSV.write('approvals', approvals)};
  }

  function grants(categories) {
    const awards = categories.flatMap(c => c.amounts).map((dollars, i) => {
      const id = String(i + 1).padStart(4, '0');
      return {award_id: 'G' + id, winner_id: 'W' + id, amount_usd: dollars * 100};
    });
    return inject(awards, find(awards));
  }

  function revision(fixed, categories) {
    const amounts = categories.flatMap(c => c.amounts);
    return CSV.write('batch', fixed.rows.map((row, i) => ({...row, amount_usd: amounts[i] * 100})));
  }

  const Cases = {championship, find, inject, grants, revision};
  if (typeof module === 'object') module.exports = Cases;
  else globalThis.Cases = Cases;
})();
