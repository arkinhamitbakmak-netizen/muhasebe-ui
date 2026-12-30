'use strict';
// Klavye kullanımı: Alt+harf kısayolları, ok tuşlarıyla menülerde gezinme ve F2 ile kaydetme.
// Tab ve Enter tarayıcının kendi davranışıdır; menü öğeleri bağlantı ve düğme olduğu için ayrıca kod gerekmez.

// Harfler menü adında geçen, akılda kalan harflerdir. ı ve i aynı sayılır.
const KISAYOL = {
  '#/cariler': 'C', '#/belgeler/satis': 'S', '#/belgeler/alis': 'A', '#/iadeler': 'D', '#/teklifler': 'T', '#/irsaliyeler': 'İ', '#/stoklar': 'K',
  '#/odemeler': 'O', '#/cekler/alinan': 'L', '#/cekler/verilen': 'V', '#/krediler': 'B', '#/hesaplar': 'H',
  '#/vadeler': 'E', '#/nakit': 'N', '#/raporlar/kdv': 'R', '#/ozet': 'G',
  '#/faturalar': 'F', '#/gelen-faturalar': 'U', '#/bordro': 'P',
  '#/ayarlar': 'Y', '#/hakkinda': 'M', '#/': '0', '#/belge/yeni/satis': '1', '#/belge/yeni/alis': '2',
};
const KILAVUZ = 'https://izbelgeyazilim.com/kilavuz.html';
const tusAdi = (href) => (href === KILAVUZ ? 'F1' : KISAYOL[href] ? 'Alt+' + KISAYOL[href] : '');
const kisayolYazi = (href) => (tusAdi(href) ? `<kbd class="ks" aria-hidden="true">${tusAdi(href)}</kbd>` : '');
const harf = (s) => s.toLocaleLowerCase('tr-TR').replace('ı', 'i');
const TUSTAN = new Map(Object.entries(KISAYOL).map(([href, k]) => [harf(k), href]));

// Kısayolla ekran açar. Kaydedilmemiş bilgi varsa önce sorar; açık pencere varken çalışmaz.
function ekranAc(href) {
  if (!status?.kullanici || $('#modal-root').children.length || $('.onizleme')) return;
  if (!isAdmin() && /^#\/(bordro|ayarlar)/.test(href)) return;
  const ac = () => { pageDirty = false; location.hash = href; };
  if (pageDirty && location.hash !== href) confirmBox('Bu ekranda kaydedilmemiş bilgiler var. Kaydetmeden çıkılsın mı?', ac, 'Çık');
  else ac();
}

// ------------------------------------------------------------ F2: Kaydet
const gorunur = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
const kaydetDugmeleri = (kok) => $$('button', kok).filter((b) => (b.dataset.save !== undefined ? b.dataset.f2 !== 'yok' : /kaydet/.test(b.textContent.toLocaleLowerCase('tr-TR'))) && gorunur(b));
function kaydet() {
  const pencere = $('.onizleme') || $('#modal-root').lastElementChild, odak = document.activeElement;
  const hepsi = kaydetDugmeleri(pencere || $('#page') || document.body);
  let secili = hepsi;
  // Birden çok Kaydet varsa (ör. Ayarlar) imlecin bulunduğu bölümünki seçilir
  for (let k = odak; hepsi.length > 1 && k && k !== document.body; k = k.parentElement) {
    const ic = hepsi.filter((b) => k.contains(b));
    if (ic.length) { secili = ic; break; }
  }
  if (!secili.length) return pencere ? undefined : toast('Bu ekranda kaydedilecek bilgi yok.');
  if (secili.length > 1) return toast('Bu ekranda birden çok Kaydet düğmesi var. Önce kaydedeceğiniz bölümde bir kutuya tıklayın.', true);
  if (secili[0].disabled) return;
  // Yazılmakta olan kutunun değeri işlensin, hata olursa imleç yerinde kalsın
  if (odak && odak !== document.body) { odak.blur(); if (odak.isConnected) odak.focus({ preventScroll: true }); }
  if (secili[0].isConnected) secili[0].click();
}

// ------------------------------------------------------------ Ok tuşları
const GEZILEN = 'a[href], button:not(:disabled), summary';
const YON = { ArrowLeft: 'sol', ArrowRight: 'sag', ArrowUp: 'ust', ArrowDown: 'alt' };
const adaylar = (kok) => $$(GEZILEN, kok).filter(gorunur);
// Basılan yönde, ekranda en yakın bağlantı ya da düğme
function komsu(el, yon, kok) {
  const r = el.getBoundingClientRect(), yatay = yon === 'sol' || yon === 'sag', ortaX = (r.left + r.right) / 2;
  const ustCubuk = el.closest('.topbar') || !scrollY; // sayfa kaymışken sabit üst çubuğa atlanmaz
  let en = null, puan = Infinity;
  for (const a of adaylar(kok)) {
    if (a === el || a.contains(el) || el.contains(a) || (!ustCubuk && a.closest('.topbar'))) continue;
    const s = a.getBoundingClientRect();
    const dx = Math.max(0, s.left - r.right, r.left - s.right), dy = Math.max(0, s.top - r.bottom, r.top - s.bottom);
    let p;
    if (yatay) {
      if (Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) < Math.min(r.height, s.height) / 2) continue; // aynı satırda değil
      if (yon === 'sag' ? s.left < r.right - 3 : s.right > r.left + 3) continue;
      p = dx;
    } else {
      if (yon === 'alt' ? s.top < r.bottom - 3 : s.bottom > r.top + 3) continue;
      if (dy > innerHeight) continue;
      p = dy + dx * 2 + Math.abs((s.left + s.right) / 2 - ortaX) / 10;
    }
    if (p < puan) { puan = p; en = a; }
  }
  if (en || !yatay) return en;
  // Menü satırının sonunda sonraki, başında önceki satıra geçer
  const menu = el.closest('.ribbon');
  return menu ? adaylar(menu)[adaylar(menu).indexOf(el) + (yon === 'sag' ? 1 : -1)] || null : null;
}
function ilkOge(kok) {
  if (kok !== $('#app')) return adaylar(kok)[0];
  const sayfa = $('#page');
  return sayfa && ($('.ribbon a', sayfa) || $('.tabs a.active', sayfa) || $('h1 .actions .primary', sayfa) || adaylar(sayfa)[0]);
}
function okTusu(e) {
  const kok = $('.onizleme') || $('#modal-root').lastElementChild || $('#app'), el = document.activeElement;
  const bosta = !el || el === document.body;
  if (!bosta && (!kok.contains(el) || !el.matches(GEZILEN))) return; // yazı kutusu, liste, puantaj hücresi kendi ok tuşunu kullanır
  if (bosta && scrollY > 0) return; // sayfa kaydırılıyor
  const hedef = bosta ? ilkOge(kok) : komsu(el, YON[e.key], kok);
  if (!hedef) return;
  e.preventDefault();
  hedef.focus();
}

// Ana menüye dönünce en son açılan bölüm seçili gelir
let sonKutu = null;
document.addEventListener('click', (e) => { const a = e.target.closest?.('.ribbon a'); if (a) sonKutu = a.getAttribute('href'); });
function anaMenuOdak() {
  if (document.activeElement && document.activeElement !== document.body) return;
  const l = $$('.ribbon a');
  (l.find((a) => a.getAttribute('href') === sonKutu) || l[0])?.focus({ preventScroll: true });
}

document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.isComposing) return;
  const duz = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
  if (duz && e.key === 'F2') { e.preventDefault(); if (!e.repeat) kaydet(); return; }
  if (duz && e.key === 'F1' && !MASAUSTU) { e.preventDefault(); window.open(KILAVUZ, '_blank', 'noopener'); return; } // masaüstünde pencere menüsü açar
  if (duz && YON[e.key]) return okTusu(e);
  if (e.key === 'Tab' && !$('.onizleme') && $('#modal-root').children.length) return sinirla(e, $('#modal-root').lastElementChild);
  // Türkçe klavyede AltGr, Ctrl+Alt sayılır; yalnız sol Alt kısayoldur
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.getModifierState('AltGraph') && !/^Numpad/.test(e.code)) {
    const href = e.key.length === 1 && TUSTAN.get(harf(e.key));
    if (href) { e.preventDefault(); if (!e.repeat) { if ($(`.ribbon a[href="${href}"]`)) sonKutu = href; ekranAc(href); } }
  }
});

// Kaydet düğmelerinin üzerinde silik "F2" yazısı. Düğmenin metnine karışmasın diye CSS ile gösterilir.
let isaretBekliyor = false;
function f2Isaretle() {
  isaretBekliyor = false;
  for (const kok of [$('#page'), $('#modal-root'), $('.onizleme')]) if (kok) {
    const k = new Set(kaydetDugmeleri(kok));
    $$('button', kok).forEach((b) => { if (k.has(b)) { if (!b.dataset.ks) { b.dataset.ks = 'F2'; b.setAttribute('aria-keyshortcuts', 'F2'); } } else if (b.dataset.ks) { delete b.dataset.ks; b.removeAttribute('aria-keyshortcuts'); } });
  }
}
new MutationObserver(() => { if (!isaretBekliyor) { isaretBekliyor = true; requestAnimationFrame(f2Isaretle); } }).observe(document.body, { childList: true, subtree: true });
