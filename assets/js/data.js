(function () {
  'use strict';

  const CFG = window.BIKE_CONFIG;
  let callbackSeq = 0;

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function parseGvizDate(value) {
    if (value === null || value === undefined || value === '') return null;
    const text = String(value);
    let match = /^Date\((\d+),(\d+),(\d+)/.exec(text);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]) + 1;
      const day = Number(match[3]);
      const iso = `${year}-${pad2(month)}-${pad2(day)}`;
      return { iso, year, month, day, ms: Date.UTC(year, month - 1, day) };
    }
    match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      return { iso: `${match[1]}-${match[2]}-${match[3]}`, year, month, day, ms: Date.UTC(year, month - 1, day) };
    }
    return null;
  }

  function toNumber(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
      let text = value.trim();
      if (!text) return NaN;
      if (/^-?\d+,\d+$/.test(text)) text = text.replace(',', '.');
      text = text.replace(/\s+/g, '');
      const num = Number(text);
      return Number.isFinite(num) ? num : NaN;
    }
    return NaN;
  }

  function cleanText(value) {
    if (value === null || value === undefined) return '';
    return String(value).trim();
  }

  function parseLatLong(value) {
    const parts = cleanText(value).split(',');
    if (parts.length !== 2) return { lat: null, lon: null };
    const lat = Number(parts[0].trim());
    const lon = Number(parts[1].trim());
    return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : { lat: null, lon: null };
  }

  function isoFromMs(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }

  function todayIsoBangkok() {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Bangkok',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).formatToParts(new Date());
      const values = {};
      parts.forEach((part) => { values[part.type] = part.value; });
      return `${values.year}-${values.month}-${values.day}`;
    } catch (err) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function daysBetween(fromIso, toIso) {
    const from = parseGvizDate(fromIso);
    const to = parseGvizDate(toIso);
    if (!from || !to) return null;
    return Math.round((to.ms - from.ms) / 86400000);
  }

  function jsonpLoad(url, timeoutMs) {
    return new Promise((resolve, reject) => {
      callbackSeq += 1;
      const callbackName = `__bikeSheetCallback_${Date.now()}_${callbackSeq}`;
      const script = document.createElement('script');
      let finished = false;
      let timer = null;

      function cleanup() {
        if (timer) window.clearTimeout(timer);
        delete window[callbackName];
        if (script.parentNode) script.parentNode.removeChild(script);
      }

      function fail(error) {
        if (finished) return;
        finished = true;
        cleanup();
        reject(error);
      }

      window[callbackName] = function (response) {
        if (finished) return;
        finished = true;
        cleanup();
        if (!response || response.status !== 'ok') {
          const message = response && response.errors && response.errors[0] && response.errors[0].detailed_message;
          const error = new Error(message || 'Google Sheets returned an error');
          error.code = 'SHEET_RESPONSE_ERROR';
          reject(error);
          return;
        }
        resolve(response);
      };

      script.src = `${url}&tqx=responseHandler:${callbackName}`;
      script.async = true;
      script.onerror = function () {
        const error = new Error('Could not load Google Sheets response');
        error.code = 'NETWORK';
        fail(error);
      };
      timer = window.setTimeout(() => {
        const error = new Error('Google Sheets request timed out');
        error.code = 'TIMEOUT';
        fail(error);
      }, timeoutMs || 25000);
      document.head.appendChild(script);
    });
  }

  function extractRows(table) {
    const rows = table.rows || [];
    return rows.map((row, index) => {
      const cells = row.c || [];
      const get = (col) => (cells[col] ? cells[col].v : null);
      const date = parseGvizDate(get(2));
      const coordinates = parseLatLong(get(15));
      const statusRaw = cleanText(get(5));
      const rawDistance = toNumber(get(13));
      const rawAltitude = toNumber(get(14));
      const rawYear = toNumber(get(1));
      const statusCode = CFG.statusCodes[statusRaw] || 'other';
      const year = Number.isFinite(rawYear) ? rawYear : (date ? date.year : null);
      const rawParts = [];
      for (let c = 0; c < 18; c += 1) {
        if (cells[c] && cells[c].v !== null && cells[c].v !== undefined) rawParts.push(String(cells[c].v));
      }
      return {
        key: `${cleanText(get(0)) || index}`,
        rideId: cleanText(get(0)),
        year,
        date: date ? date.iso : '',
        dateMs: date ? date.ms : null,
        day: toNumber(get(3)),
        trip: cleanText(get(4)),
        statusRaw,
        statusCode,
        lodgeType: cleanText(get(6)),
        lodge: cleanText(get(7)),
        amphoe: cleanText(get(8)),
        province: cleanText(get(9)),
        region: cleanText(get(10)),
        country: cleanText(get(11)),
        continent: cleanText(get(12)),
        distanceOriginal: Number.isFinite(rawDistance) ? rawDistance : 0,
        distance: Number.isFinite(rawDistance) ? rawDistance : 0,
        distanceAdjusted: false,
        distanceReplacement: null,
        altitude: Number.isFinite(rawAltitude) ? rawAltitude : 0,
        latlongRaw: cleanText(get(15)),
        lat: coordinates.lat,
        lon: coordinates.lon,
        cycling: cleanText(get(16)),
        remark: cleanText(get(17)),
        searchBlob: rawParts.join(' ').toLowerCase().normalize('NFC')
      };
    }).filter((row) => row.trip || row.date || row.rideId);
  }

  function groupBy(rows, keyFn) {
    const map = new Map();
    rows.forEach((row) => {
      const key = keyFn(row);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(row);
    });
    return map;
  }

  function applyDistancePolicy(rows) {
    const threshold = CFG.OUTLIER_DISTANCE_KM;
    const corrections = [];
    const byTrip = groupBy(rows, (row) => row.trip);
    byTrip.forEach((tripRows) => {
      const flagged = tripRows.filter((row) => row.distanceOriginal > threshold);
      if (!flagged.length) return;
      const valid = tripRows.filter((row) => !(row.distanceOriginal > threshold));
      if (!valid.length) return;
      const mean = valid.reduce((sum, row) => sum + row.distanceOriginal, 0) / valid.length;
      flagged.forEach((row) => {
        row.distance = mean;
        row.distanceAdjusted = true;
        row.distanceReplacement = mean;
        corrections.push({
          key: row.key,
          rideId: row.rideId,
          date: row.date,
          trip: row.trip,
          province: row.province,
          original: row.distanceOriginal,
          replacement: mean,
          tripRowCount: valid.length
        });
      });
    });
    return corrections;
  }

  function prepare(response) {
    const table = response && response.table;
    if (!table || !Array.isArray(table.rows)) {
      const error = new Error('Unexpected table shape');
      error.code = 'BAD_RESPONSE';
      throw error;
    }
    const rows = extractRows(table);
    if (!rows.length) {
      const error = new Error('Sheet has no data rows in Range A:R');
      error.code = 'EMPTY';
      throw error;
    }
    const corrections = applyDistancePolicy(rows);
    const rawTotal = rows.reduce((sum, row) => sum + row.distanceOriginal, 0);
    const correctedTotal = rows.reduce((sum, row) => sum + row.distance, 0);
    return {
      rows,
      corrections,
      rawTotal,
      correctedTotal,
      fetchedAt: new Date().toISOString()
    };
  }

  function xlsxToGvizResponse(rows) {
    if (!rows.length) {
      const error = new Error('Empty XLSX response from Google Sheets');
      error.code = 'BAD_XLSX_RESPONSE';
      throw error;
    }
    const header = rows[0].slice(0, 18).map((value) => cleanText(value));
    if (header.length !== 18 || header.some((value, index) => value !== CFG.columns[index])) {
      const error = new Error('Unexpected XLSX headers from Google Sheets');
      error.code = 'BAD_XLSX_HEADERS';
      throw error;
    }
    const body = rows.slice(1).map((cells) => {
      if (!cells.length || cells[0] === null || cells[0] === undefined || cleanText(cells[0]) === '') return null;
      return {
        c: header.map((_, index) => {
          const value = cells[index];
          if (value === undefined || value === null || value === '') return { v: null };
          if (index === 2) {
            if (typeof value === 'number' && window.XLSX && window.XLSX.SSF) {
              const date = window.XLSX.SSF.parse_date_code(value);
              if (date) return { v: `Date(${date.y},${date.m - 1},${date.d})` };
            }
            if (value instanceof Date && !Number.isNaN(value.getTime())) {
              return { v: `Date(${value.getUTCFullYear()},${value.getUTCMonth()},${value.getUTCDate()})` };
            }
            return { v: value };
          }
          return { v: value };
        })
      };
    }).filter(Boolean);
    return {
      version: '0.6',
      status: 'ok',
      table: {
        cols: header.map((label) => ({ label })),
        rows: body
      }
    };
  }

  async function loadJsonp() {
    const base = `https://docs.google.com/spreadsheets/d/${CFG.SHEET_ID}/gviz/tq`;
    const params = [
      `gid=${encodeURIComponent(CFG.GID)}`,
      `range=${encodeURIComponent(CFG.RANGE)}`,
      'headers=1',
      `_=${Date.now()}`
    ];
    const response = await jsonpLoad(`${base}?${params.join('&')}`, 9000);
    const dataset = prepare(response);
    dataset.source = 'live';
    dataset.transport = 'jsonp';
    dataset.snapshotAt = null;
    dataset.snapshotDate = null;
    return dataset;
  }

  async function loadXlsx() {
    if (!window.XLSX || typeof window.XLSX.read !== 'function') {
      const error = new Error('XLSX parser is not available');
      error.code = 'NO_XLSX_PARSER';
      throw error;
    }
    if (window.location.protocol === 'file:') {
      const error = new Error('XLSX fetch is skipped for file:// previews');
      error.code = 'FILE_PROTOCOL';
      throw error;
    }
    const params = new URLSearchParams({
      format: 'xlsx',
      gid: CFG.GID,
      range: CFG.RANGE,
      _: String(Date.now())
    });
    const url = `https://docs.google.com/spreadsheets/d/${CFG.SHEET_ID}/export?${params.toString()}`;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'follow',
        signal: controller.signal
      });
      if (!response.ok) {
        const error = new Error(`Google Sheets XLSX export returned HTTP ${response.status}`);
        error.code = 'XLSX_HTTP_ERROR';
        throw error;
      }
      const buffer = await response.arrayBuffer();
      const workbook = window.XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: false });
      const sheet = workbook.Sheets[CFG.SHEET_NAME] || workbook.Sheets[workbook.SheetNames[0]];
      if (!sheet) {
        const error = new Error('Ride sheet is missing from XLSX response');
        error.code = 'XLSX_SHEET_MISSING';
        throw error;
      }
      const matrix = window.XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null });
      const dataset = prepare(xlsxToGvizResponse(matrix));
      dataset.source = 'live';
      dataset.transport = 'xlsx';
      dataset.snapshotAt = null;
      dataset.snapshotDate = null;
      return dataset;
    } finally {
      window.clearTimeout(timer);
    }
  }

  function load() {
    return new Promise((resolve, reject) => {
      const attempts = [loadXlsx(), loadJsonp()];
      let pending = attempts.length;
      let lastError = null;
      attempts.forEach((attempt) => {
        attempt.then(resolve).catch((error) => {
          lastError = error;
          pending -= 1;
          if (pending === 0) reject(lastError);
        });
      });
    });
  }

  function loadSnapshot() {
    const envelope = window.BIKE_SNAPSHOT;
    if (!envelope || !envelope.response || !envelope.response.table) {
      const error = new Error('No bundled snapshot is available');
      error.code = 'NO_SNAPSHOT';
      throw error;
    }
    const dataset = prepare(envelope.response);
    dataset.source = 'snapshot';
    dataset.snapshotAt = envelope.snapshotAt || new Date().toISOString();
    dataset.snapshotDate = envelope.snapshotDate || dataset.snapshotAt.slice(0, 10);
    dataset.fetchedAt = dataset.snapshotAt;
    return dataset;
  }

  function summarize(rows) {
    const tripSet = new Set();
    let distance = 0;
    let altitude = 0;
    rows.forEach((row) => {
      if (row.trip) tripSet.add(row.trip);
      distance += row.distance;
      altitude += row.altitude;
    });
    return {
      rows: rows.length,
      trips: tripSet.size,
      distance,
      altitude,
      avgAltitude: rows.length ? altitude / rows.length : 0
    };
  }

  function normalizeSearch(text) {
    return cleanText(text).toLowerCase().normalize('NFC');
  }

  function filterRows(rows, filters) {
    const f = filters || {};
    const tokens = normalizeSearch(f.q).split(/\s+/).filter(Boolean);
    return rows.filter((row) => {
      if (f.year && f.year !== 'all' && String(row.year) !== String(f.year)) return false;
      if (f.trip && f.trip !== 'all' && row.trip !== f.trip) return false;
      if (f.status && f.status !== 'all' && row.statusCode !== f.status) return false;
      if (f.province && f.province !== 'all' && row.province !== f.province) return false;
      if (f.region && f.region !== 'all' && row.region !== f.region) return false;
      if (f.country && f.country !== 'all' && row.country !== f.country) return false;
      if (f.cycling && f.cycling !== 'all' && row.cycling !== f.cycling) return false;
      if (f.lodge && f.lodge !== 'all' && row.lodgeType !== f.lodge) return false;
      if (tokens.length) {
        for (let i = 0; i < tokens.length; i += 1) {
          if (!row.searchBlob.includes(tokens[i])) return false;
        }
      }
      return true;
    });
  }

  function tripSummaries(rows) {
    const byTrip = groupBy(rows, (row) => row.trip);
    const summaries = [];
    byTrip.forEach((tripRows, trip) => {
      const dates = tripRows.map((row) => row.date).filter(Boolean).sort();
      const first = tripRows.slice().sort((a, b) => (a.dateMs || 0) - (b.dateMs || 0))[0];
      const statusCode = tripRows.some((row) => row.statusCode === 'plan') ? 'plan' : tripRows[0].statusCode;
      summaries.push({
        trip,
        rows: tripRows,
        days: tripRows.length,
        start: dates[0] || '',
        end: dates[dates.length - 1] || '',
        distance: tripRows.reduce((sum, row) => sum + row.distance, 0),
        altitude: tripRows.reduce((sum, row) => sum + row.altitude, 0),
        statusCode,
        cycling: first ? first.cycling : '',
        provinceStart: first ? first.province : '',
        provinceEnd: tripRows.slice().sort((a, b) => (a.dateMs || 0) - (b.dateMs || 0)).slice(-1)[0].province
      });
    });
    summaries.sort((a, b) => {
      const da = a.start || '';
      const db = b.start || '';
      if (da === db) return a.trip.localeCompare(b.trip, 'th');
      return db.localeCompare(da);
    });
    return summaries;
  }

  function nextPlanned(rows, todayIso) {
    const today = todayIso || todayIsoBangkok();
    const plannedTrips = tripSummaries(rows.filter((row) => row.statusCode === 'plan' && row.date));
    plannedTrips.sort((a, b) => (a.start || '').localeCompare(b.start || ''));
    const active = plannedTrips.find((trip) => trip.start <= today && trip.end >= today);
    if (active) {
      return {
        state: 'active',
        trip: active,
        daysUntil: 0,
        dayNumber: (daysBetween(active.start, today) || 0) + 1
      };
    }
    const upcoming = plannedTrips.find((trip) => trip.start > today);
    if (upcoming) {
      return {
        state: 'upcoming',
        trip: upcoming,
        daysUntil: Math.max(0, daysBetween(today, upcoming.start) || 0),
        dayNumber: null
      };
    }
    const past = plannedTrips.filter((trip) => trip.end < today).sort((a, b) => b.start.localeCompare(a.start))[0];
    if (past) {
      return { state: 'past', trip: past, daysUntil: null, dayNumber: null };
    }
    return { state: 'none', trip: null, daysUntil: null, dayNumber: null };
  }

  function formatDate(iso, lang, style) {
    const date = parseGvizDate(iso);
    if (!date) return '';
    const months = style === 'long' ? window.BikeI18n.MONTHS_LONG[lang] : window.BikeI18n.MONTHS_SHORT[lang];
    const month = months[date.month - 1] || '';
    if (style === 'shortNoYear') return `${date.day} ${month}`;
    if (style === 'yearMonth') return `${month} ${date.year}`;
    return `${date.day} ${month} ${date.year}`;
  }

  function formatDateTime(isoTimestamp, lang) {
    const date = new Date(isoTimestamp);
    if (Number.isNaN(date.getTime())) return '';
    try {
      return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'th-TH-u-ca-gregory', {
        timeZone: 'Asia/Bangkok',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).format(date);
    } catch (err) {
      return date.toLocaleString();
    }
  }

  function monthKey(iso) {
    return iso ? iso.slice(0, 7) : '';
  }

  window.BikeData = {
    load,
    loadSnapshot,
    prepare,
    filterRows,
    summarize,
    tripSummaries,
    nextPlanned,
    todayIsoBangkok,
    daysBetween,
    formatDate,
    formatDateTime,
    monthKey,
    groupBy,
    isoFromMs,
    normalizeSearch
  };
})();
