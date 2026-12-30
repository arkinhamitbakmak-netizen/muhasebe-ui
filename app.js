// İzbelge Muhasebe – tarayıcı tarafı. Sade JavaScript, ek kütüphane yok.
'use strict';

// ============================================================ Yardımcılar
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function tl(kurus, withSymbol = false) {
  const n = Math.round(Number(kurus) || 0);
  const neg = n < 0;
  const abs = Math.abs(n);
  const s = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + String(abs % 100).padStart(2, '0');
  return (neg ? '-' : '') + s + (withSymbol ? ' ₺' : '');
}
function parseTL(v) {
  let s = String(v ?? '').trim().replace(/\s|TL|₺/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // 100.000 = yüz bin
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}
const tlInput = (kurus) => (kurus ? tl(kurus) : '');
function fd(d) { // 2026-01-31 -> 31.01.2026
  if (!d) return '';
  const [y, m, g] = d.slice(0, 10).split('-');
  return `${g}.${m}.${y}`;
}
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(date, n) {
  const d = new Date(date + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addMonths(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  const ny = Math.floor(t / 12), nm = (t % 12) + 1;
  const dim = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, dim)).padStart(2, '0')}`;
}
const balClass = (n) => (n < 0 ? 'neg' : n > 0 ? 'pos' : '');

async function api(method, url, body) {
  const res = await fetch('/api' + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* boş */ }
  if (res.status === 401 && !url.startsWith('/giris')) { location.hash = '#/giris'; throw new Error(data?.error || 'Oturum kapalı'); }
  if (!res.ok) throw new Error(data?.error || 'İşlem yapılamadı.');
  return data;
}
const GET = (u) => api('GET', u);
const POST = (u, b) => api('POST', u, b || {});
const PUT = (u, b) => api('PUT', u, b);
const DEL = (u) => api('DELETE', u);

function toast(msg, err = false) {
  const d = document.createElement('div');
  d.textContent = msg;
  if (err) d.className = 'err';
  $('#toast').appendChild(d);
  setTimeout(() => d.remove(), err ? 6000 : 3000);
}

// Form alanlarını nesneye çevirir. data-money alanları kuruşa çevrilir.
function formValues(root) {
  const o = {};
  for (const el of $$('input[name], select[name], textarea[name]', root)) {
    if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; continue; }
    if (el.type === 'checkbox') { o[el.name] = el.checked; continue; }
    if (el.dataset.money !== undefined) {
      const k = parseTL(el.value);
      if (Number.isNaN(k)) throw new Error(`"${el.closest('.field')?.querySelector('label')?.textContent || el.name}" geçerli bir tutar değil.`);
      o[el.name] = k;
      continue;
    }
    o[el.name] = el.value;
  }
  return o;
}

function field(label, inputHtml, cls = '') {
  return `<div class="field ${cls}"><label>${esc(label)}</label>${inputHtml}</div>`;
}
const inp = (name, value = '', attrs = '') => `<input name="${name}" value="${esc(value)}" ${attrs}>`;
const money = (name, kurus = 0, attrs = '') => `<input name="${name}" class="num" data-money value="${esc(tlInput(kurus))}" placeholder="0,00" ${attrs}>`;
const dateInp = (name, value = today(), attrs = '') => `<input type="date" name="${name}" value="${esc(value)}" ${attrs}>`;
function sel(name, options, value, attrs = '') {
  return `<select name="${name}" ${attrs}>${options.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
}

// Açılır pencere. onSave hata fırlatırsa pencere açık kalır ve hata gösterilir. f2: false ise F2 bu düğmeye basmaz (onay, silme, iptal).
function modal({ title, body, onSave, saveText = 'Kaydet', f2 = true, wide = false, onOpen }) {
  const onceki = document.activeElement;
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal ${wide ? 'wide' : ''}"><header>${esc(title)}<button type="button" data-close>×</button></header>
    <div class="body"><div class="error-box"></div>${body}</div>
    <footer><button type="button" data-close>Vazgeç</button>${onSave ? `<button type="button" class="primary" data-save${f2 ? '' : ' data-f2="yok"'}>${esc(saveText)}</button>` : ''}</footer></div>`;
  $('#modal-root').appendChild(back);
  const close = () => {
    back.remove();
    if (document.activeElement === document.body && onceki?.isConnected) onceki.focus({ preventScroll: true }); // klavyeyle kaldığı yerden sürsün
  };
  $$('[data-close]', back).forEach((b) => (b.onclick = close));
  back.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  const saveBtn = $('[data-save]', back);
  if (saveBtn) {
    saveBtn.onclick = async () => {
      const box = $('.error-box', back);
      box.classList.remove('show');
      saveBtn.disabled = true;
      try {
        await onSave(back, close);
      } catch (e) {
        box.textContent = e.message;
        box.classList.add('show');
      } finally {
        saveBtn.disabled = false;
      }
    };
  }
  if (onOpen) onOpen(back);
  const first = $('input:not([type=hidden]), select', back) || $('[data-save]', back);
  if (first) first.focus();
  return { el: back, close };
}

const APP_TITLE = document.title;
// Çıktıların üst bilgisi: firma adı, adresi ve belge başlığı
const paperHead = (f, title, info) => `<div class="paper-head"><div>${f.firma_logo ? `<img class="paper-logo" src="${esc(f.firma_logo)}" alt="">` : ''}<b class="paper-firm">${esc(f.firma_unvan || '')}</b><br>${esc(f.firma_adres || '')} ${esc([f.firma_ilce, f.firma_il].filter(Boolean).join(' / '))}
  <br>${f.firma_vkn ? `Vergi dairesi / no: ${esc(f.firma_vergi_dairesi || '')} ${esc(f.firma_vkn)}` : ''}${f.firma_telefon ? ' · Tel: ' + esc(f.firma_telefon) : ''}${f.firma_eposta ? ' · ' + esc(f.firma_eposta) : ''}</div>
  <div class="paper-title"><b>${esc(title)}</b><br>${info}</div></div>`;

function confirmBox(message, onYes, yesText = 'Evet') {
  modal({ title: 'Onay', body: `<p>${esc(message)}</p>`, saveText: yesText, f2: false, onSave: async (el, close) => { await onYes(); close(); } });
}

// Gerçek Excel dosyası (.xlsx): Türkçe harfler her Excel'de doğru görünür, tutar ve tarihler sayı olarak gider
const crcTable = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n >>> 0; });
// Sıkıştırmasız zip: [[ad, metin]]
function zipFiles(files) {
  const enc = new TextEncoder(), parts = [], dir = [];
  let at = 0, dirSize = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text);
    let crc = 0xffffffff;
    for (const b of d) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
    crc = (crc ^ 0xffffffff) >>> 0;
    // sürüm, UTF-8 ad bayrağı, yöntem 0, saat, tarih (01.01.1980), crc, boyutlar, ad uzunluğu
    const head = (extra) => {
      const v = new DataView(new ArrayBuffer(26));
      [[0, 20], [2, 0x800], [4, 0], [6, 0], [8, 33]].forEach(([o, x]) => v.setUint16(o, x, true));
      v.setUint32(10, crc, true); v.setUint32(14, d.length, true); v.setUint32(18, d.length, true); v.setUint16(22, n.length, true);
      return [new Uint8Array(extra), new Uint8Array(v.buffer)];
    };
    parts.push(...head([0x50, 0x4b, 3, 4]), n, d);
    const tail = new DataView(new ArrayBuffer(16));
    tail.setUint32(12, at, true);
    dir.push(...head([0x50, 0x4b, 1, 2, 20, 0]), new Uint8Array(tail.buffer).slice(2), n);
    at += 30 + n.length + d.length;
    dirSize += 46 + n.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, dirSize, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...dir, end.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function xlsxBlob(headers, rows) {
  const col = (i) => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
  const x = (v) => esc(String(v)).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const cell = (v, r, c, head) => {
    const t = String(v ?? ''), ref = col(c) + r;
    if (t === '') return '';
    if (!head) {
      if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
      if (/^-?(\d+|\d{1,3}(\.\d{3})+),\d{2}$/.test(t)) return `<c r="${ref}" s="2"><v>${Number(t.replace(/\./g, '').replace(',', '.'))}</v></c>`;
      const d = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(t);
      if (d) return `<c r="${ref}" s="3"><v>${Math.round(Date.UTC(d[3], d[2] - 1, d[1]) / 86400000) + 25569}</v></c>`;
    }
    return `<c r="${ref}" t="inlineStr"${head ? ' s="1"' : ''}><is><t xml:space="preserve">${x(t)}</t></is></c>`;
  };
  const width = headers.map((h, i) => Math.min(60, Math.max(10, ...[h, ...rows.slice(0, 500).map((r) => r[i])].map((v) => String(v ?? '').length + 3))));
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', O = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';
  return zipFiles([
    ['[Content_Types].xml', `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${O}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${M}" xmlns:r="${O}"><sheets><sheet name="Liste" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${O}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${O}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${X}<styleSheet xmlns="${M}"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF12284C"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${X}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${width.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${[headers, ...rows].map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i + 1, c, !i)).join('')}</row>`).join('')}</sheetData></worksheet>`],
  ]);
}
function exportExcel(name, headers, rows) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(xlsxBlob(headers, rows));
  a.download = name.replace(/[\\/:*?"<>|]/g, '-') + '.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const csvMoney = (k) => (Math.round(k) / 100).toFixed(2).replace('.', ',');

// ============================================================ Çalışma yılı
// Program sürekli çalışır (yıl kapanışı yok); yıl yalnızca listeleri ve ekstreleri süzmek için seçilir.
const workYear = () => Number(localStorage.getItem('calisma_yili')) || new Date().getFullYear();
// Adresteki yil / from / to değerlerinden tarih aralığı: varsayılan çalışma yılı, "tum" tüm yıllar
function periodOf(q) {
  if (q.from || q.to) return { from: q.from || '', to: q.to || '', year: null, custom: true };
  if (q.yil === 'tum') return { from: '', to: '', year: null };
  const y = Number(q.yil) || workYear();
  return { from: `${y}-01-01`, to: `${y}-12-31`, year: y };
}
const inPeriod = (per, date) => (!per.from || date >= per.from) && (!per.to || date <= per.to);
// Yıl seçim çubuğu: önceki yıllar, tüm yıllar ve özel tarih aralığı. base: '#/odemeler', keep: korunacak diğer parametreler
function yearBar(base, q, per, keep = {}) {
  const now = new Date().getFullYear();
  const years = [];
  for (let y = Math.min(now, workYear()) - 3; y <= Math.max(now, workYear()) + 1; y++) years.push(y);
  const href = (extra) => base + '?' + new URLSearchParams({ ...Object.fromEntries(Object.entries(keep).filter(([, v]) => v)), ...extra });
  return `<div class="toolbar year-bar"><span class="yb-label">Yıl:</span>
    ${years.map((y) => `<a class="btn ${per.year === y ? 'primary' : ''}" href="${href({ yil: y })}">${y}</a>`).join('')}
    <a class="btn ${!per.year && !per.custom ? 'primary' : ''}" href="${href({ yil: 'tum' })}">Tüm yıllar</a>
    <span class="yb-sep"></span><span class="yb-label">Özel aralık:</span>
    <input type="date" id="yb-from" value="${esc(per.custom ? per.from : '')}" style="width:auto"> – <input type="date" id="yb-to" value="${esc(per.custom ? per.to : '')}" style="width:auto">
    <button id="yb-go" class="${per.custom ? 'primary' : ''}">Göster</button></div>`;
}
function bindYearBar(base, keep = {}) {
  const go = $('#yb-go');
  if (go) go.onclick = () => {
    const from = $('#yb-from').value, to = $('#yb-to').value;
    if (!from && !to) return toast('Başlangıç ya da bitiş tarihi seçin.');
    location.hash = base + '?' + new URLSearchParams({ ...Object.fromEntries(Object.entries(keep).filter(([, v]) => v)), from, to });
  };
}
const periodText = (per) => (per.year ? `${per.year} yılı` : per.custom ? `${per.from ? fd(per.from) : 'başlangıç'} – ${per.to ? fd(per.to) : 'bugün'}` : 'tüm yıllar');

function table(headers, rows, { foot, empty = 'Kayıt yok.' } = {}) {
  if (!rows.length) return `<div class="table-wrap"><div class="empty">${esc(empty)}</div></div>`;
  return `<div class="table-wrap"><table><thead><tr>${headers.map((h) => `<th class="${h.num ? 'num' : ''}">${esc(h.t ?? h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.join('')}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table></div>`;
}

// ============================================================ Ortak veriler
const cache = {};
async function accounts(force) {
  if (force || !cache.accounts) cache.accounts = await GET('/hesaplar');
  return cache.accounts;
}
async function parties(force) {
  if (force || !cache.parties) cache.parties = await GET('/cariler');
  return cache.parties;
}
async function products(force) {
  if (force || !cache.products) cache.products = await GET('/stoklar');
  return cache.products;
}
function invalidate() { delete cache.accounts; delete cache.parties; delete cache.products; }
const UNITS = ['Adet', 'Kg', 'Gram', 'Ton', 'Lt', 'Mt', 'M2', 'M3', 'Saat', 'Gün', 'Ay', 'Paket', 'Kutu', 'Takım', 'Çift'];
const qtyFmt = (n) => (n == null ? '' : Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 3 }));
// curs: seçilebilecek para birimleri; '*' hepsi, verilmezse yalnızca TL hesapları
const accountOptions = (list, types, curs = ['TRY']) => list.filter((a) => (!types || (types.includes(a.type) && !a.pos)) && (curs === '*' || curs.includes(a.currency)))
  .map((a) => [a.id, `${a.name} (${a.pos ? 'POS' : typeName(a.type)}${isFx(a.currency) ? ', ' + a.currency : ''})`]);
const groupsOf = (list) => [...new Set(list.map((x) => x.grp).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
const groupField = (list, value) => field('Grup', `${inp('grp', value || '', 'list="grplist" placeholder="İsteğe bağlı"')}<datalist id="grplist">${groupsOf(list).map((g) => `<option>${esc(g)}</option>`).join('')}</datalist>`);
const groupFilter = (list, value) => (groupsOf(list).length ? sel('grup', [['', 'Tüm gruplar'], ...groupsOf(list).map((g) => [g, g])], value || '', 'id="grup" style="width:auto"') : '');
const partyOptions = (list) => [['', '— Cari seçin —'], ...list.map((p) => [p.id, p.name])];
const typeName = (t) => ({ kasa: 'Kasa', banka: 'Banka', kart: 'Kredi kartı', musteri: 'Müşteri', tedarikci: 'Tedarikçi', ikisi: 'Müşteri ve tedarikçi' }[t] || t);

// Döviz: tutarlar kendi para biriminde (kuruş / sent) tutulur
const CURRENCY = { USD: 'ABD doları', EUR: 'Euro', GBP: 'İngiliz sterlini', CHF: 'İsviçre frangı', JPY: 'Japon yeni', SAR: 'Suudi riyali', CNY: 'Çin yuanı' };
const CUR_OPTIONS = [['TRY', 'Türk lirası (TL)'], ...Object.entries(CURRENCY).map(([k, n]) => [k, `${n} (${k})`])];
const isFx = (c) => !!c && c !== 'TRY';
const curMoney = (n, c) => (isFx(c) ? `${tl(n)} ${c}` : tl(n, true));
const rateText = (r) => (r ? String(r).replace('.', ',') : '');
const accMoney = (a) => (isFx(a.currency) ? `${curMoney(a.balance, a.currency)}<br><small class="muted">${tl(a.balance_tl, true)}</small>` : tl(a.balance));
const parseRate = (v) => Number(String(v ?? '').trim().replace(',', '.')) || 0;
const accBalance = (list) => list.reduce((t, a) => t + (a.type === 'kart' ? 0 : a.balance_tl), 0); // döviz hesapları son kurla TL'ye çevrilir

const rateField = (rate, name = 'rate') => `<div data-ratebox style="display:none">${field('Döviz kuru (1 birim kaç TL) *', inp(name, rateText(rate), 'inputmode="decimal" placeholder="ör. 42,1530"'))}<small class="muted" data-ratehint></small></div>`;
// Kur alanını para birimine göre gösterir, tarihin TCMB kurunu getirir. saved: kayıtlı kur korunur, tarih ya da döviz değişince yenilenir.
function bindRate(root, { cur, date, onChange = () => {}, saved = false, name = 'rate' }) {
  const box = $('[data-ratebox]', root), input = $(`[name=${name}]`, root), hint = $('[data-ratehint]', root);
  let key = saved ? cur() + date() : '', seq = 0;
  const run = async () => {
    const c = cur();
    box.style.display = isFx(c) ? '' : 'none';
    const k = c + date();
    if (!isFx(c)) { key = ''; hint.textContent = ''; onChange(); return; }
    if (k === key) { onChange(); return; }
    key = k;
    const n = ++seq;
    hint.textContent = 'Merkez Bankası kuru alınıyor…';
    const x = await GET(`/kur?doviz=${c}&tarih=${date()}`).catch(() => null);
    if (n !== seq) return;
    if (x && x.rate) input.value = rateText(x.rate); else input.value = '';
    hint.textContent = !x || !x.rate ? 'Merkez Bankası kuru alınamadı, kuru elle yazın.'
      : `${fd(x.date)} tarihli Merkez Bankası döviz alış kuru.${x.eski ? ' İnternete ulaşılamadı; kayıtlı son kur yazıldı, kontrol edin.' : ' Değiştirebilirsiniz.'}`;
    onChange();
  };
  input.addEventListener('input', () => { hint.textContent = ''; onChange(); });
  run();
  return run;
}

const urgencyName = { gecikmis: 'Gecikmiş', bugun: 'Bugün', hafta: 'Bu hafta', ileri: 'İleri tarih' };

// ============================================================ Yerleşim ve yönlendirme
const MENU = [
  ['#/', 'Ana Sayfa'],
  ['#/ozet', 'Genel Durum'],
  ['#/cariler', 'Cariler'],
  ['#/belgeler/satis', 'Satışlar'],
  ['#/belgeler/alis', 'Alışlar'],
  ['#/iadeler', 'İadeler'],
  ['#/teklifler', 'Teklif ve Siparişler'],
  ['#/irsaliyeler', 'İrsaliyeler'],
  ['#/stoklar', 'Stok ve Hizmetler'],
  ['#/odemeler', 'Tahsilat ve Ödeme'],
  ['#/cekler/alinan', 'Çek ve Senetler'],
  ['#/krediler', 'Krediler'],
  ['#/vadeler', 'Vade Takibi'],
  ['-'],
  ['#/nakit', 'Nakit Akışı'],
  ['#/raporlar', 'Raporlar'],
  ['#/faturalar', 'Faturalar'],
  ['#/gelen-faturalar', 'Gelen Faturalar'],
  ['#/hesaplar', 'Kasa ve Bankalar'],
  ['#/bordro', 'Personel ve Bordro'],
  ['#/ayarlar', 'Ayarlar'],
  ['#/hakkinda', 'Lisans ve Hakkında'],
];

let status = null;
const isAdmin = () => status?.kullanici?.role === 'yonetici';
// Masaüstü programının penceresinde mi açıldı (tarayıcıda değil)?
const MASAUSTU = /IzbelgeMasaustu\//.test(navigator.userAgent);

// Üstteki şerit: demo, geçersiz lisans ya da internetten doğrulanması gereken lisans
function licenseBar() {
  if (status?.lisans_hatasi) return `<div class="demo-bar"><b>Lisans geçerli değil, demo sınırları uygulanıyor.</b> ${esc(status.lisans_hatasi)} <a href="#/hakkinda">Lisans ekranı</a></div>`;
  if (status?.demo) return `<div class="demo-bar"><b>Demo sürüm.</b> Kayıt sayısı sınırlıdır. Tam sürüm için <a href="#/hakkinda">lisans anahtarınızı girin</a> ya da izbelge Yazılım'ı arayın: ${esc(status.vendor?.telefon || '')}</div>`;
  if (status?.lisans_uyarisi) return `<div class="demo-bar">${esc(status.lisans_uyarisi)} <a href="#/hakkinda">Şimdi denetle</a></div>`;
  return '';
}

function layout(content, opts = {}) {
  const h = location.hash || '#/';
  setTimeout(bindSearch);
  if (opts.home) {
    $('#app').innerHTML = `<div class="home">${licenseBar()}<div id="page">${content}</div></div>`;
    bindSessionLinks();
    return $('#page');
  }
  // Diğer ekranlar: sol menü yok, ekran tam sayfa. Üstte ana menüye dönüş (Esc) ve bölümün adı.
  const active = (href) => href !== '#/' && h.startsWith(href.replace(/\/(satis|alis|alinan)$/, '')) && (href.split('/').length < 3 || h.split('/')[1] === href.split('/')[1]);
  const section = (MENU.find(([href]) => href !== '-' && active(href)) || [])[1] || '';
  $('#app').innerHTML = `<div class="shell">
    <header class="topbar"><a href="#" id="go-back" class="back" title="Bir önceki ekrana dön (Esc)"><span class="arrow">←</span> Geri <kbd>Esc</kbd></a><a href="#/" class="back home-btn" title="Ana menü">${icon('ozet', 16)} Ana menü <kbd>Alt+0</kbd></a>
      ${section ? `<span class="crumb">${esc(section)}</span>` : ''}
      ${searchBox}<span class="tb-firm">${esc(status?.firma || '')}${status?.demo ? ' <span class="demo-badge">DEMO</span>' : ''}</span></header>
    <main class="main">${licenseBar()}<div id="page">${content}</div></main></div>`;
  pageDirty = false;
  $('#page').addEventListener('input', () => { pageDirty = true; });
  $('#go-back').onclick = (e) => { e.preventDefault(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); };
  bindSessionLinks();
  return $('#page');
}

// ------------------------------------------------------------ Hızlı arama (Ctrl+K)
const searchBox = '<div class="search"><input id="gsearch" placeholder="Ara: cari, stok, belge no, çek no (Ctrl+K)" autocomplete="off"><div id="gresults"></div></div>';
function bindSearch() {
  const i = $('#gsearch'), box = $('#gresults');
  if (!i) return;
  let timer, seq = 0;
  const hide = () => { box.innerHTML = ''; };
  const run = async () => {
    const q = i.value.trim(), n = ++seq;
    if (q.length < 2) return hide();
    const list = await GET('/ara?q=' + encodeURIComponent(q)).catch(() => []);
    if (n !== seq) return;
    box.innerHTML = list.length ? list.map((x, k) => `<a href="${x.href}" class="${k ? '' : 'on'}"><span>${esc(x.type)}</span><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></a>`).join('') : '<div class="muted" style="padding:10px">Sonuç yok.</div>';
  };
  i.addEventListener('input', (e) => { e.stopPropagation(); clearTimeout(timer); timer = setTimeout(run, 200); });
  i.onkeydown = (e) => {
    const items = $$('a', box), at = items.findIndex((a) => a.classList.contains('on'));
    if (e.key === 'Escape') { e.stopPropagation(); i.value = ''; hide(); i.blur(); }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length) {
      e.preventDefault();
      items[at]?.classList.remove('on');
      items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].classList.add('on');
    }
    if (e.key === 'Enter' && items.length) location.hash = items[Math.max(0, at)].getAttribute('href');
  };
  i.onblur = () => setTimeout(hide, 200);
  i.onfocus = run;
}
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && $('#gsearch')) { e.preventDefault(); $('#gsearch').focus(); }
});

// ------------------------------------------------------------ Geri dönüş (Esc)
// Açılan ekranlar sırayla tutulur; Esc bir önceki ekrana döner (ör. Cari › Alış › Esc › Cari › Esc › Cariler › Esc › Ana menü).
// Kaydedilip kapanan form ekranları (yeni / düzenle) geri dönüşte atlanır.
let navStack = [];
let pageDirty = false;
const isFormRoute = (hh) => /\/(yeni|duzenle)(\/|\?|$)/.test(hh);
function trackNav(hh) {
  if (hh === '#/' || hh === '#') { navStack = ['#/']; return; }
  if (navStack[navStack.length - 1] === hh) return;
  const pathOf = (x) => x.split('?')[0];
  // Aynı ekranda yıl, sekme ya da süzgeç değişince yeni adım sayılmaz
  if (navStack.length && pathOf(navStack[navStack.length - 1]) === pathOf(hh)) { navStack[navStack.length - 1] = hh; return; }
  const i = navStack.lastIndexOf(hh);
  if (i >= 0) navStack = navStack.slice(0, i + 1); // geri dönüldü
  else navStack.push(hh);
}
// Geçmiş yoksa ekranın bir üst ekranı
function parentOf(hh) {
  const path = hh.replace(/^#/, '').split('?')[0];
  const rules = [
    [/^\/belge\/yeni\/(satis|alis)/, (m) => '#/belgeler/' + m[1]],
    [/^\/belge\/\d+/, () => '#/belgeler/satis'],
    [/^\/cari\/\d+/, () => '#/cariler'],
    [/^\/kredi\/\d+/, () => '#/krediler'],
    [/^\/hesap\/(\d+)\/ekstre/, (m) => '#/hesap/' + m[1]],
    [/^\/(hesap|cek-serisi)\/\d+/, () => '#/hesaplar'],
    [/^\/stoklar\/\d+/, () => '#/stoklar'],
    [/^\/fatura\/\d+/, () => '#/faturalar'],
    [/^\/tekrarlar/, () => '#/belgeler/satis'],
    [/^\/bordro\/(\d+)\/beyanname/, (m) => '#/bordro/' + m[1]],
    [/^\/bordro\/.+/, (m) => (/\d+$/.test(m[0]) ? '#/' : '#/bordro')],
    [/^\/islem-gecmisi/, () => '#/ayarlar'],
    [/^\/teklif\/.+/, () => '#/teklifler'],
    [/^\/irsaliye\/.+/, (m) => '#/irsaliyeler' + (/giris/.test(m[0]) ? '?yon=giris' : '')],
    [/^\/raporlar\/kdv\/.+/, () => '#/raporlar/kdv'],
  ];
  for (const [re, f] of rules) { const m = path.match(re); if (m) return f(m); }
  return '#/';
}
function goBack() {
  const cur = location.hash || '#/';
  navStack = navStack.filter((x, i) => !(i === navStack.length - 1 && x === cur));
  while (navStack.length && (isFormRoute(navStack[navStack.length - 1]) || navStack[navStack.length - 1] === cur)) navStack.pop();
  const target = navStack.length ? navStack[navStack.length - 1] : parentOf(cur);
  location.hash = target;
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.repeat || e.defaultPrevented || e.target.id === 'gsearch') return;
  const mr = $('#modal-root');
  if (mr.children.length) { // açık pencere varsa Esc yalnızca onu kapatır
    if (!mr.contains(e.target)) { e.preventDefault(); mr.lastElementChild.remove(); }
    return;
  }
  const h = (location.hash || '#/').split('?')[0];
  if (h === '#/giris') { e.preventDefault(); return confirmQuit(); }
  if (!status?.kullanici) return;
  e.preventDefault();
  if (h === '#/' || h === '#') return logout();
  if (pageDirty) confirmBox('Bu ekranda kaydedilmemiş bilgiler var. Kaydetmeden geri dönülsün mü?', () => { pageDirty = false; goBack(); }, 'Geri dön');
  else goBack();
}, true);

function passwordForm() {
  modal({
    title: 'Şifre değiştir',
    body: `<div class="grid">${field('Mevcut şifre', inp('eski', '', 'type="password"'))}${field('Yeni şifre', inp('yeni', '', 'type="password"'))}</div>`,
    onSave: async (el, close) => { await POST('/sifre', formValues(el)); close(); toast('Şifre değiştirildi.'); },
  });
}

// Ana menüde Esc ya da "Çıkış yap": oturum kapanır, giriş ekranı gelir
async function logout() {
  await POST('/cikis');
  status = null;
  location.hash = '#/giris';
}
// Giriş ekranında Esc ya da "Programı kapat"
function confirmQuit() {
  confirmBox('Çıkış yapılacaktır, emin misiniz?', async () => {
    await POST('/kapat');
    document.body.innerHTML = MASAUSTU
      ? '<div class="login-wrap"><div class="card"><h1>Program kapatılıyor…</h1><p>Yedek alındı.</p></div></div>'
      : '<div class="login-wrap"><div class="card"><h1>Program kapatıldı</h1><p>Yedek alındı. Bu sekmeyi kapatabilirsiniz. Tekrar açmak için masaüstündeki İzbelge Muhasebe simgesine tıklayın.</p></div></div>';
  }, 'Tamam');
}
function bindSessionLinks() {
  const on = (id, fn) => { const x = $(id); if (x) x.onclick = (e) => { e.preventDefault(); fn(); }; };
  on('#logout', logout);
  on('#mypw', passwordForm);
  on('#quit', confirmQuit);
}

const routes = [];
const route = (re, fn) => routes.push([re, fn]);

let renderSeq = 0;
async function router() {
  const h = (location.hash || '#/').slice(1) || '/';
  const my = ++renderSeq; // aynı anda iki sayfa çizimi başlarsa eskisinin hatası gösterilmez
  try {
    if (!status) status = await GET('/durum');
    if (!status.kurulu) return pageSetup();
    if (!status.kullanici && h !== '/giris') { location.hash = '#/giris'; return; }
    if (h === '/giris') return pageLogin();
    trackNav('#' + h);
    if (/^\/bordro(\/|\?|$)/.test(h) && !status.bordro_acik) return bordroYakinda(layout(''));
    for (const [re, fn] of routes) {
      const m = h.split('?')[0].match(re);
      if (m) {
        const params = Object.fromEntries(new URLSearchParams(h.split('?')[1] || ''));
        const main = layout('<div class="muted">Yükleniyor…</div>', { home: h.split('?')[0] === '/' });
        await fn(main, m, params);
        return;
      }
    }
    layout('<h1>Sayfa bulunamadı</h1>');
  } catch (e) {
    if (my !== renderSeq) return;
    console.error(e);
    if (status?.kullanici) layout(`<div class="error-box show">${esc(e.message)}</div>`);
  }
}
// Bordro bölümü kapalıyken menüden gelince görünen ekran; izbelge'nin verdiği deneme koduyla açılır
function bordroYakinda(main) {
  main.innerHTML = `<div class="card yakinda">${icon('bordro', 46)}<h1>Personel ve Bordro yakında</h1>
    ${status.bordro_neden && !status.bordro_kapali ? `<div class="warn-box">${esc(status.bordro_neden)}</div>` : '<p>Bu bölüm hazırlanıyor. Kullanıma açıldığında program güncellemesiyle kendiliğinden gelecek.</p>'}
    <a class="btn primary" href="#/">Ana menüye dön</a>
    ${isAdmin() ? `<p>${status.bordro_kapali ? '<button type="button" class="link" id="yenidenac">Deneme erişimini yeniden aç</button> · ' : ''}<button type="button" class="link" id="kodvar">Deneme kodum var</button></p>` : ''}</div>`;
  if (!isAdmin()) return;
  const ac = async (kod) => { Object.assign(status, await POST('/bordro-erisim', { kod })); toast('Personel ve Bordro bu bilgisayarda açıldı.'); router(); };
  if ($('#yenidenac')) $('#yenidenac').onclick = () => ac('').catch((e) => toast(e.message, true));
  $('#kodvar').onclick = async () => {
    const kod = (await GET('/lisans')).bilgisayar_kodu;
    modal({ title: 'Bordro deneme kodu', saveText: 'Aç', body: `${field('izbelge\'den gelen kod ya da mesajın tamamı', '<textarea name="kod" rows="5" autocomplete="off" spellcheck="false" autofocus></textarea>', 'wide')}
      <p class="muted">Bu bilgisayarın kodu: <b style="font-family:monospace">${esc(kod || 'okunamadı')}</b>. izbelge isterse bunu gönderin.</p>`,
      onSave: async (el, close) => { const v = $('[name=kod]', el).value; if (!v.trim()) throw new Error('Deneme kodunu yapıştırın.'); await ac(v); close(); } });
  };
}
window.addEventListener('hashchange', router);
// Program penceresinin açık olduğunu sunucuya bildirir; ikinci açılışta yeni sekme yerine bu pencere öne getirilir.
const beat = () => fetch('/api/nabiz', { method: 'POST' }).then((r) => r.json()).then(licenseChanged).catch(() => {});
beat();
setTimeout(beat, 3000); // açılıştaki lisans denetiminin sonucu
setInterval(beat, 20000);
// Lisans arka planda iptal edildiyse ya da yeniden geçerli olduysa şerit, sayfada yazılanlar bozulmadan yenilenir.
function licenseChanged(n) {
  if (!status?.kullanici || !('demo' in n)) return;
  const keys = ['demo', 'lisans_hatasi', 'lisans_uyarisi'];
  if (keys.every((k) => status[k] === n[k])) return;
  const wasDemo = status.demo;
  for (const k of keys) status[k] = n[k];
  $$('.demo-bar, .demo-badge').forEach((x) => { x.outerHTML = ''; });
  $('#page')?.insertAdjacentHTML('beforebegin', licenseBar());
  if (status.demo) $('.tb-firm')?.insertAdjacentHTML('beforeend', ' <span class="demo-badge">DEMO</span>');
  if (status.demo !== wasDemo) toast(status.demo ? 'Lisans geçerli değil, demo sınırları uygulanıyor.' : 'Lisans yeniden geçerli.', status.demo);
  if (location.hash === '#/hakkinda' && !$('#lkey')?.value) reload();
}
window.addEventListener('pagehide', () => navigator.sendBeacon('/api/nabiz?kapandi=1'));
window.addEventListener('pageshow', beat);
window.addEventListener('DOMContentLoaded', router);
const reload = () => router();

// ============================================================ Kurulum / Giriş
function pageSetup() {
  $('#app').innerHTML = `<div class="login-wrap"><div class="card">
    <img src="/img/izbelge-logo.png" alt="izbelge" class="login-logo">
    <h1>İzbelge Muhasebe'ye hoş geldiniz</h1>
    <p class="muted">Bilgileriniz yalnızca bu bilgisayarda saklanır, hiçbir sunucuya gönderilmez.</p>
    <div class="error-box"></div>
    <form id="f" class="grid">
      <div class="wide radio-row setup-choice">
        <label><input type="radio" name="mod" value="kendi" checked> <b>Kendi firmamla başla</b><br><span class="muted">Boş bir programla başlarsınız.</span></label>
        <label><input type="radio" name="mod" value="ornek"> <b>Örnek firmayla dene</b><br><span class="muted">Uydurma bir firma ve örnek kayıtlarla programı tanırsınız. Sonra Ayarlar'dan silebilirsiniz.</span></label>
      </div>
      <div class="wide grid" id="firmfields" style="padding:0">
      ${field('Firma unvanı *', inp('firma_unvan'), 'wide')}
      ${field('VKN / TCKN', inp('firma_vkn'))}
      ${field('Vergi dairesi', inp('firma_vergi_dairesi'))}
      ${field('Adres', inp('firma_adres'), 'wide')}
      ${field('İl', inp('firma_il'))}${field('İlçe', inp('firma_ilce'))}
      </div>
      ${field('Adınız soyadınız', inp('ad_soyad'), 'wide')}
      ${field('Kullanıcı adı *', inp('kullanici_adi', '', 'autocomplete="username"'))}
      ${field('Şifre * (en az 6 karakter)', inp('sifre', '', 'type="password" autocomplete="new-password"'))}
      <div class="wide"><button class="primary" type="submit">Kurulumu tamamla</button></div>
    </form>
    <p class="maker-line">İzbelge Muhasebe bir <b>izbelge Yazılım</b> ürünüdür · izbelgeyazilim.com · 0850 308 24 65</p></div></div>`;
  $$('[name=mod]').forEach((r) => (r.onchange = () => { $('#firmfields').style.display = $('[name=mod]:checked').value === 'ornek' ? 'none' : ''; }));
  $('#f').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const v = formValues($('#f'));
      if (v.mod === 'ornek') v.ornek_veri = true;
      await POST('/kurulum', v);
      status = null;
      location.hash = '#/';
      router();
    } catch (err) { $('.error-box').textContent = err.message; $('.error-box').classList.add('show'); }
  };
}

function pageLogin() {
  const feats = [
    ['cari', 'Cari, vade ve taksit takibi', 'Kredili alış-satış, peşinatlı ve taksitli işlemler'],
    ['cek', 'Çek ve kredi takibi', 'Alınan-verilen çekler, banka kredisi ödeme planı'],
    ['nakit', 'İleriye dönük nakit akışı', 'Nakdin yetmeyeceği ayı önceden görün'],
    ['fatura', 'e-Fatura ve e-Arşiv', 'Faturayı kesin, programdan gönderin'],
    ['bordro', 'Personel ve bordro', status?.bordro_acik ? 'Brüt-net, SGK ve vergi hesapları' : 'Yakında'],
  ];
  $('#app').innerHTML = `<div class="login-split">
    <section class="login-left"><div class="login-box">
      <img src="/img/izbelge-logo.png" alt="izbelge" class="login-logo">
      <h1>Hoş geldiniz${status?.demo ? ' <span class="demo-badge">DEMO</span>' : ''}</h1>
      <p class="muted" style="margin-top:-6px">${esc(status?.firma || 'İzbelge Muhasebe')}</p>
      <div class="error-box"></div>
      <form id="f">
        ${field('Kullanıcı adı', inp('kullanici_adi', '', 'autocomplete="username" autofocus'))}<br>
        ${field('Şifre', inp('sifre', '', 'type="password" autocomplete="current-password"'))}<br>
        <button class="primary" type="submit" style="width:100%;padding:10px">Giriş yap</button>
      </form>
      <p class="maker-line">İzbelge Muhasebe ${esc(status?.surum || '')} · izbelge Yazılım · izbelgeyazilim.com</p></div></section>
    <section class="login-right"><div class="lr-inner">
      <div class="lr-kicker">İzbelge Muhasebe</div>
      <h2>Ön muhasebeniz tek ekranda,<br>verileriniz kendi bilgisayarınızda.</h2>
      <svg class="lr-chart" viewBox="0 0 320 120" aria-hidden="true">
        <defs><linearGradient id="lrg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#1f5fbf" stop-opacity=".28"/><stop offset="1" stop-color="#1f5fbf" stop-opacity="0"/></linearGradient></defs>
        <path d="M0 95 C40 88 60 70 95 72 S150 40 185 46 S245 20 320 14 L320 120 L0 120 Z" fill="url(#lrg)"/>
        <path d="M0 95 C40 88 60 70 95 72 S150 40 185 46 S245 20 320 14" fill="none" stroke="#1f5fbf" stroke-width="2.5"/>
        ${[[95, 72], [185, 46], [262, 24]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="#fff" stroke="#1f5fbf" stroke-width="2"/>`).join('')}
      </svg>
      <ul class="lr-feats">${feats.map(([ic, t, d]) => `<li><span class="lr-ico">${icon(ic, 20)}</span><span><b>${esc(t)}</b><small>${esc(d)}</small></span></li>`).join('')}</ul>
      <div class="lr-foot">Sunucu gerekmez · Günlük otomatik yedek · İnternet yalnızca fatura, döviz kuru ve güncelleme için</div>
    </div></section></div>`;
  $('#f').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await POST('/giris', formValues($('#f')));
      status = null;
      location.hash = '#/';
    } catch (err) { $('.error-box').textContent = err.message; $('.error-box').classList.add('show'); }
  };
}

// ============================================================ Ana sayfa (modül kutucukları)
// Çizgi simgeler (24x24, stroke ile çizilir)
const ICONS = {
  cari: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.3c2.1.7 3.5 2.6 3.5 5.7"/>',
  satis: '<path d="M4 4h16v16H4z"/><path d="M8 15l3-3 2 2 4-5"/><path d="M14 9h3v3"/>',
  alis: '<path d="M3 5h2l2.2 10.2a1 1 0 0 0 1 .8h9.6a1 1 0 0 0 1-.8L21 8H6.2"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/>',
  irsaliye: '<path d="M2 6h12v10H2z"/><path d="M14 9h4l4 4v3h-8z"/><circle cx="6.5" cy="17.5" r="2"/><circle cx="17.5" cy="17.5" r="2"/>',
  teklif: '<path d="M5 3h10l4 4v14H5z"/><path d="M8.5 14.5l2.3 2.3 4.7-5"/><path d="M8.5 8h4"/>',
  iade: '<path d="M4 9h11a5 5 0 0 1 0 10H8"/><path d="M8 5L4 9l4 4"/>',
  stok: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5"/><path d="M12 12v9"/>',
  odeme: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/>',
  cek: '<rect x="2.5" y="5" width="19" height="14" rx="1.5"/><path d="M6 10h7M6 14h4"/><path d="M14 15.5c1.2-2 2.3-2 3-1s1.5 1 2.5-.5"/>',
  cekv: '<rect x="2.5" y="5" width="19" height="14" rx="1.5"/><path d="M6 10h7M6 14h4"/><path d="M15 12h5M18 9.5l2.5 2.5-2.5 2.5"/>',
  kredi: '<path d="M3 9.5L12 4l9 5.5"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8"/><path d="M3 20.5h18"/>',
  kasa: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="12" cy="12" r="3.5"/><path d="M12 8.5V10M12 14v1.5M7 20v1.5M17 20v1.5"/>',
  bordro: '<rect x="3.5" y="3" width="17" height="18" rx="2"/><circle cx="12" cy="9.5" r="2.7"/><path d="M7.5 17.5c.6-2.3 2.3-3.5 4.5-3.5s3.9 1.2 4.5 3.5"/>',
  vade: '<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/><path d="M12 12.5v3l2 1.3"/>',
  nakit: '<path d="M3 20.5h18"/><path d="M4.5 16l4.5-5 4 3 6.5-8"/><path d="M15.5 6h4v4"/>',
  fatura: '<path d="M6 2.5h9l4 4v15H6z"/><path d="M15 2.5v4h4"/><path d="M9 11h7M9 14.5h7M9 18h4"/>',
  gelen: '<path d="M6 2.5h9l4 4v15H6z"/><path d="M15 2.5v4h4"/><path d="M12.5 10v7M9.5 14l3 3 3-3"/>',
  rapor: '<path d="M4 3v17.5h17"/><path d="M8 16.5v-5M12.5 16.5V7M17 16.5v-7"/>',
  ozet: '<rect x="3" y="3" width="7.5" height="9" rx="1"/><rect x="13.5" y="3" width="7.5" height="5.5" rx="1"/><rect x="3" y="15" width="7.5" height="6" rx="1"/><rect x="13.5" y="11.5" width="7.5" height="9.5" rx="1"/>',
  ayar: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  lisans: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9.5M18 12v3.5M21 12v2.5"/>',
  kilavuz: '<path d="M3 5.5c3-1.5 6-1.5 9 .5 3-2 6-2 9-.5v14c-3-1.5-6-1.5-9 .5-3-2-6-2-9-.5z"/><path d="M12 6v14"/>',
  yedek: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 10"/><path d="M12 11.5v8M9 14.5l3-3 3 3"/>',
};
const icon = (k, size = 26) => `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[k] || ''}</svg>`;

// Üstteki simge menüsü: [başlık, satır, [[adres, simge, ad, açıklama, rozet]]]
const HOME_GROUPS = [
  ['Alış ve satış', 1, [
    ['#/cariler', 'cari', 'Cari Hesaplar', 'Müşteri, tedarikçi, ekstre'],
    ['#/belgeler/satis', 'satis', 'Satışlar', 'Peşin, vadeli, taksitli'],
    ['#/belgeler/alis', 'alis', 'Alışlar', 'Kredili alış ve taksit'],
    ['#/iadeler', 'iade', 'İadeler', 'Satıştan ve alıştan iade'],
    ['#/teklifler', 'teklif', 'Teklif ve Sipariş', 'Hazırla, yazdır, satışa çevir'],
    ['#/irsaliyeler', 'irsaliye', 'İrsaliyeler', 'Sevk, giriş ve e-İrsaliye'],
    ['#/stoklar', 'stok', 'Stok ve Hizmetler', 'Kartlar, miktar, maliyet'],
  ]],
  ['Para ve finans', 1, [
    ['#/odemeler', 'odeme', 'Tahsilat ve Ödeme', 'Kasa, banka, kart'],
    ['#/cekler/alinan', 'cek', 'Alınan Çek ve Senet', 'Portföy, ciro, tahsil'],
    ['#/cekler/verilen', 'cekv', 'Verilen Çek ve Senet', 'Ödeme takibi'],
    ['#/krediler', 'kredi', 'Banka Kredileri', 'Taksit planı ve ödeme'],
    ['#/hesaplar', 'kasa', 'Kasa ve Bankalar', 'Bakiye, masraf, virman'],
  ]],
  ['Takip ve raporlar', 2, [
    ['#/vadeler', 'vade', 'Vade Takibi', 'Gelen alacak ve borçlar', 'vade'],
    ['#/nakit', 'nakit', 'Nakit Akışı', 'İleriye dönük tahmin', 'nakit'],
    ['#/raporlar/kdv', 'rapor', 'Raporlar', 'KDV, kârlılık, envanter, kasa'],
    ['#/ozet', 'ozet', 'Genel Durum', 'Grafik ve özet tablolar'],
  ]],
  ['Fatura ve personel', 2, [
    ['#/faturalar', 'fatura', 'e-Fatura ve e-Arşiv', 'Kes, gönder, takip et'],
    ['#/gelen-faturalar', 'gelen', 'Gelen Faturalar', 'Excel ve XML ile alış'],
    ['#/bordro', 'bordro', 'Personel ve Bordro', 'Brüt-net, SGK, pusula', 'bordro'],
  ]],
  ['Program', 2, [
    ['#/ayarlar', 'yedek', 'Yedek ve Ayarlar', 'Firma, kullanıcı, yedek'],
    ['#/hakkinda', 'lisans', 'Lisans ve Güncelleme', 'Sürüm ve lisans'],
    ['https://izbelgeyazilim.com/kilavuz.html', 'kilavuz', 'Kullanım Kılavuzu', 'Anlatım ve videolar'],
  ]],
];

route(/^\/$/, async () => {
  const [due, ayar, cf, lowStock, accs] = await Promise.all([GET('/vadeler'), GET('/ayarlar'), GET('/nakit-akisi?period=ay'), GET('/stoklar?kritik=1'), accounts(true)]);
  const [repeats, open] = await Promise.all([GET('/tekrarlar'), GET('/irsaliyeler?direction=sevk&acik=1')]);
  const cnt = (f) => due.filter(f).length;
  const sum = (f) => due.filter(f).reduce((t, x) => t + x.amount, 0);
  const lateA = (x) => x.side === 'alacak' && x.urgency === 'gecikmis';
  const lateB = (x) => x.side === 'borc' && x.urgency === 'gecikmis';
  const todayF = (x) => x.urgency === 'bugun';
  const weekA = (x) => x.side === 'alacak' && ['bugun', 'hafta'].includes(x.urgency);
  const weekB = (x) => x.side === 'borc' && ['bugun', 'hafta'].includes(x.urgency);
  const cash = accBalance(accs);
  const lastBackup = ayar.son_yedek ? new Date(ayar.son_yedek) : null;

  // Bugünün uyarıları: programdaki kayıtlardan çıkar
  const notes = [];
  if (cf.first_shortage) notes.push(['bad', `Nakit en erken <b>${esc(cf.first_shortage.label)}</b> döneminde yetersiz kalıyor; açık ${tl(cf.first_shortage.gap, true)}.`, '#/nakit']);
  if (cnt(lateA)) notes.push(['bad', `<b>${cnt(lateA)}</b> alacağın vadesi geçti: ${tl(sum(lateA), true)}.`, '#/vadeler?taraf=alacak&donem=gecikmis']);
  if (cnt(lateB)) notes.push(['bad', `<b>${cnt(lateB)}</b> borcun vadesi geçti: ${tl(sum(lateB), true)}.`, '#/vadeler?taraf=borc&donem=gecikmis']);
  if (cnt(todayF)) notes.push(['warn', `Bugün vadesi gelen <b>${cnt(todayF)}</b> kayıt var: ${tl(sum(todayF), true)}.`, '#/vadeler?donem=bugun']);
  if (lowStock.length) notes.push(['warn', `<b>${lowStock.length}</b> stok kartı kritik seviyenin altında.`, '#/stoklar?kritik=1']);
  const dueRep = repeats.filter((x) => x.due).length, lateInv = open.filter((x) => x.invoice_late).length;
  for (const a of accs.filter((x) => x.pos?.due)) notes.push(['warn', `<b>${esc(a.name)}</b>: ${tl(a.pos.due, true)} bankaya geçmiş olmalı, işleyin.`, '#/hesaplar']);
  if (dueRep) notes.push(['warn', `<b>${dueRep}</b> tekrarlayan satış ya da alışın günü geldi.`, '#/tekrarlar']);
  if (lateInv) notes.push(['bad', `<b>${lateInv}</b> irsaliyenin faturası 7 günü geçti, kesilmedi.`, '#/irsaliyeler?yon=sevk&acik=1']);
  if (!lastBackup || Date.now() - lastBackup.getTime() > 7 * 86400000) notes.push(['warn', `Son yedek ${lastBackup ? fd(ayar.son_yedek.slice(0, 10)) + ' tarihinde alınmış' : 'hiç alınmamış'}.`, '#/ayarlar']);
  if (!notes.length) notes.push(['ok', `Her şey yolunda. Önümüzdeki ${cf.rows.length} ayda nakit yeterli görünüyor.`, '#/nakit']);

  const badge = {
    vade: cnt((x) => x.urgency === 'gecikmis') ? [cnt((x) => x.urgency === 'gecikmis') + ' gecikmiş', 'bad'] : cnt((x) => ['bugun', 'hafta'].includes(x.urgency)) ? [cnt((x) => ['bugun', 'hafta'].includes(x.urgency)) + ' bu hafta', 'warn'] : null,
    bordro: status?.bordro_acik ? null : ['Yakında', 'yakin'],
    nakit: cf.first_shortage ? ['Yetersiz', 'bad'] : ['Yeterli', 'ok'],
  };
  const user = status?.kullanici?.full_name || status?.kullanici?.username || '';
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';
  const dateStr = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const kpi = (label, value, cls, href) => `<a class="kpi" href="${href}"><span>${label}</span><b class="${cls}">${value}</b></a>`;

  const groups = HOME_GROUPS.map(([title, row, items]) => [title, row, items.filter(([href]) => isAdmin() || !/^#\/(bordro|ayarlar)/.test(href))]).filter(([, , items]) => items.length);
  const tile = ([href, ic, label, sub, b]) => {
    const bd = b && badge[b];
    return `<a class="rb" href="${href}" title="${esc(sub)}"${href.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${icon(ic, 22)}<span>${esc(label)}</span>${kisayolYazi(href)}${bd && bd[1] !== 'ok' ? `<i class="${bd[1]}">${esc(bd[0])}</i>` : ''}</a>`;
  };

  layout(`<div class="hub">
    <header class="hub-top">
      <div><b>${hello}${user ? ', ' + esc(user) : ''}</b><small>${esc(status?.firma || '')} · ${esc(dateStr)}</small></div>
      ${searchBox}
      <label>Çalışma yılı ${sel('calisma_yili', (() => { const n = new Date().getFullYear(); return [n - 3, n - 2, n - 1, n, n + 1].map((y) => [y, y]); })(), workYear(), 'id="calisma-yili" class="year-select"')}</label>
      <nav><a href="#" id="mypw">Şifre değiştir</a><a href="#" id="logout">Çıkış yap <kbd>Esc</kbd></a><a href="#" id="quit">Programı kapat</a></nav>
    </header>
    <nav class="ribbon">${[1, 2].map((r) => `<div class="rb-row">${groups.filter(([, row]) => row === r).map(([title, , items]) => `<section style="flex-grow:${items.length}"><h3>${esc(title)}</h3><div>${items.map(tile).join('')}</div></section>`).join('')}</div>`).join('')}</nav>
    <div class="hub-kpis">
      ${kpi('Kasa ve banka', tl(cash, true), '', '#/hesaplar')}
      ${kpi('Geciken alacak', tl(sum(lateA), true), sum(lateA) ? 'bad' : '', '#/vadeler?taraf=alacak&donem=gecikmis')}
      ${kpi('Geciken borç', tl(sum(lateB), true), sum(lateB) ? 'bad' : '', '#/vadeler?taraf=borc&donem=gecikmis')}
      ${kpi('7 günde tahsilat', tl(sum(weekA), true), '', '#/vadeler?taraf=alacak&donem=hafta')}
      ${kpi('7 günde ödeme', tl(sum(weekB), true), '', '#/vadeler?taraf=borc&donem=hafta')}
    </div>
    <div class="hub-body">
      <section class="hub-panel"><h3>Bugünün uyarıları</h3>
        <ul class="notes">${notes.map(([k, html, href]) => `<li class="${k}"><a href="${href}">${html}</a></li>`).join('')}</ul></section>
      <section class="hub-panel hub-chart"><h3>Önümüzdeki 12 ay nakit durumu <a href="#/nakit">Ayrıntı</a></h3>${cashChart(cf)}</section>
    </div>
    <footer class="hub-foot"><div class="hub-quick"><a href="#/belge/yeni/satis">+ Satış${kisayolYazi('#/belge/yeni/satis')}</a><a href="#/belge/yeni/alis">+ Alış${kisayolYazi('#/belge/yeni/alis')}</a><a href="#/odemeler">+ Tahsilat / Ödeme</a><a href="#/cariler">+ Cari</a></div>
      <a href="mailto:info@izbelgeyazilim.com?subject=${encodeURIComponent('İzbelge Muhasebe ' + (status?.surum || '') + ' - Hata / Görüş')}">Hata / görüş bildir</a><span>İzbelge Muhasebe ${esc(status?.surum || '')}</span></footer>
    </div>`, { home: true });
  $('#calisma-yili').onchange = (e) => { localStorage.setItem('calisma_yili', e.target.value); toast(`Listeler ve ekstreler ${e.target.value} yılına göre açılacak.`); };
  anaMenuOdak();
});

// ============================================================ Genel durum (eski ana sayfa)
route(/^\/ozet$/, async (main, m, q) => {
  const year = Number(q.yil) || workYear();
  const [accs, due, ayar, cf, ie, lowStock] = await Promise.all([accounts(true), GET('/vadeler'), GET('/ayarlar'), GET('/nakit-akisi?period=ay'), GET('/gelir-gider?yil=' + year), GET('/stoklar?kritik=1')]);
  const cash = accBalance(accs);
  const sum = (f) => due.filter(f).reduce((s, x) => s + x.amount, 0);
  const late = (side) => sum((x) => x.side === side && x.urgency === 'gecikmis');
  const week = (side) => sum((x) => x.side === side && ['bugun', 'hafta'].includes(x.urgency));
  const lastBackup = ayar.son_yedek ? new Date(ayar.son_yedek) : null;
  const backupOld = !lastBackup || Date.now() - lastBackup.getTime() > 7 * 86400000;
  const soon = due.filter((x) => x.urgency !== 'ileri').slice(0, 12);
  main.innerHTML = `<h1>Genel Durum</h1>
    ${backupOld ? `<div class="warn-box">Son yedek ${lastBackup ? fd(ayar.son_yedek.slice(0, 10)) + ' tarihinde alınmış' : 'hiç alınmamış'}. <a href="#/ayarlar">Ayarlar</a> ekranından yedek klasörünü kontrol edin.</div>` : ''}
    <div class="cards">
      <div class="stat"><div class="label">Kasa ve banka toplamı</div><div class="value ${balClass(cash)}">${tl(cash, true)}</div></div>
      <div class="stat"><div class="label">Vadesi geçmiş alacak</div><div class="value ${late('alacak') ? 'neg' : ''}">${tl(late('alacak'), true)}</div></div>
      <div class="stat"><div class="label">Vadesi geçmiş borç</div><div class="value ${late('borc') ? 'neg' : ''}">${tl(late('borc'), true)}</div></div>
      <div class="stat"><div class="label">7 gün içinde tahsil edilecek</div><div class="value">${tl(week('alacak'), true)}</div></div>
      <div class="stat"><div class="label">7 gün içinde ödenecek</div><div class="value">${tl(week('borc'), true)}</div></div>
    </div>
    ${shortageBox(cf)}
    ${lowStock.length ? `<div class="warn-box"><b>Kritik stok:</b> ${lowStock.slice(0, 6).map((p) => `<a href="#/stoklar/${p.id}">${esc(p.name)}</a> (${esc(qtyFmt(p.qty))} ${esc(p.unit)})`).join(', ')}${lowStock.length > 6 ? ` ve ${lowStock.length - 6} kart daha` : ''}. <a href="#/stoklar?kritik=1">Tümünü gör</a></div>` : ''}
    <h2>Önümüzdeki 12 ay nakit durumu <a class="btn small" href="#/nakit" style="font-size:12px;margin-left:8px">Ayrıntı</a></h2>
    ${cashChart(cf)}
    <h2>Gelir ve gider farkı
      <span style="font-weight:400;font-size:13px;margin-left:8px">${sel('yil', [0, 1, 2, 3].map((i) => new Date().getFullYear() - i).map((y) => [y, y]), year, 'id="yil" style="width:auto;padding:3px 6px"')}</span></h2>
    ${incomeTable(ie)}
    <p class="muted">Tutarlar KDV hariçtir ve belge tarihine göre (tahsil edilip edilmediğine bakılmadan) hesaplanır. Masraflar, kasa/banka ekranından girilen gider kayıtlarıdır.</p>
    <h2>Kasa ve bankalar</h2>
    ${table(['Hesap', 'Tür', { t: 'Bakiye', num: 1 }], accs.map((a) => `<tr><td><a href="#/hesap/${a.id}">${esc(a.name)}</a></td><td>${typeName(a.type)}</td><td class="num ${balClass(a.balance)}">${accMoney(a)}</td></tr>`))}
    <h2>Gecikenler ve bu hafta vadesi gelenler <a class="btn small" href="#/vadeler" style="font-size:12px;margin-left:8px">Tümü</a></h2>
    ${dueTable(soon)}`;
  bindDueActions(main);
  $('#yil').onchange = () => { location.hash = '#/ozet?yil=' + $('#yil').value; };
});

// ============================================================ Cariler
route(/^\/cariler$/, async (main, m, q) => {
  const [list, all] = await Promise.all([GET('/cariler?' + new URLSearchParams({ q: q.q || '', type: q.type || '', grup: q.grup || '' })), parties(true)]);
  const tot = (f) => list.filter(f).reduce((s, p) => s + p.balance, 0);
  main.innerHTML = `<h1>Cariler <span class="actions"><button id="imp">Excel'den al</button><button id="csv">Excel'e aktar</button><button class="primary" id="new">+ Yeni cari</button></span></h1>
    <div class="toolbar"><input id="q" placeholder="Ad, VKN veya telefonla ara" value="${esc(q.q || '')}" style="width:280px">
      ${sel('type', [['', 'Tümü'], ['musteri', 'Müşteriler'], ['tedarikci', 'Tedarikçiler']], q.type || '', 'id="type"')} ${groupFilter(all, q.grup)}</div>
    <div class="cards"><div class="stat"><div class="label">Toplam alacak (bize borçlu cariler)</div><div class="value pos">${tl(tot((p) => p.balance > 0), true)}</div></div>
      <div class="stat"><div class="label">Toplam borç (bizim borçlu olduğumuz)</div><div class="value neg">${tl(-tot((p) => p.balance < 0), true)}</div></div></div>
    ${table(['Unvan', 'Tür', 'VKN / TCKN', 'Telefon', { t: 'Bakiye', num: 1 }, ''], list.map((p) => `<tr>
      <td><a href="#/cari/${p.id}">${esc(p.name)}</a></td><td>${typeName(p.type)}</td><td>${esc(p.tax_no || '')}</td><td>${esc(p.phone || '')}</td>
      <td class="num ${balClass(p.balance)}">${tl(p.balance)} ${p.balance > 0 ? '<span class="muted">(A)</span>' : p.balance < 0 ? '<span class="muted">(B)</span>' : ''}${p.fx.map((x) => `<br><small class="muted">${curMoney(x.fx, x.currency)}</small>`).join('')}</td>
      <td class="num"><button class="small" data-edit="${p.id}">Düzenle</button></td></tr>`), { empty: 'Henüz cari yok. "Yeni cari" ile ekleyin.' })}
    <p class="muted">(A) cari bize borçlu, (B) biz cariye borçluyuz.</p>`;
  let timer;
  const go = () => { location.hash = '#/cariler?' + new URLSearchParams({ q: $('#q').value, type: $('#type').value, grup: $('#grup')?.value || '' }); };
  $('#q').oninput = () => { clearTimeout(timer); timer = setTimeout(go, 400); };
  $('#type').onchange = go;
  if ($('#grup')) $('#grup').onchange = go;
  $('#new').onclick = () => partyForm();
  $('#imp').onclick = () => importForm('cari');
  $$('[data-edit]').forEach((b) => (b.onclick = async () => partyForm(await GET('/cariler/' + b.dataset.edit))));
  $('#csv').onclick = () => exportExcel('Cariler', ['Unvan', 'Tür', 'Grup', 'VKN/TCKN', 'Vergi dairesi', 'Telefon', 'E-posta', 'Adres', 'Bakiye'],
    list.map((p) => [p.name, typeName(p.type), p.grp, p.tax_no, p.tax_office, p.phone, p.email, p.address, csvMoney(p.balance)]));
  if (q.q) { const el = $('#q'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
});

async function partyForm(p = {}, after) {
  const plist = await parties();
  const ob = p.opening_balance || 0;
  modal({
    title: p.id ? 'Cari düzenle' : 'Yeni cari',
    body: `<div class="grid">
      ${field('Tür', sel('type', [['musteri', 'Müşteri'], ['tedarikci', 'Tedarikçi'], ['ikisi', 'Müşteri ve tedarikçi']], p.type || 'musteri'))}
      ${field('Unvan / Ad Soyad *', inp('name', p.name), 'wide')}
      ${field('VKN (10 hane) / TCKN (11 hane)', inp('tax_no', p.tax_no, 'inputmode="numeric" maxlength="11"'))}
      ${field('Vergi dairesi', inp('tax_office', p.tax_office))}
      ${field('Adres', inp('address', p.address), 'wide')}
      ${field('İl', inp('city', p.city))}${field('İlçe', inp('district', p.district))}
      ${field('Telefon', inp('phone', p.phone))}${field('E-posta', inp('email', p.email, 'type="email"'))}
      ${field('Açılış bakiyesi', money('opening_amount', Math.abs(isFx(p.opening_currency) ? p.opening_fx : ob)))}
      ${field('Açılış para birimi', sel('opening_currency', CUR_OPTIONS, p.opening_currency || 'TRY'))}
      ${field('Açılış bakiyesi yönü', sel('opening_side', [['A', 'Cari bize borçlu (alacağımız)'], ['B', 'Biz cariye borçluyuz']], ob < 0 ? 'B' : 'A'))}
      ${rateField(isFx(p.opening_currency) ? p.opening_rate : 0, 'opening_rate')}
      ${groupField(plist, p.grp)}${field('Risk limiti (0: yok)', money('credit_limit', p.credit_limit || 0))}
      ${field('Not', `<textarea name="notes" rows="2">${esc(p.notes || '')}</textarea>`, 'wide')}</div>
      <p class="muted">Risk limiti girerseniz, satış yaparken müşterinin borcu bu tutarı aşacaksa ekranda uyarı görürsünüz.</p>`,
    onOpen: (el) => {
      const c = $('[name=opening_currency]', el);
      c.onchange = bindRate(el, { cur: () => c.value, date: () => (p.created_at || today()).slice(0, 10), saved: isFx(p.opening_currency), name: 'opening_rate' });
    },
    onSave: async (el, close) => {
      const v = formValues(el);
      v.opening_balance = v.opening_side === 'B' ? -v.opening_amount : v.opening_amount;
      const r = p.id ? await PUT('/cariler/' + p.id, v) : await POST('/cariler', v);
      invalidate();
      close();
      toast('Cari kaydedildi.');
      if (after) after(p.id || r.id); else reload();
    },
  });
}

// ============================================================ Personel ve bordro
const periodName = (p) => `${AYLAR[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;
const INCENTIVE_NAME = { diger: '2 puan (imalat dışı)', imalat: '5 puan (imalat)', yok: 'Teşvik yok' };
const paramWarn = (P) => (P.kaynak !== 'eski' ? '' : P.year < P.eski_yil ? `<div class="warn-box">${P.year} yılının oranları programda yok; ${P.eski_yil} değerleri kullanılıyor. Bu yılın bordrosunu hazırlayacaksanız önce <a href="#/bordro/parametreler?yil=${P.year}">Parametreler</a> sekmesinden o yılın değerlerini girin.</div>` : `<div class="warn-box">${P.year} yılının resmî oranları henüz gelmedi; ${P.eski_yil} değerleri kullanılıyor. Açıklanınca program internetten kendisi alır. Beklemek istemezseniz <a href="#/bordro/parametreler?yil=${P.year}">Parametreler</a> sekmesinden girebilirsiniz.</div>`);
const EKSIK_GUN = { '01': 'İstirahat (rapor)', '21': 'Diğer ücretsiz izin', '15': 'Devamsızlık', '06': 'Kısmi istihdam', '07': 'Puantaj kayıtları', '13': 'Diğer nedenler', '12': 'Birden fazla neden', '03': 'Disiplin cezası', '04': 'Gözaltına alınma', '05': 'Tutukluluk',
  '08': 'Grev', '09': 'Lokavt', '10': 'Genel hayatı etkileyen olaylar', '11': 'Doğal afet', '16': 'Fesih tarihinde çalışmamış', '18': 'Kısa çalışma ödeneği', '19': 'Ücretsiz doğum izni', '20': 'Ücretsiz yol izni', '23': 'Yarım çalışma', '24': 'Yarım çalışma ve diğer nedenler', '25': 'Diğer belge/kanun türlerinden gün tamamlama', '27': 'Kısa çalışma ödeneği ve diğer nedenler' };
const eksikGunler = () => Object.entries(EKSIK_GUN).sort(([x], [y]) => ({ '01': 0, 21: 1, 15: 2 }[x] ?? 9) - ({ '01': 0, 21: 1, 15: 2 }[y] ?? 9) || Number(x) - Number(y));
const ondalik = (v) => (v ? String(v).replace('.', ',') : '');

// Her ay kendiliğinden bordroya giren yardım ve kesintiler
function employeePayrollFields(b, kod, beyanname) {
  const tur = [['yok', 'Yok'], ['nakit', 'Nakit (maaşla)'], ['kart', 'Kart']];
  return `<h2>Bordro bilgileri</h2><div class="grid">
      ${field('Çalışan türü', sel('b_calisan', [['normal', 'Normal çalışan'], ['emekli', 'Emekli çalışan (SGDP)']], b.calisan || 'normal'))}
      ${field('Haftalık iş günü', sel('b_hafta_gun', [[5, '5 gün'], [6, '6 gün']], b.hafta_gun || 5))}</div>
    <details id="kismi" ${b.kismi && b.kismi !== 'yok' ? 'open' : ''}><summary><b>Kısmi süreli çalışma</b> (ayda 30 günden az)</summary><div class="grid">
      ${field('Çalışma şekli', sel('b_kismi', [['yok', 'Tam süreli'], ['gun', 'Kısmi süreli, ayda çalıştığı gün belli'], ['saat', 'Kısmi süreli, ayda çalıştığı saat belli']], b.kismi || 'yok'), 'wide')}
      ${field('Ayda çalıştığı gün', inp('b_kismi_gun', b.kismi_gun || '', 'inputmode="numeric"'))}${field('Ayda çalıştığı saat', inp('b_kismi_saat', ondalik(b.kismi_saat), 'inputmode="decimal"'))}
      ${field('Yukarıdaki ücret', sel('b_kismi_ucret', [['tam', 'Tam ayın karşılığı; çalıştığı kadarı ödenir'], ['toplam', 'Çalıştığı süre için ödenecek toplam']], b.kismi_ucret || 'tam'), 'wide')}
      <div class="field wide"><label>Haftada geldiği günler (biliniyorsa)</label><div class="ks-gunler">${[[1, 'Pt'], [2, 'Sa'], [3, 'Ça'], [4, 'Pe'], [5, 'Cu'], [6, 'Ct'], [0, 'Pz']].map(([g, ad]) => `<label><input type="checkbox" data-kgun="${g}" ${(b.kismi_gunler || []).includes(g) ? 'checked' : ''}> ${ad}</label>`).join('')}</div></div></div>
      <p class="muted">Saatte prim günü, saat 7,5'e bölünüp yukarı tamamlanarak bulunur. Eksik günler SGK'ya 06 (kısmi istihdam) koduyla bildirilir. Kısmi süreli iş sözleşmesi yazılı olmalıdır.</p></details>
    <details ${b.yemek_tur !== 'yok' && b.yemek_tur || b.yol_tur !== 'yok' && b.yol_tur || b.cocuk_tutar || b.aile_tutar ? 'open' : ''}><summary><b>Yardımlar</b> (yemek, yol, çocuk, aile)</summary><div class="grid">
      ${field('Yemek yardımı', sel('b_yemek_tur', tur, b.yemek_tur || 'yok'))}${field('Yemek, günlük tutar', money('b_yemek_gunluk', b.yemek_gunluk || 0))}
      ${field('Yol yardımı', sel('b_yol_tur', tur, b.yol_tur || 'yok'))}${field('Yol, günlük tutar', money('b_yol_gunluk', b.yol_gunluk || 0))}
      ${field('Çocuk yardımı (aylık toplam)', money('b_cocuk_tutar', b.cocuk_tutar || 0))}${field('0-6 yaş çocuk sayısı', inp('b_cocuk_kucuk', b.cocuk_kucuk || '', 'inputmode="numeric" placeholder="0"'))}
      ${field('6 yaşından büyük çocuk sayısı', inp('b_cocuk_buyuk', b.cocuk_buyuk || '', 'inputmode="numeric" placeholder="0"'))}${field('Aile yardımı (aylık)', money('b_aile_tutar', b.aile_tutar || 0))}
      <label class="wide"><input type="checkbox" name="b_es_calismiyor" style="width:auto" ${b.es_calismiyor ? 'checked' : ''}> Eşi çalışmıyor ve SGK'dan aylık almıyor</label></div>
      <p class="muted">Yemeği iş yerinde veriyorsanız ya da servis varsa "Yok" bırakın; bordroyu etkilemez. Kartlı yemek ve yolda tutarı KDV hariç yazın.</p></details>
    <details ${b.bes_oran || b.sendika || b.sigorta ? 'open' : ''}><summary><b>Kesintiler</b> (BES, sendika, sigorta)</summary><div class="grid">
      ${field('BES çalışan payı % (yoksa boş; yasal oran 3)', inp('b_bes_oran', ondalik(b.bes_oran), 'inputmode="decimal"'))}${field('Sendika aidatı (aylık)', money('b_sendika', b.sendika || 0))}
      ${field('Kendi ödediği sağlık/hayat sigortası primi (aylık)', money('b_sigorta', b.sigorta || 0), 'wide')}</div>
      <p class="muted">İcra ve nafaka dosyaları buraya yazılmaz; Bordro bölümündeki "İcra ve nafaka" ekranından girilir. Sigorta primi yalnızca vergi matrahından iner, maaştan kesilmez; hayat sigortasında primin yarısını yazın.</p></details>
    <details ${beyanname || b.meslek_kodu || b.kanun_no || b.cikis_nedeni || b.engelli_oran ? 'open' : ''}><summary><b>Beyanname bilgileri</b> (meslek kodu, çıkış nedeni)</summary><div class="grid">
      ${field('Meslek kodu (işe giriş bildirgesindeki)', inp('b_meslek_kodu', b.meslek_kodu || '', 'inputmode="decimal" placeholder="4110.05"'))}${field('İşten çıkış nedeni', sel('b_cikis_nedeni', [['', 'Çıkış yok'], ...Object.entries(kod.cikis_nedeni).map(([k, v]) => [k, `${k} - ${v}`])], b.cikis_nedeni || ''))}
      ${field('Prim teşviki kanun no', sel('b_kanun_no', [['', 'Kendiliğinden (05510 ya da 00000)'], ...Object.entries(kod.kanun_no).sort(([x], [y]) => Number(x) - Number(y)).map(([k, v]) => [k, `${k} - ${v}`])], b.kanun_no || ''))}${field('Engellilik oranı % (varsa)', inp('b_engelli_oran', b.engelli_oran || '', 'inputmode="numeric"'))}
</div>
      <p class="muted">Bu bilgiler muhtasar ve prim hizmet beyannamesi dosyası içindir; bordro tutarını değiştirmez.</p></details>
    <details ${b.devir_matrah || b.kidem_tarihi ? 'open' : ''}><summary><b>Programdan önceki dönem</b> (vergi matrahı, kıdem başlangıcı)</summary><div class="grid">
      ${field('Yıl içindeki önceki vergi matrahı', money('b_devir_matrah', b.devir_matrah || 0))}${field('Hangi yılın matrahı', inp('b_devir_yil', b.devir_yil || '', `inputmode="numeric" maxlength="4" placeholder="${today().slice(0, 4)}"`))}
      ${field('Kıdem başlangıcı (işe girişten farklıysa)', dateInp('b_kidem_tarihi', b.kidem_tarihi || ''))}</div>
      <p class="muted">Programa yıl ortasında başladıysanız, bu iş yerinde o yıl daha önce kesilen bordroların toplam gelir vergisi matrahını yazın. Vergi dilimi buna göre bulunur.</p></details>`;
}

let bordroKodlari;
// sonra: kaydedince ekranı yenilemek yerine çalışacak iş
async function employeeForm(e = {}, beyanname = false, sonra = reload) {
  bordroKodlari = bordroKodlari || await GET('/bordro-kodlari');
  const yerler = await isyerleriniGetir(), acik = yerler.filter((w) => !w.closed || w.closed >= today() || w.id === e.workplace_id);
  const b = e.bordro || {};
  modal({
    title: e.id ? 'Personeli düzenle' : 'Yeni personel', wide: true,
    body: `<div class="grid">
      ${field('Adı *', inp('ad', e.ad || ''))}
      ${field('Soyadı *', inp('soyad', e.soyad || ''))}
      ${e.soyad_tahmin ? '<div class="warn-box wide" style="margin:0">Bu kişinin adı eskiden tek kutuda yazılıydı, soyadını son kelime saydık. İki soyadlıysa kutuları düzeltip kaydedin.</div>' : ''}
      ${field('T.C. kimlik no', inp('tc_no', e.tc_no || '', 'inputmode="numeric" maxlength="11"'))}
      ${field('Cinsiyeti', sel('b_cinsiyet', [['', 'Seçilmedi'], ['K', 'Kadın'], ['E', 'Erkek']], b.cinsiyet || ''))}
      ${yerler.length > 1 ? field('İş yeri', sel('workplace_id', acik.map((w) => [w.id, w.name]), e.workplace_id || yerler[0].id), 'wide') : ''}
      ${field('Görevi', inp('title', e.title || ''))}
      ${field('Bölümü', inp('b_departman', b.departman || ''))}
      ${field('Sicil no', inp('b_sicil_no', b.sicil_no || ''))}
      ${field('Hafta tatili günü', sel('b_tatil_gunu', [[0, 'Pazar'], [1, 'Pazartesi'], [2, 'Salı'], [3, 'Çarşamba'], [4, 'Perşembe'], [5, 'Cuma'], [6, 'Cumartesi']], b.tatil_gunu || 0))}
      ${field('İşe giriş tarihi *', dateInp('start_date', e.start_date || today()))}
      ${field('İşten çıkış tarihi', dateInp('end_date', e.end_date || ''))}
      ${field('Ücret türü', sel('wage_type', [['brut', 'Brüt ücret'], ['net', 'Net ücret (eline geçecek)']], e.wage_type || 'brut'))}
      ${field('Aylık ücret *', money('wage', e.wage || 0))}
      <label class="wide"><input type="checkbox" name="b_asgari_ucretli" style="width:auto" ${b.asgari_ucretli ? 'checked' : ''}> Asgari ücretle çalışıyor (asgari ücret değişince ücreti kendiliğinden değişir)</label>
      <label class="wide"><input type="checkbox" name="b_gunluk" style="width:auto" ${b.gunluk ? 'checked' : ''}> Günlük ücretle çalışıyor (yukarıya günlük ücretin 30 katını yazın; ödeme çalıştığı gün kadar olur)</label>
      <label class="wide"><input type="checkbox" name="b_istisna_yok" style="width:auto" ${b.istisna_yok ? 'checked' : ''}> Asgari ücret vergi istisnası başka işverende uygulanıyor (birden çok işte çalışıyor, buradaki ücreti daha düşük)</label>
      ${field('Engellilik', sel('disability', [[0, 'Yok'], [1, '1. derece (%80 ve üstü)'], [2, '2. derece (%60-79)'], [3, '3. derece (%40-59)']], e.disability || 0))}
      ${field('SGK teşviki (5510)', sel('incentive', [['diger', INCENTIVE_NAME.diger], ['imalat', INCENTIVE_NAME.imalat], ['yok', INCENTIVE_NAME.yok]], e.incentive || 'diger'))}
      ${field('Banka', inp('b_banka', b.banka || ''))}${field('IBAN', inp('iban', e.iban || ''))}
      ${field('Telefon', inp('phone', e.phone || ''))}
      ${field('Not', inp('notes', e.notes || ''))}</div>
      ${employeePayrollFields(b, bordroKodlari, beyanname)}
      <p class="muted">Net ücret seçerseniz program her ay brütü, kümülatif vergi matrahına göre kendisi bulur. SGK teşviki, borcu olmayan ve şartları sağlayan işverenler için uygulanır; emin değilseniz "Teşvik yok" seçin.</p>`,
    onOpen: (el) => {
      const kutu = $('[name=b_asgari_ucretli]', el), ayar = () => ['wage', 'wage_type'].forEach((n) => { $(`[name=${n}]`, el).disabled = kutu.checked; });
      kutu.onchange = ayar; ayar();
      const kismi = $('[name=b_kismi]', el), goster = () => { for (const [n, v] of [['b_kismi_gun', kismi.value === 'gun'], ['b_kismi_saat', kismi.value === 'saat'], ['b_kismi_ucret', kismi.value !== 'yok']]) $(`[name=${n}]`, el).closest('.field').hidden = !v; $('.ks-gunler', el).closest('.field').hidden = kismi.value === 'yok'; };
      kismi.onchange = goster; goster();
    },
    onSave: async (el, close) => {
      const v = formValues(el);
      v.bordro = {};
      for (const k of Object.keys(v)) if (k.startsWith('b_')) { v.bordro[k.slice(2)] = v[k]; delete v[k]; }
      v.bordro.kismi_gunler = $$('[data-kgun]:checked', el).map((x) => Number(x.dataset.kgun));
      v.bordro.bes_once = !!b.bes_once; // İcra ve nafaka ekranında seçilir
      if (v.bordro.cikis_nedeni === '16' && v.end_date && yerler.length > 1) throw new Error('Personel sizin öteki iş yerinize geçiyorsa çıkış tarihini boş bırakın ve personel listesindeki "Nakil" düğmesini kullanın; kıdemi ve vergi matrahı kesilmez.');
      if (e.id) await PUT('/personel/' + e.id, v); else await POST('/personel', v);
      close(); toast('Personel kaydedildi.'); await sonra();
    },
  });
}

// Personel listesi: seçilen iş yeri ve ay; nakil olan kişi her iş yerinde kendi giriş ve çıkışıyla ayrı satırdır
const personelSec = { liste: 'ay' };
route(/^\/bordro\/personel$/, async (main) => {
  const [hepsi, yerler] = await Promise.all([GET('/personel'), isyerleriniGetir()]);
  const ay = seciliAy(), cubuk = bordroCubuk(yerler), coklu = yerler.length > 1, yer = new Map(yerler.map((w) => [w.id, w.name]));
  const S = hepsi.flatMap(personelSatirlari).filter((s) => !bordroSec.isyeri || s.yer === bordroSec.isyeri);
  const L = { ay: ['Ayda çalışanlar', S.filter((s) => ayindaCalisan(s, ay))], cikan: ['Ayda çıkanlar', S.filter((s) => ayindaCikan(s, ay))], hepsi: ['Bütün kayıtlar', S] };
  const list = L[personelSec.liste][1];
  main.innerHTML = `<h1>Personel ve Bordro</h1>${bordroTabs('#/bordro/personel')}${cubuk}
    <div class="toolbar bm-islem"><span class="bm-sekme" role="group" aria-label="Liste">${Object.entries(L).map(([k, [ad, l]]) => `<button type="button" data-liste="${k}" aria-pressed="${personelSec.liste === k}">${ad} <b>${l.length}</b></button>`).join('')}</span>
      <span class="bm-son"><button id="aktar">Başka programdan aktar</button><button id="csv">Excel'e aktar</button><button class="primary" id="new">+ Yeni personel</button></span></div>
    ${table(['Adı', 'Soyadı', ...(coklu ? ['İş yeri'] : []), 'Görevi', 'T.C. no', 'Giriş', 'Çıkış', { t: 'Ücret', num: 1 }, ''], list.map((s) => { const e = s.e; return `<tr class="${s.cikis && s.cikis < today() ? 'bm-ayrilan' : ''}">
      <td><b>${esc(e.ad)}</b></td><td><b>${esc(e.soyad)}</b>${e.soyad_tahmin ? ' <span class="badge ekranda" title="Kartı açıp ad ve soyadı kontrol edin">Kontrol edin</span>' : ''}${e.disability ? ` <span class="badge">Engelli ${e.disability}. derece</span>` : ''}${e.bordro.calisan === 'emekli' ? ' <span class="badge">Emekli</span>' : ''}${e.bordro.kismi !== 'yok' ? ' <span class="badge">Kısmi süreli</span>' : ''}</td>${coklu ? `<td>${esc(yer.get(s.yer) || '')}</td>` : ''}<td>${esc(e.title || '')}</td><td>${esc(e.tc_no || '')}</td>
      <td>${fd(s.giris)}${s.nakilGiris ? ' <span class="badge verildi">Nakil</span>' : ''}</td><td>${s.cikis ? fd(s.cikis) : ''}${s.nakilCikis ? ' <span class="badge verildi">Nakil</span>' : ''}</td><td class="num">${e.bordro.asgari_ucretli ? 'Asgari ücret' : `${tl(e.wage)} <span class="muted">${e.wage_type === 'net' ? 'net' : 'brüt'}</span>`}</td>
      <td class="num" style="white-space:nowrap"><button class="small" data-edit="${e.id}">Kartı aç</button>${s.sonuncu ? `${coklu && !e.end_date ? ` <button class="small" data-nakil="${e.id}">Nakil</button>` : ''} <button class="small danger" data-del="${e.id}">Sil</button>` : ''}</td></tr>`; }),
      { empty: hepsi.length ? `${bordroSec.isyeri ? `${yer.get(bordroSec.isyeri)} iş yerinde ` : ''}${periodName(ay)} için bu listede kimse yok.` : 'Henüz personel yok. "+ Yeni personel" ile ekleyin ya da "Başka programdan aktar" ile listenizi alın.' })}
    <p class="muted">İşten ayrılan personelin kaydını silmeyin, kartına çıkış tarihini girin; geçmiş bordroları korunur.${coklu ? ' Bir iş yerinden ötekine geçen personel için <b>Nakil</b> düğmesini kullanın: eski iş yerinde çıkışıyla, yenisinde girişiyle görünür.' : ''}</p>`;
  bordroCubukBagla(main);
  $$('[data-liste]', main).forEach((b) => (b.onclick = () => { personelSec.liste = b.dataset.liste; reload(); }));
  $('#new').onclick = () => employeeForm(bordroSec.isyeri ? { workplace_id: bordroSec.isyeri } : {});
  $('#aktar').onclick = () => personelAktar(yerler);
  $('#csv').onclick = () => personelExcel([...new Set(list.map((s) => s.e))], yerler);
  const bul = (id) => hepsi.find((e) => String(e.id) === id);
  $$('[data-nakil]', main).forEach((b) => (b.onclick = () => nakilForm(bul(b.dataset.nakil), yerler)));
  $$('[data-edit]', main).forEach((b) => (b.onclick = () => employeeForm(bul(b.dataset.edit))));
  $$('[data-del]', main).forEach((b) => (b.onclick = () => confirmBox('Bu personel silinsin mi?', async () => { await DEL('/personel/' + b.dataset.del); reload(); })));
});

route(/^\/bordro\/avanslar$/, async (main) => {
  const [list, emps, accs] = await Promise.all([GET('/personel-avans'), GET('/personel?aktif=1'), accounts(true)]);
  main.innerHTML = `<h1>Personel ve Bordro <span class="actions"><button class="primary" id="new">+ Avans ver</button></span></h1>${bordroTabs('#/bordro/avanslar')}
    ${table(['Tarih', 'Personel', 'Açıklama', 'Ödenen hesap', { t: 'Tutar', num: 1 }, 'Durum', ''], list.map((a) => `<tr><td>${fd(a.date)}</td><td>${esc(a.name)}</td><td>${esc((a.description || '').slice(a.name.length).replace(/^ – /, ''))}</td><td>${esc(a.account_name)}</td><td class="num">${tl(a.amount)}</td>
      <td>${a.payroll_id ? `<a class="badge ok" href="#/bordro/${a.payroll_id}">${periodName(a.period)} bordrosundan düşüldü</a>` : '<span class="badge ileri">Bordrodan düşülecek</span>'}</td><td class="num">${a.payroll_id ? '' : `<button class="small danger" data-del="${a.id}">Sil</button>`}</td></tr>`), { empty: 'Avans kaydı yok.' })}
    <p class="muted">Avans verilince para kasadan ya da bankadan çıkar. Bordro onaylanırken maaş gününe kadar verilmiş avanslar net maaştan düşülür. Net maaşı aşan avans sonraki aya kalır.</p>`;
  $('#new').onclick = () => (emps.length ? modal({
    title: 'Personel avansı',
    body: `<div class="grid">${field('Personel *', sel('employee_id', emps.map((e) => [e.id, e.name]), emps[0].id))}${field('Tarih', dateInp('date'))}${field('Tutar *', money('amount'))}
      ${field('Ödenen hesap', sel('account_id', accountOptions(accs), accs.find((a) => a.type === 'banka' && !a.pos)?.id || accs[0]?.id))}${field('Açıklama', inp('description'), 'wide')}</div>`,
    onSave: async (el, close) => { await POST('/personel-avans', formValues(el)); invalidate(); close(); toast('Avans kaydedildi.'); reload(); },
  }) : toast('Önce Personel sekmesinden personel ekleyin.', true));
  $$('[data-del]').forEach((b) => (b.onclick = () => confirmBox('Bu avans silinsin mi? Para hareketi de silinir.', async () => { await DEL('/personel-avans/' + b.dataset.del); invalidate(); reload(); })));
});

route(/^\/bordro\/(\d+)\/beyanname$/, async (main, m, q) => {
  const neden = q.neden || '', kim = q.isyeri ? '&isyeri=' + q.isyeri : '';
  let d = await GET(`/bordrolar/${m[1]}/beyanname?neden=${neden || 'A'}${kim}`);
  const gec = today() > d.son_gun;
  if (!neden && gec) d = await GET(`/bordrolar/${m[1]}/beyanname?neden=B${kim}`);
  const secili = neden || (gec ? 'B' : 'A');
  const emps = await GET('/personel');
  const O = d.ozet, G = [['Asgari ücretli', '011', O.asgari], ['Diğer ücretli', '012', O.diger]].filter(([, , g]) => g.kisi);
  const sorun = (list) => list.map((h) => `<li>${h.ad ? `<b>${esc(h.ad)}:</b> ` : ''}${esc(h.mesaj)}${h.isyeri_id ? ` <button class="small" data-yer="${h.isyeri_id}">İş yerini aç</button>` : ''}${h.id ? ` <button class="small" data-kart="${h.id}">Kartı aç</button>` : ''}</li>`).join('');
  const K = [0, 1, 2, 9, 10, 11, 12, 14, 15, 16, 18, 20, 21, 22, 23, 29, 31, 32, 33, 34, 35], sayi = new Set([12, 14, 15, 21, 29, 31, 32, 33, 34, 35]);
  main.innerHTML = `<h1>${periodName(d.period)} muhtasar ve prim hizmet beyannamesi <span class="actions"><a class="btn" href="#/bordro/${d.id}">Bordroya dön</a>${d.dosya ? '<button class="primary" id="indir">Sigortalı dosyasını indir</button>' : ''}</span></h1>
    ${d.onayli ? '' : `<div class="warn-box">Bordro taslak. Dosya, bordro onaylanınca hazırlanır. <a href="#/bordro/${d.id}">Bordroyu aç</a></div>`}
    ${d.hatalar.length ? `<div class="warn-box"><b>Dosya için tamamlanması gerekenler</b><ul>${sorun(d.hatalar)}</ul></div>` : ''}
    ${d.uyarilar.length ? `<div class="info"><b>Kontrol edin</b><ul>${sorun(d.uyarilar)}</ul></div>` : ''}
    <div class="card"><div class="grid">${d.beyannameler.length > 1 ? field('Kimin beyannamesi', sel('kim', d.beyannameler.map((b) => [b.id, b.isyerleri.map((w) => w.name).join(' + ')]), d.secili), 'wide') : ''}
      ${field('Beyanname', sel('neden', [['A', 'Yasal süresinde veriliyor'], ['B', 'Yasal süresi geçti']], secili))}</div>
      <div class="toolbar" style="margin:8px 0 0"><span class="muted">Son gün: ${fd(d.son_gun)} (tatile rastlarsa ya da uzatılırsa değişir)</span></div>
      <p style="margin:8px 0 0">${d.isyerleri.map((w) => `<b>${esc(w.name)}</b> ${w.sgk_no ? 'SGK no ' + esc(sgkNoYaz(w.sgk_no)) : 'SGK numarası girilmedi'} <button class="small" data-yer="${w.id}">Düzenle</button>`).join('<br>')}</p>
      ${d.isyerleri.length > 1 ? '<p class="muted" style="margin:6px 0 0">Bu iş yerleri aynı beyannamededir; dosyada her çalışanın satırında kendi iş yerinin SGK numarası yazar. Şube muhtasarını kendi vergi dairesine ayrı veriyorsa iş yeri kaydında bunu işaretleyin.</p>' : ''}</div>
    <h2>1. Sigortalı dosyasını BDP'ye almak</h2>
    <p><b>Bu programda (İzbelge)</b></p>
    <ol><li>Sayfanın üstündeki <b>Sigortalı dosyasını indir</b> düğmesine basın. Dosya bilgisayarınıza iner.</li></ol>
    <p><b>GİB'in programında (BDP, Beyanname Düzenleme Programı)</b></p>
    <ol start="2"><li>BDP'yi açın. <b>Dosya</b> menüsünden <b>Yeni</b>'yi seçin, listeden <b>MUHSGK</b> (Muhtasar ve Prim Hizmet Beyannamesi - 1003A) satırını açın.</li>
      <li><b>Genel Bilgiler</b> sayfasında dönemi seçin.</li>
      <li><b>SGK Bildirimleri</b> sayfasına geçin. Tablonun sağ kenarında alt alta beş küçük düğme vardır. Üçüncüsüne, <b>Excel'den Veri Al</b>'a basın ve indirdiğiniz dosyayı seçin.</li>
      <li>Satırlar tabloya eklenir. Aynı dosyayı ikinci kez almayın, satırlar iki kez yazılır.</li></ol>
    <p class="muted">Aşağıdaki tablo dosyanın içindekileri gösterir; BDP'ye gelen satırlarla karşılaştırabilirsiniz.</p>
    ${table(K.map((i) => ({ t: d.sutunlar[i], num: sayi.has(i) ? 1 : 0 })), d.satirlar.map((s) => `<tr>${K.map((i) => `<td class="${sayi.has(i) ? 'num' : ''}">${esc(s[i])}</td>`).join('')}</tr>`))}
    <h2>2. BDP'de Vergiye Tabi İşlemler sayfası</h2>
    <p class="muted">Bu tutarları BDP'deki beyannameye elle yazın. Kira ve serbest meslek stopajı, kıdem ve ihbar ödemesi burada yoktur; varsa siz eklersiniz.</p>
    ${table(['Tür kodu', 'Ödeme', { t: 'Gayrisafi tutar', num: 1 }, { t: 'Vergi kesintisi', num: 1 }], [
      ...G.map(([ad, kod, g]) => `<tr><td>${kod}</td><td>${ad}</td><td class="num">${tl(g.gayrisafi)}</td><td class="num">${tl(g.gv)}</td></tr>`),
      ...(O.damga ? [`<tr><td>302</td><td>Ücretlerin damga vergisi</td><td class="num">${tl(O.damga_matrah)}</td><td class="num">${tl(O.damga)}</td></tr>`] : [])])}
    ${O.damga ? `<p>Aynı sayfadaki <b>Tevkifata İlişkin Damga Vergisi</b>: <b>${tl(O.damga)}</b></p>` : ''}
    ${O.istisna_yardim ? `<p class="muted">Gayrisafi tutara vergiden istisna yemek, yol ve çocuk yardımı (${tl(O.istisna_yardim)}) eklenmedi.</p>` : ''}
    <h2>3. BDP'de Vergi Bildirimi sayfası, 1. ay satırları</h2>
    ${table(['Çalışan', { t: 'Toplam çalışan', num: 1 }, { t: 'GV matrahı', num: 1 }, { t: 'Asgari ücret istisna GV', num: 1 }, { t: 'GV kesintisi', num: 1 }, { t: 'Asgari ücret istisna DV', num: 1 }, { t: 'DV kesintisi', num: 1 }],
      G.map(([ad, , g]) => `<tr><td>${ad}</td><td class="num">${g.kisi}</td><td class="num">${tl(g.matrah)}</td><td class="num">${tl(g.gv_istisna)}</td><td class="num">${tl(g.gv)}</td><td class="num">${tl(g.dv_istisna)}</td><td class="num">${tl(g.dv)}</td></tr>`))}
    <p class="muted">Aylık brüt ücreti asgari ücreti geçmeyenler, fazla mesai alsalar da "asgari ücretli" sayılır. Program ilk beyanname için "Asıl" satır hazırlar; düzeltme beyannamesinde "Ek" ve "İptal" satırlarını BDP'de siz girersiniz. Beyannameyi göndermeden önce BDP'deki tutarları kontrol edin.</p>`;
  const git = () => { location.hash = `#/bordro/${d.id}/beyanname?neden=${$('[name=neden]', main).value}&isyeri=${$('[name=kim]', main)?.value ?? d.secili}`; };
  $('[name=neden]', main).onchange = git;
  if ($('[name=kim]', main)) $('[name=kim]', main).onchange = git;
  $$('[data-yer]', main).forEach((x) => (x.onclick = async () => { const w = (await isyerleriniGetir()).find((y) => String(y.id) === x.dataset.yer); if (w) workplaceForm(w); }));
  $$('[data-kart]').forEach((x) => (x.onclick = () => employeeForm(emps.find((e) => String(e.id) === x.dataset.kart), true)));
  if (d.dosya) $('#indir').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(d.dosya), (c) => c.charCodeAt(0))], { type: 'text/plain' }));
    a.download = d.dosya_adi; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
});

route(/^\/bordro\/hesapla$/, async (main) => {
  const y = new Date().getFullYear();
  main.innerHTML = `<h1>Personel ve Bordro</h1>${bordroTabs('#/bordro/hesapla')}
    <div class="card"><div class="grid" id="hf">
      ${field('Ücret türü', sel('wage_type', [['brut', 'Brütten nete'], ['net', 'Netten brüte']], 'brut'))}
      ${field('Aylık ücret', money('wage', 5000000))}
      ${field('Yıl', inp('yil', String(y), 'type="number" min="2026" max="2100"'))}
      ${field('Ay', sel('ay', AYLAR.map((a, i) => [i + 1, a]), 1))}
      ${field('Çalışan türü', sel('calisan', [['normal', 'Normal çalışan'], ['emekli', 'Emekli çalışan (SGDP)']], 'normal'))}
      ${field('Engellilik', sel('disability', [[0, 'Yok'], [1, '1. derece'], [2, '2. derece'], [3, '3. derece']], 0))}
      ${field('SGK teşviki', sel('incentive', [['diger', INCENTIVE_NAME.diger], ['imalat', INCENTIVE_NAME.imalat], ['yok', INCENTIVE_NAME.yok]], 'diger'))}
      ${field('Yıl başından bu yana GV matrahı (önceki aylar)', money('kum', 0), 'wide')}
      <div class="wide"><button class="primary" id="calc">Hesapla</button></div></div></div>
    <div id="res"></div>`;
  $('#calc').onclick = async () => {
    try {
      const r = await POST('/bordro-hesapla', formValues($('#hf')));
      const row = (k, v, b2) => `<tr><td>${b2 ? '<b>' + k + '</b>' : k}</td><td class="num">${b2 ? '<b>' + tl(v, true) + '</b>' : tl(v)}</td></tr>`;
      $('#res').innerHTML = `<div class="grid2"><div class="card"><h2 style="margin-top:0">Çalışan</h2><table>${row('Brüt ücret', r.brut, 1)}${row('SGK işçi payı', r.sgk_isci)}${row('İşsizlik işçi payı', r.issizlik_isci)}
        ${row('Gelir vergisi matrahı', r.gv_matrah)}${row('Hesaplanan gelir vergisi', r.gv_hesap)}${row('Asgari ücret istisnası', r.gv_istisna)}${row('Gelir vergisi', r.gv)}${row('Damga vergisi', r.dv)}${row('Net ücret', r.net, 1)}</table></div>
        <div class="card"><h2 style="margin-top:0">İşveren</h2><table>${row('Brüt ücret', r.brut)}${row('SGK işveren payı', r.sgk_isveren)}${row('İşsizlik işveren payı', r.issizlik_isveren)}${row('Teşvik indirimi', -r.tesvik)}
        ${row('İşverene toplam maliyet', r.isveren_maliyet, 1)}${row('SGK\'ya ödenecek', r.sgk_odenecek)}${row('Vergi dairesine ödenecek', r.vergi_odenecek)}</table></div></div>`;
    } catch (e) { toast(e.message, true); }
  };
  $('#calc').click();
});

route(/^\/bordro\/tazminat$/, async (main, m, q) => {
  bordroKodlari = bordroKodlari || await GET('/bordro-kodlari');
  const [emps, yerler, firma] = await Promise.all([GET('/personel'), isyerleriniGetir(), GET('/ayarlar')]);
  // Yalnız seçilen ay işten çıkanlar; nakil işten çıkış sayılmaz (iş sözleşmesi sürer)
  const ay = seciliAy(), cubuk = bordroCubuk(yerler), yer = new Map(yerler.map((w) => [w.id, w.name]));
  const cikan = emps.filter((e) => e.end_date && e.end_date.slice(0, 7) === ay && e.bordro.cikis_nedeni !== '16' && (!bordroSec.isyeri || e.workplace_id === bordroSec.isyeri));
  const secili = cikan.some((e) => String(e.id) === q.personel) ? q.personel : '';
  main.innerHTML = `<h1>Personel ve Bordro</h1>${bordroTabs('#/bordro/tazminat')}${cubuk}
    <h2>${periodName(ay)} ayında işten çıkanlar</h2>
    ${table(['Ad soyad', 'İş yeri', 'Giriş', 'Çıkış', 'Çıkış nedeni', ''], cikan.map((e) => `<tr class="${String(e.id) === secili ? 'bm-secili' : ''}"><td><b>${esc(e.name)}</b></td><td>${esc(yer.get(e.workplace_id) || '')}</td><td>${fd(e.bordro.kidem_tarihi || e.start_date)}</td><td>${fd(e.end_date)}</td><td>${e.bordro.cikis_nedeni ? esc(`${e.bordro.cikis_nedeni} - ${bordroKodlari.cikis_nedeni[e.bordro.cikis_nedeni] || ''}`) : '<span class="badge ekranda">Kartta seçilmemiş</span>'}</td>
      <td class="num"><button class="small primary" data-hesap="${e.id}">Hesapla</button></td></tr>`), { empty: 'Bu ay işten çıkan yok. Çıkış tarihi personelin kartına girilince burada görünür; nakiller işten çıkış sayılmaz.' })}
    <p><button id="elle">${secili ? 'Elle hesap yap' : 'Listede olmayan biri için elle hesap yap'}</button></p>
    <div class="card" id="tkart" ${secili ? '' : 'hidden'}><div class="grid" id="tf">
      <input type="hidden" name="employee_id" value="${secili}"><b class="wide" id="tad">${esc(cikan.find((e) => String(e.id) === secili)?.name || 'Elle hesap')}</b>
      ${field('İşe giriş tarihi *', dateInp('giris', ''))}${field('İşten çıkış tarihi *', dateInp('cikis'))}
      ${field('Son aylık brüt ücret *', money('ucret'))}${field('Yan hakların aylık brüt tutarı (yemek, yol, ikramiye payı)', money('yan_haklar'))}
      ${field('Kullanılmamış yıllık izin (gün)', inp('izin_gun', '', 'inputmode="decimal"'))}${field('Yıl başından çıkışa kadar GV matrahı', money('onceki_matrah'))}
      ${field('Çıkış ayında kullanılmayan GV istisnası', money('kalan_gv_istisna'))}${field('Çıkış ayında kullanılmayan DV istisnası', money('kalan_dv_istisna'))}
      <label><input type="checkbox" name="kidem" style="width:auto" checked> Kıdem tazminatı hesapla</label><label><input type="checkbox" name="ihbar" style="width:auto" checked> İhbar tazminatı hesapla</label>
      <div class="wide"><button class="primary" id="calc">Hesapla</button> <span class="muted" id="tn"></span></div></div></div><div id="res"></div>
    <p class="muted">Kıdeme hak kazanılıp kazanılmadığı çıkış nedenine göre değişir; program yalnızca tutarı hesaplar. Bu ekran kayıt oluşturmaz. Kullanılmamış izin ücreti SGK primine ve vergiye tabidir: brüt tutarı son ayın bordrosunda ek ödemeye yazın.</p>`;
  const f = $('#tf'), el = (n) => $(`[name="${n}"]`, f);
  const fill = async () => {
    const id = el('employee_id').value;
    if (!id) { $('#tn').textContent = ''; return; }
    try {
      const d = await GET(`/bordro-tazminat/${id}?cikis=${el('cikis').value}`);
      el('giris').value = d.giris; el('cikis').value = d.cikis;
      for (const k of ['ucret', 'yan_haklar', 'onceki_matrah', 'kalan_gv_istisna', 'kalan_dv_istisna']) el(k).value = d[k] ? tl(d[k]) : '';
      $('#tn').textContent = d.son_ay_bordrosu ? 'Bilgiler personelin kartından ve bordrolarından geldi.' : 'Çıkış ayının bordrosu henüz yok; vergi matrahı önceki aylardan alındı.';
    } catch (e) { toast(e.message, true); }
  };
  const calc = async () => {
    try {
      const v = formValues(f), r = await POST('/bordro-tazminat', v);
      const row = (k, t, b2) => `<tr><td>${b2 ? `<b>${k}</b>` : k}</td><td class="num">${b2 ? `<b>${t}</b>` : t}</td></tr>`;
      const kart = (t, h) => `<div class="card"><h2 style="margin-top:0">${t}</h2><table>${h}</table></div>`;
      const K = r.kidem, I = r.ihbar;
      const ad = emps.find((e) => String(e.id) === String(v.employee_id))?.name || '';
      $('#res').innerHTML = `${paramWarn(r.params)}${r.uyarilar.length ? `<div class="warn-box">${r.uyarilar.map(esc).join('<br>')}</div>` : ''}
        <div class="toolbar"><button id="tprint">Bordroyu önizle ve yazdır</button></div><div id="tout"><p>${ad ? `<b>${esc(ad)}</b> · ` : ''}${fd(v.giris)} - ${fd(v.cikis)} · hizmet süresi <b>${r.sure.yil} yıl ${r.sure.ay} ay ${r.sure.gun} gün</b> · giydirilmiş brüt ücret ${tl(r.giydirilmis, true)}</p>
        <div class="grid2">${K ? kart('Kıdem tazminatı', row('Hesaba esas ücret' + (K.tavan_uygulandi ? ' (tavan uygulandı)' : ''), tl(K.esas)) + row('Kıdem tavanı', tl(K.tavan)) + row('Brüt kıdem tazminatı', tl(K.brut)) + row('Damga vergisi', tl(K.dv)) + row('Net kıdem tazminatı', tl(K.net, true), 1)) : ''}
        ${I ? kart('İhbar tazminatı', row('Bildirim süresi', `${I.hafta} hafta`) + row('Brüt ihbar tazminatı', tl(I.brut)) + row('Hesaplanan gelir vergisi', tl(I.gv_hesap)) + (I.gv_istisna ? row('Kalan asgari ücret istisnası', tl(I.gv_istisna)) : '') + row('Kesilen gelir vergisi', tl(I.gv)) + row('Damga vergisi', tl(I.dv)) + row('Net ihbar tazminatı', tl(I.net, true), 1)) : ''}
        ${r.izin ? kart('Kullanılmamış izin', row('Gün', ondalik(r.izin.gun)) + row('Brüt izin ücreti', tl(r.izin.brut, true), 1)) : ''}</div>
        ${K && I ? `<p>Kıdem ve ihbar net toplamı: <b>${tl(r.net_toplam, true)}</b></p>` : ''}</div>`;
      $('#tprint').onclick = () => { const e = emps.find((x) => String(x.id) === String(v.employee_id)); onizle({ belgeler: [{ ad: 'Kıdem ve ihbar bordrosu', html: tazminatHtml(firma, v, r, e, e ? yer.get(e.workplace_id) : '') }], baslik: `Kıdem ve ihbar bordrosu${ad ? ' - ' + ad : ''}` }); };
    } catch (e) { toast(e.message, true); }
  };
  el('cikis').onchange = fill; $('#calc').onclick = calc;
  bordroCubukBagla(main);
  $$('[data-hesap]', main).forEach((b) => (b.onclick = () => { const h = '#/bordro/tazminat?personel=' + b.dataset.hesap; if (location.hash === h) reload(); else location.hash = h; }));
  $('#elle').onclick = () => { el('employee_id').value = ''; $('#tad').textContent = 'Elle hesap'; $('#tkart').hidden = false; $('#res').innerHTML = ''; el('giris').focus(); };
  if (secili) { el('cikis').value = cikan.find((e) => String(e.id) === secili).end_date; await fill(); await calc(); }
});

route(/^\/bordro\/parametreler$/, async (main, m, q) => {
  const y = Number(q.yil) || new Date().getFullYear();
  const P = await GET('/bordro-parametre/' + y);
  const pct = (v) => String(v).replace('.', ',');
  main.innerHTML = `<h1>Personel ve Bordro</h1>${bordroTabs('#/bordro/parametreler')}
    <div class="toolbar">${[y - 1, y, y + 1].map((x) => `<a class="btn ${x === y ? 'primary' : ''}" href="#/bordro/parametreler?yil=${x}">${x}</a>`).join('')}</div>
    ${paramWarn(P)}
    ${P.kaynak === 'ayar' ? `<div class="info">${y} için sizin girdiğiniz değerler kullanılıyor.${P.resmi_var ? ' <button class="small" id="reset">Resmî değerlere dön</button>' : ''}</div>` : ''}
    <div class="toolbar"><button id="check">Yeni oranları internetten denetle</button><span class="muted">Program bunu her gün kendisi de yapar.</span><span class="bm-son"><button id="kapat" title="Müşterilerin gördüğü 'yakında' ekranına döner">Deneme erişimini kapat</button></span></div>
    ${P.kaynaklar.length ? `<details class="card"><summary><b>Oranların resmî kaynakları</b></summary>${table(['Değer', 'Başlangıç', 'Bitiş', 'Dayanak'], P.kaynaklar.map((k) => `<tr><td>${esc(k.ad)}</td><td>${fd(k.baslangic)}</td><td>${k.bitis ? fd(k.bitis) : ''}</td><td>${/^https:/.test(k.url || '') ? `<a href="${esc(k.url)}" target="_blank" rel="noopener">${esc(k.kaynak)}</a>` : esc(k.kaynak)}</td></tr>`))}</details>` : ''}
    <div class="card"><div class="grid" id="pf">
      ${field('Brüt asgari ücret (aylık)', money('asgari_brut', P.asgari_brut))}
      ${field('SGK tavanı (asgari ücretin kaç katı)', inp('sgk_tavan_kat', pct(P.sgk_tavan_kat)))}
      ${field('SGK işçi payı %', inp('sgk_isci', pct(P.sgk_isci)))}${field('İşsizlik işçi payı %', inp('issizlik_isci', pct(P.issizlik_isci)))}
      ${field('SGK işveren payı %', inp('sgk_isveren', pct(P.sgk_isveren)))}${field('İşsizlik işveren payı %', inp('issizlik_isveren', pct(P.issizlik_isveren)))}
      ${field('Teşvik: imalat (puan)', inp('tesvik_imalat', pct(P.tesvik_imalat)))}${field('Teşvik: imalat dışı (puan)', inp('tesvik_diger', pct(P.tesvik_diger)))}
      ${field('Damga vergisi (binde)', inp('damga_binde', pct(P.damga_binde)))}
      <div class="wide"><h2>Gelir vergisi tarifesi (ücretler, yıllık kümülatif)</h2>
        ${P.dilimler.map(([lim, r], i) => `<div class="toolbar" style="margin:4px 0"><span style="width:70px">${i + 1}. dilim</span>${lim == null ? '<span class="muted" style="width:180px">üstü</span>' : `<input data-lim="${i}" class="num" value="${tl(lim)}" style="width:180px"> TL'ye kadar`}<input data-rate="${i}" class="num" value="${pct(r)}" style="width:70px"> %</div>`).join('')}</div>
      ${field('Engellilik indirimi 1. derece (aylık)', money('e1', P.engelli[1]))}${field('2. derece', money('e2', P.engelli[2]))}${field('3. derece', money('e3', P.engelli[3]))}
      ${field('Emekli çalışan işçi payı %', inp('sgdp_isci', pct(P.sgdp_isci)))}${field('Emekli çalışan işveren payı %', inp('sgdp_isveren', pct(P.sgdp_isveren)))}
      ${field('Günlük yemek istisnası (vergi)', money('yemek_gv', P.yemek_gv))}${field('Günlük yemek istisnası (SGK)', money('yemek_sgk', P.yemek_sgk))}${field('Günlük yol istisnası (kart)', money('yol_gv', P.yol_gv))}
      ${field('Vergisiz çocuk zammı, 0-6 yaş', money('cocuk_gv_kucuk', P.cocuk_gv_kucuk))}${field('Vergisiz çocuk zammı, 6 yaş üstü', money('cocuk_gv_buyuk', P.cocuk_gv_buyuk))}${field('Kıdem tazminatı tavanı', money('kidem_tavan', P.kidem_tavan))}
      <div class="wide"><button class="primary" id="save">${y} parametrelerini kaydet</button></div></div></div>
    <p class="muted">Resmî oranları izbelge yayımlar, program internetten alır; burayı doldurmanız gerekmez. Bir değeri değiştirirseniz ${y} yılında sizin değeriniz geçerli olur. Yıl içinde değişen tutarlarda (yemek, çocuk zammı, kıdem tavanı) yılın son değeri görünür; önceki aylar kendi tutarıyla hesaplanır.</p>`;
  $('#kapat').onclick = () => confirmBox('Personel ve Bordro bu bilgisayarda kapatılsın mı? Kayıtlarınız silinmez, aynı ekrandan yeniden açabilirsiniz.', async () => { Object.assign(status, await DEL('/bordro-erisim')); router(); });
  if ($('#reset')) $('#reset').onclick = async () => { await DEL('/bordro-parametre/' + y); toast('Resmî değerlere dönüldü.'); reload(); };
  $('#check').onclick = async () => {
    try { const r = await POST('/bordro-parametre/denetle'); toast(r.yeni ? 'Yeni oranlar alındı.' : 'Oranlar güncel.'); if (r.yeni) reload(); } catch (e) { toast(e.message, true); }
  };
  $('#save').onclick = async () => {
    try {
      const v = formValues($('#pf'));
      const num = (x) => String(x).replace(',', '.');
      const body = { ...v, sgk_tavan_kat: num(v.sgk_tavan_kat), sgk_isci: num(v.sgk_isci), issizlik_isci: num(v.issizlik_isci), sgk_isveren: num(v.sgk_isveren), issizlik_isveren: num(v.issizlik_isveren),
        tesvik_imalat: num(v.tesvik_imalat), tesvik_diger: num(v.tesvik_diger), damga_binde: num(v.damga_binde), sgdp_isci: num(v.sgdp_isci), sgdp_isveren: num(v.sgdp_isveren), engelli: { 1: v.e1, 2: v.e2, 3: v.e3 },
        dilimler: P.dilimler.map((d, i) => [$(`[data-lim="${i}"]`) ? parseTL($(`[data-lim="${i}"]`).value) : null, num($(`[data-rate="${i}"]`).value)]) };
      await PUT('/bordro-parametre/' + y, body); toast(`${y} parametreleri kaydedildi.`); reload();
    } catch (e) { toast(e.message, true); }
  };
});

// ============================================================ Stok ve hizmet kartları
const REASON_NAME = { sayim: 'Sayım farkı', fire: 'Fire / zayi', sarf: 'İşletmede kullanım', iade: 'İade', giris: 'Stok girişi', duzeltme: 'Düzeltme' };

async function productForm(p = {}, after) {
  const plist = await products();
  const kind = p.kind || 'stok';
  const { el } = modal({
    title: p.id ? 'Kartı düzenle' : kind === 'stok' ? 'Yeni stok kartı' : 'Yeni hizmet kartı',
    body: `<div class="grid">
      ${field('Kart türü', sel('kind', [['stok', 'Stok kartı (mal, miktarı izlenir)'], ['hizmet', 'Hizmet kartı (işçilik, nakliye vb.)']], kind, 'id="pkind"'))}
      ${field('Kod', inp('code', p.code || '', 'placeholder="İsteğe bağlı, ör. CMT-50"'))}
      ${field('Barkod', inp('barcode', p.barcode || '', 'placeholder="Okutun ya da yazın"'))}${groupField(plist, p.grp)}
      ${field('Adı *', inp('name', p.name || ''), 'wide')}
      ${field('Birim', sel('unit', [...new Set([...UNITS, p.unit || 'Adet'])].map((u) => [u, u]), p.unit || 'Adet'))}
      ${field('KDV %', sel('vat_rate', [[20, '20'], [10, '10'], [1, '1'], [0, '0']], p.vat_rate ?? 20))}
      ${field('Satış fiyatı (KDV hariç)', money('sale_price', p.sale_price || 0))}
      ${field('Alış fiyatı (KDV hariç)', money('purchase_price', p.purchase_price || 0))}
      <div class="wide grid" data-stok style="padding:0">
        ${field('Açılış stok miktarı', inp('opening_qty', p.opening_qty ? String(p.opening_qty).replace('.', ',') : '', 'class="num" placeholder="0"'))}
        ${field('Açılış birim maliyeti (KDV hariç)', money('opening_cost', p.opening_cost || 0))}
        ${field('Açılış tarihi', dateInp('opening_date', p.opening_date || today()))}
        ${field('Kritik stok seviyesi', inp('min_qty', p.min_qty ? String(p.min_qty).replace('.', ',') : '', 'class="num" placeholder="0"'))}
      </div>
      ${field('Not', `<textarea name="notes" rows="2">${esc(p.notes || '')}</textarea>`, 'wide')}</div>
      <p class="muted" data-stok>Stok miktarı açılış miktarına alışlar eklenip satışlar düşülerek kendiliğinden hesaplanır. Kritik seviyenin altına inen kartlar ana sayfada uyarı olarak görünür.</p>`,
    onSave: async (box, close) => {
      const v = formValues(box);
      const r = p.id ? await PUT('/stoklar/' + p.id, v) : await POST('/stoklar', v);
      invalidate(); close(); toast('Kart kaydedildi.');
      if (after) after(p.id || r.id); else reload();
    },
  });
  const sync = () => $$('[data-stok]', el).forEach((x) => (x.style.display = $('#pkind', el).value === 'stok' ? '' : 'none'));
  $('#pkind', el).onchange = sync;
  sync();
}

// Listelenen kartların fiyatını yüzdeyle ya da maliyet üzerine kârla değiştirir; kaydetmeden önce yeni fiyatlar gösterilir
function bulkPriceForm(list) {
  if (!list.length) return toast('Listede kart yok.', true);
  let items = [];
  modal({
    title: 'Toplu fiyat güncelleme', wide: true, saveText: 'Fiyatları değiştir',
    body: `<p class="muted" style="margin-top:0">Ekranda listelenen ${list.length} kart için uygulanır. Belirli kartları değiştirmek için önce listeyi grup ya da aramayla daraltın.</p><div class="grid">
      ${field('Değişecek fiyat', sel('alan', [['sale_price', 'Satış fiyatı'], ['purchase_price', 'Alış fiyatı']], 'sale_price'))}
      ${field('Neyin üzerine?', sel('temel', [['kendi', 'Şimdiki fiyatın üzerine'], ['maliyet', 'Ortalama maliyetin üzerine'], ['alis', 'Alış fiyatının üzerine']], 'kendi'))}
      ${field('Yüzde (indirim için eksi yazın) *', inp('yuzde', '', 'inputmode="decimal" placeholder="ör. 15"'))}
      ${field('Yuvarlama', sel('yuvarla', [['1', 'Yok'], ['10', '10 kuruşa'], ['50', '50 kuruşa'], ['100', '1 liraya'], ['500', '5 liraya'], ['1000', '10 liraya']], '1'))}</div><div data-prev style="max-height:320px;overflow:auto"></div>`,
    onOpen: (el) => {
      const draw = () => {
        const v = formValues(el), pct = Number(v.yuzde.trim().replace(',', '.')), step = Number(v.yuvarla);
        items = !v.yuzde.trim() || !Number.isFinite(pct) ? [] : list.map((p) => {
          const base = v.temel === 'kendi' ? p[v.alan] : v.temel === 'maliyet' ? p.avg_cost || 0 : p.purchase_price;
          return { id: p.id, name: p.name, old: p[v.alan], price: Math.max(0, Math.round(base * (1 + pct / 100) / step) * step), base };
        }).filter((x) => x.base > 0 && x.price !== x.old);
        $('[data-prev]', el).innerHTML = items.length ? table(['Kart', { t: 'Şimdiki', num: 1 }, { t: 'Yeni', num: 1 }], items.map((x) => `<tr><td>${esc(x.name)}</td><td class="num">${tl(x.old)}</td><td class="num"><b>${tl(x.price)}</b></td></tr>`)) : '<p class="muted">Yüzdeyi yazınca yeni fiyatlar burada görünür.</p>';
      };
      $$('input,select', el).forEach((i) => (i.oninput = draw));
      draw();
    },
    onSave: async (el, close) => {
      if (!items.length) throw new Error('Değişecek fiyat yok. Yüzdeyi kontrol edin.');
      await PUT('/stok-fiyat', { alan: $('[name=alan]', el).value, kartlar: items.map(({ id, price }) => ({ id, price })) });
      invalidate(); close(); toast(`${items.length} kartın fiyatı değişti.`); reload();
    },
  });
}

function stockMoveForm(p) {
  const { el } = modal({
    title: `Stok hareketi – ${p.name}`,
    body: `<div class="grid">
      ${field('İşlem', sel('reason', [['sayim', 'Sayım sonucu gir'], ['fire', 'Fire / zayi (çıkış)'], ['sarf', 'İşletmede kullanım (çıkış)'], ['iade', 'İade'], ['giris', 'Faturasız stok girişi'], ['duzeltme', 'Düzeltme']], 'sayim', 'id="reason"'))}
      ${field('Tarih', dateInp('date'))}
      <div data-r="sayim">${field(`Sayılan miktar (${esc(p.unit)})`, inp('counted_qty', '', 'class="num" placeholder="0"'))}</div>
      <div data-r="fire sarf iade giris duzeltme">${field(`Miktar (${esc(p.unit)})`, inp('quantity', '', 'class="num" placeholder="0"'))}</div>
      <div data-r="iade duzeltme">${field('Yön', sel('direction', [['giris', 'Stoğa giriş (+)'], ['cikis', 'Stoktan çıkış (−)']], 'giris'))}</div>
      ${field('Açıklama', inp('description'), 'wide')}</div>
      <p class="muted">Programdaki mevcut miktar: <b>${esc(qtyFmt(p.qty))} ${esc(p.unit)}</b>. Sayım sonucunu girerseniz program aradaki farkı kendisi hesaplayıp kaydeder.</p>`,
    onSave: async (box, close) => {
      const v = formValues(box);
      v.counted_qty = String(v.counted_qty || '').replace(',', '.');
      v.quantity = String(v.quantity || '').replace(',', '.');
      const r = await POST(`/stoklar/${p.id}/hareket`, v);
      close(); toast(`Kaydedildi: ${r.quantity > 0 ? '+' : ''}${qtyFmt(r.quantity)} ${p.unit}`); reload();
    },
  });
  const sync = () => { const r = $('#reason', el).value; $$('[data-r]', el).forEach((x) => (x.style.display = x.dataset.r.split(' ').includes(r) ? '' : 'none')); };
  $('#reason', el).onchange = sync;
  sync();
}

route(/^\/stoklar$/, async (main, m, q) => {
  const [list, all] = await Promise.all([GET('/stoklar?' + new URLSearchParams({ kind: q.tur || '', q: q.q || '', kritik: q.kritik || '', grup: q.grup || '' })), products(true)]);
  const stok = list.filter((p) => p.kind === 'stok');
  const value = stok.reduce((s2, p) => s2 + (p.value || 0), 0);
  const low = stok.filter((p) => p.low).length;
  const link = (k, v) => '#/stoklar?' + new URLSearchParams({ tur: q.tur || '', q: q.q || '', kritik: q.kritik || '', grup: q.grup || '', [k]: v });
  main.innerHTML = `<h1>Stok ve Hizmetler <span class="actions"><button id="imp">Excel'den al</button><button id="csv">Excel'e aktar</button><button id="newh">+ Hizmet kartı</button><button class="primary" id="news">+ Stok kartı</button></span></h1>
    <div class="tabs">${[['', 'Tümü'], ['stok', 'Stok kartları'], ['hizmet', 'Hizmet kartları']].map(([v, n]) => `<a href="${link('tur', v)}" class="${(q.tur || '') === v ? 'active' : ''}">${n}</a>`).join('')}</div>
    <div class="toolbar"><input id="q" placeholder="Kod, ad veya barkodla ara" value="${esc(q.q || '')}" style="width:260px">
      <a class="btn ${q.kritik ? 'primary' : ''}" href="${link('kritik', q.kritik ? '' : '1')}">Sadece kritik stoklar</a> ${groupFilter(all, q.grup)}
      <span style="margin-left:auto"></span><button id="bulk">Toplu fiyat güncelle</button><button id="plist">Fiyat listesi yazdır</button></div>
    <div class="cards"><div class="stat"><div class="label">Stoktaki malların değeri (ortalama maliyetle)</div><div class="value">${tl(value, true)}</div></div>
      <div class="stat"><div class="label">Kritik seviyede ya da eksideki kart</div><div class="value ${low ? 'neg' : ''}">${low}</div></div>
      <div class="stat"><div class="label">Kart sayısı</div><div class="value">${list.length}</div></div></div>
    ${table(['Kod', 'Adı', 'Tür', { t: 'Satış fiyatı', num: 1 }, { t: 'Alış fiyatı', num: 1 }, { t: 'KDV %', num: 1 }, { t: 'Mevcut', num: 1 }, { t: 'Ort. maliyet', num: 1 }, { t: 'Stok değeri', num: 1 }, ''],
      list.map((p) => `<tr class="${p.low ? 'row-gecikmis' : ''}"><td style="white-space:nowrap">${esc(p.code || '')}</td><td><a href="#/stoklar/${p.id}">${esc(p.name)}</a></td>
        <td>${p.kind === 'stok' ? 'Stok' : 'Hizmet'}</td><td class="num">${tl(p.sale_price)}</td><td class="num">${tl(p.purchase_price)}</td><td class="num">${p.vat_rate}</td>
        <td class="num ${p.qty < 0 ? 'neg' : ''}">${p.kind === 'stok' ? `<b>${esc(qtyFmt(p.qty))}</b> ${esc(p.unit)}` : '–'}${p.low ? ' <span class="badge gecikmis">Kritik</span>' : ''}</td>
        <td class="num">${p.kind === 'stok' ? tl(p.avg_cost) : ''}</td><td class="num">${p.kind === 'stok' ? tl(p.value) : ''}</td>
        <td class="num" style="white-space:nowrap">${p.kind === 'stok' ? `<button class="small" data-move="${p.id}">Sayım / hareket</button> ` : ''}<button class="small" data-edit="${p.id}">Düzenle</button></td></tr>`),
      { empty: 'Henüz kart yok. "+ Stok kartı" ile mallarınızı, "+ Hizmet kartı" ile işçilik, nakliye gibi hizmetlerinizi ekleyin.' })}
    <p class="muted">Stok miktarı, satış ve alışlarda karttan seçilen satırlarla kendiliğinden artar ve azalır. Kritik seviyenin altındaki kartlar kırmızı görünür.</p>`;
  let timer;
  $('#q').oninput = () => { clearTimeout(timer); timer = setTimeout(() => { location.hash = link('q', $('#q').value); }, 400); };
  if (q.q) { const e2 = $('#q'); e2.focus(); e2.setSelectionRange(e2.value.length, e2.value.length); }
  if ($('#grup')) $('#grup').onchange = () => { location.hash = link('grup', $('#grup').value); };
  $('#bulk').onclick = () => bulkPriceForm(list);
  $('#plist').onclick = async () => {
    const f = await GET('/ayarlar'), rows = list.filter((p) => p.sale_price);
    if (!rows.length) return toast('Satış fiyatı girilmiş kart yok.', true);
    printEl(`<div class="paper">${paperHead(f, 'FİYAT LİSTESİ', `Tarih: ${fd(today())}${q.grup ? `<br>Grup: ${esc(q.grup)}` : ''}`)}
      ${table(['Kod', 'Mal / hizmet', 'Birim', { t: 'Fiyat (KDV hariç)', num: 1 }, { t: 'KDV %', num: 1 }, { t: 'Fiyat (KDV dahil)', num: 1 }], rows.map((p) => `<tr><td>${esc(p.code || '')}</td><td>${esc(p.name)}</td><td>${esc(p.unit)}</td><td class="num">${tl(p.sale_price)}</td><td class="num">${p.vat_rate}</td><td class="num">${tl(p.sale_price + Math.round(p.sale_price * p.vat_rate / 100))}</td></tr>`))}</div>`);
  };
  $('#news').onclick = () => productForm({ kind: 'stok' });
  $('#imp').onclick = () => importForm('stok');
  $('#newh').onclick = () => productForm({ kind: 'hizmet' });
  $$('[data-edit]').forEach((b) => (b.onclick = () => productForm(list.find((p) => String(p.id) === b.dataset.edit))));
  $$('[data-move]').forEach((b) => (b.onclick = () => stockMoveForm(list.find((p) => String(p.id) === b.dataset.move))));
  $('#csv').onclick = () => exportExcel('Stok ve Hizmetler', ['Kod', 'Adı', 'Tür', 'Birim', 'Satış fiyatı', 'Alış fiyatı', 'KDV %', 'Mevcut', 'Kritik seviye', 'Ortalama maliyet', 'Stok değeri', 'Satılan miktar', 'Satış tutarı'],
    list.map((p) => [p.code, p.name, p.kind === 'stok' ? 'Stok' : 'Hizmet', p.unit, csvMoney(p.sale_price), csvMoney(p.purchase_price), p.vat_rate,
      p.kind === 'stok' ? qtyFmt(p.qty) : '', p.kind === 'stok' ? qtyFmt(p.min_qty) : '', p.kind === 'stok' ? csvMoney(p.avg_cost) : '', p.kind === 'stok' ? csvMoney(p.value) : '', qtyFmt(p.sold_qty), csvMoney(p.sold_amount)]));
});

route(/^\/stoklar\/(\d+)$/, async (main, m) => {
  const p = await GET('/stoklar/' + m[1]);
  const stok = p.kind === 'stok';
  main.innerHTML = `<h1>${esc(p.name)} ${p.cancelled ? '<span class="badge karsiliksiz">Silindi</span>' : ''}
    <span class="actions">${p.cancelled ? '' : `${stok ? '<button id="move">Sayım / stok hareketi</button>' : ''}<a class="btn" href="#/belge/yeni/satis">+ Satış</a><a class="btn" href="#/belge/yeni/alis">+ Alış</a><button id="edit">Düzenle</button><button class="danger" id="del">Sil</button>`}</span></h1>
    <div class="cards">
      ${stok ? `<div class="stat"><div class="label">Mevcut miktar</div><div class="value ${p.qty < 0 ? 'neg' : ''}">${esc(qtyFmt(p.qty))} ${esc(p.unit)}</div>${p.low ? '<div class="neg" style="font-size:12px">Kritik seviyede (' + esc(qtyFmt(p.min_qty)) + ')</div>' : ''}</div>
      <div class="stat"><div class="label">Ortalama maliyet</div><div class="value">${tl(p.avg_cost, true)}</div></div>
      <div class="stat"><div class="label">Stok değeri</div><div class="value">${tl(p.value, true)}</div></div>` : ''}
      <div class="stat"><div class="label">Toplam satılan</div><div class="value">${esc(qtyFmt(p.sold_qty))} ${esc(p.unit)}</div><div class="muted" style="font-size:12px">${tl(p.sold_amount, true)} (KDV hariç)</div></div>
      <div class="stat"><div class="label">Toplam alınan</div><div class="value">${esc(qtyFmt(p.bought_qty))} ${esc(p.unit)}</div><div class="muted" style="font-size:12px">${tl(p.bought_amount, true)} (KDV hariç)</div></div>
    </div>
    <div class="card"><div class="kv">
      <div>Tür</div><div>${stok ? 'Stok kartı' : 'Hizmet kartı'}</div>
      ${p.code ? `<div>Kod</div><div>${esc(p.code)}</div>` : ''}
      <div>Birim / KDV</div><div>${esc(p.unit)} · %${p.vat_rate}</div>
      <div>Satış / alış fiyatı</div><div>${tl(p.sale_price, true)} / ${tl(p.purchase_price, true)} (KDV hariç)</div>
      ${p.notes ? `<div>Not</div><div>${esc(p.notes)}</div>` : ''}
    </div></div>
    <h2>Hareketler</h2>
    ${table(['Tarih', 'İşlem', 'Cari / açıklama', { t: 'Giriş', num: 1 }, { t: 'Çıkış', num: 1 }, { t: 'Birim fiyat', num: 1 }, ...(stok ? [{ t: 'Kalan', num: 1 }] : []), ''],
      p.movements.map((r) => `<tr><td>${fd(r.date)}</td><td>${r.doc_id ? `<a href="#/belge/${r.doc_id}">${esc(r.label)}</a>` : r.despatch_id ? `<a href="#/irsaliye/${r.despatch_id}">${esc(r.label)}</a>` : esc(r.label)}</td>
        <td>${r.party_id ? `<a href="#/cari/${r.party_id}">${esc(r.party_name)}</a>` : esc(r.description || '')}</td>
        <td class="num pos">${r.in_qty ? esc(qtyFmt(r.in_qty)) : ''}</td><td class="num neg">${r.out_qty ? esc(qtyFmt(r.out_qty)) : ''}</td>
        <td class="num">${r.unit_price ? tl(r.unit_price) : ''}</td>${stok ? `<td class="num ${r.balance < 0 ? 'neg' : ''}"><b>${esc(qtyFmt(r.balance))}</b></td>` : ''}
        <td class="num">${r.type === 'duzeltme' && !p.cancelled ? `<button class="small danger" data-deladj="${r.id}">Sil</button>` : ''}</td></tr>`),
      { empty: 'Bu kartla henüz satış ya da alış yapılmadı.' })}`;
  if (p.cancelled) return;
  if ($('#move')) $('#move').onclick = () => stockMoveForm(p);
  $('#edit').onclick = () => productForm(p);
  $('#del').onclick = () => confirmBox('Bu kart silinsin mi?', async () => { await DEL('/stoklar/' + p.id); invalidate(); location.hash = '#/stoklar'; });
  $$('[data-deladj]').forEach((b) => (b.onclick = () => confirmBox('Bu stok hareketi silinsin mi?', async () => { await DEL('/stok-hareketi/' + b.dataset.deladj); reload(); })));
});

route(/^\/cari\/(\d+)$/, async (main, m, q) => {
  const id = m[1];
  const per = periodOf(q);
  const st = await GET(`/cariler/${id}/ekstre?` + new URLSearchParams({ from: per.from, to: per.to, doviz: q.doviz || '' }));
  const devirLabel = per.year ? `${per.year - 1} yılından devir` : 'Devreden bakiye';
  const endBal = st.rows.length ? st.rows[st.rows.length - 1].balance : st.carried;
  const p = st.party;
  // Döviz hesabı: bakiye kapandıysa kalan TL kur farkıdır
  const fxPanel = (x) => {
    const diff = x.fx === 0 && Math.abs(x.tl) >= 100;
    const gain = x.value == null ? null : x.value - x.tl;
    return `<div class="${diff ? 'warn-box' : 'info-box'}"><b>${x.currency} hesabı:</b> ${x.fx === 0 ? 'kapalı' : `${curMoney(Math.abs(x.fx), x.currency)} ${x.fx > 0 ? 'cari bize borçlu' : 'biz cariye borçluyuz'}. Kayıtlardaki karşılığı ${tl(Math.abs(x.tl), true)}`}${x.fx !== 0 && gain != null ? `, ${fd(x.value_date)} kuruyla (${rateText(x.value_rate)}) ${tl(Math.abs(x.value), true)}. Değerleme farkı <b class="${balClass(gain)}">${tl(gain, true)}</b>` : ''}.
      ${diff ? `Kurlar değiştiği için <b>${tl(Math.abs(x.tl), true)}</b> kur farkı kaldı (${x.tl < 0 ? 'lehimize, kur farkı faturasını biz keseriz' : 'karşı taraf lehine, kur farkı faturasını cari keser'}). <a class="btn small" href="#/belge/yeni/${x.tl < 0 ? 'satis' : 'alis'}?cari=${id}&kurfarki=${x.currency}&tutar=${Math.abs(x.tl)}">Kur farkı belgesi hazırla</a>` : ''}</div>`;
  };
  main.innerHTML = `<h1>${esc(p.name)} <span class="badge">${typeName(p.type)}</span>
    <span class="actions"><button id="edit">Düzenle</button><button id="del" class="danger">Sil</button></span></h1>
    <div class="cards">
      <div class="stat"><div class="label">Bakiye</div><div class="value ${balClass(p.balance)}">${tl(Math.abs(p.balance), true)}</div>
        <div class="muted">${p.balance > 0 ? 'Cari bize borçlu' : p.balance < 0 ? 'Biz cariye borçluyuz' : 'Hesap kapalı'}</div></div>
      <div class="stat wide"><div class="kv"><div>VKN/TCKN</div><div>${esc(p.tax_no || '-')}</div><div>Vergi dairesi</div><div>${esc(p.tax_office || '-')}</div>
        <div>Telefon</div><div>${esc(p.phone || '-')}</div>${p.grp ? `<div>Grup</div><div>${esc(p.grp)}</div>` : ''}${p.credit_limit ? `<div>Risk limiti</div><div class="${p.balance > p.credit_limit ? 'neg' : ''}">${tl(p.credit_limit, true)}${p.balance > p.credit_limit ? ' (aşıldı)' : ''}</div>` : ''}</div></div>
    </div>
    ${p.fx.filter((x) => x.fx || Math.abs(x.tl) >= 100).map(fxPanel).join('')}
    <div class="toolbar">
      <a class="btn primary" href="#/belge/yeni/satis?cari=${id}">+ Satış</a>
      <a class="btn" href="#/belge/yeni/alis?cari=${id}">+ Alış</a>
      <button id="tah">+ Tahsilat</button><button id="ode">+ Ödeme</button>
      <button id="cekal">+ Alınan çek</button><button id="cekver">+ Verilen çek</button>${p.balance > 0 ? '<button id="remind">Ödeme hatırlat</button>' : ''}
    </div>
    <h2 style="display:flex;align-items:center;gap:8px">Ekstre <span class="muted" style="font-weight:400;font-size:13px">(${esc(periodText(per))})</span>
      <span class="actions" style="margin-left:auto;display:inline-flex;gap:8px;font-size:14px;font-weight:400"><button id="mutabakat">Mutabakat mektubu</button><button id="csv">Excel'e aktar</button><button onclick="print()">Yazdır</button></span></h2>
    ${p.fx.length ? `<div class="tabs">${['', ...p.fx.map((x) => x.currency)].map((c) => `<a href="#/cari/${id}?${new URLSearchParams({ yil: q.yil || '', from: q.from || '', to: q.to || '', doviz: c })}" class="${c === (q.doviz || '') ? 'active' : ''}">${c ? c + ' hesabı' : 'Tümü (TL)'}</a>`).join('')}</div>` : ''}
    ${yearBar('#/cari/' + id, q, per, { doviz: q.doviz })}
    ${table(['Tarih', 'İşlem', 'Açıklama', { t: 'Borç', num: 1 }, { t: 'Alacak', num: 1 }, { t: 'Bakiye', num: 1 }],
      [...(per.from ? [`<tr class="devir"><td>${fd(per.from)}</td><td colspan="4"><b>${esc(devirLabel)}</b></td><td class="num ${balClass(st.carried)}"><b>${tl(st.carried)}</b></td></tr>`] : []),
        ...st.rows.map((r) => `<tr><td>${fd(r.date)}</td><td>${r.ref === 'document' ? `<a href="#/belge/${r.ref_id}">${esc(r.type)}</a>` : esc(r.type)}</td><td>${esc(r.description)}</td>
        <td class="num">${r.debit ? tl(r.debit) : ''}</td><td class="num">${r.credit ? tl(r.credit) : ''}</td><td class="num ${balClass(r.balance)}">${tl(r.balance)}</td></tr>`)],
      { empty: per.from ? 'Bu dönemde hareket yok.' : 'Bu carinin hareketi yok.', foot: `<tr><td colspan="3">${esc(periodText(per))} sonu bakiyesi</td><td class="num">${tl(st.rows.reduce((t, r) => t + r.debit, 0))}</td><td class="num">${tl(st.rows.reduce((t, r) => t + r.credit, 0))}</td><td class="num ${balClass(endBal)}">${tl(endBal)}</td></tr>` })}
    <p class="muted">Borç: carinin bize borçlandığı tutarlar (satış, yaptığımız ödeme). Alacak: carinin bizden alacaklandığı tutarlar (alış, tahsilat). Bakiye artı ise cari bize borçludur.</p>`;
  $('#edit').onclick = () => partyForm(p);
  $('#mutabakat').onclick = () => reconcileForm(p);
  if ($('#remind')) $('#remind').onclick = async () => {
    const late = (await GET('/vadeler')).filter((x) => x.party_id === p.id && x.side === 'alacak' && x.source !== 'cek' && x.due_date <= today());
    remindForm(p.id, late.reduce((t, x) => t + x.amount, 0), late.some((x) => x.due_date < today()) ? 1 : 0);
  };
  $('#del').onclick = () => confirmBox('Bu cari silinsin mi? (Bakiyesi sıfır olmalı.)', async () => { await DEL('/cariler/' + id); invalidate(); location.hash = '#/cariler'; });
  $('#tah').onclick = () => paymentForm({ direction: 'tahsilat', party_id: id });
  $('#ode').onclick = () => paymentForm({ direction: 'odeme', party_id: id });
  $('#cekal').onclick = () => chequeForm({ direction: 'alinan', party_id: id });
  $('#cekver').onclick = () => chequeForm({ direction: 'verilen', party_id: id });
  bindYearBar('#/cari/' + id, { doviz: q.doviz });
  $('#csv').onclick = () => exportExcel(`Ekstre ${p.name}`, ['Tarih', 'İşlem', 'Açıklama', 'Borç', 'Alacak', 'Bakiye'],
    [...(per.from ? [[fd(per.from), devirLabel, '', '', '', csvMoney(st.carried)]] : []),
      ...st.rows.map((r) => [fd(r.date), r.type, r.description, csvMoney(r.debit), csvMoney(r.credit), csvMoney(r.balance)])]);
});

// ============================================================ Alış / Satış
const ptypeName = { pesin: 'Peşin', vadeli: 'Vadeli', taksitli: 'Taksitli' };

route(/^\/belgeler\/(satis|alis)$/, async (main, m, q) => {
  const kind = m[1];
  const per = periodOf(q);
  const list = (await GET('/belgeler?' + new URLSearchParams({ kind, iade: 0, from: per.from, to: per.to }))).filter((d) => !d.cancelled);
  const active = list;
  main.innerHTML = `<h1>${kind === 'satis' ? 'Satışlar' : 'Alışlar'} <span class="actions"><a class="btn" href="#/tekrarlar">Tekrarlayanlar</a><button id="csv">Excel'e aktar</button>
    <a class="btn primary" href="#/belge/yeni/${kind}">+ Yeni ${kind === 'satis' ? 'satış' : 'alış'}</a></span></h1>
    ${yearBar('#/belgeler/' + kind, q, per)}
    ${table(['Tarih', 'Belge no', 'Cari', 'Ödeme', { t: 'KDV hariç', num: 1 }, { t: 'KDV', num: 1 }, { t: 'Toplam', num: 1 }, ''],
      list.map((d) => `<tr style="${d.cancelled ? 'opacity:.5;text-decoration:line-through' : ''}"><td>${fd(d.date)}</td><td><a href="#/belge/${d.id}">${esc(d.doc_no || '#' + d.id)}</a></td>
        <td>${esc(d.party_name)}</td><td>${ptypeName[d.payment_type]}${d.payment_type === 'taksitli' ? ` (${d.installment_count - (d.down_payment ? 1 : 0)})` : ''}${d.down_payment ? ' + peşinat' : ''}</td>
        <td class="num">${tl(d.net_total)}</td><td class="num">${tl(d.vat_total)}</td><td class="num">${tl(d.total)}${isFx(d.currency) ? `<br><small class="muted">${curMoney(d.fx_total, d.currency)}</small>` : ''}</td><td class="num" style="white-space:nowrap"><a class="btn" href="#/belge/${d.id}/duzenle" style="padding:3px 9px;font-size:12px">Düzenle</a> <button class="small danger" data-del="${d.id}">Sil</button></td></tr>`),
      { empty: `${periodText(per)} için kayıt yok.`, foot: active.length ? `<tr><td colspan="4">${esc(periodText(per))} toplamı (${active.length} belge)</td><td class="num">${tl(active.reduce((s, d) => s + d.net_total, 0))}</td><td class="num">${tl(active.reduce((s, d) => s + d.vat_total, 0))}</td><td class="num">${tl(active.reduce((s, d) => s + d.total, 0))}</td><td></td></tr>` : '' })}`;
  bindYearBar('#/belgeler/' + kind);
  $$('[data-del]').forEach((b) => (b.onclick = () => deleteDocument(Number(b.dataset.del))));
  $('#csv').onclick = () => exportExcel(kind === 'satis' ? 'Satışlar' : 'Alışlar', ['Tarih', 'Belge no', 'Cari', 'Ödeme', 'KDV hariç', 'KDV', 'Toplam', 'Durum'],
    list.map((d) => [fd(d.date), d.doc_no, d.party_name, ptypeName[d.payment_type], csvMoney(d.net_total), csvMoney(d.vat_total), csvMoney(d.total), d.cancelled ? 'İptal' : '']));
});

// İadeler: satıştan iade (müşteri malı geri verdi) ve alıştan iade (malı tedarikçiye geri verdik)
route(/^\/iadeler$/, async (main, m, q) => {
  const per = periodOf(q);
  const list = (await GET('/belgeler?' + new URLSearchParams({ iade: 1, from: per.from, to: per.to }))).filter((d) => !d.cancelled);
  const sum = (k) => list.filter((d) => d.kind === k).reduce((s, d) => s + d.total, 0);
  main.innerHTML = `<h1>İadeler <span class="actions"><button id="csv">Excel'e aktar</button><a class="btn" href="#/belge/yeni/satis?iade=1">+ Alıştan iade</a><a class="btn primary" href="#/belge/yeni/alis?iade=1">+ Satıştan iade</a></span></h1>
    <div class="cards"><div class="stat"><div class="label">Satıştan iade (müşteri geri verdi)</div><div class="value">${tl(sum('alis'), true)}</div></div>
      <div class="stat"><div class="label">Alıştan iade (tedarikçiye geri verdik)</div><div class="value">${tl(sum('satis'), true)}</div></div></div>
    ${yearBar('#/iadeler', q, per)}
    ${table(['Tarih', 'Belge no', 'Tür', 'Cari', 'İade edilen fatura', { t: 'KDV hariç', num: 1 }, { t: 'KDV', num: 1 }, { t: 'Toplam', num: 1 }],
      list.map((d) => `<tr><td>${fd(d.date)}</td><td><a href="#/belge/${d.id}">${esc(d.doc_no || '#' + d.id)}</a></td><td>${esc(d.kind_name)}</td><td>${esc(d.party_name)}</td><td>${esc(d.return_ref || '')}</td>
        <td class="num">${tl(d.net_total)}</td><td class="num">${tl(d.vat_total)}</td><td class="num">${tl(d.total)}</td></tr>`), { empty: `${periodText(per)} için iade yok.` })}
    <p class="muted">En kolay yol: iade edilen satışı ya da alışı açıp "İade" düğmesine basın; kalemler dolu gelir. İade, carinin bakiyesinden ve stoktan kendiliğinden düşülür.</p>`;
  bindYearBar('#/iadeler');
  $('#csv').onclick = () => exportExcel('İadeler', ['Tarih', 'Belge no', 'Tür', 'Cari', 'İade edilen fatura', 'KDV hariç', 'KDV', 'Toplam'],
    list.map((d) => [fd(d.date), d.doc_no, d.kind_name, d.party_name, d.return_ref, csvMoney(d.net_total), csvMoney(d.vat_total), csvMoney(d.total)]));
});

// ============================================================ Teklif ve siparişler
const QUOTES = {
  teklif: { one: 'Teklif', many: 'Verilen teklifler', until: 'Geçerlilik tarihi', target: 'satis', paper: 'TEKLİF' },
  siparis: { one: 'Alınan sipariş', many: 'Alınan siparişler', until: 'Teslim tarihi', target: 'satis', paper: 'SİPARİŞ FORMU' },
  satinalma: { one: 'Verilen sipariş', many: 'Verilen siparişler', until: 'İstenen teslim tarihi', target: 'alis', paper: 'SATIN ALMA SİPARİŞİ' },
};
const quoteBadge = (x) => `<span class="badge ${x.status === 'tamam' ? 'ok' : x.status === 'red' ? 'karsiliksiz' : x.expired ? 'gecikmis' : 'ileri'}">${x.expired ? 'Süresi geçti' : esc(x.status_name)}</span>`;

route(/^\/teklifler$/, async (main, m, q) => {
  const tur = QUOTES[q.tur] ? q.tur : 'teklif';
  const per = periodOf(q);
  const list = (await GET('/teklifler?kind=' + tur)).filter((x) => inPeriod(per, x.date));
  const open = list.filter((x) => x.status === 'acik');
  main.innerHTML = `<h1>Teklif ve Siparişler <span class="actions"><button id="csv">Excel'e aktar</button><a class="btn primary" href="#/belge/yeni/${QUOTES[tur].target}?tip=${tur}">+ ${QUOTES[tur].one}</a></span></h1>
    <div class="tabs">${Object.entries(QUOTES).map(([k, v]) => `<a href="#/teklifler?tur=${k}" class="${k === tur ? 'active' : ''}">${v.many}</a>`).join('')}</div>
    ${yearBar('#/teklifler', q, per, { tur })}
    <div class="cards"><div class="stat"><div class="label">Açık olanlar (${open.length})</div><div class="value">${tl(open.reduce((s, x) => s + Math.round(x.total * x.rate), 0), true)}</div></div></div>
    ${table(['Tarih', 'No', 'Cari', QUOTES[tur].until, { t: 'KDV hariç', num: 1 }, { t: 'Toplam', num: 1 }, 'Durum'],
      list.map((x) => `<tr><td>${fd(x.date)}</td><td><a href="#/teklif/${x.id}">${esc(x.no)}</a></td><td>${esc(x.party_name)}</td><td>${fd(x.valid_until)}</td><td class="num">${curMoney(x.net_total, x.currency)}</td><td class="num">${curMoney(x.total, x.currency)}</td><td>${quoteBadge(x)}</td></tr>`),
      { empty: `${periodText(per)} için kayıt yok.` })}
    <p class="muted">Teklif ve siparişler cari bakiyeyi ve stoğu değiştirmez. ${tur === 'satinalma' ? 'Mal gelince tek düğmeyle alışa' : 'Kabul edilince tek düğmeyle satışa'} çevrilir.</p>`;
  bindYearBar('#/teklifler', { tur });
  $('#csv').onclick = () => exportExcel(QUOTES[tur].many, ['Tarih', 'No', 'Cari', QUOTES[tur].until, 'Para birimi', 'KDV hariç', 'KDV', 'Toplam', 'Durum'], list.map((x) => [fd(x.date), x.no, x.party_name, fd(x.valid_until), isFx(x.currency) ? x.currency : 'TL', csvMoney(x.net_total), csvMoney(x.vat_total), csvMoney(x.total), x.expired ? 'Süresi geçti' : x.status_name]));
});

route(/^\/teklif\/(\d+)\/duzenle$/, async (main, m) => {
  const x = await GET('/teklifler/' + m[1]);
  return docForm(main, x.target, { tip: x.kind }, { ...x, doc_no: x.no, installments: [], payment_type: 'pesin' });
});

route(/^\/teklif\/(\d+)$/, async (main, m) => {
  const x = await GET('/teklifler/' + m[1]);
  const t = QUOTES[x.kind], done = x.status === 'tamam', open = x.status === 'acik';
  const to = x.target === 'satis' ? 'Satışa' : 'Alışa';
  const lines = table(['Açıklama', { t: 'Miktar', num: 1 }, 'Birim', { t: 'Birim fiyat', num: 1 }, { t: 'İsk. %', num: 1 }, { t: 'KDV %', num: 1 }, { t: 'Tutar', num: 1 }],
    x.lines.map((l) => `<tr><td>${esc(l.description)}</td><td class="num">${esc(qtyFmt(l.quantity))}</td><td>${esc(l.unit)}</td><td class="num">${tl(l.unit_price)}</td><td class="num">${l.discount_rate || ''}</td><td class="num">${l.vat_rate}</td><td class="num">${tl(l.net_amount)}</td></tr>`))
    + `<div class="summary"><table><tr><td>KDV hariç</td><td class="num">${tl(x.net_total)}</td></tr><tr><td>KDV</td><td class="num">${tl(x.vat_total)}</td></tr>${x.withheld_total ? `<tr><td>Tevkif edilen KDV</td><td class="num">-${tl(x.withheld_total)}</td></tr>` : ''}<tr class="total"><td>Genel toplam</td><td class="num">${curMoney(x.total, x.currency)}</td></tr></table></div>`;
  main.innerHTML = `<h1>${esc(t.one)} ${esc(x.no)} ${quoteBadge(x)}
    <span class="actions">${done ? `<a class="btn primary" href="#/belge/${x.document_id}">Oluşan belgeyi aç</a>` : `<a class="btn primary" href="#/belge/yeni/${x.target}?teklif=${x.id}">${to} çevir</a>`}
      ${x.kind === 'teklif' && open ? '<button id="order">Siparişe çevir</button>' : ''}<button id="print">Yazdır / PDF</button>
      ${done ? '' : `<button id="st">${open ? 'Reddedildi' : 'Yeniden aç'}</button><a class="btn" href="#/teklif/${x.id}/duzenle">Düzenle</a><button class="danger" id="del">Sil</button>`}</span></h1>
    <div class="card"><div class="kv"><div>Cari</div><div><a href="#/cari/${x.party_id}">${esc(x.party_name)}</a></div><div>Tarih</div><div>${fd(x.date)}</div>
      ${isFx(x.currency) ? `<div>Para birimi</div><div>${esc(CURRENCY[x.currency])}, kur ${rateText(x.rate)} (yaklaşık ${tl(Math.round(x.total * x.rate), true)})</div>` : ''}${x.valid_until ? `<div>${esc(t.until)}</div><div>${fd(x.valid_until)}</div>` : ''}${x.description ? `<div>Açıklama</div><div>${esc(x.description)}</div>` : ''}</div></div>${lines}`;
  $('#print').onclick = async () => {
    const [f, p] = await Promise.all([GET('/ayarlar'), GET('/cariler/' + x.party_id)]);
    printEl(`<div class="paper">${paperHead(f, t.paper, `No: ${esc(x.no)}<br>Tarih: ${fd(x.date)}${x.valid_until ? `<br>${esc(t.until)}: ${fd(x.valid_until)}` : ''}`)}
      <p><b>Sayın ${esc(p.name)}</b><br>${esc(p.address || '')} ${esc([p.district, p.city].filter(Boolean).join(' / '))}${p.tax_no ? `<br>${esc(p.tax_office || '')} ${esc(p.tax_no)}` : ''}</p>
      ${lines}${x.description ? `<p style="clear:both"><b>Açıklama:</b> ${esc(x.description)}</p>` : ''}<div class="paper-sign" style="clear:both"><div>${esc(f.firma_unvan || '')}<br><br><br>Kaşe / imza</div><div>${x.kind === 'satinalma' ? 'Satıcı' : 'Müşteri'} onayı<br><br><br>Kaşe / imza</div></div></div>`);
  };
  const on = (id, fn) => { const b = $('#' + id); if (b) b.onclick = fn; };
  on('order', () => confirmBox('Teklif kabul edildi, alınan siparişe çevrilsin mi?', async () => { await POST(`/teklifler/${x.id}/siparis`); reload(); }, 'Çevir'));
  on('st', async () => { await POST(`/teklifler/${x.id}/durum`, { status: open ? 'red' : 'acik' }); reload(); });
  on('del', () => confirmBox('Bu kayıt silinsin mi?', async () => { await DEL('/teklifler/' + x.id); location.hash = '#/teklifler?tur=' + x.kind; }, 'Sil'));
});

// ============================================================ İrsaliyeler
const DESPATCH = { sevk: { one: 'Sevk irsaliyesi', many: 'Sevk irsaliyeleri', target: 'satis' }, giris: { one: 'Giriş irsaliyesi', many: 'Giriş irsaliyeleri', target: 'alis' } };
const DESPATCH_REASON = [['satis', 'Satış / alış'], ['iade', 'İade'], ['numune', 'Numune'], ['konsinye', 'Konsinye'], ['fason', 'Fason / tamir'], ['transfer', 'İşyerleri arası sevk']];
const despatchBadge = (x) => (x.document_id ? '<span class="badge ok">Faturaya bağlı</span>' : x.invoice_late ? '<span class="badge gecikmis">Fatura süresi geçti</span>' : '<span class="badge ileri">Faturası yok</span>')
  + (x.sent_at ? ` <span class="badge ${INV_BADGE[x.status]}">${esc(x.status_name)}</span>` : '');

route(/^\/irsaliyeler$/, async (main, m, q) => {
  const yon = DESPATCH[q.yon] ? q.yon : 'sevk', t = DESPATCH[yon];
  const per = periodOf(q);
  const list = (await GET('/irsaliyeler?' + new URLSearchParams({ direction: yon, acik: q.acik || '' }))).filter((x) => q.acik || inPeriod(per, x.date));
  const late = list.filter((x) => x.invoice_late).length;
  main.innerHTML = `<h1>İrsaliyeler <span class="actions"><button id="csv">Excel'e aktar</button><button id="merge" disabled>Seçilenleri faturala</button><a class="btn primary" href="#/irsaliye/yeni/${yon}">+ ${t.one}</a></span></h1>
    <div class="tabs">${Object.entries(DESPATCH).map(([k, v]) => `<a href="#/irsaliyeler?yon=${k}" class="${k === yon && !q.acik ? 'active' : ''}">${v.many}</a><a href="#/irsaliyeler?yon=${k}&acik=1" class="${k === yon && q.acik ? 'active' : ''}">${k === 'sevk' ? 'Faturası kesilmeyenler' : 'Faturası gelmeyenler'}</a>`).join('')}</div>
    ${q.acik ? '' : yearBar('#/irsaliyeler', q, per, { yon })}
    ${late ? `<div class="warn-box"><b>${late}</b> irsaliyenin faturası 7 günden uzun süredir kesilmemiş. Fatura, malın tesliminden itibaren en geç 7 gün içinde düzenlenir.</div>` : ''}
    ${table(['', 'Tarih', 'İrsaliye no', 'Cari', 'Nedeni', 'Mal', 'Durum'],
      list.map((x) => `<tr><td>${x.document_id || x.status === 'reddedildi' ? '' : `<input type="checkbox" data-pick="${x.id}" data-party="${x.party_id}">`}</td><td>${fd(x.date)}</td><td><a href="#/irsaliye/${x.id}">${esc(x.gib_no || x.no)}</a></td><td><a href="#/cari/${x.party_id}">${esc(x.party_name)}</a></td>
        <td>${esc(x.reason_name)}</td><td>${esc(x.first_line)}${x.line_count > 1 ? ` <span class="muted">ve ${x.line_count - 1} kalem daha</span>` : ''}</td><td>${despatchBadge(x)}</td></tr>`), { empty: q.acik ? 'Bekleyen irsaliye yok.' : `${periodText(per)} için irsaliye yok.` })}
    <p class="muted">${yon === 'sevk' ? 'Sevk irsaliyesi kaydedilince mal stoktan düşer. Faturası kesilince stok ikinci kez düşmez.' : 'Giriş irsaliyesi kaydedilince mal stoğa girer. Tedarikçinin faturası gelince irsaliyeyi alışa çevirin, stok ikinci kez artmaz.'} Aynı carinin birkaç irsaliyesini işaretleyip tek faturada birleştirebilirsiniz.</p>`;
  if (!q.acik) bindYearBar('#/irsaliyeler', { yon });
  const picks = () => $$('[data-pick]:checked');
  $$('[data-pick]').forEach((c) => (c.onchange = () => { $('#merge').disabled = !picks().length; }));
  $('#merge').onclick = () => {
    if (new Set(picks().map((c) => c.dataset.party)).size > 1) return toast('Tek faturada yalnızca aynı carinin irsaliyeleri birleştirilebilir.', true);
    toInvoice(picks().map((c) => list.find((x) => String(x.id) === c.dataset.pick)));
  };
  $('#csv').onclick = () => exportExcel('İrsaliyeler', ['Tarih', 'İrsaliye no', 'Tür', 'Cari', 'Nedeni', 'Kalem', 'Plaka', 'Durum'], list.map((x) => [fd(x.date), x.gib_no || x.no, x.direction_name, x.party_name, x.reason_name, x.line_count, x.plate, x.document_id ? 'Faturaya bağlı' : 'Faturası yok']));
});
function toInvoice(xs) {
  const ret = xs.every((x) => x.reason === 'iade');
  location.hash = `#/belge/yeni/${xs[0].kind}?` + new URLSearchParams({ ...(ret ? { iade: 1 } : {}), irsaliye: xs.map((x) => x.id).join(',') });
}

route(/^\/irsaliye\/yeni\/(sevk|giris)$/, async (main, m, q) => {
  const src = q.belge ? await GET('/belgeler/' + q.belge) : null;
  return despatchForm(main, m[1], null, src ? { party_id: src.party_id, document_id: src.id, reason: src.is_return ? 'iade' : 'satis', lines: src.lines } : { party_id: q.cari });
});
route(/^\/irsaliye\/(\d+)\/duzenle$/, async (main, m) => {
  const x = await GET('/irsaliyeler/' + m[1]);
  return despatchForm(main, x.direction, x, x);
});

async function despatchForm(main, direction, ex, pre) {
  const [plist, prods, old] = await Promise.all([parties(true), products(true), GET('/irsaliyeler?direction=sevk')]);
  const sevk = direction === 'sevk', name = DESPATCH[direction].one;
  const now = new Date().toTimeString().slice(0, 5);
  const label = (p) => (p.code ? `${p.code} · ${p.name}` : p.name);
  const byLabel = new Map(prods.flatMap((p) => [[label(p).toLocaleLowerCase('tr-TR'), p], [p.name.toLocaleLowerCase('tr-TR'), p], ...(p.barcode ? [[p.barcode.toLocaleLowerCase('tr-TR'), p]] : [])]));
  const drivers = [...new Map(old.filter((x) => x.driver_name).map((x) => [x.driver_name, x])).values()]; // daha önce yazılan şoförler
  main.innerHTML = `<h1>${ex ? `${name} düzenle – ${esc(ex.no)}` : `Yeni ${name.toLocaleLowerCase('tr')}`}</h1><div class="error-box" id="err"></div>
    ${pre.document_id && !ex ? '<div class="info-box">İrsaliye, seçtiğiniz satışa bağlanacak. Mal satışla birlikte stoktan düştüğü için irsaliye stoğu ikinci kez düşürmez.</div>' : ''}
    <div class="card"><div class="grid">
      ${field('Cari *', sel('party_id', partyOptions(plist), pre.party_id || '', pre.document_id ? 'disabled' : ''), 'wide')}
      ${field('İrsaliye no', inp('no', ex?.no || '', `placeholder="${sevk ? 'Boş bırakın, sırayla verilir' : 'Tedarikçinin irsaliye no'}"`))}
      ${field('Nedeni', sel('reason', DESPATCH_REASON, pre.reason || 'satis'))}
      ${field('Düzenleme tarihi *', dateInp('date', ex?.date || today()))}${field('Düzenleme saati', inp('time', ex?.time || now, 'type="time"'))}
      ${field('Malın yola çıktığı tarih', dateInp('ship_date', ex?.ship_date || today()))}${field('Yola çıktığı saat', inp('ship_time', ex?.ship_time || now, 'type="time"'))}
      ${field('Açıklama', inp('description', ex?.description || ''), 'wide')}</div>
      <label class="wh-toggle"><input type="checkbox" name="stock" ${ex && !ex.stock ? '' : 'checked'}> ${sevk ? 'Mal stoktan düşsün' : 'Mal stoğa girsin'}</label></div>
    <div class="card"><h2 style="margin-top:0">Mallar</h2><div class="table-wrap"><table class="lines-table"><thead><tr><th style="width:50%">Mal</th><th>Miktar</th><th>Birim</th><th class="num">Birim fiyat (isteğe bağlı)</th><th></th></tr></thead><tbody id="lines"></tbody></table></div>
      <datalist id="prodlist">${prods.map((p) => `<option value="${esc(label(p))}">${p.kind === 'stok' ? 'Stok: ' + esc(qtyFmt(p.qty)) + ' ' + esc(p.unit) : 'Hizmet'}</option>`).join('')}</datalist>
      <div style="margin-top:8px"><button type="button" id="addline">+ Satır ekle</button> <span class="muted">Fiyat irsaliyede görünmez; yazarsanız faturaya aktarılır.</span></div></div>
    ${sevk ? `<div class="card"><h2 style="margin-top:0">Teslim yeri ve taşıma</h2><div class="grid">
      ${field('Teslim adresi', inp('address', pre.address || ''), 'wide')}${field('İl', inp('city', pre.city || ''))}${field('İlçe', inp('district', pre.district || ''))}${field('Posta kodu', inp('postal_code', pre.postal_code || '', 'inputmode="numeric" maxlength="5"'))}
      ${field('Araç plakası', inp('plate', pre.plate || ''))}${field('Dorse plakası (varsa)', inp('trailer', pre.trailer || ''))}
      ${field('Şoförün adı soyadı', inp('driver_name', pre.driver_name || '', 'list="drivers"'))}${field('Şoförün TC kimlik no', inp('driver_tckn', pre.driver_tckn || '', 'inputmode="numeric" maxlength="11"'))}
      ${field('Taşıyıcı firma (kargo, nakliyeci)', inp('carrier_name', pre.carrier_name || ''))}${field('Taşıyıcının VKN / TCKN', inp('carrier_tax_no', pre.carrier_tax_no || '', 'inputmode="numeric" maxlength="11"'))}</div>
      <datalist id="drivers">${drivers.map((d) => `<option value="${esc(d.driver_name)}">${esc(d.plate || '')}</option>`).join('')}</datalist>
      <p class="muted">Kendi aracınızla gönderiyorsanız plaka ve şoförü, kargo ya da nakliyeciyle gönderiyorsanız taşıyıcı firmayı yazın. e-İrsaliyede bu bilgiler ve posta kodu zorunludur.</p></div>` : ''}
    <div class="toolbar"><button class="primary" id="save">Kaydet</button><a class="btn" href="${ex ? '#/irsaliye/' + ex.id : pre.document_id ? '#/belge/' + pre.document_id : '#/irsaliyeler?yon=' + direction}">Vazgeç</a></div>`;
  const g = (n) => $(`[name=${n}]`, main);
  const addLine = (l = {}) => {
    const tr = document.createElement('tr');
    const units = l.unit && !UNITS.includes(l.unit) ? [...UNITS, l.unit] : UNITS;
    const p0 = prods.find((p) => p.id === l.product_id);
    tr.innerHTML = `<td><input data-k="description" list="prodlist" value="${esc(p0 && p0.name === l.description ? label(p0) : l.description || '')}" placeholder="Karttan seçin ya da yazın"></td><td><input data-k="quantity" class="num" style="width:80px" value="${esc(String(l.quantity ?? 1).replace('.', ','))}"></td>
      <td><select data-k="unit" style="width:90px">${units.map((u) => `<option ${u === (l.unit || 'Adet') ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></td><td class="num"><input data-k="unit_price" class="num" style="width:120px" placeholder="0,00" value="${tlInput(l.unit_price)}"></td><td><button type="button" class="small danger" title="Satırı sil">×</button></td>`;
    tr.dataset.vat = l.vat_rate ?? '';
    $('[data-k=description]', tr).oninput = (e) => {
      const p = byLabel.get(e.target.value.trim().toLocaleLowerCase('tr-TR'));
      if (!p) return;
      const u = $('[data-k=unit]', tr);
      if (![...u.options].some((o) => o.value === p.unit)) u.insertAdjacentHTML('beforeend', `<option>${esc(p.unit)}</option>`);
      u.value = p.unit; tr.dataset.vat = p.vat_rate;
    };
    $('button', tr).onclick = () => tr.remove();
    $('#lines').appendChild(tr);
  };
  (pre.lines?.length ? pre.lines : [{}]).forEach(addLine);
  $('#addline').onclick = () => addLine();
  // Cari seçilince teslim adresi son irsaliyeden, yoksa cari karttan gelir
  const fillAddress = () => {
    const p = plist.find((x) => String(x.id) === g('party_id').value);
    const last = old.find((x) => String(x.party_id) === g('party_id').value && x.address); // bu cariye en son nereye gönderildiyse
    if (sevk && p) for (const k of ['address', 'city', 'district', 'postal_code']) g(k).value = (last || p)[k] || '';
  };
  if (!ex) fillAddress();
  g('party_id').onchange = fillAddress;
  if (sevk) g('driver_name').onchange = (e) => {
    const d = drivers.find((x) => x.driver_name === e.target.value);
    if (d) { g('driver_tckn').value = d.driver_tckn || ''; if (!g('plate').value) g('plate').value = d.plate || ''; }
  };
  g('reason').onchange = () => { if (g('reason').value === 'transfer') g('stock').checked = false; };
  $('#save').onclick = async () => {
    const err = $('#err');
    err.classList.remove('show');
    $('#save').disabled = true;
    try {
      const lines = $$('tr', $('#lines')).map((tr) => {
        const v = (k) => $(`[data-k=${k}]`, tr).value.trim(), p = byLabel.get(v('description').toLocaleLowerCase('tr-TR'));
        return { product_id: p?.id || null, description: p ? p.name : v('description'), quantity: parseRate(v('quantity')), unit: v('unit'), unit_price: parseTL(v('unit_price')) || 0, ...(tr.dataset.vat !== '' ? { vat_rate: Number(tr.dataset.vat) } : {}) };
      }).filter((l) => l.description);
      const body = { ...formValues(main), direction, lines, document_id: ex ? undefined : pre.document_id };
      const r = ex ? await PUT('/irsaliyeler/' + ex.id, body) : await POST('/irsaliyeler', body);
      invalidate();
      if (r.uyarilar?.length) toast('Kaydedildi. Dikkat, stok eksiye düştü: ' + r.uyarilar.join(' '), true); else toast('İrsaliye kaydedildi.');
      location.hash = '#/irsaliye/' + r.id;
    } catch (e) { err.textContent = e.message; err.classList.add('show'); window.scrollTo(0, 0); } finally { if ($('#save')) $('#save').disabled = false; }
  };
}

route(/^\/irsaliye\/(\d+)$/, async (main, m) => {
  const [x, ef] = await Promise.all([GET('/irsaliyeler/' + m[1]), GET('/efatura-ayar')]);
  const sevk = x.direction === 'sevk', no = x.gib_no || x.no;
  const draft = ['hazir', 'hata'].includes(x.status), test = x.gib_env === 'test';
  const lines = table(['Mal', { t: 'Miktar', num: 1 }, 'Birim'], x.lines.map((l) => `<tr><td>${l.product_id ? `<a href="#/stoklar/${l.product_id}">${esc(l.description)}</a>` : esc(l.description)}</td><td class="num">${esc(qtyFmt(l.quantity))}</td><td>${esc(l.unit)}</td></tr>`));
  const row = (k, v) => (v ? `<div>${k}</div><div>${v}</div>` : '');
  const address = [x.address, x.postal_code, [x.district, x.city].filter(Boolean).join(' / ')].filter(Boolean).join(' ');
  main.innerHTML = `<h1>${esc(x.direction_name)} ${esc(no)} ${despatchBadge(x)}${test && x.sent_at ? ' <span class="badge">TEST</span>' : ''}
    <span class="actions">${x.document_id ? `<a class="btn primary" href="#/belge/${x.document_id}">${sevk ? 'Satışı' : 'Alışı'} aç</a>` : x.status === 'reddedildi' ? '' : `<button class="primary" id="inv">${sevk ? 'Faturala (satışa çevir)' : 'Alışa çevir'}</button>`}
      ${sevk && ef.provider && x.status === 'hazir' ? '<button id="send">e-İrsaliye gönder</button><button id="xml">XML indir</button>' : ''}
      ${x.sent_at ? '<button id="refresh">Durumu güncelle</button><button id="pdf">PDF aç</button>' : ''}${x.status === 'hata' || (test && x.sent_at) ? '<button id="reset">Yeniden göndermeye hazırla</button>' : ''}
      <button id="print">Yazdır</button>${draft ? `<a class="btn" href="#/irsaliye/${x.id}/duzenle">Düzenle</a>` : ''}${draft || test || x.status === 'reddedildi' ? '<button class="danger" id="del">Sil</button>' : ''}</span></h1>
    ${x.gib_message ? `<div class="${['hata', 'reddedildi'].includes(x.status) ? 'warn-box' : 'info-box'}">Son mesaj: ${esc(x.gib_message)}</div>` : ''}
    <div class="card"><div class="kv">${row('Cari', `<a href="#/cari/${x.party_id}">${esc(x.party_name)}</a>`)}${row('Düzenleme', `${fd(x.date)} ${esc(x.time)}`)}${row('Yola çıkış', `${fd(x.ship_date)} ${esc(x.ship_time)}`)}${row('Nedeni', esc(x.reason_name))}
      ${row('Teslim yeri', esc(address))}${row('Araç', esc([x.plate, x.trailer].filter(Boolean).join(' / ')))}${row('Şoför', esc([x.driver_name, x.driver_tckn].filter(Boolean).join(' – ')))}${row('Taşıyıcı', esc([x.carrier_name, x.carrier_tax_no].filter(Boolean).join(' – ')))}
      ${row('Stok', x.document_id ? 'Bağlı belgeden sayılıyor' : x.stock ? (sevk ? 'Stoktan düşüldü' : 'Stoğa eklendi') : 'Stoğu etkilemiyor')}${row('Açıklama', esc(x.description || ''))}</div></div>${lines}
    ${sevk && !ef.provider ? '<p class="muted">e-İrsaliye uygulamasına kayıtlıysanız <a href="#/ayarlar">Ayarlar</a> ekranından entegratörünüzü tanımlayın; irsaliyeyi buradan gönderebilirsiniz. Değilseniz yazdırıp kullanın.</p>' : ''}`;
  const on = (id, fn) => { const b = $('#' + id); if (b) b.onclick = () => fn(b); };
  const busy = async (b, fn) => { const t = b.textContent; b.disabled = true; b.textContent = 'Bağlanılıyor…'; try { await fn(); } catch (e) { toast(e.message, true); } finally { b.disabled = false; b.textContent = t; } };
  const download = async (kind) => {
    const res = await fetch(`/api/irsaliyeler/${x.id}/${kind}`);
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Dosya alınamadı.');
    if (kind === 'pdf') return onizlePdf(await res.blob(), `${no}.pdf`);
    const url = URL.createObjectURL(await res.blob()), a = document.createElement('a');
    a.href = url; a.download = `${no}.${kind}`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  on('inv', () => toInvoice([x]));
  on('xml', (b) => busy(b, () => download('xml')));
  on('pdf', (b) => busy(b, () => download('pdf')));
  on('send', (b) => busy(b, async () => {
    const k = await GET(`/irsaliyeler/${x.id}/kontrol`);
    if (!k.alias) throw new Error('Alıcı e-İrsaliye uygulamasına kayıtlı değil. Entegratörünüzün portalından gönderin ya da irsaliyeyi kâğıt olarak yazdırın.');
    confirmBox(`${x.party_name} firmasına e-İrsaliye gönderilecek. ${k.env === 'test' ? 'TEST ortamı: resmi değildir.' : 'CANLI ortam: bu gerçek ve resmi bir irsaliyedir, sonradan silinemez.'} Gönderilsin mi?`, async () => { const r = await POST(`/irsaliyeler/${x.id}/gonder`); toast('e-İrsaliye gönderildi' + (r.gib_no ? ': ' + r.gib_no : '.')); reload(); }, 'Gönder');
  }));
  on('refresh', (b) => busy(b, async () => { const r = await POST(`/irsaliyeler/${x.id}/durum`); toast('Durum: ' + r.status_name); reload(); }));
  on('reset', () => confirmBox('İrsaliye yeniden gönderilebilir hale getirilsin mi?', async () => { await POST(`/irsaliyeler/${x.id}/sifirla`); reload(); }));
  on('del', () => confirmBox('Bu irsaliye silinsin mi? Stok etkisi de geri alınır.', async () => { await DEL('/irsaliyeler/' + x.id); invalidate(); location.hash = '#/irsaliyeler?yon=' + x.direction; }, 'Sil'));
  on('print', async () => {
    const f = await GET('/ayarlar'), p = x.recipient;
    printEl(`<div class="paper">${paperHead(f, x.direction_name.toLocaleUpperCase('tr'), `No: ${esc(no)}<br>Düzenleme: ${fd(x.date)} ${esc(x.time)}<br>Fiili sevk: ${fd(x.ship_date)} ${esc(x.ship_time)}`)}
      <p><b>Sayın ${esc(p.name)}</b>${p.tax_no ? `<br>${esc(p.tax_office || '')} ${esc(p.tax_no)}` : ''}${address ? `<br>Teslim yeri: ${esc(address)}` : ''}</p>${lines}
      <p>${[['Sevk nedeni', x.reason_name], ['Araç plakası', [x.plate, x.trailer].filter(Boolean).join(' / ')], ['Şoför', x.driver_name], ['Taşıyıcı', x.carrier_name], ['Açıklama', x.description]].filter(([, v]) => v).map(([k, v]) => `<b>${k}:</b> ${esc(v)}`).join('<br>')}</p>
      <div class="paper-sign"><div>Teslim eden<br><br><br>Ad soyad / imza</div><div>Teslim alan<br><br><br>Ad soyad / imza</div></div></div>`);
  });
});

// ============================================================ Excel'den cari / stok kartı aktarımı
function importForm(type) {
  const what = type === 'cari' ? 'cari' : 'stok kartı';
  let data = null, file = null;
  const { el } = modal({
    title: `Excel'den ${what} aktar`, wide: true, saveText: 'Aktar',
    body: `<p class="muted" style="margin-top:0">Başka programdan ya da kendi listenizden aldığınız Excel (.xlsx, .xls) veya CSV dosyasını seçin. İlk satırda sütun adları olmalı (${type === 'cari' ? 'Unvan, Vergi no, Telefon, Bakiye…' : 'Stok kodu, Stok adı, Birim, KDV, Satış fiyatı, Miktar…'}). Kaydetmeden önce sonucu burada görürsünüz.</p>
      <div class="toolbar"><input type="file" id="impfile" accept=".xlsx,.xls,.csv,.txt"></div><div id="impres"></div>`,
    onSave: async (box, close) => {
      const rows = (data?.rows || []).filter((r, i) => $(`[data-imp="${i}"]`, box)?.checked);
      if (!rows.length) throw new Error('Aktarılacak satır yok.');
      const r = await POST(`/aktarim/${type}/kaydet`, { kayitlar: rows.map((x) => x.data) });
      invalidate(); close(); toast(`${r.added} ${what} eklendi${r.skipped ? `, ${r.skipped} kayıt zaten vardı` : ''}.`); reload();
    },
  });
  const load = async (cols) => {
    data = await POST(`/aktarim/${type}/oku`, { file, sutunlar: cols });
    const opts = [['', '— yok —'], ...data.header.map((h, i) => [i, h || `${i + 1}. sütun`])];
    const ok = data.rows.filter((r) => !r.errors.length && !r.exists).length;
    $('#impres', el).innerHTML = `<details ${data.rows.length ? '' : 'open'}><summary>Sütun eşlemesi (yanlışsa değiştirin)</summary><div class="grid" id="impcols" style="margin:10px 0">${data.fields.map(([k, label]) => field(label, sel(k, opts, data.cols[k] ?? ''))).join('')}</div></details>
      <p><b>${ok}</b> yeni kayıt aktarılacak${data.rows.some((r) => r.exists) ? `, ${data.rows.filter((r) => r.exists).length} kayıt programda zaten var` : ''}${data.rows.some((r) => r.errors.length) ? `, ${data.rows.filter((r) => r.errors.length).length} satır hatalı` : ''}.</p>
      <div style="max-height:320px;overflow:auto">${table(['', 'Satır', ...(type === 'cari' ? ['Unvan', 'Tür', 'VKN/TCKN', 'Telefon', { t: 'Bakiye', num: 1 }] : ['Kod', 'Adı', 'Birim', { t: 'KDV', num: 1 }, { t: 'Satış', num: 1 }, { t: 'Alış', num: 1 }, { t: 'Miktar', num: 1 }]), 'Not'],
        data.rows.map((r, i) => { const d = r.data, bad = r.errors.length || r.exists; return `<tr><td><input type="checkbox" data-imp="${i}" ${bad ? 'disabled' : 'checked'}></td><td>${r.row}</td>${type === 'cari'
          ? `<td>${esc(d.name)}</td><td>${typeName(d.type)}</td><td>${esc(d.tax_no)}</td><td>${esc(d.phone)}</td><td class="num ${balClass(d.opening_balance)}">${tl(d.opening_balance)}</td>`
          : `<td>${esc(d.code)}</td><td>${esc(d.name)}</td><td>${esc(d.unit)}</td><td class="num">${d.vat_rate}</td><td class="num">${tl(d.sale_price)}</td><td class="num">${tl(d.purchase_price)}</td><td class="num">${esc(qtyFmt(d.opening_qty))}</td>`}
          <td>${r.exists ? '<span class="muted">Programda var</span>' : ''}<span class="neg">${esc(r.errors.join(' '))}</span> <span class="muted">${esc(r.notes.join(' '))}</span></td></tr>`; }), { empty: 'Ad sütunu bulunamadı. Yukarıdan sütunları seçin.' })}</div>`;
    $$('#impcols select', el).forEach((s) => (s.onchange = () => {
      const c = {};
      $$('#impcols select', el).forEach((x) => { if (x.value !== '') c[x.name] = Number(x.value); });
      load(c).catch((e) => toast(e.message, true));
    }));
  };
  $('#impfile', el).onchange = async (e) => {
    if (!e.target.files[0]) return;
    try { file = await fileData(e.target.files[0]); await load(); } catch (err) { $('#impres', el).innerHTML = `<div class="warn-box">${esc(err.message)}</div>`; }
  };
}

function deleteDocument(id, after) {
  confirmBox('Bu kayıt silinsin mi? Peşin/peşinat ödemesi de kasa/bankadan geri alınır.', async () => {
    await DEL('/belgeler/' + id); invalidate(); toast('Silindi.'); if (after) after(); else reload();
  }, 'Sil');
}

route(/^\/belge\/(\d+)\/duzenle$/, async (main, m, q) => {
  const d = await GET('/belgeler/' + m[1]);
  return docForm(main, d.kind, q, d);
});
route(/^\/belge\/yeni\/(satis|alis)$/, async (main, m, q) => docForm(main, m[1], q, null));

async function docForm(main, kind, q, ex) {
  const [plist, accs, prods, codes] = await Promise.all([parties(true), accounts(true), products(true), GET('/vergi-kodlari')]);
  const iade = ex ? !!ex.is_return : !!q.iade;
  const qt = QUOTES[q.tip] || null; // teklif / sipariş formu
  // Kalemleri dolduran kaynak: iade edilen satış/alış ya da çevrilen teklif/sipariş
  const src = ex ? null : q.kopya ? await GET('/belgeler/' + q.kopya) : iade && q.kaynak ? await GET('/belgeler/' + q.kaynak) : q.teklif ? await GET('/teklifler/' + q.teklif) : q.irsaliye ? await GET('/irsaliye-belge?ids=' + q.irsaliye) : null;
  const buyer = (kind === 'satis') !== iade; // karşı taraf müşteri mi?
  const docName = qt ? qt.one : iade ? (kind === 'alis' ? 'Satıştan iade' : 'Alıştan iade') : kind === 'satis' ? 'Satış' : 'Alış';
  const listHref = qt ? '#/teklifler?tur=' + q.tip : iade ? '#/iadeler' : '#/belgeler/' + kind;
  const partySel = ex ? String(ex.party_id) : src ? String(src.party_id) : q.cari || '';
  const prodLabel = (p) => (p.code ? `${p.code} · ${p.name}` : p.name);
  const prodByLabel = new Map();
  prods.forEach((p) => { prodByLabel.set(prodLabel(p).toLocaleLowerCase('tr-TR'), p); prodByLabel.set(p.name.toLocaleLowerCase('tr-TR'), p); if (p.code) prodByLabel.set(p.code.toLocaleLowerCase('tr-TR'), p); if (p.barcode) prodByLabel.set(p.barcode.toLocaleLowerCase('tr-TR'), p); });
  const prodById = new Map(prods.map((p) => [p.id, p]));
  const filtered = plist.filter((p) => p.type === 'ikisi' || p.type === (buyer ? 'musteri' : 'tedarikci') || String(p.id) === partySel);
  const nextMonth = addMonths(today(), 1);
  // Dövizli belge formda döviz tutarlarıyla açılır
  const base = ex || src;
  if (base && base.fx_total && isFx(base.currency)) {
    base.lines = base.lines.map((l) => ({ ...l, unit_price: l.fx_unit_price }));
    base.installments = base.installments.map((i) => ({ ...i, amount: i.fx_amount }));
    base.down_payment = base.fx_down;
  }
  const startCur = base?.currency || 'TRY';
  const keepRate = !!ex || (iade && !!q.kaynak); // iade, asıl belgenin kuruyla yapılır
  const kf = !ex && CURRENCY[q.kurfarki] ? { cur: q.kurfarki, total: Math.abs(Math.round(Number(q.tutar))) || 0 } : null; // kur farkı belgesi (TL)
  const exInst = ex ? ex.installments.filter((i) => !(ex.down_payment && i.no === 1)) : [];
  const exDue = ex && ex.payment_type === 'vadeli' && exInst[0] ? exInst[0].due_date : nextMonth;
  const exFirst = ex && ex.payment_type === 'taksitli' && exInst[0] ? exInst[0].due_date : nextMonth;
  main.innerHTML = `<h1>${ex ? `${docName} düzenle – ${esc(ex.doc_no || '#' + ex.id)}` : iade || qt ? docName : `Yeni ${docName.toLocaleLowerCase('tr')}`}</h1>
    ${iade ? `<div class="info-box">${kind === 'alis' ? 'Müşterinin geri verdiği mallar. Stoğa eklenir, müşterinin borcundan düşülür.' : 'Tedarikçiye geri verdiğiniz mallar. Stoktan düşülür, tedarikçiye borcunuzdan düşülür; kaydettikten sonra iade faturası kesebilirsiniz.'} Geri verilmeyen kalemleri silin, miktarları düzeltin.</div>` : ''}
    ${kf ? `<div class="info-box">${esc(CURRENCY[kf.cur])} hesabındaki ${tl(kf.total, true)} kur farkı için ${kind === 'satis' ? 'keseceğiniz fatura' : 'carinin size keseceği fatura'}. Tutarın KDV dahil olduğu kabul edildi. Kur farkına, asıl satışın KDV oranı uygulanır; oranı satırdan değiştirirseniz matrah yeniden hesaplanır.</div>` : ''}
    ${ex && ex.invoice ? '<div class="warn-box">Bu satışın programda hazırlanmış faturası var. Kaydederseniz fatura silinir, yeni bilgilerle tekrar oluşturmanız gerekir.</div>' : ''}
    <div class="error-box" id="err"></div>
    <div class="card"><div class="grid">
      ${field('Cari *', `<div style="display:flex;gap:6px">${sel('party_id', partyOptions(filtered), partySel, 'id="party"')}<button type="button" id="newparty" title="Yeni cari">+</button></div><small id="pinfo" class="muted"></small>`, 'wide')}
      ${field('Tarih *', dateInp('date', ex ? ex.date : q.tarih || today()))}
      ${field('Para birimi', sel('currency', CUR_OPTIONS, startCur, kf || ex?.fx_diff ? 'disabled' : ''))}
      ${rateField(keepRate && isFx(startCur) ? base.rate : 0)}
      ${field('Belge no', inp('doc_no', ex?.doc_no || q.no || (q.irsaliye && src?.doc_no) || '', `placeholder="${qt ? 'Boş bırakın, sırayla verilir' : 'İrsaliye / fatura no'}"`))}
      ${qt ? field(qt.until, dateInp('valid_until', ex ? ex.valid_until || '' : q.tip === 'teklif' ? addDays(today(), 15) : '')) : ''}
      ${iade ? field('İade edilen faturanın no', inp('return_ref', ex?.return_ref || (q.kaynak && (src?.invoice?.gib_no || src?.doc_no)) || '')) + field('İade edilen faturanın tarihi', dateInp('return_ref_date', ex ? ex.return_ref_date || '' : (q.kaynak && src?.date) || '')) : ''}
      ${field('Açıklama', inp('description', ex?.description || (kf ? `Kur farkı (${kf.cur})` : q.teklif && src ? `${src.kind_name} ${src.no}` : (q.irsaliye && src?.description) || ''), qt ? 'placeholder="Teslim ve ödeme koşulları gibi; çıktıda görünür"' : ''), 'wide')}
    </div></div>
    <div class="card"><h2 style="margin-top:0">Kalemler <label class="wh-toggle"><input type="checkbox" id="whon"> Tevkifatlı fatura</label></h2>
      <div class="table-wrap"><table class="lines-table"><thead><tr><th style="width:34%">Açıklama</th><th>Miktar</th><th>Birim</th><th class="num">Birim fiyat</th><th>İsk. %</th><th>KDV %</th><th data-wh>Tevkifat</th><th class="num">Tutar</th><th></th></tr></thead>
      <tbody id="lines"></tbody></table></div>
      <datalist id="prodlist">${prods.map((p) => `<option value="${esc(prodLabel(p))}">${p.kind === 'stok' ? 'Stok: ' + esc(qtyFmt(p.qty)) + ' ' + esc(p.unit) : 'Hizmet'}</option>`).join('')}</datalist>
      <div style="margin-top:8px"><button type="button" id="addline">+ Satır ekle</button>
        ${prods.some((p) => p.barcode) ? '<input id="barkod" placeholder="Barkod okutun" style="width:170px;margin-left:8px" autocomplete="off">' : ''}
        <span class="muted" style="margin-left:8px">${prods.length ? 'Açıklamaya yazmaya başlayınca stok ve hizmet kartlarınız listelenir; seçince birim, fiyat ve KDV kendiliğinden dolar.' : 'İpucu: <a href="#/stoklar">Stok ve Hizmetler</a> ekranında kart açarsanız satırlarda karttan seçebilirsiniz.'}</span></div>
      <div class="summary"><table><tr><td>KDV hariç</td><td class="num" id="snet">0,00</td></tr><tr><td>KDV</td><td class="num" id="svat">0,00</td></tr>
        <tr data-wh><td>Tevkif edilen KDV</td><td class="num" id="swh">0,00</td></tr>
        <tr class="total"><td>Genel toplam <span id="scur"></span></td><td class="num" id="stot">0,00</td></tr>
        <tr id="stlrow" style="display:none"><td>TL karşılığı</td><td class="num" id="stl"></td></tr></table></div></div>
    <div class="card" id="paycard" ${qt ? 'style="display:none"' : ''}><h2 style="margin-top:0">${iade ? 'İade tutarı' : 'Ödeme şekli'}</h2>
      <div class="radio-row" style="margin-bottom:12px">
        ${(iade ? [['vadeli', 'Cari hesaptan düş'], ['pesin', kind === 'alis' ? 'Parası hemen geri ödendi' : 'Parası hemen geri alındı']] : [['pesin', 'Peşin'], ['vadeli', 'Vadeli (tek vade)'], ['taksitli', 'Taksitli']]).map(([v, n]) => `<label><input type="radio" name="payment_type" value="${v}" ${(ex ? ex.payment_type : 'vadeli') === v ? 'checked' : ''}> ${n}</label>`).join('')}</div>
      <div class="grid">
        <div data-pt="vadeli taksitli">${field('Peşinat (isteğe bağlı)', money('down_payment', ex?.down_payment || 0, 'id="down"'))}</div>
        <div data-pt="pesin vadeli taksitli" id="accwrap">${field(kind === 'satis' ? 'Peşin paranın girdiği hesap' : 'Peşin paranın çıktığı hesap', sel('account_id', accountOptions(accs, null, ['TRY', startCur]), ex?.down_account_id || accs[0]?.id))}</div>
        <div data-pt="vadeli">${field('Vade tarihi', dateInp('due_date', exDue))}</div>
        <div data-pt="taksitli">${field('Taksit sayısı', inp('installment_count', ex && ex.payment_type === 'taksitli' ? exInst.length : '3', 'type="number" min="2" max="120"'))}</div>
        <div data-pt="taksitli">${field('İlk taksit tarihi', dateInp('first_due_date', exFirst))}</div>
        <div data-pt="taksitli">${field('Aralık', sel('interval', [['ay', 'Aylık'], ['2hafta', 'İki haftada bir'], ['hafta', 'Haftalık']], 'ay'))}</div>
        <div data-pt="vadeli taksitli" data-tlonly>${field('Vade farkı (aylık %, isteğe bağlı)', inp('late_fee_rate', ex?.late_fee_rate ? String(ex.late_fee_rate).replace('.', ',') : '', 'placeholder="0"'))}</div>
      </div>
      <div data-pt="taksitli vadeli" style="margin-top:12px"><h2>Ödeme planı <span class="muted" style="font-weight:400;font-size:12px">Tarih ve tutarları değiştirebilirsiniz; peşinat dahil toplam, belge tutarına eşit olmalı.</span></h2><div id="plan"></div></div>
    </div>
    <div class="toolbar"><button class="primary" id="save">Kaydet</button><a class="btn" href="${ex ? (qt ? '#/teklif/' : '#/belge/') + ex.id : listHref}">Vazgeç</a></div>`;

  // Tevkifat seçimi: değer "kod|oran" biçimindedir (oran onda cinsinden)
  const whSelect = (l) => {
    const opts = codes.WITHHOLDING.map((w) => [`${w.code}|${w.rate}`, `${w.code} – ${w.rate}/10 ${w.name}`]);
    const cur = l.withholding_code ? `${l.withholding_code}|${l.withholding_rate}` : '';
    if (cur && !opts.some(([v]) => v === cur)) opts.push([cur, `${l.withholding_code} – ${l.withholding_rate}/10`]);
    return `<select data-k="wh" style="width:150px">${[['', 'Yok'], ...opts].map(([v, t]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  };
  const showWh = () => $$('[data-wh]', main).forEach((el) => (el.style.display = $('#whon').checked ? '' : 'none'));
  $('#whon').onchange = () => { showWh(); recalc(); };
  const docCur = () => $('[name=currency]').value;
  const lines = $('#lines');
  const addLine = (l = {}) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input data-k="description" list="prodlist" value="${esc(l.description || '')}" placeholder="Mal / hizmet (karttan seçebilirsiniz)"><div class="line-prod muted" data-pinfo></div></td>
      <td><input data-k="quantity" class="num" value="${l.quantity ?? 1}" style="width:70px"></td>
      <td><select data-k="unit" style="width:80px">${UNITS.map((u) => `<option>${u}</option>`).join('')}</select></td>
      <td><input data-k="unit_price" class="num" placeholder="0,00" style="width:110px" value="${l.unit_price ? tl(l.unit_price) : ''}"></td>
      <td><input data-k="discount_rate" class="num" value="${l.discount_rate || 0}" style="width:55px"></td>
      <td><select data-k="vat_rate" style="width:65px">${[20, 10, 1, 0].map((r) => `<option value="${r}">${r}</option>`).join('')}</select></td>
      <td data-wh>${whSelect(l)}</td>
      <td class="num" data-total>0,00</td><td><button type="button" class="small danger" title="Satırı sil">×</button></td>`;
    const setUnit = (u) => {
      const us = $('[data-k=unit]', tr);
      if (u && ![...us.options].some((o) => o.value === u)) us.insertAdjacentHTML('beforeend', `<option>${esc(u)}</option>`);
      if (u) us.value = u;
    };
    setUnit(l.unit);
    if (l.vat_rate != null) $('[data-k=vat_rate]', tr).value = String(l.vat_rate);
    const showInfo = () => {
      const p = prodById.get(Number(tr.dataset.pid));
      $('[data-pinfo]', tr).innerHTML = p ? `${p.kind === 'stok' ? 'Stok kartı' : 'Hizmet kartı'}${p.code ? ' · ' + esc(p.code) : ''}${p.kind === 'stok' ? ` · mevcut: <b class="${p.qty <= 0 ? 'neg' : ''}">${esc(qtyFmt(p.qty))} ${esc(p.unit)}</b>` : ''}` : '';
    };
    if (l.product_id) { tr.dataset.pid = l.product_id; const p = prodById.get(l.product_id); if (p && l.description === p.name) $('[data-k=description]', tr).value = prodLabel(p); }
    // Karttan seçim: açıklama bir kartla eşleşirse birim, fiyat ve KDV dolar
    const pick = () => {
      const d = $('[data-k=description]', tr);
      const p = prodByLabel.get(d.value.trim().toLocaleLowerCase('tr-TR'));
      if (p && String(p.id) !== tr.dataset.pid) {
        tr.dataset.pid = p.id;
        setUnit(p.unit);
        $('[data-k=vat_rate]', tr).value = String(p.vat_rate);
        const price = kind === 'satis' ? p.sale_price : p.purchase_price || p.avg_cost;
        const fxr = isFx(docCur()) ? parseRate($('[name=rate]').value) : 1; // kart fiyatları TL'dir
        if (price && fxr) $('[data-k=unit_price]', tr).value = tl(Math.round(price / fxr));
      } else if (!p) delete tr.dataset.pid;
      showInfo();
    };
    showInfo();
    $('button', tr).onclick = () => { tr.remove(); recalc(); };
    $$('input,select', tr).forEach((i) => (i.oninput = recalc));
    $('[data-k=description]', tr).oninput = () => { pick(); recalc(); };
    if (kf) $('[data-k=vat_rate]', tr).oninput = (e) => { $('[data-k=unit_price]', tr).value = tl(kfNet(Number(e.target.value))); recalc(); };
    lines.appendChild(tr);
    showWh();
  };
  const kfNet = (vat) => Math.round(kf.total * 100 / (100 + vat));
  const readLines = () => $$('tr', lines).map((tr) => {
    const g = (k) => $(`[data-k=${k}]`, tr).value;
    const p = prodById.get(Number(tr.dataset.pid));
    return { product_id: p ? p.id : null, description: p ? p.name : g('description'), quantity: Number(String(g('quantity')).replace(',', '.')) || 0, unit: g('unit'),
      unit_price: parseTL(g('unit_price')) || 0, discount_rate: Number(String(g('discount_rate')).replace(',', '.')) || 0, vat_rate: Number(g('vat_rate')),
      ...(($('#whon').checked && g('wh')) ? { withholding_code: g('wh').split('|')[0], withholding_rate: Number(g('wh').split('|')[1]) } : {}) };
  });
  let total = 0;
  let planEdited = false;
  let planFromEx = false, exBase = 0;
  function recalc() {
    let net = 0, vat = 0, wh = 0;
    $$('tr', lines).forEach((tr, i) => {
      const l = readLines()[i];
      const ln = Math.round(l.quantity * l.unit_price * (1 - l.discount_rate / 100));
      const lv = Math.round(ln * l.vat_rate / 100);
      net += ln; vat += lv; wh += Math.round(lv * (l.withholding_rate || 0) / 10);
      $('[data-total]', tr).textContent = tl(ln);
    });
    total = net + vat - wh;
    $('#swh').textContent = '-' + tl(wh);
    showParty();
    $('#snet').textContent = tl(net); $('#svat').textContent = tl(vat); $('#stot').textContent = tl(total);
    showTL();
    // Düzenlemede tutar değişirse kayıtlı plan yerine yeni plan hesaplanır
    if (planFromEx && total !== exBase) { planFromEx = false; planEdited = false; }
    if (!planEdited) buildPlan();
  }
  // Seçilen carinin bakiyesi ve satışta risk limiti uyarısı
  function showParty() {
    const p = plist.find((x) => String(x.id) === $('#party').value), el = $('#pinfo');
    if (!p) { el.textContent = ''; return; }
    const add = kind === 'satis' && !iade && !qt && !kf ? Math.round(total * (isFx(docCur()) ? parseRate($('[name=rate]').value) : 1)) - (ex ? ex.total : 0) : 0;
    const over = kind === 'satis' && p.credit_limit > 0 && p.balance + add > p.credit_limit;
    el.innerHTML = `Bakiye: ${tl(Math.abs(p.balance), true)}${p.balance > 0 ? ' (bize borçlu)' : p.balance < 0 ? ' (biz borçluyuz)' : ''}${over ? ` <b class="neg">Dikkat: bu satışla borcu ${tl(p.balance + add, true)} olacak, risk limiti ${tl(p.credit_limit, true)}.</b>` : ''}`;
  }
  function showTL() {
    const c = docCur(), rate = parseRate($('[name=rate]').value);
    $('#scur').textContent = isFx(c) ? `(${c})` : '';
    $('#stlrow').style.display = isFx(c) && rate ? '' : 'none';
    $('#stl').textContent = tl(Math.round(total * rate));
    $$('[data-tlonly]').forEach((el) => (el.firstElementChild.style.display = isFx(c) ? 'none' : ''));
  }
  const ptype = () => $('input[name=payment_type]:checked').value;
  function showPt() {
    const t = ptype();
    $$('[data-pt]').forEach((el) => (el.style.display = el.dataset.pt.split(' ').includes(t) && (!iade || el.dataset.pt.includes('pesin')) ? '' : 'none'));
    planEdited = false;
    buildPlan();
  }
  function buildPlan() {
    const t = ptype();
    const rate = isFx(docCur()) ? 0 : Number(String($('[name=late_fee_rate]').value).replace(',', '.')) || 0;
    const docDate = $('[name=date]').value || today();
    const down = t === 'pesin' ? 0 : Math.max(0, parseTL($('#down').value) || 0);
    const rest = total - down;
    $('#accwrap').style.display = t === 'pesin' || down > 0 ? '' : 'none';
    let rows = [];
    if (t === 'vadeli') rows = [{ due_date: $('[name=due_date]').value, amount: rest }];
    if (t === 'taksitli') {
      const n = Math.max(1, Math.floor(Number($('[name=installment_count]').value) || 1));
      const first = $('[name=first_due_date]').value || today();
      const iv = $('[name=interval]').value;
      const base = Math.floor(rest / n);
      for (let i = 0; i < n; i++) {
        let due = first;
        if (iv === 'ay') due = addMonths(first, i);
        else { const d = new Date(first + 'T00:00:00'); d.setDate(d.getDate() + (iv === 'hafta' ? 7 : 14) * i); due = d.toISOString().slice(0, 10); }
        rows.push({ due_date: due, amount: base + (i === n - 1 ? rest - base * n : 0) });
      }
    }
    if (rate) {
      rows = rows.map((r) => {
        const days = (new Date(r.due_date) - new Date(docDate)) / 86400000;
        return { ...r, amount: r.amount + Math.round(r.amount * rate / 100 * Math.max(0, days) / 30) };
      });
    }
    renderPlan(rows, down, docDate);
  }
  let planDown = 0;
  function renderPlan(rows, down, docDate) {
    planDown = down;
    const sum = rows.reduce((s, r) => s + r.amount, 0) + down;
    $('#plan').innerHTML = `<div class="table-wrap"><table><thead><tr><th>No</th><th>Vade tarihi</th><th class="num">Tutar</th></tr></thead><tbody>
      ${down > 0 ? `<tr><td>Peşinat</td><td>${fd(docDate)}</td><td class="num">${tl(down)}</td></tr>` : ''}
      ${rows.map((r, i) => `<tr data-row><td>${i + 1}</td><td><input type="date" data-due value="${r.due_date}" style="width:160px"></td><td class="num"><input class="num" data-amt value="${tl(r.amount)}" style="width:140px"></td></tr>`).join('')}
      </tbody><tfoot><tr><td colspan="2">Toplam</td><td class="num" id="plansum">${tl(sum)}</td></tr></tfoot></table></div>`;
    $$('#plan input').forEach((i) => (i.oninput = () => {
      planEdited = true;
      $('#plansum').textContent = tl(planDown + $$('#plan [data-amt]').reduce((s, x) => s + (parseTL(x.value) || 0), 0));
    }));
  }
  ['installment_count', 'first_due_date', 'interval', 'due_date', 'late_fee_rate', 'date', 'down_payment'].forEach((n) => {
    const el = $(`[name=${n}]`); el.oninput = el.onchange = () => { planEdited = false; buildPlan(); };
  });
  $$('input[name=payment_type]').forEach((r) => (r.onchange = showPt));
  $('#addline').onclick = () => addLine();
  $('#party').onchange = showParty;
  // Barkod okuyucu kodu yazıp Enter basar: aynı kart varsa miktarı artar, yoksa yeni satır açılır
  if ($('#barkod')) $('#barkod').onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = e.target.value.trim(), p = prods.find((x) => x.barcode === code);
    e.target.value = '';
    if (!code) return;
    if (!p) return toast(`Barkod bulunamadı: ${code}`, true);
    const same = $$('tr', lines).find((tr) => tr.dataset.pid === String(p.id));
    if (same) { const i = $('[data-k=quantity]', same); i.value = String((Number(i.value.replace(',', '.')) || 0) + 1).replace('.', ','); } else {
      const empty = $$('tr', lines).find((tr) => !$('[data-k=description]', tr).value.trim());
      if (!empty) addLine();
      const tr = empty || lines.lastElementChild, d = $('[data-k=description]', tr);
      d.value = prodLabel(p); d.dispatchEvent(new Event('input'));
    }
    recalc();
  };
  $('#newparty').onclick = () => partyForm({ type: buyer ? 'musteri' : 'tedarikci' }, async (newId) => {
    const pl = await parties(true);
    plist.splice(0, plist.length, ...pl);
    $('#party').innerHTML = partyOptions(pl).map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
    $('#party').value = newId;
  });
  if (ex || src) $('#whon').checked = (ex || src).lines.some((l) => l.withholding_code);
  showWh();
  if (ex) {
    ex.lines.forEach((l) => addLine(l));
    showPt();
    recalc();
    // Kayıtlı ödeme planını aynen göster
    if (ex.payment_type !== 'pesin') {
      renderPlan(exInst.map((i) => ({ due_date: i.due_date, amount: i.amount })), ex.down_payment || 0, ex.date);
      planEdited = true;
      planFromEx = true; exBase = total;
    }
  } else {
    if (src) src.lines.forEach((l) => addLine(l)); else addLine(kf ? { description: `Kur farkı (${kf.cur})`, unit_price: kfNet(20), vat_rate: 20 } : {});
    showPt();
    recalc();
  }

  const refreshRate = bindRate(main, { cur: docCur, date: () => $('[name=date]').value || today(), onChange: showTL, saved: keepRate && isFx(startCur) });
  $('[name=currency]').onchange = () => {
    const a = $('[name=account_id]'), old = a.value;
    const list = accountOptions(accs, null, ['TRY', docCur()]);
    a.innerHTML = list.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('');
    const same = isFx(docCur()) && accs.find((x) => x.currency === docCur());
    a.value = same ? same.id : list.some(([v]) => String(v) === old) ? old : list[0]?.[0];
    planEdited = false; planFromEx = false;
    refreshRate(); recalc();
  };
  $('[name=date]').addEventListener('change', () => { if (!(iade && q.kaynak)) refreshRate(); });

  $('#save').onclick = async () => {
    const err = $('#err');
    err.classList.remove('show');
    try {
      const v = formValues(main);
      const body = {
        kind, party_id: v.party_id, date: v.date, doc_no: v.doc_no, description: v.description,
        lines: readLines().filter((l) => l.description || l.unit_price),
        payment_type: v.payment_type, account_id: v.account_id, due_date: v.due_date, down_payment: v.payment_type === 'pesin' ? 0 : v.down_payment,
        installment_count: v.installment_count, first_due_date: v.first_due_date, interval: v.interval,
        late_fee_rate: Number(String(v.late_fee_rate || '').replace(',', '.')) || 0,
        ext_uuid: ex ? undefined : q.ettn || undefined,
        quote_id: ex ? undefined : q.teklif || undefined,
        despatch_ids: !ex && q.irsaliye ? src.ids : undefined,
        currency: docCur(), rate: isFx(docCur()) ? v.rate : 1, fx_diff: kf ? kf.cur : undefined,
        is_return: iade ? 1 : 0, return_ref: v.return_ref, return_ref_date: v.return_ref_date,
      };
      if (qt) {
        const r = await api(ex ? 'PUT' : 'POST', '/teklifler' + (ex ? '/' + ex.id : ''), { ...body, kind: q.tip, valid_until: v.valid_until });
        toast('Kaydedildi.');
        location.hash = '#/teklif/' + r.id;
        return;
      }
      if (v.payment_type !== 'pesin' && !iade) {
        body.installments = $$('#plan tbody tr[data-row]').map((tr) => ({ due_date: $('[data-due]', tr).value, amount: parseTL($('[data-amt]', tr).value) }));
      }
      $('#save').disabled = true;
      const r = ex ? await PUT('/belgeler/' + ex.id, body) : await POST('/belgeler', body);
      invalidate();
      if (r.uyarilar && r.uyarilar.length) toast('Kaydedildi. Dikkat, stok eksiye düştü: ' + r.uyarilar.join(' '), true); else toast('Kaydedildi.');
      location.hash = '#/belge/' + r.id + (kind === 'satis' && q.fatura ? '?fatura=1' : '');
    } catch (e) {
      err.textContent = e.message;
      err.classList.add('show');
      window.scrollTo(0, 0);
    } finally {
      $('#save').disabled = false;
    }
  };
}

route(/^\/belge\/(\d+)$/, async (main, m, q) => {
  const d = await GET('/belgeler/' + m[1]);
  const ret = !!d.is_return;
  const fx = isFx(d.currency); // dövizli belgede tablo döviz, altında TL karşılıkları
  const fsum = (k) => d.lines.reduce((t, l) => t + (l[k] || 0), 0);
  main.innerHTML = `<h1>${esc(d.kind_name)} ${esc(d.doc_no || '#' + d.id)} ${d.cancelled ? '<span class="badge karsiliksiz">Silindi</span>' : ''}
    <span class="actions">${d.kind === 'satis' && !d.cancelled ? (d.invoice ? `<a class="btn primary" href="#/fatura/${d.invoice.id}">Faturayı gör${d.invoice.gib_no ? ' (' + esc(d.invoice.gib_no) + ')' : ''}</a>` : `<button class="primary" id="mkinv">${ret ? 'İade faturası' : 'Fatura'} oluştur</button>`) : ''}
      ${d.kind === 'satis' && !d.cancelled && !d.despatches.length && !d.fx_diff ? `<a class="btn" href="#/irsaliye/yeni/sevk?belge=${d.id}">İrsaliye hazırla</a>` : ''}
      ${ret || d.cancelled ? '' : `<a class="btn" href="#/belge/yeni/${d.kind === 'satis' ? 'alis' : 'satis'}?iade=1&kaynak=${d.id}">İade</a>`}
      ${ret || d.cancelled || d.fx_diff ? '' : `<a class="btn" href="#/belge/yeni/${d.kind}?kopya=${d.id}">Kopyala</a>${d.payment_type !== 'taksitli' && !d.down_payment ? '<button id="repeat">Tekrarla</button>' : ''}`}
      <button onclick="print()">Yazdır</button>${d.cancelled ? '' : `<a class="btn" href="#/belge/${d.id}/duzenle">Düzenle</a><button class="danger" id="cancel">Sil</button>`}</span></h1>
    <div class="card"><div class="kv">
      <div>Cari</div><div><a href="#/cari/${d.party_id}">${esc(d.party_name)}</a></div>
      <div>Tarih</div><div>${fd(d.date)}</div>
      ${fx ? `<div>Para birimi</div><div>${esc(CURRENCY[d.currency])}, kur ${rateText(d.rate)}</div>` : ''}${d.fx_diff ? `<div>Kur farkı</div><div>${esc(d.fx_diff)} hesabının kur farkı</div>` : ''}
      ${ret ? `<div>İade edilen fatura</div><div>${esc(d.return_ref || '-')}${d.return_ref_date ? ' – ' + fd(d.return_ref_date) : ''}</div>` : ''}
      <div>${ret ? 'İade tutarı' : 'Ödeme şekli'}</div><div>${ret ? (d.payment_type === 'pesin' ? 'Parası hemen ödendi' : 'Cari hesaptan düşüldü') : ptypeName[d.payment_type]}${d.down_payment ? ` – peşinat ${fx ? curMoney(d.fx_down, d.currency) : tl(d.down_payment, true)}` : ''}${d.late_fee ? ` – vade farkı %${d.late_fee_rate} aylık: ${tl(d.late_fee, true)}` : ''}</div>
      ${d.despatches.length ? `<div>İrsaliye</div><div>${d.despatches.map((x) => `<a href="#/irsaliye/${x.id}">${esc(x.no)}</a> (${fd(x.date)})`).join(', ')}</div>` : ''}
      ${d.description ? `<div>Açıklama</div><div>${esc(d.description)}</div>` : ''}
    </div></div>
    ${table(['Açıklama', { t: 'Miktar', num: 1 }, 'Birim', { t: 'Birim fiyat', num: 1 }, { t: 'İsk. %', num: 1 }, { t: 'KDV %', num: 1 }, { t: 'Tutar', num: 1 }],
      d.lines.map((l) => `<tr><td>${l.product_id ? `<a href="#/stoklar/${l.product_id}">${esc(l.description)}</a>` : esc(l.description)}</td><td class="num">${l.quantity.toLocaleString('tr-TR')}</td><td>${esc(l.unit)}</td><td class="num">${tl(fx ? l.fx_unit_price : l.unit_price)}</td>
        <td class="num">${l.discount_rate || ''}</td><td class="num">${l.vat_rate}${l.withholding_code ? `<div class="muted" style="font-size:11px">Tevkifat ${l.withholding_rate}/10 (${esc(l.withholding_code)})</div>` : ''}</td><td class="num">${tl(fx ? l.fx_net : l.net_amount)}</td></tr>`))}
    <div class="summary"><table>${fx ? `<tr><td></td><td class="num"><b>${d.currency}</b></td><td class="num"><b>TL</b></td></tr>` : ''}
      <tr><td>KDV hariç</td>${fx ? `<td class="num">${tl(fsum('fx_net'))}</td>` : ''}<td class="num">${tl(d.net_total)}</td></tr><tr><td>KDV</td>${fx ? `<td class="num">${tl(fsum('fx_vat'))}</td>` : ''}<td class="num">${tl(d.vat_total)}</td></tr>
      ${d.withheld_total ? `<tr><td>Tevkif edilen KDV</td>${fx ? `<td class="num">-${tl(fsum('fx_withheld'))}</td>` : ''}<td class="num">-${tl(d.withheld_total)}</td></tr>` : ''}
      ${d.late_fee ? `<tr><td>Vade farkı</td><td class="num">${tl(d.late_fee)}</td></tr>` : ''}
      <tr class="total"><td>Genel toplam</td>${fx ? `<td class="num">${curMoney(d.fx_total, d.currency)}</td>` : ''}<td class="num">${tl(d.total, true)}</td></tr></table></div>
    ${ret ? '' : `<h2>Ödeme planı</h2>
    ${table(['No', 'Vade', ...(fx ? [{ t: `Tutar (${d.currency})`, num: 1 }] : []), { t: fx ? 'TL karşılığı' : 'Tutar', num: 1 }, { t: 'Ödenen', num: 1 }, { t: 'Kalan', num: 1 }, 'Durum'],
      d.installments.map((i) => {
        const u = i.remaining <= 0 ? 'ok' : i.due_date < today() ? 'gecikmis' : i.due_date === today() ? 'bugun' : 'ileri';
        const no = d.down_payment ? (i.no === 1 ? 'Peşinat' : i.no - 1) : i.no;
        return `<tr><td>${no}</td><td>${fd(i.due_date)}</td>${fx ? `<td class="num">${tl(i.fx_amount)}</td>` : ''}<td class="num">${tl(i.amount)}</td><td class="num">${tl(i.paid)}</td><td class="num">${tl(i.remaining)}</td>
        <td><span class="badge ${u}">${i.remaining <= 0 ? 'Kapandı' : i.paid > 0 ? 'Kısmen ödendi' : urgencyName[u] || 'Açık'}</span></td></tr>`;
      }))}
    <p class="muted">Tahsilat ve ödemeler, carinin en eski vadeli taksitinden başlayarak otomatik kapatılır.</p>`}
    ${d.cancelled || ret ? '' : `<div class="toolbar"><button class="primary" id="pay">${d.kind === 'satis' ? 'Tahsilat gir' : 'Ödeme gir'}</button></div>`}`;
  if ($('#repeat')) $('#repeat').onclick = () => repeatForm(d);
  if ($('#mkinv')) { $('#mkinv').onclick = () => invoiceCreateForm(d.id); if (q.fatura) invoiceCreateForm(d.id); }
  if (!d.cancelled) {
    $('#cancel').onclick = () => deleteDocument(d.id, () => { location.hash = ret ? '#/iadeler' : '#/belgeler/' + d.kind; });
    const open = d.installments.find((i) => i.remaining > 0);
    if ($('#pay')) $('#pay').onclick = () => paymentForm({ direction: d.kind === 'satis' ? 'tahsilat' : 'odeme', party_id: d.party_id, amount: open ? open.remaining : 0, ...(fx ? { fx_cur: d.currency, fx_pay: open ? Math.round(open.remaining / d.rate) : 0 } : {}) });
  }
});

// ============================================================ Tekrarlayan satış ve alışlar
const EVERY = [[1, 'Her ay'], [2, 'İki ayda bir'], [3, 'Üç ayda bir'], [6, 'Altı ayda bir'], [12, 'Yılda bir']];
function repeatForm(d) {
  modal({
    title: `${d.kind_name} tekrarlansın`,
    body: `<p class="muted" style="margin-top:0">Aylık bakım, abonelik, kira gibi düzenli ${d.kind === 'satis' ? 'satışlar' : 'alışlar'} için. Günü gelince ana sayfada uyarı görünür, tek düğmeyle belge oluşur.</p><div class="grid">
      ${field('Ne sıklıkla?', sel('months', EVERY, 1))}${field('Sıradaki belgenin tarihi *', dateInp('next_date', addMonths(d.date, 1)))}${field('Bitiş tarihi (isteğe bağlı)', dateInp('end_date', ''))}</div>`,
    onSave: async (el, close) => { await POST('/tekrarlar', { document_id: d.id, ...formValues(el) }); close(); toast('Tekrar tanımlandı.'); location.hash = '#/tekrarlar'; },
  });
}
route(/^\/tekrarlar$/, async (main) => {
  const list = await GET('/tekrarlar');
  const due = list.filter((r) => r.due);
  main.innerHTML = `<h1>Tekrarlayan Satış ve Alışlar <span class="actions">${due.length ? `<button class="primary" id="run">Günü gelenleri oluştur (${due.length})</button>` : ''}</span></h1>
    ${table(['Sıradaki tarih', 'Tür', 'Cari', 'Konu', { t: 'Tutar', num: 1 }, 'Sıklık', 'Bitiş', 'Durum', ''], list.map((r) => `<tr><td>${fd(r.next_date)}</td><td>${r.kind === 'satis' ? 'Satış' : 'Alış'}</td><td><a href="#/cari/${r.party_id}">${esc(r.party_name)}</a></td><td><a href="#/belge/${r.document_id}">${esc(r.description || r.first_line)}</a></td>
      <td class="num">${isFx(r.currency) ? curMoney(r.fx_total, r.currency) : tl(r.total)}</td><td>${esc((EVERY.find(([k]) => k === r.months) || [])[1])}</td><td>${r.end_date ? fd(r.end_date) : ''}</td>
      <td><span class="badge ${r.doc_cancelled ? 'karsiliksiz' : r.done ? '' : r.due ? 'bugun' : 'ileri'}">${r.doc_cancelled ? 'Örnek belge silinmiş' : r.done ? 'Bitti' : r.due ? 'Günü geldi' : 'Bekliyor'}</span></td><td class="num"><button class="small danger" data-del="${r.id}">Tekrarı kaldır</button></td></tr>`),
      { empty: 'Tekrarlayan belge yok. Bir satışı ya da alışı açıp "Tekrarla" düğmesine basın.' })}
    <p class="muted">Yeni belge, en son oluşan belgenin aynısıdır; fiyatı değiştirmek için son belgeyi düzenlemeniz yeterlidir. Tekrarı kaldırmak, oluşmuş belgeleri silmez.</p>`;
  if ($('#run')) $('#run').onclick = async (e) => {
    e.target.disabled = true;
    try { const x = await POST('/tekrarlar/olustur'); invalidate(); toast(`${x.ids.length} belge oluşturuldu.`); reload(); } catch (err) { toast(err.message, true); e.target.disabled = false; }
  };
  $$('[data-del]').forEach((b) => (b.onclick = () => confirmBox('Tekrar kaldırılsın mı? Oluşmuş belgeler silinmez.', async () => { await DEL('/tekrarlar/' + b.dataset.del); reload(); }, 'Kaldır')));
});

// ============================================================ Tahsilat / Ödeme
async function paymentForm(pre = {}) {
  const [plist, accs] = await Promise.all([parties(true), accounts()]);
  const editFx = !!pre.id && isFx(pre.account_currency);
  const wantAcc = pre.account_id || (pre.fx_cur && accs.find((a) => a.currency === pre.fx_cur)?.id) || accs.find((a) => a.currency === 'TRY')?.id || accs[0]?.id;
  modal({
    title: (pre.id ? 'Düzenle – ' : '') + (pre.direction === 'odeme' ? 'Ödeme' : 'Tahsilat'),
    body: `<div class="grid">
      ${field('İşlem', sel('direction', [['tahsilat', 'Tahsilat (para girişi)'], ['odeme', 'Ödeme (para çıkışı)']], pre.direction || 'tahsilat'))}
      ${field('Cari *', sel('party_id', partyOptions(plist), pre.party_id || ''), 'wide')}
      ${field('Tarih', dateInp('date', pre.date || today()))}
      ${field('Kasa / banka hesabı', sel('account_id', accountOptions(accs, null, '*'), wantAcc))}
      <div data-target style="display:none">${field('Carinin hangi hesabından düşülecek?', '<select name="doviz_hesabi"></select>')}</div>
      ${field('Tutar *', money('amount', editFx ? pre.fx_amount : pre.amount || 0))}
      ${rateField(pre.id && isFx(pre.currency) ? pre.rate : 0)}
      <div data-fxamt style="display:none">${field('Kapanacak döviz tutarı', money('fx_amount', pre.id && !editFx ? pre.fx_amount : pre.fx_pay || 0))}</div>
      ${field('Açıklama', inp('description', pre.description || ''), 'wide')}</div>
      <p class="muted" data-eq></p>
      <p class="muted">Çekle tahsilat veya ödeme için Çekler ekranını kullanın.</p>`,
    onOpen: (el) => {
      const g = (n) => $(`[name=${n}]`, el);
      const acc = () => accs.find((a) => String(a.id) === g('account_id').value) || {};
      const amtLabel = g('amount').closest('.field').querySelector('label');
      let want = pre.id ? (pre.fx_party ? pre.currency : 'TRY') : pre.fx_cur;
      let last = pre.fx_cur && !pre.id ? 'fx' : 'tl'; // kur değişince hangi tutar sabit kalsın
      const cur = () => (isFx(acc().currency) ? acc().currency : g('doviz_hesabi').value || 'TRY');
      const calc = () => {
        const rate = parseRate(g('rate').value), a = parseTL(g('amount').value) || 0, f = parseTL(g('fx_amount').value) || 0;
        const accFx = isFx(acc().currency), tarFx = isFx(g('doviz_hesabi').value);
        $('[data-fxamt]', el).style.display = !accFx && tarFx ? '' : 'none';
        amtLabel.textContent = accFx ? `Tutar (${acc().currency}) *` : tarFx ? 'Tutar (TL) *' : 'Tutar *';
        if (!accFx && tarFx && rate) {
          if (last === 'fx') g('amount').value = tlInput(Math.round(f * rate)); else g('fx_amount').value = tlInput(Math.round(a / rate));
        }
        $('[data-eq]', el).textContent = accFx && rate && a ? `TL karşılığı ${tl(Math.round(a * rate), true)}.${tarFx ? '' : ' Carinin TL hesabından bu tutar düşülür.'}` : '';
      };
      const rate = bindRate(el, { cur, date: () => g('date').value || today(), onChange: calc, saved: !!pre.id && isFx(pre.currency) });
      const targets = () => {
        const p = plist.find((x) => String(x.id) === g('party_id').value);
        const list = isFx(acc().currency) ? [acc().currency, 'TRY'] : ['TRY', ...new Set([...(p?.fx || []).map((x) => x.currency), ...(isFx(want) ? [want] : [])])];
        const keep = want && list.includes(want) ? want : list.includes(g('doviz_hesabi').value) && g('doviz_hesabi').value ? g('doviz_hesabi').value : list[0];
        g('doviz_hesabi').innerHTML = list.map((c) => `<option value="${c}" ${c === keep ? 'selected' : ''}>${isFx(c) ? `${c} hesabı` : 'TL hesabı'}</option>`).join('');
        $('[data-target]', el).style.display = list.length > 1 ? '' : 'none';
        rate();
      };
      if (pre.fx_cur && isFx(acc().currency)) g('amount').value = tlInput(pre.fx_pay);
      g('account_id').onchange = () => { if (want !== pre.fx_cur) want = null; targets(); };
      g('party_id').onchange = () => { want = null; targets(); };
      g('doviz_hesabi').onchange = () => { want = g('doviz_hesabi').value; rate(); };
      g('date').onchange = rate;
      g('amount').addEventListener('input', () => { last = 'tl'; calc(); });
      g('fx_amount').addEventListener('input', () => { last = 'fx'; calc(); });
      targets();
    },
    onSave: async (el, close) => {
      if (pre.id) await PUT('/odemeler/' + pre.id, formValues(el)); else await POST('/odemeler', formValues(el));
      invalidate(); close(); toast('Kaydedildi.'); reload();
    },
  });
}

// Tahsilat makbuzu / tediye (ödeme) makbuzu çıktısı
async function printReceipt(x, methodName) {
  const [f, p, words] = await Promise.all([GET('/ayarlar'), GET('/cariler/' + x.party_id), GET('/yaziyla?' + new URLSearchParams(isFx(x.account_currency) ? { tutar: x.fx_amount, doviz: x.account_currency } : { tutar: x.amount }))]);
  const tah = x.direction === 'tahsilat';
  printEl(`<div class="paper">${paperHead(f, tah ? 'TAHSİLAT MAKBUZU' : 'TEDİYE (ÖDEME) MAKBUZU', `Tarih: ${fd(x.date)}<br>Makbuz no: ${x.id}`)}
    <table class="paper-kv"><tr><td>${tah ? 'Tahsil edilen' : 'Ödeme yapılan'}</td><td><b>${esc(p.name)}</b>${p.tax_no ? ` (${esc(p.tax_no)})` : ''}</td></tr>
      <tr><td>Ödeme şekli</td><td>${esc(methodName[x.method])}${x.account_name ? ' – ' + esc(x.account_name) : ''}</td></tr>
      ${x.description ? `<tr><td>Açıklama</td><td>${esc(x.description)}</td></tr>` : ''}
      <tr><td>Tutar</td><td><b class="paper-amount">${isFx(x.account_currency) ? curMoney(x.fx_amount, x.currency) : tl(x.amount, true)}</b><br>${esc(words.yazi)}${isFx(x.currency) ? `<br>Kur: 1 ${esc(x.currency)} = ${rateText(x.rate)} TL, karşılığı ${isFx(x.account_currency) ? tl(x.amount, true) : curMoney(x.fx_amount, x.currency)}` : ''}</td></tr></table>
    <div class="paper-sign"><div>Teslim eden<br><br><br>........................</div><div>Teslim alan<br><br><br>........................</div></div></div>`);
}

// Borç hatırlatma: hazır metni WhatsApp ya da e-posta programında açar, gönderen kullanıcıdır
async function remindForm(partyId, amount, lateDays) {
  const [p, f] = await Promise.all([GET('/cariler/' + partyId), GET('/ayarlar')]);
  const text = `Sayın ${p.name},\n\n${amount ? `${lateDays > 0 ? 'Vadesi geçmiş' : 'Vadesi gelen'} ${tl(amount, true)} tutarında ödemeniz bulunmaktadır.` : `Hesabınızda ${tl(Math.max(0, p.balance), true)} bakiye bulunmaktadır.`} Ödemenizi yaptıysanız bu mesajı dikkate almayınız.\n\nBilginize sunar, iyi çalışmalar dileriz.\n${f.firma_unvan || ''}`;
  modal({
    title: 'Ödeme hatırlatması',
    body: `<div class="grid">${field('Telefon', inp('phone', p.phone || ''))}${field('E-posta', inp('email', p.email || ''))}${field('Mesaj', `<textarea name="text" rows="8">${esc(text)}</textarea>`, 'wide')}</div>
      <div class="toolbar"><button class="primary" type="button" data-wa>WhatsApp'ta aç</button><button type="button" data-mail>E-posta olarak aç</button><button type="button" data-copy>Metni kopyala</button></div>
      <p class="muted">Program mesajı kendisi göndermez; seçtiğiniz uygulamada hazır açar, siz gönderirsiniz.</p>`,
    onOpen: (el) => {
      const v = (n) => $(`[name=${n}]`, el).value;
      $('[data-wa]', el).onclick = () => {
        let no = v('phone').replace(/\D/g, '').replace(/^0+/, '');
        if (/^5\d{9}$/.test(no)) no = '90' + no;
        if (!/^\d{11,15}$/.test(no)) return toast('Cep telefonunu yazın (ör. 0532 123 45 67).', true);
        window.open(`https://wa.me/${no}?text=${encodeURIComponent(v('text'))}`, '_blank', 'noopener');
      };
      $('[data-mail]', el).onclick = () => {
        if (!v('email').includes('@')) return toast('E-posta adresini yazın.', true);
        window.open(`mailto:${encodeURIComponent(v('email').trim())}?subject=${encodeURIComponent('Ödeme hatırlatması')}&body=${encodeURIComponent(v('text'))}`, '_blank', 'noopener');
      };
      $('[data-copy]', el).onclick = async () => { await navigator.clipboard.writeText(v('text')); toast('Metin kopyalandı.'); };
    },
  });
}

// Cari hesap mutabakat mektubu
async function reconcileForm(p) {
  const date = addDays(today().slice(0, 8) + '01', -1); // geçen ayın son günü
  modal({
    title: 'Cari hesap mutabakatı',
    body: `<div class="grid">${field('Bakiyenin tarihi', dateInp('date', date))}</div><p class="muted">Seçtiğiniz tarihteki bakiyeyi gösteren mutabakat mektubunu yazdırır ya da PDF olarak kaydeder. Mektubu cariye gönderip imzalı geri alırsınız.</p>`,
    saveText: 'Yazdır', f2: false,
    onSave: async (el, close) => {
      const v = formValues(el);
      if (!v.date) throw new Error('Tarih seçin.');
      const [f, st] = await Promise.all([GET('/ayarlar'), GET(`/cariler/${p.id}/ekstre?to=${v.date}`)]);
      const bal = st.rows.length ? st.rows[st.rows.length - 1].balance : 0;
      const words = await GET('/yaziyla?tutar=' + Math.abs(bal));
      const fxBal = (await Promise.all(p.fx.map((x) => GET(`/cariler/${p.id}/ekstre?to=${v.date}&doviz=${x.currency}`)))).map((s) => [s.currency, s.rows.length ? s.rows[s.rows.length - 1].balance : 0]).filter(([, n]) => n);
      close();
      printEl(`<div class="paper">${paperHead(f, 'CARİ HESAP MUTABAKATI', `Tarih: ${fd(today())}`)}
        <p><b>Sayın ${esc(p.name)}</b><br>${esc(p.address || '')} ${esc([p.district, p.city].filter(Boolean).join(' / '))}${p.tax_no ? `<br>${esc(p.tax_office || '')} ${esc(p.tax_no)}` : ''}</p>
        <p>${fd(v.date)} tarihi itibarıyla kayıtlarımıza göre cari hesabınız ${bal === 0 ? '<b>bakiye vermemektedir (0,00 ₺)</b>' : `<b>${tl(Math.abs(bal), true)}</b> (${esc(words.yazi)}) <b>${bal > 0 ? 'BORÇ' : 'ALACAK'}</b> bakiyesi vermektedir (${bal > 0 ? 'firmanız firmamıza borçludur' : 'firmamız firmanıza borçludur'})`}.</p>
        ${fxBal.length ? `<p>Bu bakiyenin içindeki döviz hesapları: ${fxBal.map(([c, n]) => `<b>${curMoney(Math.abs(n), c)}</b> ${n > 0 ? 'borç' : 'alacak'}`).join(', ')}.</p>` : ''}
        <p>Hesabınızla karşılaştırıp aşağıdaki bölümü doldurarak imzalı ve kaşeli olarak tarafımıza göndermenizi rica ederiz.</p>
        <div class="paper-sign"><div>${esc(f.firma_unvan || '')}<br><br><br>Kaşe / imza</div></div>
        <hr><p><b>CEVAP</b></p><p>☐ Mutabıkız.</p><p>☐ Mutabık değiliz. Kayıtlarımıza göre bakiye: ........................ ₺ &nbsp; borç / alacak. Hesap ekstremiz ektedir.</p>
        <div class="paper-sign"><div>${esc(p.name)}<br><br><br>Tarih / kaşe / imza</div></div></div>`);
    },
  });
}

route(/^\/odemeler$/, async (main, m, q) => {
  const per = periodOf(q);
  const list = (await GET('/odemeler?' + new URLSearchParams({ direction: q.yon || '' }))).filter((x) => inPeriod(per, x.date));
  const methodName = { nakit: 'Nakit', havale: 'Havale/EFT', kart: 'Kredi kartı', cek: 'Çek / senet', ciro: 'Ciro', karsiliksiz: 'Karşılıksız / protesto' };
  main.innerHTML = `<h1>Tahsilat ve Ödeme <span class="actions"><button id="csv">Excel'e aktar</button><button id="ode">+ Ödeme</button><button class="primary" id="tah">+ Tahsilat</button></span></h1>
    <div class="tabs"><a href="#/odemeler?${new URLSearchParams({ yil: q.yil || '', from: q.from || '', to: q.to || '' })}" class="${!q.yon ? 'active' : ''}">Tümü</a><a href="#/odemeler?${new URLSearchParams({ yon: 'tahsilat', yil: q.yil || '', from: q.from || '', to: q.to || '' })}" class="${q.yon === 'tahsilat' ? 'active' : ''}">Tahsilatlar</a><a href="#/odemeler?${new URLSearchParams({ yon: 'odeme', yil: q.yil || '', from: q.from || '', to: q.to || '' })}" class="${q.yon === 'odeme' ? 'active' : ''}">Ödemeler</a></div>
    ${yearBar('#/odemeler', q, per, { yon: q.yon })}
    ${table(['Tarih', 'İşlem', 'Cari', 'Şekli', 'Hesap', 'Açıklama', { t: 'Tutar', num: 1 }, ''],
      list.map((x) => `<tr><td>${fd(x.date)}</td><td>${x.direction === 'tahsilat' ? 'Tahsilat' : 'Ödeme'}</td><td><a href="#/cari/${x.party_id}">${esc(x.party_name)}</a></td>
        <td>${methodName[x.method]}</td><td>${esc(x.account_name || '')}</td><td>${esc(x.description || '')}</td>
        <td class="num ${x.direction === 'tahsilat' ? 'pos' : 'neg'}">${tl(x.amount)}${isFx(x.currency) ? `<br><small class="muted">${curMoney(x.fx_amount, x.currency)}</small>` : ''}</td>
        <td class="num" style="white-space:nowrap">${x.method === 'karsiliksiz' ? '' : `<button class="small" data-slip="${x.id}">Makbuz</button> `}${x.cheque_id || x.document_id ? '' : `<button class="small" data-edit="${x.id}">Düzenle</button> <button class="small danger" data-del="${x.id}">Sil</button>`}</td></tr>`))}`;
  bindYearBar('#/odemeler', { yon: q.yon });
  $$('[data-edit]').forEach((b) => (b.onclick = () => paymentForm(list.find((x) => String(x.id) === b.dataset.edit))));
  $$('[data-slip]').forEach((b) => (b.onclick = () => printReceipt(list.find((x) => String(x.id) === b.dataset.slip), methodName)));
  $('#tah').onclick = () => paymentForm({ direction: 'tahsilat' });
  $('#ode').onclick = () => paymentForm({ direction: 'odeme' });
  $$('[data-del]').forEach((b) => (b.onclick = () => confirmBox('Bu kayıt silinsin mi?', async () => { await DEL('/odemeler/' + b.dataset.del); invalidate(); reload(); })));
  $('#csv').onclick = () => exportExcel('Tahsilat ve Ödeme', ['Tarih', 'İşlem', 'Cari', 'Şekli', 'Hesap', 'Açıklama', 'Tutar'],
    list.map((x) => [fd(x.date), x.direction, x.party_name, methodName[x.method], x.account_name, x.description, csvMoney(x.amount)]));
});

// ============================================================ Çekler
async function chequeForm(pre = {}) {
  const [plist, accs] = await Promise.all([parties(), accounts()]);
  const alinan = pre.direction !== 'verilen';
  const senet = pre.instrument === 'senet', own = !alinan && !senet; // own: kendi çekimiz, numara seriden seçilir
  const banks = accs.filter((a) => a.type === 'banka');
  if (own && !banks.length) return toast('Önce Kasa ve Bankalar ekranından banka hesabı ekleyin.', true);
  // Banka seçilmemişse boş çek numarası olan ilk banka gelir
  const withFree = !own || pre.account_id ? null : (await GET('/cek-serileri')).find((b) => b.free);
  const bankId = pre.account_id || withFree?.account_id || banks[0]?.id;
  modal({
    title: (pre.id ? 'Düzenle – ' : '') + `${alinan ? 'Alınan' : 'Verilen'} ${senet ? 'senet' : 'çek'}`,
    body: `<input type="hidden" name="direction" value="${alinan ? 'alinan' : 'verilen'}"><input type="hidden" name="instrument" value="${senet ? 'senet' : 'cek'}"><div class="grid">
      ${!own ? '' : field('Çek defterinin bankası *', sel('account_id', accountOptions(accs, ['banka']), bankId)) + field('Çek no *', '<select name="serial_no"></select>') + '<div class="wide" id="serihint"></div>'}
      ${field(`${senet ? 'Senedi' : 'Çeki'}${alinan ? ' veren cari *' : `${senet ? '' : 'n'} ${senet ? 'verdiğimiz' : 'verildiği'} cari *`}`, sel('party_id', partyOptions(plist), pre.party_id || ''), 'wide')}
      ${field(alinan ? 'Alınma tarihi' : 'Verilme tarihi', dateInp('issue_date', pre.issue_date || today()))}
      ${field('Vade tarihi *', dateInp('due_date', pre.due_date || addMonths(today(), 1)))}
      ${field('Tutar *', money('amount', pre.amount || 0))}
      ${senet ? field('Senet no', inp('serial_no', pre.serial_no || '')) + (alinan ? field('Borçlu (keşideci)', inp('drawer', pre.drawer || '')) : '') : ''}
      ${alinan && !senet ? field('Çek seri no', inp('serial_no', pre.serial_no || '')) + field('Banka', inp('bank', pre.bank || '')) + field('Şube', inp('branch', pre.branch || '')) + field('Keşideci', inp('drawer', pre.drawer || '', 'placeholder="Çeki yazan kişi/firma"')) : ''}
      ${field('Not', inp('notes', pre.notes || ''), 'wide')}</div>`,
    onOpen: !own ? null : (el) => bindChequeNumbers(el, pre),
    onSave: async (el, close) => {
      const v = formValues(el);
      if (own) v.bank = accs.find((a) => String(a.id) === String(v.account_id))?.name;
      if (pre.id) await PUT('/cekler/' + pre.id, v); else await POST('/cekler', v);
      invalidate(); close(); toast(senet ? 'Senet kaydedildi.' : 'Çek kaydedildi.');
      if (location.hash.startsWith('#/cekler')) location.hash = '#/cekler/' + (alinan ? 'alinan' : 'verilen'); reload();
    },
  });
}

// Verilen çek formu: seçilen bankanın çek serilerindeki kullanılmamış numaralar listelenir, sıradaki numara seçili gelir.
async function bindChequeNumbers(el, pre) {
  const bank = $('[name=account_id]', el), no = $('[name=serial_no]', el), hint = $('#serihint', el);
  const load = async (want) => {
    const accId = bank.value;
    const books = await GET('/cek-serileri/bos?' + new URLSearchParams({ account_id: accId, haric: pre.id || '' }));
    if (bank.value !== accId) return; // bu arada başka banka seçildi
    const all = books.flatMap((b) => b.numbers);
    // Çek serileri eklenmeden önce girilmiş çekin numarası seride olmayabilir; olduğu gibi korunur
    const legacy = pre.id && String(pre.account_id) === accId && !all.includes(pre.serial_no || '');
    no.innerHTML = (legacy ? `<option value="${esc(pre.serial_no || '')}">${esc(pre.serial_no || 'Numarasız')}</option>` : '')
      + books.filter((b) => b.numbers.length).map((b) => `<optgroup label="Seri ${esc(b.name)} (${b.numbers.length} boş)">${b.numbers.map((n) => `<option>${esc(n)}</option>`).join('')}</optgroup>`).join('');
    const pick = [want, String(pre.account_id) === accId ? pre.serial_no : null].find((x) => x && all.includes(x));
    if (pick) no.value = pick;
    no.disabled = !no.options.length;
    hint.innerHTML = no.options.length
      ? `<span class="muted">Sıradaki boş numara seçili gelir; kullanılmış numaralar listede çıkmaz.</span> <a href="#" data-addbook>Yeni çek serisi ekle</a>`
      : `<div class="warn-box" style="margin:0">${books.length ? 'Bu bankanın çek serilerinde boş numara kalmadı.' : 'Bu bankaya henüz çek serisi girilmemiş.'} Çek numarası seçebilmek için önce çek karnesinin başlangıç ve bitiş numarasını girin.<br><button type="button" class="small primary" style="margin-top:8px" data-addbook>+ Çek serisi ekle</button></div>`;
    $('[data-addbook]', hint).onclick = (e) => {
      e.preventDefault();
      chequeBookForm({ account_id: Number(accId) }, async (start) => load(start));
    };
  };
  bank.onchange = () => load().catch((e) => toast(e.message, true));
  await load();
}

// Çek serisi (karne) ekleme / düzenleme. after(ilk numara) verilirse kayıttan sonra ekran yenilenmez, o çağrılır.
function chequeBookForm(b, after) {
  const pad = (n) => (n == null ? '' : String(n).padStart(b.digits || 0, '0'));
  modal({
    title: b.id ? 'Çek serisini düzenle' : 'Yeni çek serisi',
    body: `<p class="muted" style="margin-top:0">Bankadan aldığınız çek karnesinin ilk ve son yaprağındaki numaraları yazın.</p><div class="grid">
      ${field('Seri harfi (varsa)', inp('prefix', b.prefix || '', 'placeholder="ör. A" maxlength="10"'))}
      ${field('Başlangıç çek no *', inp('start_no', pad(b.start_no), 'inputmode="numeric" placeholder="ör. 0012301"'))}
      ${field('Bitiş çek no *', inp('end_no', pad(b.end_no), 'inputmode="numeric" placeholder="ör. 0012325"'))}
      ${field('Karnenin alındığı tarih', dateInp('received_date', b.id ? b.received_date || '' : today()))}
      ${field('Not', inp('notes', b.notes || ''), 'wide')}</div><p id="yaprak" style="margin-bottom:0"></p>`,
    onOpen: (el) => {
      const show = () => {
        const [s, e] = ['start_no', 'end_no'].map((n) => $(`[name=${n}]`, el).value.trim());
        const n = /^\d+$/.test(s) && /^\d+$/.test(e) ? Number(e) - Number(s) + 1 : 0;
        $('#yaprak', el).innerHTML = n > 0 ? `Bu seride <b>${n}</b> çek yaprağı var.` : '';
      };
      el.addEventListener('input', show); show();
    },
    onSave: async (el, close) => {
      const v = { ...formValues(el), account_id: b.account_id };
      if (b.id) await PUT('/cek-serileri/' + b.id, v); else await POST('/cek-serileri', v);
      close(); toast('Çek serisi kaydedildi.');
      if (after) {
        const list = await GET('/cek-serileri?account_id=' + b.account_id);
        await after(list[list.length - 1]?.next_serial);
      } else reload();
    },
  });
}

// Banka kartındaki çek serileri bölümü
function chequeBooksHtml(books) {
  return `<div class="card" id="cekserileri"><h2 style="margin-top:0">Çek serileri <span class="actions" style="float:right"><button class="small primary" id="newbook">+ Çek serisi ekle</button></span></h2>
    <p class="muted">Bankadan aldığınız çek karnelerini buraya girin. Verilen çek kaydında çek numarası bu serilerden seçilir; kullanılan numara bir daha seçilemez.</p>
    ${table(['Seri', 'Alındığı tarih', { t: 'Yaprak', num: 1 }, { t: 'Kullanılan', num: 1 }, { t: 'İptal', num: 1 }, { t: 'Kalan', num: 1 }, 'Sıradaki no', ''],
      books.map((b) => `<tr><td><a href="#/cek-serisi/${b.id}"><b>${esc(b.start_serial)} – ${esc(b.end_serial)}</b></a>${b.notes ? `<div class="muted" style="font-size:12px">${esc(b.notes)}</div>` : ''}</td><td>${fd(b.received_date)}</td>
        <td class="num">${b.total}</td><td class="num">${b.used}</td><td class="num">${b.voided}</td><td class="num"><b>${b.free}</b></td><td>${esc(b.next_serial || 'Bitti')}</td>
        <td class="num" style="white-space:nowrap"><a class="btn small" href="#/cek-serisi/${b.id}">Çekleri gör</a> <button class="small" data-bookedit="${b.id}">Düzenle</button>${b.used ? '' : ` <button class="small danger" data-bookdel="${b.id}">Sil</button>`}</td></tr>`),
      { empty: 'Henüz çek serisi girilmemiş.' })}</div>`;
}
function bindChequeBooks(books, accountId) {
  $('#newbook').onclick = () => chequeBookForm({ account_id: accountId });
  $$('[data-bookedit]').forEach((x) => (x.onclick = () => chequeBookForm(books.find((b) => String(b.id) === x.dataset.bookedit))));
  $$('[data-bookdel]').forEach((x) => (x.onclick = () => confirmBox('Bu çek serisi silinsin mi?', async () => { await DEL('/cek-serileri/' + x.dataset.bookdel); reload(); }, 'Sil')));
}

route(/^\/cek-serisi\/(\d+)$/, async (main, m) => {
  const b = await GET('/cek-serileri/' + m[1]);
  main.innerHTML = `<h1>Çek serisi ${esc(b.start_serial)} – ${esc(b.end_serial)}</h1>
    <p class="muted">${esc(b.account_name)}</p>
    <div class="cards"><div class="stat"><div class="label">Yaprak</div><div class="value">${b.total}</div></div><div class="stat"><div class="label">Kullanılan</div><div class="value">${b.used}</div></div>
      <div class="stat"><div class="label">İptal</div><div class="value">${b.voided}</div></div><div class="stat"><div class="label">Kalan</div><div class="value">${b.free}</div></div></div>
    ${table(['Çek no', 'Durum', 'Cari', 'Verilme', 'Vade', { t: 'Tutar', num: 1 }, ''], b.leaves.map((l) => {
      const c = l.cheque;
      return `<tr><td><b>${esc(l.serial)}</b></td>
        <td>${c ? `<span class="badge ${c.status}">${esc({ verildi: 'Verildi', odendi: 'Ödendi', karsiliksiz: 'Karşılıksız' }[c.status] || c.status)}</span>` : l.status === 'iptal' ? `<span class="badge">İptal</span> <span class="muted">${esc(l.void_reason)}</span>` : '<span class="muted">Boş</span>'}</td>
        <td>${c ? `<a href="#/cari/${c.party_id}">${esc(c.party_name)}</a>` : ''}</td><td>${c ? fd(c.issue_date) : ''}</td><td>${c ? fd(c.due_date) : ''}</td><td class="num">${c ? tl(c.amount) : ''}</td>
        <td class="num">${c ? '' : l.status === 'iptal' ? `<button class="small" data-unvoid="${l.no}">İptali geri al</button>` : `<button class="small" data-void="${l.no}">İptal et</button>`}</td></tr>`;
    }))}`;
  $$('[data-void]').forEach((x) => (x.onclick = () => modal({
    title: 'Çek yaprağını iptal et',
    body: `<p style="margin-top:0">Yırtılan, yanlış yazılan ya da bankaya iade edilen çek için kullanın. Numara, verilen çek kaydında seçilemez olur.</p>${field('Neden', inp('reason', '', 'placeholder="ör. Yanlış yazıldı"'))}`,
    saveText: 'İptal et', f2: false,
    onSave: async (el, close) => { await POST(`/cek-serileri/${b.id}/yaprak`, { no: x.dataset.void, iptal: true, ...formValues(el) }); close(); reload(); },
  })));
  $$('[data-unvoid]').forEach((x) => (x.onclick = async () => { await POST(`/cek-serileri/${b.id}/yaprak`, { no: x.dataset.unvoid, iptal: false }); reload(); }));
});

async function chequeAction(c, status) {
  const [plist, accs] = await Promise.all([parties(), accounts()]);
  const titles = { tahsilde: 'Bankaya tahsile ver', ciro: 'Ciro et', tahsil: 'Tahsil edildi', karsiliksiz: 'Karşılıksız çıktı', odendi: 'Ödendi', portfoy: 'Portföye geri al' };
  let extra = '';
  if (status === 'tahsilde' || (status === 'tahsil' && c.direction === 'alinan')) extra = field(c.instrument === 'senet' ? 'Kasa / banka hesabı' : 'Banka hesabı', sel('account_id', accountOptions(accs, c.instrument === 'senet' && status === 'tahsil' ? ['banka', 'kasa'] : ['banka']), c.account_id || ''));
  if (status === 'odendi' && !c.account_id) extra = field('Ödendiği hesap', sel('account_id', accountOptions(accs, ['banka', 'kasa']), ''));
  if (status === 'ciro') extra = field('Ciro edilen cari (tedarikçi)', sel('endorsed_party_id', partyOptions(plist.filter((p) => p.id !== c.party_id)), ''));
  modal({
    title: `${titles[status]} – ${c.serial_no || ''} ${tl(c.amount, true)}`,
    body: `<div class="grid">${field('Tarih', dateInp('date', status === 'tahsil' || status === 'odendi' ? (c.due_date < today() ? c.due_date : today()) : today()))}${extra}</div>
      ${status === 'karsiliksiz' ? '<div class="warn-box" style="margin-top:12px">Tutar carinin bakiyesine geri eklenecek.</div>' : ''}`,
    saveText: titles[status],
    onSave: async (el, close) => {
      await POST(`/cekler/${c.id}/durum`, { status, ...formValues(el) });
      invalidate(); close(); toast('Durum güncellendi.'); reload();
    },
  });
}

const CHEQUE_ACTIONS = {
  alinan: { portfoy: ['tahsilde', 'ciro', 'tahsil', 'karsiliksiz'], tahsilde: ['tahsil', 'karsiliksiz', 'portfoy'] },
  verilen: { verildi: ['odendi', 'karsiliksiz'] },
};
const ACTION_LABEL = { tahsilde: 'Tahsile ver', ciro: 'Ciro et', tahsil: 'Tahsil edildi', karsiliksiz: 'Karşılıksız', odendi: 'Ödendi', portfoy: 'Portföye al' };

route(/^\/cekler\/(alinan|verilen)$/, async (main, m, q) => {
  const dir = m[1];
  const list = await GET('/cekler?' + new URLSearchParams({ direction: dir, status: q.durum || '' }));
  const statuses = dir === 'alinan' ? [['', 'Tümü'], ['portfoy', 'Portföyde'], ['tahsilde', 'Tahsilde'], ['ciro', 'Ciro edildi'], ['tahsil', 'Tahsil edildi'], ['karsiliksiz', 'Karşılıksız']]
    : [['', 'Tümü'], ['verildi', 'Verildi'], ['odendi', 'Ödendi'], ['karsiliksiz', 'Karşılıksız']];
  const openSum = list.filter((c) => ['portfoy', 'tahsilde', 'verildi'].includes(c.status)).reduce((s, c) => s + c.amount, 0);
  main.innerHTML = `<h1>Çek ve Senetler <span class="actions">${dir === 'verilen' ? '<a class="btn" href="#/hesaplar">Çek serileri</a>' : ''}<button id="csv">Excel'e aktar</button><button id="news">+ ${dir === 'alinan' ? 'Alınan' : 'Verilen'} senet</button><button class="primary" id="new">+ ${dir === 'alinan' ? 'Alınan' : 'Verilen'} çek</button></span></h1>
    <div class="tabs"><a href="#/cekler/alinan" class="${dir === 'alinan' ? 'active' : ''}">Alınanlar</a><a href="#/cekler/verilen" class="${dir === 'verilen' ? 'active' : ''}">Verilenler</a></div>
    <div class="toolbar">${sel('durum', statuses, q.durum || '', 'id="durum"')}<span class="muted">${dir === 'alinan' ? 'Portföyde ve tahsilde' : 'Ödenmemiş'} toplam: <b>${tl(openSum, true)}</b></span></div>
    ${table(['Vade', 'Tür', 'Cari', 'Seri no', 'Banka', dir === 'alinan' ? 'Keşideci' : 'Hesap', { t: 'Tutar', num: 1 }, 'Durum', ''],
      list.map((c) => {
        const acts = (CHEQUE_ACTIONS[c.direction][c.status] || []).map((s) => `<button class="small" data-act="${s}" data-id="${c.id}">${ACTION_LABEL[s]}</button>`).join(' ');
        const del = ['portfoy', 'verildi'].includes(c.status) ? `<button class="small" data-edit="${c.id}">Düzenle</button> <button class="small danger" data-del="${c.id}">Sil</button>` : '';
        const late = ['portfoy', 'tahsilde', 'verildi'].includes(c.status) && c.due_date < today();
        return `<tr class="${late ? 'row-gecikmis' : ''}"><td>${fd(c.due_date)}</td><td>${c.instrument === 'senet' ? 'Senet' : 'Çek'}</td><td><a href="#/cari/${c.party_id}">${esc(c.party_name)}</a></td><td>${esc(c.serial_no || '')}</td>
          <td>${esc(c.bank || '')}</td><td>${esc(dir === 'alinan' ? c.drawer || '' : c.account_name || '')}</td><td class="num">${tl(c.amount)}</td>
          <td><span class="badge ${c.status}">${esc(c.status_name)}</span>${c.endorsed_name ? `<div class="muted" style="font-size:12px">→ ${esc(c.endorsed_name)}</div>` : ''}</td>
          <td class="num" style="white-space:nowrap">${acts} ${del}</td></tr>`;
      }), { empty: 'Çek ya da senet yok.' })}`;
  $('#durum').onchange = () => { location.hash = `#/cekler/${dir}?durum=${$('#durum').value}`; };
  $('#new').onclick = () => chequeForm({ direction: dir });
  $('#news').onclick = () => chequeForm({ direction: dir, instrument: 'senet' });
  $$('[data-act]').forEach((b) => (b.onclick = () => chequeAction(list.find((c) => String(c.id) === b.dataset.id), b.dataset.act)));
  $$('[data-edit]').forEach((b) => (b.onclick = () => chequeForm(list.find((c) => String(c.id) === b.dataset.edit))));
  $$('[data-del]').forEach((b) => (b.onclick = () => confirmBox('Bu kayıt silinsin mi? Cari hareketi de geri alınır.', async () => { await DEL('/cekler/' + b.dataset.del); invalidate(); reload(); })));
  $('#csv').onclick = () => exportExcel(dir === 'alinan' ? 'Alınan Çek ve Senetler' : 'Verilen Çek ve Senetler', ['Vade', 'Tür', 'Cari', 'Seri no', 'Banka', 'Keşideci', 'Tutar', 'Durum'],
    list.map((c) => [fd(c.due_date), c.instrument === 'senet' ? 'Senet' : 'Çek', c.party_name, c.serial_no, c.bank, c.drawer, csvMoney(c.amount), c.status_name]));
});

// ============================================================ Krediler
route(/^\/krediler$/, async (main) => {
  const list = await GET('/krediler');
  const total = list.reduce((s, l) => s + l.remaining_total, 0);
  main.innerHTML = `<h1>Krediler <span class="actions"><button class="primary" id="new">+ Yeni kredi</button></span></h1>
    <div class="cards"><div class="stat"><div class="label">Kalan toplam kredi borcu (faiz ve vergi dahil)</div><div class="value neg">${tl(total, true)}</div></div></div>
    ${table(['Banka', 'Kullanım', { t: 'Kredi tutarı', num: 1 }, { t: 'Aylık faiz %', num: 1 }, 'Kalan taksit', 'Sonraki taksit', { t: 'Sonraki tutar', num: 1 }, { t: 'Kalan borç', num: 1 }],
      list.map((l) => `<tr class="${l.next_due_date && l.next_due_date < today() ? 'row-gecikmis' : ''}"><td><a href="#/kredi/${l.id}">${esc(l.bank_name)}</a>${l.description ? `<div class="muted" style="font-size:12px">${esc(l.description)}</div>` : ''}</td>
        <td>${fd(l.start_date)}</td><td class="num">${tl(l.principal)}</td><td class="num">${l.monthly_rate || '-'}</td><td>${l.remaining_count} / ${l.term}</td>
        <td>${fd(l.next_due_date) || '<span class="badge ok">Bitti</span>'}</td><td class="num">${l.next_amount ? tl(l.next_amount) : ''}</td><td class="num">${tl(l.remaining_total)}</td></tr>`),
      { empty: 'Kredi kaydı yok.' })}`;
  $('#new').onclick = () => loanForm();
});

async function loanForm(ex) {
  const accs = await accounts();
  const paidAny = ex && ex.installments.some((i) => i.paid_date);
  let schedule = [];
  let manual = false;
  const pct = (v, d) => (v == null || v === '' ? d : String(v).replace('.', ','));
  const { el } = modal({
    title: ex ? 'Krediyi düzenle' : 'Yeni kredi', wide: true,
    body: `<div class="grid">
      ${paidAny ? '<div class="wide warn-box">Bu kredinin ödenmiş taksitleri var. Yalnızca banka adı, hesap ve açıklama değiştirilebilir.</div>' : ''}
      ${field('Banka adı *', inp('bank_name', ex?.bank_name || ''))}
      ${field('Taksitlerin ödeneceği hesap', sel('account_id', [['', '— Seçin —'], ...accountOptions(accs, ['banka'])], ex?.account_id || ''))}
      ${field('Kredi tutarı (anapara) *', money('principal', ex?.principal || 0))}
      ${field('Aylık faiz oranı %', inp('monthly_rate', pct(ex?.monthly_rate, ''), 'placeholder="ör. 3,5"'))}
      ${field('Vade (ay) *', inp('term', ex?.term || '12', 'type="number" min="1" max="360"'))}
      ${field('Kredinin kullanıldığı tarih', dateInp('start_date', ex?.start_date || today()))}
      ${field('İlk taksit tarihi', dateInp('first_due_date', ex?.first_due_date || addMonths(today(), 1)))}
      ${field('BSMV %', inp('bsmv_rate', pct(ex?.bsmv_rate, '5')))}
      ${field('KKDF % (bireysel kredide)', inp('kkdf_rate', pct(ex?.kkdf_rate, '0')))}
      ${field('Açıklama', inp('description', ex?.description || ''), 'wide')}
      <div class="wide radio-row"><label><input type="checkbox" name="add_to_account" ${ex?.add_to_account ? 'checked' : ''}> Kredi tutarı seçilen banka hesabına giriş olarak işlensin</label></div></div>
      <div class="toolbar" style="margin-top:14px"><button type="button" id="calc">Ödeme planını hesapla</button>
        <button type="button" id="paste">Bankanın planını Excel'den yapıştır</button></div>
      <div id="sched"></div>`,
    onSave: async (el2, close) => {
      const v = formValues(el2);
      v.monthly_rate = Number(String(v.monthly_rate).replace(',', '.')) || 0;
      v.bsmv_rate = Number(String(v.bsmv_rate).replace(',', '.')) || 0;
      v.kkdf_rate = Number(String(v.kkdf_rate).replace(',', '.')) || 0;
      if (manual) { v.schedule = schedule; v.first_due_date = schedule[0]?.due_date || v.first_due_date; v.term = schedule.length; }
      if (ex && !manual && !schedule.length && !paidAny) {
        // Plan yeniden hesaplanmadıysa mevcut plan korunur
        v.schedule = ex.installments.map((i) => ({ due_date: i.due_date, principal: i.principal, interest: i.interest, tax: i.tax, total: i.total }));
        const changed = ['principal', 'monthly_rate', 'term', 'first_due_date', 'bsmv_rate', 'kkdf_rate'].some((k) => String(v[k]) !== String(ex[k]));
        if (changed) delete v.schedule;
      }
      const r = ex ? await PUT('/krediler/' + ex.id, v) : await POST('/krediler', v);
      invalidate(); close(); toast('Kredi kaydedildi.'); location.hash = '#/kredi/' + (ex ? ex.id : r.id); reload();
    },
  });
  const renderSched = () => {
    const s = (k) => schedule.reduce((a, r) => a + (r[k] || 0), 0);
    $('#sched', el).innerHTML = schedule.length ? table(['No', 'Vade', { t: 'Anapara', num: 1 }, { t: 'Faiz', num: 1 }, { t: 'Vergi', num: 1 }, { t: 'Taksit', num: 1 }],
      schedule.map((r, i) => `<tr><td>${i + 1}</td><td>${fd(r.due_date)}</td><td class="num">${tl(r.principal)}</td><td class="num">${tl(r.interest)}</td><td class="num">${tl(r.tax)}</td><td class="num">${tl(r.total)}</td></tr>`),
      { foot: `<tr><td colspan="2">Toplam</td><td class="num">${tl(s('principal'))}</td><td class="num">${tl(s('interest'))}</td><td class="num">${tl(s('tax'))}</td><td class="num">${tl(s('total'))}</td></tr>` }) : '';
  };
  $('#calc', el).onclick = async () => {
    try {
      const v = formValues(el);
      manual = false;
      schedule = await POST('/kredi-hesapla', { ...v, monthly_rate: String(v.monthly_rate).replace(',', '.'), bsmv_rate: String(v.bsmv_rate).replace(',', '.'), kkdf_rate: String(v.kkdf_rate).replace(',', '.') });
      renderSched();
    } catch (e) { toast(e.message, true); }
  };
  $('#paste', el).onclick = () => {
    modal({
      title: 'Bankanın ödeme planını yapıştır',
      body: `<p>Excel'de şu sütunları sırasıyla seçip kopyalayın ve aşağıya yapıştırın:<br><b>Vade tarihi, Anapara, Faiz, Vergi (BSMV+KKDF), Taksit tutarı</b></p>
        <p class="muted">Tarih 31.01.2027 biçiminde olabilir. Vergi veya taksit sütunu yoksa boş bırakabilirsiniz.</p>
        <textarea name="data" rows="12" style="font-family:monospace"></textarea>`,
      saveText: 'Aktar',
      onSave: async (el3, close) => {
        const rows = formValues(el3).data.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l, i) => {
          const c = l.split(/\t|;/).map((x) => x.trim());
          const dm = c[0].match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
          const due = dm ? `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}` : c[0];
          if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error(`${i + 1}. satırdaki tarih okunamadı: ${c[0]}`);
          const n = (x) => (x ? parseTL(x) : 0);
          const principal = n(c[1]), interest = n(c[2]), tax = n(c[3]);
          const total = c[4] ? n(c[4]) : principal + interest + tax;
          if ([principal, interest, tax, total].some(Number.isNaN)) throw new Error(`${i + 1}. satırdaki tutarlar okunamadı.`);
          return { due_date: due, principal, interest, tax, total };
        });
        if (!rows.length) throw new Error('Yapıştırılan veri boş.');
        schedule = rows; manual = true;
        const sumP = rows.reduce((s, r) => s + r.principal, 0);
        $('[name=principal]', el).value = tl(sumP);
        $('[name=term]', el).value = rows.length;
        renderSched(); close();
      },
    });
  };
}

route(/^\/kredi\/(\d+)$/, async (main, m) => {
  const l = await GET('/krediler/' + m[1]);
  const accs = await accounts();
  const rem = l.installments.filter((i) => !i.paid_date);
  main.innerHTML = `<h1>${esc(l.bank_name)} kredisi <span class="actions"><button id="editloan">Düzenle</button>${l.installments.some((i) => i.paid_date) ? '' : '<button class="danger" id="del">Sil</button>'}</span></h1>
    <div class="cards">
      <div class="stat"><div class="label">Kredi tutarı</div><div class="value">${tl(l.principal, true)}</div></div>
      <div class="stat"><div class="label">Kalan borç (faiz ve vergi dahil)</div><div class="value neg">${tl(rem.reduce((s, i) => s + i.total, 0), true)}</div></div>
      <div class="stat"><div class="label">Kalan taksit</div><div class="value">${rem.length} / ${l.installments.length}</div></div>
      <div class="stat"><div class="label">Aylık faiz / BSMV / KKDF</div><div class="value" style="font-size:16px">%${l.monthly_rate} / %${l.bsmv_rate} / %${l.kkdf_rate}</div></div>
    </div>
    ${table(['No', 'Vade', { t: 'Anapara', num: 1 }, { t: 'Faiz', num: 1 }, { t: 'Vergi', num: 1 }, { t: 'Taksit', num: 1 }, { t: 'Kalan anapara', num: 1 }, 'Durum', ''],
      l.installments.map((i) => {
        const u = i.paid_date ? 'ok' : i.due_date < today() ? 'gecikmis' : i.due_date === today() ? 'bugun' : 'ileri';
        return `<tr class="row-${u}"><td>${i.no}</td><td>${fd(i.due_date)}</td><td class="num">${tl(i.principal)}</td><td class="num">${tl(i.interest)}</td><td class="num">${tl(i.tax)}</td>
          <td class="num"><b>${tl(i.total)}</b></td><td class="num">${tl(i.remaining_principal)}</td>
          <td>${i.paid_date ? `<span class="badge ok">Ödendi ${fd(i.paid_date)}</span>` : `<span class="badge ${u}">${urgencyName[u]}</span>`}</td>
          <td class="num">${i.paid_date ? `<button class="small" data-undo="${i.id}">Geri al</button>` : `<button class="small primary" data-pay="${i.id}">Ödendi</button>`}</td></tr>`;
      }))}`;
  $('#editloan').onclick = () => loanForm(l);
  if ($('#del')) $('#del').onclick = () => confirmBox('Bu kredi silinsin mi?', async () => { await DEL('/krediler/' + l.id); location.hash = '#/krediler'; });
  $$('[data-pay]').forEach((b) => (b.onclick = () => loanPayForm(l.installments.find((i) => String(i.id) === b.dataset.pay), l, accs)));
  $$('[data-undo]').forEach((b) => (b.onclick = () => confirmBox('Ödeme geri alınsın mı?', async () => { await POST(`/kredi-taksit/${b.dataset.undo}/geri-al`); invalidate(); reload(); })));
});

function loanPayForm(inst, loan, accs) {
  modal({
    title: `${inst.no}. taksit ödemesi – ${tl(inst.total, true)}`,
    body: `<div class="grid">${field('Ödeme tarihi', dateInp('date', inst.due_date < today() ? inst.due_date : today()))}
      ${field('Hesap', sel('account_id', accountOptions(accs, ['banka', 'kasa']), loan.account_id || ''))}</div>`,
    saveText: 'Ödendi olarak işaretle',
    onSave: async (el, close) => { await POST(`/kredi-taksit/${inst.id}/ode`, formValues(el)); invalidate(); close(); toast('Taksit ödendi.'); reload(); },
  });
}

// ============================================================ Vade takibi
function dueTable(rows) {
  return table(['Vade', 'Durum', 'Tür', 'Cari / Banka', 'Açıklama', { t: 'Alacak', num: 1 }, { t: 'Borç', num: 1 }, ''],
    rows.map((r, i) => `<tr class="row-${r.urgency}"><td>${fd(r.due_date)}</td><td><span class="badge ${r.urgency}">${urgencyName[r.urgency]}</span></td>
      <td>${esc(r.source_name)}</td>
      <td>${r.party_id ? `<a href="#/cari/${r.party_id}">${esc(r.party_name)}</a>` : r.source === 'kredi' ? `<a href="#/kredi/${r.ref_id}">${esc(r.party_name)}</a>` : r.source === 'tekrarlayan' ? `<a href="#/nakit">${esc(r.party_name)}</a>` : r.source === 'bordro' && r.ref_id ? `<a href="#/bordro/${r.ref_id}">${esc(r.party_name)}</a>` : esc(r.party_name)}</td>
      <td>${esc(r.description)}</td><td class="num">${r.side === 'alacak' ? tl(r.amount) : ''}</td><td class="num">${r.side === 'borc' ? tl(r.amount) : ''}</td>
      <td class="num"><button class="small" data-due="${i}">${r.source === 'tekrarlayan' ? 'Nakit akışında aç' : r.source === 'bordro' ? 'Bordroya git' : r.source === 'cek' ? (r.side === 'alacak' ? 'Tahsil edildi' : 'Ödendi') : r.side === 'alacak' ? 'Tahsil et' : 'Öde'}</button></td></tr>`),
    { empty: 'Açık vade yok.' }).replace('<table>', `<table data-rows='${esc(JSON.stringify(rows))}'>`);
}

function bindDueActions(root) {
  const t = $('table[data-rows]', root);
  if (!t) return;
  const rows = JSON.parse(t.dataset.rows);
  $$('[data-due]', root).forEach((b) => (b.onclick = async () => {
    const r = rows[Number(b.dataset.due)];
    if (r.source === 'tekrarlayan') { location.hash = '#/nakit'; return; }
    if (r.source === 'bordro') { location.hash = r.ref_id ? '#/bordro/' + r.ref_id : '#/bordro'; return; }
    if (r.source === 'cek') {
      const c = (await GET('/cekler')).find((x) => x.id === r.ref_id);
      return chequeAction(c, r.side === 'alacak' ? 'tahsil' : 'odendi');
    }
    if (r.source === 'kredi') {
      const l = await GET('/krediler/' + r.ref_id);
      return loanPayForm(l.installments.find((i) => i.id === r.installment_id), l, await accounts());
    }
    paymentForm({ direction: r.side === 'alacak' ? 'tahsilat' : 'odeme', party_id: r.party_id, amount: r.amount });
  }));
}

route(/^\/vadeler$/, async (main, m, q) => {
  const side = q.taraf || '';
  const per = q.donem || '';
  const tur = q.tur || '';
  const t = today();
  const custom = per === 'ozel';
  const from = custom ? q.bas || '' : '';
  const to = custom ? q.bit || '' : '';
  // Özel aralık 12 aydan ileri giderse planlı (tekrarlayan) ödemeler de o tarihe kadar getirilir
  const all = await GET('/vadeler' + (to && to > addMonths(t, 12) ? '?until=' + to : ''));
  const until = { bugun: t, hafta: (() => { const d = new Date(); d.setDate(d.getDate() + 7); return d.toISOString().slice(0, 10); })(), ay: addMonths(t, 1), '3ay': addMonths(t, 3) }[per];
  const TUR = [['', 'Tüm kayıtlar'], ['cari', 'Satış, alış ve açılış'], ['cek', 'Çek ve senetler'], ['kredi', 'Kredi taksitleri'], ['plan', 'Nakit akışı planlı ödemeler'], ['bordro', 'Bordro ödemeleri']];
  const turOk = (r) => !tur || (tur === 'cari' ? ['taksit', 'acilis'].includes(r.source) : tur === 'plan' ? r.source === 'tekrarlayan' : r.source === tur);
  const rows = all.filter((r) => (!side || r.side === side) && turOk(r) && (!until || r.due_date <= until) && (per !== 'gecikmis' || r.urgency === 'gecikmis')
    && (!from || r.due_date >= from) && (!to || r.due_date <= to));
  const sum = (s) => rows.filter((r) => r.side === s).reduce((a, r) => a + r.amount, 0);
  const params = { taraf: side, donem: per, tur, bas: from, bit: to };
  const link = (k, v) => '#/vadeler?' + new URLSearchParams({ ...params, [k]: v });
  main.innerHTML = `<h1>Vade Takibi <span class="actions"><button id="csv">Excel'e aktar</button><button onclick="print()">Yazdır</button></span></h1>
    <div class="tabs">${[['', 'Tümü'], ['alacak', 'Alacaklar'], ['borc', 'Borçlar']].map(([v, n]) => `<a href="${link('taraf', v)}" class="${side === v ? 'active' : ''}">${n}</a>`).join('')}</div>
    <div class="toolbar">${[['', 'Tüm tarihler'], ['gecikmis', 'Sadece gecikenler'], ['bugun', 'Bugüne kadar'], ['hafta', '7 gün içinde'], ['ay', '1 ay içinde'], ['3ay', '3 ay içinde']]
      .map(([v, n]) => `<a class="btn ${per === v ? 'primary' : ''}" href="${link('donem', v)}">${n}</a>`).join('')}</div>
    <div class="toolbar range-bar"><b>Özel tarih aralığı:</b>
      <input type="date" id="bas" value="${esc(from)}" style="width:auto"> – <input type="date" id="bit" value="${esc(to)}" style="width:auto">
      <button class="${custom ? 'primary' : ''}" id="ozel">Göster</button>
      <span style="margin-left:16px"><b>Kayıt türü:</b> ${sel('tur', TUR, tur, 'id="tur" style="width:auto"')}</span></div>
    <div class="cards"><div class="stat"><div class="label">Toplam alacak${custom ? ' (seçilen aralık)' : ''}</div><div class="value pos">${tl(sum('alacak'), true)}</div></div>
      <div class="stat"><div class="label">Toplam borç${custom ? ' (seçilen aralık)' : ''}</div><div class="value neg">${tl(sum('borc'), true)}</div></div>
      <div class="stat"><div class="label">Fark</div><div class="value ${balClass(sum('alacak') - sum('borc'))}">${tl(sum('alacak') - sum('borc'), true)}</div></div></div>
    ${dueTable(rows)}
    <p class="muted">Renkler: kırmızı vadesi geçmiş, turuncu bugün, sarı 7 gün içinde. Nakit Akışı ekranına girilen tekrarlayan ödeme ve gelirler "Planlı ödeme / Planlı gelir" olarak, onaylı bordroların ödenmemiş maaş, SGK ve vergi kalemleri "Bordro" olarak listelenir${custom ? '' : ' (planlılar önümüzdeki 12 ay için)'}.</p>`;
  bindDueActions(main);
  $('#ozel').onclick = () => {
    const b = $('#bas').value, e = $('#bit').value;
    if (!b && !e) return toast('Başlangıç ya da bitiş tarihi seçin.');
    if (b && e && b > e) return toast('Başlangıç tarihi bitişten sonra olamaz.');
    location.hash = '#/vadeler?' + new URLSearchParams({ ...params, donem: 'ozel', bas: b, bit: e });
  };
  $('#tur').onchange = () => { location.hash = link('tur', $('#tur').value); };
  $('#csv').onclick = () => exportExcel('Vade Takibi', ['Vade', 'Durum', 'Taraf', 'Tür', 'Cari/Banka', 'Açıklama', 'Tutar'],
    rows.map((r) => [fd(r.due_date), urgencyName[r.urgency], r.side === 'alacak' ? 'Alacak' : 'Borç', r.source_name, r.party_name, r.description, csvMoney(r.amount)]));
});

// ============================================================ Kasa ve bankalar
async function accountForm(a = {}) {
  const banks = (await accounts()).filter((x) => x.type === 'banka' && !x.pos && !isFx(x.currency) && x.id !== a.id).map((x) => [x.id, x.name]);
  modal({
    title: a.id ? 'Hesabı düzenle' : 'Yeni kasa / banka hesabı',
    body: `<div class="grid">
      ${a.id ? '' : field('Tür', sel('type', [['banka', 'Banka hesabı'], ['kasa', 'Kasa'], ['kart', 'Kredi kartı'], ['pos', 'POS (kartla tahsilat)']], 'banka'))}
      ${field('Hesap adı *', inp('name', a.name, 'placeholder="ör. Ziraat Bankası TL"'), 'wide')}
      ${a.id ? '' : field('Para birimi', sel('currency', CUR_OPTIONS, 'TRY'))}
      <div class="wide grid" data-pos style="display:none">${field('Para hangi bankaya geçiyor? *', sel('pos_bank_id', banks, a.pos_bank_id))}${field('Komisyon %', inp('pos_rate', String(a.pos_rate ?? 0).replace('.', ','), 'inputmode="decimal"'))}${field('Kaç gün sonra geçiyor?', inp('pos_days', String(a.pos_days ?? 1), 'inputmode="numeric"'))}</div>
      ${field('IBAN', inp('iban', a.iban), 'wide')}
      ${field('Açılış bakiyesi', money('opening_balance', a.opening_balance || 0))}
      ${field('Açılış tarihi', dateInp('opening_date', a.opening_date || today()))}
      ${rateField(isFx(a.currency) ? a.opening_rate : 0, 'opening_rate')}</div>
      <p class="muted">Kredi kartı hesabında borç eksi bakiye olarak görünür.</p>
      ${a.id ? '' : `<div id="ilkseri"><h3>Çek serisi (isteğe bağlı)</h3><p class="muted" style="margin-top:0">Bu bankadan aldığınız çek karnesi varsa ilk ve son çek numarasını yazın. Diğer karneleri banka kartından ekleyebilirsiniz.</p>
        <div class="grid">${field('Seri harfi (varsa)', inp('cek_prefix'))}${field('Başlangıç çek no', inp('cek_start', '', 'inputmode="numeric"'))}${field('Bitiş çek no', inp('cek_end', '', 'inputmode="numeric"'))}</div></div>`}`,
    onOpen: (el) => {
      const t = $('[name=type]', el);
      const c = $('[name=currency]', el), d = $('[name=opening_date]', el);
      const cur = () => (c ? c.value : a.currency);
      const rate = bindRate(el, { cur, date: () => d.value || today(), saved: !!a.id && a.opening_rate !== 1, name: 'opening_rate' });
      const show = () => {
        const pos = t ? t.value === 'pos' : !!a.pos;
        $('[data-pos]', el).style.display = pos ? '' : 'none';
        $('[name=iban]', el).closest('.field').style.display = pos ? 'none' : '';
        if (!t) return;
        c.closest('.field').style.display = pos ? 'none' : '';
        if (pos && isFx(c.value)) { c.value = 'TRY'; rate(); }
        $('#ilkseri', el).style.display = t.value === 'banka' && !isFx(cur()) ? '' : 'none';
      };
      show();
      if (t) { t.onchange = show; c.onchange = () => { show(); rate(); }; }
      d.onchange = rate;
    },
    onSave: async (el, close) => {
      const { cek_prefix, cek_start, cek_end, ...v } = formValues(el);
      if (a.id) await PUT('/hesaplar/' + a.id, v);
      else await POST('/hesaplar', { ...v, cek_serisi: v.type === 'banka' && (cek_prefix || cek_start || cek_end) ? { prefix: cek_prefix, start_no: cek_start, end_no: cek_end, received_date: today() } : null });
      invalidate(); close(); toast('Hesap kaydedildi.'); reload();
    },
  });
}

// Kartla alınan paranın bankaya geçişi; komisyon masraf yazılır
function posForm(a) {
  const amount = a.pos.due || a.balance;
  const feeOf = (n) => Math.round(n * a.pos_rate / 100);
  modal({
    title: `${a.name}: bankaya geçen para`,
    body: `<div class="grid">${field('Geçtiği tarih', dateInp('date'))}${field('Kartla çekilen tutar *', money('amount', amount))}${field('Bankanın kestiği komisyon', money('fee', feeOf(amount)))}</div>
      <p class="muted" data-eq></p><p class="muted">Tutarları bankanın POS ekstresiyle karşılaştırın. Komisyon banka masrafı olarak yazılır, kalan tutar banka hesabına girer.</p>`,
    onOpen: (el) => {
      const am = $('[name=amount]', el), fee = $('[name=fee]', el);
      const eq = () => { $('[data-eq]', el).textContent = `Bankaya girecek: ${tl((parseTL(am.value) || 0) - (parseTL(fee.value) || 0), true)}`; };
      am.addEventListener('input', () => { fee.value = tl(feeOf(parseTL(am.value) || 0)); eq(); });
      fee.addEventListener('input', eq);
      eq();
    },
    onSave: async (el, close) => { await POST(`/hesaplar/${a.id}/pos-aktar`, formValues(el)); invalidate(); close(); toast('Para banka hesabına işlendi.'); reload(); },
  });
}

async function movementForm(pre = {}) {
  const accs = await accounts();
  modal({
    title: pre.id ? 'Masraf / gelir kaydını düzenle' : 'Masraf / gelir kaydı',
    body: `<div class="grid">
      ${field('Yön', sel('direction', [['cikis', 'Çıkış (masraf)'], ['giris', 'Giriş (gelir)']], pre.amount > 0 ? 'giris' : 'cikis'))}
      ${field('Hesap', sel('account_id', accountOptions(accs, null, '*'), pre.account_id || accs[0]?.id))}
      ${field('Tarih', dateInp('date', pre.date || today()))}${field('Tutar *', money('amount', Math.abs((isFx(pre.currency) ? pre.fx_amount : pre.amount) || 0)))}
      ${rateField(isFx(pre.currency) ? pre.rate : 0)}
      ${field('Kategori', `<input name="category" list="cats" placeholder="ör. Kira" value="${esc(pre.category || '')}">`)}
      <datalist id="cats">${['Kira', 'Maaş', 'SGK', 'Vergi', 'Elektrik', 'Su', 'Doğalgaz', 'İnternet / telefon', 'Yakıt', 'Banka masrafı', 'Faiz geliri', 'Diğer'].map((c) => `<option>${c}</option>`).join('')}</datalist>
      ${field('Açıklama', inp('description', pre.description || ''), 'wide')}</div><p class="muted" data-eq></p>`,
    onOpen: (el) => {
      const s = $('[name=account_id]', el), d = $('[name=date]', el), amt = $('[name=amount]', el);
      const cur = () => accs.find((a) => String(a.id) === s.value)?.currency || 'TRY';
      const calc = () => {
        amt.closest('.field').querySelector('label').textContent = isFx(cur()) ? `Tutar (${cur()}) *` : 'Tutar *';
        $('[data-eq]', el).textContent = isFx(cur()) ? `TL karşılığı ${tl(Math.round((parseTL(amt.value) || 0) * parseRate($('[name=rate]', el).value)), true)}` : '';
      };
      s.onchange = d.onchange = bindRate(el, { cur, date: () => d.value || today(), onChange: calc, saved: !!pre.id && isFx(pre.currency) });
      amt.addEventListener('input', calc);
    },
    onSave: async (el, close) => {
      if (pre.id) await PUT('/kasa-hareketi/' + pre.id, formValues(el)); else await POST('/kasa-hareketi', formValues(el));
      invalidate(); close(); toast('Kaydedildi.'); reload();
    },
  });
}

async function transferForm() {
  const accs = await accounts();
  modal({
    title: 'Hesaplar arası virman',
    body: `<div class="grid">${field('Çıkan hesap', sel('from_account_id', accountOptions(accs, null, '*'), accs[0]?.id))}
      ${field('Giren hesap', sel('to_account_id', accountOptions(accs, null, '*'), accs[1]?.id))}
      ${field('Tarih', dateInp('date'))}${field('Tutar *', money('amount'))}${rateField(0)}${field('Açıklama', inp('description'), 'wide')}</div><p class="muted" data-eq></p>`,
    onOpen: (el) => {
      const g = (n) => $(`[name=${n}]`, el);
      const c = (n) => accs.find((a) => String(a.id) === g(n).value)?.currency || 'TRY';
      const cur = () => (isFx(c('from_account_id')) ? c('from_account_id') : c('to_account_id'));
      const calc = () => {
        const from = c('from_account_id'), to = c('to_account_id'), a = parseTL(g('amount').value) || 0, r = parseRate(g('rate').value);
        g('amount').closest('.field').querySelector('label').textContent = isFx(cur()) ? `Çıkan tutar (${isFx(from) ? from : 'TL'}) *` : 'Tutar *';
        $('[data-eq]', el).textContent = from !== to && a && r ? `Karşı hesaba ${curMoney(Math.round(isFx(from) ? a * r : a / r), to)} girer. Kur olarak bankanızın uyguladığı kuru yazın.` : '';
      };
      const rate = bindRate(el, { cur, date: () => g('date').value || today(), onChange: calc });
      ['from_account_id', 'to_account_id', 'date'].forEach((n) => (g(n).onchange = rate));
      g('amount').addEventListener('input', calc);
    },
    onSave: async (el, close) => { await POST('/virman', formValues(el)); invalidate(); close(); toast('Virman kaydedildi.'); reload(); },
  });
}

route(/^\/hesaplar$/, async (main) => {
  const [list, rates] = await Promise.all([accounts(true), GET('/dovizler')]);
  const rateTable = (rs) => table(['Döviz', { t: 'Döviz alış kuru', num: 1 }, 'Tarih'], rs.filter((r) => r.rate).map((r) => `<tr><td>${esc(r.name)} (${r.code})</td><td class="num">${rateText(r.rate)}</td><td>${fd(r.date)}</td></tr>`), { empty: 'Henüz kur alınmadı. Düğmeye bastığınızda ya da dövizli ilk kayıtta kurlar Merkez Bankası\'ndan alınır.' });
  main.innerHTML = `<h1>Kasa ve Bankalar <span class="actions"><button id="mv">+ Masraf / gelir</button><button id="tr">Virman</button><button class="primary" id="new">+ Yeni hesap</button></span></h1>
    ${table(['Hesap', 'Tür', 'IBAN', { t: 'Bakiye', num: 1 }, ''], list.map((a) => `<tr><td><a href="#/hesap/${a.id}">${esc(a.name)}</a></td><td>${a.pos ? 'POS' : typeName(a.type)}</td>
      <td>${a.pos ? `<span class="muted">${esc(list.find((x) => x.id === a.pos_bank_id)?.name || '')} hesabına, %${String(a.pos_rate).replace('.', ',')} komisyon, ${a.pos_days} gün</span>` : esc(a.iban || '')}</td><td class="num ${balClass(a.balance)}">${accMoney(a)}</td><td class="num" style="white-space:nowrap">${a.pos && a.balance > 0 ? `<button class="small ${a.pos.due ? 'primary' : ''}" data-pos="${a.id}">Bankaya geçeni işle</button> ` : ''}${a.type === 'banka' && !a.pos && !isFx(a.currency) ? `<a class="btn small" href="#/hesap/${a.id}/ekstre">Ekstre yükle</a> <a class="btn small" href="#/hesap/${a.id}">Çek serileri</a> ` : ''}<button class="small" data-edit="${a.id}">Düzenle</button></td></tr>`),
      { foot: `<tr><td colspan="3">Kasa ve banka toplamı (kredi kartı hariç)</td><td class="num">${tl(accBalance(list))}</td><td></td></tr>` })}
    ${list.some((a) => isFx(a.currency)) ? '<p class="muted">Döviz hesapları, toplamda Merkez Bankası\'nın son döviz alış kuruyla TL\'ye çevrilir.</p>' : ''}
    <h2>Döviz kurları <button class="small" id="kur" style="margin-left:8px">Bugünün kurlarını getir</button></h2>
    <div id="kurlar">${rateTable(rates)}</div>`;
  $('#kur').onclick = async (e) => {
    e.target.disabled = true; e.target.textContent = 'Alınıyor…';
    const x = await GET('/kur?doviz=USD&tarih=' + today()).catch(() => null);
    toast(x?.rate && !x.eski ? 'Kurlar güncellendi.' : 'Merkez Bankası\'na ulaşılamadı. İnternet bağlantınızı kontrol edin.', !(x?.rate && !x.eski));
    reload();
  };
  $('#new').onclick = () => accountForm();
  $('#mv').onclick = () => movementForm();
  $('#tr').onclick = transferForm;
  $$('[data-pos]').forEach((b) => (b.onclick = () => posForm(list.find((a) => String(a.id) === b.dataset.pos))));
  $$('[data-edit]').forEach((b) => (b.onclick = () => accountForm(list.find((a) => String(a.id) === b.dataset.edit))));
});

route(/^\/hesap\/(\d+)$/, async (main, m, q) => {
  const all = await GET(`/hesaplar/${m[1]}/hareketler`);
  const cur = all.account.currency;
  const books = all.account.type === 'banka' && !all.account.pos_bank_id && !isFx(cur) ? await GET('/cek-serileri?account_id=' + m[1]) : null;
  const per = periodOf(q);
  const before = all.rows.filter((x) => per.from && x.date < per.from);
  const carried = before.length ? before[before.length - 1].balance : 0;
  const r = { ...all, rows: all.rows.filter((x) => inPeriod(per, x.date)) };
  const devirLabel = per.year ? `${per.year - 1} yılından devir` : 'Devreden bakiye';
  main.innerHTML = `<h1>${esc(r.account.name)} <span class="badge">${r.account.pos_bank_id ? 'POS' : typeName(r.account.type)}${isFx(cur) ? ' – ' + cur : ''}</span>
    <span class="actions">${books ? `<a class="btn primary" href="#/hesap/${m[1]}/ekstre">Banka ekstresi yükle</a>` : ''}<button id="csv">Excel'e aktar</button><button id="mv">+ Masraf / gelir</button></span></h1>
    <div class="cards"><div class="stat"><div class="label">Bugünkü bakiye</div><div class="value ${balClass(r.balance)}">${curMoney(r.balance, cur)}</div></div></div>
    ${books ? chequeBooksHtml(books) + '<h2>Hesap hareketleri</h2>' : ''}
    ${yearBar('#/hesap/' + m[1], q, per)}
    ${table(['Tarih', 'Açıklama', { t: 'Giriş', num: 1 }, { t: 'Çıkış', num: 1 }, { t: 'Bakiye', num: 1 }, ''],
      [...[...r.rows].reverse().map((x) => `<tr><td>${fd(x.date)}</td><td>${esc(x.description)}</td><td class="num pos">${x.amount > 0 ? tl(x.amount) : ''}</td>
        <td class="num neg">${x.amount < 0 ? tl(-x.amount) : ''}</td><td class="num">${tl(x.balance)}</td>
        <td class="num" style="white-space:nowrap">${x.source === 'movement' ? `${x.grouped ? '' : `<button class="small" data-mv="${x.ref_id}">Düzenle</button> `}<button class="small danger" data-del="${x.ref_id}">Sil</button>` : ''}</td></tr>`),
      ...(before.length ? [`<tr class="devir"><td>${fd(per.from)}</td><td><b>${esc(devirLabel)}</b></td><td></td><td></td><td class="num"><b>${tl(carried)}</b></td><td></td></tr>`] : [])], { empty: `${periodText(per)} için hareket yok.` })}`;
  bindYearBar('#/hesap/' + m[1]);
  if (books) bindChequeBooks(books, r.account.id);
  $$('[data-mv]').forEach((b) => (b.onclick = async () => movementForm(await GET('/kasa-hareketi/' + b.dataset.mv))));
  $('#mv').onclick = () => movementForm({ account_id: r.account.id });
  $$('[data-del]').forEach((b) => (b.onclick = () => confirmBox('Bu hareket silinsin mi? Virman ve POS kayıtlarında karşı hesaptaki hareket de silinir.', async () => { await DEL('/kasa-hareketi/' + b.dataset.del); invalidate(); reload(); })));
  $('#csv').onclick = () => exportExcel(r.account.name, ['Tarih', 'Açıklama', 'Tutar', 'Bakiye'], r.rows.map((x) => [fd(x.date), x.description, csvMoney(x.amount), csvMoney(x.balance)]));
});

// ============================================================ Banka ekstresi aktarımı
const fileData = (f) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res({ name: f.name, data: String(r.result).split(',')[1] || '' });
  r.onerror = rej;
  r.readAsDataURL(f);
});
const EXPENSE_CATS = ['Kira', 'Maaş', 'SGK', 'Vergi', 'Elektrik', 'Su', 'Doğalgaz', 'İnternet / telefon', 'Yakıt', 'Banka masrafı', 'Faiz geliri', 'Diğer'];

route(/^\/hesap\/(\d+)\/ekstre$/, async (main, m) => {
  const accId = Number(m[1]);
  const [accs, plist0] = await Promise.all([accounts(true), parties(true)]);
  let plist = plist0;
  const acc = accs.find((a) => a.id === accId);
  if (!acc || acc.type !== 'banka') { main.innerHTML = '<div class="warn-box">Ekstre yalnızca banka hesabına aktarılabilir.</div>'; return; }
  main.innerHTML = `<h1>Banka ekstresi yükle <span class="badge">${esc(acc.name)}</span></h1>
    <div class="card"><ol style="margin:0 0 12px 18px;padding:0">
        <li>Bankanızın internet şubesinden bu hesabın <b>hesap hareketlerini Excel</b> olarak indirin.</li>
        <li>Dosyayı seçip <b>Ekstreyi oku</b>'ya basın. Bu aşamada hiçbir kayıt oluşmaz.</li>
        <li>Her satır için önerilen işlemi kontrol edin, gerekirse değiştirin; sonra <b>Seçilenleri kaydet</b>'e basın.</li></ol>
      <div class="toolbar" style="margin:0"><input type="file" id="exfile" accept=".xlsx,.xls,.csv,.txt"><button class="primary" id="exread">Ekstreyi oku</button></div></div>
    <div id="exmap"></div><div id="exlist"></div>`;
  let file = null, data = null;
  const read = async (sutunlar) => {
    data = await POST(`/hesaplar/${accId}/ekstre-oku`, { file, sutunlar });
    drawMap(); drawList();
  };
  $('#exread').onclick = async (ev) => {
    const f = $('#exfile').files[0];
    if (!f) return toast('Önce ekstre dosyasını seçin.', true);
    ev.target.disabled = true;
    try { file = await fileData(f); await read(); } catch (e) { $('#exmap').innerHTML = `<div class="warn-box">${esc(e.message)}</div>`; $('#exlist').innerHTML = ''; } finally { ev.target.disabled = false; }
  };

  // Sütunlar tanınmazsa (ya da yanlış tanınırsa) kullanıcı dosyadaki sütunları kendisi gösterir
  function drawMap() {
    const headRow = data.header >= 0 ? data.header : Math.max(0, data.preview.findIndex((x) => x.filter(Boolean).length >= 3));
    const width = Math.max(data.width || 0, ...data.preview.map((x) => x.length));
    const label = (i, h) => `${String.fromCharCode(65 + (i % 26))} sütunu${data.preview[h]?.[i] ? ' – ' + data.preview[h][i] : ''}`;
    const cols = (h) => [['', '— Yok —'], ...Array.from({ length: width }, (_, i) => [i, label(i, h)])];
    const F = [['date', 'Tarih *'], ['desc', 'Açıklama'], ['amount', 'Tutar (tek sütunsa)'], ['debit', 'Borç / çıkan'], ['credit', 'Alacak / giren'], ['side', 'Borç-alacak işareti (B/A)'], ['balance', 'Bakiye'], ['ref', 'Dekont no']];
    $('#exmap').innerHTML = `<details class="card" ${data.needs_mapping || !data.items.length ? 'open' : ''}><summary>${data.needs_mapping ? '<b>Sütunlar tanınamadı, lütfen siz seçin</b>' : 'Sütunlar yanlış okunduysa buradan düzeltin'}</summary>
      <div style="overflow:auto;margin:10px 0"><table>${data.preview.slice(0, 12).map((x, i) => `<tr><td class="muted">${i + 1}</td>${x.map((c) => `<td style="white-space:nowrap">${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>
      <div class="grid">${field('Başlıklar kaçıncı satırda', sel('header', data.preview.map((x, i) => [i, `${i + 1}. satır`]), headRow))}
        ${F.map(([k, t]) => field(t, sel('col_' + k, cols(headRow), data.map[k] ?? ''))).join('')}</div>
      <div class="toolbar" style="margin:12px 0 0"><button id="remap">Bu sütunlarla yeniden oku</button></div></details>`;
    $('#remap').onclick = async () => {
      const v = formValues($('#exmap')); const map = {};
      for (const [k] of F) if (v['col_' + k] !== '') map[k] = Number(v['col_' + k]);
      if (map.date == null || (map.amount == null && (map.debit == null || map.credit == null))) return toast('Tarih ile Tutar (ya da Borç ve Alacak) sütunlarını seçin.', true);
      try { await read({ header: Number(v.header), map }); } catch (e) { toast(e.message, true); }
    };
  }

  const kinds = (x) => [['', '— Seçin —'], ['cari', x.amount > 0 ? 'Cariden tahsilat' : 'Cariye ödeme'], ['masraf', x.amount > 0 ? 'Diğer gelir' : 'Masraf'], ['virman', 'Hesaplar arası virman'],
    ...(data.cheques.some((c) => c.amount === Math.abs(x.amount) && (c.direction === 'verilen') === (x.amount < 0)) ? [['cek', x.amount > 0 ? 'Çek tahsili' : 'Çek ödemesi']] : []),
    ...(x.amount < 0 && data.installments.some((i) => i.total === -x.amount) ? [['kredi', 'Kredi taksiti']] : []),
    ...(x.match ? [['esle', 'Zaten kayıtlı']] : []), ['gec', 'Aktarma (geç)']];
  function detail(x, i) {
    const a = x.action, at = `data-det="${i}"`;
    if (a.kind === 'cari') return sel('d' + i, [...partyOptions(plist), ['yeni', '+ Yeni cari ekle']], a.party_id || '', at + ' data-f="party_id"');
    if (a.kind === 'masraf') return `<input list="excats" placeholder="Kategori" value="${esc(a.category || '')}" ${at} data-f="category">`;
    if (a.kind === 'virman') return sel('d' + i, [['', '— Karşı hesap —'], ...accountOptions(accs.filter((y) => y.id !== accId))], a.other_account_id || '', at + ' data-f="other_account_id"');
    if (a.kind === 'cek') return sel('d' + i, [['', '— Çek seçin —'], ...data.cheques.filter((c) => c.amount === Math.abs(x.amount) && (c.direction === 'verilen') === (x.amount < 0)).map((c) => [c.id, c.label])], a.cheque_id || '', at + ' data-f="cheque_id"');
    if (a.kind === 'kredi') return sel('d' + i, [['', '— Taksit seçin —'], ...data.installments.filter((c) => c.total === -x.amount).map((c) => [c.id, c.label])], a.installment_id || '', at + ' data-f="installment_id"');
    if (a.kind === 'esle') return `<span class="muted" style="font-size:12px">${esc(a.label)}</span>`;
    return '';
  }
  const incomplete = (x) => { const a = x.action; return !a.kind || (a.kind === 'cari' && !a.party_id) || (a.kind === 'virman' && !a.other_account_id) || (a.kind === 'cek' && !a.cheque_id) || (a.kind === 'kredi' && !a.installment_id); };

  function drawList() {
    if (data.needs_mapping) { $('#exlist').innerHTML = ''; return; }
    for (const x of data.items) if (x.action?.kind === 'esle' && !x.match) x.match = x.action;
    const open = data.items.filter((x) => !x.imported);
    if (!data.items.length) { $('#exlist').innerHTML = '<div class="warn-box">Dosyada hesap hareketi bulunamadı. Yukarıdan sütunları kontrol edin.</div>'; return; }
    pageDirty = open.length > 0;
    $('#exlist').innerHTML = `<datalist id="excats">${EXPENSE_CATS.map((c) => `<option>${c}</option>`).join('')}</datalist>
      <div class="cards"><div class="stat"><div class="label">Okunan satır</div><div class="value">${data.items.length}</div></div>
        <div class="stat"><div class="label">Daha önce aktarılmış</div><div class="value">${data.items.length - open.length}</div></div>
        <div class="stat"><div class="label">Toplam giriş</div><div class="value pos">${tl(data.items.reduce((n, x) => n + Math.max(0, x.amount), 0), true)}</div></div>
        <div class="stat"><div class="label">Toplam çıkış</div><div class="value neg">${tl(data.items.reduce((n, x) => n + Math.max(0, -x.amount), 0), true)}</div></div>
        ${data.last_balance != null ? `<div class="stat"><div class="label">Ekstredeki son bakiye (${fd(data.last_date)})</div><div class="value">${tl(data.last_balance, true)}</div></div>` : ''}</div>
      ${open.some((x) => x.before_opening) ? `<div class="warn-box">Hesabın açılış tarihi ${fd(data.opening_date)}. Daha eski satırlar açılış bakiyesine zaten dahil olduğu için "Aktarma" olarak işaretlendi.</div>` : ''}
      ${open.some((x) => x.unsure) ? '<div class="warn-box">Bazı satırların giriş mi çıkış mı olduğu dosyadan anlaşılamadı. Bu satırlarda "Yönü çevir" düğmesiyle düzeltip işlemi seçin.</div>' : ''}
      ${open.length ? `<div class="toolbar"><button class="primary" id="exsave"></button><span class="muted" id="exinfo"></span></div>` : '<div class="info-box">Bu ekstredeki satırların hepsi daha önce aktarılmış.</div>'}
      ${table(['Tarih', 'Açıklama', { t: 'Giriş', num: 1 }, { t: 'Çıkış', num: 1 }, 'İşlem', 'Ayrıntı'], data.items.map((x, i) => `<tr data-row="${i}" ${x.imported ? 'style="opacity:.55"' : ''}><td>${fd(x.date)}</td>
        <td style="max-width:420px;overflow-wrap:anywhere">${esc(x.description)}${x.unsure && !x.imported ? ` <button class="small" data-flip="${i}">Yönü çevir</button>` : ''}</td>
        <td class="num pos">${x.amount > 0 ? tl(x.amount) : ''}</td><td class="num neg">${x.amount < 0 ? tl(-x.amount) : ''}</td>
        ${x.imported ? '<td colspan="2" class="muted">Daha önce aktarıldı</td>' : `<td>${sel('k' + i, kinds(x), x.action.kind, `data-kind="${i}"`)}</td><td data-detcell="${i}" style="min-width:200px">${detail(x, i)}</td>`}</tr>`))}`;
    const refresh = () => {
      const ready = open.filter((x) => !incomplete(x)), miss = open.length - ready.length;
      if ($('#exsave')) { $('#exsave').textContent = `Seçilenleri kaydet (${ready.length})`; $('#exsave').disabled = !ready.length; }
      if ($('#exinfo')) $('#exinfo').textContent = miss ? `${miss} satırda işlem seçilmedi; bunlar kaydedilmez, sonra yeniden yükleyebilirsiniz.` : 'Bütün satırlar hazır.';
      data.items.forEach((x, i) => { const tr = $(`[data-row="${i}"]`); if (tr && !x.imported) tr.classList.toggle('row-bugun', !!incomplete(x)); });
    };
    const bindDetail = (i) => {
      const el = $(`[data-det="${i}"]`);
      if (!el) return;
      el.onchange = () => {
        const x = data.items[i];
        if (el.value === 'yeni') {
          el.value = '';
          partyForm({ type: x.amount > 0 ? 'musteri' : 'tedarikci' }, async (id) => { plist = await parties(true); x.action.party_id = id; pageDirty = true; $(`[data-detcell="${i}"]`).innerHTML = detail(x, i); bindDetail(i); refresh(); });
          return;
        }
        x.action[el.dataset.f] = el.dataset.f === 'category' ? el.value : Number(el.value) || null;
        refresh();
      };
    };
    $$('[data-kind]').forEach((el) => (el.onchange = () => {
      const i = Number(el.dataset.kind), x = data.items[i];
      x.action = el.value === 'esle' ? x.match : { kind: el.value };
      $(`[data-detcell="${i}"]`).innerHTML = detail(x, i); bindDetail(i); refresh();
    }));
    $$('[data-flip]').forEach((el) => (el.onclick = () => { const x = data.items[Number(el.dataset.flip)]; x.amount = -x.amount; x.action = { kind: '' }; drawList(); }));
    data.items.forEach((x, i) => bindDetail(i));
    refresh();
    if ($('#exsave')) $('#exsave').onclick = async (ev) => {
      ev.target.disabled = true;
      try {
        const r = await POST(`/hesaplar/${accId}/ekstre-kaydet`, { items: open.filter((x) => !incomplete(x)), son_tarih: data.last_balance != null ? data.last_date : null });
        invalidate(); pageDirty = false;
        await read(data.header >= 0 ? { header: data.header, map: data.map } : undefined);
        const diff = r.bakiye != null ? r.bakiye - data.last_balance : 0;
        const box = document.createElement('div');
        box.className = diff ? 'warn-box' : 'info-box';
        box.innerHTML = `<b>${r.count} satır kaydedildi.</b> ` + (r.bakiye == null ? '' : diff
          ? `${fd(data.last_date)} günü sonunda programdaki bakiye ${tl(r.bakiye, true)}, ekstredeki ${tl(data.last_balance, true)}. Aradaki ${tl(Math.abs(diff), true)} fark; aktarılmayan satırlardan, eksik ekstre döneminden ya da açılış bakiyesinden kaynaklanabilir.`
          : `Programdaki bakiye ekstredeki bakiyeyle aynı: ${tl(r.bakiye, true)}.`) + ` <a href="#/hesap/${accId}">Hesap hareketlerine git</a>`;
        $('#exmap').prepend(box); box.scrollIntoView({ block: 'center' });
      } catch (e) { toast(e.message, true); ev.target.disabled = false; }
    };
  }
});

// ============================================================ Nakit akışı
// Dönem sonu bakiyesini çizgi, güvenlik eşiğini kesikli çizgi olarak çizer.
function cashChart(cf) {
  const rows = cf.rows;
  if (!rows.length) return '';
  const W = 960, H = 280, L = 92, R = 40, T = 18, B = 46;
  const vals = [cf.opening, ...rows.map((r) => r.closing), ...rows.map((r) => r.lowest), cf.threshold, 0];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) { hi += 100000; lo -= 100000; }
  const pad = (hi - lo) * 0.08; hi += pad; lo -= pad;
  const x = (i) => L + (W - L - R) * (rows.length === 1 ? 0.5 : i / (rows.length - 1));
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const ticks = 5;
  const grid = Array.from({ length: ticks + 1 }, (_, i) => lo + (hi - lo) * i / ticks).map((v) =>
    `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#eef0f4"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#6b7385">${tl(Math.round(v / 100000) * 100000).replace(/,00$/, '')}</text>`).join('');
  const pts = rows.map((r, i) => `${x(i)},${y(r.closing)}`).join(' ');
  const every = Math.ceil(rows.length / 12);
  const labels = rows.map((r, i) => (i % every === 0 ? `<text x="${x(i)}" y="${H - B + 18}" text-anchor="middle" font-size="11" fill="#6b7385">${esc(r.label.replace(/ \d{4}$/, (m) => ' ' + m.trim().slice(2)))}</text>` : '')).join('');
  const dots = rows.map((r, i) => `<circle cx="${x(i)}" cy="${y(r.closing)}" r="${r.short ? 5 : 3.5}" fill="${r.short ? '#c62f2f' : '#1f5fbf'}"><title>${esc(r.label)}: ${tl(r.closing, true)}</title></circle>`).join('');
  const zero = lo < 0 && hi > 0 ? `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="#9aa3b5"/>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;background:#fff;border:1px solid var(--line);border-radius:8px">
    ${grid}${zero}
    <line x1="${L}" x2="${W - R}" y1="${y(cf.threshold)}" y2="${y(cf.threshold)}" stroke="#c62f2f" stroke-dasharray="6 4"/>
    <text x="${W - R}" y="${y(cf.threshold) - 6}" text-anchor="end" font-size="11" fill="#c62f2f">Güvenlik eşiği ${tl(cf.threshold, true)}</text>
    <polyline points="${pts}" fill="none" stroke="#1f5fbf" stroke-width="2.5"/>${dots}${labels}
    <text x="${L}" y="${H - 8}" font-size="11" fill="#6b7385">Dönem sonu tahmini kasa + banka bakiyesi (₺)</text></svg>`;
}

function shortageBox(cf) {
  if (cf.first_shortage) {
    const s = cf.first_shortage;
    return `<div class="warn-box" style="background:#fde7e7;border-color:#f3b9b9;color:#8f1f1f"><b>Nakit en erken ${esc(s.label)} döneminde yetersiz kalıyor.</b>
      Bakiye ${tl(Math.min(s.end_balance, s.lowest), true)} seviyesine iniyor; güvenlik eşiğine göre açık <b>${tl(s.gap, true)}</b>.</div>`;
  }
  return `<div class="info" style="background:#e3f5ea;border-color:#b9e2c8;color:#1d5e37">Önümüzdeki ${cf.rows.length} ${cf.period === 'hafta' ? 'haftada' : 'ayda'} nakit yeterli görünüyor. En düşük bakiye: ${tl(cf.min_balance.amount, true)} (${esc(cf.min_balance.label)}).</div>`;
}

async function recurringForm(r = {}) {
  modal({
    title: r.id ? 'Tekrarlayan kalemi düzenle' : 'Yeni tekrarlayan kalem',
    body: `<div class="grid">
      ${field('Ad *', `<input name="name" list="reccats" value="${esc(r.name || '')}" placeholder="ör. Kira">`, 'wide')}
      <datalist id="reccats">${['Kira', 'Maaşlar', 'SGK primi', 'KDV', 'Muhtasar', 'Elektrik', 'Su', 'Doğalgaz', 'İnternet / telefon', 'Muhasebe ücreti', 'Kira geliri'].map((c) => `<option>${c}</option>`).join('')}</datalist>
      ${field('Yön', sel('direction', [['cikis', 'Çıkış (gider)'], ['giris', 'Giriş (gelir)']], r.direction || 'cikis'))}
      ${field('Aylık tutar *', money('amount', r.amount || 0))}
      ${field('Ayın kaçında', inp('day_of_month', r.day_of_month || 1, 'type="number" min="1" max="31"'))}
      ${field('Başlangıç', dateInp('start_date', r.start_date || today()))}
      ${field('Bitiş (boşsa süresiz)', dateInp('end_date', r.end_date || ''))}</div>`,
    onSave: async (el, close) => {
      const v = formValues(el);
      if (r.id) await PUT('/tekrarlayan/' + r.id, v); else await POST('/tekrarlayan', v);
      close(); toast('Kaydedildi.'); reload();
    },
  });
}

route(/^\/nakit$/, async (main, m, q) => {
  const period = q.donem === 'hafta' ? 'hafta' : 'ay';
  const delay = q.gecikme || '0';
  const [cf, recs] = await Promise.all([GET('/nakit-akisi?' + new URLSearchParams({ period, delay_days: delay })), GET('/tekrarlayan')]);
  const link = (k, v) => '#/nakit?' + new URLSearchParams({ donem: period, gecikme: delay, [k]: v });
  main.innerHTML = `<h1>Nakit Akışı</h1>
    <div class="toolbar">
      <a class="btn ${period === 'ay' ? 'primary' : ''}" href="${link('donem', 'ay')}">Aylık (12 ay)</a>
      <a class="btn ${period === 'hafta' ? 'primary' : ''}" href="${link('donem', 'hafta')}">Haftalık (26 hafta)</a>
      <span class="muted" style="margin-left:12px">Tahsilatlar gecikirse:</span>
      ${[['0', 'Zamanında'], ['15', '15 gün geç'], ['30', '30 gün geç'], ['60', '60 gün geç']].map(([v, n]) => `<a class="btn ${delay === v ? 'primary' : ''}" href="${link('gecikme', v)}">${n}</a>`).join('')}
    </div>
    ${shortageBox(cf)}
    ${cashChart(cf)}
    <h2>Dönem tablosu <span class="muted" style="font-weight:400;font-size:12px">Satıra tıklayınca o dönemin kalemleri açılır.</span></h2>
    ${table(['Dönem', { t: 'Dönem başı', num: 1 }, { t: 'Girişler', num: 1 }, { t: 'Çıkışlar', num: 1 }, { t: 'Net', num: 1 }, { t: 'Dönem sonu', num: 1 }, { t: 'Dönem içi en düşük', num: 1 }],
      cf.rows.map((r, i) => `<tr data-p="${i}" style="cursor:pointer" class="${r.short ? 'row-gecikmis' : ''}"><td>${esc(r.label)}</td><td class="num">${tl(r.opening)}</td>
        <td class="num pos">${tl(r.inflow)}</td><td class="num neg">${tl(r.outflow)}</td><td class="num ${balClass(r.net)}">${tl(r.net)}</td>
        <td class="num ${r.short ? 'neg' : ''}"><b>${tl(r.closing)}</b></td><td class="num ${r.lowest < cf.threshold ? 'neg' : ''}">${tl(r.lowest)}</td></tr>
        <tr data-d="${i}" style="display:none"><td colspan="7" style="background:#fafbfd">${r.events.length ? `<table style="background:transparent"><tbody>${r.events.map((e) => `<tr>
          <td style="width:110px">${fd(e.date)}${e.overdue ? ' <span class="badge gecikmis">Gecikmiş</span>' : ''}${e.shifted ? ` <span class="badge hafta" title="Asıl vade ${fd(e.original_date)}">Kaydırıldı</span>` : ''}</td>
          <td>${esc(e.kind)}</td><td>${esc(e.party || '')}</td><td>${esc(e.description || '')}</td><td class="num ${e.amount > 0 ? 'pos' : 'neg'}">${tl(e.amount)}</td></tr>`).join('')}</tbody></table>` : '<span class="muted">Bu dönemde kalem yok.</span>'}</td></tr>`))}
    <p class="muted">Başlangıç: bugünkü kasa ve banka toplamı ${tl(cf.opening, true)} (kredi kartı hariç). Vadesi geçmiş açık kalemler ilk döneme alınır. Alınan çekler vade tarihinde giriş, verilen çekler ve kredi taksitleri vade tarihinde çıkış sayılır.</p>
    <div class="card"><h2 style="margin-top:0">Ayarlar</h2><div class="grid">
      ${field('Güvenlik eşiği (kasa+banka bunun altına düşerse uyarı)', money('nakit_esik', cf.threshold, 'id="esik"'))}
      <div style="align-self:flex-end"><button id="saveesik">Kaydet</button></div></div></div>
    <h2>Tekrarlayan gelir ve giderler <button class="small primary" id="newrec" style="margin-left:8px">+ Ekle</button></h2>
    <p class="muted" style="margin-top:-4px">Kira, maaş, SGK, vergi gibi her ay tekrarlayan ödemeler. Girilmezse tablo olduğundan iyimser görünür.</p>
    ${table(['Ad', 'Yön', 'Ayın günü', { t: 'Aylık tutar', num: 1 }, 'Geçerlilik', ''], recs.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.direction === 'giris' ? 'Giriş' : 'Çıkış'}</td>
      <td>${r.day_of_month}</td><td class="num ${r.direction === 'giris' ? 'pos' : 'neg'}">${tl(r.amount)}</td><td>${fd(r.start_date)} – ${r.end_date ? fd(r.end_date) : 'süresiz'}</td>
      <td class="num"><button class="small" data-edit="${r.id}">Düzenle</button> <button class="small danger" data-del="${r.id}">Sil</button></td></tr>`),
      { empty: 'Henüz tekrarlayan kalem yok.', foot: recs.length ? `<tr><td colspan="3">Aylık net</td><td class="num">${tl(recs.reduce((s, r) => s + (r.direction === 'giris' ? r.amount : -r.amount), 0))}</td><td colspan="2"></td></tr>` : '' })}
    <div class="toolbar" style="margin-top:12px"><button id="csv">Excel'e aktar</button></div>`;
  $$('[data-p]').forEach((tr) => (tr.onclick = () => { const d = $(`[data-d="${tr.dataset.p}"]`); d.style.display = d.style.display === 'none' ? '' : 'none'; }));
  $('#saveesik').onclick = async () => { await PUT('/ayarlar', { nakit_esik: parseTL($('#esik').value) || 0 }); toast('Eşik kaydedildi.'); reload(); };
  $('#newrec').onclick = () => recurringForm();
  $$('[data-edit]').forEach((b) => (b.onclick = () => recurringForm(recs.find((r) => String(r.id) === b.dataset.edit))));
  $$('[data-del]').forEach((b) => (b.onclick = () => confirmBox('Bu tekrarlayan kalem silinsin mi?', async () => { await DEL('/tekrarlayan/' + b.dataset.del); reload(); })));
  $('#csv').onclick = () => exportExcel('Nakit Akışı', ['Dönem', 'Dönem başı', 'Girişler', 'Çıkışlar', 'Net', 'Dönem sonu', 'En düşük'],
    cf.rows.map((r) => [r.label, csvMoney(r.opening), csvMoney(r.inflow), csvMoney(r.outflow), csvMoney(r.net), csvMoney(r.closing), csvMoney(r.lowest)]));
});

// ============================================================ Gelir - gider tablosu
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
function incomeTable(ie) {
  const now = new Date();
  const lastMonth = ie.year === now.getFullYear() ? now.getMonth() + 1 : 12;
  const firstUsed = ie.months.findIndex((r) => r.income || r.expense);
  const rows = ie.months.filter((r) => r.month <= lastMonth && (firstUsed < 0 || r.month > firstUsed));
  const tot = rows.reduce((t, r) => { for (const k of Object.keys(r)) if (k !== 'month') t[k] = (t[k] || 0) + r[k]; return t; }, {});
  const cells = (r) => `<td class="num">${tl(r.sales)}</td><td class="num">${tl(r.other_income)}</td><td class="num pos"><b>${tl(r.income)}</b></td>
    <td class="num">${tl(r.purchases)}</td><td class="num">${tl(r.expenses)}</td><td class="num">${tl(r.loan_cost)}</td><td class="num neg"><b>${tl(r.expense)}</b></td>
    <td class="num ${balClass(r.diff)}"><b>${tl(r.diff)}</b></td>`;
  return table(['Ay', { t: 'Satışlar', num: 1 }, { t: 'Diğer gelir', num: 1 }, { t: 'Toplam gelir', num: 1 }, { t: 'Alışlar', num: 1 }, { t: 'Masraflar', num: 1 }, { t: 'Kredi faiz+vergi', num: 1 }, { t: 'Toplam gider', num: 1 }, { t: 'Fark', num: 1 }],
    rows.map((r) => `<tr><td>${AYLAR[r.month - 1]}</td>${cells(r)}</tr>`), { foot: `<tr><td>${ie.year} toplamı</td>${cells(tot)}</tr>` });
}
// ============================================================ Raporlar
const reportTabs = (active) => `<div class="tabs">${[['kdv', 'KDV'], ['mutabakat', 'Alış-satış mutabakatı'], ['yaslandirma', 'Yaşlandırma'], ['karlilik', 'Kârlılık'], ['envanter', 'Stok envanteri'], ['gunluk', 'Günlük kasa'], ['masraflar', 'Masraflar']].map(([v, n]) => `<a href="#/raporlar/${v}" class="${active === v ? 'active' : ''}">${n}</a>`).join('')}</div>`;
const reportHead = (title, active) => `<h1>${title} <span class="actions"><button id="csv">Excel'e aktar</button><button onclick="print()">Yazdır</button></span></h1>${reportTabs(active)}`;
const yearPick = (y) => { const n = new Date().getFullYear(); return `<div class="toolbar"><b>Yıl:</b> ${sel('yil', [n + 1, n, n - 1, n - 2, n - 3, n - 4].map((x) => [x, x]), y, 'id="yil" style="width:auto"')}</div>`; };

route(/^\/raporlar(?:\/kdv)?$/, async (main, m, q) => {
  const r = await GET('/rapor/kdv?yil=' + (q.yil || workYear()));
  const cols = ['sales_base', 'output', 'withheld_sales', 'purchase_base', 'input', 'carry_in', 'payable', 'carry_out', 'kdv2'];
  const used = r.months.filter((x) => x.count || x.carry_in);
  const sum = (k) => used.reduce((s, x) => s + x[k], 0);
  main.innerHTML = `${reportHead('KDV Raporu', 'kdv')}${yearPick(r.year)}
    ${table(['Ay', { t: 'Satış matrahı', num: 1 }, { t: 'Hesaplanan KDV', num: 1 }, { t: 'Alıcının tevkifatı', num: 1 }, { t: 'Alış matrahı', num: 1 }, { t: 'İndirilecek KDV', num: 1 }, { t: 'Önceki aydan devir', num: 1 }, { t: 'Ödenecek KDV', num: 1 }, { t: 'Sonraki aya devir', num: 1 }, { t: '2 No.lu KDV', num: 1 }],
      used.map((x) => `<tr><td><a href="#/raporlar/kdv/${r.year}-${String(x.month).padStart(2, '0')}">${AYLAR[x.month - 1]}</a></td>${cols.map((k) => `<td class="num ${k === 'payable' && x[k] ? 'neg' : ''}">${k === 'payable' ? `<b>${tl(x[k])}</b>` : tl(x[k])}</td>`).join('')}</tr>`),
      { empty: 'Bu yıl için kayıt yok.', foot: used.length ? `<tr><td>${r.year} toplamı</td>${cols.map((k) => `<td class="num">${['carry_in', 'carry_out'].includes(k) ? '' : tl(sum(k))}</td>`).join('')}</tr>` : '' })}
    <div class="card" style="margin-top:16px"><div class="grid">${field(`${r.year - 1} yılından devreden KDV`, money('devir', r.opening))}<div style="align-self:end"><button id="savedevir">Kaydet</button></div></div></div>
    <p class="muted">Ayın ayrıntısı için ay adına tıklayın. Rapor, programa girilen satış, alış ve iadelerden hesaplanır: satıştan iadeler indirilecek KDV'ye, alıştan iadeler hesaplanan KDV'ye eklenir. Kasa/bankadan girilen masrafların KDV'si burada yoktur; KDV'sini indireceğiniz masrafları alış olarak girin. "2 No.lu KDV", tevkifatlı alışlarda sizin ödeyeceğiniz kısımdır. Beyannameden önce kontrol içindir.</p>`;
  $('#yil').onchange = () => { location.hash = '#/raporlar/kdv?yil=' + $('#yil').value; };
  $('#savedevir').onclick = async () => { try { await PUT('/rapor/kdv-devir', { yil: r.year, tutar: formValues(main).devir }); toast('Devreden KDV kaydedildi.'); reload(); } catch (e) { toast(e.message, true); } };
  $('#csv').onclick = () => exportExcel(`KDV ${r.year}`, ['Ay', 'Satış matrahı', 'Hesaplanan KDV', 'Alıcının tevkifatı', 'Alış matrahı', 'İndirilecek KDV', 'Önceki aydan devir', 'Ödenecek KDV', 'Sonraki aya devir', '2 No.lu KDV'], used.map((x) => [AYLAR[x.month - 1], ...cols.map((k) => csvMoney(x[k]))]));
});

route(/^\/raporlar\/kdv\/(\d{4}-\d{2})$/, async (main, m) => {
  const r = await GET('/rapor/kdv/' + m[1]);
  const part = (side, title) => {
    const rows = r.rows.filter((x) => x.side === side), rates = r.rates.filter((x) => x.side === side);
    const s = (k) => rows.reduce((t, x) => t + x[k], 0);
    return `<h2>${title}</h2>${rates.length ? `<p>${rates.map((g) => `<span class="badge">%${g.vat_rate}: matrah ${tl(g.base)}, KDV ${tl(g.vat)}</span>`).join(' ')}</p>` : ''}
      ${table(['Tarih', 'Belge no', 'Tür', 'Cari', 'VKN/TCKN', { t: 'KDV %', num: 1 }, { t: 'Matrah', num: 1 }, { t: 'KDV', num: 1 }, { t: 'Tevkifat', num: 1 }],
        rows.map((x) => `<tr><td>${fd(x.date)}</td><td><a href="#/belge/${x.id}">${esc(x.doc_no || '#' + x.id)}</a></td><td>${esc(x.kind_name)}</td><td>${esc(x.party_name)}</td><td>${esc(x.tax_no || '')}</td><td class="num">${x.vat_rate}</td><td class="num">${tl(x.base)}</td><td class="num">${tl(x.vat)}</td><td class="num">${x.withheld ? tl(x.withheld) : ''}</td></tr>`),
        { empty: 'Kayıt yok.', foot: `<tr><td colspan="6">Toplam</td><td class="num">${tl(s('base'))}</td><td class="num">${tl(s('vat'))}</td><td class="num">${tl(s('withheld'))}</td></tr>` })}`;
  };
  main.innerHTML = `<h1>${periodName(r.period)} KDV ayrıntısı <span class="actions"><button id="csv">Excel'e aktar</button><button onclick="print()">Yazdır</button></span></h1>
    ${part('hesaplanan', 'Hesaplanan KDV (satışlar ve alıştan iadeler)')}${part('indirilecek', 'İndirilecek KDV listesi (alışlar ve satıştan iadeler)')}`;
  $('#csv').onclick = () => exportExcel(`KDV ${r.period}`, ['Taraf', 'Tarih', 'Belge no', 'Tür', 'Cari', 'VKN/TCKN', 'KDV %', 'Matrah', 'KDV', 'Tevkifat'],
    r.rows.map((x) => [x.side === 'hesaplanan' ? 'Hesaplanan' : 'İndirilecek', fd(x.date), x.doc_no, x.kind_name, x.party_name, x.tax_no, x.vat_rate, csvMoney(x.base), csvMoney(x.vat), csvMoney(x.withheld)]));
});

// Aylık cari bazında alış-satış toplamları; Ba-Bs formunun kalkmasından sonra da karşılıklı kontrol için kullanılır
route(/^\/raporlar\/mutabakat$/, async (main, m, q) => {
  const lastMonth = addDays(today().slice(0, 8) + '01', -1).slice(0, 7);
  const ay = /^\d{4}-\d{2}$/.test(q.ay || '') ? q.ay : lastMonth;
  const min = q.min === '1' ? 500000 : 0;
  const rows = await GET('/rapor/mutabakat?' + new URLSearchParams({ from: ay + '-01', to: addDays(addMonths(ay + '-01', 1), -1), min }));
  const cols = ['Cari', 'VKN / TCKN', { t: 'Belge sayısı', num: 1 }, { t: 'KDV hariç', num: 1 }, { t: 'KDV', num: 1 }, { t: 'Toplam', num: 1 }, ''];
  const part = (side) => {
    const l = rows.filter((r) => r.side === side), s = (k) => l.reduce((t, r) => t + r[k], 0);
    return table(cols, l.map((r) => `<tr><td><a href="#/cari/${r.party_id}">${esc(r.party_name)}</a></td><td>${esc(r.tax_no || '')}</td><td class="num">${r.count}</td><td class="num">${tl(r.base)}</td><td class="num">${tl(r.vat)}</td><td class="num">${tl(r.base + r.vat)}</td><td class="num"><button class="small" data-letter="${rows.indexOf(r)}">Mutabakat yazısı</button></td></tr>`),
      { empty: 'Bu ayda kayıt yok.', foot: `<tr><td colspan="2">Toplam (${l.length} cari)</td><td class="num">${s('count')}</td><td class="num">${tl(s('base'))}</td><td class="num">${tl(s('vat'))}</td><td class="num">${tl(s('base') + s('vat'))}</td><td></td></tr>` });
  };
  main.innerHTML = `${reportHead('Aylık Alış-Satış Mutabakatı', 'mutabakat')}
    <div class="toolbar"><b>Ay:</b> <input type="month" id="ay" value="${ay}" style="width:auto"><label class="wh-toggle"><input type="checkbox" id="min" ${min ? 'checked' : ''}> Yalnızca KDV hariç 5.000 ₺ ve üstü</label></div>
    <h2>${esc(periodName(ay))} satışları</h2>${part('satis')}<h2>${esc(periodName(ay))} alışları</h2>${part('alis')}
    <p class="muted">Ba-Bs bildirimi 2024 Eylül döneminden itibaren kaldırıldı; bu liste resmî bildirim değildir, carilerle karşılıklı kontrol içindir. Satıştan iadeler alış, alıştan iadeler satış tarafında gösterilir.</p>`;
  const go = () => { location.hash = '#/raporlar/mutabakat?' + new URLSearchParams({ ay: $('#ay').value, min: $('#min').checked ? 1 : 0 }); };
  $('#ay').onchange = go; $('#min').onchange = go;
  $$('[data-letter]').forEach((b) => (b.onclick = async () => {
    const r = rows[Number(b.dataset.letter)], f = await GET('/ayarlar');
    printEl(`<div class="paper">${paperHead(f, 'ALIŞ-SATIŞ MUTABAKATI', `Tarih: ${fd(today())}<br>Dönem: ${esc(periodName(ay))}`)}
      <p><b>Sayın ${esc(r.party_name)}</b>${r.tax_no ? `<br>${esc(r.tax_office || '')} ${esc(r.tax_no)}` : ''}</p>
      <p>${esc(periodName(ay))} döneminde kayıtlarımıza göre ${r.side === 'satis' ? 'firmanıza düzenlediğimiz' : 'firmanızdan aldığımız'} belgelerin toplamı aşağıdadır.</p>
      <table class="paper-kv"><tr><td>Belge sayısı</td><td><b>${r.count}</b></td></tr><tr><td>KDV hariç tutar</td><td><b>${tl(r.base, true)}</b></td></tr><tr><td>KDV</td><td>${tl(r.vat, true)}</td></tr><tr><td>Toplam</td><td>${tl(r.base + r.vat, true)}</td></tr></table>
      <p>Kayıtlarınızla karşılaştırıp aşağıdaki bölümü doldurarak imzalı ve kaşeli olarak göndermenizi rica ederiz.</p>
      <div class="paper-sign"><div>${esc(f.firma_unvan || '')}<br><br><br>Kaşe / imza</div></div>
      <hr><p><b>CEVAP</b></p><p>☐ Mutabıkız.</p><p>☐ Mutabık değiliz. Belge sayısı: ............ KDV hariç tutar: ........................ ₺</p>
      <div class="paper-sign"><div>${esc(r.party_name)}<br><br><br>Tarih / kaşe / imza</div></div></div>`);
  }));
  $('#csv').onclick = () => exportExcel(`Alış-Satış Mutabakatı ${ay}`, ['Tür', 'Cari', 'VKN/TCKN', 'Belge sayısı', 'KDV hariç', 'KDV', 'Toplam'], rows.map((r) => [r.side === 'satis' ? 'Satış' : 'Alış', r.party_name, r.tax_no, r.count, csvMoney(r.base), csvMoney(r.vat), csvMoney(r.base + r.vat)]));
});

route(/^\/raporlar\/yaslandirma$/, async (main, m, q) => {
  const side = q.taraf === 'borc' ? 'borc' : 'alacak';
  const rows = await GET('/rapor/yaslandirma?taraf=' + side);
  const cols = [['ileri', 'Vadesi gelmemiş'], ['d30', '1-30 gün geçmiş'], ['d60', '31-60 gün'], ['d90', '61-90 gün'], ['d91', '90 günden fazla'], ['total', 'Toplam']];
  main.innerHTML = `${reportHead('Cari Yaşlandırma', 'yaslandirma')}
    <div class="toolbar">${[['alacak', 'Alacaklarımız'], ['borc', 'Borçlarımız']].map(([v, n]) => `<a class="btn ${side === v ? 'primary' : ''}" href="#/raporlar/yaslandirma?taraf=${v}">${n}</a>`).join('')}</div>
    ${table(['Cari', 'Telefon', ...cols.map(([, t]) => ({ t, num: 1 })), { t: 'En eski gecikme', num: 1 }, ''],
      rows.map((r) => `<tr><td><a href="#/cari/${r.party_id}">${esc(r.party_name)}</a></td><td>${esc(r.phone || '')}</td>${cols.map(([k]) => `<td class="num ${r[k] && ['d60', 'd90', 'd91'].includes(k) ? 'neg' : ''}">${r[k] ? (k === 'total' ? `<b>${tl(r[k])}</b>` : tl(r[k])) : ''}</td>`).join('')}<td class="num">${r.max_late ? r.max_late + ' gün' : ''}</td><td class="num">${side === 'alacak' && r.max_late ? `<button class="small" data-rem="${r.party_id}" data-amt="${r.total - r.ileri}">Hatırlat</button>` : ''}</td></tr>`),
      { empty: side === 'alacak' ? 'Açık alacak yok.' : 'Açık borç yok.', foot: `<tr><td colspan="2">Toplam</td>${cols.map(([k]) => `<td class="num">${tl(rows.reduce((s, r) => s + r[k], 0))}</td>`).join('')}<td></td><td></td></tr>` })}
    <p class="muted">Gecikmesi en çok olan cari en üsttedir. Tahsilat ve ödemeler en eski vadeden başlayarak düşülür. Elinizdeki ya da verdiğiniz çekler ödenmiş sayılır.</p>`;
  $$('[data-rem]').forEach((b) => (b.onclick = () => remindForm(b.dataset.rem, Number(b.dataset.amt), 1)));
  $('#csv').onclick = () => exportExcel(side === 'alacak' ? 'Alacak Yaşlandırma' : 'Borç Yaşlandırma', ['Cari', 'Telefon', ...cols.map(([, t]) => t), 'En eski gecikme (gün)'], rows.map((r) => [r.party_name, r.phone, ...cols.map(([k]) => csvMoney(r[k])), r.max_late]));
});

route(/^\/raporlar\/karlilik$/, async (main, m, q) => {
  const per = periodOf(q);
  const r = await GET('/rapor/karlilik?' + new URLSearchParams({ from: per.from, to: per.to }));
  const byParty = q.gore === 'cari';
  const list = byParty ? r.parties : r.products;
  const pct = (x) => { const known = x.revenue - x.unknown; return known > 0 ? '%' + (x.profit / known * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) : ''; };
  main.innerHTML = `${reportHead('Satış ve Kârlılık', 'karlilik')}
    <div class="toolbar">${[['', 'Mal ve hizmete göre'], ['cari', 'Müşteriye göre']].map(([v, n]) => `<a class="btn ${(q.gore || '') === v ? 'primary' : ''}" href="#/raporlar/karlilik?${new URLSearchParams({ ...q, gore: v })}">${n}</a>`).join('')}</div>
    ${yearBar('#/raporlar/karlilik', q, per, { gore: q.gore })}
    <div class="cards"><div class="stat"><div class="label">Satış (KDV hariç)</div><div class="value">${tl(r.total.revenue, true)}</div></div>
      <div class="stat"><div class="label">Satılanların maliyeti</div><div class="value">${tl(r.total.cost, true)}</div></div>
      <div class="stat"><div class="label">Brüt kâr ${pct(r.total)}</div><div class="value ${balClass(r.total.profit)}">${tl(r.total.profit, true)}</div></div>
      ${r.total.unknown ? `<div class="stat"><div class="label">Maliyeti bilinmeyen satış</div><div class="value">${tl(r.total.unknown, true)}</div></div>` : ''}</div>
    ${table([byParty ? 'Müşteri' : 'Mal / hizmet', ...(byParty ? [] : [{ t: 'Miktar', num: 1 }]), { t: 'Satış', num: 1 }, { t: 'Maliyet', num: 1 }, { t: 'Brüt kâr', num: 1 }, { t: 'Kâr oranı', num: 1 }],
      list.map((x) => `<tr><td>${x.product_id ? `<a href="#/stoklar/${x.product_id}">${esc(x.name)}</a>` : x.party_id ? `<a href="#/cari/${x.party_id}">${esc(x.name)}</a>` : esc(x.name)}</td>${byParty ? '' : `<td class="num">${esc(qtyFmt(x.quantity))} ${esc(x.unit)}</td>`}
        <td class="num">${tl(x.revenue)}</td><td class="num">${x.unknown === x.revenue && x.revenue ? '<span class="muted">bilinmiyor</span>' : tl(x.cost)}</td><td class="num ${balClass(x.profit)}">${x.unknown === x.revenue && x.revenue ? '' : `<b>${tl(x.profit)}</b>`}</td><td class="num">${pct(x)}</td></tr>`), { empty: `${periodText(per)} için satış yok.` })}
    <p class="muted">Maliyet, stok kartının ortalama alış maliyetidir (hizmette kartın alış fiyatı). Stok kartı seçilmeden girilen satırların maliyeti bilinmediği için kâra katılmaz. Kira, maaş gibi genel giderler düşülmemiştir.</p>`;
  bindYearBar('#/raporlar/karlilik', { gore: q.gore });
  $('#csv').onclick = () => exportExcel('Kârlılık', [byParty ? 'Müşteri' : 'Mal / hizmet', 'Miktar', 'Satış', 'Maliyet', 'Maliyeti bilinmeyen', 'Brüt kâr'], list.map((x) => [x.name, byParty ? '' : qtyFmt(x.quantity), csvMoney(x.revenue), csvMoney(x.cost), csvMoney(x.unknown), csvMoney(x.profit)]));
});

route(/^\/raporlar\/envanter$/, async (main, m, q) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q.tarih || '') ? q.tarih : today();
  const rows = (await GET('/stoklar?' + new URLSearchParams({ kind: 'stok', tarih: date }))).filter((p) => p.qty || q.hepsi);
  const total = rows.reduce((t, p) => t + p.value, 0);
  main.innerHTML = `${reportHead('Stok Envanteri', 'envanter')}
    <div class="toolbar"><b>Tarih:</b> <input type="date" id="tarih" value="${date}" style="width:auto"><a class="btn" href="#/raporlar/envanter?tarih=${Number(today().slice(0, 4)) - 1}-12-31">Geçen yıl sonu</a><a class="btn" href="#/raporlar/envanter?tarih=${today()}">Bugün</a>
      <label class="wh-toggle"><input type="checkbox" id="hepsi" ${q.hepsi ? 'checked' : ''}> Miktarı sıfır olanları da göster</label></div>
    ${table(['Kod', 'Adı', 'Grup', { t: 'Miktar', num: 1 }, 'Birim', { t: 'Ortalama maliyet', num: 1 }, { t: 'Değer', num: 1 }], rows.map((p) => `<tr><td>${esc(p.code || '')}</td><td><a href="#/stoklar/${p.id}">${esc(p.name)}</a></td><td>${esc(p.grp || '')}</td><td class="num ${p.qty < 0 ? 'neg' : ''}">${esc(qtyFmt(p.qty))}</td><td>${esc(p.unit)}</td><td class="num">${tl(p.avg_cost)}</td><td class="num">${tl(p.value)}</td></tr>`),
      { empty: 'Bu tarihte stok yok.', foot: `<tr><td colspan="6">${fd(date)} sonu stok değeri (${rows.length} kart)</td><td class="num">${tl(total)}</td></tr>` })}
    <p class="muted">Seçtiğiniz günün sonundaki miktarlardır. Değer, o güne kadarki alışların KDV hariç ağırlıklı ortalama maliyetiyle hesaplanır.</p>`;
  const go = () => { location.hash = '#/raporlar/envanter?' + new URLSearchParams({ tarih: $('#tarih').value, ...($('#hepsi').checked ? { hepsi: 1 } : {}) }); };
  $('#tarih').onchange = go; $('#hepsi').onchange = go;
  $('#csv').onclick = () => exportExcel(`Stok Envanteri ${date}`, ['Kod', 'Adı', 'Grup', 'Miktar', 'Birim', 'Ortalama maliyet', 'Değer'], rows.map((p) => [p.code, p.name, p.grp, qtyFmt(p.qty), p.unit, csvMoney(p.avg_cost), csvMoney(p.value)]));
});

route(/^\/raporlar\/gunluk$/, async (main, m, q) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q.tarih || '') ? q.tarih : today();
  const accs = await GET('/rapor/gunluk?tarih=' + date);
  const link = (d) => '#/raporlar/gunluk?tarih=' + d;
  const active = accs.filter((a) => a.rows.length);
  main.innerHTML = `${reportHead('Günlük Kasa Raporu', 'gunluk')}
    <div class="toolbar"><a class="btn" href="${link(addDays(date, -1))}">‹ Önceki gün</a><input type="date" id="tarih" value="${date}" style="width:auto"><a class="btn" href="${link(addDays(date, 1))}">Sonraki gün ›</a></div>
    ${table(['Hesap', { t: 'Gün başı', num: 1 }, { t: 'Giren', num: 1 }, { t: 'Çıkan', num: 1 }, { t: 'Gün sonu', num: 1 }], accs.map((a) => `<tr><td><a href="#/hesap/${a.id}">${esc(a.name)}</a> <span class="muted">${typeName(a.type)}${isFx(a.currency) ? ', ' + a.currency : ''}</span></td><td class="num">${tl(a.opening)}</td><td class="num pos">${a.in ? tl(a.in) : ''}</td><td class="num neg">${a.out ? tl(a.out) : ''}</td><td class="num"><b>${tl(a.closing)}</b></td></tr>`))}
    ${active.map((a) => `<h2>${esc(a.name)}</h2>${table(['Açıklama', { t: 'Giriş', num: 1 }, { t: 'Çıkış', num: 1 }], a.rows.map((r) => `<tr><td>${esc(r.description)}</td><td class="num pos">${r.amount > 0 ? tl(r.amount) : ''}</td><td class="num neg">${r.amount < 0 ? tl(-r.amount) : ''}</td></tr>`))}`).join('') || '<p class="muted">Bu tarihte kasa ya da banka hareketi yok.</p>'}`;
  $('#tarih').onchange = () => { location.hash = link($('#tarih').value); };
  $('#csv').onclick = () => exportExcel(`Günlük Kasa ${date}`, ['Hesap', 'Açıklama', 'Giriş', 'Çıkış'], accs.flatMap((a) => [[a.name, 'Gün başı bakiyesi', csvMoney(a.opening), ''], ...a.rows.map((r) => [a.name, r.description, r.amount > 0 ? csvMoney(r.amount) : '', r.amount < 0 ? csvMoney(-r.amount) : '']), [a.name, 'Gün sonu bakiyesi', csvMoney(a.closing), '']]));
});

route(/^\/raporlar\/masraflar$/, async (main, m, q) => {
  const r = await GET('/rapor/masraflar?yil=' + (q.yil || workYear()));
  const part = (side, title) => {
    const rows = r.rows.filter((x) => x.side === side);
    return `<h2>${title}</h2>${table(['Kategori', ...AYLAR.map((t) => ({ t: t.slice(0, 3), num: 1 })), { t: 'Toplam', num: 1 }],
      rows.map((x) => `<tr><td>${esc(x.category)}</td>${x.months.map((v) => `<td class="num">${v ? tl(v) : ''}</td>`).join('')}<td class="num"><b>${tl(x.total)}</b></td></tr>`),
      { empty: 'Kayıt yok.', foot: `<tr><td>Toplam</td>${AYLAR.map((_, i) => `<td class="num">${tl(rows.reduce((s, x) => s + x.months[i], 0))}</td>`).join('')}<td class="num">${tl(rows.reduce((s, x) => s + x.total, 0))}</td></tr>` })}`;
  };
  main.innerHTML = `${reportHead('Masraf Dağılımı', 'masraflar')}${yearPick(r.year)}${part('gider', 'Masraflar')}${part('gelir', 'Diğer gelirler')}
    <p class="muted">Kasa ve Bankalar ekranından girilen masraf ve gelir kayıtlarıdır. Alış faturaları, kredi taksitleri ve hesaplar arası virmanlar dahil değildir.</p>`;
  $('#yil').onchange = () => { location.hash = '#/raporlar/masraflar?yil=' + $('#yil').value; };
  $('#csv').onclick = () => exportExcel(`Masraflar ${r.year}`, ['Tür', 'Kategori', ...AYLAR, 'Toplam'], r.rows.map((x) => [x.side === 'gider' ? 'Masraf' : 'Gelir', x.category, ...x.months.map(csvMoney), csvMoney(x.total)]));
});

// ============================================================ Faturalar
const INV_BADGE = { hazir: 'ileri', taslak: 'bugun', onaylandi: 'ok', iptal: 'karsiliksiz', gonderildi: 'bugun', hata: 'gecikmis', reddedildi: 'karsiliksiz' };
const PROFILE_NAME = { EARSIVFATURA: 'e-Arşiv fatura', TEMELFATURA: 'e-Fatura (temel)', TICARIFATURA: 'e-Fatura (ticari)' };
const INV_TYPE = { SATIS: 'Satış', IADE: 'İade', TEVKIFAT: 'Tevkifat', ISTISNA: 'İstisna', TEVKIFATIADE: 'Tevkifatlı iade' };

// KDV'si %0 satır içeren fatura için istisna kodu alanları
const exemptionFields = (codes, inv = {}) => `${field('KDV istisna kodu (KDV %0 satır var)', inp('exemption_code', inv.exemption_code || '', 'list="exlist" maxlength="3" placeholder="ör. 301"'))}
  ${field('İstisna açıklaması (listedeki kodlarda boş bırakabilirsiniz)', inp('exemption_text', inv.exemption_text || ''))}
  <datalist id="exlist">${codes.EXEMPTION.map((e) => `<option value="${e.code}">${esc(e.name)}</option>`).join('')}</datalist>`;
const PORTAL_URL = { test: 'https://earsivportaltest.efatura.gov.tr/login.jsp', canli: 'https://earsivportal.efatura.gov.tr/intragiris.html' };

async function invoiceCreateForm(documentId) {
  const [doc, codes] = await Promise.all([GET('/belgeler/' + documentId), GET('/vergi-kodlari')]);
  const zeroVat = doc.lines.some((l) => l.vat_rate === 0);
  modal({
    title: 'Fatura oluştur',
    body: `<div class="grid">${field('Fatura tarihi', dateInp('date'))}${field('Saat (boşsa şimdiki saat)', inp('time', '', 'type="time"'))}
      ${zeroVat ? exemptionFields(codes) : ''}
      ${field('Not (faturada görünür, isteğe bağlı)', inp('note'), 'wide')}</div>
      <p class="muted">Alıcı bilgileri cari karttan, satırlar satıştan alınır. e-Arşiv faturası düzenleme tarihinden en geç 7 gün içinde düzenlenmelidir.</p>`,
    saveText: 'Faturayı oluştur',
    onSave: async (el, close) => {
      const r = await POST('/faturalar', { document_id: documentId, ...formValues(el) });
      close(); toast('Fatura oluşturuldu.'); location.hash = '#/fatura/' + r.id;
    },
  });
}

route(/^\/faturalar$/, async (main, m, q) => {
  const per = periodOf(q);
  const [all, pending, ea, ef] = await Promise.all([GET('/faturalar?' + new URLSearchParams({ status: q.durum || '' })), GET('/faturasiz-satislar'), GET('/earsiv-ayar'), GET('/efatura-ayar')]);
  const es = ef.provider ? { user: 'x', hasPassword: ef.hasKey, env: ef.env } : ea;
  const list = all.filter((i) => inPeriod(per, i.date));
  main.innerHTML = `<h1>Faturalar <span class="actions"><button id="csv">Excel'e aktar</button><a class="btn primary" href="#/belge/yeni/satis?fatura=1">+ Yeni satış ve fatura</a></span></h1>
    ${!es.user || !es.hasPassword ? `<div class="warn-box">${ef.provider ? 'Fatura gönderebilmek için <a href="#/ayarlar">Ayarlar</a> ekranından entegratör API anahtarını girin.' : 'e-Arşiv Portalı\'na gönderebilmek için <a href="#/ayarlar">Ayarlar</a> ekranından portal kullanıcı kodu ve şifrenizi girin.'}</div>` : ''}
    ${es.env === 'test' ? `<div class="info">Fatura bağlantısı şu an <b>TEST</b> ortamında. Testte oluşturulan faturalar resmi değildir. Gerçek faturaya geçmek için Ayarlar'dan ortamı "Canlı" yapın.</div>` : ''}
    <div class="tabs">${[['', 'Tümü'], ['hazir', 'Programda hazır'], ['taslak', 'Portalda onay bekleyen'], ['gonderildi', 'Gönderildi'], ['onaylandi', 'Onaylanan'], ['hata', 'Hatalı'], ['reddedildi', 'Reddedilen'], ['iptal', 'İptal']].map(([v, n]) => `<a href="#/faturalar?durum=${v}" class="${(q.durum || '') === v ? 'active' : ''}">${n}</a>`).join('')}</div>
    ${yearBar('#/faturalar', q, per, { durum: q.durum })}
    ${table(['Tarih', 'Fatura no', 'Tür', 'Alıcı', 'VKN/TCKN', { t: 'Matrah', num: 1 }, { t: 'KDV', num: 1 }, { t: 'Toplam', num: 1 }, 'Durum'],
      list.map((i) => `<tr><td>${fd(i.date)}</td><td><a href="#/fatura/${i.id}">${esc(i.gib_no || 'Fatura #' + i.id)}</a></td><td>${INV_TYPE[i.type] || esc(i.type)}</td><td>${esc(i.recipient.name)}</td><td>${esc(i.recipient.tax_no || '')}</td>
        <td class="num">${tl(i.net_total)}</td><td class="num">${tl(i.vat_total)}</td><td class="num">${tl(i.total)}${i.fx ? `<br><small class="muted">${curMoney(i.fx.total, i.fx.currency)}</small>` : ''}</td>
        <td><span class="badge ${INV_BADGE[i.status]}">${esc(i.status_name)}</span>${i.gib_env === 'test' ? ' <span class="badge">TEST</span>' : ''}</td></tr>`), { empty: 'Henüz fatura yok.' })}
    <h2>Faturası kesilmemiş satışlar</h2>
    ${table(['Tarih', 'Belge', 'Cari', { t: 'Toplam', num: 1 }, ''], pending.map((d) => `<tr><td>${fd(d.date)}</td><td><a href="#/belge/${d.id}">${esc(d.doc_no || '#' + d.id)}</a></td>
      <td>${esc(d.party_name)}</td><td class="num">${tl(d.total)}</td><td class="num"><button class="small primary" data-inv="${d.id}">Fatura oluştur</button></td></tr>`), { empty: 'Faturası kesilmemiş satış yok.' })}`;
  bindYearBar('#/faturalar', { durum: q.durum });
  $$('[data-inv]').forEach((b) => (b.onclick = () => invoiceCreateForm(Number(b.dataset.inv))));
  $('#csv').onclick = () => exportExcel('Faturalar', ['Tarih', 'Fatura no', 'ETTN', 'Alıcı', 'VKN/TCKN', 'Matrah', 'KDV', 'Toplam', 'Durum'],
    list.map((i) => [fd(i.date), i.gib_no, i.uuid, i.recipient.name, i.recipient.tax_no, csvMoney(i.net_total), csvMoney(i.vat_total), csvMoney(i.total), i.status_name]));
});

route(/^\/fatura\/(\d+)$/, async (main, m) => {
  const [inv, firma, ea, ef] = await Promise.all([GET('/faturalar/' + m[1]), GET('/ayarlar'), GET('/earsiv-ayar'), GET('/efatura-ayar')]);
  const portal = inv.channel === 'portal';
  const v = inv.fx ? { ...inv, ...inv.fx } : inv; // dövizli faturada görüntü döviz tutarlarıyla
  const es = portal ? ea : ef;
  const r = inv.recipient;
  const env = inv.gib_env || es.env;
  const busy = async (btn, fn) => {
    const t = btn.textContent;
    btn.disabled = true; btn.textContent = 'Bağlanılıyor…';
    try { await fn(); } catch (e) { toast(e.message, true); } finally { btn.disabled = false; btn.textContent = t; }
  };
  const editBtn = '<button id="edit">Bilgileri düzelt</button>';
  const resetBtn = env === 'test' ? '<button id="reset">Test sonucunu sil, yeniden gönder</button>' : '';
  const actions = (portal ? {
    hazir: `<button class="primary" id="send">e-Arşiv'e taslak gönder</button>${editBtn}<button class="danger" id="del">Sil</button>`,
    taslak: `<button class="primary" id="refresh">Onay durumunu güncelle</button><button id="portal">Portaldaki faturayı aç</button><button class="danger" id="deldraft">Portaldaki taslağı sil</button>`,
    onaylandi: `<button class="primary" id="portal">Resmi faturayı aç / yazdır</button><button id="refresh">Durumu güncelle</button><button class="danger" id="markcancel">İptal edildi olarak işaretle</button>`,
    iptal: '<button id="portal">Portaldaki faturayı aç</button>',
  } : {
    hazir: `<button class="primary" id="esend">Faturayı gönder</button>${editBtn}<button id="xml">XML indir</button><button class="danger" id="del">Sil</button>`,
    gonderildi: `<button class="primary" id="refresh">Durumu güncelle</button><button id="pdf">PDF aç</button>${resetBtn}`,
    onaylandi: `<button class="primary" id="pdf">Resmi faturayı aç (PDF)</button><button id="refresh">Durumu güncelle</button><button id="xml">XML indir</button>${inv.profile === 'EARSIVFATURA' ? '<button class="danger" id="ecancel">Faturayı iptal et</button>' : '<button class="danger" id="markcancel">İptal edildi olarak işaretle</button>'}${resetBtn}`,
    hata: `<button class="primary" id="reset">Düzelttim, yeniden göndermeye hazırla</button><button id="refresh">Durumu güncelle</button>`,
    reddedildi: `<button id="pdf">PDF aç</button><button id="refresh">Durumu güncelle</button>${resetBtn}`,
    iptal: `<button id="pdf">PDF aç</button>${resetBtn}`,
  })[inv.status] || '';
  const guide = (portal ? {
    hazir: `Fatura programda hazır, henüz GİB'e gönderilmedi. Kontrol edip "e-Arşiv'e taslak gönder" düğmesine basın.`,
    taslak: `Fatura portala <b>taslak</b> olarak gönderildi${inv.gib_no ? ` (no: <b>${esc(inv.gib_no)}</b>)` : ''}. Şimdi <a href="${PORTAL_URL[env]}" target="_blank" rel="noopener">e-Arşiv Portalı</a>'na girin, <b>Belge İşlemleri › Düzenlenen Belgeler</b> ekranında faturayı seçip <b>SMS ile onaylayın</b>. Sonra buradan "Onay durumunu güncelle"ye basın.`,
    onaylandi: `Fatura GİB'de onaylandı${inv.approved_at ? ' (' + esc(inv.approved_at) + ')' : ''}. Resmi görüntüsünü açıp yazdırabilir veya PDF olarak kaydedebilirsiniz.`,
    iptal: 'Bu fatura iptal edildi olarak işaretlendi.',
  } : {
    hazir: `Fatura programda hazır, henüz gönderilmedi. "Faturayı gönder"e bastığınızda program alıcının e-Fatura kullanıcısı olup olmadığına bakar; kullanıcıysa e-Fatura, değilse e-Arşiv olarak ${esc(inv.channel_name)} üzerinden gönderir.`,
    gonderildi: 'Fatura gönderildi, sonucu bekleniyor. Birkaç dakika sonra "Durumu güncelle"ye basın.',
    onaylandi: `Fatura başarıyla iletildi${inv.approved_at ? ' (' + esc(inv.approved_at) + ')' : ''}.`,
    hata: 'Fatura kabul edilmedi. Aşağıdaki açıklamaya göre cari kartını ya da ayarları düzeltin, sonra yeniden göndermeye hazırlayın.',
    reddedildi: 'Alıcı bu faturayı reddetti. Satışı düzeltmek için cariye iade ya da yeni satış kaydı girmeniz gerekir.',
    iptal: 'Bu fatura iptal edildi.',
  })[inv.status];
  main.innerHTML = `<h1>${esc(inv.gib_no || 'Fatura #' + inv.id)} <span class="badge ${INV_BADGE[inv.status]}">${esc(inv.status_name)}</span>${env === 'test' && inv.status !== 'hazir' ? ' <span class="badge">TEST</span>' : ''}
    <span class="actions"><button onclick="print()">Önizlemeyi yazdır</button></span></h1>
    <div class="${inv.status === 'onaylandi' ? 'info' : 'warn-box'}">${guide}${inv.gib_message ? `<div class="muted" style="margin-top:4px">Son mesaj: ${esc(inv.gib_message)}</div>` : ''}</div>
    <div class="toolbar">${actions}<a class="btn" href="#/belge/${inv.document_id}">Satışa git</a></div>
    <div class="card invoice-paper">
      <div style="display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap">
        <div>${firma.firma_logo ? `<img class="paper-logo" src="${esc(firma.firma_logo)}" alt="">` : ''}<b style="font-size:16px">${esc(firma.firma_unvan)}</b><br>${esc(firma.firma_adres || '')}<br>${esc([firma.firma_ilce, firma.firma_il].filter(Boolean).join(' / '))}
          <br>Vergi dairesi: ${esc(firma.firma_vergi_dairesi || '-')} – VKN/TCKN: ${esc(firma.firma_vkn || '-')}${firma.firma_telefon ? '<br>Tel: ' + esc(firma.firma_telefon) : ''}</div>
        <div style="text-align:right"><b style="font-size:20px">${/^T/.test(inv.profile || '') ? 'e-FATURA' : portal || inv.profile ? 'e-ARŞİV FATURA' : 'FATURA'}</b><br>${inv.status === 'hazir' ? '<span class="neg">ÖNİZLEME – resmi değildir</span><br>' : ''}
          Fatura no: ${esc(inv.gib_no || '-')}<br>Tarih: ${fd(inv.date)} ${esc(inv.time.slice(0, 5))}<br>${inv.profile ? 'Senaryo: ' + esc(PROFILE_NAME[inv.profile]) + ' – ' : ''}Tip: ${esc((INV_TYPE[inv.type] || inv.type).toLocaleUpperCase('tr'))}${inv.return_ref ? `<br>İade edilen fatura: ${esc(inv.return_ref)}` : ''}${inv.despatches.length ? `<br>İrsaliye: ${inv.despatches.map((x) => `${esc(x.no)} (${fd(x.date)})`).join(', ')}` : ''}</div>
      </div>
      <hr style="border:none;border-top:1px solid var(--line);margin:14px 0">
      <div><b>SAYIN</b><br>${esc(r.name)}<br>${esc(r.address || '')} ${esc([r.district, r.city].filter(Boolean).join(' / '))}<br>
        ${r.tax_no ? `${r.tax_no.length === 10 ? 'VKN' : 'TCKN'}: ${esc(r.tax_no)}${r.tax_office ? ' – Vergi dairesi: ' + esc(r.tax_office) : ''}` : 'Nihai tüketici'}</div>
      <p class="muted" style="font-size:12px">ETTN: ${esc(inv.uuid)}</p>
      ${table(['Sıra', 'Mal / hizmet', { t: 'Miktar', num: 1 }, { t: 'Birim fiyat', num: 1 }, { t: 'İskonto', num: 1 }, { t: 'KDV %', num: 1 }, { t: 'KDV', num: 1 }, { t: 'Tutar', num: 1 }],
        v.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.description)}</td><td class="num">${l.quantity.toLocaleString('tr-TR')} ${esc(l.unit)}</td><td class="num">${tl(l.unit_price)}</td>
          <td class="num">${l.gross_amount !== l.net_amount ? `%${l.discount_rate} ${tl(l.gross_amount - l.net_amount)}` : ''}</td><td class="num">${l.vat_rate}</td><td class="num">${tl(l.vat_amount)}</td><td class="num">${tl(l.net_amount)}</td></tr>`))}
      <div class="summary"><table>
        <tr><td>Mal / hizmet toplamı</td><td class="num">${tl(v.gross_total)}</td></tr>
        ${v.discount_total ? `<tr><td>Toplam iskonto</td><td class="num">${tl(v.discount_total)}</td></tr>` : ''}
        <tr><td>Matrah</td><td class="num">${tl(v.net_total)}</td></tr>
        <tr><td>Hesaplanan KDV</td><td class="num">${tl(v.vat_total)}</td></tr>
        ${v.withheld_total ? `<tr><td>Tevkif edilen KDV (${esc([...new Set(inv.lines.filter((l) => l.withholding_code).map((l) => `${l.withholding_code}, ${l.withholding_rate}/10`))].join('; '))})</td><td class="num">-${tl(v.withheld_total)}</td></tr>` : ''}
        <tr class="total"><td>Ödenecek tutar</td><td class="num">${curMoney(v.total, v.currency)}</td></tr></table></div>
      <p style="font-size:12px">${esc(inv.amount_words)}${inv.fx ? `<br>Kur: 1 ${inv.fx.currency} = ${rateText(inv.fx.rate)} TL. TL karşılığı: matrah ${tl(inv.net_total)}, KDV ${tl(inv.vat_total)}, ödenecek ${tl(inv.total)}` : ''}${inv.exemption_code ? `<br>KDV istisnası: ${esc(inv.exemption_code)} – ${esc(inv.exemption_text)}` : ''}${inv.note ? '<br>Not: ' + esc(inv.note) : ''}</p>
    </div>`;
  const on = (id, fn) => { const b = $('#' + id); if (b) b.onclick = () => fn(b); };
  on('send', (b) => confirmBox(`Fatura ${env === 'test' ? 'TEST' : 'CANLI (gerçek)'} e-Arşiv Portalı'na taslak olarak gönderilsin mi?`, () => busy(b, async () => {
    const res = await POST(`/faturalar/${inv.id}/gonder`); toast('Taslak gönderildi: ' + (res.gib_no || '')); reload();
  }), 'Gönder'));
  on('refresh', (b) => busy(b, async () => { const res = await POST(`/faturalar/${inv.id}/durum`); toast('Durum: ' + (res.portal_status || res.status_name || res.status)); reload(); }));
  on('esend', (b) => busy(b, async () => {
    const k = await GET(`/faturalar/${inv.id}/kontrol`);
    const how = k.alias ? 'e-Fatura kullanıcısı olduğu için e-Fatura' : 'e-Fatura kullanıcısı olmadığı için e-Arşiv fatura';
    const what = `${r.name}, ${how} kesilecek. Tutar: ${curMoney(v.total, v.currency)}. ${k.env === 'test' ? 'TEST ortamı: bu fatura resmi değildir.' : 'CANLI ortam: bu gerçek ve resmi bir faturadır.'} Gönderilsin mi?`;
    confirmBox(what, async () => { const res = await POST(`/faturalar/${inv.id}/gonder`); toast('Fatura gönderildi' + (res.gib_no ? ': ' + res.gib_no : '.')); reload(); }, 'Gönder');
  }));
  on('pdf', (b) => busy(b, async () => {
    const res = await fetch(`/api/faturalar/${inv.id}/pdf`);
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'PDF alınamadı.');
    onizlePdf(await res.blob(), `${inv.gib_no || 'fatura-' + inv.id}.pdf`);
  }));
  on('xml', (b) => busy(b, async () => {
    const res = await fetch(`/api/faturalar/${inv.id}/xml`);
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'XML hazırlanamadı.');
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url; a.download = `${inv.gib_no || 'fatura-' + inv.id}.xml`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }));
  on('ecancel', (b) => confirmBox('Bu e-Arşiv faturası entegratörde iptal edilsin mi? İptal edilen fatura geçerliliğini yitirir.', () => busy(b, async () => { await POST(`/faturalar/${inv.id}/entegrator-iptal`); toast('Fatura iptal edildi.'); reload(); }), 'İptal et'));
  on('reset', () => confirmBox('Fatura yeniden gönderilebilir hale getirilsin mi?', async () => { await POST(`/faturalar/${inv.id}/sifirla`); reload(); }));
  on('edit', async () => {
    const codes = await GET('/vergi-kodlari');
    modal({
      title: 'Fatura bilgilerini düzelt',
      body: `<div class="grid">${ef.provider || !portal ? field('Gönderim yolu', sel('channel', [['portal', 'GİB e-Arşiv Portalı'], ...ef.providers.map((p) => [p.id, p.name + ' (e-Fatura / e-Arşiv)'])], inv.channel), 'wide') : ''}
        ${inv.lines.some((l) => l.vat_rate === 0) ? exemptionFields(codes, inv) : ''}${field('Not', inp('note', inv.note || ''), 'wide')}</div>
        <p class="muted">Alıcı ya da satır bilgisi yanlışsa faturayı silin, cari kartını veya satışı düzeltip yeniden oluşturun.</p>`,
      onSave: async (el, close) => { await PUT('/faturalar/' + inv.id, formValues(el)); close(); reload(); },
    });
  });
  on('deldraft', (b) => confirmBox('Portaldaki onaylanmamış taslak silinsin mi? Fatura programda kalır, düzeltip tekrar gönderebilirsiniz.', () => busy(b, async () => {
    await POST(`/faturalar/${inv.id}/taslak-sil`, { reason: 'Hatalı düzenleme' }); toast('Taslak silindi.'); reload();
  }), 'Taslağı sil'));
  on('portal', (b) => busy(b, async () => {
    const res = await fetch(`/api/faturalar/${inv.id}/portal-gorunum`);
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Portal görüntüsü alınamadı.');
    const w = window.open('', '_blank');
    w.document.write(await res.text()); w.document.close();
  }));
  on('del', () => confirmBox('Bu fatura silinsin mi? Satış kaydı silinmez.', async () => { await DEL('/faturalar/' + inv.id); location.hash = '#/faturalar'; }));
  on('markcancel', () => confirmBox('Faturayı portalda iptal ettiyseniz (veya alıcı itiraz ettiyse) burada iptal edildi olarak işaretleyin. Devam edilsin mi?', async () => { await POST(`/faturalar/${inv.id}/iptal`); reload(); }));
});

// ============================================================ Ayarlar
const ROLE_NAME = { yonetici: 'Yönetici', kullanici: 'Kullanıcı', izleyici: 'Sadece görür' };
route(/^\/ayarlar$/, async (main) => {
  const [a, users, backups, es, ef] = await Promise.all([GET('/ayarlar'), GET('/kullanicilar'), GET('/yedekler'), GET('/earsiv-ayar'), GET('/efatura-ayar')]);
  main.innerHTML = `<h1>Ayarlar</h1>
    <div class="card"><h2 style="margin-top:0">Firma bilgileri</h2><div class="grid" id="firma">
      ${field('Unvan', inp('firma_unvan', a.firma_unvan), 'wide')}
      ${field('VKN / TCKN', inp('firma_vkn', a.firma_vkn))}${field('Vergi dairesi', inp('firma_vergi_dairesi', a.firma_vergi_dairesi))}
      ${field('Adres', inp('firma_adres', a.firma_adres), 'wide')}
      ${field('İl', inp('firma_il', a.firma_il))}${field('İlçe', inp('firma_ilce', a.firma_ilce))}
      ${field('Telefon', inp('firma_telefon', a.firma_telefon))}${field('E-posta', inp('firma_eposta', a.firma_eposta))}
      ${field('İnternet adresi', inp('firma_web', a.firma_web))}${field('Ticaret sicil no', inp('firma_sicil', a.firma_sicil))}
      <div class="wide"><button class="primary" id="savefirma">Kaydet</button></div>
      <div class="wide"><label style="font-size:12px;color:var(--muted)">Logo (bordro, ücret pusulası, teklif, makbuz, irsaliye ve mektup çıktılarında görünür)</label><div class="toolbar" style="margin-top:4px">
        ${a.firma_logo ? `<img class="paper-logo" src="${esc(a.firma_logo)}" alt="Firma logosu">` : ''}<input type="file" id="logofile" accept="image/png,image/jpeg" style="width:auto">${a.firma_logo ? '<button class="danger" id="logodel">Logoyu kaldır</button>' : ''}</div></div></div></div>
    <div class="card"><h2 style="margin-top:0">Yedekleme</h2>
      <p>Program her gün ve kapanırken otomatik yedek alır, son 30 günün yedeğini saklar. Yedek klasörünü bir USB belleğe, harici diske ya da OneDrive / Google Drive klasörüne ayarlamanızı öneririz.</p>
      <div class="grid">${field('Yedek klasörü', inp('yedek_klasoru', a.yedek_klasoru, `placeholder="${esc(a.varsayilan_yedek_klasoru)}"`), 'wide')}</div>
      <p class="muted">Boş bırakılırsa: ${esc(a.varsayilan_yedek_klasoru)}<br>Son yedek: ${a.son_yedek ? new Date(a.son_yedek).toLocaleString('tr-TR') : 'henüz yok'}</p>
      <div class="toolbar"><button id="savebk">Klasörü kaydet</button><button class="primary" id="bk">Şimdi yedek al</button></div>
      <details><summary>Mevcut yedekler (${backups.files.length})</summary>
        <ul>${backups.files.slice(0, 30).map((f) => `<li>${esc(f.name)} <span class="muted">${(f.size / 1024).toFixed(0)} KB</span></li>`).join('')}</ul>
        </details>
      <details><summary>Yedekten geri dön</summary>
        <p>Seçtiğiniz yedekteki kayıtlar şimdiki kayıtların <b>yerine</b> geçer. Önce şimdiki kayıtlarınızın yedeği alınır; vazgeçerseniz o yedeğe dönebilirsiniz.</p>
        <div class="grid">${field('Bu bilgisayardaki yedekler', sel('yedek', [['', '— Yedek seçin —'], ...backups.files.map((f) => [f.name, `${new Date(f.time).toLocaleString('tr-TR')} (${(f.size / 1024).toFixed(0)} KB)`])], ''))}
          ${field('ya da başka yerden yedek dosyası (.db)', '<input type="file" id="yedekfile" accept=".db">')}</div>
        <div class="toolbar" style="margin-top:10px"><button class="danger" id="restore">Bu yedeğe dön</button></div></details></div>
    <div class="card" id="efcard"><h2 style="margin-top:0">e-Fatura (özel entegratör)</h2>
      <p>e-Fatura kullanıcısıysanız faturalarınızı programdan özel entegratör üzerinden kesebilirsiniz. Alıcı e-Fatura kullanıcısıysa e-Fatura, değilse e-Arşiv olarak gider. Entegratör kullanmıyorsanız "Yok" bırakın; faturalar aşağıdaki GİB e-Arşiv Portalı ile kesilir.</p>
      <div class="grid" id="efatura">
        ${field('Entegratör', sel('provider', [['', 'Yok (GİB e-Arşiv Portalı)'], ...ef.providers.map((p) => [p.id, p.name])], ef.provider, 'id="efprov"'))}
        <div data-ef>${field('Ortam', sel('env', [['test', 'TEST (deneme, resmi değil)'], ['canli', 'CANLI (gerçek fatura)']], ef.env))}</div>
        <div data-ef>${field(ef.hasKey ? 'API anahtarı (kayıtlı – değiştirmek için yazın)' : 'API anahtarı', inp('key', '', 'type="password" autocomplete="new-password"'))}</div>
        <div data-ef>${field('e-Fatura serisi (3 karakter)', inp('seri_fatura', ef.seri_fatura, 'maxlength="3" placeholder="ör. ABC"'))}</div>
        <div data-ef>${field('e-Arşiv serisi (3 karakter)', inp('seri_arsiv', ef.seri_arsiv, 'maxlength="3" placeholder="ör. ABA"'))}</div>
        <div data-ef>${field('e-İrsaliye serisi (kullanıyorsanız)', inp('seri_irsaliye', ef.seri_irsaliye, 'maxlength="3" placeholder="ör. IRS"'))}</div>
        <div data-ef>${field('e-Fatura senaryosu', sel('senaryo', [['TEMELFATURA', 'Temel (alıcı sistemden reddedemez)'], ['TICARIFATURA', 'Ticari (alıcı 8 gün içinde reddedebilir)']], ef.senaryo))}</div>
        <div class="wide toolbar"><button class="primary" id="saveef">Kaydet</button><button id="testef" data-ef>Bağlantıyı dene</button></div></div>
      <p class="muted" data-ef>API anahtarını entegratörün portalından oluşturursunuz. Seriler de portalda tanımlı olmalıdır; fatura numarasını entegratör sırayla verir. Test ortamının anahtarı canlı ortamdan farklıdır. Anahtar bu bilgisayarda şifrelenmiş olarak saklanır.</p></div>
    <div class="card"><h2 style="margin-top:0">e-Arşiv Portalı</h2>
      <p>GİB e-Arşiv Portalı'na girişte kullandığınız <b>kullanıcı kodu</b> ve <b>şifre</b>. Şifre bu bilgisayarda şifrelenmiş olarak saklanır.</p>
      <div class="grid" id="earsiv">
        ${field('Ortam', sel('env', [['test', 'TEST (deneme, resmi değil)'], ['canli', 'CANLI (gerçek fatura)']], es.env))}
        ${field('Kullanıcı kodu', inp('user', es.user, 'autocomplete="off"'))}
        ${field(es.hasPassword ? 'Şifre (kayıtlı – değiştirmek için yazın)' : 'Şifre', inp('password', '', 'type="password" autocomplete="new-password"'))}
        <div class="wide toolbar"><button class="primary" id="saveea">Kaydet</button><button id="testea">Bağlantıyı dene</button></div></div>
      <p class="muted">Test ortamı için kullanıcı kodu ve şifreyi <a href="https://earsivportaltest.efatura.gov.tr/login.jsp" target="_blank" rel="noopener">GİB test portalındaki</a> "Test Kullanıcısı Al" ile alabilirsiniz.</p></div>
    <div class="card"><h2 style="margin-top:0">Örnek kayıtlar ve sıfırlama</h2>
      <p>Programı denemek için örnek cari, satış, alış, çek ve kredi kayıtları yükleyebilirsiniz (yalnızca hiç kayıt yokken). Gerçek kullanıma başlarken "Tüm kayıtları sil" ile programı boşaltın. Firma bilgileri, kullanıcılar ve ayarlar silinmez; silmeden önce otomatik yedek alınır.</p>
      <div class="toolbar"><button id="loadsample">Örnek kayıtları yükle</button><button class="danger" id="wipe">Tüm kayıtları sil</button></div></div>
    <div class="card"><h2 style="margin-top:0">Kullanıcılar</h2>
      ${table(['Kullanıcı adı', 'Ad soyad', 'Yetki', 'Oluşturulma', ''], users.map((u) => `<tr><td>${esc(u.username)}</td><td>${esc(u.full_name || '')}</td><td>${ROLE_NAME[u.role]}</td><td>${fd(u.created_at)}</td><td class="num"><button class="small" data-uedit="${u.id}">Düzenle</button>${u.id === status.kullanici.id ? '' : ` <button class="small danger" data-udel="${u.id}">Sil</button>`}</td></tr>`))}
      <p class="muted"><b>Yönetici</b> her şeyi yapar. <b>Kullanıcı</b> kayıt girer ve değiştirir; ayarları, personel ve bordroyu, yedekten dönmeyi göremez. <b>Sadece görür</b> yetkisi olan hiçbir kaydı değiştiremez.</p>
      <div class="toolbar" style="margin-top:10px"><button id="newuser">+ Kullanıcı ekle</button><button id="pw">Şifremi değiştir</button><a class="btn" href="#/islem-gecmisi">İşlem geçmişi</a></div></div>`;
  $('#logofile').onchange = async () => {
    const f = $('#logofile').files[0];
    if (!f) return;
    try {
      const img = await createImageBitmap(f);
      const k = Math.min(1, 480 / img.width, 200 / img.height); // çıktıda net görünecek kadar küçültülür
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      await PUT('/ayarlar', { firma_logo: cv.toDataURL('image/png') });
      toast('Logo kaydedildi.'); reload();
    } catch (e) { toast(e.message.includes('decode') ? 'Resim okunamadı. PNG ya da JPG seçin.' : e.message, true); }
  };
  if ($('#logodel')) $('#logodel').onclick = async () => { await PUT('/ayarlar', { firma_logo: '' }); reload(); };
  $('#savefirma').onclick = async () => { await PUT('/ayarlar', formValues($('#firma'))); status = null; toast('Firma bilgileri kaydedildi.'); reload(); };
  const syncEf = () => $$('#efcard [data-ef]').forEach((x) => (x.style.display = $('#efprov').value ? '' : 'none'));
  $('#efprov').onchange = syncEf; syncEf();
  const saveEf = () => PUT('/efatura-ayar', formValues($('#efatura')));
  $('#saveef').onclick = async () => { try { await saveEf(); toast('e-Fatura ayarları kaydedildi.'); reload(); } catch (e) { toast(e.message, true); } };
  $('#testef').onclick = async (ev) => {
    const b = ev.target; b.disabled = true; b.textContent = 'Deneniyor…';
    try { await saveEf(); const r = await POST('/efatura-test'); toast(`Bağlantı başarılı (${r.env === 'canli' ? 'CANLI' : 'TEST'} ortam). Firmanız e-Fatura kullanıcısı olarak ${r.efatura_kullanicisi ? 'kayıtlı' : 'görünmüyor'}.`); } catch (e) { toast(e.message, true); } finally { b.disabled = false; b.textContent = 'Bağlantıyı dene'; }
  };
  const saveEa = () => PUT('/earsiv-ayar', formValues($('#earsiv')));
  $('#saveea').onclick = async () => { try { await saveEa(); toast('e-Arşiv bilgileri kaydedildi.'); reload(); } catch (e) { toast(e.message, true); } };
  $('#testea').onclick = async (ev) => {
    const b = ev.target; b.disabled = true; b.textContent = 'Deneniyor…';
    try { await saveEa(); const r = await POST('/earsiv-test'); toast(`Bağlantı başarılı (${r.env === 'canli' ? 'CANLI' : 'TEST'} ortam).`); } catch (e) { toast(e.message, true); } finally { b.disabled = false; b.textContent = 'Bağlantıyı dene'; }
  };
  $('#savebk').onclick = async () => { await PUT('/ayarlar', { yedek_klasoru: $('[name=yedek_klasoru]').value }); toast('Yedek klasörü kaydedildi.'); };
  $('#bk').onclick = async () => {
    try { await PUT('/ayarlar', { yedek_klasoru: $('[name=yedek_klasoru]').value }); const r = await POST('/yedek'); toast('Yedek alındı: ' + r.file); reload(); } catch (e) { toast(e.message, true); }
  };
  $('#loadsample').onclick = () => confirmBox('Örnek kayıtlar yüklensin mi?', async () => { await POST('/ornek-veri'); toast('Örnek kayıtlar yüklendi.'); location.hash = '#/'; }, 'Yükle');
  $('#wipe').onclick = () => modal({
    title: 'Tüm kayıtları sil',
    body: `<p><b>Cariler, satışlar, alışlar, tahsilat/ödemeler, çekler, krediler, faturalar ve kasa/banka hesapları silinecek.</b> Bu işlem geri alınamaz (silmeden önce yedek alınır).</p>${field('Onaylamak için şifrenizi girin', inp('sifre', '', 'type="password" autocomplete="current-password"'))}`,
    saveText: 'Hepsini sil', f2: false,
    onSave: async (el, close) => { await POST('/tum-kayitlari-sil', formValues(el)); close(); toast('Tüm kayıtlar silindi.'); location.hash = '#/'; },
  });
  $('#newuser').onclick = () => modal({
    title: 'Yeni kullanıcı',
    body: `<div class="grid">${field('Kullanıcı adı', inp('kullanici_adi'))}${field('Ad soyad', inp('ad_soyad'))}${field('Yetki', sel('role', Object.entries(ROLE_NAME), 'kullanici'))}${field('Şifre (en az 6 karakter)', inp('sifre', '', 'type="password" autocomplete="new-password"'))}</div>`,
    onSave: async (el, close) => { await POST('/kullanicilar', formValues(el)); close(); toast('Kullanıcı eklendi.'); reload(); },
  });
  $$('[data-uedit]').forEach((b) => (b.onclick = () => {
    const u = users.find((x) => String(x.id) === b.dataset.uedit);
    modal({
      title: `Kullanıcı: ${u.username}`,
      body: `<div class="grid">${field('Ad soyad', inp('ad_soyad', u.full_name || ''))}${field('Yetki', sel('role', Object.entries(ROLE_NAME), u.role))}${field('Yeni şifre (değişmeyecekse boş)', inp('sifre', '', 'type="password" autocomplete="new-password"'))}</div>`,
      onSave: async (el, close) => { await PUT('/kullanicilar/' + u.id, formValues(el)); close(); status = null; toast('Kullanıcı kaydedildi.'); reload(); },
    });
  }));
  $$('[data-udel]').forEach((b) => (b.onclick = () => confirmBox('Bu kullanıcı silinsin mi? Girdiği kayıtlar durur.', async () => { await DEL('/kullanicilar/' + b.dataset.udel); reload(); }, 'Sil')));
  $('#restore').onclick = async (ev) => {
    const b = ev.target, f = $('#yedekfile').files[0], dosya = $('[name=yedek]').value;
    if (!f && !dosya) return toast('Önce listeden bir yedek ya da dosya seçin.', true);
    b.disabled = true;
    try {
      let info;
      if (f) {
        const res = await fetch('/api/yedek/yukle', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: f });
        info = await res.json();
        if (!res.ok) throw new Error(info.error);
      } else info = await POST('/yedek/incele', { dosya });
      confirmBox(`Yedekteki firma: ${info.firma || '-'} (${info.cari} cari, ${info.belge} satış/alış). Şimdiki kayıtların yerine bu yedek geçecek. Devam edilsin mi?`, async () => {
        await POST('/yedek/geri-yukle', { dosya: f ? '' : dosya });
        invalidate(); status = null;
        toast('Yedek geri yüklendi. Yedekteki kullanıcı adı ve şifreyle giriş yapın.');
        location.hash = '#/giris';
      }, 'Yedeğe dön');
    } catch (e) { toast(e.message, true); } finally { b.disabled = false; }
  };
  $('#pw').onclick = passwordForm;
});

route(/^\/islem-gecmisi$/, async (main, m, q) => {
  const [rows, users] = await Promise.all([GET('/islem-gecmisi?' + new URLSearchParams({ user: q.user || '', from: q.from || '', to: q.to || '' })), GET('/kullanicilar')]);
  main.innerHTML = `<h1>İşlem Geçmişi <span class="actions"><button id="csv">Excel'e aktar</button></span></h1>
    <div class="toolbar">${sel('user', [['', 'Tüm kullanıcılar'], ...users.map((u) => [u.username, u.username])], q.user || '', 'id="user" style="width:auto"')}
      <input type="date" id="from" value="${esc(q.from || '')}" style="width:auto"> – <input type="date" id="to" value="${esc(q.to || '')}" style="width:auto"><button id="go">Göster</button></div>
    ${table(['Zaman', 'Kullanıcı', 'İşlem', 'Kayıt no', 'Ayrıntı', { t: 'Tutar', num: 1 }],
      rows.map((r) => `<tr><td style="white-space:nowrap">${fd(r.created_at)} ${esc(r.created_at.slice(11, 16))}</td><td>${esc(r.username)}</td><td>${esc(r.label)} ${esc(r.action)}</td><td>${r.ref_id || ''}</td><td>${esc(r.detail || '')}</td><td class="num">${r.amount ? tl(r.amount) : ''}</td></tr>`), { empty: 'Kayıt yok.' })}
    <p class="muted">En son 1000 işlem gösterilir. Daha eskisi için tarih seçin.</p>`;
  $('#go').onclick = $('#user').onchange = () => { location.hash = '#/islem-gecmisi?' + new URLSearchParams({ user: $('#user').value, from: $('#from').value, to: $('#to').value }); };
  $('#csv').onclick = () => exportExcel('İşlem Geçmişi', ['Zaman', 'Kullanıcı', 'İşlem', 'Kayıt no', 'Ayrıntı', 'Tutar'], rows.map((r) => [r.created_at, r.username, `${r.label} ${r.action}`, r.ref_id, r.detail, r.amount ? csvMoney(r.amount) : '']));
});

// ============================================================ Güncelleme
function updateHtml(r) {
  if (r.ok === false) return `<div class="warn-box">${esc(r.mesaj)}</div>`;
  if (!r.yeni) return `<div class="info-box">Programınız güncel (sürüm ${esc(r.surum)}).</div>`;
  const head = `Yeni sürüm var: <b>${esc(r.yeni)}</b> (sizdeki: ${esc(r.surum)}).${r.notlar ? ' ' + esc(r.notlar) : ''}`;
  const link = r.indir ? `<a class="btn" href="${esc(r.indir)}" target="_blank" rel="noopener">Kurulum dosyasını indir</a>` : '';
  if (r.durum === 'hazir') return `<div class="info-box">${head}<br><button class="primary" style="margin-top:8px" data-kur>Şimdi güncelle</button> <span class="muted">Program kapanır, güncellenir ve kendiliğinden yeniden açılır. Önce yedek alınır; kayıtlarınız korunur.</span></div>`;
  if (r.durum === 'iniyor') return `<div class="info-box">${head}<br>Arka planda indiriliyor… %${r.yuzde || 0}. Çalışmaya devam edebilirsiniz.</div>`;
  if (r.durum === 'hata') return `<div class="warn-box">${esc(r.mesaj)} Daha sonra yeniden denenecek. ${link}</div>`;
  return `<div class="info-box">${head}<br>${link}<div class="muted" style="margin-top:6px">İnen kurulum dosyasını çalıştırın; yeni sürüm eskisinin üzerine kurulur, kayıtlarınız korunur.</div></div>`;
}
function bindUpdate(root) {
  const b = $('[data-kur]', root);
  if (b) b.onclick = () => confirmBox('Program kapatılıp güncellensin mi? Kaydetmediğiniz bilgi varsa önce kaydedin.', async () => {
    await POST('/guncelleme/kur');
    document.body.innerHTML = '<div class="login-wrap"><div class="card"><h1>Güncelleniyor…</h1><p>Yedek alındı. Program birazdan kapanacak, güncelleme bitince yeniden açılacak.</p></div></div>';
  }, 'Güncelle');
}
async function followUpdate(cb) {
  for (;;) {
    await new Promise((r) => setTimeout(r, 2000));
    let r;
    try { r = await GET('/guncelleme/durum'); } catch { return; }
    if (r.durum !== 'iniyor') return cb(r);
    if ($('#updres')) $('#updres').innerHTML = updateHtml(r);
  }
}
// Program açıkken arada bir sessizce denetlenir; yeni sürüm kurulmaya hazır olunca ekranın altında haber verilir.
let updateDismissed = null;
function updateNotice(r) {
  if (!r.yeni || r.yeni === updateDismissed || $('#updnote') || !(r.durum === 'hazir' || (r.durum === 'var' && r.indir))) return;
  const d = document.createElement('div');
  d.id = 'updnote';
  d.innerHTML = `<b>Yeni sürüm hazır: ${esc(r.yeni)}</b><div>${esc(r.notlar || '')}</div><div class="toolbar" style="margin:10px 0 0">${r.durum === 'hazir' ? '<button class="primary" data-kur>Şimdi güncelle</button>' : `<a class="btn primary" href="${esc(r.indir)}" target="_blank" rel="noopener">İndir</a>`}<button data-later>Daha sonra</button></div>`;
  document.body.appendChild(d);
  bindUpdate(d);
  $('[data-later]', d).onclick = () => { updateDismissed = r.yeni; d.remove(); };
}
async function autoUpdateCheck() {
  if (!status?.kullanici) return;
  try { const r = await GET('/guncelleme'); if (r.durum === 'iniyor') followUpdate(updateNotice); else updateNotice(r); } catch { /* internet yoksa sessizce geç */ }
}
setTimeout(autoUpdateCheck, 8000);
setInterval(autoUpdateCheck, 30 * 60 * 1000);

// ============================================================ Lisans ve Hakkında
route(/^\/hakkinda$/, async (main) => {
  const [lic, a] = await Promise.all([GET('/lisans'), GET('/ayarlar')]);
  const v = lic.vendor;
  const usageRows = lic.demo ? Object.values(lic.kullanim).map((u) => `<tr><td>${esc(u.label)}</td><td class="num">${u.used}</td><td class="num">${u.max ?? 'Sınırsız'}</td><td class="num ${u.max != null && u.used >= u.max ? 'neg' : ''}">${u.max == null ? '' : Math.max(0, u.max - u.used)}</td></tr>`) : [];
  main.innerHTML = `<h1>Lisans ve Hakkında</h1>
    <div class="card about-head"><img src="/img/izbelge-logo.png" alt="izbelge" style="height:56px">
      <div><div style="font-size:20px;font-weight:700">İzbelge Muhasebe</div><div class="muted">Sürüm ${esc(status?.surum || '')}${lic.demo ? ' · <b>Demo</b>' : ' · Lisanslı'}</div></div></div>
    <div class="card"><h2 style="margin-top:0">Lisans</h2>
      ${lic.demo ? `<p>Program şu an <b>demo</b> olarak çalışıyor. Demoda aşağıdaki kayıt sınırları geçerlidir (silinen kayıtlar da sayılır).</p>
        ${lic.lisans_hatasi ? `<div class="warn-box">${esc(lic.lisans_hatasi)}</div>` : ''}
        ${table(['Kayıt türü', 'Girilen', 'Sınır', 'Kalan'], usageRows)}
        <h3>1. Bilgisayar kodunu gönderin</h3>
        <p>Lisans bu bilgisayara ve Ayarlar'daki firma vergi numarasına (<b>${esc(a.firma_vkn || 'boş')}</b>) özel verilir. Aşağıdaki bilgileri kopyalayıp izbelge Yazılım'a gönderin.</p>
        <p>Bilgisayar kodu: <b style="font-family:monospace;font-size:18px">${esc(lic.bilgisayar_kodu || 'okunamadı')}</b></p>
        <div class="toolbar"><button id="copycode">Bilgileri kopyala</button></div>
        <h3>2. Lisans anahtarını girin</h3>
        <div class="grid"><div class="field wide"><label>Lisans anahtarı</label><textarea id="lkey" rows="3" style="font-family:monospace" placeholder="IZB2...."></textarea></div></div>
        <div class="toolbar"><button class="primary" id="activate">Lisansı etkinleştir</button>${lic.anahtar_var ? '<button id="liccheck">Şimdi denetle</button>' : ''}</div>`
      : `<table class="kv"><tr><td>Lisans no</td><td style="white-space:nowrap"><b>${esc(lic.lisans.no)}</b></td></tr><tr><td>Lisans sahibi</td><td>${esc(lic.lisans.unvan)}</td></tr><tr><td>Vergi / TC no</td><td>${esc(lic.lisans.vkn)}</td></tr><tr><td>Geçerlilik</td><td>${lic.lisans.bitis ? fd(lic.lisans.bitis) + ' tarihine kadar' : 'Süresiz'}</td></tr>
          <tr><td>Bilgisayar kodu</td><td style="white-space:nowrap">${esc(lic.bilgisayar_kodu || '')}${lic.lisans.makine ? ' · lisans bu bilgisayara özel' : ''}</td></tr>
          <tr><td>Son denetim</td><td>${esc(lic.lisans.son_denetim || 'Henüz yapılmadı')}</td></tr></table>
        ${lic.lisans_uyarisi ? `<div class="warn-box">${esc(lic.lisans_uyarisi)}</div>` : ''}
        <p class="muted">Program lisansın geçerli olduğunu her açılışta ve açık kaldıkça saatte bir izbelge sitesindeki listeden kendisi denetler; kayıtlarınız ya da firma bilgileriniz gönderilmez. İnternet yoksa 30 gün çalışmaya devam eder.</p>
        <div class="toolbar"><button id="liccheck">Şimdi denetle</button></div>`}
    </div>
    <div class="card"><h2 style="margin-top:0">Güncelleme</h2>
      <p>Program yeni sürümü kendisi denetler, arka planda indirir ve hazır olunca haber verir. Siz onaylamadan kurulmaz; güncellemeden önce yedek alınır.</p>
      <div class="toolbar"><button id="upd">Güncellemeleri denetle</button></div><div id="updres"></div></div>
    <div class="card"><h2 style="margin-top:0">Yapımcı</h2>
      <table class="kv">
        <tr><td>Ticaret unvanı</td><td>${esc(v.unvan)}</td></tr>
        <tr><td>MERSİS numarası</td><td>${esc(v.mersis)}</td></tr>
        <tr><td>Vergi dairesi ve numarası</td><td>${esc(v.vergi)}</td></tr>
        <tr><td>Ticaret sicili</td><td>${esc(v.sicil)}</td></tr>
        <tr><td>Meslek odası</td><td>${esc(v.oda)}</td></tr>
        <tr><td>Adres</td><td>${esc(v.adres)}</td></tr>
        <tr><td>Telefon</td><td>${esc(v.telefon)}</td></tr>
        <tr><td>E-posta</td><td><a href="mailto:${esc(v.eposta)}">${esc(v.eposta)}</a></td></tr>
        <tr><td>KEP adresi</td><td>${esc(v.kep)}</td></tr>
        <tr><td>İnternet adresi</td><td><a href="https://${esc(v.web)}" target="_blank" rel="noopener">${esc(v.web)}</a></td></tr>
      </table></div>`;
  if ($('#activate')) $('#activate').onclick = async () => {
    try { await PUT('/lisans', { anahtar: $('#lkey').value }); status = null; toast('Lisans etkinleştirildi. Teşekkür ederiz.'); reload(); } catch (e) { toast(e.message, true); }
  };
  if ($('#copycode')) $('#copycode').onclick = async () => {
    await navigator.clipboard.writeText(`İzbelge Muhasebe lisans bilgileri\nFirma: ${a.firma_unvan || ''}\nVergi/TC no: ${a.firma_vkn || ''}\nBilgisayar kodu: ${lic.bilgisayar_kodu || ''}`);
    toast('Kopyalandı.');
  };
  if ($('#liccheck')) $('#liccheck').onclick = async (ev) => {
    const b = ev.target; b.disabled = true; b.textContent = 'Denetleniyor…';
    try { const r = await POST('/lisans/denetle'); status = null; toast(r.demo ? 'Lisans geçerli değil.' : 'Lisans geçerli.', r.demo); reload(); } catch (e) { toast(e.message, true); b.disabled = false; b.textContent = 'Şimdi denetle'; }
  };
  const showUpd = (r) => { $('#updres').innerHTML = updateHtml(r); bindUpdate($('#updres')); if (r.durum === 'iniyor') followUpdate(showUpd); };
  $('#upd').onclick = async (ev) => {
    const b = ev.target; b.disabled = true; b.textContent = 'Denetleniyor…';
    try { showUpd(await GET('/guncelleme?zorla=1')); } catch (e) { toast(e.message, true); } finally { b.disabled = false; b.textContent = 'Güncellemeleri denetle'; }
  };
});

// ============================================================ Gelen faturalar
route(/^\/gelen-faturalar$/, async (main) => {
  const accs = await accounts(true);
  const back30 = addDays(today(), -30);
  main.innerHTML = `<h1>Gelen Faturalar</h1>
    <p class="muted">Size kesilen e-Arşiv ve e-Faturaları alış olarak kaydedin. Aynı fatura iki kez kaydedilmez.</p>
    <div class="card"><h2 style="margin-top:0">1. Dosyadan: Dijital Vergi Dairesi Excel'i, XML veya ZIP</h2>
      <ol style="margin:0 0 10px 18px;padding:0">
        <li><b>Dijital Vergi Dairesi</b> › e-Belge Bilgilerim › e-Arşiv Faturalarım (veya serbest meslek makbuzları) ekranında tarihleri seçip <b>Filtrele</b>'ye, sonra <b>Excel'e Aktar</b>'a basın. Ekran en fazla 7 günlük aralık verdiği için birkaç dosya indirmeniz gerekebilir; hepsini birlikte seçebilirsiniz.</li>
        <li>İndirdiğiniz Excel dosyalarını (ya da satıcının gönderdiği / Zirve vb. ile indirilen XML-ZIP dosyalarını) aşağıdan seçip <b>Dosyaları oku</b>'ya basın.</li>
        <li>Her satırda ödeme şeklini seçip <b>Alış olarak kaydet</b>'e basın. Satıcı cari olarak yoksa açılır; aynı fatura iki kez kaydedilmez.</li>
      </ol>
      <p class="muted">Excel listesinde fatura kalemleri yoktur: program faturayı matrah ve KDV tutarına göre (gerekirse %1/%10/%20 oranlarına bölerek) tek ya da iki satır olarak kaydeder. Serbest meslek makbuzlarında stopaj, satıcıya ödenecek tutardan düşülür. XML dosyalarında ise kalemler aynen gelir.</p>
      <div class="toolbar"><input type="file" id="files" accept=".xlsx,.csv,.xml,.zip" multiple><button class="primary" id="read">Dosyaları oku</button></div>
      <div id="filelist"></div></div>
    <div class="card"><h2 style="margin-top:0">2. e-Arşiv Portalı'ndan liste (isteğe bağlı)</h2>
      <p>GİB e-Arşiv Portalı'ndaki "Adıma düzenlenen belgeler" listesini getirir (Ayarlar'daki e-Arşiv kullanıcı bilgileriyle). <b>Portal bu listede fatura kalemlerini vermez</b>; satırdaki düğme alış ekranını satıcı, tarih ve fatura numarası dolu olarak açar, tutarları siz girersiniz. Kalemlerin otomatik gelmesi için faturanın XML dosyasını 1. bölümden yükleyin.</p>
      <div class="toolbar">${dateInp('bas', back30, 'id="bas"')}${dateInp('bit', today(), 'id="bit"')}<button id="portal">Portaldan getir</button></div>
      <div id="portallist"></div></div>`;
  let parsed = [];
  const fileRow = (x, i) => {
    if (x.error) return `<tr><td colspan="6">${esc(x.file)}</td><td colspan="3" class="neg">${esc(x.error)}</td></tr>`;
    const lineTotal = x.lines.reduce((s, l) => { const n = Math.round(l.quantity * l.unit_price); const v = Math.round(n * l.vat_rate / 100); return s + n + v - Math.round(v * (l.withholding_code ? l.withholding_rate : 0) / 10); }, 0);
    const diff = Math.abs(lineTotal - x.payable) > 100 ? `<div class="neg" style="font-size:12px">Kalemlerden hesaplanan: ${tl(lineTotal)}</div>` : '';
    const warn = x.warnings.map((w) => `<div class="warn" style="font-size:12px;color:var(--warn)">${esc(w)}</div>`).join('');
    const action = x.existing_doc_id ? `<a href="#/belge/${x.existing_doc_id}">Kaydedildi (#${x.existing_doc_id})</a>`
      : `<div style="display:flex;gap:4px;flex-wrap:wrap">${sel('pt' + i, [['vadeli', 'Vadeli'], ['pesin', 'Peşin ödendi']], 'vadeli', `data-pt="${i}"`)}
          <span data-due="${i}">${dateInp('due' + i, x.due_date || addDays(x.date || today(), 30))}</span>
          <span data-acc="${i}" style="display:none">${sel('acc' + i, accountOptions(accs, null, ['TRY', x.currency]), accs.find((a) => a.currency === (x.currency || 'TRY'))?.id)}</span>
          <button class="small primary" data-save="${i}">${x.type === 'IADE' ? 'Satıştan iade olarak kaydet' : 'Alış olarak kaydet'}</button></div>`;
    return `<tr><td>${fd(x.date)}</td><td>${esc(x.no)}${x.smm ? '<div class="muted" style="font-size:12px">Serbest meslek makbuzu</div>' : ''}</td><td>${esc(x.seller.name)}<div class="muted" style="font-size:12px">${esc(x.seller.tax_no)} ${x.party_id ? '· kayıtlı cari' : '· yeni cari açılacak'}</div></td>
      <td class="num">${x.lines.length}</td><td class="num">${isFx(x.currency) ? curMoney(x.payable, x.currency) : tl(x.payable)}${diff}</td><td>${warn}</td><td colspan="3">${action}</td></tr>`;
  };
  const drawFiles = () => {
    $('#filelist').innerHTML = parsed.length ? table(['Tarih', 'Fatura no', 'Satıcı', 'Kalem', 'Ödenecek', 'Uyarı', 'İşlem'], parsed.map(fileRow)) : '';
    $$('[data-pt]', $('#filelist')).forEach((s2) => (s2.onchange = () => {
      const i = s2.dataset.pt;
      $(`[data-due="${i}"]`).style.display = s2.value === 'pesin' ? 'none' : '';
      $(`[data-acc="${i}"]`).style.display = s2.value === 'pesin' ? '' : 'none';
    }));
    $$('[data-save]', $('#filelist')).forEach((b) => (b.onclick = async () => {
      const i = Number(b.dataset.save);
      b.disabled = true;
      try {
        const r = await POST('/gelen-faturalar/kaydet', { inv: parsed[i], opt: { payment_type: $(`[name=pt${i}]`).value, due_date: $(`[name=due${i}]`).value, account_id: $(`[name=acc${i}]`).value } });
        parsed[i].existing_doc_id = r.id;
        toast('Alış kaydedildi.');
        drawFiles();
      } catch (e) { toast(e.message, true); b.disabled = false; }
    }));
  };
  $('#read').onclick = async () => {
    const fl = [...$('#files').files];
    if (!fl.length) return toast('Önce dosya seçin.', true);
    const files = await Promise.all(fl.map(fileData));
    try { parsed = await POST('/gelen-faturalar/oku', { files }); drawFiles(); } catch (e) { toast(e.message, true); }
  };
  $('#portal').onclick = async (ev) => {
    const b = ev.target; b.disabled = true; b.textContent = 'Getiriliyor…';
    try {
      const rows = await GET(`/gelen-faturalar/portal?bas=${$('#bas').value}&bit=${$('#bit').value}`);
      $('#portallist').innerHTML = rows.length ? table(['Tarih', 'Fatura no', 'Satıcı', 'Tutar', 'Durum', ''], rows.map((r, i) => `<tr><td>${fd(r.date)}</td><td>${esc(r.no)}</td><td>${esc(r.seller_name)}<div class="muted" style="font-size:12px">${esc(r.seller_tax_no)}</div></td>
        <td class="num">${r.amount != null ? tl(r.amount) : '–'}</td><td>${esc(r.status || '')}</td>
        <td>${r.existing_doc_id ? `<a href="#/belge/${r.existing_doc_id}">Kaydedildi (#${r.existing_doc_id})</a>` : `<button class="small primary" data-enter="${i}">Alış olarak gir</button>`}</td></tr>`))
        : '<div class="info-box">Bu tarihler arasında adınıza düzenlenmiş e-Arşiv faturası bulunamadı.</div>';
      $$('[data-enter]').forEach((x) => (x.onclick = async () => {
        const r = rows[Number(x.dataset.enter)];
        try {
          const p = await POST('/gelen-faturalar/tedarikci', { tax_no: r.seller_tax_no, name: r.seller_name });
          location.hash = '#/belge/yeni/alis?' + new URLSearchParams({ cari: p.id, tarih: r.date || '', no: r.no || '', ettn: r.ettn || '' });
        } catch (e) { toast(e.message, true); }
      }));
    } catch (e) { toast(e.message, true); } finally { b.disabled = false; b.textContent = 'Portaldan getir'; }
  };
});
