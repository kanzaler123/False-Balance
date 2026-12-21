(function () {
  'use strict';

  const columns = {
    awards: ['award_id', 'winner_id', 'amount_usd'],
    directory: ['winner_id', 'payout_alias'],
    approvals: ['winner_id', 'approved_alias', 'reference'],
    batch: ['award_id', 'winner_id', 'amount_usd', 'payout_alias']
  };

  // No field in these schemas accepts line breaks. Physical lines are evidence.
  function splitLine(raw, count, fail) {
    const cells = [];
    let pos = 0;
    while (true) {
      if (cells.length === count) fail('Expected ' + count + ' columns.');
      if (raw[pos] === '"') {
        const start = ++pos;
        while (pos < raw.length) {
          if (raw[pos] !== '"') pos++;
          else if (raw[pos + 1] === '"') pos += 2;
          else break;
        }
        if (pos === raw.length) fail('Unclosed quote or multiline field.');
        cells.push(raw.slice(start, pos).replace(/""/g, '"'));
        pos++;
        if (pos < raw.length && raw[pos] !== ',') fail('Expected comma after closing quote.');
      } else {
        const start = pos;
        while (pos < raw.length && raw[pos] !== ',') {
          if (raw[pos] === '"') fail('Unexpected quote in unquoted field.');
          pos++;
        }
        cells.push(raw.slice(start, pos));
      }
      if (pos === raw.length) break;
      pos++;
    }
    if (cells.length !== count) fail('Expected ' + count + ' columns.');
    return cells;
  }

  function valueOfCell(key, value, fail) {
    if (key === 'amount_usd') {
      const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);
      if (!match || Number(match[1]) > 999999999) {
        fail('amount_usd must be 0 to 999999999.99 with up to two decimals.');
      }
      return Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
    }
    if (!value || value.trim() !== value || /[\x00-\x1f\x7f-\x9f]/.test(value)) {
      fail(key + ' must be nonempty without outer whitespace or control characters.');
    }
    if (/^[\p{Default_Ignorable_Code_Point}\u2800]/u.test(value)) fail(key + ' must start with a visible character.');
    if (/\p{Bidi_Control}/u.test(value)) fail(key + ' contains a bidirectional control character.');
    if (/^[=+@-]/.test(value)) fail(key + ' cannot start with =, +, - or @.');
    if (value.length > 128 && (value.length > 256 || [...value].length > 128)) fail(key + ' exceeds 128 characters.');
    return value;
  }

  function parse(kind, text) {
    const schema = columns[kind];
    const limit = kind === 'batch' ? 20000 : 5000;
    // One UTF-16 code unit needs at most three UTF-8 bytes.
    if (text.length > 4194304 || (text.length * 3 > 4194304 && new TextEncoder().encode(text).length > 4194304)) {
      throw new Error(kind + '.csv exceeds 4 MiB.');
    }
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/, limit + 3);
    if (lines.at(-1) === '') lines.pop();
    if (lines.length > limit + 1) throw new Error(kind + '.csv exceeds ' + limit + ' records.');
    const rows = [];
    const seen = new Map();
    let header;
    for (const [index, raw] of lines.entries()) {
      const line = index + 1;
      function fail(reason) {
        throw new Error(kind + '.csv line ' + line + ' — ' + reason);
      }
      const cells = splitLine(raw, schema.length, fail);
      if (line === 1) {
        if (!schema.every(name => cells.includes(name))) {
          fail('Expected each column exactly once — ' + schema.join(', '));
        }
        header = cells;
        continue;
      }
      const row = { line };
      header.forEach((name, i) => { row[name] = valueOfCell(name, cells[i], fail); });
      if (kind === 'awards') {
        if (seen.has(row.award_id)) {
          fail('Duplicate award_id ' + row.award_id + ' from line ' + seen.get(row.award_id) + '.');
        }
        seen.set(row.award_id, line);
      }
      rows.push(row);
    }
    if (!header) throw new Error(kind + '.csv line 1 — Missing header.');
    if (!rows.length && kind !== 'approvals') throw new Error(kind + '.csv line 2 — Missing data.');
    return rows;
  }

  function write(kind, rows) {
    const schema = columns[kind];
    const lines = [schema.join(',')];
    for (const row of rows) {
      lines.push(schema.map(name => {
        const value = row[name];
        if (name === 'amount_usd') {
          return Math.floor(value / 100) + '.' + String(value % 100).padStart(2, '0');
        }
        return /[",]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value;
      }).join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }

  const CSV = { parse, write };
  if (typeof module !== 'undefined') module.exports = CSV;
  else globalThis.CSV = CSV;
})();
