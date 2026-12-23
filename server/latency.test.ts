import { latencyFromEnv } from './latency';

describe('latencyFromEnv', () => {
  it('keeps the random default when the variable is not set', () => {
    expect(latencyFromEnv({})).toEqual({});
    expect(latencyFromEnv({ API_LATENCY_MS: '' })).toEqual({});
  });

  it('pins the latency to a fixed value', () => {
    expect(latencyFromEnv({ API_LATENCY_MS: '300' })).toEqual({ minLatencyMs: 300, maxLatencyMs: 300 });
    expect(latencyFromEnv({ API_LATENCY_MS: '0' })).toEqual({ minLatencyMs: 0, maxLatencyMs: 0 });
  });
});
