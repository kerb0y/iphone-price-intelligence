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
import {
  INVENTORY_CSV_TEMPLATE,
  inventoryToCsv,
  mergeTransactions,
  normalizeSupplierInput,
  normalizeUnit,
  purchaseTransaction,
  saleTransaction,
  upsertTransactions,
  validateInventoryCsv,
  validateSupplier,
  type InventoryCsvPreview,
  type LocalTransaction,
  type Supplier,
} from "@/lib/foundation";
import {
  anchorConfidence,
  anomaliesForAnchor,
  auditPriceAnchors,
  decisionRange,
  pricePositionComparisons,
  storageSteps,
  summarizeStockAging,
  summarizeSuppliers,
  type PriceAnomaly,
  type StockAction,
  type StockAgeLevel,
} from "@/lib/intelligence";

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
const SUPPLIER_STORAGE_KEY = "ipi-suppliers-v1";
const TRANSACTION_STORAGE_KEY = "ipi-transactions-v1";
const catalog = seed.reduce<Record<string, number[]>>((acc, row) => {
  acc[row.model] = [...(acc[row.model] ?? []), row.storageGb];
  return acc;
}, {});
const priceAnomalies = auditPriceAnchors(seed);
const confidence = anchorConfidence();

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


function formatPercent(value: number): string {
  const sign = value > 0 ? "+" : "";
  return sign + value.toFixed(1).replace(".", ",") + "%";
}

function formatSignedIdr(value: number): string {
  if (value > 0) return "+" + formatIdr(value);
  if (value < 0) return "-" + formatIdr(-value);
  return formatIdr(0);
}

function anomalyReason(anomaly: PriceAnomaly): string {
  if (anomaly.kind === "storage_not_higher") {
    return (
      "Storage lebih besar tidak lebih mahal. " +
      anomaly.model +
      " " +
      formatStorage(anomaly.storageGb) +
      " " +
      formatIdr(anomaly.priceIdr) +
      ", sedangkan " +
      formatStorage(anomaly.comparisonStorageGb) +
      " " +
      formatIdr(anomaly.comparisonPriceIdr) +
      "."
    );
  }
  return (
    "Varian Pro lebih rendah dari reguler. " +
    anomaly.model +
    " " +
    formatStorage(anomaly.storageGb) +
    " " +
    formatIdr(anomaly.priceIdr) +
    ", sedangkan " +
    anomaly.comparisonModel +
    " " +
    formatStorage(anomaly.comparisonStorageGb) +
    " " +
    formatIdr(anomaly.comparisonPriceIdr) +
    "."
  );
}

const stockLevelLabel: Record<StockAgeLevel, string> = {
  baru: "Baru",
  pantau: "Pantau",
  perhatian: "Perlu perhatian",
  prioritas: "Prioritas lepas",
  tidak_diketahui: "Umur belum diketahui",
};

const stockActionLabel: Record<StockAction, string> = {
  tahan_harga: "Tahan harga",
  cek_ulang_target: "Cek ulang target",
  pertimbangkan_turunkan_target: "Pertimbangkan turunkan target",
};

export default function Page() {
  const [tab, setTab] = useState<Tab>("ringkasan");
  const [units, setUnits] = useState<InventoryUnit[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [transactions, setTransactions] = useState<LocalTransaction[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setUnits(parsed.map((unit) => normalizeUnit(unit)));
      }
      const rawSuppliers = window.localStorage.getItem(SUPPLIER_STORAGE_KEY);
      if (rawSuppliers) {
        const parsed = JSON.parse(rawSuppliers);
        if (Array.isArray(parsed)) setSuppliers(parsed as Supplier[]);
      }
      const rawTransactions = window.localStorage.getItem(TRANSACTION_STORAGE_KEY);
      if (rawTransactions) {
        const parsed = JSON.parse(rawTransactions);
        if (Array.isArray(parsed)) setTransactions(parsed as LocalTransaction[]);
      }
    } catch {
      setStorageError("Catatan lokal tidak bisa dibaca dari browser ini. Data lama tidak diubah.");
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

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(SUPPLIER_STORAGE_KEY, JSON.stringify(suppliers));
      window.localStorage.setItem(TRANSACTION_STORAGE_KEY, JSON.stringify(transactions));
    } catch {
      setStorageError("Supplier atau riwayat transaksi tidak bisa disimpan di browser ini.");
    }
  }, [suppliers, transactions, loaded]);

  const summary = useMemo(() => summarizeInventory(units, new Date()), [units]);
  const visibleTransactions = useMemo(
    () => mergeTransactions(units, transactions),
    [units, transactions]
  );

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
          Jangkar harga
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
          <Dashboard
            summary={summary}
            units={units}
            loaded={loaded}
            transactions={visibleTransactions}
            goStok={() => setTab("stok")}
          />
        )}
        {tab === "referensi" && <ReferenceList />}
        {tab === "analyzer" && <Analyzer />}
        {tab === "profit" && <ProfitCalculator />}
          {tab === "stok" && (
            <Inventory
              units={units}
              setUnits={setUnits}
              suppliers={suppliers}
              setSuppliers={setSuppliers}
              transactions={transactions}
              setTransactions={setTransactions}
              visibleTransactions={visibleTransactions}
              loaded={loaded}
            />
          )}
        </main>
      </div>

      <footer className="foot">
        <p>
          Referensi seed: estimasi jual cepat pihak ketiga, status Resmi, diambil{" "}
          {capturedLabel}. Kondisi fisik, battery health, dan kelengkapan tidak
          dispesifikasikan sumbernya, jadi angka ini jangkar awal, bukan harga pasar
          pasti.
        </p>
        <p>
          Slice Foundation dan intelligence lokal: stok, supplier, dan riwayat transaksi tersimpan
          di browser ini saja. Belum ada akun, database server, atau sinkronisasi
          antarperangkat.
        </p>
      </footer>
    </div>
  );
}

function Dashboard(props: {
  summary: ReturnType<typeof summarizeInventory>;
  units: InventoryUnit[];
  loaded: boolean;
  transactions: LocalTransaction[];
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
          <StockAgingPanel units={props.units} compact goStok={props.goStok} />
          <TransactionHistory transactions={props.transactions.slice(0, 5)} compact />
          <p className="source-line">
            Jangkar berasal dari estimasi jual cepat pihak ketiga, status Resmi, diambil{" "}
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


function StockAgingPanel(props: {
  units: InventoryUnit[];
  compact?: boolean;
  goStok?: () => void;
}) {
  const aging = useMemo(
    () => summarizeStockAging(props.units, seed, new Date()),
    [props.units]
  );
  const shown = props.compact ? aging.priority.slice(0, 3) : aging.priority;

  return (
    <div className="intelligence-block">
      <div className="intelligence-head">
        <div>
          <h3>{props.compact ? "Stok yang mulai mengendap" : "Prioritas lepas duluan"}</h3>
          <p className="sub">
            Hanya unit tersedia. Urutan dari umur paling lama, lalu modal paling besar.
            Saran tidak mengubah harga secara otomatis.
          </p>
        </div>
        {props.compact && props.goStok && aging.priority.length > 0 && (
          <button className="ghost" onClick={props.goStok}>
            Lihat detail stok
          </button>
        )}
      </div>

      {aging.priority.length === 0 ? (
        <p className="empty compact-empty">
          <strong>Belum ada stok tersedia untuk diprioritaskan</strong>
          Catat unit tersedia lebih dulu. Setelah itu umur, modal tertahan, dan
          selisih target terhadap jangkar akan dihitung dari catatanmu.
        </p>
      ) : (
        <>
          <div className="aging-buckets" aria-label="Modal stok tersedia menurut umur">
            {aging.buckets.map((bucket) => (
              <div className={"aging-bucket " + bucket.level} key={bucket.level}>
                <span>{bucket.label}</span>
                <strong>{bucket.count} unit</strong>
                <span>{formatIdr(bucket.capitalIdr)}</span>
              </div>
            ))}
            {aging.unknownCount > 0 && (
              <div className="aging-bucket tidak_diketahui">
                <span>Tanggal masuk belum valid</span>
                <strong>{aging.unknownCount} unit</strong>
                <span>{formatIdr(aging.unknownCapitalIdr)}</span>
              </div>
            )}
          </div>

          <ol className="priority-list">
            {shown.map((item, index) => (
              <li key={item.unit.id}>
                <div className="priority-rank" aria-hidden="true">
                  {index + 1}
                </div>
                <div className="priority-body">
                  <div className="priority-title">
                    <strong>
                      {item.unit.model} {formatStorage(item.unit.storageGb)}
                    </strong>
                    <span>Kode {item.unit.code}</span>
                    <span className={"age-badge " + item.level}>
                      {item.ageDays === null
                        ? stockLevelLabel[item.level]
                        : item.ageDays + " hari, " + stockLevelLabel[item.level]}
                    </span>
                  </div>
                  <div className="rows">
                    <div className="kv">
                      <span className="k">Modal tertahan</span>
                      <span className="v">{formatIdr(item.capitalIdr)}</span>
                    </div>
                    <div className="kv">
                      <span className="k">Target lepas</span>
                      <span className="v">
                        {item.unit.targetSellPriceIdr > 0
                          ? formatIdr(item.unit.targetSellPriceIdr)
                          : "Belum diisi"}
                      </span>
                    </div>
                    <div className="kv">
                      <span className="k">Jangkar model dan storage sama</span>
                      <span className="v">
                        {item.anchor ? formatIdr(item.anchor.priceIdr) : "Tidak ada"}
                      </span>
                    </div>
                    {!props.compact && (
                      <div className="kv">
                        <span className="k">Selisih target terhadap jangkar</span>
                        <span className="v">
                          {item.targetDifferenceIdr !== null &&
                          item.targetDifferencePercent !== null
                            ? formatSignedIdr(item.targetDifferenceIdr) +
                              " (" +
                              formatPercent(item.targetDifferencePercent) +
                              ")"
                            : "Belum bisa dihitung"}
                        </span>
                      </div>
                    )}
                  </div>
                  <p className="stock-action">
                    <strong>{stockActionLabel[item.action]}.</strong> Alasannya{" "}
                    {item.actionReason}.
                  </p>
                </div>
              </li>
            ))}
          </ol>
          {props.compact && aging.priority.length > shown.length && (
            <p className="sub">
              Dan {aging.priority.length - shown.length} unit tersedia lainnya di tab Stok.
            </p>
          )}
          <p className="sub">
            Ambang saran: target di atas jangkar setelah 60 hari, atau lebih dari 5%
            di atas jangkar setelah 30 hari, masuk pertimbangan turun. Target lebih
            dari 15% di atas jangkar sebelum 14 hari cukup dicek ulang. Di luar itu,
            umur 30 hari ke atas tetap dicek kondisi dan kanal jualnya sebelum harga
            dipotong.
          </p>
        </>
      )}
    </div>
  );
}

function ReferenceList() {
  const [query, setQuery] = useState("");
  const [storage, setStorage] = useState<string>("all");
  const [sort, setSort] = useState<string>("model");
  const [readModel, setReadModel] = useState("iPhone 13");
  const readOptions = seed.filter((row) => row.model === readModel);
  const [readStorageGb, setReadStorageGb] = useState(128);
  const readAnchor =
    readOptions.find((row) => row.storageGb === readStorageGb) ?? readOptions[0];
  const readSteps = storageSteps(seed, readModel);
  const readComparisons = readAnchor
    ? pricePositionComparisons(seed, readAnchor.model, readAnchor.storageGb)
    : [];
  const relationLabel = {
    previous_generation: "Generasi sebelumnya, varian dan storage sama",
    next_generation: "Generasi berikutnya, varian dan storage sama",
    lower_variant: "Varian terdekat di bawahnya",
    higher_variant: "Varian terdekat di atasnya",
  } as const;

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
            {seed.length} estimasi jual cepat pihak ketiga, status Resmi, diambil{" "}
            {capturedLabel}. Kondisi tidak dispesifikasikan. Sesuaikan lagi dengan unit
            yang ada di tangan.
          </p>
        </div>
      </div>

      <div className="audit-block">
        <div className="intelligence-head">
          <div>
            <h3>Audit jangkar: {priceAnomalies.length} temuan perlu cek</h3>
            <p className="sub">
              Data tidak diubah atau dihapus. Aturannya sempit: storage lebih besar
              tidak boleh sama atau lebih rendah dari storage tepat di bawahnya dalam
              model yang sama, dan varian Pro tidak boleh lebih rendah dari reguler
              pada generasi serta storage yang sama.
            </p>
          </div>
          <span className="confidence-badge">{confidence.label}</span>
        </div>
        <p className="sub">
          Keyakinan rendah karena {confidence.reasons.join(", ")}. Ini bukan harga
          pasar pasti dan bukan tren waktu, karena baru ada satu snapshot.
        </p>
        <ul className="anomaly-list">
          {priceAnomalies.map((anomaly) => (
            <li key={anomaly.id}>
              <div>
                <strong>
                  {anomaly.model} {formatStorage(anomaly.storageGb)}
                </strong>
                <span>{anomalyReason(anomaly)}</span>
              </div>
              <span className="check-badge">Perlu cek</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="sheet read-model">
        <h3>Baca satu model</h3>
        <div className="grid2">
          <div className="field">
            <label htmlFor="read-model">Model yang dibaca</label>
            <select
              id="read-model"
              value={readModel}
              onChange={(event) => {
                setReadModel(event.target.value);
                const first = seed.find((row) => row.model === event.target.value);
                if (first) setReadStorageGb(first.storageGb);
              }}
            >
              {models.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="read-storage">Storage untuk posisi harga</label>
            <select
              id="read-storage"
              value={readAnchor?.storageGb ?? ""}
              onChange={(event) => setReadStorageGb(Number(event.target.value))}
            >
              {readOptions.map((row) => (
                <option key={row.storageGb} value={row.storageGb}>
                  {formatStorage(row.storageGb)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <h4>Selisih antar-storage {readModel}</h4>
        {readSteps.length === 0 ? (
          <p className="sub">Model ini hanya punya satu storage pada snapshot, jadi belum ada selisih yang bisa dihitung.</p>
        ) : (
          <div className="rows">
            {readSteps.map((step) => (
              <div className="kv" key={step.fromStorageGb + "-" + step.toStorageGb}>
                <span className="k">
                  {formatStorage(step.fromStorageGb)} ke {formatStorage(step.toStorageGb)}
                </span>
                <span className="v">
                  {formatSignedIdr(step.differenceIdr)} ({formatPercent(step.differencePercent)})
                </span>
              </div>
            ))}
          </div>
        )}

        <h4>
          Posisi {readAnchor?.model} {readAnchor ? formatStorage(readAnchor.storageGb) : ""}
        </h4>
        {readComparisons.length === 0 ? (
          <p className="sub">
            Tidak ada tetangga generasi atau varian yang sebanding pada storage ini
            di snapshot. Posisi tidak dipaksakan.
          </p>
        ) : (
          <div className="rows">
            {readComparisons.map((comparison) => (
              <div className="kv" key={comparison.relation + comparison.model}>
                <span className="k">
                  {relationLabel[comparison.relation]}: {comparison.model}{" "}
                  {formatStorage(comparison.storageGb)} {formatIdr(comparison.priceIdr)}
                </span>
                <span className="v">
                  {formatSignedIdr(comparison.differenceIdr)} (
                  {formatPercent(comparison.differencePercent)})
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="sub">
          Selisih positif berarti model yang dibaca lebih tinggi dari pembanding.
          Persen dihitung dari harga pembanding. {confidence.label}: baru satu
          jangkar estimasi jual cepat dengan kondisi tidak dispesifikasikan.
        </p>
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
          {rows.map((r) => {
            const involved = anomaliesForAnchor(priceAnomalies, r.model, r.storageGb);
            return (
              <li key={r.model + "-" + r.storageGb}>
                <div>
                  <div className="model">
                    {r.model} {formatStorage(r.storageGb)}
                    {involved.length > 0 && <span className="check-badge inline">Perlu cek</span>}
                  </div>
                  <div className="meta">Jual cepat, Resmi, kondisi belum dirinci</div>
                </div>
                <div className="price">{formatIdr(r.priceIdr)}</div>
              </li>
            );
          })}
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
  const range = anchor
    ? decisionRange({
        anchorPriceIdr: anchor.priceIdr,
        directCostIdr: parseIdrInput(direct),
        targetProfitIdr: parseIdrInput(target),
        riskReserveIdr: parseIdrInput(risk),
      })
    : null;
  const selectedAnomalies = anchor
    ? anomaliesForAnchor(priceAnomalies, anchor.model, anchor.storageGb)
    : [];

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
            Masukkan penawaran penjual. Batas aman dihitung dari jangkar harga,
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
            {selectedAnomalies.length > 0 && (
              <div className="anomaly-warning" role="alert">
                <strong>Jangkar pilihan ini masuk audit perlu cek.</strong>
                {selectedAnomalies.map((anomaly) => (
                  <span key={anomaly.id}>{anomalyReason(anomaly)}</span>
                ))}
                <span>
                  Angka tetap dihitung dari jangkar apa adanya. Cek unit dan harga
                  pembanding lain sebelum mengambil keputusan.
                </span>
              </div>
            )}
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
                <span className="k">Jangkar harga</span>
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
            {range && (
              <div className="decision-range">
                <h4>Rentang keputusan dari asumsimu</h4>
                <div className="rows">
                  <div className="kv">
                    <span className="k">Batas aman, target dan cadangan dipertahankan</span>
                    <span className="v">{formatIdr(range.safeLimitIdr)}</span>
                  </div>
                  <div className="kv">
                    <span className="k">Target tetap, cadangan risiko dilepas</span>
                    <span className="v">{formatIdr(range.targetWithoutRiskIdr)}</span>
                  </div>
                  <div className="kv">
                    <span className="k">Titik impas terhadap jangkar setelah biaya</span>
                    <span className="v">{formatIdr(range.anchorBreakEvenIdr)}</span>
                  </div>
                </div>
                <p className="sub">
                  Ini rentang skenario dari target dan cadangan yang kamu isi, bukan
                  rentang harga pasar. {confidence.label}: baru satu jangkar estimasi
                  jual cepat dengan kondisi tidak dispesifikasikan.
                </p>
              </div>
            )}
            <ul className="assumptions">
              <li>
                Jangkar adalah estimasi jual cepat {anchor.model}{" "}
                {formatStorage(anchor.storageGb)} status Resmi, diambil{" "}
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

function makeId(prefix: string): string {
  return prefix + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function downloadTextFile(filename: string, text: string) {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function TransactionHistory(props: { transactions: LocalTransaction[]; compact?: boolean }) {
  const originLabel = {
    recorded: "Tercatat",
    derived: "Diturunkan dari catatan unit lama",
    imported: "Dari impor CSV",
  } as const;
  return (
    <div className="history-block">
      <h3>{props.compact ? "Transaksi terakhir" : "Riwayat transaksi"}</h3>
      {props.transactions.length === 0 ? (
        <p className="empty compact-empty">
          <strong>Belum ada transaksi</strong>
          Pembelian muncul saat unit dicatat. Penjualan muncul saat unit ditandai
          terjual. Data lama hanya ditampilkan bila tanggal dan nominalnya ada.
        </p>
      ) : (
        <ul className="transaction-list">
          {props.transactions.map((transaction) => (
            <li key={transaction.id}>
              <div>
                <strong>
                  {transaction.type === "purchase" ? "Pembelian" : "Penjualan"} unit{" "}
                  {transaction.unitCode}
                </strong>
                <span>
                  {transaction.date}. {originLabel[transaction.origin]}.
                  {transaction.type === "sale" && transaction.profitIdr !== null
                    ? " Profit " + formatIdr(transaction.profitIdr) + "."
                    : ""}
                </span>
              </div>
              <strong>{formatIdr(transaction.amountIdr)}</strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SupplierManager(props: {
  suppliers: Supplier[];
  setSuppliers: (suppliers: Supplier[]) => void;
  units: InventoryUnit[];
  setUnits: (units: InventoryUnit[]) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [qualityNote, setQualityNote] = useState("");
  const [paymentTermsNote, setPaymentTermsNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const intelligenceBySupplier = new Map(
    summarizeSuppliers(props.suppliers, props.units).map((item) => [
      item.supplier.id,
      item,
    ])
  );

  function resetForm() {
    setEditingId(null);
    setName("");
    setCity("");
    setQualityNote("");
    setPaymentTermsNote("");
    setError(null);
  }

  function saveSupplier(e: React.FormEvent) {
    e.preventDefault();
    const input = normalizeSupplierInput({ name, city, qualityNote, paymentTermsNote });
    const validationError = validateSupplier(input, props.suppliers, editingId);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (editingId) {
      props.setSuppliers(
        props.suppliers.map((supplier) =>
          supplier.id === editingId ? { ...supplier, ...input } : supplier
        )
      );
    } else {
      props.setSuppliers([...props.suppliers, { id: makeId("supplier"), ...input }]);
    }
    resetForm();
  }

  function startEdit(supplier: Supplier) {
    setEditingId(supplier.id);
    setName(supplier.name);
    setCity(supplier.city);
    setQualityNote(supplier.qualityNote);
    setPaymentTermsNote(supplier.paymentTermsNote);
    setError(null);
    setConfirmDeleteId(null);
  }

  function removeSupplier(supplier: Supplier) {
    props.setUnits(
      props.units.map((unit) =>
        unit.supplierId === supplier.id ? { ...unit, supplierId: null } : unit
      )
    );
    props.setSuppliers(props.suppliers.filter((item) => item.id !== supplier.id));
    if (editingId === supplier.id) resetForm();
    setConfirmDeleteId(null);
  }

  return (
    <details className="sheet disclosure" open>
      <summary>Supplier lokal ({props.suppliers.length})</summary>
      <p className="sub">
        Catat nama, kota, kualitas unit yang biasa datang, dan tempo pembayaran.
        Kontak, rekening, dan IMEI lengkap tidak diminta.
      </p>
      <form onSubmit={saveSupplier}>
        <div className="grid2">
          <div className="field">
            <label htmlFor="supplier-name">Nama supplier</label>
            <input
              id="supplier-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Toko langganan Roxy"
            />
          </div>
          <div className="field">
            <label htmlFor="supplier-city">Kota</label>
            <input
              id="supplier-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Contoh: Jakarta"
            />
          </div>
          <div className="field">
            <label htmlFor="supplier-quality">Catatan kualitas</label>
            <textarea
              id="supplier-quality"
              value={qualityNote}
              onChange={(e) => setQualityNote(e.target.value)}
              placeholder="Contoh: BH biasanya 88 persen ke atas, fullset"
              rows={3}
            />
          </div>
          <div className="field">
            <label htmlFor="supplier-terms">Catatan tempo pembayaran</label>
            <textarea
              id="supplier-terms"
              value={paymentTermsNote}
              onChange={(e) => setPaymentTermsNote(e.target.value)}
              placeholder="Contoh: lunas saat ambil, kadang tempo 3 hari"
              rows={3}
            />
          </div>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="unit-actions">
          <button className="primary" type="submit">
            {editingId ? "Simpan perubahan supplier" : "Tambah supplier"}
          </button>
          {editingId && (
            <button className="ghost" type="button" onClick={resetForm}>
              Batal edit
            </button>
          )}
        </div>
      </form>

      {props.suppliers.length === 0 ? (
        <p className="empty compact-empty">
          <strong>Belum ada supplier</strong>
          Tambah supplier pertama supaya unit bisa ditandai asal belinya.
        </p>
      ) : (
        <div className="supplier-list">
          {[...props.suppliers]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((supplier) => {
              const unitCount = props.units.filter(
                (unit) => unit.supplierId === supplier.id
              ).length;
              const intelligence = intelligenceBySupplier.get(supplier.id);
              return (
                <article className="supplier" key={supplier.id}>
                  <div className="unit-head">
                    <div>
                      <span className="unit-title">{supplier.name}</span>{" "}
                      <span className="unit-code">
                        {supplier.city || "Kota belum diisi"}, {unitCount} unit
                      </span>
                    </div>
                  </div>
                  <div className="rows">
                    <div className="kv">
                      <span className="k">Kualitas</span>
                      <span className="v">{supplier.qualityNote || "Belum dicatat"}</span>
                    </div>
                    <div className="kv">
                      <span className="k">Tempo pembayaran</span>
                      <span className="v">{supplier.paymentTermsNote || "Belum dicatat"}</span>
                    </div>
                  </div>
                  {intelligence ? (
                    <div className="supplier-metrics" aria-label={"Catatan transaksi " + supplier.name}>
                      <div className="rows">
                        <div className="kv">
                          <span className="k">Unit dibeli tercatat</span>
                          <span className="v">{intelligence.boughtCount} unit</span>
                        </div>
                        <div className="kv">
                          <span className="k">Unit terjual</span>
                          <span className="v">{intelligence.soldCount} unit</span>
                        </div>
                        <div className="kv">
                          <span className="k">Profit terealisasi</span>
                          <span className="v">{formatIdr(intelligence.realizedProfitIdr)}</span>
                        </div>
                        <div className="kv">
                          <span className="k">Rata-rata hari sampai terjual</span>
                          <span className="v">
                            {intelligence.averageDaysToSell === null
                              ? "Belum ada penjualan bertanggal valid"
                              : intelligence.averageDaysToSell.toFixed(1).replace(".", ",") + " hari"}
                          </span>
                        </div>
                        <div className="kv">
                          <span className="k">Modal stok tersedia dari supplier ini</span>
                          <span className="v">{formatIdr(intelligence.availableCapitalIdr)}</span>
                        </div>
                      </div>
                      <p className="sub">
                        Dihitung hanya dari unit lokal yang terhubung ke supplier ini.
                        Tidak ada skor kualitas buatan.
                      </p>
                    </div>
                  ) : (
                    <p className="sub">
                      Belum ada unit yang terhubung ke supplier ini, jadi belum ada
                      metrik transaksi yang bisa dihitung.
                    </p>
                  )}
                  {confirmDeleteId === supplier.id ? (
                    <div className="unit-actions">
                      <span className="confirm-text">
                        Hapus {supplier.name}? {unitCount} unit akan dilepas dari supplier ini.
                      </span>
                      <button className="danger solid" onClick={() => removeSupplier(supplier)}>
                        Ya, hapus supplier
                      </button>
                      <button className="ghost" onClick={() => setConfirmDeleteId(null)}>
                        Batal
                      </button>
                    </div>
                  ) : (
                    <div className="unit-actions">
                      <button className="ghost" onClick={() => startEdit(supplier)}>
                        Edit supplier
                      </button>
                      <button className="danger" onClick={() => setConfirmDeleteId(supplier.id)}>
                        Hapus supplier
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
        </div>
      )}
    </details>
  );
}

function CsvTools(props: {
  units: InventoryUnit[];
  setUnits: (units: InventoryUnit[]) => void;
  suppliers: Supplier[];
  setSuppliers: (suppliers: Supplier[]) => void;
  transactions: LocalTransaction[];
  setTransactions: (transactions: LocalTransaction[]) => void;
}) {
  const [preview, setPreview] = useState<InventoryCsvPreview | null>(null);
  const [fileName, setFileName] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  async function readFile(file: File | undefined) {
    setMessage(null);
    if (!file) return;
    const text = await file.text();
    setFileName(file.name);
    setPreview(
      validateInventoryCsv(
        text,
        props.units.map((unit) => unit.code),
        catalog,
        props.suppliers.map((supplier) => supplier.name)
      )
    );
  }

  function savePreview() {
    if (!preview || preview.drafts.length === 0) return;
    const suppliers = [...props.suppliers];
    const supplierByName = new Map(
      suppliers.map((supplier) => [supplier.name.toLowerCase(), supplier])
    );
    for (const name of preview.newSupplierNames) {
      const supplier: Supplier = {
        id: makeId("supplier"),
        name,
        city: "",
        qualityNote: "",
        paymentTermsNote: "",
      };
      suppliers.push(supplier);
      supplierByName.set(name.toLowerCase(), supplier);
    }
    const importedUnits: InventoryUnit[] = preview.drafts.map((draft) => ({
      id: makeId("unit"),
      code: draft.code,
      model: draft.model,
      storageGb: draft.storageGb,
      buyPriceIdr: draft.buyPriceIdr,
      extraCostIdr: draft.extraCostIdr,
      targetSellPriceIdr: draft.targetSellPriceIdr,
      acquiredAt: draft.acquiredAt,
      status: draft.status,
      soldPriceIdr: draft.soldPriceIdr,
      soldAt: draft.soldAt,
      supplierId: draft.supplierName
        ? supplierByName.get(draft.supplierName.toLowerCase())?.id ?? null
        : null,
    }));
    props.setSuppliers(suppliers);
    props.setUnits([...props.units, ...importedUnits]);
    props.setTransactions(
      upsertTransactions(props.transactions, [
        ...importedUnits.map((unit) => purchaseTransaction(unit, "imported")),
        ...importedUnits.map((unit) => saleTransaction(unit, "imported")),
      ])
    );
    setMessage(importedUnits.length + " unit dari CSV sudah disimpan ke stok lokal.");
    setPreview(null);
    setFileName("");
  }

  return (
    <details className="sheet disclosure">
      <summary>Impor dan ekspor CSV stok</summary>
      <p className="sub">
        Kolom wajib: code, model, storage_gb, buy_price_idr, acquired_at. Kolom
        pilihan: extra_cost_idr, target_sell_price_idr, status, supplier_name,
        sold_price_idr, sold_at. Uang ditulis bilangan bulat rupiah, tanggal
        YYYY-MM-DD, status available, reserved, atau sold.
      </p>
      <div className="unit-actions">
        <button
          className="ghost"
          onClick={() => downloadTextFile("template-stok.csv", INVENTORY_CSV_TEMPLATE)}
        >
          Unduh template CSV
        </button>
        <button
          className="ghost"
          onClick={() =>
            downloadTextFile(
              "stok-" + new Date().toISOString().slice(0, 10) + ".csv",
              inventoryToCsv(props.units, props.suppliers)
            )
          }
        >
          Ekspor stok saat ini
        </button>
      </div>
      <div className="field import-field">
        <label htmlFor="inventory-csv">Pilih file CSV untuk pratinjau</label>
        <input
          id="inventory-csv"
          type="file"
          accept=".csv,text/csv"
          onClick={(e) => {
            e.currentTarget.value = "";
          }}
          onChange={(e) => void readFile(e.target.files?.[0])}
        />
        <span className="hint">File belum disimpan sebelum kamu menekan tombol simpan.</span>
      </div>
      {message && (
        <p className="success" role="status">
          {message}
        </p>
      )}
      {preview && (
        <div className="preview" aria-live="polite">
          <h3>Pratinjau {fileName}</h3>
          <p>
            {preview.drafts.length} baris valid siap disimpan. {preview.errors.length}{" "}
            catatan validasi.
            {preview.newSupplierNames.length > 0
              ? " Supplier baru yang akan dibuat: " + preview.newSupplierNames.join(", ") + "."
              : ""}
          </p>
          {preview.drafts.length > 0 && (
            <ul className="preview-list">
              {preview.drafts.slice(0, 10).map((draft) => (
                <li key={draft.code}>
                  {draft.code}, {draft.model} {formatStorage(draft.storageGb)}, modal{" "}
                  {formatIdr(draft.buyPriceIdr + draft.extraCostIdr)}, {draft.status}
                  {draft.supplierName ? ", supplier " + draft.supplierName : ""}
                </li>
              ))}
            </ul>
          )}
          {preview.drafts.length > 10 && (
            <p className="sub">Dan {preview.drafts.length - 10} baris valid lainnya.</p>
          )}
          {preview.errors.length > 0 && (
            <ul className="error-list">
              {preview.errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          )}
          <div className="unit-actions">
            <button
              className="primary"
              onClick={savePreview}
              disabled={preview.drafts.length === 0}
            >
              Simpan {preview.drafts.length} baris valid
            </button>
            <button
              className="ghost"
              onClick={() => {
                setPreview(null);
                setFileName("");
              }}
            >
              Batal impor
            </button>
          </div>
        </div>
      )}
    </details>
  );
}

function Inventory(props: {
  units: InventoryUnit[];
  setUnits: (u: InventoryUnit[]) => void;
  suppliers: Supplier[];
  setSuppliers: (suppliers: Supplier[]) => void;
  transactions: LocalTransaction[];
  setTransactions: (transactions: LocalTransaction[]) => void;
  visibleTransactions: LocalTransaction[];
  loaded: boolean;
}) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [model, setModel] = useState("iPhone 13");
  const modelOptions = seed.filter((r) => r.model === model);
  const [storageGb, setStorageGb] = useState<number>(128);
  const [buy, setBuy] = useState("");
  const [extra, setExtra] = useState("");
  const [target, setTarget] = useState("");
  const [acquiredAt, setAcquiredAt] = useState(todayIso);
  const [status, setStatus] = useState<UnitStatus>("available");
  const [supplierId, setSupplierId] = useState("");
  const [soldPrice, setSoldPrice] = useState("");
  const [soldAt, setSoldAt] = useState(todayIso);
  const [supplierFilter, setSupplierFilter] = useState("all");
  const [formError, setFormError] = useState<string | null>(null);
  const [sellingId, setSellingId] = useState<string | null>(null);
  const [sellPrice, setSellPrice] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const supplierNameById = new Map(props.suppliers.map((supplier) => [supplier.id, supplier.name]));
  const filteredUnits = props.units.filter((unit) => {
    if (supplierFilter === "all") return true;
    if (supplierFilter === "none") return !unit.supplierId;
    return unit.supplierId === supplierFilter;
  });
  const sorted = [...filteredUnits].sort((a, b) => {
    if (a.status === "sold" && b.status !== "sold") return 1;
    if (b.status === "sold" && a.status !== "sold") return -1;
    return a.acquiredAt.localeCompare(b.acquiredAt);
  });

  function resetUnitForm() {
    setEditingId(null);
    setCode("");
    setModel("iPhone 13");
    setStorageGb(128);
    setBuy("");
    setExtra("");
    setTarget("");
    setAcquiredAt(todayIso);
    setStatus("available");
    setSupplierId("");
    setSoldPrice("");
    setSoldAt(todayIso);
    setFormError(null);
  }

  function startEdit(unit: InventoryUnit) {
    setEditingId(unit.id);
    setCode(unit.code);
    setModel(unit.model);
    setStorageGb(unit.storageGb);
    setBuy(String(unit.buyPriceIdr));
    setExtra(unit.extraCostIdr ? String(unit.extraCostIdr) : "");
    setTarget(unit.targetSellPriceIdr ? String(unit.targetSellPriceIdr) : "");
    setAcquiredAt(unit.acquiredAt);
    setStatus(unit.status);
    setSupplierId(unit.supplierId ?? "");
    setSoldPrice(unit.soldPriceIdr ? String(unit.soldPriceIdr) : "");
    setSoldAt(unit.soldAt ?? todayIso);
    setSellingId(null);
    setConfirmDeleteId(null);
    setFormError(null);
  }

  function saveUnit(e: React.FormEvent) {
    e.preventDefault();
    const finalCode = code.trim() || "U" + String(props.units.length + 1).padStart(3, "0");
    if (
      props.units.some(
        (unit) => unit.id !== editingId && unit.code.toLowerCase() === finalCode.toLowerCase()
      )
    ) {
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
    if (status === "sold" && (parseIdrInput(soldPrice) <= 0 || !soldAt)) {
      setFormError("Unit terjual wajib punya harga jual dan tanggal terjual.");
      return;
    }
    if (status === "sold" && soldAt < acquiredAt) {
      setFormError("Tanggal terjual tidak boleh sebelum tanggal masuk.");
      return;
    }
    const anchor = modelOptions.find((r) => r.storageGb === storageGb) ?? modelOptions[0];
    const unit: InventoryUnit = {
      id: editingId ?? makeId("unit"),
      code: finalCode,
      model,
      storageGb: anchor ? anchor.storageGb : storageGb,
      buyPriceIdr: parseIdrInput(buy),
      extraCostIdr: parseIdrInput(extra),
      targetSellPriceIdr: parseIdrInput(target),
      acquiredAt,
      status,
      soldPriceIdr: status === "sold" ? parseIdrInput(soldPrice) : null,
      soldAt: status === "sold" ? soldAt : null,
      supplierId: supplierId || null,
    };
    props.setUnits(
      editingId
        ? props.units.map((item) => (item.id === editingId ? unit : item))
        : [...props.units, unit]
    );
    let nextTransactions = props.transactions;
    if (status !== "sold") {
      nextTransactions = nextTransactions.filter(
        (transaction) => transaction.id !== "sale-" + unit.id
      );
    }
    props.setTransactions(
      upsertTransactions(nextTransactions, [purchaseTransaction(unit), saleTransaction(unit)])
    );
    resetUnitForm();
  }

  function markSold(unit: InventoryUnit) {
    const price = parseIdrInput(sellPrice);
    if (price <= 0) {
      setFormError("Isi harga jual unit " + unit.code + " lebih dari nol sebelum menandai terjual.");
      return;
    }
    const soldUnit: InventoryUnit = {
      ...unit,
      status: "sold",
      soldPriceIdr: price,
      soldAt: todayIso,
    };
    props.setUnits(props.units.map((item) => (item.id === unit.id ? soldUnit : item)));
    props.setTransactions(
      upsertTransactions(props.transactions, [
        purchaseTransaction(soldUnit),
        saleTransaction(soldUnit),
      ])
    );
    setSellingId(null);
    setSellPrice("");
    setFormError(null);
  }

  function removeUnit(unit: InventoryUnit) {
    props.setUnits(props.units.filter((item) => item.id !== unit.id));
    if (editingId === unit.id) resetUnitForm();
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

      <StockAgingPanel units={props.units} />

      <SupplierManager
        suppliers={props.suppliers}
        setSuppliers={props.setSuppliers}
        units={props.units}
        setUnits={props.setUnits}
      />

      <form className="sheet" onSubmit={saveUnit}>
        <h3>{editingId ? "Edit unit" : "Tambah unit"}</h3>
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
            <label htmlFor="inv-supplier">Supplier</label>
            <select
              id="inv-supplier"
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
            >
              <option value="">Tanpa supplier</option>
              {props.suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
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
              <option value="sold">Terjual</option>
            </select>
          </div>
          {status === "sold" && (
            <>
              <MoneyField
                id="inv-sold-price"
                label="Harga terjual (Rp)"
                value={soldPrice}
                onChange={setSoldPrice}
              />
              <div className="field">
                <label htmlFor="inv-sold-date">Tanggal terjual</label>
                <input
                  id="inv-sold-date"
                  type="date"
                  value={soldAt}
                  onChange={(e) => setSoldAt(e.target.value)}
                />
              </div>
            </>
          )}
        </div>
        {formError && (
          <p className="error" role="alert">
            {formError}
          </p>
        )}
        <div className="unit-actions">
          <button className="primary" type="submit">
            {editingId ? "Simpan perubahan unit" : "Tambah unit ke stok"}
          </button>
          {editingId && (
            <button className="ghost" type="button" onClick={resetUnitForm}>
              Batal edit
            </button>
          )}
        </div>
      </form>

      <CsvTools
        units={props.units}
        setUnits={props.setUnits}
        suppliers={props.suppliers}
        setSuppliers={props.setSuppliers}
        transactions={props.transactions}
        setTransactions={props.setTransactions}
      />

      <div className="field filter-field">
        <label htmlFor="supplier-filter">Tampilkan stok dari supplier</label>
        <select
          id="supplier-filter"
          value={supplierFilter}
          onChange={(e) => setSupplierFilter(e.target.value)}
        >
          <option value="all">Semua supplier</option>
          <option value="none">Tanpa supplier</option>
          {props.suppliers.map((supplier) => (
            <option key={supplier.id} value={supplier.id}>
              {supplier.name}
            </option>
          ))}
        </select>
      </div>

      {!props.loaded ? (
        <p className="empty">
          <strong>Memuat stok lokal</strong>
          Sebentar, membaca catatan dari browser ini.
        </p>
      ) : props.units.length === 0 ? (
        <p className="empty">
          <strong>Stok masih kosong</strong>
          Belum ada unit tercatat. Tambah unit pertama lewat formulir di atas atau
          impor CSV, lalu modal tertahan dan stok terlama akan muncul di Ringkasan.
        </p>
      ) : sorted.length === 0 ? (
        <p className="empty">
          <strong>Tidak ada unit dari pilihan supplier ini</strong>
          Ganti filter supplier untuk melihat unit lain.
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
                <span className="k">Supplier</span>
                <span className="v">
                  {unit.supplierId
                    ? supplierNameById.get(unit.supplierId) ?? "Supplier sudah dihapus"
                    : "Tanpa supplier"}
                </span>
              </div>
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
                <button className="ghost" onClick={() => startEdit(unit)}>
                  Edit unit
                </button>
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

      <TransactionHistory transactions={props.visibleTransactions.slice(0, 20)} />
      {props.visibleTransactions.length > 20 && (
        <p className="sub">
          Menampilkan 20 transaksi terbaru dari {props.visibleTransactions.length} catatan.
        </p>
      )}
    </section>
  );
}
