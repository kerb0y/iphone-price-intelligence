import { test } from "node:test";
import assert from "node:assert/strict";
import {
  inventoryToCsv,
  mergeTransactions,
  normalizeUnit,
  parseCsv,
  purchaseTransaction,
  saleTransaction,
  validateInventoryCsv,
  validateSupplier,
} from "../src/lib/foundation.ts";

const catalog = {
  "iPhone 13": [128, 256, 512],
  "iPhone 15 Pro Max": [256, 512, 1024],
};

test("supplier wajib bernama dan unik tanpa membedakan huruf besar", () => {
  const existing = [
    { id: "s1", name: "Toko Langganan", city: "", qualityNote: "", paymentTermsNote: "" },
  ];
  assert.match(
    validateSupplier({ name: " ", city: "", qualityNote: "", paymentTermsNote: "" }, existing),
    /wajib/
  );
  assert.match(
    validateSupplier(
      { name: "toko langganan", city: "", qualityNote: "", paymentTermsNote: "" },
      existing
    ),
    /sudah dipakai/
  );
  assert.equal(
    validateSupplier(
      { name: "Toko Langganan", city: "Jakarta", qualityNote: "", paymentTermsNote: "" },
      existing,
      "s1"
    ),
    null
  );
});

test("unit lama tanpa supplierId dinormalisasi aman", () => {
  const unit = normalizeUnit({
    id: "lama",
    code: "A001",
    model: "iPhone 13",
    storageGb: 128,
    buyPriceIdr: 6500000,
    extraCostIdr: 100000,
    targetSellPriceIdr: 7300000,
    acquiredAt: "2026-12-01",
    status: "available",
    soldPriceIdr: null,
    soldAt: null,
  });
  assert.equal(unit.supplierId, null);
  assert.equal(unit.buyPriceIdr, 6500000);
});

test("transaksi lama diturunkan hanya dari tanggal dan nominal yang ada", () => {
  const sold = normalizeUnit({
    id: "u1",
    code: "A001",
    model: "iPhone 13",
    storageGb: 128,
    buyPriceIdr: 6500000,
    extraCostIdr: 100000,
    targetSellPriceIdr: 7300000,
    acquiredAt: "2026-12-01",
    status: "sold",
    soldPriceIdr: 7200000,
    soldAt: "2026-12-20",
  });
  const incomplete = normalizeUnit({
    id: "u2",
    code: "A002",
    model: "iPhone 13",
    storageGb: 128,
    buyPriceIdr: 0,
    extraCostIdr: 0,
    targetSellPriceIdr: 0,
    acquiredAt: "",
    status: "available",
    soldPriceIdr: null,
    soldAt: null,
  });
  const transactions = mergeTransactions([sold, incomplete], []);
  assert.equal(transactions.length, 2);
  assert.equal(transactions[0].type, "sale");
  assert.equal(transactions[0].profitIdr, 600000);
  assert.equal(transactions[0].origin, "derived");
  assert.equal(transactions[1].amountIdr, 6600000);
});

test("transaksi tercatat tidak diduplikasi oleh turunan unit yang sama", () => {
  const unit = normalizeUnit({
    id: "u1",
    code: "A001",
    model: "iPhone 13",
    storageGb: 128,
    buyPriceIdr: 6500000,
    extraCostIdr: 0,
    targetSellPriceIdr: 7300000,
    acquiredAt: "2026-12-01",
    status: "sold",
    soldPriceIdr: 7200000,
    soldAt: "2026-12-20",
  });
  const recorded = [purchaseTransaction(unit), saleTransaction(unit)];
  const transactions = mergeTransactions([unit], recorded);
  assert.equal(transactions.length, 2);
  assert.ok(transactions.every((transaction) => transaction.origin === "recorded"));
});

test("parser CSV menangani quoted fields dan kutip ganda", () => {
  const rows = parseCsv('code,supplier_name,note\r\nA001,"Toko, Cabang ""A""","baris satu"\r\n');
  assert.deepEqual(rows[1], ["A001", 'Toko, Cabang "A"', "baris satu"]);
});

test("impor CSV menerima baris valid dan mencatat supplier baru", () => {
  const csv = [
    "code,model,storage_gb,buy_price_idr,extra_cost_idr,target_sell_price_idr,acquired_at,status,supplier_name,sold_price_idr,sold_at",
    'A001,iPhone 13,128,6500000,100000,7300000,2026-12-01,available,"Toko, Cabang A",,',
    "A002,iPhone 15 Pro Max,256,14000000,0,15500000,2026-12-02,sold,Toko Lama,15200000,2026-12-20",
  ].join("\n");
  const preview = validateInventoryCsv(csv, [], catalog, ["Toko Lama"]);
  assert.equal(preview.errors.length, 0);
  assert.equal(preview.drafts.length, 2);
  assert.deepEqual(preview.newSupplierNames, ["Toko, Cabang A"]);
  assert.equal(preview.drafts[1].soldPriceIdr, 15200000);
});

test("impor CSV menolak duplikat, storage, modal, dan tanggal invalid", () => {
  const csv = [
    "code,model,storage_gb,buy_price_idr,acquired_at,status",
    "A001,iPhone 13,128,6500000,2026-12-01,available",
    "a001,iPhone 13,999,0,2026-02-30,available",
    "A002,iPhone 13,128,-5,2026-12-01,available",
  ].join("\n");
  const preview = validateInventoryCsv(csv, ["A001"], catalog, []);
  assert.equal(preview.drafts.length, 0);
  assert.ok(preview.errors.some((error) => error.includes("kode sudah ada")));
  assert.ok(preview.errors.some((error) => error.includes("kode duplikat")));
  assert.ok(preview.errors.some((error) => error.includes("storage tidak tersedia")));
  assert.ok(preview.errors.some((error) => error.includes("buy_price_idr")));
  assert.ok(preview.errors.some((error) => error.includes("acquired_at")));
});

test("ekspor CSV bisa dibaca kembali termasuk nama supplier berkoma", () => {
  const supplier = {
    id: "s1",
    name: "Toko, Cabang A",
    city: "Jakarta",
    qualityNote: "",
    paymentTermsNote: "",
  };
  const unit = normalizeUnit({
    id: "u1",
    code: "A001",
    model: "iPhone 13",
    storageGb: 128,
    buyPriceIdr: 6500000,
    extraCostIdr: 100000,
    targetSellPriceIdr: 7300000,
    acquiredAt: "2026-12-01",
    status: "available",
    soldPriceIdr: null,
    soldAt: null,
    supplierId: "s1",
  });
  const csv = inventoryToCsv([unit], [supplier]);
  const preview = validateInventoryCsv(csv, [], catalog, [supplier.name]);
  assert.equal(preview.errors.length, 0);
  assert.equal(preview.drafts[0].supplierName, "Toko, Cabang A");
});
