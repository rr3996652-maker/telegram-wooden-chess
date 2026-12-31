/**
 * Turned Wooden Staunton Chess Pieces (Boxwood & Dark Walnut)
 * Crafted to match the warm carved wooden board aesthetic with
 * directional top-left lighting, specular highlights, and turned collars.
 */
(function (global) {
  'use strict';

  function buildGradients(uid) {
    // Light boxwood & dark walnut gradients + contact shadow
    return `
      <defs>
        <linearGradient id="${uid}-w-body" x1="18%" y1="10%" x2="88%" y2="85%">
          <stop offset="0%" stop-color="#f8e3bc"/>
          <stop offset="28%" stop-color="#e7be82"/>
          <stop offset="62%" stop-color="#c69050"/>
          <stop offset="88%" stop-color="#9e6630"/>
          <stop offset="100%" stop-color="#7c4b20"/>
        </linearGradient>
        <radialGradient id="${uid}-w-orb" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#fff0cf"/>
          <stop offset="40%" stop-color="#e8c186"/>
          <stop offset="78%" stop-color="#b97f41"/>
          <stop offset="100%" stop-color="#7a491e"/>
        </radialGradient>
        <linearGradient id="${uid}-w-base" x1="8%" y1="0%" x2="92%" y2="0%">
          <stop offset="0%" stop-color="#9e6731"/>
          <stop offset="22%" stop-color="#f2d29b"/>
          <stop offset="44%" stop-color="#e3b677"/>
          <stop offset="72%" stop-color="#b77e40"/>
          <stop offset="100%" stop-color="#72431b"/>
        </linearGradient>
        <linearGradient id="${uid}-w-rim" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#f9e6c3"/>
          <stop offset="50%" stop-color="#d09958"/>
          <stop offset="100%" stop-color="#7a4a1f"/>
        </linearGradient>
        <linearGradient id="${uid}-w-slit" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#4e2b12"/>
          <stop offset="100%" stop-color="#2b1507"/>
        </linearGradient>

        <linearGradient id="${uid}-b-body" x1="18%" y1="10%" x2="88%" y2="85%">
          <stop offset="0%" stop-color="#966847"/>
          <stop offset="24%" stop-color="#6e4429"/>
          <stop offset="58%" stop-color="#4a2b18"/>
          <stop offset="86%" stop-color="#2e180b"/>
          <stop offset="100%" stop-color="#1b0d05"/>
        </linearGradient>
        <radialGradient id="${uid}-b-orb" cx="34%" cy="28%" r="70%">
          <stop offset="0%" stop-color="#ad7b56"/>
          <stop offset="35%" stop-color="#70462a"/>
          <stop offset="74%" stop-color="#3c2111"/>
          <stop offset="100%" stop-color="#1c0e06"/>
        </radialGradient>
        <linearGradient id="${uid}-b-base" x1="8%" y1="0%" x2="92%" y2="0%">
          <stop offset="0%" stop-color="#2e190c"/>
          <stop offset="22%" stop-color="#8b5e3e"/>
          <stop offset="46%" stop-color="#5c361f"/>
          <stop offset="74%" stop-color="#371e0f"/>
          <stop offset="100%" stop-color="#1a0c05"/>
        </linearGradient>
        <linearGradient id="${uid}-b-rim" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#a2714d"/>
          <stop offset="50%" stop-color="#4d2c19"/>
          <stop offset="100%" stop-color="#1e0f07"/>
        </linearGradient>
        <linearGradient id="${uid}-b-slit" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#140903"/>
          <stop offset="100%" stop-color="#090401"/>
        </linearGradient>

        <radialGradient id="${uid}-shadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(18,8,2,0.52)"/>
          <stop offset="65%" stop-color="rgba(18,8,2,0.22)"/>
          <stop offset="100%" stop-color="rgba(18,8,2,0)"/>
        </radialGradient>
      </defs>
    `;
  }

  // Ensures SVG gradient IDs are mounted once inside document body
  let mountedUid = null;
  function ensureDefs() {
    if (mountedUid) return mountedUid;
    mountedUid = 'wood-staunton';
    if (typeof document !== 'undefined' && !document.getElementById('staunton-svg-defs')) {
      const holder = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      holder.setAttribute('id', 'staunton-svg-defs');
      holder.setAttribute('aria-hidden', 'true');
      holder.setAttribute('width', '0');
      holder.setAttribute('height', '0');
      holder.style.position = 'absolute';
      holder.style.width = '0';
      holder.style.height = '0';
      holder.style.overflow = 'hidden';
      holder.innerHTML = buildGradients(mountedUid);
      document.body.insertBefore(holder, document.body.firstChild);
    }
    return mountedUid;
  }

  function palette(color, uid) {
    const isW = color === 'w';
    return {
      body: `url(#${uid}-${color}-body)`,
      orb: `url(#${uid}-${color}-orb)`,
      base: `url(#${uid}-${color}-base)`,
      rim: `url(#${uid}-${color}-rim)`,
      slit: `url(#${uid}-${color}-slit)`,
      stroke: isW ? '#663c18' : '#160a03',
      hi: isW ? 'rgba(255,248,228,0.68)' : 'rgba(218,166,120,0.34)',
      hiSoft: isW ? 'rgba(255,244,218,0.42)' : 'rgba(205,152,108,0.22)',
      groove: isW ? 'rgba(110,64,22,0.52)' : 'rgba(16,6,2,0.62)',
      shadow: `url(#${uid}-shadow)`
    };
  }

  function basePedestal(p, wBottom, wTop, yTop) {
    const cx = 50;
    const x1 = cx - wBottom;
    const x2 = cx + wBottom;
    const t1 = cx - wTop;
    const t2 = cx + wTop;
    return `
      <ellipse cx="52" cy="89" rx="${wBottom + 4}" ry="7.2" fill="${p.shadow}"/>
      <path d="M ${x1} 83.5 C ${x1} 90.2, ${x2} 90.2, ${x2} 83.5 L ${x2 - 1.5} 79 C ${x2 - 4} 84.5, ${x1 + 4} 84.5, ${x1 + 1.5} 79 Z"
            fill="${p.base}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
      <ellipse cx="50" cy="${yTop + 4}" rx="${wTop + 5.5}" ry="4.6" fill="${p.rim}" stroke="${p.stroke}" stroke-width="1.4"/>
      <ellipse cx="50" cy="${yTop + 2.8}" rx="${wTop + 3.2}" ry="3.2" fill="${p.hiSoft}"/>
      <path d="M ${t1} ${yTop + 1} C ${t1 + 3} ${yTop + 4.4}, ${t2 - 3} ${yTop + 4.4}, ${t2} ${yTop + 1}"
            fill="none" stroke="${p.groove}" stroke-width="1.15" stroke-linecap="round"/>
    `;
  }

  function collar(p, cx, cy, rx, ry) {
    return `
      <ellipse cx="${cx}" cy="${cy + 1.4}" rx="${rx + 1.2}" ry="${ry + 0.9}" fill="${p.groove}"/>
      <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${p.rim}" stroke="${p.stroke}" stroke-width="1.25"/>
      <path d="M ${cx - rx * 0.72} ${cy - ry * 0.3} A ${rx * 0.72} ${ry * 0.72} 0 0 1 ${cx + rx * 0.55} ${cy - ry * 0.35}"
            fill="none" stroke="${p.hi}" stroke-width="1.2" stroke-linecap="round"/>
    `;
  }

  const PIECE_BUILDERS = {
    p(p) {
      return `
        ${basePedestal(p, 25, 19, 73)}
        <path d="M 32 76 C 35 66, 39.5 55, 41.5 46 L 58.5 46 C 60.5 55, 65 66, 68 76 C 61 80, 39 80, 32 76 Z"
              fill="${p.body}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M 41.5 72 C 43 64, 44.6 56, 45.2 49" fill="none" stroke="${p.hi}" stroke-width="3.2" stroke-linecap="round"/>
        ${collar(p, 50, 44.5, 12.6, 3.6)}
        <circle cx="50" cy="30" r="13.2" fill="${p.orb}" stroke="${p.stroke}" stroke-width="1.5"/>
        <ellipse cx="45" cy="24.5" rx="4.4" ry="2.8" transform="rotate(-30 45 24.5)" fill="${p.hi}"/>
      `;
    },

    r(p) {
      return `
        ${basePedestal(p, 28, 22, 73)}
        <path d="M 31 76 C 34 65, 36.5 53, 37.5 39 L 62.5 39 C 63.5 53, 66 65, 69 76 C 61 80.5, 39 80.5, 31 76 Z"
              fill="${p.body}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M 39.5 72 C 40.5 62, 41.6 52, 42.2 42" fill="none" stroke="${p.hi}" stroke-width="3.5" stroke-linecap="round"/>
        ${collar(p, 50, 38, 15.8, 4.1)}
        <path d="M 34 36.5 L 31.5 22 C 31.5 20.5, 33 19.5, 35 19.5 L 40 19.5 L 40 25.5 L 45.5 25.5 L 45.5 19.5 L 54.5 19.5 L 54.5 25.5 L 60 25.5 L 60 19.5 L 65 19.5 C 67 19.5, 68.5 20.5, 68.5 22 L 66 36.5 C 58 40, 42 40, 34 36.5 Z"
              fill="${p.body}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M 36 33 L 35 23.5" fill="none" stroke="${p.hi}" stroke-width="2.4" stroke-linecap="round"/>
        <ellipse cx="50" cy="28" rx="12" ry="1.8" fill="${p.groove}" opacity="0.45"/>
        <path d="M 34 31 C 42 34, 58 34, 66 31" fill="none" stroke="${p.groove}" stroke-width="1.1"/>
      `;
    },

    n(p) {
      return `
        ${basePedestal(p, 28, 22, 73)}
        <path d="M 33 76 C 34 65, 35 55, 39 46 C 33 48, 28 50, 23 49 C 19.5 48.2, 18.5 45, 20 42 C 21.5 39, 25 35.5, 29 31.5 C 32.5 28, 35 24, 38.5 21 C 39.5 16.5, 42.2 13, 45.5 12.2 C 47 11.8, 48.2 13.5, 47.6 17 C 53 16.5, 60.5 19, 65.5 26.5 C 71 35, 72 48, 70 61 C 69 67, 68.5 72, 69 76 C 60 80.5, 40 80.5, 33 76 Z"
              fill="${p.body}" stroke="${p.stroke}" stroke-width="1.55" stroke-linejoin="round"/>
        <!-- Carved mane crest -->
        <path d="M 48 18 C 56 20, 62 27, 65.5 37 C 68 45, 68.5 54, 67 62"
              fill="none" stroke="${p.groove}" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M 49.5 21 C 54.5 24, 58.5 30, 60.8 38"
              fill="none" stroke="${p.hiSoft}" stroke-width="2.1" stroke-linecap="round"/>
        <!-- Inner jaw & neck curve -->
        <path d="M 42 44 C 46 40, 48 35, 47.5 30" fill="none" stroke="${p.groove}" stroke-width="1.4" stroke-linecap="round"/>
        <path d="M 21.5 44 C 24 44.5, 27 44, 29.5 42.5" fill="none" stroke="${p.groove}" stroke-width="1.4" stroke-linecap="round"/>
        <!-- Sculpted eye -->
        <ellipse cx="37.5" cy="30.5" rx="2.1" ry="1.4" transform="rotate(-18 37.5 30.5)" fill="${p.stroke}"/>
        <circle cx="36.8" cy="30" r="0.6" fill="${p.hi}"/>
        <!-- Nostril -->
        <circle cx="24" cy="43" r="1.2" fill="${p.groove}"/>
        <!-- Specular cheek highlight -->
        <path d="M 32 34 C 36 28, 40 24, 44.5 22" fill="none" stroke="${p.hi}" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M 41 72 C 42 63, 44.5 54, 47 47" fill="none" stroke="${p.hi}" stroke-width="2.8" stroke-linecap="round"/>
        <!-- Turned neck base ring -->
        <path d="M 33.5 74.5 C 42 78, 58 78, 67.5 74.5" fill="none" stroke="${p.groove}" stroke-width="1.2"/>
      `;
    },

    b(p) {
      return `
        ${basePedestal(p, 27, 21, 73)}
        <path d="M 32 76 C 35 66, 39.5 55, 41.8 46.5 L 58.2 46.5 C 60.5 55, 65 66, 68 76 C 60.5 80.2, 39.5 80.2, 32 76 Z"
              fill="${p.body}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M 41 72 C 42.5 64, 44 56, 44.8 49" fill="none" stroke="${p.hi}" stroke-width="3.2" stroke-linecap="round"/>
        ${collar(p, 50, 46, 13.8, 3.6)}
        ${collar(p, 50, 41.5, 11.2, 3)}
        <!-- Mitre head -->
        <path d="M 50 15.5 C 61 21, 65.5 31, 60.5 41.2 L 39.5 41.2 C 34.5 31, 39 21, 50 15.5 Z"
              fill="${p.body}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M 42.5 36 C 40 29, 42.2 22.5, 47.5 18.8" fill="none" stroke="${p.hi}" stroke-width="3" stroke-linecap="round"/>
        <!-- Iconic diagonal carved slit -->
        <path d="M 49.5 23.5 L 59.5 32.5" stroke="${p.slit}" stroke-width="3.3" stroke-linecap="round"/>
        <path d="M 49 23.5 L 58.5 32" stroke="${p.groove}" stroke-width="1" stroke-linecap="round" opacity="0.5"/>
        <!-- Top finial bead -->
        <circle cx="50" cy="12.2" r="4.6" fill="${p.orb}" stroke="${p.stroke}" stroke-width="1.4"/>
        <ellipse cx="48.2" cy="10.6" rx="1.6" ry="1.1" fill="${p.hi}"/>
      `;
    },

    q(p) {
      return `
        ${basePedestal(p, 29, 23, 73.5)}
        <path d="M 31 76.5 C 34.5 66, 38.5 54, 40.5 43.5 L 59.5 43.5 C 61.5 54, 65.5 66, 69 76.5 C 60.5 80.8, 39.5 80.8, 31 76.5 Z"
              fill="${p.body}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M 40 72 C 41.5 63, 43.2 54, 44 46" fill="none" stroke="${p.hi}" stroke-width="3.4" stroke-linecap="round"/>
        ${collar(p, 50, 42.5, 14.5, 3.8)}
        ${collar(p, 50, 38, 12.2, 3.1)}
        <!-- Flared coronet cup -->
        <path d="M 38.5 37.5 L 28.5 21.5 L 39.5 27.5 L 43 18 L 50 26.5 L 57 18 L 60.5 27.5 L 71.5 21.5 L 61.5 37.5 C 55 40.5, 45 40.5, 38.5 37.5 Z"
              fill="${p.body}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M 40.5 35 L 34 25" fill="none" stroke="${p.hi}" stroke-width="2.1" stroke-linecap="round"/>
        <path d="M 39 34 C 45 36.6, 55 36.6, 61 34" fill="none" stroke="${p.groove}" stroke-width="1.1"/>
        <!-- Coronet pearls -->
        <circle cx="27.2" cy="19.8" r="3.4" fill="${p.orb}" stroke="${p.stroke}" stroke-width="1.25"/>
        <circle cx="41.8" cy="15.8" r="3.5" fill="${p.orb}" stroke="${p.stroke}" stroke-width="1.25"/>
        <circle cx="50" cy="13.5" r="4.1" fill="${p.orb}" stroke="${p.stroke}" stroke-width="1.3"/>
        <circle cx="58.2" cy="15.8" r="3.5" fill="${p.orb}" stroke="${p.stroke}" stroke-width="1.25"/>
        <circle cx="72.8" cy="19.8" r="3.4" fill="${p.orb}" stroke="${p.stroke}" stroke-width="1.25"/>
        <circle cx="48.5" cy="12" r="1.4" fill="${p.hi}"/>
      `;
    },

    k(p) {
      return `
        ${basePedestal(p, 30, 23.5, 73.5)}
        <path d="M 30.5 76.5 C 34 66, 38.2 54, 40.2 42 L 59.8 42 C 61.8 54, 66 66, 69.5 76.5 C 61 81, 39 81, 30.5 76.5 Z"
              fill="${p.body}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M 39.5 72 C 41.2 62, 43 53, 44 45" fill="none" stroke="${p.hi}" stroke-width="3.6" stroke-linecap="round"/>
        ${collar(p, 50, 41.5, 15.2, 4)}
        ${collar(p, 50, 36.8, 12.6, 3.2)}
        <!-- Regal dome crown -->
        <path d="M 39 36 C 34.5 29, 36 22, 42.5 19.5 C 46 18.2, 48.5 18.5, 50 20.5 C 51.5 18.5, 54 18.2, 57.5 19.5 C 64 22, 65.5 29, 61 36 C 55 39, 45 39, 39 36 Z"
              fill="${p.body}" stroke="${p.stroke}" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M 41.2 32 C 39 27, 40.8 22.8, 45 21.6" fill="none" stroke="${p.hi}" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M 50 20.8 L 50 35.5" fill="none" stroke="${p.groove}" stroke-width="1.1" opacity="0.5"/>
        <!-- Carved Staunton Cross finial -->
        <path d="M 47.6 5.5 L 52.4 5.5 L 52.4 9.5 L 56.8 9.5 L 56.8 14 L 52.4 14 L 52.4 20.5 L 47.6 20.5 L 47.6 14 L 43.2 14 L 43.2 9.5 L 47.6 9.5 Z"
              fill="${p.rim}" stroke="${p.stroke}" stroke-width="1.35" stroke-linejoin="round"/>
        <path d="M 48.8 7 L 48.8 18" fill="none" stroke="${p.hi}" stroke-width="1.3" stroke-linecap="round"/>
      `;
    }
  };

  function getPieceSVG(code, extraClass = '') {
    if (!code || code.length < 2) return '';
    const uid = ensureDefs();
    const color = code[0] === 'w' ? 'w' : 'b';
    const type = code[1].toLowerCase();
    const builder = PIECE_BUILDERS[type];
    if (!builder) return '';
    const p = palette(color, uid);
    return `<svg class="chess-piece-svg ${color === 'w' ? 'piece-light' : 'piece-dark'} ${extraClass}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" draggable="false" aria-hidden="true">${builder(p)}</svg>`;
  }

  global.WoodenPieces = {
    getSVG: getPieceSVG,
    ensureDefs
  };
})(window);
