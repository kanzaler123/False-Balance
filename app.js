'use strict';

const workspace = document.querySelector('#workspace');
if (location.protocol !== 'file:') document.querySelector('.offline').lastChild.textContent = 'On device';
const dialog = document.querySelector('#modal');
const pageSize = 25;
const sources = ['awards', 'directory', 'approvals'];
const sample = Object.fromEntries(sources.map(kind =>
  [kind, document.querySelector('#sample-' + kind).content.textContent]));
const paths = {
  reset: 'M3 4v6h6 M3.5 10a9 9 0 1 1 1 6',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  download: 'M12 3v13m-5-5 5 5 5-5M4 15v5h16v-5',
  check: 'm5 12 4 4L19 6',
  hold: 'M9 8v8m6-8v8M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  error: 'M12 7v6m0 4v.1M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  back: 'M20 12H4m6-6-6 6 6 6',
  expand: 'm9 6 6 6-6 6',
  close: 'M6 6l12 12M6 18 18 6',
  swap: 'M3 6h17l-4-4M21 18H4l4 4M20 6l-4 4M4 18l4-4',
  flask: 'M9 3h6m-5 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
  file: 'M6 2h8l5 5v15H5V2h1m8 1v5h5M9 12h6m-6 4h6'
};
const icon = name => `<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const wholeDollars = new Intl.NumberFormat('en-US');
const money = cents => '$' + wholeDollars.format(Math.floor(Math.abs(cents) / 100)) + '.' + String(Math.abs(cents) % 100).padStart(2, '0');
const delta = n => (n < 0 ? '−' : n ? '+' : '') + money(n);
const button = (action, label, cls = 'outline') => `<button class="${cls}" data-action="${action}">${label}</button>`;
const failure = msg => `<p class="alert" role="alert">${icon('error')}<span>${esc(msg)}</span></p>`;
const announce = message => document.querySelector('#notice').textContent = message;

let state, filter, tab, simulation, experiment, request = 0;

function reset(name = 'six') {
  request++;
  announce('');
  const inputs = name === 'cup' ? Cases.championship() : name === 'nea' ? Cases.grants(NEA.release) : sample;
  state = { sample: name, data: {}, files: {}, errors: {} };
  for (const kind of sources) state.data[kind] = CSV.parse(kind, inputs[kind]);
  simulation = experiment = null;
  rebuild();
  filter = name === 'nea';
  show('reconcile');
}

function rebuild() {
  const { awards, directory } = state.data;
  state.order = null;
  state.report = state.fixed = state.review = state.uploaded = state.error = null;
  filter = false;
  if (!awards || !directory) return;
  try {
    state.report = Core.join(awards, directory);
    if (!state.report.missing && !state.report.duplicated && !state.errors.approvals) apply();
  } catch (error) {
    state.error = error.message;
  }
}

function apply() {
  state.fixed = Core.repair(state.report, state.data.approvals || []);
  state.review = null;
}

function show(next, traceIndex) {
  tab = next;
  render(traceIndex);
  workspace.focus({ preventScroll: true });
  window.scrollTo(0, 0);
  if (traceIndex !== undefined) {
    const detail = workspace.querySelector(`.record[data-index="${traceIndex}"]`);
    detail.dataset.located = 'true';
    detail.open = true;
    detail.querySelector('summary').focus({ preventScroll: true });
    detail.scrollIntoView({ block: 'center' });
  } else if (next === 'verify' && state.review?.cursor) {
    const target = workspace.querySelector(`[data-issue="${state.review.cursor.issue}"]`);
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center' });
    }
    delete state.review.cursor;
  }
}

function render(traceIndex) {
  for (const el of document.querySelectorAll('nav button')) {
    el.setAttribute('aria-current', el.dataset.action === (tab === 'order' ? 'experiments' : tab) ? 'page' : 'false');
  }
  document.querySelector('[data-action="import"]').disabled = Boolean(simulation);
  document.querySelector('nav [data-action="verify"]').disabled = Boolean(simulation);
  workspace.innerHTML = tab === 'order' ? orderPanel() :
    tab === 'experiments' ? experiments() : tab === 'verify' ? verification() : reconcile();
  if (workspace.querySelector('.trace')) mountTrace(traceIndex);
  if (workspace.querySelector('.result-body')) mountResult();
}

function title(text, action = '') {
  const cases = { six: 'Synthetic · Six awards', cup: 'Code Olympics · Five prizes', nea: 'NEA · 1,288 grants' };
  const label = simulation ? '<span class="tag sim">Simulation</span>' :
    state.sample ? `<select aria-label="Choose a case" class="case-picker">
      ${Object.entries(cases).map(([key, label]) => `<option value="${key}" ${state.sample === key ? 'selected' : ''}>${label}</option>`).join('')}
    </select>` : '<span class="tag">Your files</span>';
  return `<div class="title"><div><h1>${text}</h1>${label}</div>${action}</div>`;
}

function caseContext() {
  if (simulation) return '<p class="banner">Simulation only. Approvals and downloads are disabled. Your original batch is unchanged.</p>';
  if (state.sample === 'cup') return `<div class="context"><span><b>Fictional results.</b> Four $300 golds plus $800 overall.
    Team-C earns two awards under the competition rules. Deduplicating winners would erase a valid prize.</span>
    ${button('sources', 'Get source CSVs', 'link')}</div>`;
  if (state.sample === 'nea') return `<div class="context"><span><b>NEA recommendations · FY 2024, round one.</b> Published amounts, synthetic recipients and injected errors.
    No actual payment is implied. After repair, compare both published reports in Verify CSV.</span>${button('sources', 'Get source CSVs', 'link')}</div>`;
  return '';
}

function mountList(root, records, draw, matches, placeholder, { include, query = '', startPage = 1 } = {}) {
  const body = root.querySelector('.rows');
  const tools = root.querySelector('.list-tools');
  const long = records.length > pageSize;
  if (long) tools.innerHTML = `<input type="search" placeholder="${placeholder}" aria-label="${placeholder}">
    <span role="status"></span><div class="pager">
      ${button('prev', icon('back') + '<span class="sr">Previous page</span>')}
      <input type="number" min="1" aria-label="Page number"> <span></span>
      ${button('next', icon('arrow') + '<span class="sr">Next page</span>')}</div>`;
  const search = tools.querySelector('[type="search"]');
  const page = tools.querySelector('[type="number"]');
  const prev = tools.querySelector('[data-action="prev"]');
  const next = tools.querySelector('[data-action="next"]');
  let indices;

  function display(number) {
    const start = (number - 1) * pageSize;
    const visible = indices.slice(start, start + pageSize);
    body.innerHTML = visible.map(i => draw(records[i], i)).join('') ||
      '<p class="no-results">No matches in this view. Clear the search or change the filter.</p>';
    if (!long) return;
    if (body.parentElement.classList.contains('approval-list')) body.parentElement.scrollTop = 0;
    tools.querySelector('[role="status"]').textContent = visible.length ?
      `${start + 1}–${start + visible.length} of ${indices.length}` : '0 results';
    page.parentElement.hidden = indices.length <= pageSize;
    page.value = number;
    page.max = Math.ceil(indices.length / pageSize);
    page.nextElementSibling.textContent = '/ ' + page.max;
    const active = document.activeElement;
    prev.disabled = number === 1;
    next.disabled = number >= Number(page.max);
    if (active === prev && prev.disabled) next.focus();
    if (active === next && next.disabled) prev.focus();
  }

  function refresh(number = 1) {
    const term = search?.value.trim().toLowerCase();
    indices = [];
    records.forEach((row, i) => {
      if ((!include || include(row)) && (!term || matches(row, term, i))) indices.push(i);
    });
    display(number);
  }

  if (long) {
    search.value = query;
    search.oninput = () => {
      const pinned = tools.getBoundingClientRect().top <= 0;
      refresh();
      if (pinned) root.scrollIntoView();
    };
    const jump = n => {
      display(Math.max(1, Math.min(Number(page.max), Math.trunc(n) || 1)));
      if (tools.getBoundingClientRect().top <= 0) root.scrollIntoView();
    };
    prev.onclick = () => jump(page.valueAsNumber - 1);
    next.onclick = () => jump(page.valueAsNumber + 1);
    page.onchange = () => jump(page.valueAsNumber);
    page.onkeydown = e => { if (e.key === 'Enter') jump(page.valueAsNumber); };
  }
  refresh(startPage);
  return refresh;
}

function matchRow(row, query) {
  return [row.award_id, row.winner_id, row.payout_alias].some(value => value?.toLowerCase().includes(query));
}

function mountTrace(traceIndex = 0) {
  const report = simulation || state.report;
  const fixed = !simulation && state.fixed;
  const root = workspace.querySelector('.trace');
  const refresh = mountList(root, report.items, (item, i) => traceRow(item, i, fixed),
    (item, query, i) => matchRow(fixed ? fixed.rows[i] : item.award, query) ||
      item.matches.some(m => m.payout_alias.toLowerCase().includes(query)),
    'Find award, winner or alias', {
      include: item => !filter || item.status !== 'ok',
      startPage: Math.floor(traceIndex / pageSize) + 1
    });
  const buttons = root.querySelectorAll('.seg button');
  for (const el of buttons) {
    el.setAttribute('aria-pressed', el.classList.contains('selected'));
    el.onclick = () => {
      filter = el.dataset.action === 'exceptions';
      for (const b of buttons) {
        b.classList.toggle('selected', b === el);
        b.setAttribute('aria-pressed', b === el);
      }
      refresh();
    };
  }
}

function reconcile() {
  const report = simulation || state.report;
  const fixed = !simulation && state.fixed;
  const action = simulation ? button('return', icon('back') + 'Return to original batch') :
    state.data.awards ? button('experiments', icon('flask') + (state.sample === 'six' ? 'Find other batches that look correct' : 'Find a hidden imbalance'), 'link') :
    button('import', icon('file') + 'Manage files');
  let html = title('Payout reconciliation', canTestOrder() ?
    `<div class="order-links">${action}${button('order', icon('swap') + 'Test row order')}</div>` : action);
  html += caseContext();
  if (!report) {
    const msg = Object.values(state.errors)[0] || state.error;
    return html + (msg ? failure(msg) : '') + `<section class="empty"><h2>Choose the two source files</h2>
      <p>Load awards and a payout directory to trace each award.</p>${button('import', 'Choose files', 'primary')}</section>`;
  }
  if (!simulation && (state.error || state.errors.approvals)) html += failure(state.error || state.errors.approvals);
  const { awards, rows, total, batchTotal, missing, duplicated, missingAmount, extraAmount } = report;
  const count = missing + duplicated;
  const result = fixed ? fixed.rows : rows;
  const balanced = fixed || (rows.length === awards.length && total === batchTotal);
  const status = fixed ? 'Verified' : simulation ? 'Simulation' : 'Hold';
  const info = fixed ? (count ? `${count} corrected · All awards match` : 'All awards match') :
    count ? `${missing} missing · ${duplicated} duplicated` : simulation ? 'All awards appear once' : 'Check your inputs';
  const cta = fixed ? button('download', icon('download') + 'Batch CSV', 'primary') :
    simulation ? button('experiments', (state.sample === 'six' ? 'Try another pattern ' : 'Show calculation ') + icon('arrow'), 'primary') :
    count && !state.errors.approvals ? button('review', `Review ${count} exception${count === 1 ? '' : 's'} ${icon('arrow')}`, 'primary') :
    button('import', 'Check input files', 'primary');
  html += `<section class="summary ${total >= 100000000 || batchTotal >= 100000000 ? 'large' : ''}" aria-label="Batch comparison">
    <div class="metric"><small>Awards → transfers</small><strong>${awards.length} ${icon('arrow')} ${result.length} <span>rows</span></strong></div>
    <div class="metric"><small>Total amount · USD</small><strong>${money(total)} ${icon('arrow')} ${money(fixed ? total : batchTotal)}</strong></div>
    <div class="decision ${fixed ? 'pass' : simulation ? 'simulation' : 'hold'}">
      <div><b>${icon(fixed ? 'check' : simulation ? 'flask' : 'hold')}${status.toUpperCase()}</b><strong>${info}</strong></div>${cta}
    </div>
    ${count ? `<div class="total">
      <span>${fixed ? 'Was missing' : 'Missing'} <b class="negative">${delta(-missingAmount)}</b></span>
      <span>${fixed ? 'Was extra' : 'Extra'} <b class="positive">${delta(extraAmount)}</b></span>
      <span>${fixed ? 'Prior net' : 'Net change'} <b>${delta(batchTotal - total)}</b></span>
      <strong>${fixed ? 'Each corrected award now has one transfer.' : balanced ? 'Missing and extra transfers cancel out.' : 'The batch differs from the awards.'}</strong>
    </div>` : ''}</section>`;
  if (fixed) {
    html += `<div class="actions"><span>${icon('check')} Generated CSV checked against the expected awards.</span><div>
    ${count ? button('undo', icon('reset') + 'Undo', 'plain') : ''}
    ${button('audit', icon('download') + 'Audit JSON')}
    ${button('verify', 'Verify CSV ' + icon('arrow'))}</div></div>`;
  }
  html += `<section class="trace">
    <div class="tracebar"><h2>Award trace</h2><span>Select a row to see source lines</span>
      <div class="seg">${button('all', `All ${awards.length}`, !filter ? 'selected' : '')}
        ${count ? button('exceptions', `${fixed ? 'Corrected' : 'Exceptions'} ${count}`, filter ? 'selected' : '') : ''}</div>
    </div>
    <div class="list-tools"></div>
    <div class="sheet">
      <div class="columns" aria-hidden="true"><span>Award</span><span>Winner</span><span>Amount</span><span>${fixed ? 'Resolution' : 'Directory match'}</span>
      <span>Transfer · alias</span><span>Amount</span><span>Change</span></div>
      <div class="rows"></div>
    </div>
  </section>`;
  return html;
}

function connector(status, count) {
  const type = status === 'missing' ? 'missing' : status === 'duplicate' ? 'duplicate' : 'matched';
  const label = { missing: 'Missing', duplicate: `${count} matches`, ok: 'Matched', fixed: 'Corrected' }[status];
  const path = type === 'missing' ? 'M0 22H90M110 22H146' :
    type === 'duplicate' ? 'M0 22H152C173 22 160 8 182 8H200M152 22C173 22 160 36 182 36H200' : 'M0 22H200';
  return `<span class="connector ${type}"><svg aria-hidden="true" viewBox="0 0 200 44" preserveAspectRatio="none">
    <path d="${path}" vector-effect="non-scaling-stroke"/>
    ${type === 'missing' ? '<path d="M150 17l9 10m0-10-9 10" vector-effect="non-scaling-stroke"/>' : ''}
    </svg><b>${type === 'matched' ? icon('check') : ''}${label}</b></span>`;
}

function traceRow(item, index, fixed) {
  const { award, status, outputs } = item;
  const transfers = fixed ? [fixed.rows[index]] : outputs;
  const mark = fixed && status !== 'ok' ? 'fixed' : status;
  const diff = fixed ? 0 : item.delta;
  return `<details class="record ${mark}" data-index="${index}">
    <summary>
      <span class="award">${icon('expand')}<b>${esc(award.award_id)}</b></span>
      <span class="winner">${esc(award.winner_id)}</span>
      <span class="amount">${money(award.amount_usd)}</span>
      ${connector(mark, transfers.length)}
      <span class="targets">${transfers.length ? transfers.slice(0, 2).map(row =>
        `<span><em>#${row.line}</em><span>${esc(row.payout_alias)}</span><b>${money(row.amount_usd)}</b></span>`).join('') :
        '<span class="absent">No transfer</span>'}
        ${transfers.length > 2 ? `<small>+ ${transfers.length - 2} more</small>` : ''}</span>
      <span class="diff ${diff < 0 ? 'negative' : diff > 0 ? 'positive' : ''}">${diff ? delta(diff) : '—'}</span>
    </summary>
    <div class="evidence"></div>
  </details>`;
}

workspace.addEventListener('toggle', event => {
  const detail = event.target;
  if (!detail.open || !detail.matches('.record')) return;
  const report = simulation || state.report;
  const { award, matches, outputs, status } = report.items[detail.dataset.index];
  const approval = !simulation && state.fixed?.approvals.find(a => a.winner_id === award.winner_id);
  const reason = status === 'missing' ? 'No directory entry. The inner join drops this award.' :
    status === 'duplicate' ? 'Each directory entry creates another transfer for the same award.' : 'One directory entry produces one transfer.';
  detail.querySelector('.evidence').innerHTML = `<div><b>awards.csv · line ${award.line}</b>${reason}</div>
    <div><b>directory.csv → original batch</b>${matches.map((m, i) => `<div>Line ${m.line} · ${esc(m.payout_alias)} → line ${outputs[i].line}</div>`).join('') || 'No matching line'}</div>
    ${approval ? `<div><b>approvals.csv · line ${approval.line}</b>${esc(approval.reference)} → ${esc(approval.approved_alias)}</div>` : ''}
    ${detail.dataset.located ? button('verify', icon('back') + 'Back to results', 'link') : ''}`;
}, true);

function modal(titleText, content) {
  dialog.innerHTML = `<div class="dialog-title"><h2 id="modal-title">${titleText}</h2>${button('close', icon('close') + '<span class="sr">Close</span>', 'plain')}</div>${content}`;
  if (!dialog.open) dialog.showModal();
}

dialog.addEventListener('close', () => {
  if (!dialog.open) dialog.replaceChildren();
});

function importer(focus) {
  const desc = { awards: 'Award ID, winner and amount', directory: 'Winner and payout alias', approvals: 'Only for missing or repeated matches' };
  modal('Import CSV files', `<p>Select awards and directory first. Changing either clears approvals and earlier results. Your files stay on this device.</p>
    ${sources.map((kind, i) => `<div class="source">
      <div><b>${i + 1}. ${kind}.csv</b><p>${esc(state.files[kind] || desc[kind])}${state.files[kind] && state.data[kind] ? ` <strong class="good">· ${state.data[kind].length} rows</strong>` : ''}</p>
      <code>${sample[kind].split('\n')[0]}</code></div>
      <label class="outline">${state.loading && !state.report ? 'Reading…' : 'Choose file'}<input class="sr" type="file" aria-label="Choose ${kind} CSV" data-kind="${kind}" accept=".csv,text/csv" ${(state.loading && !state.report) || (kind === 'approvals' && (state.sample || !state.report)) ? 'disabled' : ''}></label>
      ${state.errors[kind] ? failure(state.errors[kind]) : ''}</div>`).join('')}
    ${state.error ? failure(state.error) : ''}
    <p class="fine">UTF-8 · 4 MiB per file · 5,000 rows per source · 20,000 rows per batch. Use text fields for IDs and aliases. USD amounts must have at most two decimal places.</p>
    <details class="examples"><summary>Download example CSVs</summary><div>${[...sources, 'correct', 'naive', 'swapped'].map(k => button('example-' + k, k + '.csv', 'link')).join('')}</div></details>
    <div class="dialog-foot">${button('reset', 'Reset to sample', 'plain')}
    <button class="primary" data-action="close" ${!state.report || state.sample || state.loading ? 'disabled' : ''}>View reconciliation ${icon('arrow')}</button></div>`);
  if (focus) {
    const next = state.errors[focus] ? focus : sources.find(kind =>
      !state.data[kind] && (kind !== 'approvals' || (state.report && !state.fixed)));
    dialog.querySelector(next ? `[data-kind="${next}"]` : state.error ? '.dialog-title button' : '.dialog-foot .primary').focus();
  }
}

function reviewApprovals() {
  const { report, data } = state;
  const byWinner = new Map(report.items.filter(i => i.status !== 'ok').map(i => [i.award.winner_id, i.matches]));
  const approvals = data.approvals || [];
  const index = new Map(approvals.map(row => [row.winner_id, row]));
  let error = '';
  try { Core.checkApprovals(report, approvals); } catch (e) { error = e.message; }
  modal('Review approvals', `<p>${state.sample ? 'Synthetic approvals for this example.' : 'Check each approval against its source.'} One approval applies to all awards for that winner.</p>
    <div class="list-tools"></div>
    <div class="approval-list">
      <div class="approval head"><span>Winner</span><span>Directory aliases</span><span>Approved</span><span>Reference</span></div>
      <div class="rows"></div>
    </div>
    ${error ? failure(error) : ''}
    <p class="fine">Check approval references independently. File checks cannot confirm who owns an alias. No money moves.</p>
    <div class="dialog-foot">${button('close', 'Cancel', 'plain')}
    ${error ? button('import', 'Load approvals', 'primary') : button('apply', (byWinner.size > pageSize ? `Apply all ${byWinner.size} approvals ` : 'Apply approvals ') + icon('arrow'), 'primary')}</div>`);
  mountList(dialog, [...byWinner], ([winner, matches]) => {
    const approval = index.get(winner);
    return `<div class="approval"><b>${esc(winner)}</b><span>${matches.map(m => esc(m.payout_alias)).join('<br>') || 'Missing'}</span>
      <strong>${esc(approval?.approved_alias || '—')}</strong><span>${esc(approval?.reference || '—')}</span></div>`;
  }, ([winner, matches], query) => {
    const approval = index.get(winner);
    return [winner, approval?.approved_alias, approval?.reference].some(v => v?.toLowerCase().includes(query)) ||
      matches.some(m => m.payout_alias.toLowerCase().includes(query));
  }, 'Find winner, alias or reference');
}

async function loadFile(kind, file) {
  if (!file) return;
  announce('');
  const id = ++request;
  const batch = kind === 'batch';
  if (batch) {
    state.review = state.uploaded = null;
  } else {
    if (state.sample) state = { sample: false, files: {}, errors: {}, data: {} };
    if (kind !== 'approvals') {
      delete state.data.approvals;
      delete state.files.approvals;
      delete state.errors.approvals;
    }
    delete state.data[kind];
    delete state.errors[kind];
    state.files[kind] = file.name;
    simulation = experiment = null;
    tab = 'reconcile';
    state.report = state.fixed = state.review = state.uploaded = state.error = null;
  }
  state.loading = true;
  if (batch) render();
  else {
    workspace.innerHTML = '<p role="status">Reading file…</p>';
    for (const control of dialog.querySelectorAll('input, .dialog-foot .primary')) control.disabled = true;
  }
  try {
    if (file.size > 4 * 1024 * 1024) throw Error('File exceeds the 4 MiB limit.');
    const bytes = await file.arrayBuffer();
    if (id !== request) return;
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
    catch { throw Error('Invalid UTF-8. Save this file as UTF-8 CSV.'); }
    if (batch) inspect(text, file.name, 'Uploaded file');
    else state.data[kind] = CSV.parse(kind, text);
  } catch (e) {
    if (id !== request) return;
    if (batch) state.review = { error: e.message, name: file.name };
    else state.errors[kind] = e.message.startsWith(kind + '.csv') ? e.message : kind + '.csv · ' + e.message;
  }
  state.loading = false;
  if (batch) state.uploaded = state.review;
  else rebuild();
  render();
  if (!batch && dialog.open) importer(kind);
  if (batch && tab === 'verify' && !dialog.open) focusResult();
}

function inspect(text, name, source = 'Test copy') {
  let result;
  try {
    result = Core.verify(state.fixed, text);
  } catch (e) {
    state.review = { error: e.message, name };
    return;
  }
  state.review = { ...result, name, source };
  announce(result.ok ? 'Batch matches.' : 'Differences found.');
}

function sourceDownloads() {
  modal('Source CSVs', `<p>Save these three files alongside your exported batch to reproduce this example with the independent reviewer.</p>
    <div class="buttons">${sources.map(k => button('source-' + k, icon('download') + k + '.csv')).join('')}</div>
    <pre>python verify.py awards.csv directory.csv approvals.csv batch.csv</pre>
    <p class="fine">${state.sample === 'nea' ? 'NEA FY 2024 first-round recommendations, discipline report linked by the January 24 announcement. See NEA.md for the two PDFs and the extraction procedure.' : 'The published Code Olympics prize amounts are applied to fictional teams.'} All directory entries and approvals are synthetic.</p>`);
}

function findPanel() {
  if (!state.data.awards) return `<div class="empty"><h2>Choose an awards CSV to search for a hidden imbalance.</h2>${button('import', 'Import CSV')}</div>`;
  experiment ||= Cases.find(state.data.awards);
  const {winners, scanned, distinct, missing, duplicated, cents} = experiment;
  const explain = `We kept every winner’s awards together. We checked all ${winners} winners individually and paired the first ${scanned} of ${distinct} distinct combinations of award count and total. Larger groups were not searched.`;
  const side = (label, group, cls) => `<div><small>${label}</small>
    ${group.map(w => `<div class="proof-line"><b>${esc(w.id)}</b><span>${w.count} award${w.count === 1 ? '' : 's'}</span><span>${money(w.cents)}</span></div>`).join('')}
    <strong class="${cls}">Total · ${money(cents)}</strong></div>`;
  return `<section class="proof"><small>Directory experiment · ${state.data.awards.length} awards</small>
    ${cents === null ? '<h2>No equal groups found in this search</h2><p>Other errors, including destination swaps, can still pass a totals check.</p>' :
      `<h2>Different winners. Same number of rows and dollars.</h2>
       <p>Remove the directory entries on the left and repeat the entries on the right. A new synthetic directory will show the effect without changing your files.</p>
       <div class="sides">${side('Remove', missing, 'negative')}${side('Duplicate', duplicated, 'positive')}</div>
       ${button('trace-proof', 'Trace this simulation ' + icon('arrow'), 'primary')}`}
    <p class="fine">${explain}</p></section>`;
}

function chooseSwap() {
  const rows = state.fixed.rows;
  const next = rows.findIndex(row => row.payout_alias !== rows[0].payout_alias);
  const limit = 50;
  const long = rows.length > limit;
  modal('Swap any two destinations', `<p>Only a copy of the approved batch changes. Award IDs, winners and amounts stay fixed.</p>
    <div class="choices">${['First award', 'Second award'].map(label => `<div>
      <b>${label}</b>${long ? `<input type="search" aria-label="Search ${label.toLowerCase()}" placeholder="Find award, winner or alias">` : ''}
      <select aria-label="${label}"></select><small role="status"></small></div>`).join('')}</div>
    <p id="swap-message" role="alert"></p>
    <div class="dialog-foot">${button('close', 'Cancel', 'plain')}${button('run-swap', 'Test the swap', 'primary')}</div>`);
  const selects = [...dialog.querySelectorAll('select')];
  selects.forEach((select, side) => {
    const input = select.parentElement.querySelector('input');
    const update = () => {
      const query = input?.value.trim() || '';
      const selected = query ? rows.findIndex(r => r.award_id === query) : side ? next : 0;
      const indices = [];
      const lower = query.toLowerCase();
      for (let i = 0; i < rows.length && indices.length < limit; i++) {
        if (!query || matchRow(rows[i], lower)) indices.push(i);
      }
      if (selected !== -1 && !indices.includes(selected)) indices.unshift(selected);
      select.innerHTML = indices.map(i => {
        const r = rows[i];
        return `<option value="${i}" ${i === selected ? 'selected' : ''}>${esc(r.award_id)} · ${esc(r.winner_id)} → ${esc(r.payout_alias)}</option>`;
      }).join('');
      select.disabled = !indices.length;
      select.nextElementSibling.textContent = !indices.length ? 'No matching awards.' :
        long && indices.length >= limit ? 'Showing a selection. Enter the exact award ID to jump to it.' : '';
      dialog.querySelector('[data-action="run-swap"]').disabled = selects.some(s => s.disabled);
      dialog.querySelector('#swap-message').textContent = '';
    };
    if (long) input.oninput = update;
    select.onchange = () => dialog.querySelector('#swap-message').textContent = '';
    update();
  });
}

function checks(review) {
  const stages = [['Rows and total', review.totalsMatch], ['Award IDs, winners and amounts', review.awardsMatch], ['Aliases by award ID', review.aliasesMatch]];
  return `<div class="checks">${stages.map(([label, ok]) =>
    `<div><span>${label}</span><b class="${ok ? 'good' : 'negative'}">${icon(ok ? 'check' : 'error')}${ok ? 'Pass' : 'Fail'}</b></div>`).join('')}</div>`;
}

function verification() {
  const fixed = state.fixed;
  const top = title('Verify CSV', button('reconcile', icon('back') + 'Back to reconciliation', 'plain'));
  if (!fixed) return top + `<section class="empty"><h2>Resolve the source data first</h2>
    <p>A trusted list of awards and destinations is needed to check another file.</p>
    ${state.report && (state.report.missing || state.report.duplicated) && !state.errors.approvals ?
      button('review', 'Review approvals', 'primary') : button('import', 'Import CSV', 'primary')}</section>`;
  if (!state.review && !state.loading) inspect(fixed.csv, 'batch.csv', 'Approved preview');
  const result = state.review;
  const canSwap = fixed.rows.some(row => row.payout_alias !== fixed.rows[0].payout_alias);
  let html = top + `<section class="verify-tools">
    <label id="drop">${icon('upload')}<strong>Choose or drop a batch CSV</strong>
      <small>Checked against your source files · 4 MiB max</small><input type="file" class="sr" data-kind="batch" accept=".csv,text/csv"></label>
    <div><h2>Test the approved batch</h2><p>Try a change on a copy. Drop your saved CSV to check the actual file.</p>
    <div class="buttons">${state.sample === 'six' ? button('swap', icon('swap') + 'Swap two destinations', 'primary') : ''}
    ${canSwap ? button('choose-swap', 'Pick a pair') : ''}
    ${canTestOrder() ? button('order', 'Test row order') : ''}
    ${state.sample === 'nea' ? button('reports', 'Compare NEA reports', 'primary') : ''}
    ${button('restore', icon('reset') + 'Recheck approved CSV', 'plain')}</div></div></section>`;
  if (state.uploaded && result !== state.uploaded) {
    html += `<div class="uploaded">Previous upload · ${esc(state.uploaded.name)}
      ${button('uploaded', 'View uploaded result ' + icon('arrow'), 'link')}</div>`;
  }
  if (state.loading) return html + '<p role="status">Reading file…</p>';
  if (result.error) return html + failure(result.name + ' · ' + result.error);
  html += `<section class="review-result">
    <div class="decision ${result.ok ? 'pass' : 'hold'}"><div><b>${icon(result.ok ? 'check' : 'error')}${result.ok ? 'PASS' : 'REJECT'} · ${result.source.toUpperCase()}</b>
      <strong>${esc(result.name)}</strong></div>
      <strong>${result.rows.length} rows · ${money(result.total)} · ${result.uniqueIds} unique award IDs</strong>
    </div>
    ${checks(result)}
    ${result.reportCopy ? '<p class="report-note">NEA, Arts Education · PDF page 40. Comparing amounts by position with the same synthetic IDs and aliases. A document difference does not establish a payment error.</p>' : ''}
    <div class="result-body"><h2>${result.ok ? 'Every award and destination matches' : `${result.issues.length} difference${result.issues.length === 1 ? '' : 's'} found`}</h2>
    <div class="list-tools"></div><div class="rows"></div></div></section>
    ${result.reportCopy ? `<div class="comparison">${button('comparison', icon('download') + 'Comparison CSV · test only')}
      <p>Run verify.py with the three NEA source files and this comparison CSV to reproduce the mismatch. The original batch.csv still passes.</p></div>` :
      '<p class="hint">For a second implementation, run verify.py against the downloaded file and the three original CSVs. A match cannot prove account ownership.</p>'}`;
  return html;
}

function mountResult() {
  const result = state.review;
  const known = result.ok ? null : new Map(state.fixed.rows.map((row, i) => [row.award_id, i]));
  mountList(workspace.querySelector('.result-body'), result.ok ? result.rows : result.issues, (r, i) => {
    const index = known?.get(r.award_id);
    const id = index === undefined ? esc(r.award_id) :
      `<button class="link" data-action="locate" data-issue="${i}" data-index="${index}" aria-label="Trace ${esc(r.award_id)}">${esc(r.award_id)} ${icon('expand')}</button>`;
    return `<div class="line"><b>${id}</b><span>${r.line ? 'Line ' + r.line : 'Absent'}</span><span>${result.ok ?
      esc(r.winner_id) + ' · ' + money(r.amount_usd) + ' → ' + esc(r.payout_alias) : esc(r.reason)}</span></div>`;
  }, (r, query) => matchRow(r, query) || r.reason?.toLowerCase().includes(query),
    result.ok ? 'Find award, winner or alias' : 'Find award or issue', result.cursor);
}

function focusResult() {
  const result = workspace.querySelector('.review-result, .alert');
  result.tabIndex = -1;
  result.focus({ preventScroll: true });
  const rect = result.getBoundingClientRect();
  if (rect.top < 0 || rect.top + Math.min(rect.height, 380) > innerHeight) result.scrollIntoView();
}

function canTestOrder() {
  return !simulation && state.report?.duplicated && (state.sample || state.fixed);
}

function orderPanel() {
  const top = title('Directory order test', button('reconcile', icon('back') + 'Back to reconciliation', 'plain'));
  const { report } = state;
  const fixed = state.fixed || Core.repair(report, state.data.approvals);
  const test = state.order ||= { probe: Order.probe(report, fixed), swapped: false };
  const { probe, swapped } = test;
  if (!probe) return top + `<section class="empty"><h2>Only repeated copies of the same alias</h2>
    <p>Changing their order cannot change the first match. Duplicate transfers still require review.</p>
    ${button('reconcile', 'See the award trace', 'primary')}</section>`;

  const { before, after, winner, approved, affected, cents, choices, stable } = probe;
  const first = swapped ? after : before;
  const second = swapped ? before : after;
  let review;
  try { review = Core.verify(fixed, swapped ? probe.swappedCsv : probe.originalCsv); }
  catch (error) { return top + failure('First-match test copy · ' + error.message); }
  const reference = fixed.approvals.find(a => a.winner_id === winner).reference;
  const wrong = first.payout_alias !== approved;
  const line = (number, row) => `<div class="order-line"><span>${number}</span><code>${esc(row.winner_id)}</code><b>${esc(row.payout_alias)}</b></div>`;
  const count = affected.length;
  const pick = choices.length > 1 ? `<label>Winner <select id="order-winner">
    ${choices.map((id, i) => `<option value="${i}" ${winner === id ? 'selected' : ''}>${esc(id)}</option>`).join('')}
  </select></label>` : '';
  const summary = review.ok ? 'This ordering happens to match.' :
    `${review.issues.length} wrong destination${review.issues.length === 1 ? '' : 's'} in this batch.`;
  const run = state.fixed ? button('order-check', 'Verify this copy ' + icon('arrow')) :
    button('review', 'Review approvals to verify ' + icon('arrow'));
  let html = top + `<section class="order-panel">
    <div class="order-question"><div><small>${esc(winner)} · ${count === 1 ? 'Award ' + esc(affected[0].award_id) : count + ' awards'}</small>
      <h2>Where does ${money(cents)} go if you reorder two lines?</h2></div>${pick}</div>
    <div class="order-grid">
      <div class="order-source">
        <div class="order-caption"><b>directory.csv</b><span>${swapped ? 'Reordered copy' : 'Original order'}</span></div>
        ${line(before.line, first)}${line(after.line, second)}
        ${button('order-flip', icon('swap') + (swapped ? 'Restore line order' : `Swap lines ${before.line} and ${after.line}`), 'primary')}
      </div>
      <div class="order-paths">
        <div class="order-path ${wrong ? 'hold' : 'pass'}">
          <div><b>First match</b><small>Take the first alias in the file</small></div>
          <strong>${esc(first.payout_alias)}</strong><span>${icon(wrong ? 'error' : 'check')}${wrong ? 'Wrong alias' : 'Matches'}</span>
        </div>
        <div class="order-path ${stable ? 'pass' : 'hold'}">
          <div><b>By approval</b><small>Reference · ${esc(reference)}</small></div>
          <strong>${esc(approved)}</strong><span>${icon(stable ? 'check' : 'error')}${stable ? 'Unchanged' : 'Changed'}</span>
        </div>
      </div>
    </div>
    <div class="order-verdict"><div><small>First match · whole batch</small>
      <b>${review.rows.length} rows · ${money(review.total)} · ${summary}</b></div>${run}</div>
    ${checks(review)}
  </section>
  <p class="hint">Only complete directory rows move. Both methods use approvals for missing entries. First match ignores approvals when multiple aliases exist. Your files stay unchanged.</p>`;
  const exposure = test.exposure ||= Order.exposure(report, fixed);
  const share = `${exposure.numerator}/${exposure.denominator}`;
  if (state.sample === 'six') {
    const stats = test.stats ||= Order.census(report, fixed);
    const bar = (label, passed) => `<div class="order-bar"><b>${label}</b><div><i style="width:${100 * passed / stats.orders}%"></i></div><span>${passed} pass · ${stats.orders - passed} fail</span></div>`;
    html += `<section class="order-stats"><h2>Same ${report.directory.length} records. All ${stats.orders} orders.</h2>
      <p>${stats.totals_passed} orders preserve the count and total. Picking the first match produces ${stats.distinct_outputs} different batches.</p>
      ${bar('First match', stats.first_passed)}${bar('By approval', stats.approved_passed)}
      <details><summary>Why does only ${share} pass? Reproduce with SQLite</summary>
        <p>For each of the ${exposure.winners} winners with competing aliases, the approved alias must come first. Under a uniform shuffle, multiply each winner’s fraction of approved rows. That gives ${stats.first_passed} of ${stats.orders} orders.</p>
        <p>Run <code>python order_probe.py</code> in the repository. SQLite independently runs both lookups for each order. This page calculates the counts in JavaScript. They describe this example only.</p>
      </details></section>`;
  } else {
    const {distinct, winners, awards, cents} = exposure;
    const digits = String(distinct).length;
    html += `<section class="order-stats"><h2>${digits > 18 ? 'A ' + digits + '-digit number of' : distinct} possible first-match batches</h2>
      <p>${awards} award${awards === 1 ? '' : 's'} for ${winners} winner${winners === 1 ? '' : 's'} could change destination (${money(cents)} in total).</p>
      <details ${share.length < 40 ? 'open' : ''}><summary>How many directory orders agree with approvals?</summary>
        <p>First match agrees in <b>${share}</b> of all orders. By approval gives the same batch in every order.</p>
        ${digits > 18 ? `<p>Exact number of possible batches · ${distinct}</p>` : ''}
        <p>Count every row order equally. For each winner, divide rows with the approved alias by all matching rows. Multiply these fractions once per winner. Missing entries use approvals in both methods.</p>
      </details></section>`;
  }
  return html;
}

function checkOrderCopy() {
  const { probe, swapped } = state.order;
  request++;
  state.loading = false;
  inspect(swapped ? probe.swappedCsv : probe.originalCsv,
    swapped ? `First match · swapped lines ${probe.before.line} and ${probe.after.line}` : 'First match · original directory');
  show('verify');
  focusResult();
}

function experiments() {
  const top = title('Experiments', `<div class="order-links">
    ${canTestOrder() ? button('order', icon('swap') + 'Test row order') : ''}
    ${button('reconcile', icon('back') + 'Back to reconciliation', 'plain')}</div>`);
  if (state.sample !== 'six') return top + findPanel();
  if (!experiment) {
    const fixed = Core.repair(state.report, state.data.approvals);
    experiment = { fixed, counts: Core.counts(state.report.awards), perms: Core.permutations(fixed) };
  }
  const { counts, perms } = experiment;
  return top + `<div class="labs">
    <section><small>01 &nbsp; / &nbsp; Directory matches</small>
    <h2>Can missing awards hide in the total?</h2>
    <p>Give each winner zero, one or two matches. Keep only batches with ${state.report.awards.length} rows and ${money(state.report.total)}.</p>
    <div class="stats"><div>${counts.tested}<small>Tested</small></div><div>${counts.passed}<small>Look right</small></div><div>${counts.incorrect}<small>Still wrong</small></div></div>
    <p>Pick a pattern to trace it in an isolated simulation.</p>
    <div class="patterns"><div>${state.report.awards.map(a => `<span>${esc(a.winner_id)}</span>`).join('')}<span>Result</span></div>
    ${counts.patterns.map((p, i) => `<button data-action="pattern-${i}">${p.map(n => `<span class="n${n}">${n}</span>`).join('')}
      <b>${p.every(n => n === 1) ? 'Correct' : p.every((n, j) => n === state.report.items[j].matches.length) ? 'Same counts' : 'Mismatch'}${icon('expand')}</b></button>`).join('')}</div></section>
    <section><small>02 &nbsp; / &nbsp; Destination permutations</small>
    <h2>What if every award ID is unique?</h2>
    <p>Reassign the approved aliases in every possible order. Keep each award ID, winner and amount unchanged.</p>
    <div class="stats"><div>${perms.tested}<small>Tested</small></div><div>${perms.passed}<small>Look right</small></div><div>${perms.incorrect}<small>Still wrong</small></div></div>
    <p>Only ${perms.tested - perms.incorrect} arrangement matches all expected destinations.</p>
    <div class="hist">${perms.histogram.map((count, i) => `<div><span>${i} wrong</span><span><i style="width:${100 * count / Math.max(...perms.histogram)}%"></i></span><b>${count}</b></div>`).join('')}</div>
    ${state.fixed ? button('swap', icon('swap') + 'Swap two destinations', 'primary') : button('review', 'Review approvals to try a swap ' + icon('arrow'))}</section></div>
    <p class="hint">Exhaustive for these synthetic awards and these two experiments only. These counts do not estimate real-world error rates.</p>`;
}


function save(name, text) {
  const type = name.endsWith('.csv') ? 'text/csv' : 'application/json';
  const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function saveExample(name) {
  if (sources.includes(name)) return save(name + '.csv', sample[name]);
  const report = Core.join(CSV.parse('awards', sample.awards), CSV.parse('directory', sample.directory));
  const fixed = Core.repair(report, CSV.parse('approvals', sample.approvals));
  const text = name === 'naive' ? CSV.write('batch', report.rows) : name === 'swapped' ? Core.swap(fixed) : fixed.csv;
  save(name + '.csv', text);
}

document.addEventListener('change', event => {
  const input = event.target;
  if (input.matches('.case-picker')) return reset(input.value);
  if (input.id === 'order-winner') {
    const id = state.order.probe.choices[Number(input.value)];
    const fixed = state.fixed || Core.repair(state.report, state.data.approvals);
    state.order.probe = Order.probe(state.report, fixed, id);
    state.order.swapped = false;
    render();
    workspace.querySelector('#order-winner')?.focus({ preventScroll: true });
  }
  if (input.dataset.kind) loadFile(input.dataset.kind, input.files[0]);
});
workspace.addEventListener('dragover', event => {
  const zone = event.target.closest('#drop');
  if (zone) {
    event.preventDefault();
    zone.classList.add('over');
  }
});
workspace.addEventListener('dragleave', event => {
  const zone = event.target.closest('#drop');
  if (zone && !zone.contains(event.relatedTarget)) zone.classList.remove('over');
});
workspace.addEventListener('drop', event => {
  if (event.target.closest('#drop')) {
    event.preventDefault();
    event.target.closest('#drop').classList.remove('over');
    loadFile('batch', event.dataTransfer.files[0]);
  }
});

document.querySelector('#brand').addEventListener('click', event => {
  event.preventDefault();
  show('reconcile');
});

document.addEventListener('click', event => {
  const action = event.target.closest('button')?.dataset.action;
  if (!action) return;
  if (action.startsWith('source-')) {
    const kind = action.slice(7);
    return save(kind + '.csv', CSV.write(kind, state.data[kind]));
  }
  if (action.startsWith('example-')) return saveExample(action.slice(8));
  if (action.startsWith('pattern-')) {
    const pattern = experiment.counts.patterns[Number(action.slice(8))];
    simulation = Core.join(state.report.awards, Core.simulate(experiment.fixed, pattern));
    filter = false;
    return show('reconcile');
  }
  switch (action) {
    case 'reset':
      dialog.close();
      reset();
      break;
    case 'trace-proof': {
      const { awards } = state.data;
      const input = Cases.inject(awards, experiment);
      simulation = Core.join(awards, CSV.parse('directory', input.directory));
      filter = true;
      show('reconcile');
      break;
    }
    case 'order':
      show('order');
      break;
    case 'order-flip': {
      state.order.swapped = !state.order.swapped;
      render();
      workspace.querySelector('[data-action="order-flip"]')?.focus({ preventScroll: true });
      announce(workspace.querySelector('.order-verdict b')?.textContent || 'Cannot read this test copy.');
      break;
    }
    case 'order-check':
      checkOrderCopy();
      break;
    case 'sources':
      sourceDownloads();
      break;
    case 'return':
      simulation = null;
      filter = state.sample === 'nea';
      show('reconcile');
      break;
    case 'experiments':
      if (simulation) filter = state.sample === 'nea';
      simulation = null;
      show(action);
      break;
    case 'reconcile':
    case 'verify':
      if (action === 'verify' && tab === 'order' && state.fixed && state.order?.probe) checkOrderCopy();
      else show(action);
      break;
    case 'import':
      importer();
      break;
    case 'close':
      dialog.close();
      break;
    case 'review':
      reviewApprovals();
      break;
    case 'apply':
      try { apply(); }
      catch (error) {
        state.error = error.message;
        dialog.close();
        show('reconcile');
        break;
      }
      dialog.close();
      filter = state.sample === 'nea';
      if (tab === 'order') {
        checkOrderCopy();
        break;
      }
      show(tab === 'reconcile' ? 'reconcile' : 'verify');
      announce('Approvals applied. All awards verified.');
      break;
    case 'undo':
      announce('');
      request++;
      state.loading = false;
      state.order = state.fixed = state.review = state.uploaded = null;
      show('reconcile');
      break;
    case 'download':
      save('batch.csv', state.fixed.csv);
      workspace.querySelector('.actions span').innerHTML = icon('check') + 'Open Verify CSV to check the file you saved.';
      workspace.querySelector('.actions [data-action="verify"]').className = 'primary';
      announce('Download requested. Open Verify CSV to check the saved file.');
      break;
    case 'audit':
      save('audit.json', JSON.stringify(Core.audit(state.report, state.fixed), null, 2));
      break;
    case 'choose-swap':
      chooseSwap();
      break;
    case 'run-swap': {
      const [first, second] = Array.from(dialog.querySelectorAll('select'), select => state.fixed.rows[select.value].award_id);
      let text;
      try { text = Core.swap(state.fixed, first, second); }
      catch (error) { dialog.querySelector('#swap-message').textContent = error.message; break; }
      request++;
      state.loading = false;
      dialog.close();
      inspect(text, 'Swapped copy · ' + first + ' ↔ ' + second);
      show('verify');
      focusResult();
      break;
    }
    case 'uploaded':
      state.review = state.uploaded;
      announce('');
      show('verify');
      focusResult();
      break;
    case 'locate': {
      const { index, issue } = event.target.closest('button').dataset;
      state.review.cursor = {
        issue,
        query: workspace.querySelector('[type="search"]')?.value,
        startPage: workspace.querySelector('.pager input')?.valueAsNumber || 1
      };
      filter = false;
      show('reconcile', Number(index));
      break;
    }
    case 'comparison':
      save('NEA-comparison-only.csv', Cases.revision(state.fixed, NEA.updated));
      break;
    case 'reports':
      request++;
      state.loading = false;
      inspect(Cases.revision(state.fixed, NEA.updated), 'NEA · updated.pdf vs 01.24.24.pdf');
      state.review.reportCopy = true;
      show('verify');
      focusResult();
      break;
    case 'swap':
    case 'restore':
      request++;
      state.loading = false;
      if (action === 'swap') inspect(Core.swap(state.fixed), 'Swapped copy · A05 ↔ A06');
      else inspect(state.fixed.csv, 'batch.csv', 'Approved preview');
      show('verify');
      focusResult();
      break;
  }
});

const initialCase = new URLSearchParams(location.search).get('case');
reset(initialCase === 'nea' || initialCase === 'cup' ? initialCase : 'six');
if (initialCase === 'order') show('order');
