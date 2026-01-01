import { Registry, Counter, Histogram, Gauge, collectDefaultMetrics } from 'prom-client';

const metricsEnabled = process.env.METRICS_ENABLED === 'true';

// Create a custom registry
export const register = new Registry();

// Collect default metrics (CPU, memory, etc.)
if (metricsEnabled) {
  collectDefaultMetrics({ register });
}

// Custom metrics for leaderboard system

// Query latency histogram (milliseconds)
export const queryLatencyHistogram = new Histogram({
  name: 'leaderboard_query_latency_ms',
  help: 'Leaderboard query latency in milliseconds',
  labelNames: ['operation', 'region', 'gameMode'],
  buckets: [5, 10, 25, 50, 100, 250, 500, 1000],
  registers: [register],
});

// Score update latency histogram (milliseconds)
export const scoreUpdateLatencyHistogram = new Histogram({
  name: 'leaderboard_score_update_latency_ms',
  help: 'Score update operation latency in milliseconds',
  labelNames: ['region', 'gameMode'],
  buckets: [5, 10, 25, 50, 100, 250, 500],
  registers: [register],
});

// Cache hit rate counter
export const cacheHitCounter = new Counter({
  name: 'leaderboard_cache_hits_total',
  help: 'Total number of cache hits',
  labelNames: ['cache_type'],
  registers: [register],
});

export const cacheMissCounter = new Counter({
  name: 'leaderboard_cache_misses_total',
  help: 'Total number of cache misses',
  labelNames: ['cache_type'],
  registers: [register],
});

// WebSocket connection count gauge
export const activeConnectionsGauge = new Gauge({
  name: 'leaderboard_active_connections',
  help: 'Number of active WebSocket connections',
  registers: [register],
});

// Score update counter
export const scoreUpdateCounter = new Counter({
  name: 'leaderboard_score_updates_total',
  help: 'Total number of score updates',
  labelNames: ['region', 'gameMode', 'status'],
  registers: [register],
});

// Error counter
export const errorCounter = new Counter({
  name: 'leaderboard_errors_total',
  help: 'Total number of errors',
  labelNames: ['error_type'],
  registers: [register],
});

// Rate limit counter
export const rateLimitCounter = new Counter({
  name: 'leaderboard_rate_limit_exceeded_total',
  help: 'Total number of rate limit violations',
  labelNames: ['playerId'],
  registers: [register],
});

// Anomaly detection counter
export const scoreAnomalyCounter = new Counter({
  name: 'leaderboard_score_anomalies_total',
  help: 'Total number of score submissions flagged as anomalous',
  labelNames: ['region', 'gameMode', 'reason'],
  registers: [register],
});

// Database operation latency
export const dbOperationLatencyHistogram = new Histogram({
  name: 'leaderboard_db_operation_latency_ms',
  help: 'Database operation latency in milliseconds',
  labelNames: ['database', 'operation'],
  buckets: [1, 5, 10, 25, 50, 100, 250, 500, 1000],
  registers: [register],
});

// Subscription active gauge (by region and gameMode)
export const subscriptionsActiveGauge = new Gauge({
  name: 'leaderboard_subscriptions_active',
  help: 'Number of active leaderboard subscriptions',
  labelNames: ['region', 'gameMode'],
  registers: [register],
});

// Leaderboard updates broadcast counter
export const leaderboardUpdatesBroadcastCounter = new Counter({
  name: 'leaderboard_updates_broadcast_total',
  help: 'Total number of leaderboard updates broadcasted',
  labelNames: ['region', 'gameMode'],
  registers: [register],
});

// Daily resets counter (User Story 5 - T099)
export const dailyResetsTotal = new Counter({
  name: 'leaderboard_daily_resets_total',
  help: 'Total number of daily leaderboard resets executed',
  registers: [register],
});

// Reset duration histogram (User Story 5 - T099)
export const resetDurationHistogram = new Histogram({
  name: 'leaderboard_reset_duration_ms',
  help: 'Duration of leaderboard reset operations in milliseconds',
  buckets: [100, 500, 1000, 2000, 5000, 10000, 30000],
  registers: [register],
});

// Leaderboards archived count gauge (User Story 5 - T099)
export const leaderboardsArchivedCount = new Gauge({
  name: 'leaderboard_leaderboards_archived_count',
  help: 'Number of leaderboards archived in last reset',
  registers: [register],
});

export const getMetrics = async (): Promise<string> => {
  return register.metrics();
};
