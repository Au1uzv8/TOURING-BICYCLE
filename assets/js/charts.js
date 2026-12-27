(function () {
  'use strict';

  const I18N = window.BikeI18n;
  const FONT = 'Bahnschrift, Leelawadee UI, Segoe UI, sans-serif';

  function esc(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }

  function fmt(value, digits) {
    return Number(value).toLocaleString('en-US', {
      minimumFractionDigits: digits || 0,
      maximumFractionDigits: digits || 0
    });
  }

  function empty(wrap, text, compact) {
    if (!wrap) return;
    wrap.innerHTML = `<div class="chart-empty ${compact ? 'compact' : ''}"><span>${esc(text)}</span></div>`;
    wrap.classList.add('is-empty');
  }

  function clearEmpty(wrap) {
    if (wrap) wrap.classList.remove('is-empty');
  }

  function renderScatter(wrap, rows, lang) {
    if (!wrap) return;
    const titleOf = (key, vars) => I18N.t(lang, key, vars);
    const W = wrap.clientWidth;
    const H = wrap.clientHeight;
    if (W < 80 || H < 80) return;
    if (!rows.length) {
      empty(wrap, titleOf('scatterNoteEmpty'), false);
      return;
    }
    clearEmpty(wrap);
    const valid = rows.filter((row) => Number.isFinite(row.distance) && Number.isFinite(row.altitude));
    if (!valid.length) {
      empty(wrap, titleOf('scatterNoteEmpty'), false);
      return;
    }

    const maxX = Math.max.apply(null, valid.map((row) => row.distance));
    const maxY = Math.max.apply(null, valid.map((row) => row.altitude));
    const xMax = Math.max(40, Math.ceil(maxX / 40) * 40);
    const yMax = Math.max(500, Math.ceil(maxY / 500) * 500);
    const m = { l: 43, r: 10, t: 14, b: 31 };
    const iw = W - m.l - m.r;
    const ih = H - m.t - m.b;
    const xPos = (value) => m.l + (value / xMax) * iw;
    const yPos = (value) => m.t + ih - (value / yMax) * ih;

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
    svg += '<defs>';
    svg += '<radialGradient id="scatterPeakGlow"><stop offset="0" stop-color="#f3c453" stop-opacity=".25"/><stop offset="1" stop-color="#f3c453" stop-opacity="0"/></radialGradient>';
    svg += '</defs>';

    for (let i = 0; i <= 4; i += 1) {
      const value = yMax * i / 4;
      const y = yPos(value);
      svg += `<line x1="${m.l}" y1="${y.toFixed(1)}" x2="${W - m.r}" y2="${y.toFixed(1)}" stroke="${i === 0 ? 'rgba(255,255,255,.17)' : 'rgba(255,255,255,.06)'}" stroke-width="1" ${i === 0 ? '' : 'stroke-dasharray="3 5"'}/>`;
      svg += `<text x="${m.l - 9}" y="${(y + 3.5).toFixed(1)}" fill="#6e7b89" text-anchor="end" font-family="${FONT}" font-size="9.5">${value === 0 ? '0' : fmt(value)}</text>`;
    }
    for (let i = 0; i <= 4; i += 1) {
      const value = xMax * i / 4;
      const x = xPos(value);
      svg += `<line x1="${x.toFixed(1)}" y1="${m.t}" x2="${x.toFixed(1)}" y2="${m.t + ih}" stroke="rgba(255,255,255,.035)" stroke-width="1"/>`;
      svg += `<text x="${x.toFixed(1)}" y="${H - 12}" fill="#6e7b89" text-anchor="middle" font-family="${FONT}" font-size="9.5">${fmt(value)}</text>`;
    }
    svg += `<text x="${m.l + iw / 2}" y="${H - 1}" fill="#657381" text-anchor="middle" font-family="${FONT}" font-size="9.4">${esc(titleOf('distanceAxis'))}</text>`;
    svg += `<text x="${m.l + 2}" y="${m.t - 4}" fill="#657381" font-family="${FONT}" font-size="9.4">${esc(titleOf('altitudeAxis'))}</text>`;

    const doneDots = [];
    const planDots = [];
    valid.forEach((row) => {
      const x = xPos(row.distance).toFixed(1);
      const y = yPos(row.altitude).toFixed(1);
      const isPlan = row.statusCode === 'plan';
      const fill = isPlan ? '#ff7a1c' : row.statusCode === 'done' ? '#f3c453' : '#c8b78f';
      const cls = isPlan ? 'plan' : 'done';
      const radius = isPlan ? '3.25' : '2.45';
      const extra = isPlan ? 'stroke="#ffd0a4" stroke-width=".55"' : 'opacity=".58"';
      const circle = `<circle class="scatter-dot ${cls}" data-row-key="${esc(row.key)}" cx="${x}" cy="${y}" r="${radius}" fill="${fill}" ${extra}><title>${esc(row.date)} · ${fmt(row.distance, 1)} km · ${fmt(row.altitude)} m</title></circle>`;
      if (isPlan) planDots.push(circle);
      else doneDots.push(circle);
    });
    svg += `<g class="scatter-points">${doneDots.join('')}${planDots.join('')}</g>`;

    const peak = valid.reduce((best, row) => (row.altitude > best.altitude ? row : best), valid[0]);
    const px = xPos(peak.distance);
    const py = yPos(peak.altitude);
    const labelText = `${titleOf('scatterPeakLabel')} · ${fmt(peak.altitude)} m`;
    const labelWidth = Math.max(94, labelText.length * 5.35 + 20);
    const labelX = Math.min(W - m.r - labelWidth, px + 54);
    const labelY = Math.max(m.t + 3, py - 11);
    svg += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="12" fill="url(#scatterPeakGlow)"/>`;
    svg += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="7" fill="none" stroke="#f3c453" stroke-width="1.2" opacity=".82"/>`;
    svg += `<path d="M${(px + 7).toFixed(1)} ${py.toFixed(1)} L${(labelX - 5).toFixed(1)} ${(labelY + 8).toFixed(1)}" stroke="#f3c453" stroke-width=".8" opacity=".6"/>`;
    svg += `<rect x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" width="${labelWidth.toFixed(1)}" height="22" rx="7" fill="#10171d" stroke="rgba(243,196,83,.3)" stroke-width=".8"/>`;
    svg += `<text x="${(labelX + 10).toFixed(1)}" y="${(labelY + 14).toFixed(1)}" fill="#f8d887" font-family="${FONT}" font-size="9.7" font-weight="600">${esc(labelText)}</text>`;
    svg += '</svg>';
    wrap.innerHTML = svg;
  }

  function renderYearly(wrap, rows, allYears, lang, selectedYear) {
    if (!wrap) return;
    const titleOf = (key, vars) => I18N.t(lang, key, vars);
    const W = wrap.clientWidth;
    const H = wrap.clientHeight;
    if (W < 80 || H < 80) return;
    if (!rows.length) {
      empty(wrap, titleOf('peakYearNone'), false);
      return;
    }
    clearEmpty(wrap);

    const years = allYears && allYears.length ? allYears.slice().sort((a, b) => a - b) : Array.from(new Set(rows.map((row) => row.year))).sort((a, b) => a - b);
    const byYear = {};
    years.forEach((year) => { byYear[year] = { done: 0, plan: 0 }; });
    rows.forEach((row) => {
      if (!byYear[row.year]) byYear[row.year] = { done: 0, plan: 0 };
      if (row.statusCode === 'plan') byYear[row.year].plan += row.distance;
      else byYear[row.year].done += row.distance;
    });
    const totals = years.map((year) => byYear[year].done + byYear[year].plan);
    const maxValue = Math.max.apply(null, totals);
    const maxYear = years[totals.indexOf(maxValue)];
    const yMax = Math.max(2000, Math.ceil(maxValue / 2000) * 2000);
    const compact = W < 590;
    const m = { l: 37, r: 8, t: 20, b: 24 };
    const iw = W - m.l - m.r;
    const ih = H - m.t - m.b;
    const band = iw / Math.max(1, years.length);
    const barW = Math.max(8, Math.min(25, band * 0.5));

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
    svg += '<defs>';
    svg += '<linearGradient id="barGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe19a"/><stop offset=".5" stop-color="#f3c453"/><stop offset="1" stop-color="#b87b24"/></linearGradient>';
    svg += '<linearGradient id="barOrange" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffaf62"/><stop offset=".55" stop-color="#ff7a1c"/><stop offset="1" stop-color="#b94308"/></linearGradient>';
    svg += '</defs>';

    const tickCount = 4;
    for (let i = 0; i <= tickCount; i += 1) {
      const value = yMax * i / tickCount;
      const y = m.t + ih - ih * i / tickCount;
      svg += `<line x1="${m.l}" y1="${y.toFixed(1)}" x2="${W - m.r}" y2="${y.toFixed(1)}" stroke="${i === 0 ? 'rgba(255,255,255,.17)' : 'rgba(255,255,255,.055)'}" stroke-width="1" ${i === 0 ? '' : 'stroke-dasharray="3 5"'}/>`;
      if (!(compact && i % 2 === 1)) {
        svg += `<text x="${m.l - 8}" y="${(y + 3.3).toFixed(1)}" text-anchor="end" fill="#6d7a87" font-family="${FONT}" font-size="9.2">${value === 0 ? '0' : fmt(value)}</text>`;
      }
    }

    years.forEach((year, index) => {
      const doneValue = byYear[year].done;
      const planValue = byYear[year].plan;
      const totalValue = doneValue + planValue;
      const x = m.l + band * index + (band - barW) / 2;
      const cx = x + barW / 2;
      const doneH = ih * doneValue / yMax;
      const planH = ih * planValue / yMax;
      const bottom = m.t + ih;
      const isPeak = year === maxYear && totalValue > 0;
      const isSelected = selectedYear && selectedYear !== 'all' && Number(selectedYear) === year;
      if (isPeak || isSelected) {
        svg += `<rect x="${(m.l + band * index + 3).toFixed(1)}" y="${(m.t - 2).toFixed(1)}" width="${(band - 6).toFixed(1)}" height="${(ih + 3).toFixed(1)}" rx="6" fill="${isSelected ? 'rgba(255,122,28,.09)' : 'rgba(243,196,83,.05)'}" stroke="${isSelected ? 'rgba(255,122,28,.35)' : 'none'}" stroke-width=".8"/>`;
      }
      if (doneH > 0) {
        svg += `<rect x="${x.toFixed(1)}" y="${(bottom - doneH).toFixed(1)}" width="${barW.toFixed(1)}" height="${doneH.toFixed(1)}" rx="3" fill="url(#barGold)" opacity="${isPeak ? '1' : '.9'}"/>`;
      }
      if (planH > 0) {
        svg += `<rect x="${x.toFixed(1)}" y="${(bottom - doneH - planH).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(3, planH).toFixed(1)}" rx="3" fill="url(#barOrange)"/>`;
      }
      if (totalValue === 0) {
        svg += `<circle cx="${cx.toFixed(1)}" cy="${(bottom - 2).toFixed(1)}" r="1.4" fill="#4c5864"/>`;
      }
      if (totalValue > 0 && (!compact || isPeak || year === Math.max.apply(null, years))) {
        svg += `<text x="${cx.toFixed(1)}" y="${(bottom - doneH - planH - 6).toFixed(1)}" text-anchor="middle" fill="${planValue > 0 && doneValue === 0 ? '#ffad6a' : isPeak ? '#ffe19a' : '#aeb7c0'}" font-family="${FONT}" font-size="${compact ? 8.6 : 9.2}" font-weight="${isPeak ? '650' : '500'}">${fmt(totalValue)}</text>`;
      }
      if (!compact || index % 2 === 0 || index === years.length - 1) {
        svg += `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="${isSelected ? '#ffad6a' : isPeak ? '#f7d98e' : totalValue === 0 ? '#51606e' : '#83909d'}" font-family="${FONT}" font-size="${compact ? 8.5 : 9.2}">${compact ? String(year).slice(2) : year}</text>`;
      }
      svg += `<rect class="year-hit" data-year="${year}" x="${(m.l + band * index).toFixed(1)}" y="${m.t - 4}" width="${band.toFixed(1)}" height="${(ih + m.b + 4).toFixed(1)}" fill="transparent"><title>${esc(titleOf('yearFilterTip'))}</title></rect>`;
    });
    svg += '</svg>';
    wrap.innerHTML = svg;
  }

  window.BikeCharts = {
    renderScatter,
    renderYearly,
    empty,
    esc,
    fmt
  };
})();
