// api/_handlers/health.ts
function handler(req, res) {
  if (typeof res?.setHeader === "function") {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
  }
  if (req?.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  const clean = (val) => (val || "").trim().replace(/^["']+|["']+$/g, "").trim();
  const payload = {
    ok: true,
    serverless: true,
    node: process.version,
    envConfigured: {
      firebaseProjectId: Boolean(clean(process.env.FIREBASE_PROJECT_ID)),
      lmsEncryptionKey: clean(process.env.LMS_ENCRYPTION_KEY).length >= 16,
      geminiApiKey: Boolean(clean(process.env.GEMINI_API_KEY)),
      upstashRateLimit: Boolean(
        clean(process.env.UPSTASH_REDIS_REST_URL).startsWith("https://") && clean(process.env.UPSTASH_REDIS_REST_TOKEN)
      )
    },
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  };
  if (typeof res?.status === "function" && typeof res?.json === "function") {
    res.status(200).json(payload);
    return;
  }
  res.statusCode = 200;
  res.end(JSON.stringify(payload));
}
export {
  handler as default
};
