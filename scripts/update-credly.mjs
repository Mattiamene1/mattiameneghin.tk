#!/usr/bin/env node
// Downloads the public Credly badges of a user and writes a trimmed, static
// JSON file that the website reads (assets/data/credly.json).
// Run locally with `node scripts/update-credly.mjs` or let the scheduled
// GitHub Action (.github/workflows/update-credly.yml) do it every day.

import { writeFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import path from 'node:path';

const USER = process.env.CREDLY_USER || 'mattia-meneghin';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'data', 'credly.json');

async function fetchPage(page) {
  const url = `https://www.credly.com/users/${USER}/badges.json?page=${page}&page_size=48`;
  const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'personal-site-badge-sync' } });
  if (!res.ok) throw new Error(`Credly responded ${res.status} for ${url}`);
  return res.json();
}

function normalize(b) {
  const t = b.badge_template || {};
  const entities = (b.issuer && b.issuer.entities) || (t.issuer && t.issuer.entities) || [];
  const primary = entities.find((e) => e.primary) || entities[0] || { entity: {} };
  return {
    id: b.id,
    name: t.name,
    issuer: primary.entity.name || 'Other',
    image: b.image_url || t.image_url,
    issued: b.issued_at_date || null,
    expires: b.expires_at_date || null,
    url: `https://www.credly.com/badges/${b.id}`,
    source: 'credly',
  };
}

// Some badge images ship with a wide transparent margin, so they look smaller
// than the others. This returns where the visible (non-transparent) pixels are,
// as [left, top, right, bottom] fractions of the square box the image is shown
// in, so the page can enlarge those badges. It reads 8-bit, non-interlaced
// PNGs with transparency; for anything else it returns null.
function visibleBounds(buf) {
  if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  let w, h, depth, type, interlace, trns = null;
  const idat = [];
  for (let off = 8; off + 8 <= buf.length; ) {
    const len = buf.readUInt32BE(off);
    const name = buf.toString('latin1', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (name === 'IHDR') [w, h, depth, type, interlace] = [data.readUInt32BE(0), data.readUInt32BE(4), data[8], data[9], data[12]];
    else if (name === 'tRNS') trns = data;
    else if (name === 'IDAT') idat.push(data);
    else if (name === 'IEND') break;
    off += 12 + len;
  }
  const channels = { 6: 4, 4: 2, 3: 1 }[type];
  if (!channels || depth !== 8 || interlace !== 0 || (type === 3 && !trns)) return null;

  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * channels;
  if (raw.length < h * (stride + 1)) return null;
  let prev = Buffer.alloc(stride), cur = Buffer.alloc(stride);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const start = y * (stride + 1), filter = raw[start];
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? cur[i - channels] : 0, b = prev[i], c = i >= channels ? prev[i - channels] : 0;
      let v = raw[start + 1 + i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[i] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      const alpha = type === 3 ? (cur[x] < trns.length ? trns[cur[x]] : 255) : cur[x * channels + channels - 1];
      if (alpha > 16) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
    }
    [prev, cur] = [cur, prev];
  }
  if (x1 < 0) return null;
  // Non-square images are letterboxed (object-fit: contain) in a square box.
  const m = Math.max(w, h), ox = (m - w) / 2, oy = (m - h) / 2;
  const r = (n) => Math.round(n * 1000) / 1000;
  return [r((x0 + ox) / m), r((y0 + oy) / m), r((x1 + 1 + ox) / m), r((y1 + 1 + oy) / m)];
}

async function addBounds(badges, previous) {
  // Reuse what an earlier run measured for the same image, so each image is downloaded only once.
  const known = new Map((previous?.badges || []).filter((b) => 'bounds' in b).map((b) => [b.image, b.bounds]));
  for (const b of badges) {
    if (!b.image) continue;
    if (known.has(b.image)) { b.bounds = known.get(b.image); continue; }
    try {
      const res = await fetch(b.image, { headers: { 'User-Agent': 'personal-site-badge-sync' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      b.bounds = visibleBounds(Buffer.from(await res.arrayBuffer()));
    } catch (err) {
      // Leave bounds out so the next run tries again; the badge is shown as it is.
      console.warn(`Could not measure ${b.image}: ${err.message}`);
    }
  }
}

async function main() {
  const badges = [];
  for (let page = 1; ; page++) {
    const json = await fetchPage(page);
    badges.push(...(json.data || []).filter((b) => b.public !== false && b.state !== 'rejected').map(normalize));
    const meta = json.metadata || {};
    if (!meta.next_page_url || page >= (meta.total_pages || 1)) break;
  }
  badges.sort((a, b) => (b.issued || '').localeCompare(a.issued || ''));

  let previous = null;
  try { previous = JSON.parse(await readFile(OUT, 'utf8')); } catch { /* first run */ }
  await addBounds(badges, previous);

  // Only rewrite the file (and so only create a commit) when the badges changed.
  if (previous && JSON.stringify(previous.badges) === JSON.stringify(badges)) {
    console.log(`No change (${badges.length} badges).`);
    return;
  }

  const payload = {
    profile: `https://www.credly.com/users/${USER}`,
    updated: new Date().toISOString(),
    badges,
  };
  await writeFile(OUT, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${badges.length} badges to ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
