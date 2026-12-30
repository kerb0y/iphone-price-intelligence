import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  anomaliesForAnchor,
  auditPriceAnchors,
  decisionRange,
  pricePositionComparisons,
  stockAgeLevel,
  storageSteps,
  summarizeStockAging,
  summarizeSuppliers,
} from "../src/lib/intelligence.ts";

const seed = JSON.parse(
  readFileSync(new URL("../src/data/seed.json", import.meta.url), "utf8")
);

test("audit 95 jangkar menangkap empat anomali aturan sempit", () => {
  assert.equal(seed.length, 95);
  const anomalies = auditPriceAnchors(seed);
  assert.equal(anomalies.length, 4);

  const storage = anomalies.find(
    (item) => item.kind === "storage_not_higher" && item.model === "iPhone 16"
  );
  assert.ok(storage);
  assert.equal(storage.comparisonStorageGb, 256);
  assert.equal(storage.storageGb, 512);
  assert.equal(storage.comparisonPriceIdr, 13500000);
  assert.equal(storage.priceIdr, 13500000);
  assert.equal(storage.differenceIdr, 0);

  const pro128 = anomalies.find(
    (item) => item.kind === "pro_below_regular" && item.storageGb === 128
  );
  assert.ok(pro128);
  assert.equal(pro128.model, "iPhone 13 Pro");
  assert.equal(pro128.priceIdr, 7000000);
  assert.equal(pro128.comparisonModel, "iPhone 13");
  assert.equal(pro128.comparisonPriceIdr, 7300000);
  assert.equal(pro128.differenceIdr, -300000);

  assert.equal(anomaliesForAnchor(anomalies, "iPhone 16", 256).length, 1);
  assert.equal(anomaliesForAnchor(anomalies, "iPhone 13", 128).length, 1);
  assert.equal(anomaliesForAnchor(anomalies, "iPhone 15", 128).length, 0);
});

test("selisih storage dihitung rupiah dan persen dari storage bawah", () => {
  const steps = storageSteps(seed, "iPhone 13");
  assert.deepEqual(
    steps.map((step) => [step.fromStorageGb, step.toStorageGb, step.differenceIdr]),
    [
      [128, 256, 700000],
      [256, 512, 1000000],
    ]
  );
  assert.ok(Math.abs(steps[0].differencePercent - 9.589) < 0.001);
});

test("posisi harga hanya memakai tetangga generasi dan varian yang ada", () => {
  const comparisons = pricePositionComparisons(seed, "iPhone 13", 128);
  const byRelation = new Map(comparisons.map((item) => [item.relation, item]));
  assert.equal(byRelation.get("previous_generation").model, "iPhone 12");
  assert.equal(byRelation.get("previous_generation").differenceIdr, 1800000);
  assert.equal(byRelation.get("next_generation").model, "iPhone 14");
  assert.equal(byRelation.get("lower_variant").model, "iPhone 13 Mini");
  assert.equal(byRelation.get("higher_variant").model, "iPhone 13 Pro");
  assert.equal(byRelation.get("higher_variant").differenceIdr, 300000);
  assert.deepEqual(pricePositionComparisons(seed, "iPhone Duo", 256), []);
});

test("rentang keputusan analyzer berasal dari asumsi pengguna", () => {
  assert.deepEqual(
    decisionRange({
      anchorPriceIdr: 7300000,
      directCostIdr: 150000,
      targetProfitIdr: 500000,
      riskReserveIdr: 250000,
    }),
    {
      safeLimitIdr: 6400000,
      targetWithoutRiskIdr: 6650000,
      anchorBreakEvenIdr: 7150000,
    }
  );
});

test("tingkat umur stok memakai batas 14, 30, dan 60 hari", () => {
  assert.equal(stockAgeLevel(13), "baru");
  assert.equal(stockAgeLevel(14), "pantau");
  assert.equal(stockAgeLevel(29), "pantau");
  assert.equal(stockAgeLevel(30), "perhatian");
  assert.equal(stockAgeLevel(59), "perhatian");
  assert.equal(stockAgeLevel(60), "prioritas");
  assert.equal(stockAgeLevel(null), "tidak_diketahui");
});

function unit(overrides) {
  return {
    id: overrides.code,
    code: overrides.code,
    model: "iPhone 13",
    storageGb: 128,
    buyPriceIdr: 6000000,
    extraCostIdr: 100000,
    targetSellPriceIdr: 7300000,
    acquiredAt: "2026-12-01",
    status: "available",
    soldPriceIdr: null,
    soldAt: null,
    supplierId: null,
    ...overrides,
  };
}

test("stok lama: bucket modal, prioritas umur lalu modal, target lawan jangkar", () => {
  const units = [
    unit({ code: "BARU", acquiredAt: "2026-12-25", buyPriceIdr: 5000000 }),
    unit({
      code: "LAMA-KECIL",
      acquiredAt: "2026-10-01",
      buyPriceIdr: 5000000,
      targetSellPriceIdr: 7600000,
    }),
    unit({
      code: "LAMA-BESAR",
      acquiredAt: "2026-10-01",
      buyPriceIdr: 7000000,
      targetSellPriceIdr: 7600000,
    }),
    unit({
      code: "PERHATIAN",
      acquiredAt: "2026-11-20",
      buyPriceIdr: 6500000,
      targetSellPriceIdr: 8000000,
    }),
    unit({ code: "DIPESAN", acquiredAt: "2026-09-01", status: "reserved" }),
    unit({
      code: "TERJUAL",
      acquiredAt: "2026-09-01",
      status: "sold",
      soldPriceIdr: 7500000,
      soldAt: "2026-10-01",
    }),
  ];
  const summary = summarizeStockAging(
    units,
    seed,
    new Date("2026-12-30T12:00:00")
  );

  assert.deepEqual(
    summary.priority.map((item) => item.unit.code),
    ["LAMA-BESAR", "LAMA-KECIL", "PERHATIAN", "BARU"]
  );
  const buckets = new Map(summary.buckets.map((bucket) => [bucket.level, bucket]));
  assert.equal(buckets.get("baru").count, 1);
  assert.equal(buckets.get("baru").capitalIdr, 5100000);
  assert.equal(buckets.get("perhatian").count, 1);
  assert.equal(buckets.get("prioritas").count, 2);
  assert.equal(buckets.get("prioritas").capitalIdr, 7100000 + 5100000);

  const oldest = summary.priority[0];
  assert.equal(oldest.ageDays, 90);
  assert.equal(oldest.anchor.priceIdr, 7300000);
  assert.equal(oldest.targetDifferenceIdr, 300000);
  assert.ok(Math.abs(oldest.targetDifferencePercent - 4.11) < 0.01);
  assert.equal(oldest.action, "pertimbangkan_turunkan_target");

  const attention = summary.priority[2];
  assert.equal(attention.ageDays, 40);
  assert.equal(attention.action, "pertimbangkan_turunkan_target");
  assert.equal(summary.priority[3].action, "tahan_harga");
});

test("agregasi supplier hanya dari unit terkait dan tanggal valid", () => {
  const suppliers = [
    { id: "s1", name: "Supplier A", city: "", qualityNote: "", paymentTermsNote: "" },
    { id: "s2", name: "Supplier B", city: "", qualityNote: "", paymentTermsNote: "" },
    { id: "s3", name: "Supplier kosong", city: "", qualityNote: "", paymentTermsNote: "" },
  ];
  const units = [
    unit({
      code: "A1",
      supplierId: "s1",
      acquiredAt: "2026-12-01",
      status: "sold",
      soldPriceIdr: 7000000,
      soldAt: "2026-12-11",
    }),
    unit({
      code: "A2",
      supplierId: "s1",
      acquiredAt: "2026-11-01",
      buyPriceIdr: 5000000,
      extraCostIdr: 0,
      status: "sold",
      soldPriceIdr: 5600000,
      soldAt: "2026-12-01",
    }),
    unit({
      code: "A3",
      supplierId: "s1",
      buyPriceIdr: 6500000,
      extraCostIdr: 500000,
      status: "available",
    }),
    unit({
      code: "A4",
      supplierId: "s1",
      buyPriceIdr: 4000000,
      extraCostIdr: 0,
      status: "reserved",
    }),
    unit({ code: "B1", supplierId: "s2", status: "available" }),
    unit({ code: "TANPA", supplierId: null, status: "available" }),
  ];

  const result = summarizeSuppliers(suppliers, units);
  assert.equal(result.length, 2);
  const supplierA = result.find((item) => item.supplier.id === "s1");
  assert.equal(supplierA.boughtCount, 4);
  assert.equal(supplierA.soldCount, 2);
  assert.equal(supplierA.realizedProfitIdr, 900000 + 600000);
  assert.equal(supplierA.averageDaysToSell, 20);
  assert.equal(supplierA.availableCapitalIdr, 7000000);
  const supplierB = result.find((item) => item.supplier.id === "s2");
  assert.equal(supplierB.averageDaysToSell, null);
  assert.equal(supplierB.realizedProfitIdr, 0);
});
