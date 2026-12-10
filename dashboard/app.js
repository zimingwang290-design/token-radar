(function() {
  const radar = window.RADAR || {};
  const rows = radar.rows || [];
  const liveRows = radar.live || [];

  let state = {
    view: 'board',
    detailSlug: null,
    search: '',
    category: '',
    chain: '',
    watchlistOnly: false,
    minTvl: 0,
    sort: 'expected_desc'
  };

  function esc(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtUSD(n) {
    if (n == null || isNaN(n)) return '$0';
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    if (abs >= 1e9) return sign + '$' + (abs / 1e9).toFixed(1) + 'B';
    if (abs >= 1e6) return sign + '$' + (abs / 1e6).toFixed(1) + 'M';
    if (abs >= 1e3) return sign + '$' + (abs / 1e3).toFixed(1) + 'K';
    return sign + '$' + abs.toLocaleString();
  }

  function fmtPct(n) {
    if (n == null || isNaN(n)) return '0.0%';
    const sign = n > 0 ? '+' : '';
    return sign + Number(n).toFixed(1) + '%';
  }

  function fmtX(n) {
    if (n == null || isNaN(n)) return '0.00x';
    return Number(n).toFixed(2) + 'x';
  }

  function fmtOdds(n) {
    if (n == null || isNaN(n)) return '0%';
    const val = n <= 1 ? n * 100 : n;
    return Math.round(val) + '%';
  }

  const categoriesSet = new Set();
  const chainsSet = new Set();
  rows.forEach(r => {
    if (r.category) categoriesSet.add(r.category);
    if (Array.isArray(r.chains)) {
      r.chains.forEach(c => chainsSet.add(c));
    }
  });
  const allCategories = Array.from(categoriesSet).sort();
  const allChains = Array.from(chainsSet).sort();

  function getFilteredRows() {
    return rows.filter(r => {
      if (state.watchlistOnly && r.tvl_usd < radar.floor_usd) return false;
      if (state.minTvl > 0 && r.tvl_usd < state.minTvl) return false;
      if (state.category && r.category !== state.category) return false;
      if (state.chain && (!r.chains || !r.chains.includes(state.chain))) return false;
      if (state.search) {
        const q = state.search.toLowerCase();
        const nameMatch = r.name && r.name.toLowerCase().includes(q);
        const slugMatch = r.slug && r.slug.toLowerCase().includes(q);
        const catMatch = r.category && r.category.toLowerCase().includes(q);
        if (!nameMatch && !slugMatch && !catMatch) return false;
      }
      return true;
    }).sort((a, b) => {
      switch (state.sort) {
        case 'expected_desc':
          return (b.implied_value_usd || 0) - (a.implied_value_usd || 0);
        case 'raw_implied_desc':
          return (b.raw_implied_usd || 0) - (a.raw_implied_usd || 0);
        case 'tvl_desc':
          return (b.tvl_usd || 0) - (a.tvl_usd || 0);
        case 'change_desc':
          return (b.change_7d || 0) - (a.change_7d || 0);
        case 'age_desc':
          return (b.age_days || 0) - (a.age_days || 0);
        case 'odds_desc':
          return (b.launch_odds || 0) - (a.launch_odds || 0);
        default:
          return (a.rank || 0) - (b.rank || 0);
      }
    });
  }

  function render() {
    const app = document.getElementById('app');
    if (!app) return;

    const totalExpected = rows.reduce((acc, r) => acc + (r.implied_value_usd || 0), 0);
    const topCategories = (radar.categories || []).slice(0, 6);

    let html = `
      <header class="site-head">
        <h1>Token Launch Radar</h1>
        <p>As of ${esc(radar.as_of)} • Source: ${esc(radar.source)} • Watchlist floor: ${fmtUSD(radar.floor_usd)}</p>
        <div class="model-note">
          Expected value = TVL x category peer multiple (median market-cap/TVL of tokenized peers in the same category, shrunk toward the global median) x 7-day growth multiplier x maturity multiplier x chain-breadth multiplier x launch odds (share of same-category, same-age protocols that already record a token). The snapshot says a protocol records no token, never that it has none; implied value is this entry's own claim, not investment advice.
        </div>
      </header>

      <section class="stats">
        <div class="stat">
          <div class="label">Protocols Ranked</div>
          <div class="val">${radar.board_size || rows.length}</div>
        </div>
        <div class="stat">
          <div class="label">Watchlist Covered</div>
          <div class="val">${radar.watchlist_size || 0} / ${radar.watchlist_size || 0}</div>
        </div>
        <div class="stat">
          <div class="label">Early Finds</div>
          <div class="val">${radar.early_size || 0}</div>
        </div>
        <div class="stat">
          <div class="label">Combined Expected</div>
          <div class="val">${fmtUSD(totalExpected)}</div>
        </div>
        <div class="stat">
          <div class="label">Global Peer Multiple</div>
          <div class="val">${Number(radar.global_multiple || 0).toFixed(3)}x</div>
        </div>
      </section>

      <section class="stats" style="margin-top: 10px;">
        ${topCategories.map(c => `
          <div class="stat" style="cursor: pointer;" onclick="window.selectCategory('${esc(c.category)}')">
            <div class="label">${esc(c.category)} (${c.rows})</div>
            <div class="val">${fmtUSD(c.expected_usd)}</div>
          </div>
        `).join('')}
      </section>
    `;

    if (state.detailSlug) {
      const row = rows.find(r => r.slug === state.detailSlug);
      if (!row) {
        state.detailSlug = null;
        render();
        return;
      }
      html += `
        <div class="toolbar">
          <button id="back-btn" class="btn">← Back to Board</button>
        </div>
        <section class="detail">
          <h2>${esc(row.name)}</h2>
          <p class="muted">${esc(row.slug)} • ${esc(row.category)}</p>
          <dl class="breakdown">
            <dt>TVL</dt><dd>${fmtUSD(row.tvl_usd)}</dd>
            <dt>7d Change</dt><dd>${fmtPct(row.change_7d)}</dd>
            <dt>Listed At</dt><dd>${esc(row.listed_at)}</dd>
            <dt>Age (Days)</dt><dd>${row.age_days}</dd>
            <dt>Chains</dt><dd>${Array.isArray(row.chains) ? row.chains.join(', ') : esc(row.chains)}</dd>
            <dt>Peer Multiple</dt><dd>${fmtX(row.peer_multiple)}</dd>
            <dt>Growth Multiplier</dt><dd>${fmtX(row.growth_multiplier)}</dd>
            <dt>Maturity Multiplier</dt><dd>${fmtX(row.maturity_multiplier)}</dd>
            <dt>Breadth Multiplier</dt><dd>${fmtX(row.breadth_multiplier)}</dd>
            <dt>Launch Odds</dt><dd>${fmtOdds(row.launch_odds)}</dd>
            <dt>Raw Implied Value</dt><dd>${fmtUSD(row.raw_implied_usd)}</dd>
            <dt>Expected Value</dt><dd>${fmtUSD(row.implied_value_usd)}</dd>
          </dl>
          <h3>Farm plan</h3>
          <ol class="steps">
            ${(row.farm_steps || []).map(step => `<li>${esc(step)}</li>`).join('')}
          </ol>
        </section>
      `;
    } else {
      html += `
        <div class="toolbar">
          <input type="text" id="search-input" placeholder="Search name/slug/category..." value="${esc(state.search)}">
          <select id="cat-select">
            <option value="">All Categories</option>
            ${allCategories.map(c => `<option value="${esc(c)}" ${state.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select>
          <select id="chain-select">
            <option value="">All Chains</option>
            ${allChains.map(ch => `<option value="${esc(ch)}" ${state.chain === ch ? 'selected' : ''}>${esc(ch)}</option>`).join('')}
          </select>
          <label style="display:inline-flex; align-items:center; gap:4px; font-size:13px;">
            <input type="checkbox" id="watchlist-cb" ${state.watchlistOnly ? 'checked' : ''}> Watchlist only
          </label>
          <select id="min-tvl-select">
            <option value="0" ${state.minTvl === 0 ? 'selected' : ''}>Min TVL: All</option>
            <option value="50000000" ${state.minTvl === 50000000 ? 'selected' : ''}>Min TVL: $50M</option>
            <option value="100000000" ${state.minTvl === 100000000 ? 'selected' : ''}>Min TVL: $100M</option>
            <option value="500000000" ${state.minTvl === 500000000 ? 'selected' : ''}>Min TVL: $500M</option>
            <option value="1000000000" ${state.minTvl === 1000000000 ? 'selected' : ''}>Min TVL: $1B</option>
          </select>
          <select id="sort-select">
            <option value="expected_desc" ${state.sort === 'expected_desc' ? 'selected' : ''}>Sort: Expected (desc)</option>
            <option value="raw_implied_desc" ${state.sort === 'raw_implied_desc' ? 'selected' : ''}>Sort: Raw Implied (desc)</option>
            <option value="tvl_desc" ${state.sort === 'tvl_desc' ? 'selected' : ''}>Sort: TVL (desc)</option>
            <option value="change_desc" ${state.sort === 'change_desc' ? 'selected' : ''}>Sort: 7d Change (desc)</option>
            <option value="age_desc" ${state.sort === 'age_desc' ? 'selected' : ''}>Sort: Age (desc)</option>
            <option value="odds_desc" ${state.sort === 'odds_desc' ? 'selected' : ''}>Sort: Odds (desc)</option>
          </select>
          <div style="display:inline-flex; gap:4px;">
            <button id="btn-board" class="btn ${state.view === 'board' ? 'active' : ''}">Board</button>
            <button id="btn-live" class="btn ${state.view === 'live' ? 'active' : ''}">Live (${liveRows.length})</button>
          </div>
        </div>
      `;

      if (state.view === 'board') {
        const filtered = getFilteredRows();
        html += `
          <div style="margin: 8px 0; font-size: 13px; color: var(--muted, #666);">Showing ${filtered.length} of ${rows.length} protocols</div>
          <table class="board">
            <thead>
              <tr>
                <th class="rank">Rank</th>
                <th>Protocol</th>
                <th>Category</th>
                <th>Chains</th>
                <th class="num">TVL</th>
                <th class="num">7d %</th>
                <th class="num">Peer x</th>
                <th class="num">Odds</th>
                <th class="num">Raw implied</th>
                <th class="num">Expected</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map(r => `
                <tr onclick="window.openDetail('${esc(r.slug)}')" style="cursor: pointer;">
                  <td class="rank">${r.rank}</td>
                  <td><strong>${esc(r.name)}</strong><br><span style="font-size:11px; color:#888;">${esc(r.slug)}</span></td>
                  <td>${esc(r.category)}</td>
                  <td>${Array.isArray(r.chains) ? r.chains.slice(0, 3).join(', ') : esc(r.chains)}</td>
                  <td class="num">${fmtUSD(r.tvl_usd)}</td>
                  <td class="num" style="color: ${(r.change_7d || 0) >= 0 ? 'green' : 'red'}">${fmtPct(r.change_7d)}</td>
                  <td class="num">${fmtX(r.peer_multiple)}</td>
                  <td class="num">${fmtOdds(r.launch_odds)}</td>
                  <td class="num">${fmtUSD(r.raw_implied_usd)}</td>
                  <td class="num"><strong>${fmtUSD(r.implied_value_usd)}</strong></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `;
      } else {
        html += `
          <h2 style="margin: 16px 0 8px;">Already trading — the market's own value, never ranked</h2>
          <table class="board">
            <thead>
              <tr>
                <th>Protocol</th>
                <th>Category</th>
                <th>Chains</th>
                <th class="num">TVL</th>
                <th class="num">Market cap</th>
                <th class="num">7d %</th>
              </tr>
            </thead>
            <tbody>
              ${liveRows.map(lr => `
                <tr>
                  <td><strong>${esc(lr.name)}</strong><br><span style="font-size:11px; color:#888;">${esc(lr.slug)}</span></td>
                  <td>${esc(lr.category)}</td>
                  <td>${Array.isArray(lr.chains) ? lr.chains.join(', ') : esc(lr.chains)}</td>
                  <td class="num">${fmtUSD(lr.tvl_usd)}</td>
                  <td class="num">${fmtUSD(lr.mcap_usd)}</td>
                  <td class="num" style="color: ${(lr.change_7d || 0) >= 0 ? 'green' : 'red'}">${fmtPct(lr.change_7d)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `;
      }
    }

    html += `
      <footer style="margin-top: 24px; padding: 12px 0; border-top: 1px solid #eee; font-size: 12px; color: #666; text-align: center;">
        Model v${esc(radar.model_version)} • ${radar.board_size || rows.length} ranked protocols • ${liveRows.length} live tokens
      </footer>
    `;

    app.innerHTML = html;
    bindEvents();
  }

  function bindEvents() {
    const searchInput = document.getElementById('search-input');
    if (searchInput) {
      searchInput.addEventListener('input', e => {
        state.search = e.target.value;
        updateTableOnly();
      });
    }

    const catSelect = document.getElementById('cat-select');
    if (catSelect) {
      catSelect.addEventListener('change', e => {
        state.category = e.target.value;
        render();
      });
    }

    const chainSelect = document.getElementById('chain-select');
    if (chainSelect) {
      chainSelect.addEventListener('change', e => {
        state.chain = e.target.value;
        render();
      });
    }

    const watchlistCb = document.getElementById('watchlist-cb');
    if (watchlistCb) {
      watchlistCb.addEventListener('change', e => {
        state.watchlistOnly = e.target.checked;
        render();
      });
    }

    const minTvlSelect = document.getElementById('min-tvl-select');
    if (minTvlSelect) {
      minTvlSelect.addEventListener('change', e => {
        state.minTvl = Number(e.target.value);
        render();
      });
    }

    const sortSelect = document.getElementById('sort-select');
    if (sortSelect) {
      sortSelect.addEventListener('change', e => {
        state.sort = e.target.value;
        render();
      });
    }

    const btnBoard = document.getElementById('btn-board');
    if (btnBoard) {
      btnBoard.addEventListener('click', () => {
        state.view = 'board';
        render();
      });
    }

    const btnLive = document.getElementById('btn-live');
    if (btnLive) {
      btnLive.addEventListener('click', () => {
        state.view = 'live';
        render();
      });
    }

    const backBtn = document.getElementById('back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', () => {
        state.detailSlug = null;
        render();
      });
    }
  }

  function updateTableOnly() {
    const tableBody = document.querySelector('.board tbody');
    if (!tableBody) {
      render();
      return;
    }
    const filtered = getFilteredRows();
    tableBody.innerHTML = filtered.map(r => `
      <tr onclick="window.openDetail('${esc(r.slug)}')" style="cursor: pointer;">
        <td class="rank">${r.rank}</td>
        <td><strong>${esc(r.name)}</strong><br><span style="font-size:11px; color:#888;">${esc(r.slug)}</span></td>
        <td>${esc(r.category)}</td>
        <td>${Array.isArray(r.chains) ? r.chains.slice(0, 3).join(', ') : esc(r.chains)}</td>
        <td class="num">${fmtUSD(r.tvl_usd)}</td>
        <td class="num" style="color: ${(r.change_7d || 0) >= 0 ? 'green' : 'red'}">${fmtPct(r.change_7d)}</td>
        <td class="num">${fmtX(r.peer_multiple)}</td>
        <td class="num">${fmtOdds(r.launch_odds)}</td>
        <td class="num">${fmtUSD(r.raw_implied_usd)}</td>
        <td class="num"><strong>${fmtUSD(r.implied_value_usd)}</strong></td>
      </tr>
    `).join('');
  }

  window.openDetail = function(slug) {
    state.detailSlug = slug;
    render();
    window.scrollTo(0, 0);
  };

  window.selectCategory = function(cat) {
    state.category = state.category === cat ? '' : cat;
    render();
  };

  function applyHash() {
    const h = location.hash || '';
    if (h.startsWith('#detail=')) {
      const slug = decodeURIComponent(h.slice(8));
      const RADAR = window.RADAR || {};
      const row = (RADAR.rows || []).find(r => r.slug === slug);
      if (row) { openDetail(row.slug); return; }
    }
    if (h.startsWith('#cat=')) {
      const cat = decodeURIComponent(h.slice(5));
      const catSel = document.getElementById('cat-select');
      if (catSel) {
        catSel.value = cat;
        state.category = cat;
        render();
      }
    }
  }

  let initialized = false;
  function init() {
    if (initialized) return;
    initialized = true;
    render();
    applyHash();
  }

  document.addEventListener('DOMContentLoaded', init);
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    init();
  }
})();
