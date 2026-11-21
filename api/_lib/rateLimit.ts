import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

export type RateBucket = 'ai' | 'aiDaily' | 'upload' | 'economy' | 'lmsConnect' | 'demo';

interface BucketSpec {
  limit: number;
  windowSeconds: number;
  windowLabel: `${number} s` | `${number} m` | `${number} h` | `${number} d`;
  message: string;
}

const BUCKET_SPECS: Record<RateBucket, BucketSpec> = {
  ai: {
    limit: 20,
    windowSeconds: 3600,
    windowLabel: '1 h',
    message: 'Batas permintaan AI per jam tercapai (maks 20/jam). Silakan tunggu sebentar.',
  },
  aiDaily: {
    limit: 80,
    windowSeconds: 86400,
    windowLabel: '1 d',
    message: 'Batas harian permintaan AI tercapai. Silakan coba lagi besok.',
  },
  upload: {
    limit: 30,
    windowSeconds: 3600,
    windowLabel: '1 h',
    message: 'Terlalu banyak unggahan file dalam satu jam. Silakan tunggu beberapa saat.',
  },
  economy: {
    limit: 30,
    windowSeconds: 60,
    windowLabel: '1 m',
    message: 'Terlalu banyak aksi poin/toko dalam satu menit. Pelan-pelan ya!',
  },
  lmsConnect: {
    limit: 5,
    windowSeconds: 3600,
    windowLabel: '1 h',
    message: 'Terlalu banyak percobaan koneksi LMS (maks 5/jam). Silakan tunggu sebelum mencoba lagi.',
  },
  demo: {
    limit: 60,
    windowSeconds: 60,
    windowLabel: '1 m',
    message: 'Terlalu banyak permintaan mode demo. Silakan tunggu sebentar.',
  },
};

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  message: string;
}

const memoryWindows = new Map<string, { count: number; resetAt: number }>();

let upstashRedis: Redis | null | undefined;
const upstashLimiters = new Map<RateBucket, Ratelimit>();

function getUpstashLimiter(bucket: RateBucket): Ratelimit | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/^["']+|["']+$/g, '').trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim().replace(/^["']+|["']+$/g, '').trim();
  if (!url || !token || !url.startsWith('https://')) return null;

  if (upstashRedis === undefined) {
    try {
      upstashRedis = new Redis({ url, token });
    } catch {
      upstashRedis = null;
      return null;
    }
  }
  if (!upstashRedis) return null;

  let limiter = upstashLimiters.get(bucket);
  if (!limiter) {
    const spec = BUCKET_SPECS[bucket];
    limiter = new Ratelimit({
      redis: upstashRedis,
      limiter: Ratelimit.slidingWindow(spec.limit, spec.windowLabel),
      prefix: `animalstudy:rl:${bucket}`,
      analytics: false,
    });
    upstashLimiters.set(bucket, limiter);
  }
  return limiter;
}

function checkMemoryRateLimit(bucket: RateBucket, identifier: string): RateLimitResult {
  const spec = BUCKET_SPECS[bucket];
  const now = Date.now();
  const key = `${bucket}:${identifier}`;
  const current = memoryWindows.get(key);

  if (memoryWindows.size > 5000) {
    for (const [k, entry] of memoryWindows.entries()) {
      if (entry.resetAt <= now) memoryWindows.delete(k);
    }
  }

  if (!current || current.resetAt <= now) {
    memoryWindows.set(key, {
      count: 1,
      resetAt: now + spec.windowSeconds * 1000,
    });
    return {
      allowed: true,
      limit: spec.limit,
      remaining: Math.max(0, spec.limit - 1),
      retryAfterSeconds: spec.windowSeconds,
      message: spec.message,
    };
  }

  if (current.count >= spec.limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
    return {
      allowed: false,
      limit: spec.limit,
      remaining: 0,
      retryAfterSeconds,
      message: spec.message,
    };
  }

  current.count += 1;
  return {
    allowed: true,
    limit: spec.limit,
    remaining: Math.max(0, spec.limit - current.count),
    retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    message: spec.message,
  };
}

export async function checkRateLimit(bucket: RateBucket, identifier: string): Promise<RateLimitResult> {
  const spec = BUCKET_SPECS[bucket];
  const safeId = (identifier || 'anonymous').slice(0, 128);
  const limiter = getUpstashLimiter(bucket);

  if (limiter) {
    try {
      const res = await limiter.limit(safeId);
      const retryAfterSeconds = Math.max(1, Math.ceil((res.reset - Date.now()) / 1000));
      return {
        allowed: res.success,
        limit: res.limit,
        remaining: Math.max(0, res.remaining),
        retryAfterSeconds,
        message: spec.message,
      };
    } catch {
      // Fall back to in-memory limiter if Upstash is temporarily unreachable
    }
  }

  return checkMemoryRateLimit(bucket, safeId);
}

export async function enforceRateLimit(
  bucket: RateBucket,
  identifier: string,
  res: any
): Promise<boolean> {
  const result = await checkRateLimit(bucket, identifier);
  if (typeof res?.setHeader === 'function') {
    res.setHeader('X-RateLimit-Limit', String(result.limit));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
  }
  if (!result.allowed) {
    if (typeof res?.setHeader === 'function') {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
    }
    if (typeof res?.status === 'function' && typeof res?.json === 'function') {
      res.status(429).json({ error: result.message });
    } else if (res) {
      if (typeof res.setHeader === 'function') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
      }
      res.statusCode = 429;
      if (typeof res.end === 'function') {
        res.end(JSON.stringify({ error: result.message }));
      }
    }
    return false;
  }
  return true;
}

export function extractClientIp(req: {
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}): string {
  const forwarded = req.headers?.['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (typeof raw === 'string' && raw.trim()) {
    return raw.split(',')[0].trim().slice(0, 64);
  }
  return req.socket?.remoteAddress || 'unknown';
}
