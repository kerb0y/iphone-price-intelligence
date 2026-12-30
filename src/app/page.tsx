"use client";

import { useEffect, useMemo, useState } from "react";
import seedData from "@/data/seed.json";
import {
  assessOffer,
  calculateProfit,
  daysInStock,
  maxBuyPrice,
  summarizeInventory,
  unitCapitalIdr,
  unitRealizedProfitIdr,
  type InventoryUnit,
  type UnitStatus,
} from "@/lib/analytics";
import { formatIdr, formatStorage, parseIdrInput } from "@/lib/format";

interface SeedRow {
  model: string;
  storageGb: number;
  priceIdr: number;
  sourceName: string;
  sourceUrl: string;
  capturedAt: string;
  conditionType: string;
  warrantyType: string;
  imeiStatus: string;
}

const seed = seedData as SeedRow[];
const models = Array.from(new Set(seed.map((r) => r.model)));
const storages = Array.from(new Set(seed.map((r) => r.storageGb))).sort((a, b) => a - b);
const capturedLabel = "30 Desember 2026";
const STORAGE_KEY = "ipi-inventory-v1";

type Tab = "ringkasan" | "referensi" | "analyzer" | "profit" | "stok";

const tabs: { id: Tab; label: string; short: string }[] = [
  { id: "ringkasan", label: "Ringkasan", short: "Ringkas" },
  { id: "referensi", label: "Referensi harga", short: "Harga" },
  { id: "analyzer", label: "Batas harga ambil", short: "Ambil" },
  { id: "profit", label: "Hitung profit", short: "Profit" },
  { id: "stok", label: "Stok saya", short: "Stok" },
];

function MoneyField(props: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const parsed = parseIdrInput(props.value);
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <input
        id={props.id}
        inputMode="numeric"
        autoComplete="off"
        placeholder={props.placeholder ?? "0"}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value.replace(/[^0-9]/g, ""))}
      />
      <span className="hint">{parsed > 0 ? formatIdr(parsed) : "Isi angka rupiah, tanpa titik"}</span>
    </div>
  );
}

export default function Page() {
  const [tab, setTab] = useState<Tab>("ringkasan");
  const [units, setUnits] = useState<InventoryUnit[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setUnits(parsed as InventoryUnit[]);
      }
    } catch {
      setStorageError("Stok lokal tidak bisa dibaca dari browser ini. Data lama tidak diubah.");
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(units));
    } catch {
      setStorageError("Stok tidak bisa disimpan di browser ini. Perubahan terakhir mungkin hilang saat halaman ditutup.");
    }
  }, [units, loaded]);

  const summary = useMemo(() => summarizeInventory(units, new Date()), [units]);

  return (
    <div className="shell">
      <header className="top">
        <div>
          <h1 className="brand">
            Harga Ambil<span className="dot">.</span>
          </h1>
          <p className="tagline">Catatan modal dan keputusan harga untuk pedagang iPhone.</p>
        </div>
        <p className="source-stamp">
          Jangkar Syihab Store
          <span>Resmi, {capturedLabel}</span>
        </p>
      </header>

      <div className="workbench">
        <nav className="tabs" role="tablist" aria-label="Bagian aplikasi">
          {tabs.map((t, index) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              aria-label={t.label}
              onClick={() => setTab(t.id)}
            >
              <span className="tab-number" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="tab-label">{t.label}</span>
              <span className="tab-short">{t.short}</span>
            </button>
          ))}
        </nav>

        <main>
        {storageError && (
          <p className="error" role="alert">
            {storageError}
          </p>
        )}
        {tab === "ringkasan" && (
          <Dashboard summary={summary} loaded={loaded} goStok={() => setTab("stok")} />
        )}
        {tab === "referensi" && <ReferenceList />}
        {tab === "analyzer" && <Analyzer />}
        {tab === "profit" && <ProfitCalculator />}
          {tab === "stok" && (
            <Inventory units={units} setUnits={setUnits} loaded={loaded} />
          )}
        </main>
      </div>

      <footer className="foot">
        <p>
          Referensi seed: estimasi jual cepat Syihab Store, status Resmi, diambil{" "}
          {capturedLabel}. Kondisi fisik, battery health, dan kelengkapan tidak
          dispesifikasikan sumbernya, jadi angka ini jangkar awal, bukan harga pasar
          pasti. Sumber:{" "}
          <a href="https://syihabstore.id/tukartambah" target="_blank" rel="noreferrer">
            syihabstore.id/tukartambah
          </a>
          .
        </p>
        <p>
          Slice MVP lokal: stok tersimpan di browser ini saja. Belum ada akun,
          database server, atau sinkronisasi antarperangkat.
        </p>
      </footer>
    </div>
  );
}

function Dashboard(props: {
  summary: ReturnType<typeof summarizeInventory>;
  loaded: boolean;
  goStok: () => void;
}) {
  const s = props.summary;
  return (
    <section className="panel" aria-label="Ringkasan">
      <div className="section-head">
        <span className="section-number" aria-hidden="true">01</span>
        <div>
          <h2>Uang yang sedang tertahan</h2>
          <p className="sub">Dari catatan stok di browser ini, bukan dari server.</p>
        </div>
      </div>
      {!props.loaded ? (
        <p className="empty">
          <strong>Memuat stok lokal</strong>
          Sebentar, membaca catatan dari browser ini.
        </p>
      ) : (
        <>
          <div className="ledger">
            <div className="capital">
              <div className="label">Modal tertahan di stok</div>
              <div className="capital-value">{formatIdr(s.lockedCapitalIdr)}</div>
              <p className="note">
                {s.availableCount} unit belum terjual. Modal beli dan biaya tambahan
                sudah termasuk.
              </p>
            </div>
            <div className="oldest">
              <div className="label">Paling lama mengendap</div>
              {s.oldestAvailable ? (
                <>
                  <div className="oldest-value">
                    {s.oldestAvailable.days} hari
                  </div>
                  <p className="note">
                    {s.oldestAvailable.unit.model}{" "}
                    {formatStorage(s.oldestAvailable.unit.storageGb)}, kode{" "}
                    {s.oldestAvailable.unit.code}. Masuk {s.oldestAvailable.unit.acquiredAt},
                    modal {formatIdr(unitCapitalIdr(s.oldestAvailable.unit))}, target lepas{" "}
                    {s.oldestAvailable.unit.targetSellPriceIdr > 0
                      ? formatIdr(s.oldestAvailable.unit.targetSellPriceIdr)
                      : "belum diisi"}
                    .
                  </p>
                </>
              ) : (
                <>
                  <div className="oldest-value">Kosong</div>
                  <p className="note">
                    Belum ada unit yang menunggu pembeli. Catat unit pertama dari tab Stok.
                  </p>
                </>
              )}
            </div>
            <dl className="ledger-lines">
              <div>
                <dt>Profit yang sudah masuk</dt>
                <dd>{formatIdr(s.realizedProfitIdr)}</dd>
              </div>
              <div>
                <dt>Unit terjual tercatat</dt>
                <dd>{s.soldCount} unit</dd>
              </div>
              <div>
                <dt>Jangkar harga tersedia</dt>
                <dd>{seed.length} harga</dd>
              </div>
            </dl>
          </div>
          <p className="source-line">
            Jangkar berasal dari estimasi jual cepat Syihab Store, status Resmi, diambil{" "}
            {capturedLabel}. Kondisi unit tidak dispesifikasikan sumbernya.
          </p>
          {s.availableCount === 0 && s.soldCount === 0 && (
            <p className="action-line">
              <button className="primary" onClick={props.goStok}>
                Catat unit pertama
              </button>
            </p>
          )}
        </>
      )}
    </section>
  );
}

function ReferenceList() {
  const [query, setQuery] = useState("");
  const [storage, setStorage] = useState<string>("all");
  const [sort, setSort] = useState<string>("model");

  const rows = useMemo(() => {
    let out = seed.filter((r) => {
      const q = query.trim().toLowerCase();
      const matchQuery = !q || r.model.toLowerCase().includes(q);
      const matchStorage = storage === "all" || r.storageGb === Number(storage);
      return matchQuery && matchStorage;
    });
    if (sort === "price-asc") out = [...out].sort((a, b) => a.priceIdr - b.priceIdr);
    if (sort === "price-desc") out = [...out].sort((a, b) => b.priceIdr - a.priceIdr);
    return out;
  }, [query, storage, sort]);

  return (
    <section className="panel" aria-label="Referensi harga">
      <div className="section-head">
        <span className="section-number" aria-hidden="true">02</span>
        <div>
          <h2>Daftar jangkar harga</h2>
          <p className="sub">
            {seed.length} estimasi jual cepat Syihab Store, status Resmi, diambil{" "}
            {capturedLabel}. Kondisi tidak dispesifikasikan. Sesuaikan lagi dengan unit
            yang ada di tangan.
          </p>
        </div>
      </div>
      <div className="toolbar">
        <div className="field">
          <label htmlFor="ref-search">Cari model</label>
          <input
            id="ref-search"
            type="search"
            placeholder="Contoh: 13 Pro"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="ref-storage">Storage</label>
          <select id="ref-storage" value={storage} onChange={(e) => setStorage(e.target.value)}>
            <option value="all">Semua storage</option>
            {storages.map((s) => (
              <option key={s} value={s}>
                {formatStorage(s)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ref-sort">Urutan</label>
          <select id="ref-sort" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="model">Model</option>
            <option value="price-asc">Harga termurah</option>
            <option value="price-desc">Harga termahal</option>
          </select>
        </div>
      </div>
      <p className="sub" aria-live="polite">
        Menampilkan {rows.length} dari {seed.length} referensi.
      </p>
      {rows.length === 0 ? (
        <p className="empty">
          <strong>Tidak ada referensi yang cocok</strong>
          Coba longgarkan kata pencarian atau pilih semua storage.
        </p>
      ) : (
        <ul className="price-list">
          {rows.map((r) => (
            <li key={r.model + "-" + r.storageGb}>
              <div>
                <div className="model">
                  {r.model} {formatStorage(r.storageGb)}
                </div>
                <div className="meta">Jual cepat, Resmi, kondisi belum dirinci</div>
              </div>
              <div className="price">{formatIdr(r.priceIdr)}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Analyzer() {
  const [model, setModel] = useState("iPhone 13");
  const options = seed.filter((r) => r.model === model);
  const [storageGb, setStorageGb] = useState<number>(128);
  const anchor = options.find((r) => r.storageGb === storageGb) ?? options[0];

  const [offer, setOffer] = useState("");
  const [direct, setDirect] = useState("150000");
  const [target, setTarget] = useState("500000");
  const [risk, setRisk] = useState("250000");

  const limit = anchor
    ? maxBuyPrice({
        anchorPriceIdr: anchor.priceIdr,
        directCostIdr: parseIdrInput(direct),
        targetProfitIdr: parseIdrInput(target),
        riskReserveIdr: parseIdrInput(risk),
      })
    : 0;
  const offerValue = parseIdrInput(offer);
  const assessment = offerValue > 0 ? assessOffer(offerValue, limit) : null;

  const statusText = {
    layak: "Layak diambil",
    negosiasi: "Wilayah negosiasi",
    terlalu_mahal: "Terlalu mahal",
  } as const;

  return (
    <section className="panel" aria-label="Batas harga ambil">
      <div className="section-head">
        <span className="section-number" aria-hidden="true">03</span>
        <div>
          <h2>Ambil atau lewatkan</h2>
          <p className="sub">
            Masukkan penawaran penjual. Batas aman dihitung dari jangkar Syihab Store,
            biaya unit, target profit, dan cadangan risiko yang kamu tetapkan.
          </p>
        </div>
      </div>
      <div className="sheet">
        <div className="grid2">
          <div className="field">
            <label htmlFor="an-model">Model</label>
            <select
              id="an-model"
              value={model}
              onChange={(e) => {
                setModel(e.target.value);
                const first = seed.find((r) => r.model === e.target.value);
                if (first) setStorageGb(first.storageGb);
              }}
            >
              {models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="an-storage">Storage</label>
            <select
              id="an-storage"
              value={anchor?.storageGb ?? ""}
              onChange={(e) => setStorageGb(Number(e.target.value))}
            >
              {options.map((r) => (
                <option key={r.storageGb} value={r.storageGb}>
                  {formatStorage(r.storageGb)}
                </option>
              ))}
            </select>
          </div>
          <MoneyField id="an-offer" label="Harga penawaran penjual (Rp)" value={offer} onChange={setOffer} placeholder="Contoh: 6800000" />
          <MoneyField id="an-direct" label="Biaya langsung unit (Rp)" value={direct} onChange={setDirect} />
          <MoneyField id="an-target" label="Target profit (Rp)" value={target} onChange={setTarget} />
          <MoneyField id="an-risk" label="Cadangan risiko (Rp)" value={risk} onChange={setRisk} />
        </div>

        {anchor && (
          <div className={"result " + (assessment ? assessment.status : "")} aria-live="polite">
            <div className="result-label">Batas ambil maksimum</div>
            <div className="big">{formatIdr(limit)}</div>
            {assessment ? (
              <p>
                <span className="status-word">{statusText[assessment.status]}.</span>{" "}
                {assessment.marginToLimitIdr >= 0
                  ? "Penawaran " + formatIdr(offerValue) + " masih " + formatIdr(assessment.marginToLimitIdr) + " di bawah batas aman."
                  : "Penawaran " + formatIdr(offerValue) + " berada " + formatIdr(-assessment.marginToLimitIdr) + " di atas batas aman. Tawar turun minimal sebesar itu."}
              </p>
            ) : (
              <p>Isi harga penawaran penjual untuk melihat status layak, negosiasi, atau terlalu mahal.</p>
            )}
            <div className="rows">
              <div className="kv">
                <span className="k">Jangkar Syihab Store</span>
                <span className="v">{formatIdr(anchor.priceIdr)}</span>
              </div>
              <div className="kv">
                <span className="k">Dikurangi biaya langsung</span>
                <span className="v">-{formatIdr(parseIdrInput(direct))}</span>
              </div>
              <div className="kv">
                <span className="k">Dikurangi target profit</span>
                <span className="v">-{formatIdr(parseIdrInput(target))}</span>
              </div>
              <div className="kv">
                <span className="k">Dikurangi cadangan risiko</span>
                <span className="v">-{formatIdr(parseIdrInput(risk))}</span>
              </div>
            </div>
            <ul className="assumptions">
              <li>
                Jangkar adalah estimasi jual cepat {anchor.model}{" "}
                {formatStorage(anchor.storageGb)} status Resmi dari Syihab Store, diambil{" "}
                {capturedLabel}.
              </li>
              <li>
                Sumber tidak menanyakan kondisi fisik, battery health, kelengkapan, atau
                riwayat perbaikan. Unit dengan kondisi di bawah rata-rata perlu cadangan
                risiko lebih besar.
              </li>
              <li>
                Status negosiasi berarti penawaran sampai 5 persen di atas batas aman.
                Di atas itu, hitungan ini menyebutnya terlalu mahal.
              </li>
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

function ProfitCalculator() {
  const [buy, setBuy] = useState("");
  const [direct, setDirect] = useState("");
  const [sell, setSell] = useState("");
  const [transaction, setTransaction] = useState("");

  const r = calculateProfit({
    buyPriceIdr: parseIdrInput(buy),
    directCostIdr: parseIdrInput(direct),
    sellPriceIdr: parseIdrInput(sell),
    transactionCostIdr: parseIdrInput(transaction),
  });
  const hasInput = parseIdrInput(buy) > 0 || parseIdrInput(sell) > 0;

  return (
    <section className="panel" aria-label="Hitung profit">
      <div className="section-head">
        <span className="section-number" aria-hidden="true">04</span>
        <div>
          <h2>Hitung sisa uangnya</h2>
          <p className="sub">
            Untuk satu unit. Biaya langsung bisa berupa servis ringan atau ongkos ambil
            barang. Biaya transaksi bisa berupa fee marketplace dan ongkir.
          </p>
        </div>
      </div>
      <div className="sheet">
        <div className="grid2">
          <MoneyField id="pf-buy" label="Harga beli (Rp)" value={buy} onChange={setBuy} />
          <MoneyField id="pf-direct" label="Biaya langsung (Rp)" value={direct} onChange={setDirect} />
          <MoneyField id="pf-sell" label="Harga jual (Rp)" value={sell} onChange={setSell} />
          <MoneyField id="pf-trans" label="Biaya transaksi (Rp)" value={transaction} onChange={setTransaction} />
        </div>
        <div className="result" aria-live="polite">
          <div className="rows">
            <div className="kv">
              <span className="k">Total modal unit</span>
              <span className="v">{formatIdr(r.totalCapitalIdr)}</span>
            </div>
            <div className="kv">
              <span className="k">Profit kotor</span>
              <span className="v">{formatIdr(r.grossProfitIdr)}</span>
            </div>
            <div className="kv">
              <span className="k">Profit bersih</span>
              <span className="v">{formatIdr(r.netProfitIdr)}</span>
            </div>
            <div className="kv">
              <span className="k">ROI terhadap modal</span>
              <span className="v">
                {hasInput ? r.roiPercent.toFixed(2).replace(".", ",") + "%" : "0%"}
              </span>
            </div>
            <div className="kv">
              <span className="k">Harga break-even</span>
              <span className="v">{formatIdr(r.breakEvenPriceIdr)}</span>
            </div>
          </div>
          <ul className="assumptions">
            <li>Total modal adalah harga beli ditambah biaya langsung.</li>
            <li>Profit bersih adalah harga jual dikurangi total modal dan biaya transaksi.</li>
            <li>Harga break-even adalah harga jual minimum supaya profit bersih nol.</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

function Inventory(props: {
  units: InventoryUnit[];
  setUnits: (u: InventoryUnit[]) => void;
  loaded: boolean;
}) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [code, setCode] = useState("");
  const [model, setModel] = useState("iPhone 13");
  const modelOptions = seed.filter((r) => r.model === model);
  const [storageGb, setStorageGb] = useState<number>(128);
  const [buy, setBuy] = useState("");
  const [extra, setExtra] = useState("");
  const [target, setTarget] = useState("");
  const [acquiredAt, setAcquiredAt] = useState(todayIso);
  const [status, setStatus] = useState<UnitStatus>("available");
  const [formError, setFormError] = useState<string | null>(null);
  const [sellingId, setSellingId] = useState<string | null>(null);
  const [sellPrice, setSellPrice] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const sorted = [...props.units].sort((a, b) => {
    if (a.status === "sold" && b.status !== "sold") return 1;
    if (b.status === "sold" && a.status !== "sold") return -1;
    return a.acquiredAt.localeCompare(b.acquiredAt);
  });

  function addUnit(e: React.FormEvent) {
    e.preventDefault();
    const finalCode = code.trim() || "U" + String(props.units.length + 1).padStart(3, "0");
    if (props.units.some((u) => u.code.toLowerCase() === finalCode.toLowerCase())) {
      setFormError("Kode unit " + finalCode + " sudah dipakai. Pakai kode lain supaya catatan tidak tertukar.");
      return;
    }
    if (parseIdrInput(buy) <= 0) {
      setFormError("Harga modal wajib diisi lebih dari nol.");
      return;
    }
    if (!acquiredAt) {
      setFormError("Tanggal masuk wajib diisi.");
      return;
    }
    const anchor = modelOptions.find((r) => r.storageGb === storageGb) ?? modelOptions[0];
    const unit: InventoryUnit = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      code: finalCode,
      model,
      storageGb: anchor ? anchor.storageGb : storageGb,
      buyPriceIdr: parseIdrInput(buy),
      extraCostIdr: parseIdrInput(extra),
      targetSellPriceIdr: parseIdrInput(target),
      acquiredAt,
      status,
      soldPriceIdr: null,
      soldAt: null,
    };
    props.setUnits([...props.units, unit]);
    setCode("");
    setBuy("");
    setExtra("");
    setTarget("");
    setFormError(null);
  }

  function markSold(unit: InventoryUnit) {
    const price = parseIdrInput(sellPrice);
    if (price <= 0) {
      setFormError("Isi harga jual unit " + unit.code + " lebih dari nol sebelum menandai terjual.");
      return;
    }
    props.setUnits(
      props.units.map((u) =>
        u.id === unit.id
          ? { ...u, status: "sold" as UnitStatus, soldPriceIdr: price, soldAt: todayIso }
          : u
      )
    );
    setSellingId(null);
    setSellPrice("");
    setFormError(null);
  }

  function removeUnit(unit: InventoryUnit) {
    props.setUnits(props.units.filter((u) => u.id !== unit.id));
    setConfirmDeleteId(null);
  }

  const statusLabel: Record<UnitStatus, string> = {
    available: "Tersedia",
    reserved: "Dipesan",
    sold: "Terjual",
  };

  return (
    <section className="panel" aria-label="Stok saya">
      <div className="section-head">
        <span className="section-number" aria-hidden="true">05</span>
        <div>
          <h2>Catatan unit di etalase</h2>
          <p className="sub">
            Satu baris untuk satu unit fisik. Tersimpan di browser ini saja, mulai dari
            kosong, dan IMEI lengkap tidak diminta.
          </p>
        </div>
      </div>

      <form className="sheet" onSubmit={addUnit}>
        <div className="grid2">
          <div className="field">
            <label htmlFor="inv-code">Kode unit</label>
            <input
              id="inv-code"
              placeholder="Contoh: A001, kosongkan untuk kode otomatis"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="inv-model">Model</label>
            <select
              id="inv-model"
              value={model}
              onChange={(e) => {
                setModel(e.target.value);
                const first = seed.find((r) => r.model === e.target.value);
                if (first) setStorageGb(first.storageGb);
              }}
            >
              {models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="inv-storage">Storage</label>
            <select
              id="inv-storage"
              value={(modelOptions.find((r) => r.storageGb === storageGb) ?? modelOptions[0])?.storageGb ?? ""}
              onChange={(e) => setStorageGb(Number(e.target.value))}
            >
              {modelOptions.map((r) => (
                <option key={r.storageGb} value={r.storageGb}>
                  {formatStorage(r.storageGb)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="inv-date">Tanggal masuk</label>
            <input
              id="inv-date"
              type="date"
              value={acquiredAt}
              onChange={(e) => setAcquiredAt(e.target.value)}
            />
          </div>
          <MoneyField id="inv-buy" label="Modal beli (Rp)" value={buy} onChange={setBuy} />
          <MoneyField id="inv-extra" label="Biaya tambahan (Rp)" value={extra} onChange={setExtra} />
          <MoneyField id="inv-target" label="Target harga lepas (Rp)" value={target} onChange={setTarget} />
          <div className="field">
            <label htmlFor="inv-status">Status</label>
            <select
              id="inv-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as UnitStatus)}
            >
              <option value="available">Tersedia</option>
              <option value="reserved">Dipesan</option>
            </select>
          </div>
        </div>
        {formError && (
          <p className="error" role="alert">
            {formError}
          </p>
        )}
        <p className="action-line">
          <button className="primary" type="submit">
            Tambah unit ke stok
          </button>
        </p>
      </form>

      {!props.loaded ? (
        <p className="empty">
          <strong>Memuat stok lokal</strong>
          Sebentar, membaca catatan dari browser ini.
        </p>
      ) : sorted.length === 0 ? (
        <p className="empty">
          <strong>Stok masih kosong</strong>
          Belum ada unit tercatat. Tambah unit pertama lewat formulir di atas, lalu
          modal tertahan dan stok terlama akan muncul di Ringkasan.
        </p>
      ) : (
        sorted.map((unit) => (
          <article className="unit" key={unit.id}>
            <div className="unit-head">
              <div>
                <span className="unit-title">
                  {unit.model} {formatStorage(unit.storageGb)}
                </span>{" "}
                <span className="unit-code">Kode {unit.code}</span>
              </div>
              <span className={"badge " + unit.status}>{statusLabel[unit.status]}</span>
            </div>
            <div className="rows">
              <div className="kv">
                <span className="k">Total modal</span>
                <span className="v">{formatIdr(unitCapitalIdr(unit))}</span>
              </div>
              <div className="kv">
                <span className="k">Target lepas</span>
                <span className="v">
                  {unit.targetSellPriceIdr > 0 ? formatIdr(unit.targetSellPriceIdr) : "Belum diisi"}
                </span>
              </div>
              <div className="kv">
                <span className="k">Masuk stok</span>
                <span className="v">
                  {unit.acquiredAt}
                  {unit.status !== "sold"
                    ? ", " + daysInStock(unit.acquiredAt, new Date()) + " hari"
                    : ""}
                </span>
              </div>
              {unit.status === "sold" && unit.soldPriceIdr !== null && (
                <div className="kv">
                  <span className="k">Terjual {unit.soldAt ?? ""}</span>
                  <span className="v">
                    {formatIdr(unit.soldPriceIdr)}, profit {formatIdr(unitRealizedProfitIdr(unit))}
                  </span>
                </div>
              )}
            </div>

            {sellingId === unit.id ? (
              <div className="sell-row">
                <MoneyField
                  id={"sell-" + unit.id}
                  label={"Harga jual unit " + unit.code + " (Rp)"}
                  value={sellPrice}
                  onChange={setSellPrice}
                />
                <button className="primary" onClick={() => markSold(unit)}>
                  Simpan penjualan
                </button>
                <button className="ghost" onClick={() => setSellingId(null)}>
                  Batal
                </button>
              </div>
            ) : confirmDeleteId === unit.id ? (
              <div className="unit-actions">
                <span className="confirm-text">
                  Hapus unit {unit.code} dari catatan?
                </span>
                <button className="danger solid" onClick={() => removeUnit(unit)}>
                  Ya, hapus
                </button>
                <button className="ghost" onClick={() => setConfirmDeleteId(null)}>
                  Batal
                </button>
              </div>
            ) : (
              <div className="unit-actions">
                {unit.status !== "sold" && (
                  <button
                    className="ghost"
                    onClick={() => {
                      setSellingId(unit.id);
                      setSellPrice(unit.targetSellPriceIdr > 0 ? String(unit.targetSellPriceIdr) : "");
                    }}
                  >
                    Tandai terjual
                  </button>
                )}
                <button className="danger" onClick={() => setConfirmDeleteId(unit.id)}>
                  Hapus unit
                </button>
              </div>
            )}
          </article>
        ))
      )}
    </section>
  );
}
