(function () {
  'use strict';

  const CFG = window.BIKE_CONFIG;
  const I18N = window.BikeI18n;
  const D = window.BikeData;
  const C = window.BikeCharts;
  const COLOR = '#f3c453';

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  const state = {
    lang: 'th',
    view: 'overview',
    data: null,
    filtered: [],
    loading: false,
    error: null,
    notice: null,
    filters: {
      year: 'all',
      trip: 'all',
      status: 'all',
      q: '',
      province: 'all',
      region: 'all',
      country: 'all',
      cycling: 'all',
      lodge: 'all'
    },
    pivot: {
      rows: CFG.defaults.pivotRows,
      cols: CFG.defaults.pivotCols,
      measures: CFG.defaults.pivotMeasures.slice()
    },
    pivotView: null,
    cardMap: null,
    cardLayer: null,
    routeMap: null,
    routeLayer: null,
    routeMarkers: [],
    searchTimer: null
  };

  const EXTRA_FILTERS = {
    province: { id: 'pfProvince', labelKey: 'filterProvince', kind: 'province' },
    region: { id: 'pfRegion', labelKey: 'filterRegion', kind: 'region' },
    country: { id: 'pfCountry', labelKey: 'filterCountry', kind: 'country' },
    cycling: { id: 'pfCycling', labelKey: 'filterCycling', kind: 'cycling' },
    lodge: { id: 'pfLodge', labelKey: 'filterLodge', kind: 'lodge' }
  };

  const EN_CATEGORY = {
    'ปั่นบุญ (โรงเรียน)': 'School charity ride',
    'ปั่นบุญ (โรงพยาบาล)': 'Hospital charity ride',
    'ปั่นบุญ (หนอนหนังสือ)': 'Bookworm charity ride',
    'ปั่นบุญ (คนพิการ)': 'Accessibility charity ride',
    'ปั่นบุญ': 'Charity ride',
    'ปั่นเดี่ยว': 'Solo ride',
    'เกษียณชวนปั่น': 'Retiree cycling',
    'ปั่นท่องเที่ยว': 'Touring ride'
  };

  const EN_PLACE_SHORT = {
    'กรุงเทพ': 'Bangkok',
    'กรุงเทพฯ': 'Bangkok',
    'กรุงเทพมหานคร': 'Bangkok',
    'น้ำหนาว': 'Nam Nao',
    'แม่ฮ่องสอน': 'Mae Hong Son',
    'เชียงใหม่': 'Chiang Mai',
    'เชียงของ': 'Chiang Khong',
    'นครพนม': 'Nakhon Phanom',
    'น่าน': 'Nan',
    'ชุมพร': 'Chumphon',
    'เพชรบูรณ์': 'Phetchabun',
    'แม่สาย': 'Mae Sai'
  };

  function t(key, vars) {
    return I18N.t(state.lang, key, vars);
  }

  function fmt(value, digits) {
    return Number(value || 0).toLocaleString('en-US', {
      minimumFractionDigits: digits || 0,
      maximumFractionDigits: digits || 0
    });
  }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function todayIso() {
    return D.todayIsoBangkok();
  }

  function valueLabel(kind, raw) {
    return I18N.value(kind, raw, state.lang);
  }

  function statusLabel(code) {
    return I18N.statusLabel(state.lang, code);
  }

  function dateLabel(iso, style) {
    return D.formatDate(iso, state.lang, style || 'short');
  }

  function dateRangeLabel(startIso, endIso) {
    if (!startIso) return '';
    if (startIso === endIso) return dateLabel(startIso);
    const start = String(startIso).split('-').map(Number);
    const end = String(endIso || startIso).split('-').map(Number);
    if (start[0] === end[0] && start[1] === end[1]) {
      const month = I18N.MONTHS_SHORT[state.lang][start[1] - 1] || '';
      return `${start[2]}–${end[2]} ${month} ${start[0]}`;
    }
    return `${dateLabel(startIso)} – ${dateLabel(endIso)}`;
  }

  function stripTripDate(raw) {
    return String(raw || '').replace(/^\d{4}-\d{2}-\d{2}_/, '').replace(/_/g, ' ').replace(/\)\s*(?=\S)/g, ') ').trim();
  }

  function tripDisplay(raw, lang) {
    const language = lang || state.lang;
    const clean = stripTripDate(raw);
    let category = clean;
    let route = '';
    let match = /^(.*?\([^)]*\))\s*(.+)$/.exec(clean);
    if (match) {
      category = match[1].trim();
      route = match[2].trim();
    } else {
      match = /^(ปั่นบุญ|ปั่นเดี่ยว|เกษียณชวนปั่น|ปั่นเที่ยว|ปั่นท่องเที่ยว)\s*(.+)$/.exec(clean);
      if (match) {
        category = match[1];
        route = match[2].trim();
      }
    }
    const routeParts = route ? route.split(/\s*[-–]\s*/).filter(Boolean) : [];
    if (language === 'en') {
      const categoryEn = EN_CATEGORY[category] || category;
      const routeEn = routeParts.map((part) => EN_PLACE_SHORT[part] || I18N.value('province', part, 'en') || part).join(' → ');
      return { a: categoryEn, b: routeEn };
    }
    const routeTh = routeParts.map((part) => (part === 'กรุงเทพ' ? 'กรุงเทพฯ' : part)).join(' → ');
    return { a: category, b: routeTh };
  }

  function tripBrief(raw) {
    const parts = tripDisplay(raw, state.lang);
    return parts.b ? `${parts.a} · ${parts.b}` : parts.a;
  }

  function announce(message) {
    const live = $('#liveRegion');
    if (!live) return;
    live.textContent = '';
    window.setTimeout(() => { live.textContent = message; }, 20);
  }

  function showToast(message) {
    let toast = $('#appToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'appToast';
      toast.className = 'app-toast';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('show');
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => toast.classList.remove('show'), 2800);
  }

  function initStateFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const savedLang = (function () { try { return localStorage.getItem('bike_dashboard_lang'); } catch (e) { return null; } })();
    const qLang = params.get('lang');
    state.lang = qLang === 'en' || qLang === 'th' ? qLang : savedLang === 'en' ? 'en' : 'th';
    state.view = params.get('view') === 'pivot' ? 'pivot' : 'overview';
    ['year', 'trip', 'status', 'q', 'province', 'region', 'country', 'cycling', 'lodge'].forEach((key) => {
      if (params.has(key) && params.get(key) !== null) state.filters[key] = params.get(key);
    });
  }

  function syncUrl() {
    try {
      const params = new URLSearchParams();
      if (state.view === 'pivot') params.set('view', 'pivot');
      if (state.lang === 'en') params.set('lang', 'en');
      ['year', 'trip', 'status', 'q', 'province', 'region', 'country', 'cycling', 'lodge'].forEach((key) => {
        const fallback = key === 'q' ? '' : 'all';
        if (state.filters[key] && state.filters[key] !== fallback) params.set(key, state.filters[key]);
      });
      const query = params.toString();
      const next = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash || ''}`;
      window.history.replaceState(null, '', next);
    } catch (err) {
      /* file:// previews may block history updates; filters still work in memory */
    }
  }

  function reconcileFilters() {
    if (!state.data) return;
    const rows = state.data.rows;
    const years = new Set(rows.map((row) => String(row.year)));
    const trips = new Set(rows.map((row) => row.trip));
    if (state.filters.year !== 'all' && !years.has(String(state.filters.year))) state.filters.year = 'all';
    if (state.filters.trip !== 'all' && !trips.has(state.filters.trip)) state.filters.trip = 'all';
    if (!['all', 'done', 'plan'].includes(state.filters.status)) state.filters.status = 'all';
    Object.keys(EXTRA_FILTERS).forEach((field) => {
      const value = state.filters[field];
      if (value && value !== 'all' && !rows.some((row) => String(getExtraValue(row, field)) === String(value))) {
        state.filters[field] = 'all';
      }
    });
  }

  function getExtraValue(row, field) {
    if (field === 'lodge') return row.lodgeType;
    return row[field];
  }

  function buildFilterOptions() {
    if (!state.data) return;
    const rows = state.data.rows;

    const yearSelect = $('#yearFilter');
    const years = Array.from(new Set(rows.map((row) => row.year))).sort((a, b) => b - a);
    yearSelect.innerHTML = '';
    const allYears = document.createElement('option');
    allYears.value = 'all';
    allYears.textContent = t('allYearsOption', { range: `${Math.min.apply(null, years)}–${Math.max.apply(null, years)}` });
    yearSelect.appendChild(allYears);
    years.forEach((year) => {
      const option = document.createElement('option');
      option.value = String(year);
      option.textContent = String(year);
      yearSelect.appendChild(option);
    });
    yearSelect.value = state.filters.year;

    const tripSelect = $('#tripFilter');
    const summaries = D.tripSummaries(rows);
    tripSelect.innerHTML = '';
    const allTrips = document.createElement('option');
    allTrips.value = 'all';
    allTrips.textContent = t('allTripsOption', { n: summaries.length });
    tripSelect.appendChild(allTrips);
    summaries.forEach((summary) => {
      const option = document.createElement('option');
      option.value = summary.trip;
      option.textContent = summary.trip;
      tripSelect.appendChild(option);
    });
    tripSelect.value = state.filters.trip;
    tripSelect.title = tripSelect.options[tripSelect.selectedIndex] ? tripSelect.options[tripSelect.selectedIndex].textContent : '';

    Object.keys(EXTRA_FILTERS).forEach((field) => {
      const config = EXTRA_FILTERS[field];
      const select = document.getElementById(config.id);
      if (!select) return;
      const counts = new Map();
      rows.forEach((row) => {
        const val = getExtraValue(row, field);
        if (!val) return;
        counts.set(val, (counts.get(val) || 0) + 1);
      });
      const values = Array.from(counts.keys()).sort((a, b) => {
        const diff = counts.get(b) - counts.get(a);
        return diff !== 0 ? diff : String(a).localeCompare(String(b), state.lang === 'en' ? 'en' : 'th');
      });
      select.innerHTML = '';
      const allOption = document.createElement('option');
      allOption.value = 'all';
      allOption.textContent = t('statusAll');
      select.appendChild(allOption);
      values.forEach((val) => {
        const option = document.createElement('option');
        option.value = val;
        option.textContent = valueLabel(config.kind, val);
        select.appendChild(option);
      });
      select.value = state.filters[field] && values.includes(state.filters[field]) ? state.filters[field] : 'all';
      state.filters[field] = select.value;
    });

    buildPivotControls();
    syncFilterControls();
  }

  function buildPivotControls() {
    const rowSelect = $('#pivotRows');
    const colSelect = $('#pivotCols');
    rowSelect.innerHTML = '';
    colSelect.innerHTML = '';
    Object.keys(CFG.dims).forEach((dim) => {
      const label = t(CFG.dims[dim].labelKey);
      const option = document.createElement('option');
      option.value = dim;
      option.textContent = label;
      rowSelect.appendChild(option);
      const colOption = option.cloneNode(true);
      colSelect.appendChild(colOption);
    });
    const noneOption = document.createElement('option');
    noneOption.value = 'none';
    noneOption.textContent = t('colNone');
    colSelect.appendChild(noneOption);
    rowSelect.value = state.pivot.rows;
    colSelect.value = state.pivot.cols;

    const measuresWrap = $('#pivotMeasures');
    measuresWrap.innerHTML = '';
    Object.keys(CFG.measures).forEach((measure) => {
      const label = document.createElement('label');
      label.className = 'measure-toggle';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = measure;
      input.checked = state.pivot.measures.includes(measure);
      const text = document.createElement('span');
      text.textContent = t(CFG.measures[measure].labelKey);
      label.appendChild(input);
      label.appendChild(text);
      measuresWrap.appendChild(label);
    });
  }

  function syncFilterControls() {
    const year = $('#yearFilter');
    const trip = $('#tripFilter');
    const search = $('#searchFilter');
    if (year) year.value = state.filters.year;
    if (trip) {
      trip.value = state.filters.trip;
      trip.title = trip.options[trip.selectedIndex] ? trip.options[trip.selectedIndex].textContent : '';
    }
    $$('.status-btn').forEach((button) => {
      const active = button.dataset.status === state.filters.status;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.textContent = t(button.dataset.status === 'all' ? 'statusAll' : button.dataset.status === 'done' ? 'statusDone' : 'statusPlan');
    });
    Object.keys(EXTRA_FILTERS).forEach((field) => {
      const select = document.getElementById(EXTRA_FILTERS[field].id);
      if (select) select.value = state.filters[field];
    });
    Object.keys(state.filters).forEach((key) => {
      const fallback = key === 'q' ? '' : 'all';
      if (state.filters[key] === fallback && key !== 'q') state.filters[key] = 'all';
    });
    if (search && document.activeElement !== search) search.value = state.filters.q || '';
  }

  function applyLanguage() {
    document.documentElement.lang = state.lang;
    $$('[data-i18n]').forEach((node) => {
      const text = t(node.getAttribute('data-i18n'));
      if (text) node.textContent = text;
    });
    $$('[data-i18n-ph]').forEach((node) => {
      node.setAttribute('placeholder', t(node.getAttribute('data-i18n-ph')));
    });
    const label = $('#langLabel');
    if (label) label.textContent = state.lang === 'th' ? 'EN' : 'TH';
    const refresh = $('#refreshBtn');
    if (refresh) refresh.title = t('autoRefreshHint');
    document.title = state.lang === 'th' ? 'Touring Bicycle — Ride Dashboard' : 'Touring Bicycle — Ride Dashboard (EN)';
    const desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', state.lang === 'th' ? 'แดชบอร์ดบันทึกการปั่นจักรยานทัวร์ริ่งจาก Google Sheets' : 'Interactive touring-bicycle journal powered by Google Sheets.');
    updateSourceIndicator();
    renderNotice();
  }

  function setLoader(visible, errorMode) {
    const loader = $('#appLoader');
    if (!loader) return;
    loader.classList.toggle('is-hidden', !visible);
    loader.classList.toggle('is-error', Boolean(errorMode));
  }

  function setRefreshing(refreshing) {
    const button = $('#refreshBtn');
    if (!button) return;
    button.classList.toggle('is-refreshing', refreshing);
    button.disabled = refreshing;
  }

  function showErrorBanner(message) {
    const banner = $('#errorBanner');
    const text = $('#errorText');
    if (!banner || !text) return;
    text.textContent = message;
    banner.hidden = !message;
  }

  function snapshotDateText(style) {
    if (!state.data || state.data.source !== 'snapshot') return '';
    return D.formatDate(state.data.snapshotDate, state.lang, style || 'short');
  }

  function updateSourceIndicator() {
    const isSnapshot = Boolean(state.data && state.data.source === 'snapshot');
    const pill = $('#refreshBtn');
    const label = $('#liveLabel');
    if (pill) pill.classList.toggle('is-snapshot', isSnapshot);
    if (label) {
      label.textContent = isSnapshot
        ? t('snapshotLabel', { date: snapshotDateText('shortNoYear') })
        : t('liveLabel');
    }
  }

  function renderNotice() {
    if (state.notice === 'snapshot') {
      showErrorBanner(t('snapshotActive', { date: snapshotDateText() }));
    } else if (state.notice === 'snapshotOffline') {
      showErrorBanner(t('snapshotStillOffline', { date: snapshotDateText() }));
    } else if (state.notice === 'stale') {
      showErrorBanner(`${t('loadError')} · ${t('staleData')}`);
    } else {
      showErrorBanner('');
    }
  }

  function adoptDataset(dataset) {
    state.data = dataset;
    reconcileFilters();
    applyLanguage();
    buildFilterOptions();
    renderAll();
    syncUrl();
  }

  async function loadData(isInitial) {
    if (state.loading) return;
    state.loading = true;
    state.error = null;
    const loaderText = $('#loaderText');
    const loaderRetry = $('#loaderRetryBtn');
    if (!state.data) {
      setLoader(true, false);
      if (loaderText) loaderText.textContent = t('loadingText');
      if (loaderRetry) loaderRetry.hidden = true;
    } else {
      setRefreshing(true);
      announce(t('loadingRefresh'));
    }
    try {
      const dataset = await D.load();
      state.notice = null;
      adoptDataset(dataset);
      setLoader(false, false);
      announce(t('loadedMessage'));
    } catch (err) {
      state.error = err;
      if (!state.data) {
        try {
          const snapshot = D.loadSnapshot();
          state.notice = 'snapshot';
          adoptDataset(snapshot);
          setLoader(false, false);
          renderNotice();
          announce(t('snapshotLoadedMessage'));
        } catch (snapshotError) {
          if (loaderText) loaderText.textContent = `${t('loadError')} — ${t('loadErrorHint')}`;
          if (loaderRetry) loaderRetry.hidden = false;
          setLoader(true, true);
          announce(t('loadError'));
        }
      } else if (state.data.source === 'snapshot') {
        state.notice = 'snapshotOffline';
        setLoader(false, false);
        renderNotice();
        announce(t('snapshotStillOffline', { date: snapshotDateText() }));
      } else {
        state.notice = 'stale';
        renderNotice();
        announce(t('loadError'));
      }
    } finally {
      state.loading = false;
      setRefreshing(false);
    }
  }

  function getFiltered() {
    if (!state.data) return [];
    return D.filterRows(state.data.rows, state.filters);
  }

  function renderActiveFilterBar() {
    const bar = $('#activeFilterBar');
    const chips = $('#activeFilterChips');
    if (!bar || !chips) return;
    const active = Object.keys(EXTRA_FILTERS).filter((field) => state.filters[field] && state.filters[field] !== 'all');
    bar.hidden = active.length === 0;
    chips.innerHTML = active.map((field) => {
      const config = EXTRA_FILTERS[field];
      const value = valueLabel(config.kind, state.filters[field]);
      return `<button class="active-filter-chip" type="button" data-clear-extra="${field}" title="${esc(t('removeFilter'))}"><span>${esc(t(config.labelKey))}: ${esc(value)}</span><i>×</i></button>`;
    }).join('');
  }

  function renderFooter(filtered) {
    const count = $('#footerCount');
    const sync = $('#syncTime');
    if (count) count.textContent = t('footerCount', { rows: fmt(filtered.length), trips: fmt(new Set(filtered.map((row) => row.trip)).size) });
    if (sync && state.data) {
      sync.textContent = state.data.source === 'snapshot'
        ? t('snapshotTime', { time: D.formatDateTime(state.data.fetchedAt, state.lang) })
        : t('syncTime', { time: D.formatDateTime(state.data.fetchedAt, state.lang) });
    }
    const right = $('#footerRight');
    if (right) right.textContent = 'GOOGLE SHEETS · A:R';
  }

  function renderKpis(filtered) {
    const summary = D.summarize(filtered);
    const done = filtered.filter((row) => row.statusCode === 'done');
    const plan = filtered.filter((row) => row.statusCode === 'plan');
    const doneSummary = D.summarize(done);
    const planSummary = D.summarize(plan);
    const distance = $('#kpiDistanceValue');
    const distanceSub = $('#kpiDistanceSub');
    const altitude = $('#kpiAltValue');
    const altitudeSub = $('#kpiAltSub');
    const trips = $('#kpiTripValue');
    const tripsSub = $('#kpiTripSub');
    if (distance) distance.textContent = fmt(summary.distance, 2);
    if (distanceSub) distanceSub.textContent = t('kpiDistanceSub', { done: fmt(doneSummary.distance, 2), plan: fmt(planSummary.distance, 2) });
    if (altitude) altitude.textContent = fmt(summary.altitude, 0);
    if (altitudeSub) altitudeSub.textContent = t('kpiAltSub', { avg: fmt(summary.avgAltitude, 1), days: fmt(summary.rows, 0) });
    if (trips) trips.textContent = fmt(summary.trips, 0);
    if (tripsSub) tripsSub.textContent = t('kpiTripSub', { done: fmt(doneSummary.trips, 0), plan: fmt(planSummary.trips, 0) });

    const next = state.data ? D.nextPlanned(state.data.rows, todayIso()) : { state: 'none', trip: null, daysUntil: null, dayNumber: null };
    const label = $('#kpiCountdownLabel');
    const value = $('#kpiCountdownValue');
    const unit = $('#kpiCountdownUnit');
    const sub = $('#kpiCountdownSub');
    if (label) label.textContent = t(next.state === 'active' ? 'kpiCountdownLblActive' : 'kpiCountdownLbl');
    if (next.state === 'upcoming') {
      if (value) value.textContent = fmt(next.daysUntil, 0);
      if (unit) unit.textContent = t('daysUnit');
      if (sub) sub.textContent = t('kpiCountdownSub', { date: dateLabel(next.trip.start), trip: tripBrief(next.trip.trip) });
    } else if (next.state === 'active') {
      if (value) value.textContent = fmt(next.dayNumber, 0);
      if (unit) unit.textContent = t('daysUnit');
      if (sub) sub.textContent = t('kpiCountdownSubActive', { day: fmt(next.dayNumber, 0), trip: tripBrief(next.trip.trip) });
    } else {
      if (value) value.textContent = '—';
      if (unit) unit.textContent = '';
      if (sub) sub.textContent = t(next.state === 'past' ? 'kpiCountdownSubPast' : 'kpiCountdownSubNoPlan');
    }
  }

  function renderScatter(filtered) {
    const wrap = $('#scatterChart');
    if (!wrap) return;
    const sub = $('#scatterSub');
    if (sub) {
      sub.textContent = state.data.rows.length !== filtered.length && filtered.length
        ? t('scatterSubFiltered', { days: fmt(filtered.length), total: fmt(state.data.rows.length) })
        : t('scatterSub', { days: fmt(filtered.length) });
    }
    const note = $('#scatterNote');
    if (note) note.textContent = filtered.length ? t('scatterNote') : t('scatterNoteEmpty');
    C.renderScatter(wrap, filtered, state.lang);
  }

  function shortMapPlace(row, role) {
    if (!row) return '';
    if (row.province === 'กรุงเทพมหานคร' || row.province === 'กรุงเทพ') return state.lang === 'en' ? 'Bangkok' : 'กรุงเทพฯ';
    if (role === 'end') {
      const candidate = row.amphoe || row.province;
      return state.lang === 'en' ? (EN_PLACE_SHORT[candidate] || I18N.value('province', candidate, 'en') || candidate) : candidate;
    }
    return state.lang === 'en' ? (EN_PLACE_SHORT[row.province] || I18N.value('province', row.province, 'en') || row.province) : row.province;
  }

  function hasActiveDataFilters() {
    return ['year', 'status', 'province', 'region', 'country', 'cycling', 'lodge'].some((key) => state.filters[key] !== 'all') || Boolean(state.filters.q);
  }

  function tripSummaryByName(name) {
    if (!state.data || !name) return null;
    const rows = state.data.rows.filter((row) => row.trip === name);
    return rows.length ? D.tripSummaries(rows)[0] : null;
  }

  function getRouteContext() {
    if (!state.data) return { mode: 'empty', source: null, trip: null };
    if (state.filters.trip !== 'all') {
      const chosen = tripSummaryByName(state.filters.trip);
      if (chosen) return { mode: 'selected', source: 'trip', trip: chosen };
    }
    if (hasActiveDataFilters()) {
      const names = Array.from(new Set(state.filtered.map((row) => row.trip)));
      if (names.length === 1) {
        const single = D.tripSummaries(state.filtered)[0];
        if (single) return { mode: 'selected', source: 'filter', trip: single };
      }
    }
    const next = D.nextPlanned(state.data.rows, todayIso());
    if (next.trip && next.state !== 'past') return { mode: 'next', source: 'next', nextState: next.state, trip: next.trip };
    return { mode: 'empty', source: null, trip: null };
  }

  function routePopupHtml(row, index) {
    return `<strong>${esc(dateLabel(row.date))} · ${esc(valueLabel('province', row.province))}</strong><br>${fmt(row.distance, 1)} km · ${fmt(row.altitude, 0)} m<br><span class="popup-coords">${esc(row.lat.toFixed(6))}, ${esc(row.lon.toFixed(6))}</span>`;
  }

  function initCardMap() {
    if (state.cardMap) return true;
    if (!window.L) return false;
    const element = $('#nextMap');
    if (!element) return false;
    const L = window.L;
    const map = L.map(element, {
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: false,
      doubleClickZoom: true,
      dragging: true,
      touchZoom: true,
      keyboard: true,
      center: [14.5, 100.5],
      zoom: 6,
      minZoom: 4,
      maxZoom: 16
    });
    if (map.attributionControl) map.attributionControl.setPrefix(false);
    const labelsPane = map.createPane('cardLabels');
    labelsPane.style.zIndex = '450';
    labelsPane.style.pointerEvents = 'none';
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a>',
      maxZoom: 16
    }).addTo(map);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 16,
      pane: 'cardLabels',
      opacity: 0.74
    }).addTo(map);
    state.cardLayer = L.layerGroup().addTo(map);
    state.cardMap = map;
    return true;
  }

  function renderCardRoute(context) {
    if (state.view !== 'overview') return;
    if (!initCardMap()) {
      const fallback = $('#nextMap');
      if (fallback) fallback.innerHTML = `<div class="chart-empty compact"><span>${esc(t('routeEmpty'))}</span></div>`;
      return;
    }
    const L = window.L;
    const rows = context.trip
      ? context.trip.rows.slice().sort((a, b) => (a.dateMs || 0) - (b.dateMs || 0)).filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lon))
      : [];
    state.cardLayer.clearLayers();
    state.cardMap.invalidateSize();
    if (!rows.length) {
      state.cardMap.setView([15, 101], 5, { animate: false });
      return;
    }
    const latlngs = rows.map((row) => [row.lat, row.lon]);
    L.polyline(latlngs, { color: '#080c10', weight: 7, opacity: 0.82, lineJoin: 'round', lineCap: 'round' }).addTo(state.cardLayer);
    L.polyline(latlngs, { color: '#ff8b35', weight: 3.1, opacity: 0.98, lineJoin: 'round', lineCap: 'round' }).addTo(state.cardLayer);
    const numbered = context.mode === 'next' && rows.length <= 16;
    rows.forEach((row, index) => {
      const first = index === 0;
      const last = index === rows.length - 1;
      let marker;
      if (numbered) {
        const icon = L.divIcon({
          className: 'route-marker-wrap',
          html: `<span class="route-marker card-route-marker ${first ? 'start' : ''} ${last ? 'end' : ''}">${index + 1}</span>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11]
        });
        marker = L.marker([row.lat, row.lon], { icon, keyboard: true, title: `${dateLabel(row.date)} · ${row.province}` });
      } else {
        marker = L.circleMarker([row.lat, row.lon], {
          radius: first || last ? 5.6 : 3.7,
          color: first ? '#ffe2a1' : last ? '#ffb778' : '#2a170a',
          weight: first || last ? 2 : 1.1,
          fillColor: first ? '#f3c453' : last ? '#ff7a1c' : '#ff9b45',
          fillOpacity: 0.96
        });
      }
      marker.bindPopup(routePopupHtml(row, index));
      marker.bindTooltip(`${index + 1}. ${dateLabel(row.date, 'shortNoYear')} · ${valueLabel('province', row.province)}`, {
        direction: 'top',
        offset: [0, -4],
        opacity: 0.96,
        className: 'route-map-tip'
      });
      marker.addTo(state.cardLayer);
    });
    state.cardMap.fitBounds(L.latLngBounds(latlngs), {
      paddingTopLeft: [18, 20],
      paddingBottomRight: [18, 18],
      maxZoom: context.mode === 'next' ? 8 : 10
    });
  }

  function renderNextCard() {
    if (!state.data) return;
    const context = getRouteContext();
    const trip = context.trip;
    const hasTrip = Boolean(trip);
    const isSelected = context.mode === 'selected';
    const eyebrow = $('#nextEyebrow');
    const titleA = $('#nextTitleA');
    const titleB = $('#nextTitleB');
    const nextDate = $('#nextDate');
    const statsDays = $('#nextStatsDays');
    const statsKm = $('#nextStatsKm');
    const statsAlt = $('#nextStatsAlt');
    const routeBtn = $('#nextRouteBtn');
    const routeBtnLabel = $('#nextRouteBtnLabel');
    const kicker = $('#nextCardKicker');
    const nextCard = $('#nextCard');
    if (nextCard) {
      nextCard.classList.toggle('is-empty', !hasTrip);
      nextCard.classList.toggle('is-selected-route', isSelected);
    }
    if (kicker) kicker.textContent = isSelected ? 'SELECTED ROUTE' : 'NEXT EXPEDITION';

    if (hasTrip) {
      const parts = tripDisplay(trip.trip, state.lang);
      if (eyebrow) eyebrow.textContent = isSelected
        ? t(context.source === 'trip' ? 'selectedRouteLabel' : 'selectedFilterRouteLabel')
        : t(context.nextState === 'active' ? 'nextLabelActive' : 'nextLabel');
      if (titleA) titleA.textContent = parts.a;
      if (titleB) titleB.textContent = parts.b || '';
      if (nextDate) nextDate.textContent = dateRangeLabel(trip.start, trip.end);
      if (statsDays) statsDays.textContent = fmt(trip.days, 0);
      if (statsKm) statsKm.textContent = fmt(trip.distance, 0);
      if (statsAlt) statsAlt.textContent = fmt(trip.altitude, 0);
      if (routeBtn) {
        routeBtn.disabled = false;
        routeBtn.classList.remove('is-disabled');
      }
      if (routeBtnLabel) routeBtnLabel.textContent = isSelected ? t('openFullRoute') : t('viewRoute');
    } else {
      if (eyebrow) eyebrow.textContent = t('nextLabelNone');
      if (titleA) titleA.textContent = t('routeNoPlan');
      if (titleB) titleB.textContent = '';
      if (nextDate) nextDate.textContent = '';
      if (statsDays) statsDays.textContent = '—';
      if (statsKm) statsKm.textContent = '—';
      if (statsAlt) statsAlt.textContent = '—';
      if (routeBtn) {
        routeBtn.disabled = true;
        routeBtn.classList.add('is-disabled');
      }
      if (routeBtnLabel) routeBtnLabel.textContent = t('viewRoute');
    }
    renderCardRoute(context);
  }

  function renderStatus(filtered) {
    const block = $('#statusBlock');
    const regionList = $('#regionList');
    const regionTotal = $('#regionTotal');
    if (!block) return;
    if (!filtered.length) {
      block.innerHTML = `<div class="chart-empty compact"><span>${esc(t('chartNoData'))}</span></div>`;
      if (regionList) regionList.innerHTML = '';
      if (regionTotal) regionTotal.textContent = '';
      return;
    }
    const total = filtered.length;
    const done = filtered.filter((row) => row.statusCode === 'done');
    const plan = filtered.filter((row) => row.statusCode === 'plan');
    const donePct = done.length / total * 100;
    const planPct = plan.length / total * 100;
    const R = 45;
    const C1 = 2 * Math.PI * R;
    const gap = 1.8;
    const doneArc = donePct > 0 ? Math.max(0.5, C1 * donePct / 100 - gap) : 0;
    const planArc = planPct > 0 ? Math.max(0.5, C1 * planPct / 100 - gap) : 0;
    const doneSummary = D.summarize(done);
    const planSummary = D.summarize(plan);
    const doneOffset = -C1 * donePct / 100 + 0.3;
    const planOffset = -(C1 * donePct / 100) + 0.6;
    block.innerHTML = `
      <div class="status-layout">
        <div class="donut-wrap">
          <svg viewBox="0 0 122 122" aria-hidden="true">
            <circle cx="61" cy="61" r="${R}" fill="none" stroke="#26313c" stroke-width="10.5"/>
            ${doneArc > 0 ? `<circle cx="61" cy="61" r="${R}" fill="none" stroke="#f3c453" stroke-width="10.5" stroke-linecap="round" stroke-dasharray="${doneArc.toFixed(2)} ${(C1 - doneArc).toFixed(2)}" stroke-dashoffset="0"/>` : ''}
            ${planArc > 0 ? `<circle cx="61" cy="61" r="${R}" fill="none" stroke="#ff7a1c" stroke-width="10.5" stroke-linecap="round" stroke-dasharray="${planArc.toFixed(2)} ${(C1 - planArc).toFixed(2)}" stroke-dashoffset="${planOffset.toFixed(2)}"/>` : ''}
          </svg>
          <div class="donut-center"><strong>${donePct.toFixed(1)}%</strong><span>${esc(t('statusDone'))}</span></div>
        </div>
        <div class="status-lines">
          <button class="status-line ${state.filters.status === 'done' ? 'is-active' : ''}" type="button" data-status-filter="done" title="${esc(t('statusFilterTip'))}">
            <span class="status-line-top"><i class="dot done"></i>${esc(t('statusDone'))}</span>
            <strong>${fmt(doneSummary.distance, 2)}<small> km</small></strong>
            <small>${fmt(doneSummary.rows, 0)} ${esc(t('daysLabel'))}</small>
          </button>
          <button class="status-line ${state.filters.status === 'plan' ? 'is-active' : ''}" type="button" data-status-filter="plan" title="${esc(t('statusFilterTip'))}">
            <span class="status-line-top"><i class="dot plan"></i>${esc(t('statusPlan'))}</span>
            <strong>${fmt(planSummary.distance, 2)}<small> km</small></strong>
            <small>${fmt(planSummary.rows, 0)} ${esc(t('daysLabel'))}</small>
          </button>
        </div>
      </div>`;
    if (regionTotal) regionTotal.textContent = t('regionTotal', { days: fmt(total, 0) });
    if (!regionList) return;
    const byRegion = new Map();
    filtered.forEach((row) => {
      if (!byRegion.has(row.region)) byRegion.set(row.region, []);
      byRegion.get(row.region).push(row);
    });
    const allRegions = Array.from(byRegion.entries()).sort((a, b) => b[1].length - a[1].length);
    const top = allRegions.slice(0, 4);
    const rest = allRegions.slice(4).reduce((sum, entry) => sum + entry[1].length, 0);
    const rows = top.map(([region, items]) => ({ region, label: valueLabel('region', region), count: items.length, raw: true }));
    if (rest > 0) rows.push({ region: null, label: t('otherRegions'), count: rest, raw: false });
    const max = Math.max.apply(null, rows.map((row) => row.count));
    regionList.innerHTML = rows.map((row) => {
      const content = `<span class="region-name">${esc(row.label)}</span><span class="region-bar"><i style="width:${(row.count / max * 100).toFixed(1)}%"></i></span><strong>${fmt(row.count, 0)}</strong>`;
      if (row.raw) {
        return `<button class="region-row ${state.filters.region === row.region ? 'is-active' : ''}" type="button" data-region="${esc(row.region)}" title="${esc(t('regionFilterTip'))}">${content}</button>`;
      }
      return `<div class="region-row">${content}</div>`;
    }).join('');
  }

  function renderYearly(filtered) {
    const wrap = $('#yearlyChart');
    const note = $('#peakYearNote');
    if (!wrap || !state.data) return;
    const years = Array.from(new Set(state.data.rows.map((row) => row.year))).sort((a, b) => a - b);
    if (!filtered.length) {
      if (note) note.textContent = t('peakYearNone');
      C.renderYearly(wrap, [], years, state.lang, state.filters.year);
      return;
    }
    const totals = new Map();
    filtered.forEach((row) => totals.set(row.year, (totals.get(row.year) || 0) + row.distance));
    let maxYear = null;
    let maxValue = -1;
    totals.forEach((value, year) => {
      if (value > maxValue) {
        maxValue = value;
        maxYear = year;
      }
    });
    if (note) note.textContent = maxYear === null ? t('peakYearNone') : t('peakYearNote', { year: maxYear, km: fmt(maxValue, 0) });
    C.renderYearly(wrap, filtered, years, state.lang, state.filters.year);
  }

  function renderProvinces(filtered) {
    const list = $('#provinceList');
    if (!list) return;
    if (!filtered.length) {
      list.innerHTML = `<div class="chart-empty compact"><span>${esc(t('chartNoData'))}</span></div>`;
      return;
    }
    const map = new Map();
    filtered.forEach((row) => {
      if (!row.province) return;
      if (!map.has(row.province)) map.set(row.province, []);
      map.get(row.province).push(row);
    });
    const all = Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length).slice(0, 8);
    if (!all.length) {
      list.innerHTML = `<div class="chart-empty compact"><span>${esc(t('chartNoData'))}</span></div>`;
      return;
    }
    const max = all[0][1].length;
    list.innerHTML = all.map(([province, items], index) => `
      <button class="province-row ${state.filters.province === province ? 'is-active' : ''}" type="button" data-province="${esc(province)}" title="${esc(t('provinceFilterTip'))}">
        <span class="province-rank">${pad2(index + 1)}</span>
        <span class="province-name">${esc(valueLabel('province', province))}</span>
        <span class="province-bar"><i style="width:${(items.length / max * 100).toFixed(1)}%"></i></span>
        <strong>${fmt(items.length, 0)}</strong>
      </button>`).join('');
  }

  // ── Pivot table ──────────────────────────────────────────────────────────────

  function dimValue(row, dim) {
    if (dim === 'status') return row.statusCode;
    if (dim === 'lodge') return row.lodgeType;
    return row[dim];
  }

  function dimLabel(dim, value) {
    if (dim === 'status') return statusLabel(value);
    if (dim === 'trip') return stripTripDate(value);
    return valueLabel(dim, value);
  }

  function statusOrder(value) {
    return { done: 0, plan: 1, other: 2 }[value] ?? 9;
  }

  function sortedGroups(dim, groups) {
    const entries = Array.from(groups.entries());
    if (dim === 'year') entries.sort((a, b) => Number(a[0]) - Number(b[0]));
    else if (dim === 'status') entries.sort((a, b) => statusOrder(a[0]) - statusOrder(b[0]));
    else if (dim === 'trip') {
      const start = (items) => Math.min.apply(null, items.map((row) => row.dateMs || Infinity));
      entries.sort((a, b) => start(a[1]) - start(b[1]) || String(a[0]).localeCompare(String(b[0]), 'th'));
    } else entries.sort((a, b) => b[1].length - a[1].length || dimLabel(dim, a[0]).localeCompare(dimLabel(dim, b[0]), state.lang === 'en' ? 'en' : 'th'));
    return entries;
  }

  function aggregateRows(rows, measure) {
    if (measure === 'distance') return rows.reduce((sum, row) => sum + row.distance, 0);
    if (measure === 'altitude') return rows.reduce((sum, row) => sum + row.altitude, 0);
    if (measure === 'days') return rows.length;
    if (measure === 'trips') return new Set(rows.map((row) => row.trip)).size;
    return 0;
  }

  function formatMeasure(value, measure, empty) {
    if (empty && value === 0) return '—';
    return fmt(value, CFG.measures[measure].kind === 'decimal' ? 2 : 0);
  }

  function renderPivot() {
    if (!state.data) return;
    const filtered = state.filtered;
    const rowsDim = CFG.dims[state.pivot.rows] ? state.pivot.rows : CFG.defaults.pivotRows;
    const colsDim = state.pivot.cols === 'none' ? null : CFG.dims[state.pivot.cols] ? state.pivot.cols : CFG.defaults.pivotCols;
    let measures = state.pivot.measures.filter((measure) => CFG.measures[measure]);
    if (!measures.length) measures = CFG.defaults.pivotMeasures.slice();
    const byRow = new Map();
    filtered.forEach((row) => {
      const val = dimValue(row, rowsDim);
      if (!byRow.has(val)) byRow.set(val, []);
      byRow.get(val).push(row);
    });
    const rowGroups = sortedGroups(rowsDim, byRow);
    let colGroups = [{ key: '__all__', label: t('totalLabel'), rows: filtered }];
    if (colsDim) {
      const byCol = new Map();
      filtered.forEach((row) => {
        const val = dimValue(row, colsDim);
        if (!byCol.has(val)) byCol.set(val, []);
        byCol.get(val).push(row);
      });
      const colKeys = sortedGroups(colsDim, byCol);
      colGroups = colKeys.map(([value, items]) => ({ key: String(value), value, label: dimLabel(colsDim, value), rows: items }));
    }
    state.pivotView = { filtered, rowsDim, colsDim, measures, rowGroups, colGroups, allColRowLength: filtered.length };

    const title = $('#pivotTableTitle');
    if (title) {
      title.textContent = colsDim ? t('pivotTableTitle', { row: t(CFG.dims[rowsDim].labelKey), col: t(CFG.dims[colsDim].labelKey) }) : t('pivotTableTitleSingle', { row: t(CFG.dims[rowsDim].labelKey) });
    }
    const meta = $('#pivotTableMeta');
    if (meta) meta.textContent = t('pivotMeta', { groups: fmt(rowGroups.length), rows: fmt(filtered.length) });
    const hint = $('#pivotHint');
    if (hint) hint.textContent = t('pivotHint') + (measures.includes('trips') ? t('pivotHintTripOverlap') : '');

    const table = $('#pivotTable');
    const scroll = $('#pivotTableScroll');
    const emptyNode = $('#pivotEmpty');
    if (!filtered.length) {
      if (scroll) scroll.hidden = true;
      if (emptyNode) {
        emptyNode.hidden = false;
        emptyNode.innerHTML = `<div class="empty-illustration"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/><circle cx="19" cy="17" r="3.2"/><path d="m17.7 17 1 1 1.8-2"/></svg></div><strong>${esc(t('pivotNoData'))}</strong><span>${esc(t('pivotNoDataHint'))}</span>`;
      }
      const thead = $('#pivotThead');
      const tbody = $('#pivotBody');
      const tfoot = $('#pivotFoot');
      if (thead) thead.innerHTML = '';
      if (tbody) tbody.innerHTML = '';
      if (tfoot) tfoot.innerHTML = '';
      return;
    }
    if (scroll) scroll.hidden = false;
    if (emptyNode) emptyNode.hidden = true;
    const rowLabel = t(CFG.dims[rowsDim].labelKey);
    const measureLabel = (m) => t(CFG.measures[m].labelKey);
    let thead = '';
    if (!colsDim) {
      thead = `<tr><th>${esc(rowLabel)}</th>${measures.map((m) => `<th class="num">${esc(measureLabel(m))}</th>`).join('')}</tr>`;
    } else {
      thead = `<tr><th rowspan="2">${esc(rowLabel)}</th>${colGroups.map((group) => `<th class="group-th" colspan="${measures.length}">${esc(group.label)}</th>`).join('')}</tr>`;
      thead += `<tr>${colGroups.map((group) => measures.map((m) => `<th class="num measure-th">${esc(measureLabel(m))}</th>`).join('')).join('')}</tr>`;
    }
    $('#pivotThead').innerHTML = thead;

    const colRows = (group, rowRows) => rowRows.filter((row) => colsDim ? dimValue(row, colsDim) === group.value : true);
    let tbody = '';
    rowGroups.forEach(([value, items]) => {
      const label = dimLabel(rowsDim, value);
      const rowLabelHtml = rowsDim === 'status'
        ? `<span class="status-badge ${value === 'plan' ? 'plan' : 'done'}">${esc(label)}</span>`
        : `<span class="pivot-row-name ${rowsDim === 'year' ? 'pivot-year' : ''}">${esc(label)}</span><svg class="pivot-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`;
      let cells = '';
      colGroups.forEach((group) => {
        const scoped = colsDim ? colRows(group, items) : items;
        measures.forEach((measure) => {
          const val = aggregateRows(scoped, measure);
          const cls = measure === 'distance' ? 'distance' : measure === 'altitude' ? 'altitude' : '';
          cells += `<td class="num ${cls} ${val === 0 ? 'is-zero' : ''}">${formatMeasure(val, measure, scoped.length === 0)}</td>`;
        });
      });
      tbody += `<tr class="pivot-data-row" tabindex="0" data-pivot-row="${esc(String(value))}"><td class="pivot-row-head">${rowLabelHtml}</td>${cells}</tr>`;
    });
    $('#pivotBody').innerHTML = tbody;

    let tfoot = '<tr><td class="total-label">' + esc(t('totalLabel')) + '</td>';
    colGroups.forEach((group) => {
      measures.forEach((measure) => {
        const val = aggregateRows(group.rows, measure);
        const cls = measure === 'distance' ? 'total-distance' : '';
        tfoot += `<td class="num ${cls}">${formatMeasure(val, measure, false)}</td>`;
      });
    });
    tfoot += '</tr>';
    $('#pivotFoot').innerHTML = tfoot;
  }

  function renderAll() {
    if (!state.data) return;
    state.filtered = getFiltered();
    syncFilterControls();
    renderKpis(state.filtered);
    renderScatter(state.filtered);
    renderNextCard();
    renderStatus(state.filtered);
    renderYearly(state.filtered);
    renderProvinces(state.filtered);
    renderActiveFilterBar();
    renderFooter(state.filtered);
    renderPivot();
  }

  // ── Dialogs: timetable, spreadsheets ─────────────────────────────────────────

  function openDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    document.body.classList.add('modal-open');
  }

  function closeDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else dialog.removeAttribute('open');
    if (!$$('dialog[open]').length) document.body.classList.remove('modal-open');
  }

  function renderDataNote() {
    const body = $('#dataNoteBody');
    if (!body || !state.data) return;
    const data = state.data;
    const corrections = data.corrections || [];
    let html = `<p class="data-note-intro">${esc(t('dataNoteIntro'))}</p>`;
    html += `<div class="data-impact-grid">
      <div><span>${esc(t('dataNoteRaw'))}</span><strong>${fmt(data.rawTotal, 2)} <small>km</small></strong></div>
      <div><span>${esc(t('dataNoteCorrected'))}</span><strong>${fmt(data.correctedTotal, 2)} <small>km</small></strong></div>
      <div><span>${esc(t('dataNoteRows'))}</span><strong>${fmt(corrections.length, 0)} <small>${esc(t('rowsUnit'))}</small></strong></div>
    </div>`;
    if (!corrections.length) {
      html += `<p class="data-note-none">${esc(t('dataNoteNone'))}</p>`;
    } else {
      html += '<div class="table-scroll"><table class="data-note-table"><thead><tr>';
      html += `<th>#</th><th>${esc(t('dataNoteTrip'))}</th><th class="num">${esc(t('dataNoteOriginal'))} (km)</th><th class="num">${esc(t('dataNoteReplacement'))} (km)</th></tr></thead><tbody>`;
      corrections.forEach((item, index) => {
        html += `<tr><td>${fmt(index + 1)}</td><td>${esc(stripTripDate(item.trip))}</td><td class="num">${fmt(item.original, 2)}</td><td class="num replacement">${fmt(item.replacement, 2)}</td></tr>`;
      });
      html += '</tbody></table></div>';
    }
    html += `<p class="data-note-foot">${esc(t('dataNoteFootnote'))}</p>`;
    body.innerHTML = html;
  }

  function openDataNote() {
    renderDataNote();
    openDialog($('#dataDialog'));
  }

  function initRouteMap() {
    if (state.routeMap) return true;
    if (!window.L) return false;
    const el = $('#routeMap');
    if (!el) return false;
    state.routeMap = window.L.map(el, {
      zoomControl: true,
      attributionControl: true,
      scrollWheelZoom: true,
      center: [14.5, 100.5],
      zoom: 6
    });
    const labelsPane = state.routeMap.createPane('labels');
    labelsPane.style.zIndex = '450';
    labelsPane.style.pointerEvents = 'none';
    window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
      maxZoom: 16
    }).addTo(state.routeMap);
    window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 16,
      pane: 'labels'
    }).addTo(state.routeMap);
    state.routeLayer = window.L.layerGroup().addTo(state.routeMap);
    return true;
  }

  function openRouteDialog() {
    if (!state.data) return;
    const context = getRouteContext();
    const trip = context.trip;
    if (!trip) {
      showToast(t('routeNoPlan'));
      return;
    }
    const rows = trip.rows.slice().sort((a, b) => (a.dateMs || 0) - (b.dateMs || 0));
    const parts = tripDisplay(trip.trip, state.lang);
    const title = parts.b ? `${parts.a} · ${parts.b}` : parts.a;
    const kicker = $('#routeDialogKicker');
    if (kicker) kicker.textContent = context.mode === 'selected' ? 'SELECTED ROUTE · PUBLIC ROUTE' : 'NEXT EXPEDITION · PUBLIC ROUTE';
    $('#routeDialogTitle').textContent = title;
    $('#routeSubtitle').textContent = dateRangeLabel(trip.start, trip.end);
    const summary = $('#routeSummary');
    if (summary) {
      summary.innerHTML = `
        <div><span>${esc(t('routeSummaryDays'))}</span><strong>${fmt(rows.length, 0)} <small>${esc(t('daysLabel'))}</small></strong></div>
        <div><span>${esc(t('routeSummaryDistance'))}</span><strong>${fmt(trip.distance, 0)} <small>km</small></strong></div>
        <div><span>${esc(t('routeSummaryAltitude'))}</span><strong>${fmt(trip.altitude, 0)} <small>m</small></strong></div>
        <div><span>${esc(t('routeStart'))}</span><strong class="small">${esc(shortMapPlace(rows[0], 'start'))}</strong></div>
        <div><span>${esc(t('routeEnd'))}</span><strong class="small">${esc(shortMapPlace(rows[rows.length - 1], 'end'))}</strong></div>`;
    }
    const itinerary = $('#routeItinerary');
    if (itinerary) {
      itinerary.innerHTML = rows.map((row, index) => `
        <button class="route-stop" type="button" data-route-index="${index}">
          <span class="stop-num">${pad2(index + 1)}</span>
          <span class="stop-body">
            <span class="stop-top"><strong>${esc(dateLabel(row.date, 'shortNoYear'))} · ${esc(valueLabel('province', row.province))}</strong><span>${fmt(row.distance, 1)} km · ${fmt(row.altitude, 0)} m</span></span>
            <span class="stop-sub">${esc(t('routeDay', { n: index + 1 }))}${row.amphoe ? ` · ${esc(row.amphoe)}` : ''}</span>
            <code class="stop-coords">${esc(row.lat.toFixed(6))}, ${esc(row.lon.toFixed(6))}</code>
          </span>
        </button>`).join('');
    }
    openDialog($('#routeDialog'));
    window.setTimeout(() => {
      if (!initRouteMap()) {
        if (summary) summary.insertAdjacentHTML('afterend', `<p class="modal-note">${esc(t('routeEmpty'))}</p>`);
        return;
      }
      const L = window.L;
      state.routeLayer.clearLayers();
      state.routeMarkers = [];
      state.routeMap.invalidateSize();
      const valid = rows.filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lon));
      if (!valid.length) return;
      const latlngs = valid.map((row) => [row.lat, row.lon]);
      L.polyline(latlngs, { color: '#0b1015', weight: 8, opacity: 0.8, lineJoin: 'round', lineCap: 'round' }).addTo(state.routeLayer);
      L.polyline(latlngs, { color: '#ff8b35', weight: 3.5, opacity: 0.98, lineJoin: 'round', lineCap: 'round' }).addTo(state.routeLayer);
      const numbered = valid.length <= 16;
      valid.forEach((row, index) => {
        const first = index === 0;
        const last = index === valid.length - 1;
        let marker;
        if (numbered) {
          const icon = L.divIcon({
            className: 'route-marker-wrap',
            html: `<span class="route-marker ${first ? 'start' : ''} ${last ? 'end' : ''}">${index + 1}</span>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14]
          });
          marker = L.marker([row.lat, row.lon], { icon, keyboard: true, title: `${dateLabel(row.date)} · ${row.province}` });
        } else {
          marker = L.circleMarker([row.lat, row.lon], {
            radius: first || last ? 6.2 : 4.3,
            color: first ? '#ffe2a1' : last ? '#ffb778' : '#2a170a',
            weight: first || last ? 2 : 1.2,
            fillColor: first ? '#f3c453' : last ? '#ff7a1c' : '#ff9b45',
            fillOpacity: 0.97
          });
          marker.bindTooltip(`${index + 1}. ${dateLabel(row.date, 'shortNoYear')} · ${valueLabel('province', row.province)}`, { direction: 'top', offset: [0, -5], className: 'route-map-tip' });
        }
        marker.bindPopup(routePopupHtml(row, index));
        marker.on('click', () => {
          $$('.route-stop').forEach((item) => item.classList.remove('is-active'));
          const item = document.querySelector(`[data-route-index="${index}"]`);
          if (item) item.classList.add('is-active');
        });
        state.routeMarkers.push(marker);
        marker.addTo(state.routeLayer);
      });
      state.routeMap.fitBounds(L.latLngBounds(latlngs), { padding: [28, 28], maxZoom: 10 });
      $$('.route-stop').forEach((item) => {
        item.addEventListener('click', () => {
          const index = Number(item.dataset.routeIndex);
          const marker = state.routeMarkers[index];
          if (!marker) return;
          $$('.route-stop').forEach((other) => other.classList.toggle('is-active', other === item));
          state.routeMap.flyTo(marker.getLatLng(), Math.max(state.routeMap.getZoom(), 10), { duration: 0.65 });
          marker.openPopup();
        });
      });
    }, 120);
  }

  function openDayDetail(row) {
    if (!row) return;
    const title = `${dateLabel(row.date)} · ${valueLabel('province', row.province)}`;
    renderDetailDialog([row], title);
  }

  function renderDetailDialog(rows, titleText, groupValue) {
    const dialog = $('#detailDialog');
    const title = $('#detailDialogTitle');
    const meta = $('#detailMeta');
    const summary = $('#detailSummary');
    const body = $('#detailBody');
    const sums = D.summarize(rows);
    if (title) title.textContent = titleText || '';
    if (meta) meta.textContent = t('detailMeta', { trips: fmt(sums.trips, 0), days: fmt(sums.rows, 0), distance: fmt(sums.distance, 2) });
    if (summary) {
      summary.innerHTML = `
        <div><span>${esc(t('detailTrips'))}</span><strong>${fmt(sums.trips, 0)}</strong></div>
        <div><span>${esc(t('detailDays'))}</span><strong>${fmt(sums.rows, 0)}</strong></div>
        <div><span>${esc(t('detailDistance'))}</span><strong>${fmt(sums.distance, 2)} <small>km</small></strong></div>
        <div><span>${esc(t('detailAltitude'))}</span><strong>${fmt(sums.altitude, 0)} <small>m</small></strong></div>`;
    }
    if (!body) return;
    if (!rows.length) {
      body.innerHTML = `<div class="chart-empty"><span>${esc(t('detailNoRows'))}</span></div>`;
    } else {
      const grouped = D.groupBy(rows, (row) => row.trip);
      const trips = Array.from(grouped.entries()).sort((a, b) => {
        const da = Math.min.apply(null, a[1].map((row) => row.dateMs || Infinity));
        const db = Math.min.apply(null, b[1].map((row) => row.dateMs || Infinity));
        return da - db;
      });
      body.innerHTML = trips.map(([trip, items]) => {
        const sorted = items.slice().sort((a, b) => (a.dateMs || 0) - (b.dateMs || 0));
        const tripSum = D.summarize(sorted);
        const rowsHtml = sorted.map((row) => {
          const corrected = row.distanceAdjusted
            ? `<span class="adjust-mark" title="${esc(t('detailCorrectedTag'))}: ${fmt(row.distanceOriginal, 2)} → ${fmt(row.distanceReplacement, 2)}">≈</span>`
            : '';
          return `<tr>
            <td>${esc(dateLabel(row.date))}</td>
            <td class="num">${fmt(row.day, 0)}</td>
            <td>${esc(valueLabel('province', row.province))}${row.amphoe ? `<small>${esc(row.amphoe)}</small>` : ''}</td>
            <td>${esc(row.lodge || '—')}</td>
            <td class="num">${fmt(row.distance, 2)}${corrected}</td>
            <td class="num">${fmt(row.altitude, 0)}</td>
            <td>${esc(row.remark || '—')}</td>
          </tr>`;
        }).join('');
        return `<section class="detail-trip-block">
          <div class="detail-trip-head"><div><span>${esc(t('detailTripHeading'))}</span><h3>${esc(stripTripDate(trip))}</h3></div><div class="detail-trip-meta"><strong>${fmt(tripSum.distance, 2)} km</strong><span>${fmt(tripSum.rows, 0)} ${esc(t('daysLabel'))} · ${fmt(tripSum.altitude, 0)} m</span></div></div>
          <div class="table-scroll"><table class="detail-table"><thead><tr><th>${esc(t('detailDate'))}</th><th class="num">${esc(t('detailDay'))}</th><th>${esc(t('detailProvince'))}</th><th>${esc(t('detailLodge'))}</th><th class="num">${esc(t('detailDistanceCol'))}</th><th class="num">${esc(t('detailAltitudeCol'))}</th><th>${esc(t('detailRemark'))}</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
        </section>`;
      }).join('');
    }
    openDialog(dialog);
  }

  function openPivotDetail(rowValue) {
    if (!state.pivotView) return;
    const pv = state.pivotView;
    const matching = pv.filtered.filter((row) => String(dimValue(row, pv.rowsDim)) === String(rowValue));
    const title = t('detailTitle', { value: dimLabel(pv.rowsDim, rowValue) });
    renderDetailDialog(matching, title, rowValue);
  }

  // ── Export ───────────────────────────────────────────────────────────────────

  function csvEscape(value) {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function exportPivotCsv() {
    const pv = state.pivotView;
    if (!pv) return;
    const rowLabel = t(CFG.dims[pv.rowsDim].labelKey);
    const measureLabel = (m) => t(CFG.measures[m].labelKey);
    const head = [rowLabel];
    if (pv.colsDim) pv.colGroups.forEach((group) => pv.measures.forEach((m) => head.push(`${group.label} — ${measureLabel(m)}`)));
    else pv.measures.forEach((m) => head.push(measureLabel(m)));
    const lines = [head.map(csvEscape).join(',')];
    pv.rowGroups.forEach(([value, items]) => {
      const line = [dimLabel(pv.rowsDim, value)];
      pv.colGroups.forEach((group) => {
        const scoped = pv.colsDim ? items.filter((row) => dimValue(row, pv.colsDim) === group.value) : items;
        pv.measures.forEach((m) => {
          const val = aggregateRows(scoped, m);
          line.push(Number.isInteger(val) ? String(val) : val.toFixed(7));
        });
      });
      lines.push(line.map(csvEscape).join(','));
    });
    const total = [t('totalLabel')];
    pv.colGroups.forEach((group) => pv.measures.forEach((m) => {
      const val = aggregateRows(group.rows, m);
      total.push(Number.isInteger(val) ? String(val) : val.toFixed(7));
    }));
    lines.push(total.map(csvEscape).join(','));
    try {
      const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `touring-bicycle-pivot-${todayIso().replace(/-/g, '')}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast(t('csvDone'));
      announce(t('csvDone'));
    } catch (err) {
      showToast(t('csvBlocked'));
    }
  }

  // ── Interactions ─────────────────────────────────────────────────────────────

  function setFilter(key, value) {
    state.filters[key] = value;
    renderAll();
    syncUrl();
  }

  function toggleFilter(key, value) {
    const next = state.filters[key] === value ? 'all' : value;
    setFilter(key, next);
  }

  function setView(view) {
    state.view = view === 'pivot' ? 'pivot' : 'overview';
    $$('.nav-tab').forEach((button) => button.classList.toggle('active', button.dataset.view === state.view));
    $$('.view').forEach((section) => section.classList.toggle('active', section.id === `view-${state.view}`));
    renderAll();
    if (state.view === 'overview' && state.cardMap) {
      window.setTimeout(() => {
        state.cardMap.invalidateSize();
        renderNextCard();
      }, 0);
    }
    syncUrl();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function setLanguage(lang) {
    state.lang = lang === 'en' ? 'en' : 'th';
    try { localStorage.setItem('bike_dashboard_lang', state.lang); } catch (err) { /* preview only */ }
    applyLanguage();
    if (state.data) {
      buildFilterOptions();
      renderAll();
    }
    syncUrl();
  }

  function bindEvents() {
    $('#yearFilter').addEventListener('change', (event) => setFilter('year', event.target.value));
    $('#tripFilter').addEventListener('change', (event) => setFilter('trip', event.target.value));
    $$('.status-btn').forEach((button) => button.addEventListener('click', () => setFilter('status', button.dataset.status)));

    $('#searchFilter').addEventListener('input', (event) => {
      const value = event.target.value;
      window.clearTimeout(state.searchTimer);
      state.searchTimer = window.setTimeout(() => {
        state.filters.q = value.trim();
        renderAll();
        syncUrl();
      }, 180);
    });

    $('#resetFiltersBtn').addEventListener('click', () => {
      state.filters = { year: 'all', trip: 'all', status: 'all', q: '', province: 'all', region: 'all', country: 'all', cycling: 'all', lodge: 'all' };
      const search = $('#searchFilter');
      if (search) search.value = '';
      renderAll();
      syncUrl();
    });

    $('#clearExtraFiltersBtn').addEventListener('click', () => {
      Object.keys(EXTRA_FILTERS).forEach((field) => { state.filters[field] = 'all'; });
      renderAll();
      syncUrl();
    });

    $('#activeFilterChips').addEventListener('click', (event) => {
      const chip = event.target.closest('[data-clear-extra]');
      if (!chip) return;
      state.filters[chip.dataset.clearExtra] = 'all';
      renderAll();
      syncUrl();
    });

    Object.keys(EXTRA_FILTERS).forEach((field) => {
      const select = document.getElementById(EXTRA_FILTERS[field].id);
      if (select) select.addEventListener('change', () => setFilter(field, select.value));
    });

    $$('.nav-tab').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
    $('#langBtn').addEventListener('click', () => setLanguage(state.lang === 'th' ? 'en' : 'th'));
    $('#refreshBtn').addEventListener('click', () => loadData(false));
    $('#loaderRetryBtn').addEventListener('click', () => loadData(true));
    $('#errorRetryBtn').addEventListener('click', () => loadData(false));
    $('#nextRouteBtn').addEventListener('click', openRouteDialog);
    $('#dataNoteBtn').addEventListener('click', openDataNote);

    $('#closeRouteBtn').addEventListener('click', () => closeDialog($('#routeDialog')));
    $('#closeDetailBtn').addEventListener('click', () => closeDialog($('#detailDialog')));
    $('#closeDataBtn').addEventListener('click', () => closeDialog($('#dataDialog')));
    ['#routeDialog', '#detailDialog', '#dataDialog'].forEach((selector) => {
      const dialog = $(selector);
      if (!dialog) return;
      dialog.addEventListener('click', (event) => { if (event.target === dialog) closeDialog(dialog); });
      dialog.addEventListener('close', () => { if (!$$('dialog[open]').length) document.body.classList.remove('modal-open'); });
    });

    $('#yearlyChart').addEventListener('click', (event) => {
      const hit = event.target.closest('[data-year]');
      if (!hit) return;
      toggleFilter('year', hit.dataset.year);
    });

    $('#regionList').addEventListener('click', (event) => {
      const hit = event.target.closest('[data-region]');
      if (!hit) return;
      toggleFilter('region', hit.dataset.region);
    });

    $('#provinceList').addEventListener('click', (event) => {
      const hit = event.target.closest('[data-province]');
      if (!hit) return;
      toggleFilter('province', hit.dataset.province);
    });

    $('#statusBlock').addEventListener('click', (event) => {
      const hit = event.target.closest('[data-status-filter]');
      if (!hit) return;
      toggleFilter('status', hit.dataset.statusFilter);
    });

    const scatter = $('#scatterChart');
    const tooltip = $('#chartTooltip');
    scatter.addEventListener('pointermove', (event) => {
      const dot = event.target.closest('.scatter-dot');
      if (!dot || !tooltip || !state.data) {
        if (tooltip) tooltip.hidden = true;
        return;
      }
      const row = state.data.rows.find((item) => String(item.key) === dot.dataset.rowKey);
      if (!row) return;
      tooltip.innerHTML = `<strong>${esc(dateLabel(row.date))}</strong><span>${esc(tripBrief(row.trip))}</span><dl><div><dt>${esc(t('tooltipDistance'))}</dt><dd>${fmt(row.distance, 2)} km</dd></div><div><dt>${esc(t('tooltipAltitude'))}</dt><dd>${fmt(row.altitude, 0)} m</dd></div><div><dt>${esc(t('tooltipProvince'))}</dt><dd>${esc(valueLabel('province', row.province))}</dd></div></dl><small>${esc(t('tooltipTip'))}</small>`;
      tooltip.hidden = false;
      const pad = 14;
      const rect = tooltip.getBoundingClientRect();
      let left = event.clientX + pad;
      let top = event.clientY + pad;
      if (left + rect.width > window.innerWidth - 8) left = event.clientX - rect.width - pad;
      if (top + rect.height > window.innerHeight - 8) top = event.clientY - rect.height - pad;
      tooltip.style.left = `${Math.max(8, left)}px`;
      tooltip.style.top = `${Math.max(8, top)}px`;
    });
    scatter.addEventListener('pointerleave', () => { if (tooltip) tooltip.hidden = true; });
    scatter.addEventListener('click', (event) => {
      const dot = event.target.closest('.scatter-dot');
      if (!dot || !state.data) return;
      const row = state.data.rows.find((item) => String(item.key) === dot.dataset.rowKey);
      if (row) openDayDetail(row);
    });

    $('#searchFilter').addEventListener('focus', () => { state.searchFocused = true; });
    $('#searchFilter').addEventListener('blur', () => { state.searchFocused = false; });
    document.addEventListener('keydown', (event) => {
      const search = $('#searchFilter');
      if (event.key === '/' && document.activeElement !== search && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !$$('dialog[open]').length) {
        event.preventDefault();
        search.focus();
      }
      if (event.key === 'Escape' && document.activeElement === search) search.blur();
    });

    $('#pivotRows').addEventListener('change', (event) => {
      state.pivot.rows = event.target.value;
      renderPivot();
    });
    $('#pivotCols').addEventListener('change', (event) => {
      state.pivot.cols = event.target.value;
      renderPivot();
    });
    $('#pivotMeasures').addEventListener('change', () => {
      const chosen = $$('#pivotMeasures input:checked').map((input) => input.value);
      if (!chosen.length) {
        const first = $('#pivotMeasures input');
        if (first) first.checked = true;
        state.pivot.measures = [first.value];
      } else {
        state.pivot.measures = Object.keys(CFG.measures).filter((measure) => chosen.includes(measure));
      }
      renderPivot();
    });
    $('#pivotResetBtn').addEventListener('click', () => {
      state.pivot = { rows: CFG.defaults.pivotRows, cols: CFG.defaults.pivotCols, measures: CFG.defaults.pivotMeasures.slice() };
      Object.keys(EXTRA_FILTERS).forEach((field) => { state.filters[field] = 'all'; });
      buildPivotControls();
      renderAll();
      syncUrl();
    });
    $('#pivotExportBtn').addEventListener('click', exportPivotCsv);
    $('#pivotBody').addEventListener('click', (event) => {
      const row = event.target.closest('[data-pivot-row]');
      if (!row) return;
      openPivotDetail(row.dataset.pivotRow);
    });
    $('#pivotBody').addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const row = event.target.closest('[data-pivot-row]');
      if (!row) return;
      event.preventDefault();
      openPivotDetail(row.dataset.pivotRow);
    });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (state.data) {
          renderAll();
          if (state.cardMap) {
            state.cardMap.invalidateSize();
            renderNextCard();
          }
        }
      }, 150);
    });
  }

  function init() {
    initStateFromUrl();
    applyLanguage();
    $$('.nav-tab').forEach((button) => button.classList.toggle('active', button.dataset.view === state.view));
    $$('.view').forEach((section) => section.classList.toggle('active', section.id === `view-${state.view}`));
    bindEvents();
    loadData(true);
    window.setInterval(() => {
      if (!document.hidden && state.data && !state.loading) loadData(false);
    }, CFG.AUTO_REFRESH_MS);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
