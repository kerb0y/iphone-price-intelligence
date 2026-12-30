// Foundation lokal: supplier, transaksi, dan CSV inventory.
// Fungsi di file ini murni dan tidak menyentuh localStorage atau DOM.

import {
  unitCapitalIdr,
  unitRealizedProfitIdr,
  type InventoryUnit,
  type UnitStatus,
} from "./analytics.ts";

export interface Supplier {
  id: string;
  name: string;
  city: string;
  qualityNote: string;
  paymentTermsNote: string;
}

export interface SupplierInput {
  name: string;
  city: string;
  qualityNote: string;
  paymentTermsNote: string;
}

export function validateSupplier(
  input: SupplierInput,
  existing: Supplier[],
  editingId: string | null = null
): string | null {
  const name = input.name.trim();
  if (!name) return "Nama supplier wajib diisi.";
  const duplicate = existing.some(
    (supplier) =>
      supplier.id !== editingId &&
      supplier.name.trim().toLowerCase() === name.toLowerCase()
  );
  if (duplicate) return "Nama supplier " + name + " sudah dipakai. Pakai nama lain.";
  return null;
}

export function normalizeSupplierInput(input: SupplierInput): SupplierInput {
  return {
    name: input.name.trim(),
    city: input.city.trim(),
    qualityNote: input.qualityNote.trim(),
    paymentTermsNote: input.paymentTermsNote.trim(),
  };
}

// Data lama ipi-inventory-v1 belum punya supplierId. Normalisasi ini membuat
// field baru aman tanpa membuang atau mengubah field lama.
export function normalizeUnit(raw: Partial<InventoryUnit> & Record<string, unknown>): InventoryUnit {
  const status: UnitStatus =
    raw.status === "reserved" || raw.status === "sold" ? raw.status : "available";
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : "unit-" + String(raw.code ?? "lama"),
    code: typeof raw.code === "string" ? raw.code : "",
    model: typeof raw.model === "string" ? raw.model : "",
    storageGb: typeof raw.storageGb === "number" ? raw.storageGb : 0,
    buyPriceIdr: typeof raw.buyPriceIdr === "number" ? raw.buyPriceIdr : 0,
    extraCostIdr: typeof raw.extraCostIdr === "number" ? raw.extraCostIdr : 0,
    targetSellPriceIdr:
      typeof raw.targetSellPriceIdr === "number" ? raw.targetSellPriceIdr : 0,
    acquiredAt: typeof raw.acquiredAt === "string" ? raw.acquiredAt : "",
    status,
    soldPriceIdr: typeof raw.soldPriceIdr === "number" ? raw.soldPriceIdr : null,
    soldAt: typeof raw.soldAt === "string" ? raw.soldAt : null,
    supplierId: typeof raw.supplierId === "string" && raw.supplierId ? raw.supplierId : null,
  };
}

export type TransactionType = "purchase" | "sale";
export type TransactionOrigin = "recorded" | "derived" | "imported";

export interface LocalTransaction {
  id: string;
  unitId: string;
  unitCode: string;
  type: TransactionType;
  date: string;
  amountIdr: number;
  profitIdr: number | null;
  origin: TransactionOrigin;
}

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function purchaseTransaction(
  unit: InventoryUnit,
  origin: TransactionOrigin = "recorded"
): LocalTransaction | null {
  const amountIdr = unitCapitalIdr(unit);
  if (!isValidDate(unit.acquiredAt) || amountIdr <= 0) return null;
  return {
    id: "purchase-" + unit.id,
    unitId: unit.id,
    unitCode: unit.code,
    type: "purchase",
    date: unit.acquiredAt,
    amountIdr,
    profitIdr: null,
    origin,
  };
}

export function saleTransaction(
  unit: InventoryUnit,
  origin: TransactionOrigin = "recorded"
): LocalTransaction | null {
  if (
    unit.status !== "sold" ||
    unit.soldPriceIdr === null ||
    unit.soldPriceIdr <= 0 ||
    !unit.soldAt ||
    !isValidDate(unit.soldAt)
  ) {
    return null;
  }
  return {
    id: "sale-" + unit.id,
    unitId: unit.id,
    unitCode: unit.code,
    type: "sale",
    date: unit.soldAt,
    amountIdr: unit.soldPriceIdr,
    profitIdr: unitRealizedProfitIdr(unit),
    origin,
  };
}

export function upsertTransactions(
  existing: LocalTransaction[],
  incoming: (LocalTransaction | null)[]
): LocalTransaction[] {
  const byId = new Map(existing.map((transaction) => [transaction.id, transaction]));
  for (const transaction of incoming) {
    if (transaction) byId.set(transaction.id, transaction);
  }
  return Array.from(byId.values());
}

// Unit lama belum tentu punya ledger transaksi. Turunkan hanya pembelian dan
// penjualan yang tanggal serta nominalnya memang ada pada catatan unit.
export function mergeTransactions(
  units: InventoryUnit[],
  recorded: LocalTransaction[]
): LocalTransaction[] {
  const recordedIds = new Set(recorded.map((transaction) => transaction.id));
  const derived: LocalTransaction[] = [];
  for (const unit of units) {
    const purchase = purchaseTransaction(unit, "derived");
    if (purchase && !recordedIds.has(purchase.id)) derived.push(purchase);
    const sale = saleTransaction(unit, "derived");
    if (sale && !recordedIds.has(sale.id)) derived.push(sale);
  }
  return [...recorded, ...derived].sort((a, b) => {
    const byDate = b.date.localeCompare(a.date);
    if (byDate !== 0) return byDate;
    if (a.type !== b.type) return a.type === "sale" ? -1 : 1;
    return a.unitCode.localeCompare(b.unitCode);
  });
}

export const INVENTORY_CSV_COLUMNS = [
  "code",
  "model",
  "storage_gb",
  "buy_price_idr",
  "extra_cost_idr",
  "target_sell_price_idr",
  "acquired_at",
  "status",
  "supplier_name",
  "sold_price_idr",
  "sold_at",
] as const;

export const INVENTORY_CSV_TEMPLATE = INVENTORY_CSV_COLUMNS.join(",") + "\n";

export interface InventoryCsvDraft {
  code: string;
  model: string;
  storageGb: number;
  buyPriceIdr: number;
  extraCostIdr: number;
  targetSellPriceIdr: number;
  acquiredAt: string;
  status: UnitStatus;
  supplierName: string;
  soldPriceIdr: number | null;
  soldAt: string | null;
}

export interface InventoryCsvPreview {
  drafts: InventoryCsvDraft[];
  errors: string[];
  newSupplierNames: string[];
}

// Parser CSV kecil untuk file inventory: mendukung quoted fields, koma dan
// tanda kutip ganda di dalam field, CRLF, serta BOM dari spreadsheet.
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field === "") {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }
  if (quoted) throw new Error("Ada tanda kutip CSV yang belum ditutup.");
  if (field !== "" || row.length > 0) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

function parseNonNegativeInteger(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value.trim());
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function validateInventoryCsv(
  text: string,
  existingCodes: string[],
  catalog: Record<string, number[]>,
  existingSupplierNames: string[] = []
): InventoryCsvPreview {
  let rows: string[][];
  try {
    rows = parseCsv(text);
  } catch (error) {
    return {
      drafts: [],
      errors: [error instanceof Error ? error.message : "File CSV tidak bisa dibaca."],
      newSupplierNames: [],
    };
  }
  if (rows.length === 0) {
    return { drafts: [], errors: ["File CSV kosong."], newSupplierNames: [] };
  }

  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const required = ["code", "model", "storage_gb", "buy_price_idr", "acquired_at"];
  const missing = required.filter((column) => !header.includes(column));
  if (missing.length > 0) {
    return {
      drafts: [],
      errors: ["Kolom wajib belum ada: " + missing.join(", ") + "."],
      newSupplierNames: [],
    };
  }
  const unknown = header.filter(
    (column) => !(INVENTORY_CSV_COLUMNS as readonly string[]).includes(column)
  );
  const errors: string[] = unknown.length
    ? ["Kolom tidak dikenal akan diabaikan: " + unknown.join(", ") + "."]
    : [];
  const indexOf = (column: string) => header.indexOf(column);
  const valueOf = (cells: string[], column: string) => {
    const index = indexOf(column);
    return index >= 0 ? (cells[index] ?? "").trim() : "";
  };

  const existingCodeSet = new Set(existingCodes.map((code) => code.trim().toLowerCase()));
  const fileCodeSet = new Set<string>();
  const existingSupplierSet = new Set(
    existingSupplierNames.map((name) => name.trim().toLowerCase())
  );
  const newSupplierNames: string[] = [];
  const drafts: InventoryCsvDraft[] = [];

  rows.slice(1).forEach((cells, offset) => {
    const line = offset + 2;
    const rowErrors: string[] = [];
    const code = valueOf(cells, "code");
    const model = valueOf(cells, "model");
    const storageRaw = valueOf(cells, "storage_gb");
    const storageGb = parseNonNegativeInteger(storageRaw);
    const buyPriceIdr = parseNonNegativeInteger(valueOf(cells, "buy_price_idr"));
    const extraRaw = valueOf(cells, "extra_cost_idr");
    const targetRaw = valueOf(cells, "target_sell_price_idr");
    const extraCostIdr = extraRaw === "" ? 0 : parseNonNegativeInteger(extraRaw);
    const targetSellPriceIdr = targetRaw === "" ? 0 : parseNonNegativeInteger(targetRaw);
    const acquiredAt = valueOf(cells, "acquired_at");
    const statusRaw = valueOf(cells, "status").toLowerCase() || "available";
    const status: UnitStatus | null =
      statusRaw === "available" || statusRaw === "reserved" || statusRaw === "sold"
        ? statusRaw
        : null;
    const supplierName = valueOf(cells, "supplier_name");
    const soldPriceRaw = valueOf(cells, "sold_price_idr");
    const soldAt = valueOf(cells, "sold_at");
    const soldPriceIdr = soldPriceRaw === "" ? null : parseNonNegativeInteger(soldPriceRaw);

    if (!code) rowErrors.push("kode kosong");
    if (code && existingCodeSet.has(code.toLowerCase())) {
      rowErrors.push("kode sudah ada di stok");
    }
    if (code && fileCodeSet.has(code.toLowerCase())) {
      rowErrors.push("kode duplikat di dalam file");
    }
    if (code) fileCodeSet.add(code.toLowerCase());

    const catalogStorages = catalog[model];
    if (!catalogStorages) rowErrors.push("model tidak ada di katalog referensi");
    if (storageGb === null || storageGb < 128) {
      rowErrors.push("storage_gb harus bilangan bulat minimal 128");
    } else if (catalogStorages && !catalogStorages.includes(storageGb)) {
      rowErrors.push("storage tidak tersedia untuk model ini");
    }
    if (buyPriceIdr === null || buyPriceIdr <= 0) {
      rowErrors.push("buy_price_idr harus bilangan bulat lebih dari nol");
    }
    if (extraCostIdr === null) rowErrors.push("extra_cost_idr harus bilangan bulat nol atau lebih");
    if (targetSellPriceIdr === null) {
      rowErrors.push("target_sell_price_idr harus bilangan bulat nol atau lebih");
    }
    if (!isValidDate(acquiredAt)) rowErrors.push("acquired_at harus tanggal valid YYYY-MM-DD");
    if (!status) rowErrors.push("status harus available, reserved, atau sold");

    if (status === "sold") {
      if (soldPriceIdr === null || soldPriceIdr <= 0) {
        rowErrors.push("unit sold wajib punya sold_price_idr lebih dari nol");
      }
      if (!isValidDate(soldAt)) rowErrors.push("unit sold wajib punya sold_at valid");
      if (isValidDate(acquiredAt) && isValidDate(soldAt) && soldAt < acquiredAt) {
        rowErrors.push("sold_at tidak boleh sebelum acquired_at");
      }
    } else if (soldPriceRaw !== "" || soldAt !== "") {
      rowErrors.push("sold_price_idr dan sold_at hanya untuk status sold");
    }

    if (rowErrors.length > 0) {
      errors.push("Baris " + line + ": " + rowErrors.join("; ") + ".");
      return;
    }

    if (
      supplierName &&
      !existingSupplierSet.has(supplierName.toLowerCase()) &&
      !newSupplierNames.some((name) => name.toLowerCase() === supplierName.toLowerCase())
    ) {
      newSupplierNames.push(supplierName);
    }
    drafts.push({
      code,
      model,
      storageGb: storageGb as number,
      buyPriceIdr: buyPriceIdr as number,
      extraCostIdr: extraCostIdr as number,
      targetSellPriceIdr: targetSellPriceIdr as number,
      acquiredAt,
      status: status as UnitStatus,
      supplierName,
      soldPriceIdr: status === "sold" ? soldPriceIdr : null,
      soldAt: status === "sold" ? soldAt : null,
    });
  });

  if (rows.length === 1) errors.push("Belum ada baris unit di bawah header.");
  return { drafts, errors, newSupplierNames };
}

function escapeCsv(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function inventoryToCsv(units: InventoryUnit[], suppliers: Supplier[]): string {
  const supplierNameById = new Map(suppliers.map((supplier) => [supplier.id, supplier.name]));
  const lines = [INVENTORY_CSV_COLUMNS.join(",")];
  for (const unit of units) {
    lines.push(
      [
        unit.code,
        unit.model,
        unit.storageGb,
        unit.buyPriceIdr,
        unit.extraCostIdr,
        unit.targetSellPriceIdr,
        unit.acquiredAt,
        unit.status,
        unit.supplierId ? supplierNameById.get(unit.supplierId) ?? "" : "",
        unit.soldPriceIdr,
        unit.soldAt,
      ]
        .map(escapeCsv)
        .join(",")
    );
  }
  return lines.join("\n") + "\n";
}
