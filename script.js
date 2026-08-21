// script.js — frontend initialization and rendering for predictionFrontend
// Designed to work with index.html that contains:
// - #rankingTable tbody
// - #realTable tbody
// - #dynamicSections
// - #lastUpdated

(async function () {
  const REAL_ENDPOINT = 'https://beatthedragon.onrender.com/';
  const RANKING_LOCAL = './data.json';

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    try {
      const [realData, rankingData] = await Promise.all([
        fetchRealTable(),
        fetchRanking(),
      ]);

      renderRealTable(realData);
      renderRankingTable(rankingData, realData);
      renderDynamicSections(rankingData, realData);

      const lastUpdatedEl = document.getElementById('lastUpdated');
      if (lastUpdatedEl) {
        lastUpdatedEl.textContent = 'Last updated: ' + new Date().toLocaleString();
      }
    } catch (err) {
      console.error('Initialization error', err);
      showError(err.message || String(err));
    }
  }

  async function fetchRealTable() {
    try {
      const opts = { method: 'GET', mode: 'cors' };
      const res = await fetch(REAL_ENDPOINT, opts);
      if (!res.ok) throw new Error('Failed to load real table: ' + res.status);
      const data = await res.json();
      // Expecting an array of team names or an array of objects { name }
      if (!Array.isArray(data)) return [];
      return data.map((item) => {
        if (typeof item === 'string') return { name: item };
        if (typeof item === 'object' && item !== null) {
          // normalize common fields
          return { name: item.name || item.team || item.title || String(item) };
        }
        return { name: String(item) };
      });
    } catch (err) {
      console.warn('Could not fetch real table from endpoint, falling back to empty', err);
      return [];
    }
  }

  async function fetchRanking() {
    try {
      const res = await fetch(RANKING_LOCAL, { method: 'GET' });
      if (!res.ok) throw new Error('No local ranking data');
      const data = await res.json();
      // Normalize:
      // Accept formats: ["team1","team2"], or [{name,score}] or {rankings: [...]}
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.rankings)) return data.rankings;
      return [];
    } catch (err) {
      console.warn('Could not load local ranking data, using demo fallback.', err);
      // Fallback demo data
      return Array.from({ length: 20 }, (_, i) => ({ name: 'Team ' + (i + 1), score: (20 - i) * 10 }));
    }
  }

  function renderRealTable(data) {
    const tbody = document.querySelector('#realTable tbody');
    if (!tbody) return;
    tbody.replaceChildren();

    data.forEach((item, idx) => {
      const tr = document.createElement('tr');
      const tdPos = document.createElement('td');
      tdPos.textContent = String(idx + 1);
      const tdName = document.createElement('td');
      tdName.textContent = item.name || '';
      tr.appendChild(tdPos);
      tr.appendChild(tdName);
      tbody.appendChild(tr);
    });
  }

  function renderRankingTable(data, realData = []) {
    const tbody = document.querySelector('#rankingTable tbody');
    if (!tbody) return;
    tbody.replaceChildren();

    // Build map from realData name -> position for quick lookups
    const realMap = new Map();
    realData.forEach((r, i) => realMap.set(normalizeName(r.name), i + 1));

    // Normalize incoming ranking data into objects { name, score }
    const normalized = (Array.isArray(data) ? data : []).map((d) => {
      if (typeof d === 'string') return { name: d, score: null };
      if (typeof d === 'object' && d !== null) return { name: d.name || d.team || String(d), score: d.score ?? null };
      return { name: String(d), score: null };
    });

    normalized.forEach((row, i) => {
      const tr = document.createElement('tr');

      // Class assignment kept compatible with existing CSS
      const posIndex = i + 1;
      if (posIndex <= 4) tr.classList.add('wpos');
      else if (posIndex >= 18) tr.classList.add('lpos');
      else tr.classList.add('pos');

      const tdIndex = document.createElement('td');
      tdIndex.textContent = String(posIndex);

      const tdName = document.createElement('td');
      tdName.textContent = row.name;

      const tdScore = document.createElement('td');
      tdScore.textContent = row.score !== null && row.score !== undefined ? String(row.score) : '\u2014';

      // Tooltip showing actual position difference if available
      const realPos = realMap.get(normalizeName(row.name));
      if (realPos !== undefined) {
        const diff = realPos - posIndex; // positive = actual is lower (worse) than predicted
        const hint = diff === 0 ? 'Same position as actual' : (diff > 0 ? `${Math.abs(diff)} places higher than actual` : `${Math.abs(diff)} places lower than actual`);
        tr.title = `Actual position: ${realPos} — ${hint}`;
      }

      tr.appendChild(tdIndex);
      tr.appendChild(tdName);
      tr.appendChild(tdScore);
      tbody.appendChild(tr);
    });
  }

  function renderDynamicSections(rankingData = [], realData = []) {
    const container = document.getElementById('dynamicSections');
    if (!container) return;
    container.replaceChildren();

    // Example dynamic card: top 3 summary
    const top3 = rankingData.slice ? rankingData.slice(0, 3) : [];
    const card = document.createElement('div');
    card.className = 'dynamic-card';

    const h = document.createElement('h3');
    h.textContent = 'Top predictions';
    h.style.margin = '0 0 8px 0';
    card.appendChild(h);

    const ul = document.createElement('ol');
    ul.style.margin = '0';
    ul.style.paddingLeft = '20px';

    top3.forEach((r) => {
      const li = document.createElement('li');
      if (typeof r === 'string') li.textContent = r;
      else li.textContent = r.name || String(r);
      ul.appendChild(li);
    });

    card.appendChild(ul);
    container.appendChild(card);

    // You can add more cards here (diffs, statistics, etc.). Keep them small and info-focused.
  }

  function normalizeName(n) {
    return String(n || '').trim().toLowerCase();
  }

  function showError(message) {
    const container = document.getElementById('app') || document.body;
    const err = document.createElement('div');
    err.style.background = 'rgba(255,50,50,0.06)';
    err.style.border = '1px solid rgba(255,50,50,0.14)';
    err.style.padding = '10px';
    err.style.borderRadius = '8px';
    err.style.color = '#ffb3b3';
    err.style.marginBottom = '12px';
    err.textContent = 'Error: ' + message;
    container.prepend(err);
  }

})();
