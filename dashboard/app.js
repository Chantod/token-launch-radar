// Token Radar dashboard: board, detail view, live-token view, filters. Static page, no network.
// Reads window.RADAR from data.js, written by main.ts from the same board.json the gate reads,
// so the page, the screenshots and the board always agree.

(function () {
  'use strict';
  var D = window.RADAR;
  if (!D) {
    document.getElementById('board').innerHTML = '<p class="empty">No radar data loaded.</p>';
    return;
  }

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var money = function (n) {
    if (n == null) return '—';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + n;
  };
  var moneyFull = function (n) {
    return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  };
  var pct = function (n) {
    if (n == null) return '—';
    var cls = n > 0 ? 'up' : n < 0 ? 'down' : 'flat';
    return '<span class="' + cls + '">' + (n > 0 ? '+' : '') + n.toFixed(1) + '%</span>';
  };
  var ageText = function (d) {
    if (d == null) return 'unknown';
    if (d < 30) return d + 'd';
    if (d < 365) return Math.round(d / 30) + 'mo';
    return (d / 365).toFixed(1) + 'y';
  };
  // ---- bear–bull range and farm verdict (v2) --------------------------------
  // The range is implied × 0.5 to × 2.0, calibrated to the holdout median miss (~93%:
  // the typical error is about a factor of two). Rows from a regenerated data.js carry
  // range_low_usd / range_high_usd; older data.js falls back to the same factors here.
  var GAS_USD = 20;
  var rangeLow = function (r) {
    if (r.range_low_usd != null) return r.range_low_usd;
    var bear = (D.model && D.model.range_bear) || 0.5;
    return Math.max(1, Math.round(r.implied_value_usd * bear));
  };
  var rangeHigh = function (r) {
    if (r.range_high_usd != null) return r.range_high_usd;
    var bull = (D.model && D.model.range_bull) || 2.0;
    return Math.round(r.implied_value_usd * bull);
  };
  var netText = function (n) {
    return (n >= 0 ? '+$' : '−$') + Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  };
  // Expected share of the launch value for a deposit, pro-rata by TVL, minus the gas to
  // run the six-step farm plan (about $20: first tx, setup, and weekly actions).
  var farmNet = function (r, dep) {
    var share = Math.min(r.implied_value_usd * dep / r.tvl_usd, r.implied_value_usd);
    return share - GAS_USD;
  };
  var verdictFor = function (r, dep) {
    var n = farmNet(r, dep);
    return n >= 100 ? 'FARM' : n > 0 ? 'THIN' : 'SKIP';
  };
  var verdictBadge = function (v) {
    return '<span class="badge v-' + v.toLowerCase() + '">' + v + '</span>';
  };

  // ---- header stats -------------------------------------------------------
  $('stats').innerHTML =
    stat(money(D.rows[0] ? D.rows[0].implied_value_usd : 0), 'Top implied value') +
    stat(String(D.board_size), 'Protocols ranked') +
    stat(String(D.watchlist_size), 'Watchlist covered') +
    stat(String(D.early_size), 'Early finds') +
    stat(D.as_of, 'Snapshot date');
  function stat(v, label) {
    return '<div class="stat"><b>' + esc(v) + '</b><span>' + esc(label) + '</span></div>';
  }
  $('source').textContent = D.source + ' · floor ' + moneyFull(D.floor_usd) + ' · ' +
    D.rows.length + ' rows ranked by model ' + D.model_version + '.';

  // ---- filter controls ----------------------------------------------------
  var catSel = $('cat'), chainSel = $('chain');
  D.categories.forEach(function (c) { catSel.add(new Option(c === '(none)' ? 'No category' : c, c)); });
  D.chains.forEach(function (c) { chainSel.add(new Option(c, c)); });

  var state = { view: 'board', q: '', cat: '', chain: '', minTvl: 0, wl: false, sort: 'implied', detail: null, dep: 250, verdict: '' };
  var SORTS = {
    implied: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
    tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
    growth: function (a, b) { return (b.change_7d == null ? -1e9 : b.change_7d) - (a.change_7d == null ? -1e9 : a.change_7d); },
    age: function (a, b) { return (b.age_days == null ? -1 : b.age_days) - (a.age_days == null ? -1 : a.age_days); },
    multiple: function (a, b) { return b.comparable_multiple - a.comparable_multiple; },
    impliedTvl: function (a, b) { return b.implied_tvl - a.implied_tvl; },
    name: function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; },
  };

  function readHash() {
    // A new hash is a whole new state: reset first, so a key the hash drops (detail, wl)
    // does not linger from the page's previous state.
    state.view = 'board'; state.q = ''; state.cat = ''; state.chain = '';
    state.minTvl = 0; state.wl = false; state.sort = 'implied'; state.detail = null;
    state.dep = 250; state.verdict = '';
    var h = location.hash.replace(/^#/, '');
    if (!h) return;
    h.split('&').forEach(function (pair) {
      var kv = pair.split('=');
      var k = decodeURIComponent(kv[0] || ''), v = decodeURIComponent(kv[1] || '');
      if (k === 'view' && (v === 'board' || v === 'live' || v === 'method')) state.view = v;
      else if (k === 'q') state.q = v;
      else if (k === 'cat') state.cat = v;
      else if (k === 'chain') state.chain = v;
      else if (k === 'minTvl') state.minTvl = Number(v) || 0;
      else if (k === 'wl') state.wl = v === '1';
      else if (k === 'sort' && SORTS[v]) state.sort = v;
      else if (k === 'detail') state.detail = v;
      else if (k === 'dep') state.dep = [100, 250, 1000].indexOf(Number(v)) >= 0 ? Number(v) : 250;
      else if (k === 'verdict') state.verdict = (v === 'FARM' || v === 'THIN' || v === 'SKIP') ? v : '';
    });
  }
  function writeHash() {
    var parts = [];
    if (state.view !== 'board') parts.push('view=' + state.view);
    if (state.q) parts.push('q=' + encodeURIComponent(state.q));
    if (state.cat) parts.push('cat=' + encodeURIComponent(state.cat));
    if (state.chain) parts.push('chain=' + encodeURIComponent(state.chain));
    if (state.minTvl) parts.push('minTvl=' + state.minTvl);
    if (state.wl) parts.push('wl=1');
    if (state.sort !== 'implied') parts.push('sort=' + state.sort);
    if (state.detail) parts.push('detail=' + encodeURIComponent(state.detail));
    if (state.dep !== 250) parts.push('dep=' + state.dep);
    if (state.verdict) parts.push('verdict=' + state.verdict);
    var h = parts.length ? '#' + parts.join('&') : '#';
    if (location.hash !== h) history.replaceState(null, '', h);
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var rows = D.rows.filter(function (r) {
      if (state.wl && !r.on_watchlist) return false;
      if (state.cat && (r.category || '(none)') !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (r.tvl_usd < state.minTvl) return false;
      if (state.verdict && verdictFor(r, state.dep) !== state.verdict) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    return rows.sort(SORTS[state.sort]);
  }

  // ---- board table --------------------------------------------------------
  var COLS = [
    { key: 'rank', label: '#', sort: 'implied', num: false },
    { key: 'name', label: 'Protocol', sort: 'name', num: false },
    { key: 'verdict', label: 'Verdict', sort: 'implied', num: false },
    { key: 'tvl', label: 'TVL', sort: 'tvl', num: true },
    { key: 'change', label: '7-day', sort: 'growth', num: true },
    { key: 'age', label: 'Age', sort: 'age', num: true },
    { key: 'multiple', label: 'Multiple', sort: 'multiple', num: true },
    { key: 'impliedTvl', label: 'Imp / TVL', sort: 'impliedTvl', num: true },
    { key: 'implied', label: 'Implied value', sort: 'implied', num: true },
    { key: 'range', label: 'Range (bear–bull)', sort: 'implied', num: true },
  ];
  // The top implied value: every row's bar is its share of this.
  var topImplied = D.rows.length ? D.rows[0].implied_value_usd : 1;
  function boardHtml(rows) {
    if (rows.length === 0) return '<p class="empty">No protocol matches these filters.</p>';
    var h = '<table><thead><tr>';
    COLS.forEach(function (c) {
      h += '<th data-sort="' + c.sort + '"' + (c.num ? ' class="num"' : '') + '>' + c.label +
        (state.sort === c.sort ? ' ↓' : '') + '</th>';
    });
    h += '</tr></thead><tbody>';
    rows.forEach(function (r) {
      var v = verdictFor(r, state.dep);
      var n = farmNet(r, state.dep);
      var barPct = Math.max(2, Math.round(r.implied_value_usd / topImplied * 100));
      h += '<tr class="row' + (state.detail === r.slug ? ' sel' : '') + '" data-slug="' + esc(r.slug) + '">' +
        '<td>' + r.rank + (r.on_watchlist ? ' <span class="badge wl">WATCHLIST</span>' : '') + '</td>' +
        '<td><div class="name">' + esc(r.name) + '</div><div class="sub">' + esc(r.slug) + ' · ' +
        esc(r.category || 'No category') + '</div></td>' +
        '<td>' + verdictBadge(v) + '<div class="sub">' + netText(n) + ' net @ $' + state.dep + '</div></td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + ageText(r.age_days) + '</td>' +
        '<td class="num">×' + r.comparable_multiple.toFixed(2) + '</td>' +
        '<td class="num">×' + r.implied_tvl.toFixed(2) + '</td>' +
        '<td class="num"><b>' + money(r.implied_value_usd) + '</b>' +
        '<div class="valbar" title="' + moneyFull(r.implied_value_usd) + ' of top ' + moneyFull(topImplied) +
        '"><span style="width:' + barPct + '%"></span></div></td>' +
        '<td class="num">' + money(rangeLow(r)) + ' – ' + money(rangeHigh(r)) + '</td></tr>';
    });
    return h + '</tbody></table>';
  }

  function liveHtml() {
    var h = '<table><thead><tr><th>Protocol</th><th class="num">TVL</th><th class="num">Market cap</th>' +
      '<th class="num">Mcap / TVL</th><th class="num">7-day</th></tr></thead><tbody>';
    D.live.forEach(function (r) {
      h += '<tr><td><div class="name">' + esc(r.name) + '</div><div class="sub">' + esc(r.slug) + ' · ' +
        esc(r.category || 'No category') + ' · ' + esc(r.chains.slice(0, 3).join(', ')) + '</div></td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + money(r.mcap_usd) + '</td>' +
        '<td class="num">' + (r.ratio == null ? '—' : '×' + r.ratio.toFixed(2)) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td></tr>';
    });
    return h + '</tbody></table><p class="note">Live-token protocols already trade, so the board shows the ' +
      'market\u2019s own value for them instead of a model estimate. Their mcap / TVL ratios are the ' +
      'comparables behind every implied value on the board.</p>';
  }

  // ---- detail view ----------------------------------------------------------
  function detailHtml(slug) {
    var r = null;
    for (var i = 0; i < D.rows.length; i++) if (D.rows[i].slug === slug) { r = D.rows[i]; break; }
    if (!r) return '';
    var base = r.tvl_usd * r.comparable_multiple;
    var comps = D.comparables[r.category || '(none)'] || [];
    var bearF = (D.model && D.model.range_bear) || 0.5;
    var bullF = (D.model && D.model.range_bull) || 2.0;
    var h = '<article class="card"><h2><span class="rank">#' + r.rank + '</span> ' + esc(r.name) + '</h2>' +
      '<p class="meta">' + esc(r.slug) + ' · ' + esc(r.category || 'No category') + ' · ' +
      esc(r.chains.join(', ') || 'no chain listed') + ' · listed ' + esc(r.listed_at || 'date unknown') +
      ' · ' + (r.on_watchlist ? 'on the watchlist' : 'early find below the watchlist floor') +
      ' · records no token</p>' +
      '<div class="grid">' +
      cell(moneyFull(r.implied_value_usd), 'Implied value') +
      cell(moneyFull(rangeLow(r)), 'Bear (×' + bearF + ')') +
      cell(moneyFull(rangeHigh(r)), 'Bull (×' + bullF + ')') +
      cell(moneyFull(r.tvl_usd), 'TVL') +
      cell('×' + r.comparable_multiple.toFixed(2), 'Comparable multiple') +
      cell('×' + r.growth_multiplier.toFixed(2), 'Growth multiplier') +
      cell('×' + r.maturity_multiplier.toFixed(2), 'Maturity multiplier') +
      cell('×' + r.breadth_multiplier.toFixed(2), 'Chain breadth') +
      cell(pct(r.change_7d).replace(/<[^>]+>/g, ''), '7-day TVL change') +
      cell(ageText(r.age_days), 'Age') +
      '</div>' +
      '<p class="note">Model radar-2: ' + moneyFull(base) + ' base (TVL × ' + r.comparable_multiple.toFixed(2) +
      ' comparable) × ' + r.growth_multiplier.toFixed(2) + ' growth × ' + r.maturity_multiplier.toFixed(2) +
      ' maturity × ' + r.breadth_multiplier.toFixed(2) + ' breadth = <b>' + moneyFull(r.implied_value_usd) +
      '</b>. Bear–bull range ' + moneyFull(rangeLow(r)) + ' – ' + moneyFull(rangeHigh(r)) +
      ' (implied × ' + bearF + ' to × ' + bullF + '): the holdout grade puts the typical error at about ' +
      'a factor of two, so read the range, not the point. The comparable comes from live-token ' +
      'protocols in the same category; see below.</p>';
    var dv = verdictFor(r, state.dep);
    var dn = farmNet(r, state.dep);
    h += '<h3>Farm verdict — deposit $' + state.dep + '</h3>' +
      '<p>' + verdictBadge(dv) + ' <b>' + netText(dn) + ' net</b> at a $' + state.dep + ' deposit. ' +
      'Expected share = implied value × deposit / TVL (your pro-rata share if the launch value were ' +
      'split by TVL), minus about $' + GAS_USD + ' of gas to run the plan. FARM clears at least $100; ' +
      'THIN clears something; SKIP loses money on gas. Net at other deposits: $100 → ' +
      netText(farmNet(r, 100)) + ' · $250 → ' + netText(farmNet(r, 250)) + ' · $1,000 → ' +
      netText(farmNet(r, 1000)) + '. A first-order estimate, not a promise.</p>';
    h += '<h3>How to farm it</h3><ol class="steps">';
    r.farm_steps.forEach(function (s) {
      var m = s.match(/^(.*?) Cost: (.*?)\. Time: (.*?)\.?$/);
      if (m) h += '<li><p>' + esc(m[1]) + '<br><span class="cost">Cost: ' + esc(m[2]) + ' · Time: ' + esc(m[3]) + '</span></p></li>';
      else h += '<li><p>' + esc(s) + '</p></li>';
    });
    h += '</ol>';
    if (comps.length) {
      h += '<h3>Live comparables — ' + esc(r.category || 'No category') + '</h3>' +
        '<table class="comps"><thead><tr><th>Protocol</th><th class="num">Market cap</th><th class="num">TVL</th>' +
        '<th class="num">Mcap / TVL</th></tr></thead><tbody>';
      comps.forEach(function (c) {
        h += '<tr><td>' + esc(c.name) + '</td><td class="num">' + money(c.mcap_usd) + '</td>' +
          '<td class="num">' + money(c.tvl_usd) + '</td><td class="num">×' + c.ratio.toFixed(2) + '</td></tr>';
      });
      h += '</tbody></table>';
    }
    h += '<p class="note">The implied value is the model\u2019s claim of what a token would be worth if this ' +
      'protocol\u2019s record stayed as it is. It does not predict whether or when a token is issued. ' +
      'Check the protocol\u2019s own pages before moving funds, and never pay to claim anything.</p></article>';
    return h;
  }
  function cell(v, label) {
    return '<div class="cell"><b>' + esc(v) + '</b><span>' + esc(label) + '</span></div>';
  }

  // ---- coverage ledger ------------------------------------------------------
  // Where the snapshot's protocols went. Counts come from data.js (model.coverageLedger),
  // so the table can never disagree with the board.
  function ledgerHtml() {
    var L = D.ledger;
    if (!L) return '';
    var catRows = Object.keys(L.excluded_category).sort().map(function (c) {
      return '<tr><td>Excluded — category ' + esc(c) + '</td><td class="num">' + L.excluded_category[c] + '</td></tr>';
    }).join('');
    var above = L.above_floor_not_watchlist.map(function (p) {
      return '<li>' + esc(p.name) + ' — ' + money(p.tvl_usd) + ' TVL</li>';
    }).join('');
    return '<table class="comps"><thead><tr><th>Bucket</th><th class="num">Protocols</th></tr></thead><tbody>' +
      '<tr><td>In the snapshot</td><td class="num">' + L.total + '</td></tr>' +
      '<tr><td>Already record a token</td><td class="num">' + L.has_token + '</td></tr>' +
      '<tr><td>Record no token</td><td class="num">' + L.pre_token + '</td></tr>' +
      '<tr><td><b>Ranked on the board</b></td><td class="num"><b>' + L.ranked + '</b></td></tr>' +
      '<tr><td>— of which, on the watchlist</td><td class="num">' + L.watchlist_ranked + '</td></tr>' +
      '<tr><td>— of which, early finds below the floor</td><td class="num">' + L.early_ranked + '</td></tr>' +
      catRows +
      '<tr><td>Excluded — name carries <i>wrapped</i>, <i>staked</i> or <i>staking</i></td><td class="num">' + L.excluded_wrapped_word + '</td></tr>' +
      '<tr><td>Excluded — name starts with an exchange</td><td class="num">' + L.excluded_exchange_prefix + '</td></tr>' +
      '<tr><td>Excluded — versioned name of a protocol in the snapshot</td><td class="num">' + L.excluded_versioned + '</td></tr>' +
      '</tbody></table>' +
      '<p class="note">Exclusions are counted in the order above, so the buckets sum: ' + L.total +
      ' = ' + L.has_token + ' with a token + ' + L.ranked + ' ranked + the excluded rows. A name ' +
      'ending in a version marker counts as a pool only when the protocol it versions is itself in ' +
      'the snapshot; the rest are ranked as protocols in their own right.</p>' +
      (above ? '<p><b>Above the $50M floor but not on the watchlist</b> (' + L.above_floor_not_watchlist.length +
      ' — ranked anyway, because the board ranks every protocol passing the rule, not just the ' +
      'watchlist):</p><ul>' + above + '</ul>' : '');
  }

  // ---- render ---------------------------------------------------------------
  var boardEl = $('board'), detailEl = $('detail'), methodEl = $('method'), controlsEl = $('controls');
  function render() {
    document.querySelectorAll('.tabs button').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-view') === state.view);
    });
    controlsEl.style.display = state.view === 'board' ? '' : 'none';
    methodEl.hidden = state.view !== 'method';
    if (state.view === 'method' && $('ledger')) $('ledger').innerHTML = ledgerHtml();
    if (state.view === 'live') {
      boardEl.innerHTML = liveHtml();
      $('count').textContent = '';
    } else if (state.view === 'method') {
      boardEl.innerHTML = '';
    } else {
      var rows = filtered();
      boardEl.innerHTML = boardHtml(rows);
      $('count').textContent = rows.length + ' of ' + D.rows.length + ' shown';
    }
    detailEl.innerHTML = state.detail ? detailHtml(state.detail) : '';
  }

  // ---- events -----------------------------------------------------------------
  $('q').addEventListener('input', function (e) { state.q = e.target.value; writeHash(); render(); });
  catSel.addEventListener('change', function (e) { state.cat = e.target.value; writeHash(); render(); });
  chainSel.addEventListener('change', function (e) { state.chain = e.target.value; writeHash(); render(); });
  $('minTvl').addEventListener('change', function (e) { state.minTvl = Number(e.target.value); writeHash(); render(); });
  $('wl').addEventListener('change', function (e) { state.wl = e.target.checked; writeHash(); render(); });
  $('sort').addEventListener('change', function (e) { state.sort = e.target.value; writeHash(); render(); });
  $('dep').addEventListener('change', function (e) { state.dep = Number(e.target.value); writeHash(); render(); });
  $('verdict').addEventListener('change', function (e) { state.verdict = e.target.value; writeHash(); render(); });
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      state.view = b.getAttribute('data-view');
      if (state.view !== 'board') state.detail = null;
      writeHash(); render();
    });
  });
  boardEl.addEventListener('click', function (e) {
    var th = e.target.closest('th[data-sort]');
    if (th) { state.sort = th.getAttribute('data-sort'); $('sort').value = state.sort; writeHash(); render(); return; }
    var tr = e.target.closest('tr.row');
    if (tr) {
      state.detail = state.detail === tr.getAttribute('data-slug') ? null : tr.getAttribute('data-slug');
      writeHash(); render();
      if (state.detail) detailEl.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
  });
  window.addEventListener('hashchange', function () { readHash(); syncControls(); render(); });

  function syncControls() {
    $('q').value = state.q; catSel.value = state.cat; chainSel.value = state.chain;
    $('minTvl').value = String(state.minTvl); $('wl').checked = state.wl; $('sort').value = state.sort;
    $('dep').value = String(state.dep); $('verdict').value = state.verdict;
  }

  readHash();
  syncControls();
  render();
  if (state.detail && detailEl.firstChild) detailEl.scrollIntoView({ behavior: 'auto', block: 'start' });
})();
