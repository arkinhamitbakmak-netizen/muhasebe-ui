'use strict';
// Bordro ekranı: gün gün puantaj cetveli, kişinin aylık bilgileri, Excel'den aktarma ve çıktılar (bordro, icmal, pusula).
const GUN_KISA = ['Pz', 'Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct'];
const PUANTAJ_SUTUN = [['calisma', 'Çal.', 'Çalışma günü'], ['hafta_tatili', 'H.T.', 'Hafta tatili'], ['genel_tatil', 'B.T.', 'Bayram ve resmî tatil'], ['izin', 'İzin', 'Yıllık ve ücretli izin'], ['rapor', 'Rap.', 'Raporlu gün'], ['ucretsiz', 'Ü.siz', 'Ücretsiz izin'], ['devamsiz', 'Dev.', 'Devamsız gün']];
const bordroSecim = { kisi: null, kod: null, tek: false, excelAc: false }; // seçili satır, boyanan gün türü, kişi kişi görünüm

const gunHafta = (donem, g) => new Date(Date.UTC(Number(donem.slice(0, 4)), Number(donem.slice(5, 7)) - 1, g)).getUTCDay();
function cetvelSay(c) {
  const n = (h) => [...c].filter((x) => h.includes(x)).length;
  return { calisma: n('NA'), hafta_tatili: n('T'), genel_tatil: n('BF'), izin: n('YÜ'), rapor: n('R'), ucretsiz: n('Z'), devamsiz: n('M'), bayram_calisma: n('F'), eksik: n('RZM'), kayitli: c.replace(/-/g, '').length };
}
const saatYaz = (v) => Number(v || 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 });

route(/^\/bordro\/(\d+)$/, async (main, m) => bordroEkrani(main, m[1], await isyerleriniGetir()));

async function bordroEkrani(main, bordroId, yerler) {
  const [ham, accs, firma] = await Promise.all([GET('/bordrolar/' + bordroId), accounts(true), GET('/ayarlar')]);
  const b = bordroSatirlari(ham);
  bordroSecYaz({ ay: b.period });
  const draft = b.status === 'taslak', son = b.lines[0]?.cetvel.length || 30, gunler = Array.from({ length: son }, (_, i) => i + 1);
  const uyarilar = b.kisiler.flatMap((l) => (l.detay.uyarilar || []).map((u) => `<b>${esc(l.name)}:</b> ${esc(u)}`));
  // Ekrandaki (henüz kaydedilmemiş olabilecek) bilgiler
  const D = new Map(b.lines.map((l) => [l.key, {
    cetvel: l.cetvel, cetvelli: !!l.girdi.puantaj, days: l.days,
    girdi: { ...l.girdi, ekler: l.girdi.ekler || (l.extra ? [{ ad: l.extra_note || 'Ek ödeme', tutar: l.extra }] : []), kesintiler: l.girdi.kesintiler || (l.girdi.diger ? [{ ad: l.girdi.diger_not || 'Diğer kesinti', tutar: l.girdi.diger }] : []) },
  }]));
  let degisti = false;
  // Seçilen iş yeri ekranı ve çıktıları süzer; kaydetme her zaman bütün bordroyu kapsar
  const coklu = b.isyerleri.length > 1;
  if (!yerler.some((w) => w.id === bordroSec.isyeri)) bordroSec.isyeri = null;
  const G = altBordro(b, bordroSec.isyeri);
  if (!G.lines.some((l) => l.key === bordroSecim.kisi)) bordroSecim.kisi = G.lines[0]?.key;
  const satir = (key) => b.lines.find((l) => l.key === key), yerAdi = (l) => b.isyerleri.find((w) => w.id === l.workplace_id)?.name || '';
  const nakilYazi = (l) => (l.nakil?.cikis ? `nakil çıkışı ${fd(l.end_date)}` : l.nakil?.giris ? `nakil girişi ${fd(l.start_date)}` : '');

  const T = G.totals;
  main.innerHTML = `<h1>Personel ve Bordro</h1>${bordroTabs('#/bordro')}${bordroCubuk(yerler, `<b>${periodName(b.period)} bordrosu</b> <span class="badge ${draft ? 'ileri' : 'ok'}">${draft ? 'Taslak' : 'Onaylandı'}</span>`)}
    <div class="toolbar bm-islem">${draft ? '<button id="recalc" title="Personel kartında değişen ücret ve bilgileri bordroya alır">Kartlardan yenile</button>' : ''}${draft ? '<button id="secenek">Hazırlama seçenekleri</button>' : ''}<button id="onizle">Önizle ve yazdır</button><button id="csv">Excel'e aktar</button><a class="btn" href="#/bordro/${b.id}/beyanname">Muhtasar beyanname</a><button id="aylar">Bütün aylar</button>
      <span class="bm-son">${draft ? '<button class="danger" id="del">Bordroyu sil</button><button class="primary" id="approve">Bordroyu onayla</button>' : '<button id="unapprove">Onayı kaldır</button>'}</span></div>
    ${paramWarn(b.params)}
    ${uyarilar.length ? `<div class="warn-box">${uyarilar.join('<br>')}</div>` : ''}
    <div class="cards"><div class="stat"><div class="label">Brüt toplam</div><div class="value">${tl(T.brut, true)}</div></div>
      <div class="stat"><div class="label">Net ödenecek${T.advance ? ' (avans düşülmüş)' : ''}</div><div class="value">${tl(T.net - T.advance, true)}</div></div>
      <div class="stat"><div class="label">SGK primi (işçi + işveren − teşvik)</div><div class="value">${tl(T.sgk_odenecek, true)}</div></div>
      <div class="stat"><div class="label">Gelir + damga vergisi</div><div class="value">${tl(T.vergi_odenecek, true)}</div></div>
      <div class="stat"><div class="label">İşverene toplam maliyet</div><div class="value neg">${tl(T.isveren_maliyet, true)}</div></div></div>
    <section class="pt-kutu"><div class="pt-ust"><h2>Puantaj cetveli</h2><span class="bm-sekme" role="group" aria-label="Görünüm">${[['', 'Herkes'], ['1', 'Kişi kişi']].map(([k, ad]) => `<button type="button" class="small" data-gorunum="${k}" aria-pressed="${!!k === !!bordroSecim.tek}">${ad}</button>`).join('')}</span>
      ${draft ? '<span class="pt-dugme"><button id="xls-al">Excel\'den puantaj al</button><button id="xls-bos">Boş şablonu indir</button></span>' : ''}</div>
      <div class="pt-boya" ${draft ? 'role="group" aria-label="Gün türü"' : ''}>${Object.entries(b.kodlar).filter(([k]) => k !== '-').map(([k, ad]) => (draft ? `<button type="button" class="pt-renk" data-kod="${k}" aria-pressed="false"><i class="g-${kodSinif(k)}">${k}</i>${esc(ad)}</button>` : `<span class="pt-renk"><i class="g-${kodSinif(k)}">${k}</i>${esc(ad)}</span>`)).join('')}</div>
      ${draft ? '<p class="muted pt-ipucu">Personelin adına tıklarsanız kartı açılır. Bir gün türüne basın, sonra günlerin üzerine tıklayın ya da sürükleyin. Gün başlığına tıklarsanız o gün herkese işlenir. İsterseniz hücreye tıklayıp harfi klavyeden yazın.</p>' : ''}
      ${b.dini_bilinir ? '' : `<div class="warn-box">${b.period.slice(0, 4)} yılının dini bayram günleri programda yok. Bayram günlerini cetvele siz işleyin.</div>`}
      <div class="table-wrap"><table class="pt-tablo"><thead><tr><th class="pt-ad">Personel</th>${gunler.map((g) => { const h = gunHafta(b.period, g); return `<th class="pt-g ${h === 0 ? 'pz' : ''} ${b.tatiller[g] ? 'tatil' : ''}" ${draft ? `data-gun="${g}"` : ''} title="${esc(b.tatiller[g] || '')}">${g}<small>${GUN_KISA[h]}</small></th>`; }).join('')}
        ${PUANTAJ_SUTUN.map(([, k, ad]) => `<th class="pt-s" title="${ad}">${k}</th>`).join('')}<th class="pt-s" title="SGK prim günü">Prim</th><th class="num">Net</th></tr></thead><tbody></tbody></table></div>
      <div id="kisi"></div>
      ${draft ? '<div class="pt-kaydet"><button class="primary" id="save">Kaydet ve hesapla</button><span id="pt-durum" class="muted"></span></div>' : ''}</section>
    ${coklu && !G.isyeri ? `<h2>İş yerlerine göre</h2>${table(['İş yeri', 'SGK numarası', { t: 'Kişi', num: 1 }, { t: 'Brüt', num: 1 }, { t: 'SGK primi', num: 1 }, { t: 'Gelir + damga v.', num: 1 }, { t: 'Net ödenecek', num: 1 }, { t: 'İşverene maliyet', num: 1 }], b.isyerleri.map((w) => { const x = altBordro(b, w.id), t = x.totals; return `<tr><td>${esc(w.name)}</td><td>${esc(sgkNoYaz(w.sgk_no))}</td><td class="num">${x.lines.length}</td><td class="num">${tl(t.brut)}</td><td class="num">${tl(t.sgk_odenecek)}</td><td class="num">${tl(t.vergi_odenecek)}</td><td class="num">${tl(t.net - t.advance)}</td><td class="num">${tl(t.isveren_maliyet)}</td></tr>`; }))}
      <p class="muted">SGK her iş yerine ayrı prim borcu çıkarır; ödemeyi bu tutarlara göre ayrı ayrı yaparsınız.</p>` : ''}
    ${!draft ? `<h2>Ödemeler</h2>${table(['Kalem', 'Son ödeme / ödeme günü', { t: 'Tutar', num: 1 }, { t: 'Ödenen', num: 1 }, { t: 'Kalan', num: 1 }, ''],
      b.obligations.map((o) => `<tr class="${o.remaining > 0 && o.due_date < today() ? 'row-gecikmis' : ''}"><td>${esc(o.label)}</td><td>${fd(o.due_date)}</td><td class="num">${tl(o.amount)}</td><td class="num">${tl(o.paid)}</td>
        <td class="num">${tl(o.remaining)}</td><td class="num">${o.remaining > 0 ? `<button class="small primary" data-pay="${o.kind}">Ödendi</button>` : '<span class="badge ok">Ödendi</span>'}</td></tr>`))}
      <p class="muted">"Ödendi" ile seçtiğiniz kasa/banka hesabından çıkış kaydı oluşur ve kalem nakit akışından düşer. Yanlış girilen ödemeyi Kasa ve Bankalar ekranından silebilirsiniz.</p>` : ''}
    <p class="muted">Hesap: ${b.params.year} parametreleri. Asgari ücret ${tl(b.params.asgari_brut, true)} brüt; SGK işçi %${ondalik(b.params.sgk_isci)} + işsizlik %${ondalik(b.params.issizlik_isci)}; işveren %${ondalik(b.params.sgk_isveren)} + işsizlik %${ondalik(b.params.issizlik_isveren)}; damga binde ${ondalik(b.params.damga_binde)}. Asgari ücrete isabet eden gelir ve damga vergisi istisna edilir.</p>`;

  // ---------------------------------------------------------- Cetvel
  const govde = $('.pt-tablo tbody', main);
  const satirHtml = (l) => {
    const x = D.get(l.key), s = cetvelSay(x.cetvel);
    return `<tr data-id="${l.key}" class="${l.key === bordroSecim.kisi ? 'secili' : ''}"><td class="pt-ad"><button type="button" class="pt-kisi" title="Personel kartını aç">${esc(l.name)}</button>${(coklu && !G.isyeri) || l.nakil ? `<small class="pt-yer">${[coklu && !G.isyeri ? esc(yerAdi(l)) : '', nakilYazi(l)].filter(Boolean).join(' · ')}</small>` : ''}</td>
      ${[...x.cetvel].map((k, i) => `<td class="pt-h g-${kodSinif(k)} ${gunHafta(b.period, i + 1) === 0 ? 'pz' : ''}" ${draft && k !== '-' ? `data-i="${i}" tabindex="-1"` : ''} title="${i + 1}: ${esc(b.kodlar[k])}">${k === '-' ? '' : k}</td>`).join('')}
      ${PUANTAJ_SUTUN.map(([k]) => `<td class="pt-s">${s[k] || ''}</td>`).join('')}<td class="pt-s"><b>${x.degisti ? '…' : saatYaz(l.days)}</b></td><td class="num">${x.degisti ? '…' : tl(l.net - l.advance)}</td></tr>`;
  };
  const gorunen = () => (bordroSecim.tek ? G.lines.filter((l) => l.key === bordroSecim.kisi) : G.lines);
  const cizCetvel = () => { govde.innerHTML = gorunen().map(satirHtml).join('') || `<tr><td class="empty" colspan="${son + 10}">Bu iş yerinde bu ay bordrolu personel yok.</td></tr>`; };
  const yenile = (id) => { const tr = $(`tr[data-id="${id}"]`, govde); if (tr) tr.outerHTML = satirHtml(satir(id)); };
  const isaretle = (id) => {
    const x = D.get(id); x.degisti = true; degisti = true; pageDirty = true;
    $('#pt-durum').textContent = 'Kaydedilmemiş değişiklik var.';
  };
  const gunYaz = (id, i, kod) => {
    const x = D.get(id);
    if (x.cetvel[i] === '-' || x.cetvel[i] === kod) return false;
    x.cetvel = x.cetvel.slice(0, i) + kod + x.cetvel.slice(i + 1); x.cetvelli = true;
    isaretle(id);
    return true;
  };
  const sec = (id) => {
    if (bordroSecim.kisi === id) return;
    bordroSecim.kisi = id;
    if (bordroSecim.tek) cizCetvel(); else $$('tr', govde).forEach((tr) => tr.classList.toggle('secili', tr.dataset.id === id));
    cizKisi();
  };
  const odakla = (id, i) => { const h = $(`tr[data-id="${id}"] [data-i="${i}"]`, govde); if (h) h.focus(); return !!h; };

  const komsuKisi = (yon) => { const i = G.lines.findIndex((l) => l.key === bordroSecim.kisi) + yon; if (G.lines[i]) sec(G.lines[i].key); return !!G.lines[i]; };

  // ---------------------------------------------------------- Seçili kişinin ayrıntısı
  const cizKisi = () => {
    const l = satir(bordroSecim.kisi), kutu = $('#kisi', main);
    if (!l) return;
    const x = D.get(l.key), g = x.girdi, K = l.kart, d = l.detay, s = cetvelSay(x.cetvel);
    const oto = (ad, t, not = '') => (t ? `<div class="pt-oto"><span>${ad}${not ? ` <small>${not}</small>` : ''}</span><b>${tl(t)}</b></div>` : '');
    const kalem = (tur, k, i) => (draft ? `<div class="pt-kalem" data-tur="${tur}"><input data-ad value="${esc(k.ad)}" placeholder="Açıklama" list="liste-${tur}" aria-label="Açıklama"><input data-tutar class="num" value="${esc(tlInput(k.tutar))}" placeholder="0,00" aria-label="Tutar"><button type="button" class="small" data-kaldir="${i}" aria-label="Kaldır">×</button>${k.hesap ? `<small>${esc(b.hesaplar[k.hesap])}: ${k.hesap === 'yuzde' ? '%' + ondalik(k.deger) : tl(k.deger)}</small>` : ''}</div>` : oto(esc(k.ad), k.tutar));
    const say = (ad, k, ph = '') => field(ad, `<input name="${k}" value="${esc(g[k] == null ? '' : ondalik(g[k]))}" inputmode="decimal" placeholder="${ph}" ${draft ? '' : 'disabled'}>`);
    const yardimGunu = d.yardim_gun != null && (d.yemek || d.yol || K.yemek_tur !== 'yok' || K.yol_tur !== 'yok');
    const kesiti = G.lines.findIndex((y) => y.key === l.key), dosyali = l.dosyalar.length ? l.dosyalar.map((f) => oto(DOSYA_TUR[f.tur], f.tutar, esc(dosyaAdi(f)))).join('') : oto('Nafaka', d.nafaka) + oto('İcra', d.icra);
    kutu.innerHTML = `<div class="pt-kisi-ust"><span class="bm-ay"><button type="button" class="small" data-komsu="-1" ${kesiti ? '' : 'disabled'} aria-label="Önceki kişi">‹</button><small class="muted">${kesiti + 1} / ${G.lines.length}</small><button type="button" class="small" data-komsu="1" ${kesiti < G.lines.length - 1 ? '' : 'disabled'} aria-label="Sonraki kişi">›</button></span><h3>${esc(l.name)}</h3><span class="muted">${[esc(l.title || ''), K.departman ? esc(K.departman) : '', K.calisan === 'emekli' ? 'emekli çalışan' : '', K.kismi !== 'yok' ? `kısmi süreli, ${K.kismi === 'saat' ? `ayda ${ondalik(K.kismi_saat)} saat` : `ayda ${K.kismi_gun} gün`}` : '', coklu ? esc(yerAdi(l)) : '', l.nakil?.giris ? nakilYazi(l) : `giriş ${fd(l.start_date)}`, l.nakil?.cikis ? nakilYazi(l) : l.end_date ? `çıkış ${fd(l.end_date)}` : '', K.asgari_ucretli ? 'asgari ücret' : `${tl(l.wage)} ${l.wage_type === 'net' ? 'net' : 'brüt'}`].filter(Boolean).join(' · ')}</span>
        <span class="pt-dugme">${draft && G.lines.length > 1 ? '<button type="button" id="herkese">Herkese uygula <kbd class="ks">F3</kbd></button>' : ''}<button type="button" id="kart">Kartı aç</button><button type="button" id="icrac">İcra ve nafaka</button>${draft ? '<button type="button" id="hazir">Günleri baştan doldur</button>' : ''}<button type="button" id="pusula">Pusula</button></span></div>
      <div class="pt-kartlar">
        <div class="pt-kart"><h4>Mesai ve gün</h4><div class="pt-alanlar">${say('Fazla mesai %50 (saat)', 'fm50', '0')}${say('Fazla süre %25 (saat)', 'fm25', '0')}${say('Mesai %100 (saat)', 'fm100', '0')}${say('Eksik çalışma (saat)', 'eksik_saat', '0')}${K.kismi === 'saat' ? say('Bu ay çalıştığı saat', 'kismi_saat', ondalik(K.kismi_saat)) : K.kismi === 'gun' ? say('Bu ay çalıştığı gün', 'gun_elle', K.kismi_gun) : ''}${yardimGunu ? say('Yemek ve yol günü', 'yardim_gun', `${saatYaz(d.yardim_gun)}`) : ''}</div>
          ${s.bayram_calisma ? `<p class="muted">Bayramda çalışılan ${s.bayram_calisma} gün için ${ondalik(d.tatil_kat || 1)} günlük ücret eklenir.</p>` : ''}${d.eksik_saat_tutar ? `<p class="muted">Eksik saatler için ücretten ${tl(d.eksik_saat_tutar)} düşüldü. Prim günü değişmez; tam gün gelmediyse puantajda M yazın.</p>` : ''}
          <details ${(g.gun_elle != null && K.kismi !== 'gun') || g.neden_elle ? 'open' : ''}><summary>Eksik gün nedeni ve prim günü</summary><div class="pt-alanlar">
            ${field('Eksik gün nedeni', sel('neden_elle', [['', `Kendiliğinden${g.eksik_gun ? ` (${g.eksik_neden})` : ''}`], ...eksikGunler().map(([k, v]) => [k, `${k} - ${v}`])], g.neden_elle || '', draft ? '' : 'disabled'))}${K.kismi === 'gun' ? '' : say('Prim gününü elle yaz', 'gun_elle', 'boşsa cetvelden')}</div></details></div>
        <div class="pt-kart"><h4>Ek ödemeler <small>brüt</small></h4><div data-liste="ekler">${g.ekler.map((k, i) => kalem('ekler', k, i)).join('')}</div>${draft ? '<button type="button" class="small" data-ekle="ekler">+ Ek ödeme</button>' : ''}
          ${oto('Fazla mesai', d.fazla_mesai)}${oto('Bayram çalışması', d.tatil)}${oto('Yemek', d.yemek, 'karttan')}${oto('Yol', d.yol, 'karttan')}${oto('Çocuk yardımı', d.cocuk, 'karttan')}${oto('Aile yardımı', d.aile, 'karttan')}</div>
        <div class="pt-kart"><h4>Kesintiler</h4><div data-liste="kesintiler">${g.kesintiler.map((k, i) => kalem('kesintiler', k, i)).join('')}</div>${draft ? '<button type="button" class="small" data-ekle="kesintiler">+ Kesinti</button>' : ''}
          ${oto('Avans', l.advance, 'avans kayıtlarından')}${oto('BES', d.bes, 'karttan')}${oto('Sendika', d.sendika, 'karttan')}${dosyali}
          ${l.dosya_var || g.icra != null ? `<div class="pt-alanlar">${field('Bu ayın icra kesintisi', `<input name="icra" class="num" value="${g.icra == null ? '' : tl(g.icra)}" placeholder="boşsa program hesaplar" ${draft ? '' : 'disabled'}>`)}</div>` : ''}</div>
        <div class="pt-kart pt-sonuc"><h4>${x.degisti ? 'Son hesap' : 'Hesap'}</h4>${[['Brüt toplam', l.brut], ['SGK ve işsizlik payı', -(l.sgk_isci + l.issizlik_isci)], ['Gelir vergisi', -l.gv], ['Damga vergisi', -l.dv], ['Kartla verilen yemek ve yol', -(d.ayni || 0)], ['Kesintiler ve avans', -((l.kesinti || 0) + l.advance)]].filter(([, t], i) => t || i < 4).map(([ad, t]) => `<div class="pt-oto"><span>${ad}</span><b>${tl(t)}</b></div>`).join('')}
          <div class="pt-net"><span>Ödenecek net</span><b>${tl(l.net - l.advance, true)}</b></div><div class="pt-oto muted"><span>İşverene maliyet</span><b>${tl(l.isveren_maliyet)}</b></div></div></div>
      <datalist id="liste-ekler">${['Prim', 'İkramiye', 'Bayram harçlığı', 'Yıllık izin ücreti', 'Yakacak yardımı', 'Ölüm yardımı', 'Doğum yardımı', 'Kasa tazminatı'].map((v) => `<option value="${v}">`).join('')}</datalist>
      <datalist id="liste-kesintiler">${['Telefon', 'Zarar kesintisi', 'Borç', 'Ceza kesintisi'].map((v) => `<option value="${v}">`).join('')}</datalist>`;
    $('#kart').onclick = () => kartAc(l);
    $('#pusula').onclick = () => cikti({ kisi: l.key });
    $('#icrac').onclick = () => { if (degisti) return toast('Önce "Kaydet ve hesapla"ya basın.', true); icraSec.dosya = null; location.hash = '#/bordro/icra/' + l.employee_id; };
    $$('[data-komsu]', kutu).forEach((e) => (e.onclick = () => komsuKisi(Number(e.dataset.komsu))));
    if (!draft) return;
    if ($('#herkese')) $('#herkese').onclick = () => uygula(l);
    $('#hazir').onclick = async () => {
      const r = await POST(`/bordrolar/${b.id}/hazir-cetvel`, { employee_id: l.employee_id });
      [...r.cetvel].forEach((k, i) => gunYaz(l.key, i, k)); yenile(l.key); cizKisi();
    };
    const degis = () => isaretle(l.key);
    $$('.pt-kart input[name], .pt-kart select[name]', kutu).forEach((el) => (el.oninput = () => { g[el.name] = el.value; degis(); }));
    $$('[data-ekle]', kutu).forEach((e) => (e.onclick = () => { g[e.dataset.ekle].push({ ad: '', tutar: 0 }); cizKisi(); [...$$(`[data-tur="${e.dataset.ekle}"] [data-ad]`, kutu)].pop().focus(); }));
    $$('.pt-kalem', kutu).forEach((e) => {
      const list = g[e.dataset.tur], i = Number($('[data-kaldir]', e).dataset.kaldir);
      $('[data-ad]', e).oninput = (ev) => { list[i].ad = ev.target.value; degis(); };
      $('[data-tutar]', e).oninput = (ev) => { list[i].tutar = parseTL(ev.target.value); delete list[i].hesap; delete list[i].deger; $('small', e)?.remove(); degis(); };
      $('[data-kaldir]', e).onclick = () => { list.splice(i, 1); degis(); cizKisi(); };
    });
  };
  // Seçili kişinin girdisi ekrandaki öteki kişilere işlenir
  const uygula = (l) => {
    const x = D.get(l.key), hedef = G.lines.filter((y) => y.key !== l.key);
    herkeseUygula({ ad: l.name, sayi: hedef.length, uygula: (v) => {
      for (const h of hedef) {
        const y = D.get(h.key), g = y.girdi;
        if (v.gun) [...x.cetvel].forEach((k, i) => { if (k !== '-' && k !== 'K' && !(v.koru && 'YÜRZMK'.includes(y.cetvel[i]))) gunYaz(h.key, i, k); });
        if (v.mesai) for (const k of ['fm50', 'fm25', 'fm100', 'eksik_saat']) g[k] = x.girdi[k];
        for (const tur of ['ekler', 'kesintiler']) if (v[tur]) for (const k of x.girdi[tur]) g[tur] = [...g[tur].filter((z) => z.ad !== k.ad), { ...k }];
        if (v.mesai || v.ekler || v.kesintiler) isaretle(h.key);
      }
      cizCetvel(); cizKisi();
    } });
  };
  // Kart bordronun üzerinde açılır; vazgeçilirse girilenler olduğu gibi durur, kaydedilirse onlar da kaydedilip bordro yeni kartla hesaplanır
  const kartAc = async (l) => {
    const e = (await GET('/personel')).find((x) => x.id === l.employee_id);
    if (e) employeeForm(e, false, async () => {
      const y = scrollY;
      try {
        if (draft && degisti) await kaydet(govdeler());
        if (draft) await POST(`/bordrolar/${b.id}/yeniden-hesapla`);
        await reload(); scrollTo(0, y);
        if (draft) toast('Personel kaydedildi, bordro yeniden hesaplandı.');
      } catch (x) { toast(`Kart kaydedildi, bordro hesaplanamadı. ${x.message}`, true); }
    });
  };
  cizCetvel(); cizKisi();
  $$('[data-gorunum]', main).forEach((e) => (e.onclick = () => { bordroSecim.tek = !!e.dataset.gorunum; $$('[data-gorunum]', main).forEach((y) => y.setAttribute('aria-pressed', String(y === e))); cizCetvel(); cizKisi(); }));
  sayfaTuslari(govde, { F3: () => $('#herkese')?.click() });
  govde.addEventListener('click', (e) => { const tr = e.target.closest('tr'); if (!tr?.dataset.id) return; const l = satir(tr.dataset.id), ad = e.target.closest('.pt-kisi'); sec(l.key); if (ad) kartAc(l); });

  // ---------------------------------------------------------- Çıktılar
  const cikti = ({ kisi, secili = 0 } = {}) => {
    if (degisti) return toast('Önce "Kaydet ve hesapla"ya basın; çıktı son hesaptan alınır.', true);
    const L = kisi ? b.lines.filter((l) => l.key === kisi) : G.lines, sayfa = '<div class="page-break"></div>';
    const herYer = (f) => (coklu && !G.isyeri ? b.isyerleri.map((w) => f(altBordro(b, w.id))).join(sayfa) : f(G)); // iş yerlerinin bordrosu ayrı sayfada
    const pusulalar = [{ ad: 'Ücret pusulası, ayrıntılı', html: () => L.map((l) => pusulaHtml(b, l, firma)).join('<div class="page-break"></div>') }, { ad: 'Ücret pusulası, kısa (sayfada 2)', html: () => L.map((l) => pusulaKisa(b, l, firma)).join('') }];
    const bordrolar = [{ ad: 'Bordro ve icmal', yatay: true, html: () => herYer((x) => bordroHtml(x, firma) + icmalHtml(x, firma, false)) + (coklu && !G.isyeri ? sayfa + icmalHtml(b, firma, true) : '') }, { ad: 'Yalnız bordro', yatay: true, html: () => herYer((x) => bordroHtml(x, firma)) }, { ad: 'Bordro, kişi kişi kutulu', html: () => herYer((x) => bordroKutulu(x, firma)) }];
    onizle({ belgeler: kisi ? pusulalar : [...bordrolar, ...pusulalar, { ad: 'Yalnız icmal', html: () => herYer((x) => icmalHtml(x, firma, true)) + (coklu && !G.isyeri ? sayfa + icmalHtml(b, firma, true) : '') }, { ad: 'Puantaj cetveli', yatay: true, html: () => herYer((x) => cetvelHtml(x, firma)) }], secili: kisi ? 0 : secili, baslik: kisi ? `${periodName(b.period)} pusulası - ${L[0].name}` : `${periodName(b.period)} bordrosu${G.isyeri ? ' - ' + G.isyeri.name : ''}` });
  };
  $('#onizle').onclick = () => (G.lines.length ? cikti() : toast('Bu iş yerinde bu ay bordrolu personel yok.', true));
  $('#aylar').onclick = async () => { const w = modal({ title: 'Hazırlanmış bordrolar', wide: true, body: bordroAylari(await GET('/bordrolar')) }); $$('[data-ay]', w.el).forEach((a) => (a.onclick = (e) => { e.preventDefault(); if (degisti) return toast('Önce "Kaydet ve hesapla"ya basın.', true); w.close(); bordroSecYaz({ ay: a.dataset.ay }); bordroAc(); })); };
  $('#csv').onclick = () => bordroExcel(G);
  bordroCubukBagla(main, { engel: () => (degisti ? 'Önce "Kaydet ve hesapla"ya basın.' : ''), degisti: (ayDegisti) => (ayDegisti ? bordroAc() : reload()) });

  if (!draft) {
    $('#unapprove').onclick = () => confirmBox('Bordronun onayı kaldırılsın mı? Ödemeleri nakit akışından çıkar.', async () => { await POST(`/bordrolar/${b.id}/onay-kaldir`); reload(); });
    $$('[data-pay]').forEach((x) => (x.onclick = () => {
      const o = b.obligations.find((y) => y.kind === x.dataset.pay);
      modal({
        title: `${o.label} – ${periodName(b.period)}`,
        body: `<div class="grid">${field('Ödeme tarihi', dateInp('date', today() < o.due_date ? today() : o.due_date))}${field('Tutar', money('amount', o.remaining))}
          ${field('Ödenen hesap', sel('account_id', accountOptions(accs), accs.find((a) => a.type === 'banka')?.id || accs[0]?.id), 'wide')}</div>`,
        saveText: 'Ödendi olarak kaydet',
        onSave: async (el, close) => { await POST(`/bordrolar/${b.id}/ode/${o.kind}`, formValues(el)); invalidate(); close(); toast('Ödeme kaydedildi.'); reload(); },
      });
    }));
    return;
  }

  // ---------------------------------------------------------- Boyama ve klavye
  const kodSec = (k) => {
    bordroSecim.kod = bordroSecim.kod === k ? null : k;
    $$('[data-kod]', main).forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.kod === bordroSecim.kod)));
    govde.classList.toggle('boyama', !!bordroSecim.kod);
  };
  $$('[data-kod]', main).forEach((x) => (x.onclick = () => kodSec(x.dataset.kod)));
  bordroSecim.kod = null;
  let surukle = null; // sürüklerken yalnızca başlanan kişinin satırı boyanır
  const boya = (h) => { const id = h.closest('tr').dataset.id, i = Number(h.dataset.i); if (gunYaz(id, i, bordroSecim.kod)) yenile(id); };
  govde.addEventListener('mousedown', (e) => {
    const h = e.target.closest('[data-i]');
    if (!h || e.button) return;
    e.preventDefault();
    const id = h.closest('tr').dataset.id, i = Number(h.dataset.i);
    if (bordroSecim.kod) { surukle = id; boya(h); }
    sec(id); odakla(id, i);
  });
  govde.addEventListener('mouseover', (e) => { const h = e.target.closest('[data-i]'); if (h && surukle != null && e.buttons === 1 && h.closest('tr').dataset.id === surukle) boya(h); });
  govde.addEventListener('mouseup', () => { if (surukle != null) { surukle = null; cizKisi(); } });
  govde.addEventListener('keydown', (e) => {
    const h = e.target.closest('[data-i]');
    if (!h || e.ctrlKey || e.metaKey || e.altKey) return;
    const id = h.closest('tr').dataset.id, i = Number(h.dataset.i), sira = G.lines.findIndex((l) => l.key === id);
    const yon = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (yon) { e.preventDefault(); const l = G.lines[sira + yon[0]]; if (l && odakla(l.key, i + yon[1])) sec(l.key); return; }
    const k = e.key.toLocaleUpperCase('tr-TR');
    if (k.length === 1 && k !== '-' && b.kodlar[k]) { e.preventDefault(); if (gunYaz(id, i, k)) { yenile(id); cizKisi(); } if (!odakla(id, i + 1)) odakla(id, i); }
  });
  $$('[data-gun]', main).forEach((th) => (th.onclick = () => {
    if (!bordroSecim.kod) return toast('Önce yukarıdan bir gün türü seçin.', true);
    gorunen().forEach((l) => gunYaz(l.key, Number(th.dataset.gun) - 1, bordroSecim.kod)); cizCetvel(); cizKisi();
  }));

  // ---------------------------------------------------------- Kaydetme
  const govdeSatir = (l) => {
    const x = D.get(l.key), g = { ...x.girdi };
    const hata = (ad) => { throw new Error(`${l.name}: ${ad} geçerli bir tutar değil.`); };
    if (typeof g.icra === 'string') { g.icra = g.icra.trim() === '' ? null : parseTL(g.icra); if (Number.isNaN(g.icra)) hata('icra kesintisi'); }
    for (const k of [...g.ekler, ...g.kesintiler]) if (!(k.tutar >= 0)) hata(`"${k.ad || 'açıklamasız kalem'}"`);
    for (const k of ['fm50', 'fm25', 'fm100', 'eksik_saat', 'kismi_saat', 'yardim_gun', 'gun_elle']) if (typeof g[k] === 'string' && g[k].trim() !== '' && !Number.isFinite(Number(g[k].replace(',', '.')))) throw new Error(`${l.name}: "${g[k]}" sayı değil.`);
    if (l.sira != null) return { x, g };
    return x.cetvelli || g.gun_elle || g.neden_elle ? { employee_id: l.employee_id, girdi: { ...g, puantaj: x.cetvel } } : { employee_id: l.employee_id, days: x.days, girdi: g };
  };
  // Nakil olan kişinin iki satırı tek kayıtta gider: cetvel birleşir, her iş yerinin mesai ve ödemeleri ayrı kalır
  const kisiSatiri = (k) => {
    const L = b.lines.filter((l) => l.employee_id === k.employee_id), P = L.map(govdeSatir);
    if (L[0].sira == null) return P[0];
    const son = P[P.length - 1].g, { yerler, ...g } = k.girdi;
    const puantaj = Array.from({ length: gunler.length }, (_, i) => P.map(({ x }) => x.cetvel[i]).find((h) => h !== '-') || '-').join('');
    return { employee_id: k.employee_id, girdi: { ...g, icra: son.icra, yardim_gun: son.yardim_gun, kismi_saat: son.kismi_saat, puantaj, yerler: P.map(({ g: y }, i) => ({ isyeri: L[i].workplace_id, giris: L[i].start_date, fm50: y.fm50, fm25: y.fm25, fm100: y.fm100, eksik_saat: y.eksik_saat, ekler: y.ekler, kesintiler: y.kesintiler, gun_elle: y.gun_elle, neden_elle: y.neden_elle })) } };
  };
  const govdeler = () => b.kisiler.map(kisiSatiri);
  const kaydet = async (lines) => { await PUT('/bordrolar/' + b.id, { lines }); degisti = false; pageDirty = false; };
  $('#save').onclick = async (e) => {
    e.target.disabled = true;
    try { await kaydet(govdeler()); toast('Bordro hesaplandı.'); reload(); } catch (x) { toast(x.message, true); } finally { e.target.disabled = false; }
  };
  $('#secenek').onclick = () => {
    let oku;
    modal({ title: 'Hazırlama seçenekleri', wide: true, saveText: 'Uygula ve hesapla', body: secenekHtml(b.secenek, false), onOpen: (el) => { oku = secenekBagla(el, b.secenek, b.hesaplar); },
      onSave: async (el, close) => { const s = oku(); if (degisti) await kaydet(govdeler()); await PUT(`/bordrolar/${b.id}/secenek`, s); close(); toast('Seçenekler uygulandı, bordro hesaplandı.'); reload(); } });
  };
  $('#recalc').onclick = async () => { try { if (degisti) await kaydet(govdeler()); await POST(`/bordrolar/${b.id}/yeniden-hesapla`); toast('Bordro kartlardaki bilgilerle yenilendi.'); reload(); } catch (e) { toast(e.message, true); } };
  $('#del').onclick = () => confirmBox('Bu taslak bordro silinsin mi?', async () => { await DEL('/bordrolar/' + b.id); bordroAc(); });
  $('#approve').onclick = () => {
    const next = addMonths(b.period + '-01', 1);
    modal({
      title: `${periodName(b.period)} bordrosunu onayla`,
      body: `<div class="grid">${field('Net maaş ödeme günü', dateInp('net_date', addDays(next, -1)))}${field('SGK primi son ödeme günü', dateInp('sgk_date', addDays(addMonths(next, 1), -1)))}
        ${field('Muhtasar vergi son ödeme günü', dateInp('tax_date', next.slice(0, 8) + '26'))}</div>
        <p class="muted">Onaydan sonra bu tutarlar nakit akışına ve ana sayfadaki tahmine girer. Onaylı bordro değiştirilemez; gerekirse onayı kaldırabilirsiniz.</p>`,
      saveText: 'Onayla', f2: false,
      onSave: async (el, close) => { if (degisti) await kaydet(govdeler()); await POST(`/bordrolar/${b.id}/onayla`, formValues(el)); close(); toast('Bordro onaylandı.'); reload(); },
    });
  };

  // ---------------------------------------------------------- Excel
  $('#xls-bos').onclick = () => puantajSablonu(G, (l) => D.get(l.key));
  $('#xls-al').onclick = () => {
    let sonuc = null;
    const w = modal({
      title: "Excel'den puantaj al", wide: true, saveText: 'Bordroya işle',
      body: `<ol class="pt-adim"><li>"Boş şablonu indir" ile bu ayın dosyasını alın; personel ve hazır günler içinde gelir.</li><li>Excel'de günlerin harflerini, mesai saatlerini ve ek ödemeleri düzeltip kaydedin.</li><li>Dosyayı burada seçin. Önce sonucu görürsünüz, "Bordroya işle"ye basana kadar hiçbir şey değişmez.</li></ol>
        <div class="toolbar"><button type="button" id="sablon">Boş şablonu indir</button><input type="file" id="ptdosya" accept=".xlsx,.xls,.csv" aria-label="Puantaj dosyası"></div><div id="ptsonuc"></div>`,
      onSave: async (el, close) => {
        if (!sonuc) throw new Error('Önce puantaj dosyasını seçin.');
        for (const k of sonuc.kisiler) {
          const l = b.lines.find((y) => y.employee_id === k.employee_id && (y.sira || 0) === k.sira), x = D.get(l.key);
          x.cetvel = k.cetvel; x.cetvelli = true; x.girdi = { ...x.girdi, ...k.girdi, ekler: k.girdi.ekler || x.girdi.ekler, kesintiler: k.girdi.kesintiler || x.girdi.kesintiler };
        }
        await kaydet(govdeler());
        close(); toast(`${sonuc.kisiler.length} personelin puantajı işlendi, bordro hesaplandı.`); reload();
      },
    });
    $('#sablon', w.el).onclick = () => puantajSablonu(G, (l) => D.get(l.key));
    $('#ptdosya', w.el).onchange = async (e) => {
      const f = e.target.files[0], kutu = $('#ptsonuc', w.el);
      sonuc = null; if (!f) return;
      kutu.innerHTML = '<p class="muted">Dosya okunuyor…</p>';
      try {
        const r = await POST(`/bordrolar/${b.id}/puantaj-oku`, { file: await fileData(f) });
        const sorun = r.kisiler.flatMap((k) => k.hatalar.map((h) => `<b>${esc(k.ad)}:</b> ${esc(h)}`)).concat(r.eslesmeyen.map((x) => `<b>${esc(x.ad)}:</b> ${esc(x.neden)}`));
        kutu.innerHTML = `${sorun.length ? `<div class="warn-box"><b>Kontrol edin</b> (bu bilgiler alınmadı)<br>${sorun.join('<br>')}</div>` : ''}
          ${r.dosyada_yok.length ? `<div class="info">Dosyada olmayan personel değişmez: ${r.dosyada_yok.map(esc).join(', ')}</div>` : ''}
          ${table(['Personel', { t: 'Değişen gün', num: 1 }, { t: 'Çalışma', num: 1 }, { t: 'İzin', num: 1 }, { t: 'Rapor', num: 1 }, { t: 'Ücretsiz + devamsız', num: 1 }, { t: 'Mesai (saat)', num: 1 }, { t: 'Ek ödeme', num: 1 }, { t: 'Kesinti', num: 1 }],
            r.kisiler.map((k) => `<tr><td>${esc(k.ad)}</td><td class="num">${k.degisen || ''}</td><td class="num">${k.sayim.calisma}</td><td class="num">${k.sayim.yillik + k.sayim.ucretli || ''}</td><td class="num">${k.sayim.rapor || ''}</td><td class="num">${k.sayim.ucretsiz + k.sayim.devamsiz || ''}</td>
              <td class="num">${(k.girdi.fm50 || 0) + (k.girdi.fm25 || 0) + (k.girdi.fm100 || 0) ? saatYaz((k.girdi.fm50 || 0) + (k.girdi.fm25 || 0) + (k.girdi.fm100 || 0)) : ''}</td><td class="num">${k.ek ? tl(k.ek) : ''}</td><td class="num">${k.kesinti ? tl(k.kesinti) : ''}</td></tr>`))}`;
        sonuc = r;
      } catch (x) { kutu.innerHTML = `<div class="warn-box">${esc(x.message)}</div>`; }
    };
  };
  if (bordroSecim.excelAc) { bordroSecim.excelAc = false; $('#xls-al').click(); }
}
const bordroAc = () => { if (location.hash === '#/bordro') reload(); else location.hash = '#/bordro'; };
// Ay içinde nakil olan kişi her iş yerinde ayrı satırdır; kisiler bölünmemiş kayıtlardır
function bordroSatirlari(b) {
  return { ...b, kisiler: b.lines, lines: b.lines.flatMap((l) => (l.parcalar ? l.parcalar.map((x, sira) => ({ ...x, sira, key: `${l.employee_id}:${sira}` })) : [{ ...l, key: String(l.employee_id) }])) };
}
// Bordronun bir iş yerine ait parçası; toplamları yeniden alınır. İş yeri verilmezse bordronun kendisi.
function altBordro(b, isyeriId) {
  if (!isyeriId || (b.isyerleri.length === 1 && b.isyerleri[0].id === isyeriId)) return b;
  const isyeri = b.isyerleri.find((w) => w.id === isyeriId), lines = b.lines.filter((l) => l.workplace_id === isyeriId);
  return { ...b, isyeri, lines, totals: Object.fromEntries(Object.keys(b.totals).map((k) => [k, lines.reduce((s, l) => s + (l[k] || 0), 0)])) };
}
const kisiSayisi = (list) => new Set(list.map((l) => l.employee_id)).size;
// Çıktıların başındaki iş yeri satırı
function isyeriSatiri(b, isyeri) {
  const w = isyeri || b.isyeri || (b.isyerleri.length === 1 ? b.isyerleri[0] : null);
  if (!w) return '<br>Bütün iş yerleri';
  return `${b.isyerleri.length > 1 || !w.is_main ? `<br>İş yeri: ${esc(w.name)}` : ''}${w.sgk_no ? `<br>SGK iş yeri: ${esc(sgkNoYaz(w.sgk_no))}` : ''}`;
}
const kodSinif = (k) => ({ 'Ü': 'U', '-': 'yok' }[k] || k);

// Puantaj şablonu: bordrodaki kişiler ve o ayın hazır günleri dolu gelir; altında harflerin anlamı yazar
function puantajSablonu(b, veri) {
  const son = b.lines[0].cetvel.length, gunler = Array.from({ length: son }, (_, i) => i + 1);
  const bas = ['T.C. no', 'Ad soyad', ...gunler.map((g) => `${g} ${GUN_KISA[gunHafta(b.period, g)]}`), 'Fazla mesai %50 (saat)', 'Fazla süre mesaisi %25 (saat)', 'Mesai %100 (saat)', 'Eksik çalışma (saat)', 'Ek ödeme (brüt)', 'Ek ödeme açıklaması', 'Diğer kesinti', 'Diğer kesinti açıklaması'];
  const say = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return n || ''; };
  const top = (l) => l.reduce((s, x) => s + (x.tutar || 0), 0), adlar = (l) => l.map((x) => x.ad).join(', ');
  const satirlar = b.lines.map((l) => { const { cetvel, girdi: g } = veri(l); return [l.tc_no || '', l.name, ...[...cetvel].map((k) => (k === '-' ? '' : k)), say(g.fm50), say(g.fm25), say(g.fm100), say(g.eksik_saat), top(g.ekler) ? csvMoney(top(g.ekler)) : '', adlar(g.ekler), top(g.kesintiler) ? csvMoney(top(g.kesintiler)) : '', adlar(g.kesintiler)]; });
  exportExcel(`Puantaj ${b.period}${b.isyeri ? ' ' + b.isyeri.name : ''}`, bas, [...satirlar, [], ['', 'HARFLERİN ANLAMI'], ...Object.entries(b.kodlar).filter(([k]) => k !== '-').map(([k, ad]) => ['', `${k} = ${ad}`]), ['', 'Boş bırakılan gün programdaki gibi kalır.']]);
}

function bordroExcel(b) {
  exportExcel(`Bordro ${b.period}${b.isyeri ? ' ' + b.isyeri.name : ''}`, ['Personel', 'İş yeri', 'T.C. no', 'Çalışma günü', 'Hafta tatili', 'Bayram ve resmî tatil', 'Yıllık izin', 'Ücretli izin', 'Rapor', 'Ücretsiz izin', 'Devamsız', 'Prim günü', 'Ek ödeme', 'Brüt', 'SGK matrahı', 'SGK işçi', 'İşsizlik işçi', 'GV matrahı', 'Kümülatif matrah', 'Hesaplanan GV', 'GV istisnası', 'Gelir vergisi', 'Damga vergisi', 'Net', 'SGK işveren', 'İşsizlik işveren', 'Teşvik', 'İşveren maliyeti', 'Fazla mesai', 'Tatil çalışması', 'Yemek', 'Yol', 'Çocuk yardımı', 'Aile yardımı', 'BES', 'Sendika', 'Nafaka', 'İcra', 'Diğer kesinti', 'Eksik gün', 'Eksik gün nedeni'],
    b.lines.map((l) => [l.name, b.isyerleri.find((w) => w.id === l.workplace_id)?.name || '', l.tc_no, ...['calisma', 'hafta_tatili', 'genel_tatil', 'yillik', 'ucretli', 'rapor', 'ucretsiz', 'devamsiz'].map((k) => l.sayim[k]), l.days, csvMoney(l.extra), csvMoney(l.brut), csvMoney(l.sgk_base), csvMoney(l.sgk_isci), csvMoney(l.issizlik_isci), csvMoney(l.gv_matrah), csvMoney(l.kum_matrah), csvMoney(l.gv_hesap), csvMoney(l.gv_istisna), csvMoney(l.gv), csvMoney(l.dv), csvMoney(l.net), csvMoney(l.sgk_isveren), csvMoney(l.issizlik_isveren), csvMoney(l.tesvik), csvMoney(l.isveren_maliyet),
      ...['fazla_mesai', 'tatil', 'yemek', 'yol', 'cocuk', 'aile', 'bes', 'sendika', 'nafaka', 'icra', 'diger'].map((k) => csvMoney(l.detay[k] || 0)), l.girdi.eksik_gun || 0, l.girdi.eksik_neden ? `${l.girdi.eksik_neden} - ${EKSIK_GUN[l.girdi.eksik_neden]}` : '']));
}

// ============================================================ Çıktılar
const kanunNo = (l) => l.kart.kanun_no || (l.tesvik ? '05510' : '00000');
const yardimToplam = (l) => (l.detay.yemek || 0) + (l.detay.yol || 0) + (l.detay.cocuk || 0) + (l.detay.aile || 0);
const mesaiToplam = (l) => (l.detay.fazla_mesai || 0) + (l.detay.tatil || 0);
const bordroBaslik = (b, firma, ad) => paperHead(firma, ad, `<span class="b-donem">${periodName(b.period)}</span>${isyeriSatiri(b)}${firma.firma_sicil ? `<br>Ticaret sicil: ${esc(firma.firma_sicil)}` : ''}${b.status === 'taslak' ? '<br><b class="b-taslak">TASLAK</b>' : ''}`);
const ikili = (x, y, cls = 'num') => `<td class="${cls}">${x}<br><span>${y}</span></td>`;

// Yatay liste: her kişi iki satırlık tek sıra
function bordroHtml(b, firma) {
  const T = b.totals, top = (f) => b.lines.reduce((s, l) => s + f(l), 0);
  const bas = [['Ad soyad', 'T.C. no · kanun'], ['Giriş', 'Çıkış'], ['Çal.', 'H.tat.'], ['Bayr.', 'Y.izin'], ['Ü.li izin', 'Ü.siz izin'], ['Rapor', 'Devams.'], ['Ücret g.', 'Prim g.'], ['Aylık brüt', 'Hak edilen'], ['Mesai', 'Ek ödeme'], ['Yardımlar', 'Brüt toplam'], ['SGK matrahı', 'SGK teşviki'], ['SGK işçi', 'İşsizlik işçi'], ['Önceki matrah', 'Vergi matrahı'], ['Hesaplanan GV', 'GV istisnası'], ['Gelir vergisi', 'Damga vergisi'], ['Kesinti', 'Avans'], ['Net ücret', 'Ödenecek']];
  const n = (v) => v || '–';
  return `<div class="paper cikti">${bordroBaslik(b, firma, 'ÜCRET BORDROSU')}<table class="b-liste"><thead><tr><th>No</th>${bas.map(([x, y], i) => `<th class="${i > 1 ? 'num' : ''}">${x}<br><span>${y}</span></th>`).join('')}<th class="b-imza">İmza</th></tr></thead>
    <tbody>${b.lines.map((l, i) => { const s = l.sayim, d = l.detay; return `<tr><td>${i + 1}</td><td class="b-ad"><b>${esc(l.name)}</b><br><span>${esc(l.tc_no || '')} · ${kanunNo(l)}${l.kart.calisan === 'emekli' ? ' · emekli' : ''}</span></td>${ikili(fd(l.start_date), l.end_date ? fd(l.end_date) : '–', '')}
      ${ikili(n(s.calisma), n(s.hafta_tatili))}${ikili(n(s.genel_tatil), n(s.yillik))}${ikili(n(s.ucretli), n(s.ucretsiz))}${ikili(n(s.rapor), n(s.devamsiz))}${ikili(s.ucret_gunu, saatYaz(l.days))}
      ${ikili(tl(l.monthly_gross), tl(l.base))}${ikili(tl(mesaiToplam(l)), tl(l.extra))}${ikili(tl(yardimToplam(l)), `<b>${tl(l.brut)}</b>`)}${ikili(tl(l.sgk_base), tl(l.tesvik))}${ikili(tl(l.sgk_isci), tl(l.issizlik_isci))}${ikili(tl(l.kum_matrah - l.gv_matrah), tl(l.gv_matrah))}
      ${ikili(tl(l.gv_hesap), tl(l.gv_istisna))}${ikili(tl(l.gv), tl(l.dv))}${ikili(tl(l.kesinti || 0), tl(l.advance))}${ikili(tl(l.net + (l.kesinti || 0)), `<b>${tl(l.net - l.advance)}</b>`)}<td class="b-imza">${d.ayni ? '' : ''}</td></tr>`; }).join('')}</tbody>
    <tfoot><tr><td></td><td>TOPLAM<br><span>${kisiSayisi(b.lines)} kişi</span></td><td></td><td></td><td></td><td></td><td></td>${ikili('', saatYaz(top((l) => l.days)))}${ikili('', tl(T.base))}${ikili(tl(top(mesaiToplam)), tl(T.extra))}${ikili(tl(top(yardimToplam)), tl(T.brut))}${ikili(tl(T.sgk_base), tl(T.tesvik))}${ikili(tl(T.sgk_isci), tl(T.issizlik_isci))}${ikili('', tl(T.gv_matrah))}
      ${ikili(tl(T.gv_hesap), tl(T.gv_istisna))}${ikili(tl(T.gv), tl(T.dv))}${ikili(tl(T.kesinti), tl(T.advance))}${ikili(tl(T.net + T.kesinti), tl(T.net - T.advance))}<td></td></tr></tfoot></table></div>`;
}

// Dikey kâğıt: her kişi ayrı kutuda
function bordroKutulu(b, firma) {
  const h = (ad, v, cls = '') => `<div class="${cls}"><span>${ad}</span><b>${v}</b></div>`;
  return `<div class="paper cikti">${bordroBaslik(b, firma, 'ÜCRET BORDROSU')}${b.lines.map((l, i) => { const s = l.sayim; return `<div class="b-kutu tek-parca"><div class="b-kutu-ust"><b>${i + 1}. ${esc(l.name)}</b><span>T.C. ${esc(l.tc_no || '–')}</span><span>Giriş ${fd(l.start_date)}${l.end_date ? ` · Çıkış ${fd(l.end_date)}` : ''}</span><span>Kanun ${kanunNo(l)}</span><span class="b-kutu-imza">İmza</span></div>
    <div class="b-gunler">${[['Çalışma', s.calisma], ['Hafta tatili', s.hafta_tatili], ['Bayram', s.genel_tatil], ['Yıllık izin', s.yillik], ['Ücretli izin', s.ucretli], ['Ücretsiz izin', s.ucretsiz], ['Rapor', s.rapor], ['Devamsız', s.devamsiz], ['Ücret günü', s.ucret_gunu], ['Prim günü', saatYaz(l.days)]].map(([a, v]) => h(a, v)).join('')}</div>
    <div class="b-tutarlar">${h('Aylık brüt', tl(l.monthly_gross))}${h('Hak edilen', tl(l.base))}${h('Fazla mesai', tl(mesaiToplam(l)))}${h('Ek ödeme', tl(l.extra))}${h('Yardımlar', tl(yardimToplam(l)))}${h('Brüt toplam', tl(l.brut), 'koyu')}
      ${h('SGK matrahı', tl(l.sgk_base))}${h('SGK işçi payı', tl(l.sgk_isci))}${h('İşsizlik payı', tl(l.issizlik_isci))}${h('Önceki matrah', tl(l.kum_matrah - l.gv_matrah))}${h('Vergi matrahı', tl(l.gv_matrah))}${h('GV istisnası', tl(l.gv_istisna))}
      ${h('Gelir vergisi', tl(l.gv))}${h('Damga vergisi', tl(l.dv))}${h('Kesintiler', tl(l.kesinti || 0))}${h('Avans', tl(l.advance))}${h('SGK teşviki', tl(l.tesvik))}${h('Ödenecek net', tl(l.net - l.advance), 'koyu')}</div></div>`; }).join('')}</div>`;
}

// Grup icmali ve tahakkuk
function icmalHtml(b, firma, tek) {
  const gruplar = [['Normal çalışan', (l) => l.kart.calisan !== 'emekli'], ['Emekli çalışan', (l) => l.kart.calisan === 'emekli']].map(([ad, f]) => [ad, b.lines.filter(f)]).filter(([, l]) => l.length);
  const S = (list, f) => list.reduce((s, l) => s + f(l), 0);
  const kal = [['Kişi', kisiSayisi, 1], ['Prim günü', (l) => saatYaz(S(l, (x) => x.days)), 1], ['Hak edilen ücret', (x) => x.base], ['Fazla mesai', mesaiToplam], ['Ek ödeme', (x) => x.extra], ['Yardımlar', yardimToplam], ['Brüt toplam', (x) => x.brut], ['SGK matrahı', (x) => x.sgk_base], ['Vergi matrahı', (x) => x.gv_matrah],
    ['SGK işçi payı', (x) => x.sgk_isci], ['İşsizlik işçi payı', (x) => x.issizlik_isci], ['Gelir vergisi istisnası', (x) => x.gv_istisna], ['Damga vergisi istisnası', (x) => x.dv_istisna], ['Kesilen gelir vergisi', (x) => x.gv], ['Kesilen damga vergisi', (x) => x.dv], ['Kesintiler', (x) => x.kesinti || 0], ['Ödenecek net (avans düşülmüş)', (x) => x.net - x.advance],
    ['SGK işveren payı', (x) => x.sgk_isveren], ['İşsizlik işveren payı', (x) => x.issizlik_isveren], ['SGK işveren teşviki', (x) => x.tesvik]];
  const sutun = [...gruplar.map(([, l]) => l), ...(gruplar.length > 1 ? [b.lines] : [])];
  const deger = ([, f, ozel], l) => (ozel ? f(l) : tl(S(l, f)));
  const N = b.lines.filter((l) => l.kart.calisan !== 'emekli'), E = b.lines.filter((l) => l.kart.calisan === 'emekli'), hepsi = b.lines;
  const prim = (l) => S(l, (x) => x.sgk_isci + x.sgk_isveren);
  const sol = [['Hak edilen ücretler', S(hepsi, (x) => x.base)], ['Fazla mesai ve bayram çalışması', S(hepsi, mesaiToplam)], ['Ek ödemeler', S(hepsi, (x) => x.extra)], ['Yardımlar', S(hepsi, yardimToplam)], ['SGK işveren payı', S(hepsi, (x) => x.sgk_isveren)], ['İşsizlik işveren payı', S(hepsi, (x) => x.issizlik_isveren)]];
  const sag = [['Ödenecek net ücretler', S(hepsi, (x) => x.net - x.advance)], ['Önceden verilen avanslar', S(hepsi, (x) => x.advance)], ['SGK primi', prim(N)], ['Emekli çalışan primi (SGDP)', prim(E)], ['İşsizlik sigortası primi', S(hepsi, (x) => x.issizlik_isci + x.issizlik_isveren)], ['Gelir vergisi', S(hepsi, (x) => x.gv)], ['Damga vergisi', S(hepsi, (x) => x.dv)], ['Kesintiler (BES, icra, sendika ve diğer)', S(hepsi, (x) => x.kesinti || 0)], ['Kartla verilen yemek ve yol', S(hepsi, (x) => x.detay.ayni || 0)]];
  const kutu = (ad, list) => `<table class="b-tah"><thead><tr><th>${ad}</th><th class="num">Tutar</th></tr></thead><tbody>${list.filter(([, t], i) => t || i < 1).map(([a, t]) => `<tr><td>${a}</td><td class="num">${tl(t)}</td></tr>`).join('')}</tbody><tfoot><tr><td>Toplam</td><td class="num">${tl(list.reduce((s, [, t]) => s + t, 0))}</td></tr></tfoot></table>`;
  const T = b.totals;
  return `<div class="paper cikti">${tek ? bordroBaslik(b, firma, 'BORDRO İCMALİ') : ''}<div class="${tek ? '' : 'b-yan tek-parca'}"><div class="tek-parca"><h3>Grup icmali</h3><table class="b-icmal"><thead><tr><th>Kalem</th>${[...gruplar.map(([ad]) => ad), ...(gruplar.length > 1 ? ['Toplam'] : [])].map((x) => `<th class="num">${x}</th>`).join('')}</tr></thead>
      <tbody>${kal.map((k) => `<tr class="${['Brüt toplam', 'Ödenecek net (avans düşülmüş)'].includes(k[0]) ? 'koyu' : ''}"><td>${k[0]}</td>${sutun.map((l) => `<td class="num">${deger(k, l)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="tek-parca"><h3>Tahakkuk</h3><div class="b-iki">${kutu('İşverenin gideri', sol)}${kutu('Ödenecekler', sag)}</div>
      <div class="b-ozet"><div><span>Ödenecek SGK ve işsizlik primi (teşvik düşülmüş)</span><b>${tl(T.sgk_odenecek, true)}</b></div><div><span>Ödenecek gelir ve damga vergisi</span><b>${tl(T.vergi_odenecek, true)}</b></div><div><span>İşverene toplam maliyet (teşvik düşülmüş)</span><b>${tl(T.isveren_maliyet, true)}</b></div></div></div></div></div>`;
}

function cetvelHtml(b, firma) {
  const son = b.lines[0].cetvel.length;
  return `<div class="paper cikti">${bordroBaslik(b, firma, 'PUANTAJ CETVELİ')}<table class="b-cetvel"><thead><tr><th>Personel</th>${Array.from({ length: son }, (_, i) => `<th>${i + 1}<br><span>${GUN_KISA[gunHafta(b.period, i + 1)]}</span></th>`).join('')}${PUANTAJ_SUTUN.map(([, k]) => `<th>${k}</th>`).join('')}<th>Prim</th><th class="b-imza">İmza</th></tr></thead>
    <tbody>${b.lines.map((l) => { const s = cetvelSay(l.cetvel); return `<tr><td class="b-ad">${esc(l.name)}</td>${[...l.cetvel].map((k) => `<td class="g-${kodSinif(k)}">${k === '-' ? '' : k}</td>`).join('')}${PUANTAJ_SUTUN.map(([k]) => `<td>${s[k] || ''}</td>`).join('')}<td><b>${saatYaz(l.days)}</b></td><td></td></tr>`; }).join('')}</tbody></table>
    <p class="b-aciklama">${Object.entries(b.kodlar).filter(([k]) => k !== '-').map(([k, ad]) => `<b>${k}</b> ${esc(ad)}`).join(' &nbsp; ')}</p></div>`;
}

// ------------------------------------------------------------ Ücret pusulası
const logoYeri = (firma) => (firma.firma_logo ? `<img src="${esc(firma.firma_logo)}" alt="Firma logosu">` : '<span class="p-logosuz">Firma logosu<br><small>Ayarlar ekranından eklenir</small></span>');
const pusulaMetni = (b) => `${periodName(b.period)} ayına ait ücret hesap pusulasının bir örneğini aldım.`;
function pusulaKalemleri(b, l) {
  const D = l.detay, G = l.girdi, saat = l.monthly_gross / 225, ekler = G.ekler?.length ? G.ekler : l.extra ? [{ ad: l.extra_note || 'Ek ödeme', tutar: l.extra }] : [], eksikSaat = D.eksik_saat_tutar || 0;
  const mesai = [['Fazla mesai, %50 zamlı', G.fm50, 1.5], ['Fazla süreli çalışma, %25 zamlı', G.fm25, 1.25], ['Fazla mesai, %100 zamlı', G.fm100, 2]].filter(([, s]) => s).map(([ad, s, k]) => [ad, `${saatYaz(s)} saat`, Math.round(saat * s * k)]);
  if (mesai.length) mesai[0][2] += D.fazla_mesai - mesai.reduce((s, x) => s + x[2], 0); // kuruş yuvarlaması
  if (D.tatil) mesai.push(['Bayram ve tatil çalışması', `${saatYaz(G.tatil_gun)} gün`, D.tatil]);
  const gun = `${saatYaz(D.yardim_gun)} gün`;
  const kazanc = [['Aylık ücretten hak edilen', D.kismi?.saat ? `${saatYaz(D.kismi.saat)} saat` : `${saatYaz(D.ucret_gun ?? l.days)} gün`, l.base + eksikSaat], ...(eksikSaat ? [['Eksik çalışma saati', `${saatYaz(G.eksik_saat)} saat`, -eksikSaat]] : []), ...mesai, ...ekler.filter((x) => x.tutar).map((x) => [esc(x.ad), '', x.tutar]), ...[['Yemek yardımı', `${gun}${D.yemek_ayni ? ', kart' : ''}`, D.yemek], ['Yol yardımı', `${gun}${D.yol_ayni ? ', kart' : ''}`, D.yol], ['Çocuk yardımı', '', D.cocuk], ['Aile yardımı', '', D.aile]].filter((x) => x[2])];
  const diger = G.kesintiler?.length && G.kesintiler.reduce((s, x) => s + x.tutar, 0) === D.diger ? G.kesintiler.filter((x) => x.tutar).map((x) => [esc(x.ad), x.tutar]) : [[esc(G.diger_not || 'Diğer kesinti'), D.diger]];
  const yasal = [[`SGK işçi payı (%${ondalik(D.oran_sgk_isci ?? 14)})`, l.sgk_isci], [`İşsizlik sigortası (%${ondalik(D.oran_issizlik_isci ?? 1) || 0})`, l.issizlik_isci], ['Gelir vergisi', l.gv], ['Damga vergisi', l.dv]];
  const ozel = [['BES', D.bes], ['Sendika aidatı', D.sendika], ...(l.dosyalar?.length ? l.dosyalar.map((f) => [`${DOSYA_TUR[f.tur]}${dosyaAdi(f) ? ` (${esc(dosyaAdi(f))})` : ''}`, f.tutar]) : [['Nafaka', D.nafaka], ['İcra', D.icra]]), ...diger, ['Kartla verilen yemek ve yol', D.ayni], ['Alınan avans', l.advance]].filter((x) => x[1]);
  // Ay matrahının vergi dilimlerine dağılımı
  const once = l.kum_matrah - l.gv_matrah, dilim = [];
  let alt = 0;
  for (const [ust, oran] of b.params.dilimler) { const t = Math.max(0, Math.min(l.kum_matrah, ust ?? Infinity) - Math.max(once, alt)); if (t > 0) dilim.push([oran, t, Math.round(t * oran / 100)]); alt = ust ?? Infinity; }
  return { kazanc, yasal, ozel, dilim, kesinti: [...yasal, ...ozel].reduce((s, x) => s + x[1], 0) };
}

function pusulaHtml(b, l, firma) {
  const P = pusulaKalemleri(b, l), K = l.kart, s = l.sayim, G = l.girdi, bilgi = (list) => `<dl>${list.filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
  const kutu = (ad, ic, cls = '') => `<section class="p-kutu ${cls}"><h4>${ad}</h4>${ic}</section>`;
  const sat = (list) => list.map((r) => `<tr>${r.map((v, i) => `<td class="${i ? 'num' : ''}">${v}</td>`).join('')}</tr>`).join('');
  const gunler = [['Çalışma', s.calisma], ['Hafta tatili', s.hafta_tatili], ['Bayram, resmî tatil', s.genel_tatil], ['Yıllık izin', s.yillik], ['Ücretli izin', s.ucretli], ['Raporlu', s.rapor], ['Ücretsiz izin', s.ucretsiz], ['Devamsız', s.devamsiz]].filter(([, v], i) => v || i < 4);
  return `<div class="pusula tek-parca"><header class="p-ust"><div class="p-logo">${logoYeri(firma)}</div><div class="p-firma"><b>${esc(firma.firma_unvan || '')}</b><br>${esc(firma.firma_adres || '')} ${esc([firma.firma_ilce, firma.firma_il].filter(Boolean).join(' / '))}
        <br>${firma.firma_vkn ? `Vergi dairesi / no: ${esc(firma.firma_vergi_dairesi || '')} ${esc(firma.firma_vkn)}` : ''}${isyeriSatiri(b, b.isyerleri.find((w) => w.id === l.workplace_id))}${firma.firma_web || firma.firma_sicil ? `<br>${[esc(firma.firma_web || ''), firma.firma_sicil ? 'Ticaret sicil: ' + esc(firma.firma_sicil) : ''].filter(Boolean).join(' · ')}` : ''}</div>
      <div class="p-baslik"><h2>Ücret hesap pusulası</h2><span>${periodName(b.period)}</span>${b.status === 'taslak' ? '<br><b class="b-taslak">TASLAK</b>' : ''}</div></header>
    <div class="p-izgara">
      ${kutu('Çalışan', bilgi([['Adı', `<b>${esc(l.ad)}</b>`], ['Soyadı', `<b>${esc(l.soyad)}</b>`], ['T.C. kimlik no', esc(l.tc_no || '')], ['Sicil no', esc(K.sicil_no || '')], ['Görevi', esc(l.title || '')], ['Bölümü', esc(K.departman || '')], ['Meslek kodu', esc(K.meslek_kodu || '')], ['İşe giriş', fd(l.start_date)], ['İşten çıkış', fd(l.end_date)]]))}
      ${kutu('Ücret ve ödeme', bilgi([['Aylık brüt ücret', tl(l.monthly_gross)], ...(l.detay.hak_ucret ? [['Anlaşılan aylık net', tl(l.wage)]] : []), ['Günlük brüt ücret', tl(Math.round((l.detay.hak_ucret || l.monthly_gross) / 30))], ['Ücret türü', `Aylık, ${l.wage_type === 'net' ? 'net' : 'brüt'}`], ['SGK durumu', K.calisan === 'emekli' ? 'Emekli çalışan' : 'Normal'], ['Kanun no', kanunNo(l)], ['Engellilik', l.disability ? `${l.disability}. derece` : ''], ['Banka', esc(K.banka || '')], ['IBAN', esc(l.iban || '')]]))}
      ${kutu('Günler', `<table><thead><tr><th></th><th class="num">Gün</th><th class="num">Saat</th></tr></thead><tbody>${sat(gunler.map(([a, v]) => [a, v || 0, saatYaz((v || 0) * 7.5)]))}</tbody><tfoot><tr><td>SGK prim günü</td><td class="num">${saatYaz(l.days)}</td><td class="num">${saatYaz(l.days * 7.5)}</td></tr></tfoot></table>${G.eksik_gun ? `<p>Eksik gün ${saatYaz(G.eksik_gun)}: ${esc(EKSIK_GUN[G.eksik_neden] || '')}</p>` : ''}`)}
      ${kutu('Vergi ve prim hesabı', `<table><tbody>${sat([['SGK matrahı', tl(l.sgk_base)], ['Önceki aylardan vergi matrahı', tl(l.kum_matrah - l.gv_matrah)], ...(l.engelli_indirim ? [['Engellilik indirimi', tl(l.engelli_indirim)]] : []), ['Bu ayın vergi matrahı', tl(l.gv_matrah)], ['Hesaplanan gelir vergisi', tl(l.gv_hesap)], ['Asgari ücret vergi istisnası', tl(l.gv_istisna)], ['Asgari ücret damga istisnası', tl(l.dv_istisna)]])}</tbody></table>
        <table class="p-dilim"><thead><tr><th>Vergi dilimi</th><th class="num">Matrah</th><th class="num">Vergi</th></tr></thead><tbody>${sat(P.dilim.map(([o, t, v]) => [`%${ondalik(o)}`, tl(t), tl(v)]))}</tbody></table>`)}
      ${kutu('Kazançlar', `<table><tbody>${sat(P.kazanc.map(([a, n, t]) => [a, n, tl(t)]))}</tbody><tfoot><tr><td>Brüt toplam</td><td></td><td class="num">${tl(l.brut)}</td></tr></tfoot></table>`)}
      ${kutu('Kesintiler', `<table><tbody>${sat([...P.yasal, ...P.ozel].map(([a, t]) => [a, tl(t)]))}</tbody><tfoot><tr><td>Kesinti toplamı</td><td class="num">${tl(P.kesinti)}</td></tr></tfoot></table>`)}
    </div>
    <div class="p-net"><span>Ödenecek net tutar</span><b>${tl(l.net - l.advance, true)}</b></div>
    <footer class="p-alt"><div>İşveren payları: SGK ${tl(l.sgk_isveren)}, işsizlik ${tl(l.issizlik_isveren)}, teşvik −${tl(l.tesvik)}. İşverene toplam maliyet ${tl(l.isveren_maliyet)}.</div><div class="p-imzalar"><div>İşveren<i></i></div><div>${pusulaMetni(b)}<br><b>${esc(l.name)}</b><i></i></div></div></footer></div>`;
}

// Yarım sayfalık pusula
function pusulaKisa(b, l, firma) {
  const P = pusulaKalemleri(b, l), s = l.sayim, sat = (list) => list.map(([a, t]) => `<tr><td>${a}</td><td class="num">${tl(t)}</td></tr>`).join('');
  return `<div class="pusula kisa tek-parca"><header class="p-ust"><div class="p-logo">${logoYeri(firma)}</div><div class="p-firma"><b>${esc(firma.firma_unvan || '')}</b><br>${esc(firma.firma_adres || '')}${isyeriSatiri(b, b.isyerleri.find((w) => w.id === l.workplace_id))}</div><div class="p-baslik"><h2>Ücret pusulası</h2><span>${periodName(b.period)}</span>${b.status === 'taslak' ? '<br><b class="b-taslak">TASLAK</b>' : ''}</div></header>
    <p class="p-kim"><b>${esc(l.name)}</b> · T.C. ${esc(l.tc_no || '–')}${l.title ? ' · ' + esc(l.title) : ''} · Giriş ${fd(l.start_date)} · Aylık brüt ${tl(l.monthly_gross)}</p>
    <p class="p-kim">Çalışma ${s.calisma} · Hafta tatili ${s.hafta_tatili} · Bayram ${s.genel_tatil} · İzin ${s.yillik + s.ucretli} · Rapor ${s.rapor} · Ücretsiz ve devamsız ${s.ucretsiz + s.devamsiz} · <b>Prim günü ${saatYaz(l.days)}</b></p>
    <div class="p-izgara"><section class="p-kutu"><h4>Kazançlar</h4><table><tbody>${sat(P.kazanc.map(([a, n, t]) => [n ? `${a} (${n})` : a, t]))}</tbody><tfoot><tr><td>Brüt toplam</td><td class="num">${tl(l.brut)}</td></tr></tfoot></table></section>
      <section class="p-kutu"><h4>Kesintiler</h4><table><tbody>${sat([...P.yasal, ...P.ozel])}</tbody><tfoot><tr><td>Kesinti toplamı</td><td class="num">${tl(P.kesinti)}</td></tr></tfoot></table></section></div>
    <p class="p-kim">SGK matrahı ${tl(l.sgk_base)} · Vergi matrahı ${tl(l.gv_matrah)} · Yıl içi toplam matrah ${tl(l.kum_matrah)} · Vergi istisnası ${tl(l.gv_istisna)}</p>
    <div class="p-net"><span>Ödenecek net tutar</span><b>${tl(l.net - l.advance, true)}</b></div><footer class="p-alt"><div class="p-imzalar"><div>${pusulaMetni(b)}</div><div><b>${esc(l.name)}</b><i></i></div></div></footer></div>`;
}
