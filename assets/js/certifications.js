/**
 * Certifications section.
 * Merges the Credly badges (assets/data/credly.json, refreshed daily by a
 * GitHub Action) with the hand-maintained list (assets/data/certifications.json),
 * groups them by vendor and renders one Swiper carousel per vendor.
 */
(function () {
  'use strict';

  const root = document.getElementById('cert-groups');
  if (!root) return;

  const statsEl = document.getElementById('cert-stats');
  const today = new Date().toISOString().slice(0, 10);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  const fmtDate = (iso) => {
    if (!iso) return '';
    const [y, m] = iso.split('-');
    return `${MONTHS[parseInt(m, 10) - 1]} ${y}`;
  };

  const isExpired = (c) => !!c.expires && c.expires < today;

  const loadJson = (url) => fetch(url, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(url + ' ' + r.status))));

  function linkLabel(c) {
    if (c.source === 'credly') return 'Verify on Credly';
    if (/\.pdf$/i.test(c.url || '')) return 'View certificate';
    if (/learn\.microsoft\.com/.test(c.url || '')) return 'View on Microsoft Learn';
    return 'Details';
  }

  function statusPill(c) {
    if (isExpired(c)) return `<span class="cert-status expired">Expired ${esc(fmtDate(c.expires))}</span>`;
    if (c.expires) return `<span class="cert-status valid">Valid until ${esc(fmtDate(c.expires))}</span>`;
    return '<span class="cert-status lifetime">No expiry</span>';
  }

  // Badges whose image has a wide transparent margin (bounds measured by
  // scripts/update-credly.mjs) are enlarged and recentred to match the others.
  function fitStyle(bounds) {
    if (!Array.isArray(bounds) || bounds.length !== 4) return '';
    const [l, t, r, b] = bounds;
    const scale = Math.min(1 / Math.max(r - l, b - t), 1.6);
    if (!(scale > 1.06)) return '';
    const dx = (0.5 - (l + r) / 2) * 100, dy = (0.5 - (t + b) / 2) * 100;
    return ` style="transform: scale(${scale.toFixed(3)}) translate(${dx.toFixed(1)}%, ${dy.toFixed(1)}%)"`;
  }

  function card(c, vendorMeta) {
    const icon = (vendorMeta && vendorMeta.icon) || 'bi-award';
    const visual = c.image
      ? `<img src="${esc(c.image)}" alt="${esc(c.name)} badge" loading="lazy" width="120" height="120"${fitStyle(c.bounds)}>`
      : `<div class="cert-placeholder" aria-hidden="true"><i class="bi ${esc(icon)}"></i><span>${esc(c.issuer)}</span></div>`;
    return `
      <div class="swiper-slide">
        <article class="cert-card${isExpired(c) ? ' is-expired' : ''}">
          <div class="cert-visual">${visual}</div>
          <h4 class="cert-name">${esc(c.name)}</h4>
          <p class="cert-meta">${esc(c.type || c.issuer)}${c.issued ? ' · ' + esc(fmtDate(c.issued)) : ''}</p>
          ${statusPill(c)}
          ${c.url ? `<a class="cert-link" href="${esc(c.url)}" target="_blank" rel="noopener">${linkLabel(c)} <i class="bi bi-box-arrow-up-right"></i></a>` : ''}
        </article>
      </div>`;
  }

  function render(credly, manual) {
    const vendorsMeta = manual.vendors || {};
    const all = [...(credly.badges || []), ...(manual.certifications || [])];

    // Group by vendor, newest first; expired ones go to the end of their carousel.
    const groups = new Map();
    all.forEach((c) => {
      const v = c.issuer || 'Other';
      if (!groups.has(v)) groups.set(v, []);
      groups.get(v).push(c);
    });
    groups.forEach((list) => list.sort((a, b) =>
      (isExpired(a) - isExpired(b)) || (b.issued || '').localeCompare(a.issued || '')));

    // Vendors listed in vendorOrder come first; any new vendor is appended by size.
    const order = manual.vendorOrder || [];
    const vendors = [...groups.keys()].sort((a, b) => {
      const ia = order.indexOf(a), ib = order.indexOf(b);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 1e9 : ia) - (ib === -1 ? 1e9 : ib);
      return groups.get(b).length - groups.get(a).length || a.localeCompare(b);
    });

    if (statsEl) {
      const active = all.filter((c) => !isExpired(c)).length;
      statsEl.innerHTML = `
        <div class="cert-stat"><strong>${all.length}</strong><span>Credentials</span></div>
        <div class="cert-stat"><strong>${active}</strong><span>Active</span></div>
        <div class="cert-stat"><strong>${vendors.length}</strong><span>Vendors</span></div>`;
    }

    root.innerHTML = vendors.map((v, i) => {
      const list = groups.get(v);
      const meta = vendorsMeta[v] || {};
      return `
        <div class="cert-group" data-aos="fade-up">
          <div class="cert-group-header">
            <h3><i class="bi ${esc(meta.icon || 'bi-award')}"></i> ${esc(v)} <span class="cert-count">${list.length}</span></h3>
            <div class="cert-nav">
              <button type="button" class="cert-prev" aria-label="Previous ${esc(v)} certification"><i class="bi bi-chevron-left"></i></button>
              <button type="button" class="cert-next" aria-label="Next ${esc(v)} certification"><i class="bi bi-chevron-right"></i></button>
            </div>
          </div>
          <div class="swiper cert-swiper" id="cert-swiper-${i}">
            <div class="swiper-wrapper">${list.map((c) => card(c, meta)).join('')}</div>
            <div class="swiper-pagination"></div>
          </div>
        </div>`;
    }).join('');

    root.querySelectorAll('.cert-group').forEach((group) => {
      new Swiper(group.querySelector('.cert-swiper'), {
        speed: 500,
        spaceBetween: 20,
        slidesPerView: 1.15,
        watchOverflow: true,
        grabCursor: true,
        navigation: { prevEl: group.querySelector('.cert-prev'), nextEl: group.querySelector('.cert-next') },
        pagination: { el: group.querySelector('.swiper-pagination'), clickable: true },
        breakpoints: {
          576: { slidesPerView: 2 },
          992: { slidesPerView: 3 },
          1400: { slidesPerView: 4 }
        },
        a11y: { enabled: true }
      });
    });

    const updated = document.getElementById('cert-updated');
    if (updated && credly.updated) updated.textContent = new Date(credly.updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  Promise.all([
    loadJson('assets/data/credly.json').catch(() => ({ badges: [] })),
    loadJson('assets/data/certifications.json').catch(() => ({ certifications: [] }))
  ]).then(([credly, manual]) => {
    if (!(credly.badges || []).length && !(manual.certifications || []).length) throw new Error('no data');
    render(credly, manual);
  }).catch(() => {
    root.innerHTML = '<p class="text-center">Certifications are available on my <a href="https://www.credly.com/users/mattia-meneghin" target="_blank" rel="noopener">Credly profile</a>.</p>';
  });
})();
