// ============================================================
// Kaarttools voor Ponsenkaart.nl
//
// 1. Achtergrondkaart: klein lagen-icoon linksboven; een klik schuift een
//    smalle balk uit waarmee de PDOK-achtergrond van 0 tot 100% gaat.
//    Standaard 40%: de BRT-variant 'grijs' is op 100% vrij donker en drukt
//    dan de gemeentekleuren weg. De stand wordt in localStorage onthouden.
// 2. RD-coördinaat: linksonder het RD-coördinaat (EPSG:28992) onder de
//    muis. Rechtsklik (lang drukken op touch) zet een speld met een kaartje
//    en een knop Kopieer.
//
// RD wordt zonder bibliotheek berekend met de benaderingsformules van
// Schreutelkamp & Strang van Hees (WGS84 → RD). Binnen Nederland ligt dat
// rond de meter van RDNAPTRANS; we tonen en kopiëren hele meters.
// ============================================================

(function () {
  'use strict';

  const OPSLAG_SLEUTEL = 'ponsenkaart.achtergrond';
  const STANDAARD = 40;   // % dekking van de achtergrondkaart

  // Coëfficiënten [p, q, waarde]: X = 155000 + Σ R·dφ^p·dλ^q, idem Y.
  const R = [
    [0, 1, 190094.945], [1, 1, -11832.228], [2, 1, -114.221],
    [0, 3, -32.391], [1, 0, -0.705], [3, 1, -2.340],
    [1, 3, -0.608], [0, 2, -0.008], [2, 3, 0.148]
  ];
  const S = [
    [1, 0, 309056.544], [0, 2, 3638.893], [2, 0, 73.077],
    [1, 2, -157.984], [3, 0, 59.788], [0, 1, 0.433],
    [2, 2, -6.439], [1, 1, -0.032], [0, 4, 0.092], [1, 4, -0.054]
  ];

  function wgs84NaarRd(lat, lng) {
    const dPhi = 0.36 * (lat - 52.15517440);
    const dLam = 0.36 * (lng - 5.38720621);
    let x = 155000, y = 463000;
    for (const [p, q, r] of R) x += r * Math.pow(dPhi, p) * Math.pow(dLam, q);
    for (const [p, q, s] of S) y += s * Math.pow(dPhi, p) * Math.pow(dLam, q);
    return [Math.round(x), Math.round(y)];
  }

  // 136012 → "136 012" (vaste spatie, zodat het getal niet afbreekt)
  function groepeer(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  function kopieerTekst(tekst) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(tekst);
    }
    // Terugval voor http://localhost en oudere browsers.
    return new Promise((resolve, reject) => {
      const ta = document.createElement('textarea');
      ta.value = tekst;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy') ? resolve() : reject(new Error('copy geweigerd'));
      } catch (e) {
        reject(e);
      } finally {
        ta.remove();
      }
    });
  }

  // ─────────────────────────────────────────────────────────────────
  // Achtergrondkaart
  // ─────────────────────────────────────────────────────────────────

  function leesStand() {
    try {
      const v = parseInt(localStorage.getItem(OPSLAG_SLEUTEL), 10);
      return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : STANDAARD;
    } catch (e) {
      return STANDAARD;
    }
  }

  function bewaarStand(v) {
    try { localStorage.setItem(OPSLAG_SLEUTEL, String(v)); } catch (e) { /* privé-modus */ }
  }

  function setupAchtergrond(ponsMap) {
    const knop = document.getElementById('basemapBtn');
    const paneel = document.getElementById('basemapPanel');
    const schuif = document.getElementById('basemapRange');
    const waarde = document.getElementById('basemapVal');
    if (!knop || !paneel || !schuif) return;

    const toon = (v) => {
      schuif.value = v;
      waarde.textContent = v === 0 ? 'uit' : v + '%';
      knop.classList.toggle('is-aangepast', v !== STANDAARD);
      ponsMap.setBaseOpacity(v / 100);
    };
    toon(leesStand());

    const open = (aan) => {
      paneel.hidden = !aan;
      knop.setAttribute('aria-expanded', aan ? 'true' : 'false');
      knop.classList.toggle('is-open', aan);
    };

    knop.addEventListener('click', () => {
      const aan = paneel.hidden;
      open(aan);
      if (aan) schuif.focus();
    });
    schuif.addEventListener('input', () => toon(+schuif.value));
    schuif.addEventListener('change', () => bewaarStand(+schuif.value));
    paneel.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { open(false); knop.focus(); }
    });
  }

  // ─────────────────────────────────────────────────────────────────
  // RD-coördinaat
  // ─────────────────────────────────────────────────────────────────

  function setupRd(ponsMap) {
    const map = ponsMap.map;
    const xy = document.getElementById('rdXY');
    const hint = document.getElementById('rdHint');
    const toast = document.getElementById('rdToast');
    if (!xy) return;

    const touch = window.matchMedia && window.matchMedia('(hover: none)').matches;
    if (hint) hint.textContent = touch ? 'lang drukken om te kopiëren' : 'rechtsklik om te kopiëren';

    const zetXY = (rd) => {
      xy.textContent = rd ? `x ${groepeer(rd[0])}   y ${groepeer(rd[1])}` : 'x —   y —';
    };

    // Buiten de kaart blijft de laatste waarde staan.
    ponsMap.on('pointer', (lngLat) => {
      if (lngLat) zetXY(wgs84NaarRd(lngLat.lat, lngLat.lng));
    });

    let toastTimer = null;
    const meld = (tekst, fout) => {
      if (!toast) return;
      toast.textContent = tekst;
      toast.classList.toggle('error', !!fout);
      toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { toast.hidden = true; }, 2400);
    };

    const speldEl = document.createElement('div');
    speldEl.className = 'rd-pin';
    speldEl.innerHTML =
      '<svg viewBox="0 0 22 30" width="22" height="30" aria-hidden="true">' +
      '<path d="M11 29C11 29 2 17 2 11a9 9 0 0 1 18 0c0 6-9 18-9 18Z" fill="#0d0d0b" stroke="#fff" stroke-width="1.5"/>' +
      '<circle cx="11" cy="11" r="3.2" fill="#fff"/></svg>';
    const speld = new maplibregl.Marker({ element: speldEl, anchor: 'bottom' });
    const popup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: true,
      anchor: 'left',
      offset: [14, -15],
      maxWidth: '260px',
      className: 'rd-popup'
    });
    popup.on('close', () => {
      speld.remove();
      ponsMap.suppressHover(false);
    });

    ponsMap.on('pin', (lngLat) => {
      const [x, y] = wgs84NaarRd(lngLat.lat, lngLat.lng);
      const tekst = `${x}, ${y}`;
      zetXY([x, y]);

      const el = document.createElement('div');
      el.className = 'rd-card';
      el.innerHTML = `
        <div class="rd-card-head">
          <span>RD-coördinaat</span>
          <button type="button" class="rd-close" aria-label="Sluiten">
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
          </button>
        </div>
        <div class="rd-card-value"></div>
        <div class="rd-card-sub">EPSG:28992 · meters (x, y)</div>
        <button type="button" class="rd-copy">
          <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true"><rect x="4.5" y="4.5" width="7.5" height="7.5" rx="1.2" stroke="currentColor" stroke-width="1.4" fill="none"/><path d="M9.5 2H3.2C2.5 2 2 2.5 2 3.2V9.5" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="round"/></svg>
          <span>Kopieer</span>
        </button>`;
      el.querySelector('.rd-card-value').textContent = tekst;
      el.querySelector('.rd-close').addEventListener('click', () => popup.remove());
      const kopieer = el.querySelector('.rd-copy');
      kopieer.addEventListener('click', () => {
        kopieerTekst(tekst).then(() => {
          kopieer.classList.add('is-gekopieerd');
          kopieer.querySelector('span').textContent = 'Gekopieerd';
          meld('Gekopieerd naar klembord: ' + tekst);
        }, () => {
          meld('Kopiëren lukte niet. Selecteer het coördinaat en kopieer het zelf.', true);
        });
      });

      // Eerst de popup: addTo op een open popup sluit hem eerst, en die
      // 'close' haalt de speld weg.
      popup.setLngLat(lngLat).setDOMContent(el).addTo(map);
      speld.setLngLat(lngLat).addTo(map);
      // De gemeente-tooltip zou anders over het kaartje heen blijven staan.
      ponsMap.suppressHover(true);
      kopieer.focus({ preventScroll: true });
    });
  }

  function init(ponsMap) {
    setupAchtergrond(ponsMap);
    setupRd(ponsMap);
  }

  // Beginstand (0..1) voor de PonsMap-constructor, zodat de kaart niet
  // eerst op volle dekking verschijnt.
  function beginDekking() { return leesStand() / 100; }

  window.KaartTools = { init, beginDekking, wgs84NaarRd };
})();
