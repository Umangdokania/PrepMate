export function estimateCost(
  provider: string,
  model: string,
  tokens: number | null,
) {
  if (tokens === null) return null;
  let prices: unknown;
  try {
    prices = JSON.parse(process.env.MODEL_BLENDED_USD_PER_MILLION || "{}");
  } catch {
    return null;
  }
  if (!prices || typeof prices !== "object") return null;
  const rate = (prices as Record<string, unknown>)[provider + "/" + model];
  return typeof rate === "number" && Number.isFinite(rate) && rate >= 0
    ? (tokens * rate) / 1000000
    : null;
}
