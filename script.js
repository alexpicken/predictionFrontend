// script.js — complete updated frontend logic
// - Uses data.json.teamNameMap to canonicalize names
// - Renders real table, per-person tables (Pos, Team (canonical), Diff)
// - Renders people leaderboard (sum of diffs) in #rankingTable
// - Renders Best/Worst person-team predictions (lowest/highest diffs) below ranking

(function () {
  const REAL_ENDPOINT = 'https://beatthedragon.onrender.com/';
  const RANKING_LOCAL = './data.json';
  const BEST_WORST_COUNT = 5;

  let teamNameMap = {};
  let shortToFullMap = {};

  // -------------------- Helpers --------------------
  function normalizeName(n) {
    return String(n || '').trim().toLowerCase();
  }

  function humanizeKey(key) {
    const trimmed = String(key || '').replace(/Data$/, '');
    const withSpaces = trimmed.replace(/([A-Z])/g, ' $1').replace(/[_\-]+/g, ' ').trim();
    return withSpaces
      .split(/\s+/)
      .map((s) => (s.charAt(0) || '').toUpperCase() + s.slice(1))
      .join(' ');
  }

  function buildReverseMap(map) {
    shortToFullMap = {};
    if (!map || typeof map !== 'object') return;
    // Provided map is fullName -> shortName per your data.json
    Object.entries(map).forEach(([full, short]) => {
      const shortKey = normalizeName(short);
      const fullKey = String(full).trim();
      shortToFullMap[shortKey] = fullKey;
      // also map the canonical full normalized -> canonical (helps if real data already uses full)
      shortToFullMap[normalizeName(fullKey)] = fullKey;
    });
  }

  // Return canonical (full) name when possible, otherwise return trimmed original
  function getCanonicalName(name) {
    if (name === undefined || name === null) return '';
    const key = normalizeName(name);
    return shortToFullMap[key] || String(name).trim();
  }

  // -------------------- Fetchers --------------------
  async function fetchRealTable() {
    try {
      const res = await fetch(REAL_ENDPOINT, { method: 'GET', mode: 'cors' });
      if (!res.ok) throw new Error('Failed to load real table: ' + res.status);
      const data = await res.json();
      if (!Array.isArray(data)) return [];
      return data.map((item) => {
        if (typeof item === 'string') return { name: item };
        if (typeof item === 'object' && item !== null) return { name: item.name || item.team || item.title || String(item) };
        return { name: String(item) };
      });
    } catch (err) {
      console.warn('Could not fetch real table:', err);
      return [];
    }
  }

  async function fetchRankingJson() {
    try {
      const res = await fetch(RANKING_LOCAL, { method: 'GET' });
      if (!res.ok) throw new Error('No local ranking data');
      return await res.json();
    } catch (err) {
      console.warn('Could not load local ranking data:', err);
      return {};
    }
  }

  // -------------------- Rendering: Real & People Tables --------------------
  function renderRealTable(data) {
    const tbody = document.querySelector('#realTable tbody');
    if (!tbody) return;
    tbody.replaceChildren();
    data.forEach((item, idx) => {
      const tr = document.createElement('tr');
      const tdPos = document.createElement('td');
      tdPos.textContent = String(idx + 1);
      const tdName = document.createElement('td');
      tdName.textContent = getCanonicalName(item.name || '');
      tr.appendChild(tdPos);
      tr.appendChild(tdName);
      tbody.appendChild(tr);
    });
  }

  // Render one table per person (Pos | Team (canonical) | Diff)
  function renderPeopleTables(rankingData = {}, realData = []) {
    const container = document.getElementById('dynamicSections');
    if (!container) return;
    container.replaceChildren();

    // real map: canonical normalized -> position
    const realMap = new Map();
    realData.forEach((r, i) => realMap.set(normalizeName(getCanonicalName(r.name)), i + 1));

    const entries = Object.entries(rankingData || {});
    const people = entries.filter(([k, v]) => k !== 'teamNameMap' && Array.isArray(v) && v.length > 0 &&
      (typeof v[0] === 'string' || (typeof v[0] === 'object' && v[0] !== null)));

    if (people.length === 0) {
      const note = document.createElement('div');
      note.className = 'dynamic-card';
      note.textContent = 'No person tables found in data.json';
      container.appendChild(note);
      return;
    }

    people.forEach(([key, arr]) => {
      const displayName = humanizeKey(key);
      const card = document.createElement('div');
      card.className = 'dynamic-card';

      const h = document.createElement('h3');
      h.textContent = `${displayName}'s table`;
      h.style.margin = '0 0 8px 0';
      card.appendChild(h);

      const tableWrap = document.createElement('div');
      tableWrap.className = 'table-wrap';

      const table = document.createElement('table');
      table.className = 'data-table';
      table.setAttribute('summary', `${displayName} predicted table`);

      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      ['Pos', 'Team', 'Diff'].forEach((t) => {
        const th = document.createElement('th');
        th.scope = 'col';
        th.textContent = t;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');

      const normalizedList = arr.map((d) => {
        if (typeof d === 'string') return d;
        if (typeof d === 'object' && d !== null) return d.name || d.team || String(d);
        return String(d);
      });

      normalizedList.forEach((teamNameRaw, idx) => {
        const tr = document.createElement('tr');

        const predictedPos = idx + 1;

        const posTd = document.createElement('td');
        posTd.textContent = String(predictedPos);

        const canonical = getCanonicalName(teamNameRaw);
        const teamTd = document.createElement('td');
        teamTd.textContent = canonical || '';

        const diffTd = document.createElement('td');
        const realPos = realMap.get(normalizeName(canonical));
        if (realPos !== undefined) {
          const diff = Math.abs(predictedPos - realPos);
          diffTd.textContent = String(diff);
          diffTd.title = `Predicted ${predictedPos}, Actual ${realPos}`;
        } else {
          diffTd.textContent = '\u2014';
          diffTd.title = 'Team not present in real table';
        }

        tr.appendChild(posTd);
        tr.appendChild(teamTd);
        tr.appendChild(diffTd);
        tbody.appendChild(tr);
      });

      table.appendChild(tbody);
      tableWrap.appendChild(table);
      card.appendChild(tableWrap);
      container.appendChild(card);
    });
  }

  // -------------------- Compute Stats --------------------
  // Returns { peopleStats, personTeamDiffs, realMap }
  // peopleStats: [{ key, displayName, totalDiff, matchedCount }]
  // personTeamDiffs: [{ personKey, personName, canonical, predictedPos, realPos, diff }]
  function computeStats(rankingData = {}, realData = []) {
    const realMap = new Map();
    realData.forEach((r, i) => realMap.set(normalizeName(getCanonicalName(r.name)), i + 1));

    const entries = Object.entries(rankingData || {});
    const peopleEntries = entries.filter(([k, v]) => {
      if (k === 'teamNameMap') return false;
      return Array.isArray(v) && v.length > 0 && (typeof v[0] === 'string' || (typeof v[0] === 'object' && v[0] !== null));
    });

    const peopleStats = [];
    const personTeamDiffs = [];

    peopleEntries.forEach(([key, arr]) => {
      const displayName = humanizeKey(key);
      const normalizedList = arr.map((d) => {
        if (typeof d === 'string') return d;
        if (typeof d === 'object' && d !== null) return d.name || d.team || String(d);
        return String(d);
      });

      let total = 0;
      let matched = 0;

      normalizedList.forEach((teamRaw, idx) => {
        const predictedPos = idx + 1;
        const canonical = getCanonicalName(teamRaw);
        const realPos = realMap.get(normalizeName(canonical));
        if (realPos !== undefined) {
          const diff = Math.abs(predictedPos - realPos);
          total += diff;
          matched += 1;

          personTeamDiffs.push({
            personKey: key,
            personName: displayName,
            canonical,
            predictedPos,
            realPos,
            diff,
          });
        }
      });

      peopleStats.push({ key, displayName, totalDiff: total, matchedCount: matched });
    });

    return { peopleStats, personTeamDiffs, realMap };
  }

  // -------------------- People Leaderboard Rendering --------------------
  function renderPeopleRanking(peopleStats = []) {
    const tbody = document.querySelector('#rankingTable tbody');
    if (!tbody) return;
    tbody.replaceChildren();

    const sorted = peopleStats.slice().sort((a, b) => {
      if (a.totalDiff !== b.totalDiff) return a.totalDiff - b.totalDiff;
      // if tie, prefer person with more matched teams so more robust
      return (b.matchedCount || 0) - (a.matchedCount || 0);
    });

    sorted.forEach((p, i) => {
      const tr = document.createElement('tr');
      const posTd = document.createElement('td');
      posTd.textContent = String(i + 1);

      const nameTd = document.createElement('td');
      nameTd.textContent = p.displayName;

      const totalTd = document.createElement('td');
      totalTd.textContent = String(p.totalDiff);
      totalTd.title = `Sum of absolute diffs over ${p.matchedCount} matched teams`;

      tr.appendChild(posTd);
      tr.appendChild(nameTd);
      tr.appendChild(totalTd);
      tbody.appendChild(tr);
    });
  }

  // -------------------- Best/Worst Rendering (person-team entries) --------------------
  function renderBestWorst(personTeamDiffs = []) {
    // Remove old container if present
    const existing = document.getElementById('bestWorstContainer');
    if (existing) existing.remove();

    const rankingSection = document.querySelector('#rankingTable')?.closest('section');
    const container = document.createElement('div');
    container.id = 'bestWorstContainer';
    container.style.marginTop = '12px';
    container.style.display = 'flex';
    container.style.gap = '12px';
    container.style.flexWrap = 'wrap';

    const arr = Array.isArray(personTeamDiffs) ? personTeamDiffs.slice() : [];

    if (arr.length === 0) {
      const note = document.createElement('div');
      note.className = 'dynamic-card';
      note.textContent = 'Not enough data to compute best/worst predictions';
      container.appendChild(note);
      if (rankingSection) rankingSection.appendChild(container);
      else document.getElementById('dynamicSections')?.prepend(container);
      return;
    }

    const asc = arr.slice().sort((a, b) => a.diff - b.diff);
    const desc = arr.slice().sort((a, b) => b.diff - a.diff);

    function makeListCard(title, list) {
      const card = document.createElement('div');
      card.className = 'card';
      card.style.flex = '1 1 320px';
      card.style.padding = '12px';
      card.style.boxSizing = 'border-box';

      const h = document.createElement('h3');
      h.textContent = title;
      h.style.marginTop = '0';
      card.appendChild(h);

      const table = document.createElement('table');
      table.className = 'data-table';
      table.style.width = '100%';

      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      ['#', 'Person', 'Team', 'Diff'].forEach((t) => {
        const th = document.createElement('th');
        th.scope = 'col';
        th.textContent = t;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      list.forEach((item, idx) => {
        const tr = document.createElement('tr');
        const idxTd = document.createElement('td');
        idxTd.textContent = String(idx + 1);

        const personTd = document.createElement('td');
        personTd.textContent = item.personName;

        const teamTd = document.createElement('td');
        teamTd.textContent = item.canonical;

        const diffTd = document.createElement('td');
        diffTd.textContent = String(item.diff);

        tr.appendChild(idxTd);
        tr.appendChild(personTd);
        tr.appendChild(teamTd);
        tr.appendChild(diffTd);
        tbody.appendChild(tr);
      });

      table.appendChild(tbody);
      card.appendChild(table);
      return card;
    }

    container.appendChild(makeListCard('Best predictions (lowest diff)', asc.slice(0, BEST_WORST_COUNT)));
    container.appendChild(makeListCard('Worst predictions (highest diff)', desc.slice(0, BEST_WORST_COUNT)));

    if (rankingSection) rankingSection.appendChild(container);
    else {
      const dyn = document.getElementById('dynamicSections');
      if (dyn) dyn.prepend(container);
    }
  }

  // -------------------- Initialization --------------------
  async function startup() {
    try {
      const [realData, rankingData] = await Promise.all([fetchRealTable(), fetchRankingJson()]);
      teamNameMap = (rankingData && typeof rankingData.teamNameMap === 'object') ? rankingData.teamNameMap : {};
      buildReverseMap(teamNameMap);

      // Render real table
      renderRealTable(realData);

      // Stats
      const stats = computeStats(rankingData, realData);

      // People leaderboard
      renderPeopleRanking(stats.peopleStats);

      // Best / Worst person-team entries
      renderBestWorst(stats.personTeamDiffs);

      // Full per-person tables with diffs
      renderPeopleTables(rankingData, realData);

      const lastUpdatedEl = document.getElementById('lastUpdated');
      if (lastUpdatedEl) lastUpdatedEl.textContent = 'Last updated: ' + new Date().toLocaleString();
    } catch (err) {
      console.error('Initialization error', err);
      showError(err.message || String(err));
    }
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

  // Start when page content is loaded
  document.addEventListener('DOMContentLoaded', startup);
})();