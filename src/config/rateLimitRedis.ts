import Redis from "ioredis";

const redisUrl = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";

// 限流使用獨立的 Redis 連線，避免重試與逾時設定影響 BullMQ 影片佇列。
export const rateLimitRedis = new Redis(redisUrl, {
  enableOfflineQueue: false,
  maxRetriesPerRequest: 1,
  connectTimeout: 1_000,
  commandTimeout: 1_500,
});
