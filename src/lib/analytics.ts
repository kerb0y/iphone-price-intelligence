// Analytics engine: fungsi deterministik murni. Semua uang bilangan bulat rupiah.
// Lapisan ini yang menghitung angka. Tidak ada LLM di slice MVP ini.

export interface ProfitInput {
  buyPriceIdr: number;
  directCostIdr: number;
  sellPriceIdr: number;
  transactionCostIdr: number;
  targetProfitIdr?: number;
}

export interface ProfitResult {
  totalCapitalIdr: number;
  grossProfitIdr: number;
  netProfitIdr: number;
  roiPercent: number;
  breakEvenPriceIdr: number;
}

export function calculateProfit(input: ProfitInput): ProfitResult {
  const totalCapitalIdr = input.buyPriceIdr + input.directCostIdr;
  const grossProfitIdr = input.sellPriceIdr - totalCapitalIdr;
  const netProfitIdr = grossProfitIdr - input.transactionCostIdr;
  const roiPercent = totalCapitalIdr > 0 ? (netProfitIdr / totalCapitalIdr) * 100 : 0;
  const breakEvenPriceIdr =
    totalCapitalIdr + input.transactionCostIdr + (input.targetProfitIdr ?? 0);
  return { totalCapitalIdr, grossProfitIdr, netProfitIdr, roiPercent, breakEvenPriceIdr };
}

export interface MaxBuyInput {
  anchorPriceIdr: number;
  directCostIdr: number;
  targetProfitIdr: number;
  riskReserveIdr: number;
}

// Harga ambil maksimum dihitung mundur dari jangkar referensi:
// jangkar dikurangi biaya langsung, target profit, dan cadangan risiko.
export function maxBuyPrice(input: MaxBuyInput): number {
  return (
    input.anchorPriceIdr -
    input.directCostIdr -
    input.targetProfitIdr -
    input.riskReserveIdr
  );
}

export type OfferStatus = "layak" | "negosiasi" | "terlalu_mahal";

export interface OfferAssessment {
  status: OfferStatus;
  maxBuyIdr: number;
  // Positif berarti penawaran masih di bawah batas aman.
  marginToLimitIdr: number;
}

// Batas negosiasi: penawaran sampai 5 persen di atas batas aman masih
// dianggap wilayah tawar. Di atas itu statusnya terlalu mahal.
export const NEGOTIATION_BAND_PERCENT = 5;

export function assessOffer(offerPriceIdr: number, maxBuyIdr: number): OfferAssessment {
  const marginToLimitIdr = maxBuyIdr - offerPriceIdr;
  let status: OfferStatus;
  if (offerPriceIdr <= maxBuyIdr) {
    status = "layak";
  } else if (offerPriceIdr <= maxBuyIdr * (1 + NEGOTIATION_BAND_PERCENT / 100)) {
    status = "negosiasi";
  } else {
    status = "terlalu_mahal";
  }
  return { status, maxBuyIdr, marginToLimitIdr };
}

export type UnitStatus = "available" | "reserved" | "sold";

export interface InventoryUnit {
  id: string;
  code: string;
  model: string;
  storageGb: number;
  buyPriceIdr: number;
  extraCostIdr: number;
  targetSellPriceIdr: number;
  acquiredAt: string; // YYYY-MM-DD
  status: UnitStatus;
  soldPriceIdr: number | null;
  soldAt: string | null;
  supplierId?: string | null;
}

export function unitCapitalIdr(unit: InventoryUnit): number {
  return unit.buyPriceIdr + unit.extraCostIdr;
}

export function unitRealizedProfitIdr(unit: InventoryUnit): number {
  if (unit.status !== "sold" || unit.soldPriceIdr === null) return 0;
  return unit.soldPriceIdr - unitCapitalIdr(unit);
}

export function daysInStock(acquiredAt: string, today: Date): number {
  const start = new Date(acquiredAt + "T00:00:00");
  const diffMs = today.getTime() - start.getTime();
  return Math.max(0, Math.floor(diffMs / 86400000));
}

export interface InventorySummary {
  lockedCapitalIdr: number;
  realizedProfitIdr: number;
  availableCount: number;
  soldCount: number;
  oldestAvailable: { unit: InventoryUnit; days: number } | null;
}

export function summarizeInventory(units: InventoryUnit[], today: Date): InventorySummary {
  const held = units.filter((u) => u.status !== "sold");
  const available = units.filter((u) => u.status === "available");
  const sold = units.filter((u) => u.status === "sold");
  let oldestAvailable: InventorySummary["oldestAvailable"] = null;
  for (const unit of available) {
    const days = daysInStock(unit.acquiredAt, today);
    if (!oldestAvailable || days > oldestAvailable.days) {
      oldestAvailable = { unit, days };
    }
  }
  return {
    lockedCapitalIdr: held.reduce((sum, u) => sum + unitCapitalIdr(u), 0),
    realizedProfitIdr: sold.reduce((sum, u) => sum + unitRealizedProfitIdr(u), 0),
    availableCount: available.length,
    soldCount: sold.length,
    oldestAvailable,
  };
}
