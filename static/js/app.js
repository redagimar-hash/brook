(() => {
'use strict';
const A = p => (window.BROOK_API || '') + p;   // API base (empty = same server; set by config.js / backend.json on GitHub Pages)
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const PL = {
  youtube:   { name: 'YouTube',   icon: 'i-yt', hosts: ['youtube.com', 'youtu.be'] },
  tiktok:    { name: 'TikTok',    icon: 'i-tt', hosts: ['tiktok.com'] },
  instagram: { name: 'Instagram', icon: 'i-ig', hosts: ['instagram.com'] },
  facebook:  { name: 'Facebook',  icon: 'i-fb', hosts: ['facebook.com', 'fb.watch', 'fb.com'] },
  pinterest: { name: 'Pinterest', icon: 'i-pi', hosts: ['pinterest.com', 'pin.it'], re: /(^|\.)pinterest\.(com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/ },
  x:         { name: 'X',         icon: 'i-x',  hosts: ['x.com', 'twitter.com'] },
  snapchat:  { name: 'Snapchat',  icon: 'i-sc', hosts: ['snapchat.com'] },
  reddit:    { name: 'Reddit',    icon: 'i-rd', hosts: ['reddit.com', 'redd.it'] },
  twitch:    { name: 'Twitch',    icon: 'i-tw', hosts: ['twitch.tv'] },
  spotify:   { name: 'Spotify',   icon: 'i-sp', hosts: ['open.spotify.com', 'spotify.link'] },
};
const ACTIVE = ['starting', 'downloading', 'processing', 'cancelling', 'pausing'];
let offline = false, lang = 'ar', fmt = 'mp4', plat = '', cfg = null, info = null, infoUrl = '', q = 'best', kbps = '320', analyzing = false;
const items = [];

const qd = v => v === 'best' ? t('q_best') : (v || '');
const t = (k, ...a) => { let s = (T[lang] && T[lang][k]) || T.en[k] || k; a.forEach(v => { s = s.replace('%s', v); }); return s; };
const say = (m, c = '') => { const el = $('#msg'); el.textContent = m; el.className = c; };
const toast = (m, c = 'ok', ms = 4500) => {
  const el = document.createElement('div'); el.className = 'toast ' + c; el.textContent = m; $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), ms);
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtSize = (b, approx) => {
  if (!b) return t('size_unknown');
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0, v = b;
  while (v >= 1024 && i < 4) { v /= 1024; i++; }
  return (approx ? '≈ ' : '') + v.toFixed(v < 10 && i ? 1 : 0) + ' ' + u[i];
};
const fmtTime = s => { if (!s) return ''; s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const detect = u => { try { const h = new URL(u).hostname.toLowerCase();
  return Object.keys(PL).find(k => PL[k].hosts.some(d => h === d || h.endsWith('.' + d)) || (PL[k].re && PL[k].re.test(h))) || ''; } catch { return ''; } };

/* ---------------- language / theme ---------------- */
function applyLang(l) {
  lang = T[l] ? l : 'en';
  document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  $$('[data-i]').forEach(el => { el.innerHTML = t(el.dataset.i); });
  $$('[data-ip]').forEach(el => { el.placeholder = t(el.dataset.ip); });
  $('#lang').value = lang; setPlat(plat);
  if (info) renderPreview(); items.forEach(it => { it._st = null; }); renderItems(); renderHistory(); renderMail();
  try { localStorage.setItem('brook_lang', lang); } catch {}
}
function applyTheme(m) {
  document.documentElement.dataset.theme = m; $('#theme').textContent = m === 'dark' ? '🌙' : '☀️';
  try { localStorage.setItem('brook_theme', m); } catch {}
}
$('#lang').onchange = e => applyLang(e.target.value);
$('#theme').onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

/* ---------------- dropdowns ---------------- */
$$('.dd').forEach(d => { $('.soc-btn', d).onclick = e => { e.stopPropagation(); const o = d.classList.contains('open');
  $$('.dd.open').forEach(x => x.classList.remove('open')); if (!o) d.classList.add('open'); }; });
document.addEventListener('click', () => $$('.dd.open').forEach(x => x.classList.remove('open')));

/* ---------------- network ---------------- */
async function post(path, body) {
  let r;
  try { r = await fetch(A(path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw Object.assign(new Error(t('e_net')), { code: 'net' }); }
  if (!r.ok) { let e = {}; try { e = await r.json(); } catch {} throw Object.assign(new Error(t('e_' + (e.code || 'server'))), { code: e.code }); }
  return r;
}

/* ---------------- platforms ---------------- */
function renderPlatforms() {
  const list = (cfg && cfg.platforms.length ? cfg.platforms : ['youtube', 'tiktok', 'instagram', 'facebook', 'pinterest', 'x', 'snapchat', 'reddit', 'twitch', 'spotify']).filter(k => PL[k]);
  $('#plats').innerHTML = list.map(k => `<button class="plat" data-p="${k}"><svg><use href="#${PL[k].icon}"/></svg>${PL[k].name}</button>`).join('');
  $$('.plat').forEach(b => b.onclick = () => { setPlat(plat === b.dataset.p ? '' : b.dataset.p); $('#url').focus(); });
  $('#pchips').innerHTML = list.map(k => `<span class="chip"><svg><use href="#${PL[k].icon}"/></svg>${PL[k].name}</span>`).join('') +
    '<span class="chip">MP4</span><span class="chip">MP3 320kbps</span>';
  $('#caps').innerHTML = list.map(k => `<div class="cap"><svg><use href="#${PL[k].icon}"/></svg><div><b>${PL[k].name}</b><span data-i="cap_${k}">${esc(t('cap_' + k))}</span></div></div>`).join('');
  setPlat(plat);
}
function setPlat(p) {
  plat = p; $$('.plat').forEach(b => b.classList.toggle('on', b.dataset.p === p));
  $('#url').placeholder = p ? t('ph_p', PL[p].name) : t('ph');
}

/* ---------------- analyze + preview ---------------- */
function hidePreview() { ['#preview', '#qbox', '#imgs', '#mnote', '#spbox'].forEach(x => $(x).classList.remove('show')); $('#tabs').style.display = 'none'; }
function showSkeleton() {
  const p = $('#preview'); p.classList.add('show'); $('#thumb').removeAttribute('src'); $('#thumb').className = 'skel';
  $('#title').innerHTML = '<span class="skel" style="display:block;height:16px;width:80%;margin-bottom:8px"></span><span class="skel" style="display:block;height:16px;width:50%"></span>';
  $('#meta').textContent = ''; $('#pbadge').textContent = '';
}
async function analyze(url, auto) {
  if (analyzing) return;
  analyzing = true; $('#go').disabled = true; hidePreview(); say(t('reading')); showSkeleton();
  try {
    info = await (await post('/api/info', { url })).json(); infoUrl = url; q = 'best';
    if (info.platform && PL[info.platform]) setPlat(info.platform);
    renderPreview(); say('');
    if (auto) startDownload();
  } catch (e) { info = null; hidePreview(); say(e.message, 'err'); }
  analyzing = false; $('#go').disabled = false;
}
function renderPreview() {
  if (!info) return;
  const img = $('#thumb'); img.className = ''; img.style.display = info.thumbnail ? '' : 'none'; img.src = info.thumbnail || '';
  img.onerror = () => { img.style.display = 'none'; };
  $('#title').textContent = info.title || ''; $('#pbadge').textContent = (PL[info.platform] || {}).name || '';
  $('#meta').textContent = [info.uploader, fmtTime(info.duration)].filter(Boolean).join(' • ');
  $('#preview').classList.add('show');
  const mt = info.media_type || 'video', note = $('#mnote'), sp = $('#spbox');
  $('#tabs').style.display = mt === 'video' ? '' : 'none';
  $('#imgs').classList.toggle('show', mt === 'image'); note.classList.remove('show'); sp.classList.remove('show'); $('#qbox').classList.remove('show');
  if (mt === 'video') renderQuality();
  if (mt === 'image') {
    const n = (info.images || []).length;
    $('#imgs').innerHTML = (info.images || []).slice(0, 8).map(i => `<img src="${esc(i.url)}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.style.display='none'">`).join('');
    note.textContent = t('img_note', n) + (n > 1 ? ' — ' + t('img_zip') : ''); note.classList.add('show');
  }
  if (mt === 'link' && info.spotify) {
    const x = info.spotify, tall = !['track', 'episode'].includes(x.type);
    sp.innerHTML = `<iframe src="${esc(x.embed)}" height="${tall ? 352 : 152}" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>` +
      `<a class="spbtn" href="${esc(x.open)}" target="_blank" rel="noopener"><svg><use href="#i-sp"/></svg>${esc(t('sp_open'))}</a>`;
    sp.classList.add('show'); note.textContent = t('sp_note'); note.classList.add('show');
  }
}
function renderQuality() {
  const box = $('#qbox'), grid = $('#qgrid'); box.classList.add('show');
  if (fmt === 'mp3') {
    $('#qtitle').textContent = t('q_audio');
    grid.innerHTML = ['128', '192', '320'].map(k => `<button class="qchip ${kbps === k ? 'on' : ''}" data-a="${k}">${k} kbps<small>${fmtSize(info.duration ? +k * 125 * info.duration : 0, true)}</small></button>`).join('');
    return;
  }
  $('#qtitle').textContent = t('q_title');
  const b = info.best || {}, bl = b.label && b.label !== 'best' ? b.label + (b.res ? ' • ' + b.res : '') + ' • ' : '';
  grid.innerHTML = `<button class="qchip best ${q === 'best' ? 'on' : ''}" data-q="best">⭐ ${esc(t('q_best'))}<small>${esc(bl + fmtSize(b.size, b.approx))}</small></button>` +
    (info.qualities || []).map(x => `<button class="qchip ${String(x.key) === String(q) ? 'on' : ''}" data-q="${x.key}">${esc(x.label)}<small>${esc((x.res ? x.res + ' • ' : '') + fmtSize(x.size, x.approx))}</small></button>`).join('');
}
$('#qgrid').addEventListener('click', e => {
  const b = e.target.closest('.qchip'); if (!b) return;
  if (b.dataset.a) kbps = b.dataset.a; else q = b.dataset.q; renderQuality();
});
$$('.tab').forEach(b => b.onclick = () => { $$('.tab').forEach(x => x.classList.remove('on')); b.classList.add('on'); fmt = b.dataset.f; if (info) renderQuality(); });

/* ---------------- download manager + popup ---------------- */
let popId = null; const popHidden = new Set(); let popKey = '';
async function startJob(p) {
  try {
    const { job } = await (await post('/api/download/start', { url: p.url, format: p.fmt, quality: p.quality })).json();
    items.unshift({ ...p, id: job, status: 'starting', percent: 0, notified: false }); popId = job; popHidden.delete(job); renderItems(); poll();
  } catch (e) { toast(e.message, 'err'); }
}
function startDownload() {
  const url = $('#url').value.trim(); if (!url || !info) return;
  if (info.media_type === 'link') { window.open((info.spotify || {}).open || url, '_blank', 'noopener'); return; }
  const f = info.media_type === 'image' ? 'image' : fmt;
  const ql = f === 'mp3' ? kbps + ' kbps' : (f === 'image' || q === 'best' ? 'best' : ((info.qualities || []).find(x => String(x.key) === String(q)) || {}).label || q);
  startJob({ url, fmt: f, quality: f === 'mp3' ? kbps : f === 'image' ? 'best' : q, qlabel: ql, title: info.title || url, thumb: info.thumbnail || '', platform: info.platform || plat });
}
function statusText(it) {
  if (it.status === 'error') return t('e_' + (it.error || 'server'));
  const base = t('st_' + it.status);
  if (it.status === 'downloading' || it.status === 'paused' || it.status === 'pausing') {
    const parts = [base, Math.round(it.percent || 0) + '%'];
    if (it.total) parts.push(fmtSize(it.total)); if (it.status === 'downloading') { if (it.speed) parts.push(fmtSize(it.speed) + '/s'); if (it.eta) parts.push('⏱ ' + fmtTime(it.eta)); }
    return parts.join(' • ');
  }
  return it.status === 'done' ? base + ' • ' + fmtSize(it.size) : base;
}
const abtn = (a, k, cls = '') => `<button class="dm-btn ${cls}" data-act="${a}">${esc(t(k))}</button>`;
function actionsFor(it, pop) {
  const B = pop ? (a, k, c = '') => `<button class="pbtn ${c}" data-act="${a}">${esc(t(k))}</button>` : abtn, s = it.status;
  if (s === 'downloading' || s === 'starting') return B('pause', 'btn_pause', 'main') + B('cancel', 'btn_cancel', 'danger');
  if (s === 'processing') return B('cancel', 'btn_cancel', 'danger');
  if (s === 'paused') return B('resume', 'btn_resume', 'main') + B('cancel', 'btn_cancel', 'danger');
  if (s === 'pausing' || s === 'cancelling') return '';
  if (s === 'done') return `<a class="${pop ? 'pbtn main' : 'dm-btn'}" href="${A('/api/download/file/' + it.id)}">${esc(t('btn_save'))}</a>` + (pop ? B('close', 'btn_close') : '');
  return B('retry', 'btn_retry', 'main') + (pop ? B('close', 'btn_close') : '');
}
function renderItems() {
  $('#dm').classList.toggle('show', items.length > 0);
  const list = $('#dmlist');
  items.forEach(it => {
    let el = document.getElementById('dm-' + it.id);
    if (!el) { el = document.createElement('div'); el.id = 'dm-' + it.id; el.className = 'dm-item';
      el.innerHTML = `<img alt="" referrerpolicy="no-referrer"><div class="dm-main"><div class="dm-title"></div><div class="bar"><i></i></div><div class="dm-meta"></div></div><div class="dm-act"></div>`;
      list.prepend(el); $('img', el).onerror = e => { e.target.style.visibility = 'hidden'; };
      if (it.thumb) $('img', el).src = it.thumb; else $('img', el).style.visibility = 'hidden'; }
    el.className = 'dm-item ' + it.status;
    $('.dm-title', el).textContent = it.title + ' — ' + (PL[it.platform] ? PL[it.platform].name : '') + ' ' + (it.fmt || '').toUpperCase() + ' ' + qd(it.qlabel);
    $('.bar i', el).style.width = (it.status === 'done' || it.status === 'error' || it.status === 'cancelled' ? 100 : Math.max(2, it.percent || 0)) + '%';
    $('.dm-meta', el).textContent = statusText(it);
    if (it._st !== it.status) { it._st = it.status; $('.dm-act', el).innerHTML = actionsFor(it, false); }
  });
  updatePop(items.find(i => i.id === popId));
  const run = items.find(i => ['downloading', 'processing'].includes(i.status));
  document.title = run ? '⬇ ' + Math.round(run.percent || 0) + '% — ' + ((cfg && cfg.name) || 'BROOKLOAD') : ((cfg && cfg.name) || 'BROOKLOAD');
}
function updatePop(it) {
  const pop = $('#pop');
  if (!it || popHidden.has(it.id)) { pop.classList.remove('show'); popKey = ''; return; }
  const s = it.status;
  pop.className = 'pop show ' + s + (it.thumb ? '' : ' nothumb');
  const img = $('#popimg'); if (it.thumb) { if (img.getAttribute('src') !== it.thumb) img.src = it.thumb; img.style.display = ''; } else img.style.display = 'none';
  img.onerror = () => { img.style.display = 'none'; };
  $('#popico').textContent = s === 'done' ? '✔' : s === 'error' ? '⚠' : s === 'cancelled' ? '✖' : (s === 'paused' || s === 'pausing') ? '⏸' : '⬇';
  $('#poptitle').textContent = it.title || '';
  $('#pophead').textContent = ['starting', 'downloading', 'processing'].includes(s) ? t('pop_wait') : t('st_' + s);
  $('#poppct').textContent = s === 'error' ? '⚠' : s === 'cancelled' ? '✖' : Math.round(s === 'done' ? 100 : it.percent || 0) + '%';
  $('#popbar').style.width = (s === 'done' || s === 'error' || s === 'cancelled' ? 100 : Math.max(2, it.percent || 0)) + '%';
  $('#popmeta').textContent = statusText(it);
  $('#popkeep').textContent = ['starting', 'downloading', 'processing'].includes(s) ? t('pop_keep') : '';
  const key = it.id + s + lang;
  if (key !== popKey) { popKey = key; $('#popact').innerHTML = actionsFor(it, true); }
}
function hidePop() { if (popId) { popHidden.add(popId); updatePop(null); } }
$('#popmin').onclick = hidePop; $('#pop').addEventListener('click', e => { if (e.target.id === 'pop') hidePop(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') hidePop(); });
async function doAct(act, id) {
  const it = items.find(x => x.id === id); if (!it) return;
  try {
    if (act === 'cancel') { const r = await (await post('/api/download/cancel/' + id, {})).json(); if (r.ok) { it.status = it.status === 'paused' ? 'cancelled' : 'cancelling'; it._st = null; renderItems(); poll(); } }
    if (act === 'pause') { const r = await (await post('/api/download/pause/' + id, {})).json(); if (r.ok) { it.status = 'pausing'; it._st = null; renderItems(); } }
    if (act === 'resume') { const r = await (await post('/api/download/resume/' + id, {})).json(); if (r.ok) { it.status = 'starting'; it._st = null; popHidden.delete(id); popId = id; renderItems(); poll(); } else toast(t('e_resume'), 'err'); }
    if (act === 'retry') { items.splice(items.indexOf(it), 1); const el = document.getElementById('dm-' + id); if (el) el.remove();
      startJob({ url: it.url, fmt: it.fmt, quality: it.quality, qlabel: it.qlabel, title: it.title, thumb: it.thumb, platform: it.platform }); }
    if (act === 'close') hidePop();
  } catch (e) { toast(e.message, 'err'); }
}
$('#dmlist').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) doAct(b.dataset.act, b.closest('.dm-item').id.slice(3)); });
$('#popact').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && popId) doAct(b.dataset.act, popId); });
let timer = null;
function poll() {
  if (timer) return;
  timer = setInterval(async () => {
    const act = items.filter(i => ACTIVE.includes(i.status));
    if (!act.length) { clearInterval(timer); timer = null; return; }
    await Promise.all(act.map(async it => {
      try {
        const r = await fetch(A('/api/download/status/' + it.id));
        if (r.status === 404) { it.status = 'error'; it.error = 'gone'; }
        else { const j = await r.json(); if (!(['cancelling', 'pausing'].includes(it.status) && ACTIVE.includes(j.status))) it.status = j.status;
          Object.assign(it, { percent: j.percent, speed: j.speed, eta: j.eta, total: j.total, size: j.size, error: j.error }); if (j.title) it.title = j.title; }
      } catch { return; }
      if (!it.notified && it.status === 'done') { it.notified = true; toast(t('t_done', it.title)); saveFile(it.id); addHistory(it); loadStats();
        setTimeout(() => { if (popId === it.id && it.status === 'done') hidePop(); }, 4500); }
      if (!it.notified && it.status === 'error') { it.notified = true; toast(statusText(it), 'err', 7000); }
    }));
    renderItems();
  }, 800);
}
function saveFile(id) { const a = document.createElement('a'); a.href = A('/api/download/file/' + id); a.download = ''; document.body.appendChild(a); a.click(); a.remove(); }

/* ---------------- history (stored only in this browser) ---------------- */
const HK = 'brook_hist';
const getHist = () => { try { return JSON.parse(localStorage.getItem(HK) || '[]'); } catch { return []; } };
function addHistory(it) {
  const h = getHist(); h.unshift({ title: it.title, thumb: it.thumb, platform: it.platform, fmt: it.fmt, q: it.qlabel, ts: Date.now() });
  try { localStorage.setItem(HK, JSON.stringify(h.slice(0, 24))); } catch {} renderHistory();
}
function renderHistory() {
  const h = getHist(); $('#hempty').style.display = h.length ? 'none' : ''; $('#hclear').style.display = h.length ? '' : 'none';
  const loc = lang === 'ar' ? 'ar-MA-u-nu-latn' : lang;
  $('#hlist').innerHTML = h.map(x => {
    let d = ''; try { d = new Date(x.ts).toLocaleDateString(loc, { year: 'numeric', month: 'short', day: 'numeric' }); } catch { d = new Date(x.ts).toLocaleDateString(); }
    return `<div class="hcard">${x.thumb ? `<img src="${esc(x.thumb)}" alt="" referrerpolicy="no-referrer" onerror="this.style.display='none'">` : ''}<div><b>${esc(x.title)}</b><small>${esc((PL[x.platform] || {}).name || x.platform || '')} • ${esc((x.fmt || '').toUpperCase())} • ${esc(qd(x.q))}</small><small>${esc(d)}</small></div></div>`;
  }).join('');
}
$('#hclear').onclick = () => { if (confirm(t('hist_confirm'))) { try { localStorage.removeItem(HK); } catch {} renderHistory(); } };

/* ---------------- stats ---------------- */
function countUp(el, to) {
  const t0 = performance.now(); (function step(n) { const p = Math.min(1, (n - t0) / 900); el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))).toLocaleString('en'); if (p < 1) requestAnimationFrame(step); })(t0);
}
async function loadStats() {
  try {
    const s = await (await fetch(A('/api/stats'))).json();
    $$('[data-count]').forEach(el => countUp(el, s[el.dataset.count] || 0));
    const max = Math.max(1, ...s.daily.map(d => d.n));
    $('#bars').innerHTML = s.daily.map(d => `<div><span>${d.n}</span><i style="height:${Math.max(3, d.n / max * 70)}px"></i><span>${d.day.slice(5)}</span></div>`).join('');
  } catch {}
}

/* ---------------- contact ---------------- */
function renderMail() { const m = cfg && cfg.contact_email; $('#c_mail').innerHTML = m ? `✉ <a href="mailto:${esc(m)}" dir="ltr">${esc(m)}</a>` : ''; }
$('#c_send').onclick = async () => {
  const body = { name: $('#c_name').value, email: $('#c_email').value, message: $('#c_msg').value };
  if (body.message.trim().length < 5) { toast(t('ct_err'), 'err'); return; }
  try { await post('/api/contact', body); toast(t('ct_ok')); $('#c_msg').value = ''; } catch (e) { toast(e.message === t('e_bad') ? t('ct_err') : e.message, 'err'); }
};

/* ---------------- input / main button ---------------- */
let deb = null;
function onUrl(delay) {
  const url = $('#url').value.trim(), d = detect(url);
  if (d) setPlat(d);
  clearTimeout(deb);
  if (/^https?:\/\/\S+\.\S+/.test(url) && d && url !== infoUrl) deb = setTimeout(() => { if ($('#url').value.trim() === url) analyze(url, false); }, delay);
  if (!url) { info = null; infoUrl = ''; hidePreview(); say(''); }
}
$('#url').addEventListener('input', () => onUrl(700));
$('#url').addEventListener('paste', () => setTimeout(() => onUrl(50), 0));
function go() {
  const url = $('#url').value.trim(); if (!url) return;
  if (offline) { say(t('srv_off'), 'err'); return; }
  const d = detect(url);
  if (plat && d && d !== plat) { say(t('e_wrongp', PL[plat].name), 'err'); return; }
  if (info && infoUrl === url) startDownload(); else analyze(url, true);
}
$('#go').onclick = go;
$('#url').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });

/* ---------------- init ---------------- */
function putAd(id, html) {
  const el = document.getElementById(id); if (!html || !el) return;
  el.className = ''; el.innerHTML = ''; el.appendChild(document.createRange().createContextualFragment(html));
}
let saved = {}; try { saved = { lang: localStorage.getItem('brook_lang'), theme: localStorage.getItem('brook_theme') }; } catch {}
$('#year').textContent = new Date().getFullYear();
renderPlatforms(); applyLang(saved.lang || 'ar'); applyTheme(saved.theme || 'dark');
if (location.protocol === 'file:') {
  const w = $('#warn'); w.style.display = 'block';
  w.innerHTML = '⚠️ فتحتي الملف مباشرة (file://) وهكا ما غيخدمش. حل <b>run.bat</b> وخلي النافذة السودة محلولة، والموقع غيتحل وحدو فـ <b dir="ltr">http://127.0.0.1:5000</b>';
} else {
  const showOffline = () => { offline = true; const w = $('#warn'); w.dataset.i = 'srv_off'; w.style.display = 'block'; w.innerHTML = t('srv_off'); };
  const resolveApi = async () => {
    if (window.BROOK_API) return;
    try { const r = await fetch('backend.json', { cache: 'no-store' }); if (r.ok) { const j = await r.json(); if (j.api) window.BROOK_API = String(j.api).replace(/\/+$/, ''); } } catch {}
  };
  resolveApi().then(() => fetch(A('/api/config'))).then(r => { if (!r.ok) throw 0; return r.json(); }).then(c => {
    cfg = c; renderPlatforms(); renderMail();
    $$('.tt1').forEach(a => { if (c.tiktok1) a.href = c.tiktok1; }); $$('.tt2').forEach(a => { if (c.tiktok2) a.href = c.tiktok2; });
    $$('.igl').forEach(a => { if (c.instagram) a.href = c.instagram; });
    if (!c.ads_enabled) $$('.side, .ad-wide').forEach(s => s.remove());
    else { putAd('adL', c.ads.left); putAd('adR', c.ads.right); putAd('adM', c.ads.middle); putAd('adB', c.ads.bottom); }
    document.title = (c.name || 'BROOKLOAD');
  }).catch(showOffline);
  resolveApi().then(loadStats);
}
})();
