import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calculateProfit,
  maxBuyPrice,
  assessOffer,
  summarizeInventory,
  daysInStock,
} from "../src/lib/analytics.ts";

// Contoh manual: beli 10.000.000, biaya langsung 200.000, jual 11.500.000,
// biaya transaksi 100.000. Modal total 10.200.000, gross 1.300.000,
// net 1.200.000, ROI 1.200.000 / 10.200.000 = 11,7647 persen,
// break-even 10.200.000 + 100.000 = 10.300.000.
test("profit, ROI, break-even cocok hitungan manual", () => {
  const r = calculateProfit({
    buyPriceIdr: 10000000,
    directCostIdr: 200000,
    sellPriceIdr: 11500000,
    transactionCostIdr: 100000,
  });
  assert.equal(r.totalCapitalIdr, 10200000);
  assert.equal(r.grossProfitIdr, 1300000);
  assert.equal(r.netProfitIdr, 1200000);
  assert.ok(Math.abs(r.roiPercent - 11.7647) < 0.001);
  assert.equal(r.breakEvenPriceIdr, 10300000);
});

test("break-even naik sesuai target profit minimum", () => {
  const r = calculateProfit({
    buyPriceIdr: 10000000,
    directCostIdr: 200000,
    sellPriceIdr: 11500000,
    transactionCostIdr: 100000,
    targetProfitIdr: 500000,
  });
  assert.equal(r.breakEvenPriceIdr, 10800000);
});

test("jual rugi menghasilkan profit dan ROI negatif", () => {
  const r = calculateProfit({
    buyPriceIdr: 10000000,
    directCostIdr: 0,
    sellPriceIdr: 9000000,
    transactionCostIdr: 0,
  });
  assert.equal(r.netProfitIdr, -1000000);
  assert.equal(r.roiPercent, -10);
});

// Jangkar 16.500.000 (iPhone 16 Pro Max 256GB pihak ketiga), biaya 150.000,
// target profit 800.000, cadangan risiko 350.000.
// Batas aman: 16.500.000 - 150.000 - 800.000 - 350.000 = 15.200.000.
test("harga ambil maksimum dihitung mundur dari jangkar", () => {
  assert.equal(
    maxBuyPrice({
      anchorPriceIdr: 16500000,
      directCostIdr: 150000,
      targetProfitIdr: 800000,
      riskReserveIdr: 350000,
    }),
    15200000
  );
});

test("status penawaran: layak, negosiasi, terlalu mahal", () => {
  const limit = 15200000;
  assert.equal(assessOffer(15000000, limit).status, "layak");
  assert.equal(assessOffer(15200000, limit).status, "layak");
  // 5 persen di atas batas = 15.960.000, masih wilayah tawar.
  assert.equal(assessOffer(15960000, limit).status, "negosiasi");
  assert.equal(assessOffer(16000000, limit).status, "terlalu_mahal");
  assert.equal(assessOffer(15000000, limit).marginToLimitIdr, 200000);
  assert.equal(assessOffer(16000000, limit).marginToLimitIdr, -800000);
});

test("ringkasan inventory: modal tertahan, profit terealisasi, stok terlama", () => {
  const units = [
    {
      id: "1", code: "A1", model: "iPhone 13", storageGb: 128,
      buyPriceIdr: 6500000, extraCostIdr: 100000, targetSellPriceIdr: 7300000,
      acquiredAt: "2026-12-01", status: "available", soldPriceIdr: null, soldAt: null,
    },
    {
      id: "2", code: "A2", model: "iPhone 15", storageGb: 128,
      buyPriceIdr: 9000000, extraCostIdr: 0, targetSellPriceIdr: 10000000,
      acquiredAt: "2026-12-20", status: "available", soldPriceIdr: null, soldAt: null,
    },
    {
      id: "3", code: "A3", model: "iPhone 11", storageGb: 128,
      buyPriceIdr: 4200000, extraCostIdr: 100000, targetSellPriceIdr: 5000000,
      acquiredAt: "2026-11-15", status: "sold", soldPriceIdr: 4900000, soldAt: "2026-12-10",
    },
  ];
  const s = summarizeInventory(units, new Date("2026-12-30T12:00:00"));
  assert.equal(s.lockedCapitalIdr, 6600000 + 9000000);
  assert.equal(s.realizedProfitIdr, 4900000 - 4300000);
  assert.equal(s.availableCount, 2);
  assert.equal(s.soldCount, 1);
  assert.equal(s.oldestAvailable.unit.code, "A1");
  assert.equal(s.oldestAvailable.days, 29);
});

test("inventory kosong menghasilkan nol dan tidak ada stok terlama", () => {
  const s = summarizeInventory([], new Date("2026-12-30T12:00:00"));
  assert.equal(s.lockedCapitalIdr, 0);
  assert.equal(s.realizedProfitIdr, 0);
  assert.equal(s.availableCount, 0);
  assert.equal(s.oldestAvailable, null);
});

test("lama stok tidak negatif untuk tanggal masuk hari ini", () => {
  assert.equal(daysInStock("2026-12-30", new Date("2026-12-30T23:00:00")), 0);
});
