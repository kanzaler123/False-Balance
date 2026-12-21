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
const money = cents => '$' + Math.floor(Math.abs(cents) / 100).toLocaleString('en-US') + '.' + String(Math.abs(cents) % 100).padStart(2, '0');
const delta = n => (n < 0 ? '−' : n ? '+' : '') + money(n);
const button = (action, label, cls = 'outline') => `<button class="${cls}" data-action="${action}">${label}</button>`;
const failure = msg => `<p class="alert" role="alert">${icon('error')}<span>${esc(msg)}</span></p>`;
const announce = message => document.querySelector('#notice').textContent = message;

let state, page, filter, tab, simulation, experiment, request = 0;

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
  state.report = state.fixed = state.review = state.error = null;
  page = 0;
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

function show(next) {
  if (next !== tab) page = 0;
  tab = next;
  render();
  workspace.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function render() {
  for (const el of document.querySelectorAll('nav button')) {
    el.setAttribute('aria-current', el.dataset.action === tab ? 'page' : 'false');
  }
  document.querySelector('[data-action="import"]').disabled = Boolean(simulation);
  document.querySelector('nav [data-action="verify"]').disabled = Boolean(simulation);
  workspace.innerHTML = tab === 'experiments' ? experiments() : tab === 'verify' ? verification() : reconcile();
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

function pager(count) {
  return count <= pageSize ? '' : `<div class="pager"><button class="outline" data-action="prev" ${page === 0 ? 'disabled' : ''}>Previous</button>
    <span>${page + 1} / ${Math.ceil(count / pageSize)}</span>
    <button class="outline" data-action="next" ${(page + 1) * pageSize >= count ? 'disabled' : ''}>Next</button></div>`;
}

function reconcile() {
  const report = simulation || state.report;
  const fixed = !simulation && state.fixed;
  const action = simulation ? button('return', icon('back') + 'Return to original batch') :
    state.data.awards ? button('experiments', icon('flask') + (state.sample === 'six' ? 'Find other batches that look correct' : 'Find a hidden imbalance'), 'link') :
    button('import', icon('file') + 'Manage files');
  let html = title('Payout reconciliation', action);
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
    </div></section>`;
  if (fixed) {
    html += `<div class="actions"><span>${icon('check')} Generated CSV checked against the expected awards.</span><div>
    ${count ? button('undo', icon('reset') + 'Undo', 'plain') : ''}
    ${button('audit', icon('download') + 'Audit JSON')}
    ${button('verify', 'Verify CSV ' + icon('arrow'))}</div></div>`;
  }
  const items = report.items.map((item, index) => ({ item, index })).filter(({item}) => !filter || item.status !== 'ok');
  const visible = items.slice(page * pageSize, (page + 1) * pageSize);
  html += `<section class="trace">
    <div class="tracebar"><h2>Award trace</h2>
      <div class="seg">${button('all', `All ${awards.length}`, !filter ? 'selected' : '')}
        ${count ? button('exceptions', `${fixed ? 'Corrected' : 'Exceptions'} ${count}`, filter ? 'selected' : '') : ''}</div>
    </div>
    <div class="sheet">
      <div class="columns" aria-hidden="true"><span>Award</span><span>Winner</span><span>Amount</span><span>${fixed ? 'Resolution' : 'Directory match'}</span>
      <span>Transfer · alias</span><span>Amount</span><span>Change</span></div>
      ${visible.map(({ item, index }) => traceRow(item, index, fixed)).join('')}
      <div class="total"><div>${fixed ? 'Before repair' : 'Difference'}<span>${fixed ? 'Was missing' : 'Missing'} <b class="negative">${delta(-missingAmount)}</b></span>
      <span>${fixed ? 'Was extra' : 'Extra'} <b class="positive">${delta(extraAmount)}</b></span></div><span>Net <b>${delta(batchTotal - total)}</b></span></div>
    </div>
    ${pager(items.length)}
    <p class="hint">${icon('expand')} Select an award to inspect source lines. ${!fixed && balanced && count ? 'The totals match because missing and extra payments cancel out.' : ''}</p>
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
    ${approval ? `<div><b>approvals.csv · line ${approval.line}</b>${esc(approval.reference)} → ${esc(approval.approved_alias)}</div>` : ''}`;
}, true);

function modal(titleText, content) {
  dialog.innerHTML = `<div class="dialog-title"><h2 id="modal-title">${titleText}</h2>${button('close', icon('close') + '<span class="sr">Close</span>', 'plain')}</div>${content}`;
  if (!dialog.open) dialog.showModal();
}

function importer() {
  const desc = { awards: 'Award ID, winner and amount', directory: 'Winner and payout alias', approvals: 'Only for missing or repeated matches' };
  modal('Import CSV files', `<p>Select awards and directory first. Changing either clears approvals and earlier results. Your files stay on this device.</p>
    ${sources.map((kind, i) => `<div class="source">
      <div><b>${i + 1}. ${kind}.csv</b><p>${esc(state.files[kind] || desc[kind])}</p>
      <code>${sample[kind].split('\n')[0]}</code></div>
      <label class="outline">${state.loading && !state.report ? 'Reading…' : 'Choose file'}<input class="sr" type="file" aria-label="Choose ${kind} CSV" data-kind="${kind}" accept=".csv,text/csv" ${(state.loading && !state.report) || (kind === 'approvals' && (state.sample || !state.report)) ? 'disabled' : ''}></label>
      ${state.errors[kind] ? failure(state.errors[kind]) : ''}</div>`).join('')}
    ${state.error ? failure(state.error) : ''}
    <p class="fine">UTF-8 · 4 MiB per file · 5,000 rows per source · 20,000 rows per batch. Use text fields for IDs and aliases. USD amounts must have at most two decimal places.</p>
    <details class="examples"><summary>Download example CSVs</summary><div>${[...sources, 'correct', 'naive', 'swapped'].map(k => button('example-' + k, k + '.csv', 'link')).join('')}</div></details>
    <div class="dialog-foot">${button('reset', 'Reset to sample', 'plain')}
    <button class="primary" data-action="close" ${!state.report || state.sample || state.loading ? 'disabled' : ''}>View reconciliation ${icon('arrow')}</button></div>`);
}

function reviewApprovals() {
  const { report, data } = state;
  const byWinner = new Map(report.items.filter(i => i.status !== 'ok').map(i => [i.award.winner_id, i.matches]));
  const approvals = data.approvals || [];
  const index = new Map(approvals.map(row => [row.winner_id, row]));
  let error = '';
  try { Core.repair(report, approvals); } catch (e) { error = e.message; }
  modal('Review approvals', `<p>${state.sample ? 'Synthetic approvals for this example.' : 'Check each approval against its source.'} One approval applies to all awards for that winner.</p>
    <div class="approval-list">
      <div class="approval head"><span>Winner</span><span>Directory aliases</span><span>Approved</span><span>Reference</span></div>
      ${Array.from(byWinner, ([winner, matches]) => {
        const approval = index.get(winner);
        return `<div class="approval"><b>${esc(winner)}</b><span>${matches.map(m => esc(m.payout_alias)).join('<br>') || 'Missing'}</span>
          <strong>${esc(approval?.approved_alias || '—')}</strong><span>${esc(approval?.reference || '—')}</span></div>`;
      }).join('')}
    </div>
    ${error ? failure(error) : ''}
    <p class="fine">The file supplies the trusted aliases. False Balance checks consistency but cannot authenticate the approvals or confirm who owns an alias. No money moves.</p>
    <div class="dialog-foot">${button('close', 'Cancel', 'plain')}
    ${error ? button('import', 'Load approvals', 'primary') : button('apply', 'Apply approvals ' + icon('arrow'), 'primary')}</div>`);
}

async function loadFile(kind, file) {
  if (!file) return;
  announce('');
  const id = ++request;
  const batch = kind === 'batch';
  if (batch) {
    state.review = null;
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
    state.report = state.fixed = state.review = state.error = null;
  }
  state.loading = true;
  page = 0;
  render();
  if (!batch) importer();
  try {
    if (file.size > 4 * 1024 * 1024) throw Error('File exceeds the 4 MiB limit.');
    const bytes = await file.arrayBuffer();
    if (id !== request) return;
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
    catch { throw Error('Invalid UTF-8. Save this file as UTF-8 CSV.'); }
    if (batch) inspect(text, file.name);
    else state.data[kind] = CSV.parse(kind, text);
  } catch (e) {
    if (id !== request) return;
    if (batch) state.review = { error: e.message, name: file.name };
    else state.errors[kind] = e.message.startsWith(kind + '.csv') ? e.message : kind + '.csv · ' + e.message;
  }
  state.loading = false;
  if (!batch) {
    rebuild();
    if (dialog.open) importer();
  }
  render();
}

function inspect(text, name) {
  page = 0;
  let result;
  try {
    result = Core.verify(state.fixed, text);
  } catch (e) {
    state.review = { error: e.message, name };
    return;
  }
  state.review = { ...result, name };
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
  experiment = Cases.find(state.data.awards);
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
  const select = (label, selected) => `<label>${label}<select aria-label="${label}">
    ${rows.map((r, i) => `<option value="${i}" ${i === selected ? 'selected' : ''}>${esc(r.award_id)} · ${esc(r.winner_id)} → ${esc(r.payout_alias)}</option>`).join('')}
    </select></label>`;
  modal('Swap any two destinations', `<p>Only a copy of the approved batch changes. Award IDs, winners and amounts stay fixed.</p>
    <div class="choices">${select('First award', 0)}${select('Second award', next)}</div>
    <p id="swap-message" role="alert"></p>
    <div class="dialog-foot">${button('close', 'Cancel', 'plain')}${button('run-swap', 'Test the swap', 'primary')}</div>`);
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
  if (!state.review && !state.loading) inspect(fixed.csv, 'Generated preview · batch.csv');
  const result = state.review;
  const canSwap = fixed.rows.some(row => row.payout_alias !== fixed.rows[0].payout_alias);
  let html = top + `<section class="verify-tools">
    <label id="drop">${icon('upload')}<strong>Choose or drop a batch CSV</strong>
      <small>Checked against your source files · 4 MiB max</small><input type="file" class="sr" data-kind="batch" accept=".csv,text/csv"></label>
    <div><h2>Check a copy</h2><p>Choose your saved CSV to check the actual file. The preview and test copy stay in memory.</p>
    <div class="buttons">${state.sample === 'six' ? button('swap', icon('swap') + 'Swap two destinations') : ''}
    ${canSwap ? button('choose-swap', 'Pick a pair') : ''}
    ${state.sample === 'nea' ? button('reports', 'Compare NEA reports', 'primary') : ''}
    ${button('restore', icon('reset') + 'Restore &amp; recheck', 'plain')}</div></div></section>`;
  if (state.loading) return html + '<p role="status">Reading file…</p>';
  if (result.error) return html + failure(result.name + ' · ' + result.error);
  const ids = new Set(result.rows.map(r => r.award_id));
  const records = result.ok ? result.rows : result.issues;
  html += `<section class="review-result">
    <div class="decision ${result.ok ? 'pass' : 'hold'}"><div><b>${icon(result.ok ? 'check' : 'error')}${result.ok ? 'PASS' : 'REJECT'}</b>
      <strong>${esc(result.name)}</strong></div>
      <strong>${result.rows.length} rows · ${money(result.total)} · ${ids.size} unique award IDs</strong>
    </div>
    ${checks(result)}
    ${result.reportCopy ? '<p class="report-note">NEA, Arts Education · PDF page 40. Comparing amounts by position with the same synthetic IDs and aliases. A document difference does not establish a payment error.</p>' : ''}
    <div class="result-body"><h2>${result.ok ? 'Every award and destination matches' : `${result.issues.length} difference${result.issues.length === 1 ? '' : 's'} found`}</h2>
    ${records.slice(page * pageSize, (page + 1) * pageSize).map(r =>
      `<div class="line"><b>${esc(r.award_id)}</b><span>${r.line ? 'Line ' + r.line : 'Absent'}</span><span>${result.ok ?
        esc(r.winner_id) + ' · ' + money(r.amount_usd) + ' → ' + esc(r.payout_alias) : esc(r.reason)}</span></div>`).join('')}
    ${pager(records.length)}</div></section>
    ${result.reportCopy ? `<div class="comparison">${button('comparison', icon('download') + 'Comparison CSV · test only')}
      <p>Run verify.py with the three NEA source files and this comparison CSV to reproduce the mismatch. The original batch.csv still passes.</p></div>` :
      '<p class="hint">For a second implementation, run verify.py against the downloaded file and the three original CSVs. A match cannot prove account ownership.</p>'}`;
  return html;
}

function experiments() {
  const top = title('Experiments', button('reconcile', icon('back') + 'Back to reconciliation', 'plain'));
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
  if (input.dataset.kind) loadFile(input.dataset.kind, input.files[0]);
});
workspace.addEventListener('dragover', event => {
  if (event.target.closest('#drop')) event.preventDefault();
});
workspace.addEventListener('drop', event => {
  if (event.target.closest('#drop')) {
    event.preventDefault();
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
    case 'sources':
      sourceDownloads();
      break;
    case 'return':
      simulation = null;
      filter = state.sample === 'nea';
      page = 0;
      show('reconcile');
      break;
    case 'experiments':
      if (simulation) filter = state.sample === 'nea';
      simulation = null;
      show(action);
      break;
    case 'reconcile':
    case 'verify':
      show(action);
      break;
    case 'all':
    case 'exceptions':
      filter = action === 'exceptions';
      page = 0;
      render();
      break;
    case 'prev':
    case 'next':
      page += action === 'prev' ? -1 : 1;
      show(tab);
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
      apply();
      dialog.close();
      filter = state.sample === 'nea';
      page = 0;
      show('reconcile');
      announce('Approvals applied. All awards verified.');
      break;
    case 'undo':
      announce('');
      request++;
      state.loading = false;
      state.fixed = state.review = null;
      show('reconcile');
      break;
    case 'download':
      save('batch.csv', state.fixed.csv);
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
      break;
    case 'swap':
    case 'restore':
      request++;
      state.loading = false;
      if (action === 'swap') inspect(Core.swap(state.fixed), 'Swapped copy · A05 ↔ A06');
      else inspect(state.fixed.csv, 'Generated preview · batch.csv');
      show('verify');
      break;
  }
});

const initialCase = new URLSearchParams(location.search).get('case');
reset(initialCase === 'nea' || initialCase === 'cup' ? initialCase : 'six');
