/* Ganeca - Sales Dashboard (Shopee dan non-Shopee) */
(function () {
  "use strict";

  const DATA_URL = "data/ganeca.enc.json";
  const KUNCI_SIMPAN = "ganeca-kunci-v1";
  const PILIHAN_SIMPAN = "ganeca-pilihan-v1";
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const mqGerak = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  const GERAK = () => !mqGerak.matches;
  const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));

  // ------------------------------------------------------------------ format
  const fmtAngka = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
  const fmtDes = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
  const fmtPct = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus",
    "September", "Oktober", "November", "Desember"];
  const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

  function rp(x) { return (x < 0 ? "-Rp" : "Rp") + fmtAngka.format(Math.abs(Math.round(x))); }
  function rpRingkas(x) {
    const a = Math.abs(x), t = x < 0 ? "-" : "";
    if (a >= 1e9) return t + "Rp" + fmtDes.format(a / 1e9) + " miliar";
    if (a >= 1e6) return t + "Rp" + fmtDes.format(a / 1e6) + " juta";
    if (a >= 1e3) return t + "Rp" + fmtAngka.format(a / 1e3) + " ribu";
    return rp(x);
  }
  function pct(x) { return fmtPct.format(x * 100) + "%"; }
  function durasi(hari) {
    const menit = Math.round(Math.abs(hari) * 1440);
    if (menit < 60) return menit + " menit";
    const j = Math.floor(menit / 60), m = menit % 60;
    if (menit < 1440) return j + " jam" + (m ? " " + m + " menit" : "");
    const h = Math.floor(menit / 1440), jj = Math.floor((menit % 1440) / 60);
    return h + " hari" + (jj ? " " + jj + " jam" : "");
  }
  function durasiSumbu(hari) {
    if (hari < 1 / 24) return Math.round(hari * 1440) + " menit";
    if (hari < 1) return fmtDes.format(Math.round(hari * 24 * 10) / 10) + " jam";
    return fmtDes.format(Math.round(hari * 10) / 10) + " hari";
  }
  const FORMAT = {
    rp: { teks: rp, sumbu: rpRingkas },
    pcs: { teks: (x) => fmtDes.format(x) + " pcs", sumbu: (x) => fmtDes.format(x) },
    pct: { teks: pct, sumbu: (x) => fmtAngka.format(x * 100) + "%" },
    durasi: { teks: durasi, sumbu: durasiSumbu },
  };

  // tanggal: nilai serial Excel (waktu WIB) -> Date yang field UTC-nya = jam dinding WIB
  const keTanggal = (s) => new Date(Math.round((s - 25569) * 86400000));
  const keSerial = (y, m, d) => Date.UTC(y, m, d) / 86400000 + 25569;
  function tglTeks(s) { const d = keTanggal(s); return d.getUTCDate() + " " + BULAN[d.getUTCMonth()] + " " + d.getUTCFullYear(); }
  function isoTgl(s) { return keTanggal(s).toISOString().slice(0, 10); }
  function dibuatTeks(t) {
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(t || "");
    return m ? `${+m[3]} ${BULAN[+m[2] - 1]} ${m[1]}, pukul ${m[4]}.${m[5]} WIB` : t;
  }
  function hariIniWIB() { const d = new Date(Date.now() + 7 * 3600000); return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()]; }

  // ------------------------------------------------------------------ status
  // PESANAN: Shopee, NON: non-Shopee yang sudah lunas, BELUM: non-Shopee belum lunas (tampil terpisah)
  // Kapan penjualan non-Shopee dihitung (DASAR_NON):
  //   "kirim": saat barang dikirim, konsinyasi saat dibayar penerima titipan (pengakuan pendapatan SAK EMKM)
  //   "lunas": pada Tanggal Lunas; "kas": tiap pembayaran pada tanggalnya, termasuk DP (basis kas)
  // DASAR: yang benar-benar dipakai (turun ke "lunas" kalau datanya tidak lengkap).
  const DASAR_NON = "kirim";
  let DATA = null, PESANAN = [], NON = [], BELUM = [], SEMUA = [], PRODUK = [], ADA_NON = false, SUDAH_DIBUAT = false;
  let KAS_NON = [], DASAR = "lunas", LABA = [];
  const pilihan = muatPilihan();
  const grafik = {};
  const SUMBER = [["semua", "Semua"], ["shopee", "Shopee"], ["non", "Non-Shopee"]];
  /** Sumber yang berlaku: tanpa data non-Shopee, selalu Shopee. */
  const sumber = () => (ADA_NON && SUMBER.some(([k]) => k === pilihan.sumber) ? pilihan.sumber : (ADA_NON ? "semua" : "shopee"));

  function muatPilihan() {
    const dasar = { periode: "semua", tanpaRetur: false, stat: {}, ukuran: "pcs", sku: null, sumber: "semua", ukuranSaluran: "pa" };
    try { return Object.assign(dasar, JSON.parse(localStorage.getItem(PILIHAN_SIMPAN) || "{}")); }
    catch (e) { return dasar; }
  }
  function simpanPilihan() { try { localStorage.setItem(PILIHAN_SIMPAN, JSON.stringify(pilihan)); } catch (e) { /* abaikan */ } }

  // ------------------------------------------------------------------ gerak
  /** Angka berjalan dari nilai sebelumnya ke nilai baru. */
  function hitungNaik(el, nilai, fmt) {
    el._fmt = fmt; el._target = nilai;
    const dari = typeof el._nilai === "number" && isFinite(el._nilai) ? el._nilai : 0;
    el._nilai = nilai;
    cancelAnimationFrame(el._raf);
    if (!GERAK() || typeof nilai !== "number" || !isFinite(nilai) || dari === nilai) {
      el.textContent = fmt(nilai); return;
    }
    const t0 = performance.now(), lama = 700;
    const langkah = (t) => {
      const p = Math.min(1, (t - t0) / lama), e = 1 - Math.pow(1 - p, 4);
      el.textContent = fmt(p < 1 ? dari + (nilai - dari) * e : nilai);
      if (p < 1) el._raf = requestAnimationFrame(langkah);
    };
    el._raf = requestAnimationFrame(langkah);
  }

  const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
  /** Lebar batang baru; batang tumbuh dari lebar lamanya lewat transform (tanpa menganimasikan width). */
  function aturLebar(bar, persen, tunda) {
    const lama = bar.getBoundingClientRect().width;
    bar.style.width = persen + "%";
    if (!GERAK() || !bar.animate) return;
    const baru = bar.getBoundingClientRect().width;
    if (!baru || Math.abs(baru - lama) < 1) return;
    bar.animate([{ transform: `scaleX(${lama / baru})` }, { transform: "scaleX(1)" }],
      { duration: 500, delay: tunda || 0, easing: EASE, fill: "backwards" });
  }

  /** Tombol pilihan yang aktif digulir ke dalam pandangan kalau barisnya lebih lebar dari layar. */
  function pasangIndikator(wadah) {
    if (!wadah || wadah.scrollWidth <= wadah.clientWidth) return;
    const aktif = wadah.querySelector('button[aria-checked="true"]');
    if (!aktif) return;
    const kiri = aktif.offsetLeft, kanan = kiri + aktif.offsetWidth;
    if (kiri < wadah.scrollLeft || kanan > wadah.scrollLeft + wadah.clientWidth) {
      wadah.scrollTo({ left: Math.max(0, kiri - 24), behavior: GERAK() ? "smooth" : "auto" });
    }
  }

  // ------------------------------------------------------------------ data
  function siapkan(data) {
    const ix = Object.fromEntries(data.kolom.map((k, i) => [k, i]));
    // Shopee dihitung pada waktu pengiriman (pengakuan pendapatan SAK EMKM, sama dengan pembukuan);
    // "sel" = Waktu Selesai (dana lepas), hanya untuk selisih waktu
    PESANAN = data.pesanan.map((a) => ({
      no: a[ix.no], sel: a[ix.p], p: typeof a[ix.o] === "number" ? a[ix.o] : a[ix.p], m: a[ix.m], o: a[ix.o],
      i: a[ix.i], j: a[ix.j], q: a[ix.q], r: a[ix.r], s: a[ix.s], v: a[ix.v], w: a[ix.w], pa: a[ix.pa], av: a[ix.av],
      ax: a[ix.ax], ay: a[ix.ay], bk: a[ix.bk], retur: !!a[ix.retur], t: null, u: null,
      src: "s", k: "s" + a[ix.no], saluran: "Shopee",
    }));
    // sudah dikirim, dana belum lepas: Penghasilan Akhir perkiraan Shopee; rincian biaya belum ada
    const est = data.perkiraan, ex = est ? Object.fromEntries(est.kolom.map((k, i) => [k, i])) : null;
    if (est) {
      for (const a of est.pesanan) {
        PESANAN.push({ no: a[ex.no], sel: null, p: a[ex.o], m: a[ex.m], o: a[ex.o], i: a[ex.i], j: a[ex.j],
          q: a[ex.q], r: a[ex.r], s: null, v: a[ex.v], w: a[ex.w], pa: a[ex.pa], av: null, ax: null, ay: null, bk: null,
          retur: !!a[ex.retur], t: null, u: null, src: "s", k: "e" + a[ex.no], saluran: "Shopee", est: true });
      }
    }
    PESANAN = PESANAN.filter((x) => typeof x.p === "number");
    // Selisih antar waktu: dihitung ulang menurut urutan waktu yang sebenarnya
    const urutM = PESANAN.filter((x) => typeof x.m === "number").sort((a, b) => a.m - b.m);
    for (let k = 1; k < urutM.length; k++) urutM[k].t = urutM[k].m - urutM[k - 1].m;
    const urutO = PESANAN.filter((x) => typeof x.o === "number").sort((a, b) => a.o - b.o);
    for (let k = 1; k < urutO.length; k++) urutO[k].u = urutO[k].o - urutO[k - 1].o;
    const px = Object.fromEntries(data.kolom_produk.map((k, i) => [k, i]));
    PRODUK = data.produk.map((a) => ({ k: "s" + a[px.no], no: a[px.no], sku: a[px.sku], varian: a[px.var], beli: a[px.beli],
      kembali: a[px.kembali], sub: a[px.sub] }));
    if (est) {
      const fx = Object.fromEntries(est.kolom_produk.map((k, i) => [k, i]));
      for (const a of est.produk) {
        PRODUK.push({ k: "e" + a[fx.no], no: a[fx.no], sku: a[fx.sku], varian: a[fx.var], beli: a[fx.beli],
          kembali: a[fx.kembali], sub: a[fx.sub] });
      }
    }
    siapkanLaba(data.laba);
    // penjualan non-Shopee: penghasilan = PENGHASILAN AKHIR (Basis Kas); tanggal menurut DASAR
    NON = []; BELUM = [];
    const ns = data.non_shopee;
    DASAR = "lunas";
    if (ns && Array.isArray(ns.pesanan)) {
      const nx = Object.fromEntries(ns.kolom.map((k, i) => [k, i]));
      if (DASAR_NON === "kirim" && nx.kirim !== undefined && nx.o !== undefined) DASAR = "kirim";
      if (DASAR_NON === "kas" && Array.isArray(ns.bayar) && Array.isArray(ns.kolom_bayar)) DASAR = "kas";
      for (const a of ns.pesanan) {
        const o = { src: "n", k: "n" + a[nx.no], no: a[nx.no], p: null, lunas: a[nx.p], bayar1: a[nx.bayar1],
          saluran: a[nx.saluran] || "Lainnya", cara: a[nx.cara], v: a[nx.v], w: a[nx.w], pa: a[nx.pa],
          selisih: a[nx.selisih], status: a[nx.status], retur: !!a[nx.retur], piutang: 0 };
        const belumLunas = o.status === "Belum Lunas";
        if (DASAR === "kirim") {
          o.kirim = a[nx.kirim]; o.konsinyasi = /consign|konsinyasi/i.test(o.cara || "");
          // konsinyasi: barang masih milik Eca sampai penerima titipan membayar
          const t = o.konsinyasi ? (belumLunas ? null : o.lunas) : o.kirim;
          if (typeof t !== "number") { BELUM.push(o); continue; }
          o.p = t;
          // sudah dikirim tetapi belum lunas: dihitung penuh sebesar tagihan, sisanya piutang
          const tagihan = a[nx.o];
          if (belumLunas && typeof tagihan === "number") { o.piutang = Math.max(0, tagihan - (o.pa || 0)); o.pa = tagihan; }
          NON.push(o);
        } else if (typeof o.lunas === "number" && !belumLunas) { o.p = o.lunas; NON.push(o); }
        else BELUM.push(o);
      }
      const qx = Object.fromEntries(ns.kolom_produk.map((k, i) => [k, i]));
      for (const a of ns.produk) {
        PRODUK.push({ k: "n" + a[qx.no], no: a[qx.no], sku: a[qx.sku], varian: a[qx.var], beli: a[qx.beli],
          kembali: a[qx.kembali], sub: a[qx.sub] });
      }
    }
    ADA_NON = NON.length + BELUM.length > 0;
    SEMUA = PESANAN.concat(NON);
    siapkanKas(ns);
  }

  /** Penghasilan Akhir non-Shopee per tanggal. Basis kas: tiap pembayaran pada tanggalnya (DP pesanan belum lunas
   *  ikut), sisanya (misalnya ongkir yang dibayar Eca) pada Tanggal Lunas. Dasar lain: seluruhnya pada tanggal pesanan. */
  function siapkanKas(ns) {
    KAS_NON = [];
    const per = new Map();
    if (DASAR === "kas") {
      const bx = Object.fromEntries(ns.kolom_bayar.map((k, i) => [k, i]));
      for (const a of ns.bayar) {
        const t = a[bx.t], v = a[bx.nominal];
        if (typeof t !== "number" || typeof v !== "number") continue;
        if (!per.has(a[bx.no])) per.set(a[bx.no], []);
        per.get(a[bx.no]).push({ t, v });
      }
    }
    const tambah = (o, belum, t, pa) => KAS_NON.push({ src: "n", k: o.k, no: o.no, saluran: o.saluran, retur: o.retur, belum, t, pa });
    for (const o of NON.concat(DASAR === "kas" ? BELUM : [])) {
      if (typeof o.pa !== "number") continue;
      const belum = !NON.includes(o), bayar = per.get(o.no) || [];
      let sisa = o.pa;
      for (const b of bayar) { tambah(o, belum, b.t, b.v); sisa -= b.v; }
      const tSisa = belum ? (bayar.length ? Math.max(...bayar.map((b) => b.t)) : null) : o.p;
      if (Math.abs(sisa) >= 0.005 && typeof tSisa === "number") tambah(o, belum, tSisa, sisa);
    }
  }

  /** Laba rugi bulanan dari file pembukuan (data.laba). */
  function siapkanLaba(laba) {
    LABA = [];
    if (!laba || !Array.isArray(laba.bulan)) return;
    const lx = Object.fromEntries(laba.kolom.map((k, i) => [k, i]));
    for (const a of laba.bulan) {
      const [y, m] = String(a[lx.bulan]).split("-").map(Number);
      if (!y || !m || typeof a[lx.laba_bersih] !== "number") continue;
      LABA.push({ y, m: m - 1, awal: keSerial(y, m - 1, 1), akhir: keSerial(y, m, 1), sementara: !!a[lx.sementara],
        ket: a[lx.ket] || "", pb: a[lx.penjualan_bersih], hpp: a[lx.hpp], lk: a[lx.laba_kotor], bu: a[lx.beban_usaha],
        lain: a[lx.lain], lb: a[lx.laba_bersih] });
    }
    LABA.sort((a, b) => a.awal - b.awal);
  }

  /** Penghasilan Akhir pada saringan sekarang: Shopee per pesanan (waktu kirim), non-Shopee per pembayaran. */
  function kas(baris) {
    const [a, b] = rentangPeriode();
    const hasil = baris.filter((x) => x.src === "s" && typeof x.pa === "number")
      .map((x) => ({ src: "s", saluran: x.saluran, belum: false, t: x.p, pa: x.pa }));
    if (sumber() === "shopee") return hasil;
    return hasil.concat(KAS_NON.filter((x) => x.t >= a && x.t < b && !(pilihan.tanpaRetur && x.retur)));
  }
  const jumlahPA = (uang, f) => uang.reduce((a, x) => a + (!f || f(x) ? x.pa : 0), 0);

  const cocokSumber = (x) => { const s = sumber(); return s === "semua" || (s === "shopee") === (x.src === "s"); };
  function namaPesanan(x) {
    if (x.src === "n") return `Pesanan non-Shopee ke-${x.no}`;
    if (x.est) return `Pesanan Shopee dikirim ${tglTeks(x.p)}, dana belum lepas`;
    return ADA_NON ? `Pesanan Shopee ke-${x.no}` : `Pesanan ke-${x.no}`;
  }

  function rentangPeriode() {
    const [y, m, d] = hariIniWIB();
    const besok = keSerial(y, m, d + 1);
    switch (pilihan.periode) {
      case "30h": return [keSerial(y, m, d - 29), besok, "30 hari terakhir"];
      case "bulan_ini": return [keSerial(y, m, 1), keSerial(y, m + 1, 1), BULAN[m] + " " + y];
      case "bulan_lalu": { const t = new Date(Date.UTC(y, m - 1, 1));
        return [keSerial(y, m - 1, 1), keSerial(y, m, 1), BULAN[t.getUTCMonth()] + " " + t.getUTCFullYear()]; }
      case "3bln": return [keSerial(y, m - 2, 1), keSerial(y, m + 1, 1), "3 bulan terakhir"];
      case "tahun_ini": return [keSerial(y, 0, 1), keSerial(y + 1, 0, 1), "Tahun " + y];
      case "rentang": {
        const a = $("dari").value, b = $("sampai").value;
        const pa = a ? a.split("-").map(Number) : null, pb = b ? b.split("-").map(Number) : null;
        const s0 = pa ? keSerial(pa[0], pa[1] - 1, pa[2]) : -Infinity;
        const s1 = pb ? keSerial(pb[0], pb[1] - 1, pb[2] + 1) : Infinity;
        return [s0, s1, (a ? tglTeks(s0) : "awal") + " – " + (b ? tglTeks(s1 - 1) : "akhir")];
      }
      default: return [-Infinity, Infinity, "Semua data"];
    }
  }

  function tersaring() {
    const [a, b] = rentangPeriode();
    return SEMUA.filter((x) => cocokSumber(x) && typeof x.p === "number" && x.p >= a && x.p < b && !(pilihan.tanpaRetur && x.retur));
  }

  function statistik(baris, kunci) {
    const isi = baris.filter((x) => typeof x[kunci] === "number" && isFinite(x[kunci]));
    if (!isi.length) return null;
    const urut = isi.map((x) => x[kunci]).sort((a, b) => a - b);
    let min = isi[0], maks = isi[0], total = 0;
    for (const x of isi) {
      if (x[kunci] < min[kunci]) min = x;
      if (x[kunci] > maks[kunci]) maks = x;
      total += x[kunci];
    }
    const n = urut.length, h = Math.floor(n / 2);
    const median = n % 2 ? urut[h] : (urut[h - 1] + urut[h]) / 2;
    return { n, min: min[kunci], minX: min, maks: maks[kunci], maksX: maks, median, rata: total / n, total, urut };
  }

  // ------------------------------------------------------------------ grafik
  function warna() {
    const cs = getComputedStyle(document.documentElement);
    const g = (v) => cs.getPropertyValue(v).trim();
    return { seri1: g("--seri-1"), seri2: g("--seri-2"), garis: g("--garis"), sumbu: g("--sumbu"),
      tinta: g("--tinta"), tinta2: g("--tinta-2"), redup: g("--tinta-redup"), permukaan: g("--permukaan"),
      grafik: g("--grafik"), lokasi1: g("--lokasi-1"), lokasi2: g("--lokasi-2"), heroTinta: g("--hero-tinta") || "#ffffff",
      heroA: g("--hero") || "#056839", netral: g("--netral") || "#dcdbd6" };
  }
  /** "#rrggbb" -> "rgba(r,g,b,a)" */
  function rgba(hex, a) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex).trim());
    return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : `rgba(255,255,255,${a})`;
  }

  function animasiBatang() {
    if (!GERAK()) return false;
    return {
      duration: 600, easing: "easeOutQuart",
      delay: (c) => (c.type === "data" && c.mode === "default" && !c.chart.$tiba ? Math.min(c.dataIndex * 20, 240) : 0),
      onComplete: (c) => { c.chart.$tiba = true; },
    };
  }

  /** Tooltip grafik: permukaan kartu, garis tipis, tanpa warna sendiri. */
  function gayaTooltip(W) {
    return { backgroundColor: W.permukaan, titleColor: W.tinta, bodyColor: W.tinta2, footerColor: W.tinta, borderColor: W.garis,
      borderWidth: 1, padding: { x: 12, y: 8 }, cornerRadius: 8, titleFont: { weight: "500" }, footerFont: { weight: "500" } };
  }
  const gayaTik = (W) => ({ color: W.redup, font: { size: 11 } });

  function grafikBatang(id, label, nilai, opsi) {
    const W = warna(), isi = opsi.warna || W.grafik;
    const options = {
      responsive: true, maintainAspectRatio: false, animation: animasiBatang(),
      plugins: { legend: { display: false }, tooltip: Object.assign(gayaTooltip(W), { displayColors: false, callbacks: opsi.tooltip }) },
      scales: {
        x: { grid: { display: false }, border: { color: W.sumbu }, ticks: Object.assign(gayaTik(W), {
          maxRotation: 0, autoSkip: true, autoSkipPadding: 8 }) },
        y: { beginAtZero: true, grid: { color: W.garis, lineWidth: 1 }, border: { display: false },
          ticks: Object.assign(gayaTik(W), { maxTicksLimit: 3, callback: opsi.sumbuY || ((v) => v) }) },
      },
    };
    const ch = grafik[id];
    if (ch) {
      ch.data.labels = label;
      Object.assign(ch.data.datasets[0], { data: nilai, backgroundColor: isi, hoverBackgroundColor: isi });
      ch.options = options;
      ch.update();
      return;
    }
    grafik[id] = new Chart($(id), {
      type: "bar",
      data: { labels: label, datasets: [{ data: nilai, backgroundColor: isi, hoverBackgroundColor: isi,
        borderRadius: 2, borderSkipped: "start", maxBarThickness: 20, categoryPercentage: 0.9, barPercentage: 0.88 }] },
      options,
    });
  }

  function hapusGrafik(id) { if (grafik[id]) { grafik[id].destroy(); delete grafik[id]; } }

  /** Batang per periode; dua seri (Shopee + non-Shopee) ditumpuk, dengan celah 2px di antaranya. */
  function grafikTren(id, label, seri, opsi) {
    const W = warna(), banyak = seri.length > 1;
    if (grafik[id] && grafik[id].data.datasets.length !== seri.length) hapusGrafik(id);
    const atas = (i) => banyak && seri[1].data[i] > 0;
    const datasets = seri.map((s, k) => ({
      label: s.nama, data: s.data, backgroundColor: s.warna, hoverBackgroundColor: s.warna,
      borderSkipped: "start", maxBarThickness: 28, categoryPercentage: 0.8, barPercentage: 0.9,
      borderRadius: k === 0 && banyak ? (c) => (atas(c.dataIndex) ? 0 : 4) : 4,
      borderWidth: k === 0 && banyak ? (c) => (atas(c.dataIndex) && seri[0].data[c.dataIndex] > 0 ? { top: 2 } : 0) : 0,
      borderColor: W.permukaan,
    }));
    const options = {
      responsive: true, maintainAspectRatio: false, animation: animasiBatang(),
      interaction: banyak ? { mode: "index", intersect: false } : { mode: "nearest", intersect: true },
      plugins: { legend: { display: false }, tooltip: Object.assign(gayaTooltip(W), {
        displayColors: banyak, boxWidth: 8, boxHeight: 8, boxPadding: 4,
        callbacks: {
          title: opsi.judul,
          label: (it) => (banyak ? it.dataset.label + ": " : "") + opsi.teks(it.raw),
          footer: banyak ? (it) => "Total: " + opsi.teks(it.reduce((a, x) => a + x.raw, 0)) : undefined,
        } }) },
      scales: {
        x: { stacked: banyak, grid: { display: false }, border: { color: W.sumbu }, ticks: Object.assign(gayaTik(W), {
          maxRotation: 0, autoSkip: true, autoSkipPadding: 8 }) },
        y: { stacked: banyak, beginAtZero: true, grid: { color: W.garis, lineWidth: 1 }, border: { display: false },
          ticks: Object.assign(gayaTik(W), { maxTicksLimit: 4, callback: opsi.sumbuY }) },
      },
    };
    const ch = grafik[id];
    if (ch) {
      ch.data.labels = label;
      datasets.forEach((d, k) => Object.assign(ch.data.datasets[k], d));
      ch.options = options;
      ch.update();
      return;
    }
    grafik[id] = new Chart($(id), { type: "bar", data: { labels: label, datasets }, options });
  }

  /** Legenda kecil "Shopee / Non-Shopee" di kartu, hanya saat dua sumber tampil bersama. */
  function legendaSumber(el, tampil) {
    const W = warna();
    el.hidden = !tampil;
    el.innerHTML = tampil ? `<span><i style="background:${W.seri1}"></i>Shopee</span><span><i style="background:${W.seri2}"></i>Non-Shopee</span>` : "";
  }

  /** Garis bidik vertikal + titik yang disorot di grafik kecil kartu utama (digambar di atas garis). */
  const pluginBidik = {
    id: "bidik",
    afterDatasetsDraw(chart) {
      const akt = chart.getActiveElements();
      if (!akt.length) return;
      const { x, y } = akt[0].element, area = chart.chartArea, c = chart.ctx, W = warna();
      c.save();
      c.strokeStyle = rgba(W.heroTinta, 0.6); c.lineWidth = 1; c.setLineDash([3, 3]);
      c.beginPath(); c.moveTo(Math.round(x) + 0.5, area.top); c.lineTo(Math.round(x) + 0.5, area.bottom); c.stroke();
      c.setLineDash([]);
      c.beginPath(); c.arc(x, y, 7, 0, Math.PI * 2); c.fillStyle = W.heroA; c.fill();
      c.beginPath(); c.arc(x, y, 5, 0, Math.PI * 2); c.fillStyle = W.heroTinta; c.fill();
      c.restore();
    },
  };

  /** Tooltip HTML untuk grafik kecil: tanggal, Penghasilan Akhir, dan (di "Semua") rincian per sumber. */
  function tipGarisMini(ctx) {
    const { chart, tooltip } = ctx, kotak = chart.canvas.parentNode;
    let tip = kotak.querySelector(".tip-garis");
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "tip-garis"; tip.setAttribute("aria-hidden", "true");
      kotak.appendChild(tip);
    }
    if (!tooltip.opacity || !tooltip.dataPoints || !tooltip.dataPoints.length) { tip.classList.remove("tampil"); return; }
    const k = tooltip.dataPoints[0].dataIndex, m = chart.$mini || {};
    const rinci = (m.rincian || []).map((r) => `<span class="baris"><i style="background:${r.warna}"></i>${esc(r.nama)}<b>${rp(r.data[k] || 0)}</b></span>`).join("");
    tip.innerHTML = `<span class="tgl">${esc((m.judul || [])[k] || "")}</span><span class="jumlah">${rp(m.nilai[k] || 0)}</span>${rinci}`;
    tip.classList.add("tampil");
    // di atas titik; pindah ke bawah kalau tidak muat di dalam kartu; tetap di dalam lebar kartu
    const el = tooltip.dataPoints[0].element, lebar = kotak.clientWidth, w = tip.offsetWidth, h = tip.offsetHeight;
    const kiri = Math.max(6, Math.min(lebar - w - 6, el.x - w / 2));
    let atas = el.y - h - 14;
    if (kotak.offsetTop + atas < 6) atas = el.y + 14;
    tip.style.transform = `translate(${Math.round(kiri)}px, ${Math.round(atas)}px)`;
  }

  /** Ketuk di luar grafik kecil (HP) atau keluar dari grafik: sembunyikan garis bidik dan tooltip. */
  function lepasBidik() {
    const ch = grafik["garis-mini"];
    if (!ch || !ch.getActiveElements().length) return;
    ch.setActiveElements([]); ch.tooltip.setActiveElements([], { x: 0, y: 0 }); ch.update("none");
  }
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest || !e.target.closest(".garis-mini")) lepasBidik(); }, { passive: true });

  function garisMini(label, nilai, rincian) {
    const cv = $("garis-mini");
    if (!cv) return;
    if (!nilai.length) { hapusGrafik("garis-mini"); return; }
    const W = warna(), tinta = W.heroTinta;
    const isi = (ctx) => {
      const { chart } = ctx, area = chart.chartArea;
      if (!area) return rgba(tinta, 0.15);
      const g = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
      g.addColorStop(0, rgba(tinta, /^#?f/i.test(tinta) ? 0.38 : 0.2)); g.addColorStop(1, rgba(tinta, 0));
      return g;
    };
    const titik = (c) => (c.dataIndex === nilai.length - 1 ? 3.5 : 0);
    const mini = { judul: label, nilai, rincian: rincian || null };
    const ch = grafik["garis-mini"];
    if (ch) {
      ch.$mini = mini;
      ch.setActiveElements([]); ch.tooltip.setActiveElements([], { x: 0, y: 0 });
      Object.assign(ch.data.datasets[0], { data: nilai, pointRadius: titik, backgroundColor: isi,
        borderColor: rgba(tinta, 0.95), pointBackgroundColor: tinta });
      ch.data.labels = label;
      ch.options.animation = GERAK() ? { duration: 600, easing: "easeOutQuart" } : false;
      ch.update(); return;
    }
    grafik["garis-mini"] = new Chart(cv, {
      type: "line",
      data: { labels: label, datasets: [{ data: nilai, borderColor: rgba(tinta, 0.95), borderWidth: 2,
        tension: 0.35, fill: true, backgroundColor: isi, pointRadius: titik, pointBackgroundColor: tinta,
        pointBorderWidth: 0, pointHoverRadius: 0, pointHitRadius: 0 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        // mouse: ikut kursor; HP: ketuk atau geser jari di atas grafik. "mouseout" sengaja tidak dipakai:
        // browser HP mengirim mouseout tiruan sesudah ketukan, sehingga tooltip langsung hilang.
        // Tooltip ditutup oleh pointerleave (mouse) atau ketukan di luar grafik (HP).
        events: ["mousemove", "click", "touchstart", "touchmove"],
        interaction: { mode: "index", intersect: false, axis: "x" },
        animation: GERAK() ? { duration: 600, easing: "easeOutQuart" } : false,
        layout: { padding: { top: 10, right: 8, left: 0, bottom: 0 } },
        plugins: { legend: { display: false }, tooltip: { enabled: false, external: tipGarisMini } },
        scales: { x: { display: false }, y: { display: false, beginAtZero: true } },
      },
      plugins: [pluginBidik],
    });
    grafik["garis-mini"].$mini = mini;
    // mouse keluar dari grafik: tutup garis bidik
    const kotak = cv.parentNode;
    if (!kotak.dataset.bidik) {
      kotak.dataset.bidik = "1";
      kotak.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") lepasBidik(); });
    }
  }

  /** Sebaran nilai dalam 10 kelompok. Kelompok yang memuat nilai terpilih (minimum, median, dst.) diberi warna aksen. */
  function histogram(id, stat, fmt, sorot) {
    const u = stat.urut;
    const q = (p) => u[Math.min(u.length - 1, Math.max(0, Math.round(p * (u.length - 1))))];
    let lo = q(0.02), hi = q(0.98);
    if (hi <= lo) { lo = u[0]; hi = u[u.length - 1]; }
    const nb = hi > lo ? 10 : 1, lebar = (hi - lo) / nb || 1;
    const kelompok = (v) => Math.min(nb - 1, Math.max(0, Math.floor((v - lo) / lebar)));
    const hit = new Array(nb).fill(0);
    for (const v of u) hit[kelompok(v)]++;
    const batas = hit.map((_, k) => [lo + k * lebar, lo + (k + 1) * lebar]);
    const label = batas.map((b) => fmt.sumbu(b[0]));
    const W = warna(), ks = typeof sorot === "number" && isFinite(sorot) ? kelompok(sorot) : -1;
    grafikBatang(id, label, hit, {
      warna: hit.map((_, k) => (k === ks ? W.grafik : W.netral)),
      sumbuY: (v) => (Number.isInteger(v) ? v : ""),
      tooltip: {
        title: (it) => {
          const k = it[0].dataIndex, b = batas[k];
          if (k === nb - 1 && u[u.length - 1] > hi) return "≥ " + fmt.teks(b[0]);
          if (k === 0 && u[0] < lo) return "≤ " + fmt.teks(b[1]);
          return fmt.teks(b[0]) + " – " + fmt.teks(b[1]);
        },
        label: (it) => it.raw + " pesanan",
      },
    });
  }

  // ------------------------------------------------------------------ ringkasan
  const KPI = [
    { id: "pa", kelas: "utama", label: "Penghasilan Akhir", fmt: rp },
    { id: "v", kelas: "lebar", label: "Total Nominal Seluruh Produk", fmt: rp },
    { id: "rasio", kelas: "lebar persen", label: "Porsi Potongan Shopee",
      fmt: (x) => (isFinite(x) ? fmtPct.format(x * 100) + "%" : "–") },
    { id: "n", label: "Jumlah pesanan", fmt: (x) => fmtAngka.format(x) },
    { id: "w", label: "Jumlah pcs bersih", fmt: (x) => fmtDes.format(Math.round(x * 100) / 100) },
    { id: "porsi", kelas: "lebar porsi", label: "Porsi Penghasilan Shopee dan Non-Shopee" },
  ];

  function buatKPI() {
    $("kpi").innerHTML = KPI.map((k) => `<div class="kartu ${k.kelas || ""}" id="kartu-${k.id}">
      <div class="label">${k.label}${k.id === "rasio" ? ' <span class="lencana" id="lencana-rasio">Khusus Shopee</span>' : ""}</div>
      ${k.id === "porsi" ? `<div class="seg-batang tipis" role="img" id="porsi-batang"><div class="seg"></div><div class="seg"></div></div>
        <div class="legenda">${["Shopee", "Non-Shopee"].map((nama) =>
          `<span><i></i>${nama} <b data-hitung></b> <span class="jml"></span></span>`).join("")}</div>`
        : `<div class="nilai" id="kpi-${k.id}" data-hitung></div>`}
      <div class="ket" id="kpi-ket-${k.id}"></div>
      ${k.kelas === "utama" ? `<p class="definisi">${DEFINISI_PA}</p>
        <div class="garis-mini"><canvas id="garis-mini" aria-hidden="true"></canvas></div>` : ""}</div>`).join("");
  }
  const DEFINISI_PA = "Uang yang diterima dari penjualan setelah potongan marketplace, ongkir, dan promosi. "
    + "Belum dikurangi HPP dan beban usaha, jadi bukan laba.";

  function gambarKPI(baris) {
    const s = sumber(), n = baris.length, uang = kas(baris);
    const jum = (rows, k) => rows.reduce((a, x) => a + (typeof x[k] === "number" ? x[k] : 0), 0);
    const sh = baris.filter((x) => x.src === "s"), nn = baris.filter((x) => x.src === "n");
    const nilai = { pa: jumlahPA(uang), v: jum(baris, "v"), n, w: jum(baris, "w") };
    const dp = jumlahPA(uang, (x) => x.belum), piutang = baris.reduce((a, x) => a + (x.piutang || 0), 0);
    const catatan = dp ? `Termasuk DP belum lunas ${rp(dp)}` : piutang ? `Termasuk piutang ${rp(piutang)}` : "";
    // porsi biaya Shopee dari nilai produk: selalu dari pesanan Shopee saja
    const vS = jum(sh, "v"), paS = jum(sh, "pa");
    nilai.rasio = vS ? 1 - paS / vS : NaN;
    for (const k of KPI) if (k.fmt) hitungNaik($("kpi-" + k.id), nilai[k.id], k.fmt);
    const est = sh.filter((x) => x.est);
    const ketEst = est.length ? `termasuk perkiraan ${rp(jum(est, "pa"))} dari ${est.length} pesanan Shopee yang dananya belum lepas` : "";
    const rata = n ? `rata-rata ${rp(jum(baris, "pa") / n)} per pesanan` : "";
    const ketPA = [catatan, ketEst, rata].filter(Boolean).join(" · ");
    $("kpi-ket-pa").textContent = ketPA ? ketPA.charAt(0).toUpperCase() + ketPA.slice(1) : "Tidak ada pesanan pada periode ini";
    $("kpi-ket-v").textContent = n ? `Rata-rata ${rp(nilai.v / n)} per pesanan` : "";
    $("kpi-ket-n").textContent = s === "semua" ? `${fmtAngka.format(sh.length)} Shopee · ${fmtAngka.format(nn.length)} non-Shopee`
      : (pilihan.tanpaRetur ? "Tanpa pesanan retur" : "Termasuk pesanan retur");
    $("kpi-ket-w").textContent = n ? `Rata-rata ${fmtDes.format(nilai.w / n)} pcs per pesanan` : "";
    $("kpi-ket-rasio").textContent = vS ? `Potongan ${rp(vS - paS)} dari ${rp(vS)}` : (n ? "Tidak ada pesanan Shopee pada periode ini" : "");
    // tampilan kartu menurut sumber; kartu utama setinggi kolom kanan
    $("kartu-rasio").hidden = s === "non";
    $("lencana-rasio").hidden = s !== "semua";
    $("kartu-porsi").hidden = s !== "semua";
    $("kpi").style.setProperty("--baris", s === "semua" ? 4 : s === "shopee" ? 3 : 2);
    if (s === "semua") gambarPorsi(paS, jumlahPA(uang, (x) => x.src === "n"));
  }

  function gambarPorsi(paS, paN) {
    const W = warna(), nilai = [Math.max(0, paS), Math.max(0, paN)], warnaSeg = [W.seri1, W.seri2];
    const tot = nilai[0] + nilai[1], el = $("kartu-porsi");
    el.querySelectorAll(".seg").forEach((sg, k) => {
      sg.style.background = warnaSeg[k];
      sg.style.flexGrow = tot ? String(nilai[k]) : "0";
    });
    el.querySelectorAll(".seg")[1].style.boxShadow = nilai[0] && nilai[1] ? "" : "none";
    $("porsi-batang").setAttribute("aria-label", tot ? `Shopee ${pct(nilai[0] / tot)}, non-Shopee ${pct(nilai[1] / tot)}` : "Tidak ada data");
    el.querySelectorAll(".legenda i").forEach((e, k) => { e.style.background = warnaSeg[k]; });
    el.querySelectorAll(".legenda b").forEach((e, k) => hitungNaik(e, tot ? nilai[k] / tot : NaN, (v) => (isFinite(v) ? pct(v) : "–")));
    el.querySelectorAll(".legenda .jml").forEach((e, k) => { e.textContent = rp(nilai[k]); });
    $("kpi-ket-porsi").textContent = tot ? `Dari Penghasilan Akhir ${rp(tot)} pada periode ini` : "Tidak ada pesanan pada periode ini";
  }

  // ------------------------------------------------------------------ laba bersih (pembukuan)
  // Hanya bulan yang ada di periode terpilih; angka selalu per bulan penuh dari sheet Laba Rugi.
  // [kunci, label, kelas baris, nama lengkap di laporan laba rugi]
  const POS_LABA = [["pb", "Penjualan bersih"], ["hpp", "HPP", "", "Harga pokok penjualan"], ["lk", "Laba kotor", "sub"],
    ["bu", "Beban usaha", "", "Beban penjualan, umum, dan administrasi"],
    ["lain", "Lain-lain", "", "Pendapatan dan beban lain-lain"], ["lb", "Laba bersih", "akhir"]];
  const namaBulan = (x) => BULAN[x.m] + " " + x.y;
  /** "Februari–Oktober 2026", "November 2026 – Januari 2027", atau satu bulan. */
  function rentangBulan(y1, m1, y2, m2) {
    if (y1 === y2 && m1 === m2) return BULAN[m1] + " " + y1;
    return BULAN[m1] + (y1 === y2 ? "–" : " " + y1 + " – ") + BULAN[m2] + " " + y2;
  }
  let labaTerakhir = 0;

  const fmtSatu = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  /** "28,7 jt", "6 rb": angka di atas kolom air terjun; angka persisnya ada di tabel. */
  function jtRingkas(x) {
    const a = Math.abs(x);
    return a >= 1e6 ? fmtSatu.format(a / 1e6) + " jt" : a >= 1e3 ? fmtAngka.format(a / 1e3) + " rb" : fmtAngka.format(a);
  }

  /** Air terjun dari penjualan bersih ke laba bersih untuk bulan-bulan yang tampil, urut seperti laporan laba rugi.
   *  Kolom total (penjualan bersih, laba kotor, laba bersih) berdiri dari nol; tiap pos lain mengambang dari saldo
   *  sebelumnya, dan pengurang "jatuh" ke bawah. Laba bersih hijau Ganeca (laba seluruh usaha, tidak ikut warna
   *  sumber), rugi merah. Angka persen = bagian dari penjualan bersih. */
  function jembatanLaba(v) {
    const kolom = [];
    let c = 0;
    const total = (nama, n, kelas) => { kolom.push({ nama, kelas, a: 0, b: n, n }); c = n; };
    const pos = (nama, n) => { kolom.push({ nama, kelas: n >= 0 ? "tambah" : "kurang", a: c, b: c + n, n }); c += n; };
    total("Penjualan bersih", v.pb, "total");
    pos("HPP", v.hpp);
    total("Laba kotor", v.lk, "total sub");
    pos("Beban usaha", v.bu);
    pos("Lain-lain", v.lain);
    total("Laba bersih", v.lb, v.lb < 0 ? "akhir rugi" : "akhir");
    const titik = kolom.flatMap((x) => [x.a, x.b]);
    const lo = Math.min(0, ...titik), hi = Math.max(0, ...titik), rentang = hi - lo || 1;
    const p = (x) => ((x - lo) / rentang * 100).toFixed(3) + "%";
    const tanda = (x) => (x.kelas === "kurang" ? "−" : x.kelas === "tambah" ? "+" : x.n < 0 ? "−" : "");
    const isi = kolom.map((x, i) => `<div class="jb ${x.kelas}" style="--bawah:${p(Math.min(x.a, x.b))};--tinggi:${
      (Math.abs(x.b - x.a) / rentang * 100).toFixed(3)}%;--ujung:${p(x.b)};--urut:${i}"><i class="batang"></i>`
      + `<span class="sambung"></span><span class="angka">${tanda(x)}${jtRingkas(x.n)}</span></div>`).join("");
    const nama = kolom.map((x) => `<span class="${x.kelas}"><span>${x.nama}</span>`
      + `<small>${v.pb ? pct(Math.abs(x.n) / v.pb) : ""}</small></span>`).join("");
    const label = `Dari penjualan bersih ${rp(v.pb)}: HPP ${rp(v.hpp)}, laba kotor ${rp(v.lk)}, beban usaha ${rp(v.bu)}, `
      + `lain-lain ${rp(v.lain)}, laba bersih ${rp(v.lb)}`;
    return `<div class="jembatan" role="img" aria-label="${label}">`
      + `<div class="jembatan-judul" aria-hidden="true">Dari penjualan bersih ke laba bersih</div>`
      + `<div class="jb-plot" aria-hidden="true" style="--nol:${p(0)}">${isi}</div>`
      + `<div class="jb-nama" aria-hidden="true">${nama}</div></div>`;
  }

  function gambarLaba() {
    const grup = $("grup-laba");
    grup.hidden = !LABA.length;
    if (!LABA.length) return;
    const [a, b] = rentangPeriode();
    const bulan = LABA.filter((x) => x.akhir > a && x.awal < b);
    const pertama = LABA[0];
    // penjualan sebelum pembukuan bulanan dimulai (keputusan pemilik: tidak dibukukan per bulan)
    const ps = SEMUA.map((x) => x.p).filter((x) => typeof x === "number" && x < pertama.awal && x >= a && x < b);
    let teksSebelum = "";
    if (ps.length) {
      const d1 = keTanggal(Math.min(...ps)), d2 = keTanggal(Math.max(...ps));
      teksSebelum = `Penjualan ${rentangBulan(d1.getUTCFullYear(), d1.getUTCMonth(), d2.getUTCFullYear(), d2.getUTCMonth())}`
        + " tidak dibukukan per bulan, jadi tidak ada laba bersihnya.";
    }
    const catatan = [];
    if (!bulan.length) {
      $("kartu-laba").innerHTML = `<div class="laba-ringkas"><div class="label">Laba bersih</div>
        <div class="nilai" id="laba-nilai">–</div>
        <div class="ket">Belum ada pembukuan untuk periode ini. Pembukuan bulanan dimulai ${namaBulan(pertama)}.</div></div>
        ${teksSebelum ? `<p class="catatan">${teksSebelum}</p>` : ""}`;
      return;
    }
    const jumlah = (k) => bulan.reduce((t, x) => t + (typeof x[k] === "number" ? x[k] : 0), 0);
    const lb = jumlah("lb"), pb = jumlah("pb"), banyak = bulan.length > 1, akhir = bulan[bulan.length - 1];
    const judul = rentangBulan(bulan[0].y, bulan[0].m, akhir.y, akhir.m);
    const smt = bulan.filter((x) => x.sementara);
    if (smt.length) catatan.push(smt.map((x) => `${namaBulan(x)} masih sementara${x.ket ? ` (${esc(x.ket)})` : ""}`).join(", ")
      + " dan akan berubah setelah tutup buku.");
    if (bulan.some((x) => x.awal < a || x.akhir > b)) catatan.push("Angka per bulan penuh, tidak dipotong mengikuti rentang tanggal.");
    if (teksSebelum) catatan.push(teksSebelum);
    if (sumber() !== "semua") catatan.push("Laba bersih untuk seluruh usaha, Shopee dan non-Shopee.");
    const sel = (v) => (typeof v === "number" ? rp(v) : "–");
    const kepala = bulan.map((x) => `<th scope="col">${namaBulan(x)}${x.sementara ? '<span class="sementara">sementara</span>' : ""}</th>`).join("")
      + (banyak ? '<th scope="col" class="total">Total</th>' : "");
    const isi = POS_LABA.map(([k, nama, kelas, lengkap]) => `<tr${kelas ? ` class="${kelas}"` : ""}><th scope="row"${
      lengkap ? ` title="${lengkap}"` : ""}>${nama}</th>${bulan.map((x) => `<td>${sel(x[k])}</td>`).join("")}${
      banyak ? `<td class="total">${rp(jumlah(k))}</td>` : ""}</tr>`).join("");
    $("kartu-laba").innerHTML = `<div class="laba-utama"><div class="laba-ringkas">
        <div class="label">Laba bersih ${judul}</div>
        <div class="nilai${lb < 0 ? " rugi" : ""}" id="laba-nilai" data-hitung></div>
        <div class="ket">${pb ? `Margin ${pct(lb / pb)} dari penjualan bersih ${rp(pb)}` : ""}</div></div>
        ${jembatanLaba({ pb, hpp: jumlah("hpp"), lk: jumlah("lk"), bu: jumlah("bu"), lain: jumlah("lain"), lb })}</div>
      <div class="laba-rinci"><div class="laba-tabel-wadah"><table class="laba-tabel" aria-label="Laba rugi ${judul}">
        <thead><tr><th scope="col"><span class="tersembunyi">Pos</span></th>${kepala}</tr></thead>
        <tbody>${isi}</tbody></table></div>
      ${catatan.length ? `<p class="catatan">${catatan.join(" ")}</p>` : ""}</div>`;
    const el = $("laba-nilai");
    el._nilai = labaTerakhir;   // berjalan dari angka sebelumnya, seperti kartu ringkasan
    hitungNaik(el, lb, rp);
    labaTerakhir = lb;
  }

  // ------------------------------------------------------------------ belum dihitung / belum lunas (non-Shopee)
  function gambarBelum() {
    const el = $("belum");
    const piutang = NON.filter((x) => x.piutang > 0);
    const tampil = BELUM.length + piutang.length > 0 && sumber() !== "shopee";
    el.hidden = !tampil;
    if (!tampil) return;
    const angka = (v) => (typeof v === "number" ? v : 0);
    const sisaDari = (x) => Math.max(0, angka(x.selisih));
    const diterima = BELUM.reduce((a, x) => a + angka(x.pa), 0);
    const sisa = BELUM.reduce((a, x) => a + sisaDari(x), 0);
    const totPiutang = piutang.reduce((a, x) => a + x.piutang, 0);
    let judul, ket;
    if (DASAR === "kirim") {
      const semuaKirim = BELUM.every((x) => !x.konsinyasi);
      judul = [BELUM.length ? `${BELUM.length} pesanan non-Shopee belum ${semuaKirim ? "dikirim" : "dihitung"}` : "",
        piutang.length ? `${piutang.length} sudah dikirim, belum lunas` : ""].filter(Boolean).join(" · ");
      ket = (BELUM.length ? `Penjualan dihitung saat barang dikirim (konsinyasi: saat dibayar), sesuai pengakuan pendapatan SAK EMKM. `
        + `Uang yang sudah diterima dari pesanan ini (${rp(diterima)}) masih berupa uang muka pelanggan${sisa ? `, sisa tagihan ${rp(sisa)}` : ""}. ` : "")
        + (piutang.length ? `Pesanan yang sudah dikirim dihitung penuh; piutangnya ${rp(totPiutang)}.` : "");
    } else if (DASAR === "kas") {
      judul = `${BELUM.length} pesanan non-Shopee belum lunas`;
      ket = `Uang yang sudah diterima (${rp(diterima)}) sudah masuk Penghasilan Akhir pada tanggal pembayarannya. Jumlah pesanan, TNSP, dan pcs dihitung setelah lunas. Sisa tagihan ${rp(sisa)}.`;
    } else {
      judul = `${BELUM.length} pesanan non-Shopee belum lunas`;
      ket = `Belum ikut dihitung di dashboard sampai lunas. Sudah diterima ${rp(diterima)}, sisa tagihan ${rp(sisa)}.`;
    }
    const baris = (x, rinci) => `<li>
        <span class="no">#${esc(x.no)}</span>
        <span class="isi-belum"><span>${esc(x.saluran)}${x.cara ? " · " + esc(x.cara) : ""}${typeof x.bayar1 === "number" ? " · bayar pertama " + tglTeks(x.bayar1) : ""}</span>
        <span class="rp">${rinci}</span></span></li>`;
    el.innerHTML = `<h3>${judul}</h3><p class="ket">${ket.trim()}</p>
      <ul class="daftar-belum">${BELUM.map((x) => baris(x, sisaDari(x)
          ? `Diterima ${rp(angka(x.pa))} · sisa ${rp(sisaDari(x))} dari ${rp(angka(x.v))}`
          : x.konsinyasi ? "Konsinyasi · menunggu dibayar"
          : `Lunas ${rp(angka(x.pa))}${DASAR === "kirim" ? " · menunggu dikirim" : ""}`)).join("")}${
        piutang.map((x) => baris(x, `Dikirim ${tglTeks(x.p)} · piutang ${rp(x.piutang)} dari ${rp(angka(x.pa))}`)).join("")}</ul>`;
  }

  // ------------------------------------------------------------------ kartu statistik
  const METRIK = [
    { id: "q", grup: "grup-waktu", judul: "Selisih Waktu Bayar - Pesan", jenis: "durasi" },
    { id: "r", grup: "grup-waktu", judul: "Selisih Waktu Dikirim - Bayar", jenis: "durasi" },
    { id: "s", grup: "grup-waktu", judul: "Selisih Waktu Selesai - Dikirim", jenis: "durasi",
      catatan: "Waktu Selesai = waktu dana lepas" },
    { id: "t", grup: "grup-waktu", judul: "Selisih Antar Waktu Pesan", jenis: "durasi",
      catatan: "Jarak dari pesanan sebelumnya, diurutkan menurut waktu pesan" },
    { id: "u", grup: "grup-waktu", judul: "Selisih Antar Waktu Pengiriman", jenis: "durasi",
      catatan: "Jarak dari pengiriman sebelumnya, diurutkan menurut waktu kirim" },
    { id: "v", grup: "grup-nilai", judul: "Total Nominal Seluruh Produk", jenis: "rp", total: true },
    { id: "w", grup: "grup-nilai", judul: "Net Count Jumlah Pcs", jenis: "pcs", total: true },
    { id: "pa", grup: "grup-nilai", judul: "Penghasilan Akhir", jenis: "rp", total: true },
    { id: "av", grup: "grup-biaya", judul: "% Perbandingan Total Seluruh Biaya dengan Penghasilan Akhir", jenis: "pct" },
    { id: "ax", grup: "grup-biaya", judul: "Penghasilan yang Ekstra/(-Hilang) karena Pesan via Shopee", jenis: "rp", total: true },
    { id: "ay", grup: "grup-biaya", judul: "% Penghasilan yang Ekstra/(-Hilang) karena Pesan via Shopee", jenis: "pct" },
    { id: "bk", grup: "grup-biaya", judul: "Penghematan dengan Gratis Ongkir XTRA", jenis: "rp", total: true, na: true },
  ];
  const STAT_NAMA = { min: "Minimum", maks: "Maksimum", median: "Median", rata: "Rata-rata", total: "Total" };

  function buatKartu() {
    for (const m of METRIK) {
      const el = document.createElement("article");
      el.className = "kartu";
      el.innerHTML = `<div class="kepala-kartu"><h3>${m.judul}</h3><div class="segmen trek" role="radiogroup" aria-label="Nilai"></div></div>
        <p class="angka-besar" id="nilai-${m.id}" data-hitung></p><p class="angka-ket" id="ket-${m.id}"></p>
        <div class="kanvas"><canvas id="hist-${m.id}" aria-label="Sebaran ${m.judul}"></canvas></div>
        ${m.catatan || m.na ? `<p class="catatan" id="cat-${m.id}">${m.catatan || ""}</p>` : ""}`;
      const seg = el.querySelector(".segmen");
      for (const s of ["min", "maks", "median", "rata"].concat(m.total ? ["total"] : [])) {
        const b = document.createElement("button");
        b.type = "button"; b.textContent = STAT_NAMA[s]; b.dataset.stat = s; b.setAttribute("role", "radio");
        b.addEventListener("click", () => { pilihan.stat[m.id] = s; simpanPilihan(); gambarKartu(m, tersaring()); });
        seg.appendChild(b);
      }
      $(m.grup).appendChild(el);
    }
  }

  function gambarKartu(m, baris) {
    const fmt = FORMAT[m.jenis];
    const st = statistik(baris, m.id);
    const pilih = pilihan.stat[m.id] || "median";
    const kartu = $("nilai-" + m.id).parentElement;
    const seg = kartu.querySelector(".segmen");
    seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.stat === pilih)));
    pasangIndikator(seg);
    if (m.na) {
      const na = baris.filter((x) => x.bk === "N/A").length;
      $("cat-" + m.id).textContent = na ? `${na} pesanan bernilai "N/A" tidak ikut dihitung` : "";
    }
    if (!st) {
      hitungNaik($("nilai-" + m.id), NaN, () => "–");
      $("ket-" + m.id).textContent = "Tidak ada data pada periode ini";
      hapusGrafik("hist-" + m.id);
      return;
    }
    let ket = { min: namaPesanan(st.minX), maks: namaPesanan(st.maksX), median: `Nilai tengah dari ${st.n} pesanan`,
      rata: `Rata-rata dari ${st.n} pesanan`, total: `Jumlah dari ${st.n} pesanan` }[pilih];
    let angka = st[pilih];
    if (m.id === "pa" && pilih === "total") {
      // sama dengan kartu ringkasan: non-Shopee per tanggal uang diterima
      const uang = kas(baris), dp = jumlahPA(uang, (x) => x.belum);
      angka = jumlahPA(uang);
      if (dp) ket = `Jumlah dari ${st.n} pesanan, termasuk DP belum lunas ${rp(dp)}`;
      else if (Math.abs(angka - st.total) >= 0.5) ket = `Jumlah per tanggal uang diterima (${st.n} pesanan)`;
    }
    hitungNaik($("nilai-" + m.id), angka, fmt.teks);
    $("ket-" + m.id).textContent = ket;
    histogram("hist-" + m.id, st, fmt, pilih === "total" ? null : st[pilih]);
  }

  // ------------------------------------------------------------------ tren
  function gambarTren(baris) {
    const uang = kas(baris), kosong = !baris.length && !uang.length;
    document.querySelectorAll(".kanvas.tren").forEach((el) => el.classList.toggle("kosong", kosong));
    if (kosong) {
      ["tren-pa", "tren-n"].forEach(hapusGrafik);
      garisMini([], []);
      $("tren-satuan-1").textContent = $("tren-satuan-2").textContent = "";
      return;
    }
    const ps = baris.map((x) => x.p).concat(uang.map((x) => x.t));
    // sumbu waktu mengikuti periode yang dipilih (hari tanpa pesanan tetap tampil sebagai 0)
    const [a, b] = rentangPeriode();
    const [ty, tm, td] = hariIniWIB();
    const awal = isFinite(a) ? Math.min(a, Math.min(...ps)) : Math.min(...ps);
    const akhir = Math.max(Math.max(...ps), isFinite(b) ? Math.min(b - 1e-6, keSerial(ty, tm, td + 1) - 1e-6) : -Infinity);
    const harian = akhir - awal <= 45;
    const kunci = (s) => { const d = keTanggal(s); return harian ? isoTgl(Math.floor(s)) : d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0"); };
    const label = [], idx = {};
    if (harian) {
      for (let s = Math.floor(awal); s <= Math.floor(akhir); s++) { idx[isoTgl(s)] = label.length; label.push(isoTgl(s)); }
    } else {
      const da = keTanggal(awal), db = keTanggal(akhir);
      for (let y = da.getUTCFullYear(), m = da.getUTCMonth(); y < db.getUTCFullYear() || (y === db.getUTCFullYear() && m <= db.getUTCMonth()); m === 11 ? (y++, m = 0) : m++) {
        const k = y + "-" + String(m + 1).padStart(2, "0"); idx[k] = label.length; label.push(k);
      }
    }
    // satu seri per sumber yang tampil; warna mengikuti sumbernya (Shopee biru, non-Shopee oranye)
    const W = warna(), s = sumber();
    const daftar = (s === "semua" ? [["s", "Shopee", W.seri1], ["n", "Non-Shopee", W.seri2]]
      : s === "shopee" ? [["s", "Shopee", W.seri1]] : [["n", "Non-Shopee", W.seri2]]);
    const seriPA = daftar.map(([src, nama, w]) => ({ src, nama, warna: w, data: new Array(label.length).fill(0) }));
    const seriN = daftar.map(([src, nama, w]) => ({ src, nama, warna: w, data: new Array(label.length).fill(0) }));
    const pa = new Array(label.length).fill(0);
    for (const x of baris) {
      const k = idx[kunci(x.p)], j = daftar.findIndex((d) => d[0] === x.src);
      if (j >= 0) seriN[j].data[k] += 1;
    }
    // Penghasilan Akhir: non-Shopee pada tanggal uang diterima
    for (const x of uang) {
      const k = idx[kunci(x.t)], j = daftar.findIndex((d) => d[0] === x.src);
      if (j < 0 || k === undefined) continue;
      seriPA[j].data[k] += x.pa; pa[k] += x.pa;
    }
    const tampil = label.map((k, ix) => { const p = k.split("-").map(Number);
      if (harian) return p[2] + " " + BULAN[p[1] - 1];
      return ix === 0 || p[1] === 1 ? [BULAN[p[1] - 1], String(p[0])] : BULAN[p[1] - 1]; });
    const judul = label.map((k) => { const p = k.split("-").map(Number);
      return harian ? p[2] + " " + BULAN[p[1] - 1] + " " + p[0] : BULAN[p[1] - 1] + " " + p[0]; });
    const judulHari = harian ? label.map((k, ix) => { const p = k.split("-").map(Number);
      return HARI[new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()] + ", " + judul[ix]; }) : judul;
    $("tren-satuan-1").textContent = $("tren-satuan-2").textContent = harian ? "per hari" : "per bulan";
    const judulTip = (it) => judul[it[0].dataIndex];
    grafikTren("tren-pa", tampil, seriPA, { sumbuY: (v) => rpRingkas(v), judul: judulTip, teks: rp });
    grafikTren("tren-n", tampil, seriN, { sumbuY: (v) => (Number.isInteger(v) ? v : ""), judul: judulTip,
      teks: (v) => fmtAngka.format(v) + " pesanan" });
    garisMini(judulHari, pa, s === "semua" ? seriPA : null);
  }

  // ------------------------------------------------------------------ lokasi
  const LOKASI = [
    { judul: "% Pesanan di dalam/luar Jabodetabek", kunci: "i", nilai: [["Ya", "Dalam Jabodetabek"], ["Tidak", "Luar Jabodetabek"]] },
    { judul: "% Pesanan di dalam/luar Pulau Jawa", kunci: "j", nilai: [["Dalam", "Dalam Pulau Jawa"], ["Luar", "Luar Pulau Jawa"]] },
  ];

  function buatLokasi() {
    LOKASI.forEach((b) => {
      const el = document.createElement("article");
      el.className = "kartu";
      el.innerHTML = `<h3>${b.judul}</h3><div class="seg-batang" role="img"><div class="seg"></div><div class="seg"></div></div>
        <div class="legenda">${b.nilai.map(([, nama]) =>
          `<span><i></i>${nama} <b data-hitung></b> <span class="jml"></span></span>`).join("")}</div>
        <p class="catatan"></p>`;
      $("lokasi").appendChild(el);
    });
  }

  function gambarLokasi(baris) {
    const W = warna(), warnaSeg = [W.lokasi1, W.lokasi2];
    [...$("lokasi").children].forEach((el, i) => {
      const b = LOKASI[i];
      const hit = b.nilai.map(([v]) => baris.filter((x) => x[b.kunci] === v).length);
      const tot = hit[0] + hit[1], kosong = baris.length - tot;
      const seg = el.querySelectorAll(".seg");
      seg.forEach((s, k) => {
        s.style.background = warnaSeg[k];
        s.style.flexGrow = tot ? String(hit[k]) : "0";
        s.title = `${b.nilai[k][1]}: ${tot ? pct(hit[k] / tot) : "–"} (${hit[k]})`;
      });
      seg[1].style.boxShadow = hit[0] && hit[1] ? "" : "none";
      el.querySelector(".seg-batang").setAttribute("aria-label",
        b.nilai.map(([, nama], k) => nama + " " + (tot ? pct(hit[k] / tot) : "-")).join(", "));
      el.querySelectorAll(".legenda i").forEach((e, k) => { e.style.background = warnaSeg[k]; });
      el.querySelectorAll(".legenda b").forEach((e, k) =>
        hitungNaik(e, tot ? hit[k] / tot : NaN, (v) => (isFinite(v) ? pct(v) : "–")));
      el.querySelectorAll(".jml").forEach((e, k) => { e.textContent = `(${hit[k]})`; });
      el.querySelector(".catatan").textContent = kosong ? `${kosong} pesanan tanpa data alamat tidak ikut dihitung` : "";
    });
  }

  // ------------------------------------------------------------------ produk
  const UKURAN = { pcs: "Pcs bersih", pesanan: "Jumlah pesanan", nominal: "Nominal" };
  function singkatSKU(s) { return s.replace(/^Indonesian Batik Motif /, "").replace(/^Indonesia Batik /, ""); }
  function nilaiUkuran(v) { return pilihan.ukuran === "nominal" ? rp(v) : fmtDes.format(v) + (pilihan.ukuran === "pcs" ? " pcs" : " pesanan"); }

  function agregat(rows, kunciFn) {
    const peta = new Map();
    for (const p of rows) {
      const k = kunciFn(p);
      if (!peta.has(k)) peta.set(k, { nama: k, pcs: 0, nominal: 0, pesanan: new Set() });
      const a = peta.get(k);
      a.pcs += (p.beli || 0) + (p.kembali || 0); a.nominal += p.sub || 0; a.pesanan.add(p.k);
    }
    return [...peta.values()].map((a) => ({ nama: a.nama, pcs: a.pcs, nominal: a.nominal, pesanan: a.pesanan.size }))
      .sort((a, b) => b[pilihan.ukuran] - a[pilihan.ukuran] || a.nama.localeCompare(b.nama));
  }

  function daftarBatang(el, items, tombol, aktif, total) {
    const porsi = pilihan.ukuran !== "pesanan" && total > 0;
    const maks = Math.max(1, ...items.map((x) => Math.max(0, x[pilihan.ukuran])));
    el.innerHTML = "";
    const isi = [];
    items.forEach((it, i) => {
      const b = document.createElement(tombol ? "button" : "div");
      b.className = "baris-batang"; b.setAttribute("role", "listitem");
      if (tombol) { b.type = "button"; b.setAttribute("aria-pressed", String(it.nama === aktif)); b.dataset.sku = it.nama; }
      const w = Math.max(0, it[pilihan.ukuran]) / maks * 100;
      b.innerHTML = `<span class="nama" title="${esc(it.nama)}">${esc(singkatSKU(it.nama) || "(tanpa varian)")}</span><span class="nilai">${nilaiUkuran(it[pilihan.ukuran])}${porsi
          ? ` <span class="porsi">${pct(it[pilihan.ukuran] / total)}</span>` : ""}</span>
        <span class="jalur"><span class="isi"></span></span>`;
      isi.push([b.querySelector(".isi"), w, Math.min(i * 40, 240)]);
      if (tombol) b.addEventListener("click", () => { pilihan.sku = it.nama; simpanPilihan(); gambarProduk(tersaring(), true); });
      el.appendChild(b);
    });
    isi.forEach(([bar, w, t]) => aturLebar(bar, w, t));
  }

  function gambarProduk(baris, hanyaVarian) {
    const nos = new Set(baris.map((x) => x.k));
    const rows = PRODUK.filter((p) => nos.has(p.k));
    document.querySelectorAll("#ukuran-produk button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.u === pilihan.ukuran)));
    pasangIndikator($("ukuran-produk"));
    const sku = agregat(rows, (p) => p.sku);
    if (!sku.length) {
      $("sorot-produk").innerHTML = ""; $("daftar-sku").innerHTML = '<p class="sub">Tidak ada data pada periode ini</p>';
      $("judul-varian").textContent = ""; $("daftar-varian").innerHTML = ""; return;
    }
    const atas = sku[0], bawah = sku[sku.length - 1];
    const seri = (nilai) => {
      const sama = sku.filter((x) => x[pilihan.ukuran] === nilai).map((x) => singkatSKU(x.nama));
      return esc(sama.slice(0, 3).join(", ")) + (sama.length > 3 ? ` <span class="ket">+${sama.length - 3} lainnya</span>` : "");
    };
    const kotak = (judul, it) => `<div><div class="label">${judul}</div><div class="nama">${seri(it[pilihan.ukuran])}</div><div class="ket">${nilaiUkuran(it[pilihan.ukuran])}</div></div>`;
    // total seluruh produk terjual pada periode ini (menurut ukuran yang dipilih)
    const total = pilihan.ukuran === "pesanan" ? new Set(rows.map((p) => p.k)).size
      : sku.reduce((a, x) => a + x[pilihan.ukuran], 0);
    const jmlVarian = new Set(rows.map((p) => p.sku + "\u0000" + p.varian)).size;
    const judulTotal = { pcs: "Total seluruh produk terjual", pesanan: "Total pesanan berisi produk",
      nominal: "Total nominal seluruh produk terjual" }[pilihan.ukuran];
    $("sorot-produk").innerHTML = `<div class="total"><div class="label">${judulTotal}</div>
        <div class="angka" id="total-produk" data-hitung></div>
        <div class="ket">dari ${sku.length} SKU Induk dan ${jmlVarian} varian${pilihan.ukuran === "pcs" ? " (pcs bersih, retur sudah dikurangi)" : ""}</div></div>` +
      kotak("Paling populer", atas) + (sku.length > 1 ? kotak("Paling tidak populer", bawah) : "");
    hitungNaik($("total-produk"), total, (v) => nilaiUkuran(pilihan.ukuran === "nominal" ? v : Math.round(v)));
    const aktif = sku.some((s) => s.nama === pilihan.sku) ? pilihan.sku : atas.nama;
    if (hanyaVarian) {
      $("daftar-sku").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sku === aktif)));
    } else {
      daftarBatang($("daftar-sku"), sku, true, aktif, total);
    }
    const varian = agregat(rows.filter((p) => p.sku === aktif), (p) => p.varian);
    const vA = varian[0], vB = varian[varian.length - 1];
    const namaV = (n) => varian.filter((x) => x[pilihan.ukuran] === n).map((x) => x.nama || "(tanpa varian)").join(", ");
    const totalSku = (sku.find((x) => x.nama === aktif) || {})[pilihan.ukuran] || 0;
    $("judul-varian").textContent = `Varian ${singkatSKU(aktif)} (${nilaiUkuran(totalSku)})` + (varian.length > 1 && vA[pilihan.ukuran] !== vB[pilihan.ukuran]
      ? ` · terpopuler ${namaV(vA[pilihan.ukuran])}; paling tidak populer ${namaV(vB[pilihan.ukuran])}` : "");
    daftarBatang($("daftar-varian"), varian, false, null, totalSku);
  }

  // ------------------------------------------------------------------ saluran penjualan
  const UKURAN_SALURAN = { pa: "Penghasilan Akhir", n: "Pesanan", w: "Pcs bersih" };
  function teksSaluran(v) {
    const u = pilihan.ukuranSaluran;
    return u === "pa" ? rp(v) : fmtDes.format(Math.round(v * 100) / 100) + (u === "n" ? " pesanan" : " pcs");
  }

  function gambarSaluran(baris) {
    const s = sumber();
    $("grup-saluran").hidden = s === "shopee";
    if (s === "shopee") return;
    const u = UKURAN_SALURAN[pilihan.ukuranSaluran] ? pilihan.ukuranSaluran : "pa";
    document.querySelectorAll("#ukuran-saluran button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.u === u)));
    pasangIndikator($("ukuran-saluran"));
    const peta = new Map();
    const ambil = (x) => {
      const kunci = x.src + "\u0000" + x.saluran;
      if (!peta.has(kunci)) peta.set(kunci, { nama: x.saluran, src: x.src, pa: 0, n: 0, w: 0 });
      return peta.get(kunci);
    };
    for (const x of baris) { const a = ambil(x); a.n += 1; a.w += typeof x.w === "number" ? x.w : 0; }
    for (const x of kas(baris)) ambil(x).pa += x.pa;
    const items = [...peta.values()].sort((a, b) => b[u] - a[u] || a.nama.localeCompare(b.nama));
    const el = $("daftar-saluran");
    if (!items.length) { el.innerHTML = '<p class="sub">Tidak ada pesanan pada periode ini</p>'; return; }
    const total = items.reduce((a, x) => a + Math.max(0, x[u]), 0);
    const maks = Math.max(1, ...items.map((x) => Math.max(0, x[u])));
    el.innerHTML = "";
    const isi = [];
    items.forEach((it, i) => {
      const b = document.createElement("div");
      b.className = "baris-batang"; b.setAttribute("role", "listitem");
      b.innerHTML = `<span class="nama">${esc(it.nama)}${it.src === "n" && s === "semua" ? ' <span class="ket-sumber">non-Shopee</span>' : ""}</span>
        <span class="nilai">${teksSaluran(it[u])}${total > 0 ? ` <span class="porsi">${pct(Math.max(0, it[u]) / total)}</span>` : ""}</span>
        <span class="jalur"><span class="isi ${it.src === "n" ? "non" : "shopee"}"></span></span>`;
      isi.push([b.querySelector(".isi"), Math.max(0, it[u]) / maks * 100, Math.min(i * 40, 240)]);
      el.appendChild(b);
    });
    isi.forEach(([bar, w, t]) => aturLebar(bar, w, t));
  }

  // ------------------------------------------------------------------ saringan
  const PERIODE = [["semua", "Semua"], ["30h", "30 hari"], ["bulan_ini", "Bulan ini"], ["bulan_lalu", "Bulan lalu"],
    ["3bln", "3 bulan"], ["tahun_ini", "Tahun ini"], ["rentang", "Rentang…"]];

  function buatSaringan() {
    if (ADA_NON) {
      for (const [k, nama] of SUMBER) {
        const b = document.createElement("button");
        b.type = "button"; b.textContent = nama; b.dataset.s = k; b.setAttribute("role", "radio");
        b.addEventListener("click", () => {
          if (sumber() === k) return;
          pilihan.sumber = k; simpanPilihan();
          gambarSemua();
        });
        $("sumber").appendChild(b);
      }
      $("sumber").hidden = false;
      for (const [k, nama] of Object.entries(UKURAN_SALURAN)) {
        const b = document.createElement("button");
        b.type = "button"; b.textContent = nama; b.dataset.u = k; b.setAttribute("role", "radio");
        b.addEventListener("click", () => { pilihan.ukuranSaluran = k; simpanPilihan(); gambarSaluran(tersaring()); });
        $("ukuran-saluran").appendChild(b);
      }
    }
    for (const [k, nama] of PERIODE) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = nama; b.dataset.p = k; b.setAttribute("role", "radio");
      b.addEventListener("click", () => { pilihan.periode = k; simpanPilihan(); gambarSemua(); });
      $("periode").appendChild(b);
    }
    for (const [k, nama] of Object.entries(UKURAN)) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = nama; b.dataset.u = k; b.setAttribute("role", "radio");
      b.addEventListener("click", () => { pilihan.ukuran = k; simpanPilihan(); gambarProduk(tersaring()); });
      $("ukuran-produk").appendChild(b);
    }
    $("tanpa-retur").checked = !!pilihan.tanpaRetur;
    $("tanpa-retur").addEventListener("change", (e) => { pilihan.tanpaRetur = e.target.checked; simpanPilihan(); gambarSemua(); });
    ["dari", "sampai"].forEach((id) => $(id).addEventListener("change", gambarSemua));
    const ps = SEMUA.map((x) => x.p).filter((x) => typeof x === "number");
    if (ps.length) {
      $("dari").min = $("sampai").min = isoTgl(Math.min(...ps));
      $("dari").value = isoTgl(Math.min(...ps)); $("sampai").value = isoTgl(Math.max(...ps));
    }
    // bayangan pada saringan saat menempel di atas
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([e]) => $("saringan").classList.toggle("melayang", !e.isIntersecting))
        .observe($("penanda-saringan"));
    }
    buatKPI(); buatLokasi(); buatKartu();
  }

  function gambarSemua() {
    const s = sumber();
    document.documentElement.dataset.sumber = s;
    document.querySelectorAll("#sumber button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.s === s)));
    pasangIndikator($("sumber"));
    document.querySelectorAll("#periode button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.p === pilihan.periode)));
    pasangIndikator($("periode"));
    $("rentang").hidden = pilihan.periode !== "rentang";
    $("aplikasi").dataset.sumber = s;
    const nRetur = SEMUA.filter((x) => x.retur && cocokSumber(x)).length;
    $("label-retur").textContent = `Kecualikan retur (${nRetur} pesanan)`;
    const baris = tersaring();
    const [, , teks] = rentangPeriode();
    const dasar = DASAR === "kirim" ? "tanggal kirim"
      : { semua: "tanggal kirim (Shopee) dan Tanggal Lunas (non-Shopee)", shopee: "tanggal kirim", non: "Tanggal Lunas" }[s];
    const namaSumber = { semua: "", shopee: ADA_NON ? " Shopee" : "", non: " non-Shopee" }[s];
    $("ringkas-periode").textContent = `${teks} · ${fmtAngka.format(baris.length)} pesanan${namaSumber} menurut ${dasar}`;
    // bagian yang datanya hanya ada di Shopee: disembunyikan saat hanya non-Shopee, berlabel saat digabung
    const shopee = baris.filter((x) => x.src === "s");
    document.querySelectorAll(".khusus-shopee").forEach((el) => { el.hidden = s === "non"; });
    document.querySelectorAll(".lencana.khusus").forEach((el) => { el.hidden = s !== "semua"; });
    document.querySelectorAll(".legenda-sumber").forEach((el) => legendaSumber(el, s === "semua"));
    gambarKPI(baris);
    gambarLaba();
    gambarBelum();
    gambarTren(baris);
    gambarSaluran(baris);
    if (s !== "non") gambarLokasi(shopee);
    for (const m of METRIK) {
      if (m.grup === "grup-nilai") gambarKartu(m, baris);
      else if (s !== "non") gambarKartu(m, shopee);
    }
    gambarProduk(baris);
  }

  // ------------------------------------------------------------------ masuk
  function tampil(id) {
    $("memuat").hidden = id !== "memuat"; $("masuk").hidden = id !== "masuk"; $("aplikasi").hidden = id !== "aplikasi";
  }

  function mulai(data) {
    DATA = data;
    siapkan(data);
    if (window.Chart) Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    const ps = SEMUA.map((x) => x.p).filter((x) => typeof x === "number");
    const nEst = PESANAN.filter((x) => x.est).length;
    const shopeeTeks = `${fmtAngka.format(PESANAN.length - nEst)} pesanan${ADA_NON ? " Shopee" : ""}`
      + (nEst ? ` (+${fmtAngka.format(nEst)} dana belum lepas)` : "");
    const jumlah = ADA_NON ? `${shopeeTeks} · ${fmtAngka.format(NON.length + BELUM.length)} non-Shopee` : shopeeTeks;
    $("info-data").innerHTML = `${jumlah} · transaksi terakhir ${ps.length ? tglTeks(Math.max(...ps)) : "-"}` +
      (data.dibuat ? `<br><span class="denyut" aria-hidden="true"></span>Diperbarui ${esc(dibuatTeks(data.dibuat))}` : "");
    const ketShopee = "Pesanan Shopee yang sudah dikirim tetapi dananya belum lepas memakai Penghasilan Akhir perkiraan dari Shopee.";
    $("ket-dasar").textContent = {
      kirim: "Periode memakai tanggal kirim untuk Shopee dan non-Shopee (konsinyasi: Tanggal Lunas), sesuai pengakuan pendapatan SAK EMKM. "
        + ketShopee + " Uang non-Shopee yang diterima sebelum barang dikirim belum dihitung.",
      lunas: "Periode memakai tanggal kirim untuk Shopee dan Tanggal Lunas untuk non-Shopee. " + ketShopee,
      kas: "Periode memakai tanggal kirim untuk Shopee dan Tanggal Lunas untuk non-Shopee. " + ketShopee
        + " Penghasilan Akhir non-Shopee dihitung pada tanggal uang diterima (basis kas), termasuk DP pesanan yang belum lunas.",
    }[DASAR];
    if (!ADA_NON) $("ket-dasar").textContent = "Periode memakai tanggal kirim, sesuai pengakuan pendapatan SAK EMKM. " + ketShopee;
    tampil("aplikasi");
    if (GERAK()) $("aplikasi").classList.add("tiba");
    if (!SUDAH_DIBUAT) { SUDAH_DIBUAT = true; buatSaringan(); }
    gambarSemua();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { Object.values(grafik).forEach((c) => c.update("none")); });
    }
  }

  async function ambilAmplop() {
    const r = await fetch(DATA_URL + "?t=" + Date.now(), { cache: "no-store" });
    if (r.status === 404) throw new Error("BELUM_ADA");
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }

  function sibuk(ya) {
    const t = $("tombol-masuk");
    t.disabled = ya; t.classList.toggle("sibuk", ya);
    $("teks-masuk").textContent = ya ? "Membuka…" : "Buka dashboard";
  }

  function goyang(el) {
    el.classList.remove("goyang"); void el.offsetWidth; el.classList.add("goyang");
  }

  async function init() {
    let amplop;
    try { amplop = await ambilAmplop(); }
    catch (e) {
      tampil("masuk");
      $("tombol-masuk").disabled = true;
      $("pesan-masuk").textContent = e.message === "BELUM_ADA"
        ? "Data belum diunggah. Jalankan sinkron di laptop terlebih dahulu."
        : "Data tidak bisa dimuat. Periksa koneksi internet, lalu muat ulang halaman.";
      return;
    }
    try {
      const s = JSON.parse(localStorage.getItem(KUNCI_SIMPAN) || "null");
      if (s && s.salt === amplop.salt) {
        const data = await GanecaKripto.buka(amplop, GanecaKripto.b64(s.kunci));
        return mulai(data);
      }
    } catch (e) { try { localStorage.removeItem(KUNCI_SIMPAN); } catch (_) { /* abaikan */ } }

    tampil("masuk");
    $("form-masuk").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      sibuk(true); $("pesan-masuk").textContent = "";
      let data;
      try {
        const kunci = await GanecaKripto.turunkan($("sandi").value, amplop);
        data = await GanecaKripto.buka(amplop, kunci);
        if ($("ingat").checked) {
          try { localStorage.setItem(KUNCI_SIMPAN, JSON.stringify({ salt: amplop.salt, kunci: GanecaKripto.keB64(kunci) })); }
          catch (e) { /* abaikan */ }
        }
      } catch (e) {
        $("pesan-masuk").textContent = e.message === "SANDI" ? "Kata sandi salah" : "Data tidak bisa dibuka (" + e.message + ").";
        goyang($("form-masuk"));
        $("sandi").select();
        sibuk(false);
        return;
      }
      $("sandi").value = "";
      if (GERAK()) { $("form-masuk").classList.add("keluar-anim"); await tunggu(240); }
      sibuk(false);
      mulai(data);
    });
  }

  $("keluar").addEventListener("click", () => {
    try { localStorage.removeItem(KUNCI_SIMPAN); } catch (e) { /* abaikan */ }
    location.reload();
  });

  // gambar ulang saat tema perangkat berubah (warna grafik ikut); tombol aktif tetap terlihat saat ukuran layar berubah
  if (window.matchMedia) {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (DATA) gambarSemua(); });
  }
  let jedaUkuran = 0;
  window.addEventListener("resize", () => {
    clearTimeout(jedaUkuran);
    jedaUkuran = setTimeout(() => { if (DATA) document.querySelectorAll(".trek").forEach(pasangIndikator); }, 120);
  });
  init();
})();
