import { createHash } from "node:crypto";
import type { Request, RequestHandler } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { RedisStore, type RedisReply } from "rate-limit-redis";
import { rateLimitRedis } from "../config/rateLimitRedis.js";
import { AppError } from "../utils/errors.js";

type FailureMode = "open" | "closed";
type LimitOptions = {
  name: string;
  windowMs: number;
  limit: number;
  failureMode: FailureMode;
  keyGenerator?: (req: Request) => string;
  message?: string;
};

const redisCommand = (command: string, ...args: string[]) =>
  rateLimitRedis.call(command, ...args) as Promise<RedisReply>;

const requestIpKey = (req: Request): string =>
  req.ip ? ipKeyGenerator(req.ip) : "unknown-ip";

const emailKey = (req: Request): string => {
  const email = String(req.body?.email ?? "")
    .trim()
    .toLowerCase();
  if (!email) return `ip:${requestIpKey(req)}`;
  return `email:${createHash("sha256").update(email).digest("hex")}`;
};

const routeIpKey = (req: Request): string =>
  `${requestIpKey(req)}:${req.method}:${req.baseUrl}${req.path}`;

const create = ({
  name,
  windowMs,
  limit,
  failureMode,
  keyGenerator,
  message = "請求過於頻繁，請稍後再試",
}: LimitOptions): RequestHandler => {
  const limiter = rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator,
    passOnStoreError: failureMode === "open",
    store: new RedisStore({
      prefix: `tangy:rate-limit:${name}:`,
      sendCommand: redisCommand,
    }),
    handler: (req, res) => {
      const resetAt = (
        req as Request & { rateLimit?: { resetTime?: Date } }
      ).rateLimit?.resetTime?.getTime();
      if (resetAt) {
        res.setHeader(
          "Retry-After",
          String(Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))),
        );
      }
      res.status(429).json({ state: false, errors: { message } });
    },
  });

  if (failureMode === "open") return limiter;

  // Redis 無法執行限流時，敏感操作一律拒絕請求。
  return (req, res, next) =>
    limiter(req, res, (error?: unknown) => {
      if (error) {
        next(new AppError("限流服務暫時無法使用，請稍後再試", 503));
        return;
      }
      next();
    });
};

/** 集中管理四種由寬到嚴的限流級別。 */
const ONE_MINUTE_MS = 60_000;
const FIFTEEN_MINUTES_MS = 15 * ONE_MINUTE_MS;

export const rateLimitLevels = {
  level1: { windowMs: ONE_MINUTE_MS, limit: 1_200 },
  level2: { windowMs: ONE_MINUTE_MS, limit: 120 },
  level3: { windowMs: FIFTEEN_MINUTES_MS, limit: 20 },
  level4: { windowMs: FIFTEEN_MINUTES_MS, limit: 10 },
} as const;

type RateLimitTier = keyof typeof rateLimitLevels;
type RateLimitScope = "ip" | "account" | "user";
type RateLimitAssignments = Partial<Record<RateLimitScope, RateLimitTier>>;

const userKey = (req: Request): string =>
  `user:${req.user?.id ?? requestIpKey(req)}`;

const keyGeneratorFor = (scope: RateLimitScope) => {
  if (scope === "account") return emailKey;
  if (scope === "user") return userKey;
  return undefined;
};

export const rateLimitFactory = {
  /** 依 IP 統計整個 App 的請求總量；Redis 故障時放行。 */
  application: () =>
    create({
      name: "application-ip",
      ...rateLimitLevels.level1,
      failureMode: "open",
    }),

  /** 依 IP、HTTP 方法與路由分別計數；Redis 故障時放行。 */
  apiEndpoint: () =>
    create({
      name: "api-endpoint",
      ...rateLimitLevels.level2,
      failureMode: "open",
      keyGenerator: routeIpKey,
    }),

  /** 依指定級別與計數對象建立限流器。 */
  limits: (
    name: string,
    assignments: RateLimitAssignments,
    failureMode: FailureMode = "open",
  ): RequestHandler[] =>
    (Object.entries(assignments) as [RateLimitScope, RateLimitTier][]).map(
      ([scope, tier]) =>
        create({
          name: `${name}-${scope}`,
          ...rateLimitLevels[tier],
          failureMode,
          keyGenerator: keyGeneratorFor(scope),
        }),
    ),
};
