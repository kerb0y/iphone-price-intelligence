export function formatIdr(value: number): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(Math.round(value));
  return sign + "Rp" + abs.toLocaleString("id-ID");
}

export function formatStorage(storageGb: number): string {
  if (storageGb >= 1024) return storageGb / 1024 + "TB";
  return storageGb + "GB";
}

export function parseIdrInput(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, "");
  if (!digits) return 0;
  return parseInt(digits, 10);
}
