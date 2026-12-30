// Intelligence deterministik: audit jangkar, posisi harga, stok lama, dan
// agregasi supplier. Fungsi di file ini murni, tidak menyentuh DOM atau
// localStorage, dan tidak mengubah data sumber.

import {
  daysInStock,
  unitCapitalIdr,
  unitRealizedProfitIdr,
  type InventoryUnit,
} from "./analytics.ts";
import type { Supplier } from "./foundation.ts";

export interface PriceAnchor {
  model: string;
  storageGb: number;
  priceIdr: number;
}

export type PriceAnomalyKind = "storage_not_higher" | "pro_below_regular";

export interface PriceAnomaly {
  id: string;
  kind: PriceAnomalyKind;
  model: string;
  storageGb: number;
  priceIdr: number;
  comparisonModel: string;
  comparisonStorageGb: number;
  comparisonPriceIdr: number;
  // Harga subjek dikurangi harga pembanding. Nol atau negatif pada dua aturan
  // audit saat ini.
  differenceIdr: number;
}

function anchorKey(model: string, storageGb: number): string {
  return model + "|" + storageGb;
}

// Aturan audit sengaja sempit supaya mudah dijelaskan dan tidak menandai
// perbedaan harga yang masih wajar:
// 1. Dalam model yang sama, storage yang lebih besar tidak boleh berharga sama
//    atau lebih rendah dari storage tepat di bawahnya.
// 2. Varian Pro tidak boleh lebih rendah dari varian reguler pada generasi dan
//    storage yang sama. Pro Max tidak dibandingkan dengan reguler karena
//    lompatan variannya lebih besar dan datanya tidak selalu sebanding.
export function auditPriceAnchors(anchors: PriceAnchor[]): PriceAnomaly[] {
  const anomalies: PriceAnomaly[] = [];
  const byModel = new Map<string, PriceAnchor[]>();
  const byKey = new Map<string, PriceAnchor>();

  for (const anchor of anchors) {
    const rows = byModel.get(anchor.model) ?? [];
    rows.push(anchor);
    byModel.set(anchor.model, rows);
    byKey.set(anchorKey(anchor.model, anchor.storageGb), anchor);
  }

  for (const [model, rows] of byModel) {
    const sorted = [...rows].sort((a, b) => a.storageGb - b.storageGb);
    for (let index = 1; index < sorted.length; index += 1) {
      const lower = sorted[index - 1];
      const higher = sorted[index];
      if (higher.priceIdr <= lower.priceIdr) {
        anomalies.push({
          id:
            "storage-" +
            model +
            "-" +
            lower.storageGb +
            "-" +
            higher.storageGb,
          kind: "storage_not_higher",
          model: higher.model,
          storageGb: higher.storageGb,
          priceIdr: higher.priceIdr,
          comparisonModel: lower.model,
          comparisonStorageGb: lower.storageGb,
          comparisonPriceIdr: lower.priceIdr,
          differenceIdr: higher.priceIdr - lower.priceIdr,
        });
      }
    }
  }

  for (const anchor of anchors) {
    const match = anchor.model.match(/^iPhone (\d+) Pro$/);
    if (!match) continue;
    const regular = byKey.get(anchorKey("iPhone " + match[1], anchor.storageGb));
    if (regular && anchor.priceIdr < regular.priceIdr) {
      anomalies.push({
        id: "pro-" + anchor.model + "-" + anchor.storageGb,
        kind: "pro_below_regular",
        model: anchor.model,
        storageGb: anchor.storageGb,
        priceIdr: anchor.priceIdr,
        comparisonModel: regular.model,
        comparisonStorageGb: regular.storageGb,
        comparisonPriceIdr: regular.priceIdr,
        differenceIdr: anchor.priceIdr - regular.priceIdr,
      });
    }
  }

  return anomalies.sort((a, b) => {
    const byModelName = a.model.localeCompare(b.model, "id", { numeric: true });
    if (byModelName !== 0) return byModelName;
    return a.storageGb - b.storageGb;
  });
}

export function anomaliesForAnchor(
  anomalies: PriceAnomaly[],
  model: string,
  storageGb: number
): PriceAnomaly[] {
  return anomalies.filter(
    (anomaly) =>
      (anomaly.model === model && anomaly.storageGb === storageGb) ||
      (anomaly.comparisonModel === model &&
        anomaly.comparisonStorageGb === storageGb)
  );
}

export interface StorageStep {
  fromStorageGb: number;
  toStorageGb: number;
  fromPriceIdr: number;
  toPriceIdr: number;
  differenceIdr: number;
  differencePercent: number;
}

export function storageSteps(
  anchors: PriceAnchor[],
  model: string
): StorageStep[] {
  const rows = anchors
    .filter((anchor) => anchor.model === model)
    .sort((a, b) => a.storageGb - b.storageGb);
  const steps: StorageStep[] = [];
  for (let index = 1; index < rows.length; index += 1) {
    const from = rows[index - 1];
    const to = rows[index];
    const differenceIdr = to.priceIdr - from.priceIdr;
    steps.push({
      fromStorageGb: from.storageGb,
      toStorageGb: to.storageGb,
      fromPriceIdr: from.priceIdr,
      toPriceIdr: to.priceIdr,
      differenceIdr,
      differencePercent:
        from.priceIdr > 0 ? (differenceIdr / from.priceIdr) * 100 : 0,
    });
  }
  return steps;
}

export type PricePositionRelation =
  | "previous_generation"
  | "next_generation"
  | "lower_variant"
  | "higher_variant";

export interface PricePositionComparison {
  relation: PricePositionRelation;
  model: string;
  storageGb: number;
  priceIdr: number;
  differenceIdr: number;
  differencePercent: number;
}

interface ParsedModel {
  generation: number;
  variant: string;
}

function parseModel(model: string): ParsedModel | null {
  const match = model.match(/^iPhone (\d+)(?: (Mini|Plus|Pro Max|Pro|e))?$/);
  if (!match) return null;
  return { generation: Number(match[1]), variant: match[2] ?? "" };
}

function modelName(generation: number, variant: string): string {
  return "iPhone " + generation + (variant ? " " + variant : "");
}

// Posisi hanya dibandingkan dengan tetangga yang benar-benar ada di snapshot:
// generasi sebelum dan sesudah dengan varian/storage sama, serta varian
// terdekat pada generasi/storage sama. Varian e, Air, dan Duo tidak dipaksa
// masuk urutan varian karena posisinya tidak sebanding secara sederhana.
export function pricePositionComparisons(
  anchors: PriceAnchor[],
  model: string,
  storageGb: number
): PricePositionComparison[] {
  const selected = anchors.find(
    (anchor) => anchor.model === model && anchor.storageGb === storageGb
  );
  const parsed = parseModel(model);
  if (!selected || !parsed) return [];

  const byKey = new Map(
    anchors.map((anchor) => [anchorKey(anchor.model, anchor.storageGb), anchor])
  );
  const comparisons: PricePositionComparison[] = [];
  const add = (relation: PricePositionRelation, candidateModel: string) => {
    const candidate = byKey.get(anchorKey(candidateModel, storageGb));
    if (!candidate) return;
    const differenceIdr = selected.priceIdr - candidate.priceIdr;
    comparisons.push({
      relation,
      model: candidate.model,
      storageGb: candidate.storageGb,
      priceIdr: candidate.priceIdr,
      differenceIdr,
      differencePercent:
        candidate.priceIdr > 0
          ? (differenceIdr / candidate.priceIdr) * 100
          : 0,
    });
  };

  add(
    "previous_generation",
    modelName(parsed.generation - 1, parsed.variant)
  );
  add("next_generation", modelName(parsed.generation + 1, parsed.variant));

  const variantOrder = ["Mini", "", "Plus", "Pro", "Pro Max"];
  const variantIndex = variantOrder.indexOf(parsed.variant);
  if (variantIndex >= 0) {
    for (let index = variantIndex - 1; index >= 0; index -= 1) {
      const candidateModel = modelName(parsed.generation, variantOrder[index]);
      if (byKey.has(anchorKey(candidateModel, storageGb))) {
        add("lower_variant", candidateModel);
        break;
      }
    }
    for (let index = variantIndex + 1; index < variantOrder.length; index += 1) {
      const candidateModel = modelName(parsed.generation, variantOrder[index]);
      if (byKey.has(anchorKey(candidateModel, storageGb))) {
        add("higher_variant", candidateModel);
        break;
      }
    }
  }

  return comparisons;
}

export interface AnchorConfidence {
  level: "rendah";
  label: string;
  reasons: string[];
}

// Snapshot saat ini hanya satu jangkar estimasi jual cepat dengan kondisi
// tidak dispesifikasikan. Level tidak dinaikkan hanya karena jumlah modelnya
// banyak, karena itu bukan pembanding independen untuk kombinasi yang sama.
export function anchorConfidence(): AnchorConfidence {
  return {
    level: "rendah",
    label: "Keyakinan rendah",
    reasons: [
      "baru satu snapshot jangkar",
      "estimasi jual cepat, bukan harga transaksi",
      "kondisi fisik, battery health, dan kelengkapan tidak dispesifikasikan",
    ],
  };
}

export interface DecisionRange {
  safeLimitIdr: number;
  targetWithoutRiskIdr: number;
  anchorBreakEvenIdr: number;
}

// Rentang ini bukan rentang harga pasar. Tiga angka berasal dari asumsi yang
// dimasukkan pengguna sendiri: batas aman penuh, batas bila cadangan risiko
// dilepas tetapi target profit dipertahankan, dan titik impas terhadap
// jangkar setelah biaya langsung.
export function decisionRange(input: {
  anchorPriceIdr: number;
  directCostIdr: number;
  targetProfitIdr: number;
  riskReserveIdr: number;
}): DecisionRange {
  const anchorBreakEvenIdr = input.anchorPriceIdr - input.directCostIdr;
  return {
    safeLimitIdr:
      anchorBreakEvenIdr - input.targetProfitIdr - input.riskReserveIdr,
    targetWithoutRiskIdr: anchorBreakEvenIdr - input.targetProfitIdr,
    anchorBreakEvenIdr,
  };
}

export type StockAgeLevel = "baru" | "pantau" | "perhatian" | "prioritas" | "tidak_diketahui";

export function stockAgeLevel(ageDays: number | null): StockAgeLevel {
  if (ageDays === null) return "tidak_diketahui";
  if (ageDays >= 60) return "prioritas";
  if (ageDays >= 30) return "perhatian";
  if (ageDays >= 14) return "pantau";
  return "baru";
}

export type StockAction = "tahan_harga" | "cek_ulang_target" | "pertimbangkan_turunkan_target";

export interface StockPriorityItem {
  unit: InventoryUnit;
  ageDays: number | null;
  level: StockAgeLevel;
  capitalIdr: number;
  anchor: PriceAnchor | null;
  targetDifferenceIdr: number | null;
  targetDifferencePercent: number | null;
  action: StockAction;
  actionReason: string;
}

export interface StockAgeBucket {
  level: Exclude<StockAgeLevel, "tidak_diketahui">;
  label: string;
  minDays: number;
  maxDays: number | null;
  count: number;
  capitalIdr: number;
}

export interface StockAgingSummary {
  buckets: StockAgeBucket[];
  unknownCount: number;
  unknownCapitalIdr: number;
  priority: StockPriorityItem[];
}

function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function stockAction(input: {
  ageDays: number | null;
  targetSellPriceIdr: number;
  anchor: PriceAnchor | null;
  targetDifferencePercent: number | null;
}): { action: StockAction; actionReason: string } {
  const { ageDays, targetSellPriceIdr, anchor, targetDifferencePercent } = input;
  if (ageDays === null) {
    return {
      action: "cek_ulang_target",
      actionReason: "tanggal masuk tidak valid, jadi umur stok belum bisa dihitung",
    };
  }
  if (targetSellPriceIdr <= 0) {
    return {
      action: "cek_ulang_target",
      actionReason: "target lepas belum diisi setelah " + ageDays + " hari di stok",
    };
  }
  if (!anchor || targetDifferencePercent === null) {
    return {
      action: "cek_ulang_target",
      actionReason:
        "tidak ada jangkar model dan storage yang sama untuk membandingkan target",
    };
  }

  const percentText =
    Math.abs(targetDifferencePercent).toFixed(1).replace(".", ",") + "%";
  const position =
    targetDifferencePercent > 0
      ? percentText + " di atas jangkar"
      : targetDifferencePercent < 0
        ? percentText + " di bawah jangkar"
        : "sama dengan jangkar";

  if (ageDays >= 60 && targetDifferencePercent > 0) {
    return {
      action: "pertimbangkan_turunkan_target",
      actionReason:
        "sudah " + ageDays + " hari dan target masih " + position,
    };
  }
  if (ageDays >= 30 && targetDifferencePercent > 5) {
    return {
      action: "pertimbangkan_turunkan_target",
      actionReason:
        "sudah " +
        ageDays +
        " hari dan target " +
        position +
        ", melewati ambang cek 5%",
    };
  }
  if (ageDays < 14 && targetDifferencePercent > 15) {
    return {
      action: "cek_ulang_target",
      actionReason:
        "baru " +
        ageDays +
        " hari, tetapi target " +
        position +
        ", melewati ambang cek awal 15%",
    };
  }
  if (ageDays >= 30) {
    return {
      action: "cek_ulang_target",
      actionReason:
        "sudah " +
        ageDays +
        " hari dengan target " +
        position +
        "; cek kondisi, foto, dan kanal jual sebelum memotong harga",
    };
  }
  return {
    action: "tahan_harga",
    actionReason:
      ageDays + " hari di stok dan target " + position,
  };
}

// Hanya unit tersedia yang masuk prioritas lepas. Unit dipesan tidak dianggap
// mengendap bebas, dan unit terjual tidak masuk modal tertahan stok tersedia.
export function summarizeStockAging(
  units: InventoryUnit[],
  anchors: PriceAnchor[],
  today: Date
): StockAgingSummary {
  const anchorByKey = new Map(
    anchors.map((anchor) => [anchorKey(anchor.model, anchor.storageGb), anchor])
  );
  const bucketDefinitions: Omit<StockAgeBucket, "count" | "capitalIdr">[] = [
    { level: "baru", label: "Baru, di bawah 14 hari", minDays: 0, maxDays: 13 },
    { level: "pantau", label: "Pantau, 14 sampai 29 hari", minDays: 14, maxDays: 29 },
    {
      level: "perhatian",
      label: "Perlu perhatian, 30 sampai 59 hari",
      minDays: 30,
      maxDays: 59,
    },
    {
      level: "prioritas",
      label: "Prioritas lepas, 60 hari ke atas",
      minDays: 60,
      maxDays: null,
    },
  ];
  const buckets = bucketDefinitions.map((bucket) => ({
    ...bucket,
    count: 0,
    capitalIdr: 0,
  }));
  let unknownCount = 0;
  let unknownCapitalIdr = 0;

  const priority = units
    .filter((unit) => unit.status === "available")
    .map((unit) => {
      const ageDays = isValidDateOnly(unit.acquiredAt)
        ? daysInStock(unit.acquiredAt, today)
        : null;
      const level = stockAgeLevel(ageDays);
      const capitalIdr = unitCapitalIdr(unit);
      const anchor = anchorByKey.get(anchorKey(unit.model, unit.storageGb)) ?? null;
      const hasTarget = unit.targetSellPriceIdr > 0;
      const targetDifferenceIdr =
        anchor && hasTarget ? unit.targetSellPriceIdr - anchor.priceIdr : null;
      const targetDifferencePercent =
        anchor && hasTarget && anchor.priceIdr > 0
          ? ((unit.targetSellPriceIdr - anchor.priceIdr) / anchor.priceIdr) * 100
          : null;
      const decision = stockAction({
        ageDays,
        targetSellPriceIdr: unit.targetSellPriceIdr,
        anchor,
        targetDifferencePercent,
      });

      if (level === "tidak_diketahui") {
        unknownCount += 1;
        unknownCapitalIdr += capitalIdr;
      } else {
        const bucket = buckets.find((item) => item.level === level);
        if (bucket) {
          bucket.count += 1;
          bucket.capitalIdr += capitalIdr;
        }
      }

      return {
        unit,
        ageDays,
        level,
        capitalIdr,
        anchor,
        targetDifferenceIdr,
        targetDifferencePercent,
        action: decision.action,
        actionReason: decision.actionReason,
      };
    })
    .sort((a, b) => {
      const ageA = a.ageDays ?? -1;
      const ageB = b.ageDays ?? -1;
      if (ageB !== ageA) return ageB - ageA;
      if (b.capitalIdr !== a.capitalIdr) return b.capitalIdr - a.capitalIdr;
      return a.unit.code.localeCompare(b.unit.code);
    });

  return { buckets, unknownCount, unknownCapitalIdr, priority };
}

export interface SupplierIntelligence {
  supplier: Supplier;
  boughtCount: number;
  soldCount: number;
  realizedProfitIdr: number;
  averageDaysToSell: number | null;
  availableCapitalIdr: number;
}

function dateOnlyDifferenceDays(from: string, to: string): number | null {
  if (!isValidDateOnly(from) || !isValidDateOnly(to)) return null;
  const [fromYear, fromMonth, fromDay] = from.split("-").map(Number);
  const [toYear, toMonth, toDay] = to.split("-").map(Number);
  const diff =
    Date.UTC(toYear, toMonth - 1, toDay) -
    Date.UTC(fromYear, fromMonth - 1, fromDay);
  const days = Math.round(diff / 86400000);
  return days >= 0 ? days : null;
}

// Agregasi hanya dari unit lokal yang benar-benar terhubung ke supplier.
// Rata-rata hari sampai terjual hanya memakai unit terjual dengan tanggal
// masuk dan tanggal terjual valid. Tidak ada skor kualitas buatan.
export function summarizeSuppliers(
  suppliers: Supplier[],
  units: InventoryUnit[]
): SupplierIntelligence[] {
  return suppliers
    .map((supplier) => {
      const supplierUnits = units.filter((unit) => unit.supplierId === supplier.id);
      const soldUnits = supplierUnits.filter((unit) => unit.status === "sold");
      const daysToSell = soldUnits
        .map((unit) =>
          unit.soldAt ? dateOnlyDifferenceDays(unit.acquiredAt, unit.soldAt) : null
        )
        .filter((days): days is number => days !== null);
      return {
        supplier,
        boughtCount: supplierUnits.length,
        soldCount: soldUnits.length,
        realizedProfitIdr: soldUnits.reduce(
          (sum, unit) => sum + unitRealizedProfitIdr(unit),
          0
        ),
        averageDaysToSell:
          daysToSell.length > 0
            ? daysToSell.reduce((sum, days) => sum + days, 0) / daysToSell.length
            : null,
        availableCapitalIdr: supplierUnits
          .filter((unit) => unit.status === "available")
          .reduce((sum, unit) => sum + unitCapitalIdr(unit), 0),
      };
    })
    .filter((item) => item.boughtCount > 0)
    .sort((a, b) => {
      if (b.realizedProfitIdr !== a.realizedProfitIdr) {
        return b.realizedProfitIdr - a.realizedProfitIdr;
      }
      if (b.boughtCount !== a.boughtCount) return b.boughtCount - a.boughtCount;
      return a.supplier.name.localeCompare(b.supplier.name);
    });
}
