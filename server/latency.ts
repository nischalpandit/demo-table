export function latencyFromEnv(env: Record<string, string | undefined>) {
  const fixed = env.API_LATENCY_MS;
  if (fixed === undefined || fixed === '') return {};
  const ms = Number(fixed);
  return { minLatencyMs: ms, maxLatencyMs: ms };
}
