// server/src/app.ts
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { rateLimit as rateLimit2 } from "express-rate-limit";
import helmet from "helmet";
import mongoose4 from "mongoose";

// server/src/middleware/errors.ts
var HttpError = class extends Error {
  status;
  code;
  constructor(status, code, message) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
};
function notFoundHandler(_req, res) {
  res.status(404).json({ error: "Not found." });
}
function createErrorHandler(config) {
  return function errorHandler(error, _req, res, next) {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message, code: error.code });
      return;
    }
    if (error && typeof error === "object") {
      const typed = error;
      if (typed.type === "entity.parse.failed") {
        res.status(400).json({ error: "Invalid JSON request body." });
        return;
      }
      if (typed.type === "entity.too.large" || typed.status === 413) {
        res.status(413).json({ error: "Request body is too large." });
        return;
      }
    }
    if (config.nodeEnv !== "test") {
      console.error("[server] Unhandled request error:", error);
    }
    res.status(500).json({ error: "Internal server error." });
  };
}

// server/src/middleware/origin.ts
var SAFE_METHODS = /* @__PURE__ */ new Set(["GET", "HEAD", "OPTIONS"]);
function normalizeOrigin(value) {
  try {
    const parsed = new URL(value);
    return parsed.origin;
  } catch {
    return null;
  }
}
function createOriginGuard(allowedOrigins) {
  const allowed = new Set(allowedOrigins.map((origin) => normalizeOrigin(origin)).filter(Boolean));
  return function originGuard(req, res, next) {
    if (SAFE_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }
    let candidate = req.get("origin") ?? void 0;
    if (!candidate) {
      const referer = req.get("referer");
      if (referer) {
        candidate = normalizeOrigin(referer) ?? void 0;
      }
    }
    const normalized = candidate ? normalizeOrigin(candidate) : null;
    if (!normalized || !allowed.has(normalized)) {
      res.status(403).json({ error: "Origin check failed." });
      return;
    }
    next();
  };
}

// server/src/routes/auth.ts
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";

// server/src/models/Owner.ts
import mongoose from "mongoose";
var { Schema } = mongoose;
var OWNER_SINGLETON_ID = "owner";
var ownerSchema = new Schema(
  {
    _id: {
      type: String,
      required: true,
      immutable: true,
      enum: [OWNER_SINGLETON_ID]
    },
    username: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      minlength: 1,
      maxlength: 64
    },
    passwordHash: {
      type: String,
      required: true,
      select: false
    },
    passwordAlgorithm: {
      type: String,
      required: true,
      enum: ["argon2id"],
      default: "argon2id"
    },
    createdAt: { type: Date, required: true, default: Date.now },
    updatedAt: { type: Date, required: true, default: Date.now }
  },
  {
    versionKey: false,
    collection: "owners"
  }
);
ownerSchema.set("toJSON", {
  transform(_doc, ret) {
    const output = { ...ret };
    delete output.passwordHash;
    delete output.passwordAlgorithm;
    delete output.__v;
    return output;
  }
});
var OwnerModel = mongoose.models.Owner ?? mongoose.model("Owner", ownerSchema);

// server/src/security/cookies.ts
var SESSION_COOKIE_NAME = "hakku_session";
var CSRF_COOKIE_NAME = "hakku_csrf";
function baseCookieOptions(config) {
  return {
    secure: config.cookieSecure,
    sameSite: "strict",
    path: "/"
  };
}
function setAuthCookies(res, config, sessionToken, csrfToken) {
  res.cookie(SESSION_COOKIE_NAME, sessionToken, {
    ...baseCookieOptions(config),
    httpOnly: true,
    maxAge: config.sessionTtlMs
  });
  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    ...baseCookieOptions(config),
    httpOnly: false,
    maxAge: config.sessionTtlMs
  });
}
function clearAuthCookies(res, config) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    ...baseCookieOptions(config),
    httpOnly: true
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    ...baseCookieOptions(config),
    httpOnly: false
  });
}

// server/src/models/Session.ts
import mongoose2 from "mongoose";
var { Schema: Schema2 } = mongoose2;
var sessionSchema = new Schema2(
  {
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      minlength: 64,
      maxlength: 64
    },
    ownerId: {
      type: String,
      required: true,
      default: "owner",
      index: true
    },
    createdAt: { type: Date, required: true, default: Date.now },
    expiresAt: { type: Date, required: true }
  },
  {
    versionKey: false,
    collection: "sessions"
  }
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
var SessionModel = mongoose2.models.Session ?? mongoose2.model("Session", sessionSchema);

// server/src/security/tokens.ts
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
function generateOpaqueToken() {
  return randomBytes(32).toString("base64url");
}
function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}
function safeEqualSecret(a, b) {
  const digestA = createHash("sha256").update(a).digest();
  const digestB = createHash("sha256").update(b).digest();
  return timingSafeEqual(digestA, digestB);
}
function safeEqualToken(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length === 0 || a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

// server/src/security/sessions.ts
async function createSession(ownerId, ttlMs, now = /* @__PURE__ */ new Date()) {
  const token = generateOpaqueToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(now.getTime() + ttlMs);
  const doc = await SessionModel.create({
    tokenHash,
    ownerId,
    createdAt: now,
    expiresAt
  });
  return {
    token,
    sessionId: doc._id.toString(),
    expiresAt
  };
}
async function findActiveSession(token, now = /* @__PURE__ */ new Date()) {
  if (!token || token.length < 32 || token.length > 256) return null;
  const tokenHash = hashToken(token);
  const session = await SessionModel.findOne({
    tokenHash,
    expiresAt: { $gt: now }
  }).lean();
  if (!session) return null;
  return {
    sessionId: session._id,
    ownerId: session.ownerId,
    expiresAt: session.expiresAt
  };
}
async function revokeSessionByToken(token) {
  if (!token) return;
  await SessionModel.deleteOne({ tokenHash: hashToken(token) });
}

// server/src/middleware/auth.ts
function createRequireAuth(config) {
  return async function requireAuth(req, res, next) {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof token !== "string" || !token) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const session = await findActiveSession(token);
    if (!session) {
      clearAuthCookies(res, config);
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const owner = await OwnerModel.findById(session.ownerId).lean();
    if (!owner) {
      clearAuthCookies(res, config);
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    req.auth = {
      owner: {
        id: owner._id,
        username: owner.username,
        createdAt: owner.createdAt
      },
      sessionId: session.sessionId.toString(),
      expiresAt: session.expiresAt
    };
    next();
  };
}

// server/src/middleware/csrf.ts
function requireCsrf(req, res, next) {
  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.get("x-csrf-token");
  if (typeof cookieToken !== "string" || typeof headerToken !== "string" || headerToken.length < 32 || !safeEqualToken(cookieToken, headerToken)) {
    res.status(403).json({ error: "CSRF check failed." });
    return;
  }
  next();
}

// server/src/security/passwords.ts
import argon2 from "argon2";
var ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1
};
async function hashPassword(password) {
  return await argon2.hash(password, ARGON2_OPTIONS);
}
async function verifyPassword(hash, password) {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

// server/src/routes/auth.ts
var usernameSchema = z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9._-]+$/, "Username may contain letters, numbers, dots, underscores, and hyphens.").transform((value) => value.toLowerCase());
var setupSchema = z.object({
  setupSecret: z.string().min(1).max(512),
  username: usernameSchema.optional(),
  password: z.string().min(12, "Password must be at least 12 characters.").max(128)
});
var loginSchema = z.object({
  username: usernameSchema.optional(),
  password: z.string().min(1).max(128)
});
function toPublicUser(owner) {
  return {
    id: owner._id,
    username: owner.username,
    createdAt: owner.createdAt instanceof Date ? owner.createdAt.toISOString() : new Date(owner.createdAt).toISOString()
  };
}
function sendValidationError(res, error) {
  res.status(400).json({
    error: "Invalid request body.",
    details: error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message
    }))
  });
}
function isDuplicateKeyError(error) {
  return Boolean(
    error && typeof error === "object" && "code" in error && error.code === 11e3
  );
}
function normalizedLoginAccountKey(req) {
  const body = req.body;
  if (body && typeof body === "object" && "username" in body) {
    const raw = body.username;
    if (typeof raw === "string") {
      const normalized = raw.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 64);
      if (normalized) return `account:${normalized}`;
    }
  }
  return "account:owner";
}
function createAuthRouter(config) {
  const router = Router();
  const requireAuth = createRequireAuth(config);
  const rateLimitHandler = (_req, res) => {
    res.status(429).json({ error: "Too many authentication attempts. Please try again later." });
  };
  const sharedLimiterOptions = {
    windowMs: config.authRateLimitWindowMs,
    limit: config.authRateLimitMax,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: rateLimitHandler
  };
  const setupLimiter = rateLimit({ ...sharedLimiterOptions });
  const loginIpLimiter = rateLimit({ ...sharedLimiterOptions });
  const loginAccountLimiter = rateLimit({
    ...sharedLimiterOptions,
    keyGenerator: (req) => normalizedLoginAccountKey(req),
    skipSuccessfulRequests: true
  });
  router.get("/status", async (req, res) => {
    const owner = await OwnerModel.findById(OWNER_SINGLETON_ID).lean();
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    const session = owner && typeof token === "string" ? await findActiveSession(token) : null;
    if (owner && typeof token === "string" && !session) {
      clearAuthCookies(res, config);
    }
    const authenticated = Boolean(owner && session);
    res.json({
      setupRequired: !owner,
      authenticated,
      user: owner && authenticated ? toPublicUser(owner) : null
    });
  });
  router.post("/setup", setupLimiter, async (req, res) => {
    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    if (!safeEqualSecret(parsed.data.setupSecret, config.ownerSetupSecret)) {
      res.status(403).json({ error: "Invalid setup secret." });
      return;
    }
    if (await OwnerModel.exists({ _id: OWNER_SINGLETON_ID })) {
      res.status(409).json({ error: "Owner setup is already complete." });
      return;
    }
    const username = parsed.data.username ?? "owner";
    const passwordHash = await hashPassword(parsed.data.password);
    let owner;
    try {
      owner = await OwnerModel.create({
        _id: OWNER_SINGLETON_ID,
        username,
        passwordHash,
        passwordAlgorithm: "argon2id"
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        res.status(409).json({ error: "Owner setup is already complete." });
        return;
      }
      throw error;
    }
    const session = await createSession(OWNER_SINGLETON_ID, config.sessionTtlMs);
    const csrfToken = generateOpaqueToken();
    setAuthCookies(res, config, session.token, csrfToken);
    res.status(201).json({ user: toPublicUser(owner) });
  });
  router.post("/login", loginIpLimiter, loginAccountLimiter, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }
    const owner = await OwnerModel.findById(OWNER_SINGLETON_ID).select("+passwordHash").lean();
    if (!owner) {
      res.status(401).json({ error: "Invalid credentials." });
      return;
    }
    const suppliedUsername = parsed.data.username ?? owner.username;
    const passwordOk = await verifyPassword(owner.passwordHash, parsed.data.password);
    const usernameMatches = suppliedUsername === owner.username;
    if (!usernameMatches || !passwordOk) {
      res.status(401).json({ error: "Invalid credentials." });
      return;
    }
    const session = await createSession(OWNER_SINGLETON_ID, config.sessionTtlMs);
    const csrfToken = generateOpaqueToken();
    setAuthCookies(res, config, session.token, csrfToken);
    res.json({ user: toPublicUser(owner) });
  });
  router.post("/logout", requireAuth, requireCsrf, async (req, res) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    await revokeSessionByToken(typeof token === "string" ? token : void 0);
    clearAuthCookies(res, config);
    res.status(204).end();
  });
  router.get("/me", requireAuth, (req, res) => {
    if (!req.auth) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const user = req.auth.owner;
    res.json({
      user: {
        id: user.id,
        username: user.username,
        createdAt: user.createdAt.toISOString()
      }
    });
  });
  return router;
}

// server/src/routes/workspace.ts
import { Router as Router2 } from "express";
import { z as z2 } from "zod";

// src/services/calculations.ts
function getLocalDateKey(date = /* @__PURE__ */ new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function getOffsetDateKey(daysOffset, base = /* @__PURE__ */ new Date()) {
  const next = new Date(base);
  next.setDate(next.getDate() + daysOffset);
  return getLocalDateKey(next);
}
function isHabitCompletedOn(habit, dateKey) {
  const val = habit.history[dateKey] ?? 0;
  return val >= habit.target;
}
function isHabitRestOn(habit, dateKey) {
  return habit.restDates.includes(dateKey);
}
function calculateSleepDurationHours(bedtime, wakeTime) {
  const [bH, bM] = bedtime.split(":").map(Number);
  const [wH, wM] = wakeTime.split(":").map(Number);
  if (Number.isNaN(bH) || Number.isNaN(bM) || Number.isNaN(wH) || Number.isNaN(wM)) {
    return 0;
  }
  const bedMins = bH * 60 + bM;
  let wakeMins = wH * 60 + wM;
  if (wakeMins <= bedMins) wakeMins += 24 * 60;
  return Math.round((wakeMins - bedMins) / 60 * 100) / 100;
}
var CURRENCY_RATES_FROM_BDT = {
  BDT: { rate: 1, symbol: "\u09F3", label: "Bangladeshi Taka (BDT)" },
  USD: { rate: 1 / 120, symbol: "$", label: "US Dollar (USD)" },
  EUR: { rate: 1 / 130, symbol: "\u20AC", label: "Euro (EUR)" },
  GBP: { rate: 1 / 152, symbol: "\xA3", label: "British Pound (GBP)" }
};

// src/services/gardenCatalog.ts
var GARDEN_GRID_SIZE = 32;
var DAILY_GARDEN_COIN_CAP = 150;
var REFUND_RATIO = 0.6;
var STARTER_COINS = 75;
var STARTER_GRANT_VERSION = 1;
var MAX_VISIBLE_TRANSACTIONS = 500;
var DEFAULT_ACTIVITY_COIN_REWARDS = {
  "act-english": 15,
  "act-academic": 25,
  "act-programming": 40,
  "act-walking": 15,
  "act-workout": 10
};
var GARDEN_REGIONS = [
  {
    id: "starter_meadow",
    name: "Starter Meadow",
    description: "Your cozy cottage, old ancestor tree, quiet pond, and starter blooms.",
    originX: 11,
    originY: 11,
    width: 10,
    height: 10,
    unlockLevel: 1,
    coinCost: 0,
    landmarkLabel: "Cottage & Old Tree"
  },
  {
    id: "flower_valley",
    name: "Flower Valley",
    description: "A sunlit western terrace ready for lavender, poppies, and painted benches.",
    originX: 1,
    originY: 11,
    width: 10,
    height: 10,
    unlockLevel: 3,
    coinCost: 180,
    landmarkLabel: "Sunlit Flower Terrace"
  },
  {
    id: "apple_orchard",
    name: "Apple Orchard",
    description: "Northern orchard ground for fruit trees, stone walls, and a wishing well.",
    originX: 11,
    originY: 1,
    width: 10,
    height: 10,
    unlockLevel: 5,
    coinCost: 340,
    landmarkLabel: "Orchard Grove"
  },
  {
    id: "crystal_pond",
    name: "Crystal Pond",
    description: "Reflective eastern water edge for arched bridges, willows, and moonlit lotuses.",
    originX: 21,
    originY: 11,
    width: 10,
    height: 10,
    unlockLevel: 8,
    coinCost: 580,
    landmarkLabel: "Mirror Pond Edge"
  },
  {
    id: "whispering_forest",
    name: "Whispering Forest",
    description: "Northwest silver birch clearing with trailing ivy arches and owl statues.",
    originX: 1,
    originY: 1,
    width: 10,
    height: 10,
    unlockLevel: 12,
    coinCost: 920,
    landmarkLabel: "Birch Clearing"
  },
  {
    id: "moonlight_hills",
    name: "Moonlight Hills",
    description: "Elevated northeast ridge overlooking the clouds \u2014 ideal for a starlight gazebo.",
    originX: 21,
    originY: 1,
    width: 10,
    height: 10,
    unlockLevel: 16,
    coinCost: 1450,
    landmarkLabel: "Starlight Ridge"
  },
  {
    id: "fantasy_kingdom",
    name: "Fantasy Kingdom",
    description: "Grand southern terrace for the glass conservatory and dream sakura avenue.",
    originX: 1,
    originY: 21,
    width: 30,
    height: 10,
    unlockLevel: 20,
    coinCost: 2200,
    landmarkLabel: "Grand Conservatory Terrace"
  }
];
var GARDEN_CATALOG = [
  // Seeds (8)
  {
    id: "seed-daisy",
    name: "Cloud Star Daisy",
    category: "seeds",
    description: "Soft white-lavender star blossoms that greet the morning mist.",
    price: 20,
    unlockLevel: 1,
    width: 1,
    height: 1,
    terrain: "soil",
    rarity: "common",
    growthDurationHours: 24,
    discoverXp: 25,
    firstMatureXp: 15,
    plantable: true,
    assetKey: "crop-daisy"
  },
  {
    id: "seed-tulip",
    name: "Twilight Tulip",
    category: "seeds",
    description: "Cupped blossoms fading from dream lavender into misty rose.",
    price: 35,
    unlockLevel: 1,
    width: 1,
    height: 1,
    terrain: "soil",
    rarity: "common",
    growthDurationHours: 48,
    discoverXp: 30,
    firstMatureXp: 20,
    plantable: true,
    assetKey: "crop-tulip"
  },
  {
    id: "seed-lavender",
    name: "Dream Lavender",
    category: "seeds",
    description: "Fragrant twilight spikes that hum softly in evening breezes.",
    price: 45,
    unlockLevel: 2,
    width: 1,
    height: 1,
    terrain: "soil",
    rarity: "common",
    growthDurationHours: 48,
    discoverXp: 30,
    firstMatureXp: 20,
    plantable: true,
    assetKey: "crop-lavender"
  },
  {
    id: "seed-poppy",
    name: "Celestial Mint Poppy",
    category: "seeds",
    description: "Delicate seafoam petals veined with pale silver.",
    price: 55,
    unlockLevel: 2,
    width: 1,
    height: 1,
    terrain: "soil",
    rarity: "uncommon",
    growthDurationHours: 72,
    discoverXp: 40,
    firstMatureXp: 25,
    plantable: true,
    assetKey: "crop-poppy"
  },
  {
    id: "seed-rose",
    name: "Misty Rose",
    category: "seeds",
    description: "Velvet blush petals that hold quiet morning dew.",
    price: 75,
    unlockLevel: 3,
    width: 1,
    height: 1,
    terrain: "soil",
    rarity: "uncommon",
    growthDurationHours: 96,
    discoverXp: 45,
    firstMatureXp: 25,
    plantable: true,
    assetKey: "crop-rose"
  },
  {
    id: "seed-lotus",
    name: "Moonlit Lotus",
    category: "seeds",
    description: "Luminous blue-white petals reflecting quiet starlight.",
    price: 110,
    unlockLevel: 4,
    width: 1,
    height: 1,
    terrain: "soil",
    rarity: "rare",
    growthDurationHours: 120,
    discoverXp: 55,
    firstMatureXp: 30,
    plantable: true,
    assetKey: "crop-lotus"
  },
  {
    id: "seed-peony",
    name: "Starlight Peony",
    category: "seeds",
    description: "Full layered blooms prized across the sky islands.",
    price: 140,
    unlockLevel: 6,
    width: 1,
    height: 1,
    terrain: "soil",
    rarity: "rare",
    growthDurationHours: 144,
    discoverXp: 60,
    firstMatureXp: 35,
    plantable: true,
    assetKey: "crop-peony"
  },
  {
    id: "seed-moonflower",
    name: "Astral Moonflower",
    category: "seeds",
    description: "Rare nocturnal bloom radiating a soft indigo aura.",
    price: 220,
    unlockLevel: 10,
    width: 1,
    height: 1,
    terrain: "soil",
    rarity: "mythic",
    growthDurationHours: 240,
    discoverXp: 80,
    firstMatureXp: 40,
    plantable: true,
    assetKey: "crop-moonflower"
  },
  // Trees (5)
  {
    id: "tree-birch",
    name: "Silver Birch",
    category: "trees",
    description: "Pale silver bark and gently swaying cool-mint leaves.",
    price: 150,
    unlockLevel: 4,
    width: 2,
    height: 2,
    terrain: "grass",
    rarity: "common",
    growthDurationHours: 144,
    discoverXp: 45,
    firstMatureXp: 25,
    plantable: true,
    assetKey: "tree-birch"
  },
  {
    id: "tree-apple",
    name: "Orchard Apple Tree",
    category: "trees",
    description: "Warm blossom canopy that anchors the Apple Orchard.",
    price: 180,
    unlockLevel: 5,
    width: 2,
    height: 2,
    terrain: "grass",
    rarity: "uncommon",
    growthDurationHours: 168,
    discoverXp: 55,
    firstMatureXp: 30,
    plantable: true,
    assetKey: "tree-apple"
  },
  {
    id: "tree-willow",
    name: "Weeping Mist Willow",
    category: "trees",
    description: "Draped silvery tendrils brushing quietly beside ponds.",
    price: 260,
    unlockLevel: 8,
    width: 2,
    height: 2,
    terrain: "grass",
    rarity: "rare",
    growthDurationHours: 240,
    discoverXp: 65,
    firstMatureXp: 35,
    plantable: true,
    assetKey: "tree-willow"
  },
  {
    id: "tree-sakura",
    name: "Dream Sakura Tree",
    category: "trees",
    description: "Lush misty-rose boughs drifting petals across the lawn.",
    price: 380,
    unlockLevel: 10,
    width: 2,
    height: 2,
    terrain: "grass",
    rarity: "epic",
    growthDurationHours: 336,
    discoverXp: 75,
    firstMatureXp: 40,
    plantable: true,
    assetKey: "tree-sakura"
  },
  {
    id: "tree-elder",
    name: "Whispering Elder Tree",
    category: "trees",
    description: "A mythic canopy softly gleaming in moonlit dusk.",
    price: 620,
    unlockLevel: 16,
    width: 2,
    height: 2,
    terrain: "grass",
    rarity: "mythic",
    growthDurationHours: 504,
    discoverXp: 80,
    firstMatureXp: 40,
    plantable: true,
    assetKey: "tree-elder"
  },
  // Flowers & Plants (3)
  {
    id: "plant-moss",
    name: "Velvet Moss Mound",
    category: "flowers_plants",
    description: "Soft cushion of painted mint moss for quiet corners.",
    price: 25,
    unlockLevel: 1,
    width: 1,
    height: 1,
    terrain: "grass",
    rarity: "common",
    assetKey: "plant-moss"
  },
  {
    id: "plant-fern",
    name: "Dewy Fern Cluster",
    category: "flowers_plants",
    description: "Graceful arched fronds gathered beside fences and trees.",
    price: 30,
    unlockLevel: 1,
    width: 1,
    height: 1,
    terrain: "grass",
    rarity: "common",
    assetKey: "plant-fern"
  },
  {
    id: "plant-planter",
    name: "Painted Herb Box",
    category: "flowers_plants",
    description: "Timber window planter overflowing with lavender sprigs.",
    price: 65,
    unlockLevel: 3,
    width: 1,
    height: 1,
    terrain: "grass",
    rarity: "uncommon",
    assetKey: "plant-planter"
  },
  // Bushes & Vines (3)
  {
    id: "bush-hedge",
    name: "Soft Cloud Hedge",
    category: "bushes_vines",
    description: "Rounded storybook greenery for framing pathways.",
    price: 40,
    unlockLevel: 1,
    width: 1,
    height: 1,
    terrain: "grass",
    rarity: "common",
    assetKey: "bush-hedge"
  },
  {
    id: "bush-vine-wall",
    name: "Trailing Ivy Trellis",
    category: "bushes_vines",
    description: "Weathered timber lattice draped in curling ivy.",
    price: 95,
    unlockLevel: 3,
    width: 1,
    height: 1,
    terrain: "grass",
    rarity: "common",
    assetKey: "bush-vine-wall"
  },
  {
    id: "bush-rose-arch",
    name: "Misty Rose Arch",
    category: "bushes_vines",
    description: "Romantic garden archway wreathed in blush roses.",
    price: 140,
    unlockLevel: 4,
    width: 2,
    height: 1,
    terrain: "grass",
    rarity: "uncommon",
    assetKey: "bush-rose-arch"
  },
  // Decorations (5)
  {
    id: "dec-path",
    name: "Cobblestone Path",
    category: "decorations",
    description: "Hand-laid pale slate stepping stones for meadow walks.",
    price: 15,
    unlockLevel: 1,
    width: 1,
    height: 1,
    terrain: "any",
    rarity: "common",
    assetKey: "dec-path-cobble"
  },
  {
    id: "dec-fence",
    name: "Carved Wood Fence",
    category: "decorations",
    description: "Cozy plum-wood railing dusted with quiet moss.",
    price: 25,
    unlockLevel: 1,
    width: 1,
    height: 1,
    terrain: "grass",
    rarity: "common",
    assetKey: "dec-fence-wood"
  },
  {
    id: "dec-lantern",
    name: "Glowglass Lantern",
    category: "decorations",
    description: "Warm teardrop lantern softly lighting dusk strolls.",
    price: 55,
    unlockLevel: 2,
    width: 1,
    height: 1,
    terrain: "grass",
    rarity: "common",
    assetKey: "dec-lantern-glowglass"
  },
  {
    id: "dec-birdbath",
    name: "Moonstone Birdbath",
    category: "decorations",
    description: "Shallow carved basin shimmering under moonlight.",
    price: 90,
    unlockLevel: 3,
    width: 1,
    height: 1,
    terrain: "grass",
    rarity: "uncommon",
    assetKey: "dec-birdbath"
  },
  {
    id: "dec-statue",
    name: "Celestial Owl Statue",
    category: "decorations",
    description: "Quiet guardian sculpted in pale twilight stone.",
    price: 210,
    unlockLevel: 8,
    width: 1,
    height: 1,
    terrain: "grass",
    rarity: "rare",
    assetKey: "dec-statue"
  },
  // Furniture (3)
  {
    id: "furn-bench",
    name: "Painted Garden Bench",
    category: "furniture",
    description: "Indigo timber seat with soft lavender cushions.",
    price: 85,
    unlockLevel: 2,
    width: 2,
    height: 1,
    terrain: "grass",
    rarity: "common",
    assetKey: "furn-bench"
  },
  {
    id: "furn-tea",
    name: "Indigo Tea Table",
    category: "furniture",
    description: "Quiet corner table set with porcelain teacups.",
    price: 135,
    unlockLevel: 4,
    width: 1,
    height: 1,
    terrain: "grass",
    rarity: "uncommon",
    assetKey: "furn-tea"
  },
  {
    id: "furn-swing",
    name: "Blossom Canopy Swing",
    category: "furniture",
    description: "Timber swing shaded by softly swaying petals.",
    price: 240,
    unlockLevel: 9,
    width: 2,
    height: 1,
    terrain: "grass",
    rarity: "rare",
    assetKey: "furn-swing"
  },
  // Structures (4)
  {
    id: "struct-well",
    name: "Wishing Well",
    category: "structures",
    description: "Stone-rimmed meadow well with lavender roof shingles.",
    price: 260,
    unlockLevel: 5,
    width: 2,
    height: 2,
    terrain: "grass",
    rarity: "uncommon",
    assetKey: "struct-well"
  },
  {
    id: "struct-bridge",
    name: "Arched Pond Bridge",
    category: "structures",
    description: "Graceful painted footbridge built for pond edges.",
    price: 320,
    unlockLevel: 8,
    width: 2,
    height: 2,
    terrain: "any",
    rarity: "rare",
    assetKey: "struct-bridge"
  },
  {
    id: "struct-gazebo",
    name: "Starlight Gazebo",
    category: "structures",
    description: "Open-air pavilion crowned by curved ironwork and lanterns.",
    price: 540,
    unlockLevel: 12,
    width: 2,
    height: 2,
    terrain: "grass",
    rarity: "epic",
    assetKey: "struct-gazebo"
  },
  {
    id: "struct-greenhouse",
    name: "Glass Conservatory",
    category: "structures",
    description: "Luminous arched glasshouse for the Fantasy Kingdom.",
    price: 820,
    unlockLevel: 16,
    width: 3,
    height: 2,
    terrain: "grass",
    rarity: "mythic",
    assetKey: "struct-greenhouse"
  },
  // Seasonal (1)
  {
    id: "seas-blossom-lamp",
    name: "Seasonal Sky Lantern",
    category: "seasonal",
    description: "Floating paper lantern glowing with seasonal warmth.",
    price: 120,
    unlockLevel: 1,
    width: 1,
    height: 1,
    terrain: "grass",
    rarity: "rare",
    seasonal: true,
    assetKey: "seas-blossom-lamp"
  }
];
var LANDMARK_ITEMS = {
  "landmark-cottage": { name: "Starter Cottage", width: 3, height: 2, assetKey: "struct-cottage" },
  "landmark-ancestor-tree": { name: "Old Ancestor Tree", width: 2, height: 2, assetKey: "tree-ancestor" },
  "landmark-pond": { name: "Natural Meadow Pond", width: 2, height: 2, assetKey: "terrain-water-pond" }
};
var GARDEN_CATALOG_MAP = new Map(
  GARDEN_CATALOG.map((item) => [item.id, item])
);
var GARDEN_REGION_MAP = new Map(
  GARDEN_REGIONS.map((r) => [r.id, r])
);
var COLLECTION_MILESTONES = [
  { count: 5, xp: 60, key: "g-col-5", label: "5 unique species discovered" },
  { count: 10, xp: 100, key: "g-col-10", label: "10 unique species discovered" },
  { count: 15, xp: 150, key: "g-col-15", label: "15 unique species discovered" },
  { count: 25, xp: 200, key: "g-col-25", label: "25 unique species discovered" }
];
var GARDEN_QUESTS = [
  {
    id: "dq-activity",
    kind: "daily",
    title: "Real-World Rhythm",
    description: "Claim 1 Activity Target Coin reward today.",
    coinReward: 15,
    xpReward: 15,
    target: 1
  },
  {
    id: "dq-place",
    kind: "daily",
    title: "Seed of Tomorrow",
    description: "Plant 1 seed or place 1 decoration today.",
    coinReward: 15,
    xpReward: 15,
    target: 1
  },
  {
    id: "dq-collect",
    kind: "daily",
    title: "Quiet Harvest",
    description: "Collect 1 blooming plant today.",
    coinReward: 10,
    xpReward: 10,
    target: 1
  },
  {
    id: "wq-steady",
    kind: "weekly",
    title: "Steady Gardener",
    description: "Earn Activity Target Coins on 4 distinct days this week.",
    coinReward: 60,
    xpReward: 50,
    target: 4
  },
  {
    id: "wq-bloom",
    kind: "weekly",
    title: "Growing Sanctuary",
    description: "Have 3 or more planted crops blooming in your garden.",
    coinReward: 50,
    xpReward: 40,
    target: 3
  },
  {
    id: "lq-first-bloom",
    kind: "long_term",
    title: "First Bloom",
    description: "Grow your first plant to Mature stage.",
    coinReward: 40,
    xpReward: 35,
    target: 1
  },
  {
    id: "lq-land-steward",
    kind: "long_term",
    title: "Land Steward",
    description: "Unlock 3 garden regions.",
    coinReward: 120,
    xpReward: 80,
    target: 3
  },
  {
    id: "lq-botanist",
    kind: "long_term",
    title: "Moonlit Botanist",
    description: "Discover 8 unique plant species.",
    coinReward: 150,
    xpReward: 100,
    target: 8
  }
];
var GARDEN_ACHIEVEMENTS = [
  { id: "gach-first-sprout", title: "First Sprout", description: "Plant your first seed in My Garden.", target: 1 },
  { id: "gach-first-bloom", title: "First Full Bloom", description: "Have any plant reach Mature stage.", target: 1 },
  { id: "gach-decorator", title: "Cozy Decorator", description: "Place 10 objects across your sanctuary.", target: 10 },
  { id: "gach-pioneer", title: "Region Pioneer", description: "Unlock your second garden region.", target: 2 },
  { id: "gach-collector", title: "Quiet Collector", description: "Discover 5 unique plant species.", target: 5 }
];
function createInitialGardenState(nowIso = (/* @__PURE__ */ new Date()).toISOString()) {
  return {
    version: 1,
    starterGrantVersion: STARTER_GRANT_VERSION,
    coins: STARTER_COINS,
    xp: 0,
    unlockedRegions: ["starter_meadow"],
    inventory: {},
    soilPlots: [
      { x: 14, y: 17 },
      { x: 15, y: 17 }
    ],
    plantedCrops: [
      {
        id: "starter-daisy-1",
        itemId: "seed-daisy",
        originX: 13,
        originY: 16,
        width: 1,
        height: 1,
        plantedAtIso: nowIso,
        growthDurationHours: 24
      },
      {
        id: "starter-daisy-2",
        itemId: "seed-daisy",
        originX: 14,
        originY: 16,
        width: 1,
        height: 1,
        plantedAtIso: nowIso,
        growthDurationHours: 24
      },
      {
        id: "starter-daisy-3",
        itemId: "seed-daisy",
        originX: 15,
        originY: 16,
        width: 1,
        height: 1,
        plantedAtIso: nowIso,
        growthDurationHours: 24
      },
      {
        id: "starter-tulip-1",
        itemId: "seed-tulip",
        originX: 13,
        originY: 17,
        width: 1,
        height: 1,
        plantedAtIso: nowIso,
        growthDurationHours: 48
      }
    ],
    placedObjects: [
      {
        id: "starter-cottage",
        itemId: "landmark-cottage",
        originX: 12,
        originY: 12,
        width: 3,
        height: 2,
        placedAtIso: nowIso,
        protected: true
      },
      {
        id: "starter-ancestor-tree",
        itemId: "landmark-ancestor-tree",
        originX: 18,
        originY: 12,
        width: 2,
        height: 2,
        placedAtIso: nowIso,
        protected: true
      },
      {
        id: "starter-pond",
        itemId: "landmark-pond",
        originX: 18,
        originY: 18,
        width: 2,
        height: 2,
        placedAtIso: nowIso,
        protected: true
      },
      {
        id: "starter-path-1",
        itemId: "dec-path",
        originX: 13,
        originY: 14,
        width: 1,
        height: 1,
        placedAtIso: nowIso
      },
      {
        id: "starter-path-2",
        itemId: "dec-path",
        originX: 13,
        originY: 15,
        width: 1,
        height: 1,
        placedAtIso: nowIso
      },
      {
        id: "starter-lantern-1",
        itemId: "dec-lantern",
        originX: 15,
        originY: 14,
        width: 1,
        height: 1,
        placedAtIso: nowIso
      },
      {
        id: "starter-fence-1",
        itemId: "dec-fence",
        originX: 12,
        originY: 17,
        width: 1,
        height: 1,
        placedAtIso: nowIso
      },
      {
        id: "starter-fence-2",
        itemId: "dec-fence",
        originX: 12,
        originY: 18,
        width: 1,
        height: 1,
        placedAtIso: nowIso
      }
    ],
    discoveredSpecies: {
      "seed-daisy": nowIso,
      "seed-tulip": nowIso
    },
    claimedRewardKeys: {},
    claimedXpKeys: {
      "g-discover-seed-daisy": nowIso,
      "g-discover-seed-tulip": nowIso
    },
    claimedQuestKeys: {},
    unlockedAchievements: {},
    transactions: [],
    seasonOverride: "auto",
    ambientEnabled: true
  };
}

// src/services/cleanState.ts
var CURRENT_STATE_VERSION = 6;
function createDefaultActivityTargets(createdAt = (/* @__PURE__ */ new Date()).toISOString()) {
  return [
    {
      id: "act-english",
      name: "English",
      dailyTargetMinutes: 60,
      enabled: true,
      order: 0,
      tone: "lavender",
      focusCategory: "Study",
      supportsManualLog: false,
      createdAt,
      archived: false
    },
    {
      id: "act-academic",
      name: "Academic Study",
      dailyTargetMinutes: 120,
      enabled: true,
      order: 1,
      tone: "honey",
      focusCategory: "Study",
      supportsManualLog: false,
      createdAt,
      archived: false
    },
    {
      id: "act-programming",
      name: "Programming",
      dailyTargetMinutes: 120,
      enabled: true,
      order: 2,
      tone: "forest",
      focusCategory: "Deep Work",
      supportsManualLog: false,
      createdAt,
      archived: false
    },
    {
      id: "act-walking",
      name: "Walking",
      dailyTargetMinutes: 60,
      enabled: true,
      order: 3,
      tone: "sage",
      focusCategory: "Health",
      supportsManualLog: true,
      createdAt,
      archived: false
    },
    {
      id: "act-workout",
      name: "Workout",
      dailyTargetMinutes: 30,
      enabled: true,
      order: 4,
      tone: "blush",
      focusCategory: "Health",
      supportsManualLog: true,
      createdAt,
      archived: false
    }
  ];
}
function getDefaultTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}
function createCleanUniverseState(nowIso = (/* @__PURE__ */ new Date()).toISOString()) {
  return {
    version: CURRENT_STATE_VERSION,
    settings: {
      name: "",
      tagline: "Grow gently. Live fully.",
      location: "",
      theme: "light",
      currency: "BDT",
      timezone: getDefaultTimezone(),
      season: "spring",
      favoriteBlossom: "peony",
      reducedMotion: false,
      notifications: {
        morningReminder: false,
        hydrationNudge: false,
        eveningJournal: false,
        weeklyReflection: false
      },
      customWidgetOrder: [],
      hiddenWidgets: [],
      dailyFocusTargetMinutes: 90
    },
    habits: [],
    tasks: [],
    events: [],
    waterLogs: {},
    sleepLogs: [],
    workouts: [],
    personalRecords: [],
    bodyMetrics: [],
    journalEntries: [],
    diaryPages: {},
    journalDraft: null,
    goals: [],
    visionItems: [],
    forest: {
      xp: 0,
      rewardHistory: [],
      achievements: [],
      claimedXpKeys: {},
      decorations: [],
      collectedFlowers: []
    },
    finance: {
      transactions: [],
      budgets: [],
      savingsGoals: []
    },
    learning: {
      books: [],
      courses: [],
      studySessions: [],
      skills: []
    },
    career: {
      goals: [],
      projects: [],
      applications: [],
      interviewNotes: ""
    },
    peaceSessions: [],
    memories: [],
    focusSessions: [],
    activeTimer: null,
    focusSessionsCompleted: 0,
    namajLogs: {},
    activityTargets: createDefaultActivityTargets(nowIso),
    manualActivityLogs: [],
    garden: createInitialGardenState(nowIso),
    lastUpdated: nowIso
  };
}

// src/services/metrics.ts
function getWeekdayFromDateKey(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return 0;
  return new Date(y, m - 1, d).getDay();
}
function isHabitScheduledOn(habit, dateKey) {
  if (!habit.scheduledDays || habit.scheduledDays.length === 0) return true;
  return habit.scheduledDays.includes(getWeekdayFromDateKey(dateKey));
}
function calculateBestHabitStreak(habit, baseDate = /* @__PURE__ */ new Date()) {
  let best = 0;
  let running = 0;
  for (let i = 179; i >= 0; i--) {
    const key = getOffsetDateKey(-i, baseDate);
    if (!isHabitScheduledOn(habit, key) || isHabitRestOn(habit, key)) continue;
    if (isHabitCompletedOn(habit, key)) {
      running += 1;
      if (running > best) best = running;
    } else {
      running = 0;
    }
  }
  return best;
}
function getLinkedTasksForGoal(goal, allTasks = []) {
  const idSet = new Set(goal.linkedTaskIds ?? []);
  return allTasks.filter((t) => t.goalId === goal.id || idSet.has(t.id));
}
function calculateDerivedGoalProgress(goal, linkedTasks) {
  const milestonesTotal = goal.milestones.length;
  const milestonesDone = goal.milestones.filter((m) => m.completed).length;
  const checklist = goal.checklist ?? [];
  const checklistTotal = checklist.length;
  const checklistDone = checklist.filter((c) => c.done).length;
  const taskList = linkedTasks ?? [];
  const tasksTotal = taskList.length;
  const tasksDone = taskList.filter((t) => t.completed).length;
  const totalItems = milestonesTotal + checklistTotal + tasksTotal;
  if (totalItems === 0) {
    if (goal.status === "completed") return 100;
    return Math.min(100, Math.max(0, Math.round(goal.manualProgress ?? 0)));
  }
  return Math.round((milestonesDone + checklistDone + tasksDone) / totalItems * 100);
}
var LEGACY_BASELINE_MARKER = "legacy-baseline";
function getActivityTargetMinutesForDate(activity, dateKey) {
  const history = (activity.targetHistory ?? []).filter((entry) => entry && entry.effectiveFrom && entry.effectiveFrom <= dateKey && entry.dailyTargetMinutes >= 1).slice().sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  if (history.length > 0) {
    return Math.max(1, Math.round(history[history.length - 1].dailyTargetMinutes));
  }
  const allHistory = (activity.targetHistory ?? []).filter((entry) => entry && entry.effectiveFrom && entry.dailyTargetMinutes >= 1).slice().sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  if (allHistory.length > 0) {
    return Math.max(1, Math.round(allHistory[0].dailyTargetMinutes));
  }
  return Math.max(1, Math.round(activity.dailyTargetMinutes));
}
function isPermanentProfileRewardKey(key) {
  return key.startsWith("ach-") || key.startsWith("act-xp-") || key.startsWith("daily-champ-xp-");
}
function evaluateAchievements(state, todayKey = getLocalDateKey()) {
  const activeHabits = state.habits.filter((h) => !h.archived);
  const completedHabitEvents = activeHabits.reduce((sum, h) => {
    return sum + Object.values(h.history).filter((val) => val >= h.target).length;
  }, 0);
  const bestOverallStreak = activeHabits.reduce(
    (max, h) => Math.max(max, calculateBestHabitStreak(h)),
    0
  );
  const pastFocusSessions = state.focusSessions.filter((s) => s.date <= todayKey);
  const totalFocusMinutes = Math.round(
    pastFocusSessions.reduce((sum, s) => sum + Math.max(0, s.focusedSeconds), 0) / 60
  );
  const focusCount = pastFocusSessions.length;
  const hydrationGoalDays = Object.entries(state.waterLogs).filter(
    ([dateKey, w]) => dateKey <= todayKey && w.glasses >= w.goalGlasses
  ).length;
  const sleepCount = state.sleepLogs.filter((s) => s.date <= todayKey).length;
  const pagesRead = state.learning.books.reduce((sum, b) => sum + Math.max(0, b.pagesRead), 0);
  const reflectionDates = /* @__PURE__ */ new Set([
    ...state.journalEntries.filter((j) => j.date <= todayKey).map((j) => j.date),
    ...Object.values(state.diaryPages ?? {}).filter((d) => d.date <= todayKey && d.content.trim().length > 0).map((d) => d.date)
  ]);
  const journalDays = reflectionDates.size;
  const activeGoals = state.goals.filter((g) => g.status !== "archived");
  const completedGoals = activeGoals.filter(
    (g) => g.status === "completed" || calculateDerivedGoalProgress(g, getLinkedTasksForGoal(g, state.tasks)) >= 100
  ).length;
  const completedMilestones = activeGoals.reduce(
    (sum, g) => sum + g.milestones.filter((m) => m.completed).length,
    0
  );
  const uniqueActiveDays = /* @__PURE__ */ new Set();
  for (const h of activeHabits) {
    for (const [dk, val] of Object.entries(h.history)) {
      if (dk <= todayKey && val >= h.target) uniqueActiveDays.add(dk);
    }
  }
  for (const s of pastFocusSessions) uniqueActiveDays.add(s.date);
  for (const d of reflectionDates) uniqueActiveDays.add(d);
  for (const [dk, log] of Object.entries(state.namajLogs ?? {})) {
    if (dk <= todayKey && getNamajDayCount(log) > 0) uniqueActiveDays.add(dk);
  }
  for (const ml of state.manualActivityLogs ?? []) {
    if (ml.date <= todayKey) uniqueActiveDays.add(ml.date);
  }
  const totalPrayers = getTotalCompletedPrayers(state.namajLogs ?? {}, todayKey);
  const fullNamajDays = getNamajFullDaysCount(state.namajLogs ?? {}, todayKey);
  const completedDaysMap = getCompletedTargetDaysByActivity(state, todayKey);
  const dailyStatus = evaluateDailyCompletionStatus(state, todayKey);
  const dailyCandidateDates = /* @__PURE__ */ new Set([todayKey]);
  for (const s of state.focusSessions) {
    if (s.activityId && s.date <= todayKey) dailyCandidateDates.add(s.date);
  }
  for (const ml of state.manualActivityLogs ?? []) {
    if (ml.date <= todayKey) dailyCandidateDates.add(ml.date);
  }
  for (const dk of Object.keys(state.namajLogs ?? {})) {
    if (dk <= todayKey) dailyCandidateDates.add(dk);
  }
  for (const d of reflectionDates) dailyCandidateDates.add(d);
  for (const t of state.tasks) {
    if (t.completed && t.date <= todayKey) dailyCandidateDates.add(t.date);
  }
  let hasEverDailyChampion = false;
  let hasEverPerfectDay = false;
  let hasEverGoldenDay = false;
  for (const dk of dailyCandidateDates) {
    const status = evaluateDailyCompletionStatus(state, dk);
    if (status.isDailyChampion) hasEverDailyChampion = true;
    if (status.isPerfectDay) hasEverPerfectDay = true;
    if (status.isGoldenDay) hasEverGoldenDay = true;
  }
  const activityBadgeEvals = ACTIVITY_BADGE_DEFINITIONS.flatMap((group) => {
    const completedDays = completedDaysMap.get(group.activityId) ?? 0;
    return group.tiers.map((tier) => ({
      id: tier.id,
      title: `${group.label}: ${tier.title}`,
      description: `Reach your ${group.label} daily target on ${tier.daysRequired} days.`,
      category: "Focus",
      icon: tier.icon,
      xpBonus: tier.xpBonus,
      current: Math.min(tier.daysRequired, completedDays),
      target: tier.daysRequired,
      met: completedDays >= tier.daysRequired
    }));
  });
  const namajFullDayEvals = NAMAJ_FULL_DAY_MILESTONES.map((ms) => ({
    id: ms.id,
    title: ms.title,
    description: `Complete all 5 daily prayers on ${ms.daysRequired} full days.`,
    category: "Consistency",
    icon: ms.icon,
    xpBonus: ms.xpBonus,
    current: Math.min(ms.daysRequired, fullNamajDays),
    target: ms.daysRequired,
    met: fullNamajDays >= ms.daysRequired
  }));
  const dailyAchievementEvals = [
    {
      id: "ach-daily-champion",
      title: "Daily Champion",
      description: "Complete all active default daily activity targets on the same day.",
      category: "Focus",
      icon: "sun",
      // Daily Champion badge itself grants no one-time XP; its +30 XP / +20 Coins are daily once-per-date rewards.
      xpBonus: 0,
      current: hasEverDailyChampion ? dailyStatus.activitiesTotal : dailyStatus.activitiesDone,
      target: dailyStatus.activitiesTotal,
      met: hasEverDailyChampion
    },
    {
      id: "ach-perfect-day",
      title: "Perfect Day",
      description: "Complete all active default daily activities and all 5 Namaj prayers in one day.",
      category: "Consistency",
      icon: "sparkles",
      xpBonus: 75,
      current: hasEverPerfectDay ? dailyStatus.activitiesTotal + 5 : dailyStatus.activitiesDone + dailyStatus.prayersDone,
      target: dailyStatus.activitiesTotal + 5,
      met: hasEverPerfectDay
    },
    {
      id: "ach-golden-day",
      title: "Golden Day",
      description: "Achieve a Perfect Day plus a Journal/Diary reflection or completed Planner task on the same local date.",
      category: "Consistency",
      icon: "heart",
      xpBonus: 100,
      current: hasEverGoldenDay ? dailyStatus.activitiesTotal + 6 : dailyStatus.activitiesDone + dailyStatus.prayersDone + (dailyStatus.hasReflectionOrTask ? 1 : 0),
      target: dailyStatus.activitiesTotal + 6,
      met: hasEverGoldenDay
    }
  ];
  return [
    {
      id: "ach-first-sprout",
      title: "First Sprout",
      description: "Complete your first habit check-in in the garden.",
      category: "Habits",
      icon: "sprout",
      xpBonus: 50,
      current: Math.min(1, completedHabitEvents),
      target: 1,
      met: completedHabitEvents >= 1
    },
    {
      id: "ach-gentle-streak",
      title: "Gentle Consistency",
      description: "Maintain a 7-day habit streak without penalty for rest days.",
      category: "Consistency",
      icon: "sun",
      xpBonus: 100,
      current: Math.min(7, bestOverallStreak),
      target: 7,
      met: bestOverallStreak >= 7
    },
    {
      id: "ach-first-focus",
      title: "Quiet Focus",
      description: "Save 3 dedicated focus sessions in your planner.",
      category: "Focus",
      icon: "compass",
      xpBonus: 75,
      current: Math.min(3, focusCount),
      target: 3,
      met: focusCount >= 3
    },
    {
      id: "ach-deep-hours",
      title: "Deep Hourglass",
      description: "Accumulate 180 focused minutes (3 hours) of recorded flow.",
      category: "Focus",
      icon: "sparkles",
      xpBonus: 120,
      current: Math.min(180, totalFocusMinutes),
      target: 180,
      met: totalFocusMinutes >= 180
    },
    {
      id: "ach-clear-spring",
      title: "Clear Spring",
      description: "Reach your daily hydration target 5 times.",
      category: "Health",
      icon: "droplet",
      xpBonus: 75,
      current: Math.min(5, hydrationGoalDays),
      target: 5,
      met: hydrationGoalDays >= 5
    },
    {
      id: "ach-moonlit-rest",
      title: "Moonlit Rest",
      description: "Record 7 nights of sleep in My Health.",
      category: "Health",
      icon: "moon",
      xpBonus: 80,
      current: Math.min(7, sleepCount),
      target: 7,
      met: sleepCount >= 7
    },
    {
      id: "ach-quiet-reader",
      title: "Quiet Reader",
      description: "Read 500 pages across your personal shelf.",
      category: "Learning",
      icon: "book",
      xpBonus: 90,
      current: Math.min(500, pagesRead),
      target: 500,
      met: pagesRead >= 500
    },
    {
      id: "ach-open-heart",
      title: "Open Heart",
      description: "Record reflections across 5 distinct days in Journal or Diary.",
      category: "Journal",
      icon: "heart",
      xpBonus: 100,
      current: Math.min(5, journalDays),
      target: 5,
      met: journalDays >= 5
    },
    {
      id: "ach-stepping-stones",
      title: "Stepping Stones",
      description: "Complete 5 goal milestones across your horizon.",
      category: "Goals",
      icon: "compass",
      xpBonus: 100,
      current: Math.min(5, completedMilestones),
      target: 5,
      met: completedMilestones >= 5
    },
    {
      id: "ach-horizon-reached",
      title: "Horizon Reached",
      description: "Complete an entire goal chapter.",
      category: "Goals",
      icon: "sparkles",
      xpBonus: 150,
      current: Math.min(1, completedGoals),
      target: 1,
      met: completedGoals >= 1
    },
    {
      id: "ach-active-constellation",
      title: "Steady Rhythm",
      description: "Show up across 14 unique days in any realm.",
      category: "Consistency",
      icon: "sun",
      xpBonus: 125,
      current: Math.min(14, uniqueActiveDays.size),
      target: 14,
      met: uniqueActiveDays.size >= 14
    },
    {
      id: "ach-namaj-50",
      title: "Dawn Devotion",
      description: "Complete 50 daily prayers in My Peace.",
      category: "Consistency",
      icon: "moon",
      xpBonus: 75,
      current: Math.min(50, totalPrayers),
      target: 50,
      met: totalPrayers >= 50
    },
    {
      id: "ach-namaj-125",
      title: "Quiet Sanctuary",
      description: "Complete 125 daily prayers in My Peace.",
      category: "Consistency",
      icon: "sparkles",
      xpBonus: 100,
      current: Math.min(125, totalPrayers),
      target: 125,
      met: totalPrayers >= 125
    },
    {
      id: "ach-namaj-250",
      title: "Steadfast Light",
      description: "Complete 250 daily prayers in My Peace.",
      category: "Consistency",
      icon: "sun",
      xpBonus: 150,
      current: Math.min(250, totalPrayers),
      target: 250,
      met: totalPrayers >= 250
    },
    {
      id: "ach-namaj-500",
      title: "Fivefold Horizon",
      description: "Complete 500 daily prayers in My Peace.",
      category: "Consistency",
      icon: "compass",
      xpBonus: 220,
      current: Math.min(500, totalPrayers),
      target: 500,
      met: totalPrayers >= 500
    },
    {
      id: "ach-namaj-1000",
      title: "Thousand Reflections",
      description: "Complete 1,000 daily prayers in My Peace.",
      category: "Consistency",
      icon: "heart",
      xpBonus: 350,
      current: Math.min(1e3, totalPrayers),
      target: 1e3,
      met: totalPrayers >= 1e3
    },
    ...activityBadgeEvals,
    ...namajFullDayEvals,
    ...dailyAchievementEvals
  ];
}
function reconcileAchievements(state, todayKey = getLocalDateKey()) {
  const evals = evaluateAchievements(state, todayKey);
  const existingById = new Map(state.forest.achievements.map((a) => [a.id, a]));
  const rewardedKeys = new Set(state.forest.rewardHistory.map((r) => r.sourceKey));
  const claimedXpKeys = { ...state.forest.claimedXpKeys ?? {} };
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const newlyUnlocked = [];
  let xpToAdd = 0;
  let claimsChanged = false;
  const newRewards = [...state.forest.rewardHistory];
  const ensureClaim = (sourceKey) => {
    if (!claimedXpKeys[sourceKey]) {
      claimedXpKeys[sourceKey] = nowIso;
      claimsChanged = true;
    }
  };
  const nextAchievements = evals.map((ev) => {
    const prev = existingById.get(ev.id);
    if (prev?.unlocked) {
      ensureClaim(`ach-${ev.id}`);
      return {
        ...prev,
        title: ev.title,
        description: ev.description,
        category: ev.category,
        icon: ev.icon,
        xpBonus: ev.xpBonus
      };
    }
    if (ev.met) {
      const unlocked = {
        id: ev.id,
        title: ev.title,
        description: ev.description,
        category: ev.category,
        icon: ev.icon,
        xpBonus: ev.xpBonus,
        unlocked: true,
        unlockedDate: todayKey
      };
      newlyUnlocked.push(unlocked);
      const sourceKey = `ach-${ev.id}`;
      const alreadyClaimed = Boolean(claimedXpKeys[sourceKey] || rewardedKeys.has(sourceKey));
      if (!alreadyClaimed) {
        claimedXpKeys[sourceKey] = nowIso;
        claimsChanged = true;
        rewardedKeys.add(sourceKey);
        if (ev.xpBonus > 0) {
          xpToAdd += ev.xpBonus;
          newRewards.unshift({
            id: `rew-ach-${ev.id}`,
            date: todayKey,
            sourceKey,
            label: `Achievement unlocked: ${ev.title}`,
            xp: ev.xpBonus
          });
        }
      } else {
        ensureClaim(sourceKey);
      }
      return unlocked;
    }
    return {
      id: ev.id,
      title: ev.title,
      description: ev.description,
      category: ev.category,
      icon: ev.icon,
      xpBonus: ev.xpBonus,
      unlocked: false
    };
  });
  if (newlyUnlocked.length === 0 && !claimsChanged && nextAchievements.length === state.forest.achievements.length && nextAchievements.every((a, i) => a.id === state.forest.achievements[i]?.id && a.category === state.forest.achievements[i]?.category)) {
    return { state, newlyUnlocked: [] };
  }
  const permanentRewards = newRewards.filter((r) => isPermanentProfileRewardKey(r.sourceKey));
  const otherRewards = newRewards.filter((r) => !isPermanentProfileRewardKey(r.sourceKey)).slice(0, 500);
  return {
    newlyUnlocked,
    state: {
      ...state,
      forest: {
        ...state.forest,
        xp: state.forest.xp + xpToAdd,
        achievements: nextAchievements,
        claimedXpKeys,
        rewardHistory: [...permanentRewards, ...otherRewards]
      }
    }
  };
}
var PRAYER_ORDER = ["fajr", "dhuhr", "asr", "maghrib", "isha"];
var PRAYER_LABELS = {
  fajr: "Fajr",
  dhuhr: "Dhuhr",
  asr: "Asr",
  maghrib: "Maghrib",
  isha: "Isha"
};
var PRAYER_XP_REWARD = 10;
function getNamajDayCount(log) {
  if (!log) return 0;
  return PRAYER_ORDER.reduce((sum, prayer) => sum + (log.prayers[prayer] ? 1 : 0), 0);
}
function getTotalCompletedPrayers(namajLogs, todayKey = getLocalDateKey()) {
  let total = 0;
  for (const [dateKey, log] of Object.entries(namajLogs)) {
    if (dateKey > todayKey) continue;
    total += getNamajDayCount(log);
  }
  return total;
}
function getActivityMinutesForDate(state, activityId, dateKey) {
  let timerSeconds = 0;
  for (const s of state.focusSessions) {
    if (s.date === dateKey && s.activityId === activityId) {
      timerSeconds += Math.max(0, Math.floor(s.focusedSeconds));
    }
  }
  let manualMinutes = 0;
  for (const ml of state.manualActivityLogs ?? []) {
    if (ml.date === dateKey && ml.activityId === activityId) {
      manualMinutes += Math.max(0, Math.floor(ml.durationMinutes));
    }
  }
  const timerMinutes = Math.round(timerSeconds / 60);
  return {
    timerSeconds,
    timerMinutes,
    manualMinutes,
    totalMinutes: timerMinutes + manualMinutes
  };
}
var DEFAULT_ACTIVITY_PROFILE_XP = {
  "act-english": 20,
  "act-academic": 35,
  "act-programming": 40,
  "act-walking": 20,
  "act-workout": 15
};
var DAILY_CHAMPION_XP_BONUS = 30;
var DAILY_CHAMPION_COIN_BONUS = 20;
var DEFAULT_FIVE_ACTIVITY_IDS = [
  "act-english",
  "act-academic",
  "act-programming",
  "act-walking",
  "act-workout"
];
function getActivityProfileXpReward(activity) {
  const preset = DEFAULT_ACTIVITY_PROFILE_XP[activity.id];
  if (preset !== void 0) return preset;
  return Math.max(10, Math.min(50, Math.round(activity.dailyTargetMinutes / 3)));
}
var ACTIVITY_BADGE_DEFINITIONS = [
  {
    activityId: "act-english",
    label: "English",
    tiers: [
      { id: "ach-act-english-1", tier: 1, title: "Beginner", daysRequired: 3, xpBonus: 30, icon: "book" },
      { id: "ach-act-english-2", tier: 2, title: "Fluent Path", daysRequired: 14, xpBonus: 75, icon: "sparkles" },
      { id: "ach-act-english-3", tier: 3, title: "Wordsmith", daysRequired: 30, xpBonus: 140, icon: "compass" },
      { id: "ach-act-english-4", tier: 4, title: "Master", daysRequired: 90, xpBonus: 250, icon: "sun" }
    ]
  },
  {
    activityId: "act-academic",
    label: "Academic Study",
    tiers: [
      { id: "ach-act-academic-1", tier: 1, title: "Learner", daysRequired: 3, xpBonus: 35, icon: "book" },
      { id: "ach-act-academic-2", tier: 2, title: "Scholar", daysRequired: 14, xpBonus: 85, icon: "compass" },
      { id: "ach-act-academic-3", tier: 3, title: "Academic Star", daysRequired: 30, xpBonus: 160, icon: "sparkles" },
      { id: "ach-act-academic-4", tier: 4, title: "Grand Scholar", daysRequired: 90, xpBonus: 300, icon: "sun" }
    ]
  },
  {
    activityId: "act-programming",
    label: "Programming",
    tiers: [
      { id: "ach-act-programming-1", tier: 1, title: "Coder", daysRequired: 3, xpBonus: 40, icon: "compass" },
      { id: "ach-act-programming-2", tier: 2, title: "Builder", daysRequired: 14, xpBonus: 95, icon: "sprout" },
      { id: "ach-act-programming-3", tier: 3, title: "Developer", daysRequired: 30, xpBonus: 180, icon: "sparkles" },
      { id: "ach-act-programming-4", tier: 4, title: "Code Master", daysRequired: 90, xpBonus: 320, icon: "sun" }
    ]
  },
  {
    activityId: "act-walking",
    label: "Walking",
    tiers: [
      { id: "ach-act-walking-1", tier: 1, title: "Walker", daysRequired: 3, xpBonus: 30, icon: "sprout" },
      { id: "ach-act-walking-2", tier: 2, title: "Explorer", daysRequired: 14, xpBonus: 75, icon: "compass" },
      { id: "ach-act-walking-3", tier: 3, title: "Trailblazer", daysRequired: 30, xpBonus: 140, icon: "sun" },
      { id: "ach-act-walking-4", tier: 4, title: "Marathon Spirit", daysRequired: 90, xpBonus: 260, icon: "sparkles" }
    ]
  },
  {
    activityId: "act-workout",
    label: "Workout",
    tiers: [
      { id: "ach-act-workout-1", tier: 1, title: "Starter", daysRequired: 3, xpBonus: 30, icon: "sprout" },
      { id: "ach-act-workout-2", tier: 2, title: "Stronger", daysRequired: 14, xpBonus: 75, icon: "sun" },
      { id: "ach-act-workout-3", tier: 3, title: "Athlete", daysRequired: 30, xpBonus: 140, icon: "compass" },
      { id: "ach-act-workout-4", tier: 4, title: "Iron Spirit", daysRequired: 90, xpBonus: 260, icon: "heart" }
    ]
  }
];
var NAMAJ_FULL_DAY_MILESTONES = [
  { id: "ach-namaj-days-7", daysRequired: 7, title: "Consistent Heart", xpBonus: 60, icon: "moon" },
  { id: "ach-namaj-days-30", daysRequired: 30, title: "Steady Soul", xpBonus: 120, icon: "sparkles" },
  { id: "ach-namaj-days-50", daysRequired: 50, title: "Faithful Routine", xpBonus: 180, icon: "sun" },
  { id: "ach-namaj-days-100", daysRequired: 100, title: "Devoted Journey", xpBonus: 250, icon: "compass" },
  { id: "ach-namaj-days-250", daysRequired: 250, title: "Lasting Commitment", xpBonus: 400, icon: "heart" },
  { id: "ach-namaj-days-500", daysRequired: 500, title: "Timeless Dedication", xpBonus: 600, icon: "sparkles" }
];
function getNamajFullDaysCount(namajLogs, todayKey = getLocalDateKey()) {
  let count = 0;
  for (const [dateKey, log] of Object.entries(namajLogs)) {
    if (dateKey > todayKey) continue;
    if (getNamajDayCount(log) === 5) count += 1;
  }
  return count;
}
function getCompletedTargetDaysByActivity(state, todayKey = getLocalDateKey()) {
  const targetById = new Map((state.activityTargets ?? []).map((a) => [a.id, a]));
  const secondsByActDate = /* @__PURE__ */ new Map();
  const manualByActDate = /* @__PURE__ */ new Map();
  const add = (store, actId, dk, value) => {
    if (!actId || !dk || value <= 0 || dk > todayKey) return;
    let map = store.get(actId);
    if (!map) {
      map = /* @__PURE__ */ new Map();
      store.set(actId, map);
    }
    map.set(dk, (map.get(dk) ?? 0) + value);
  };
  for (const s of state.focusSessions) {
    if (s.activityId) {
      add(secondsByActDate, s.activityId, s.date, Math.max(0, s.focusedSeconds));
    }
  }
  for (const ml of state.manualActivityLogs ?? []) {
    add(manualByActDate, ml.activityId, ml.date, Math.max(0, Math.floor(ml.durationMinutes)));
  }
  const completedDays = /* @__PURE__ */ new Map();
  for (const [actId, act] of targetById.entries()) {
    const secondsMap = secondsByActDate.get(actId);
    const manualMap = manualByActDate.get(actId);
    const dateKeys = /* @__PURE__ */ new Set([
      ...secondsMap ? secondsMap.keys() : [],
      ...manualMap ? manualMap.keys() : []
    ]);
    let days = 0;
    for (const dk of dateKeys) {
      const mins = Math.round((secondsMap?.get(dk) ?? 0) / 60) + (manualMap?.get(dk) ?? 0);
      const target = getActivityTargetMinutesForDate(act, dk);
      if (target > 0 && mins >= target) days += 1;
    }
    completedDays.set(actId, days);
  }
  return completedDays;
}
function evaluateDailyCompletionStatus(state, dateKey) {
  const activeDefaults = DEFAULT_FIVE_ACTIVITY_IDS.map(
    (id) => (state.activityTargets ?? []).find((a) => a.id === id)
  ).filter((a) => Boolean(a && !a.archived && a.enabled));
  let activitiesDone = 0;
  for (const act of activeDefaults) {
    const mins = getActivityMinutesForDate(state, act.id, dateKey);
    if (mins.totalMinutes >= getActivityTargetMinutesForDate(act, dateKey)) activitiesDone += 1;
  }
  const activitiesTotal = activeDefaults.length;
  const prayersDone = getNamajDayCount((state.namajLogs ?? {})[dateKey]);
  const hasJournal = state.journalEntries.some((j) => j.date === dateKey) || Boolean(state.diaryPages?.[dateKey]?.content.trim());
  const hasCompletedTask = state.tasks.some((t) => t.date === dateKey && t.completed);
  const hasReflectionOrTask = hasJournal || hasCompletedTask;
  const isDailyChampion = activitiesTotal > 0 && activitiesDone === activitiesTotal;
  const isPerfectDay = isDailyChampion && prayersDone === 5;
  const isGoldenDay = isPerfectDay && hasReflectionOrTask;
  return {
    activitiesDone,
    activitiesTotal,
    prayersDone,
    hasReflectionOrTask,
    isDailyChampion,
    isPerfectDay,
    isGoldenDay
  };
}
function collectActivityRewardCandidateDates(state) {
  const dates = /* @__PURE__ */ new Set();
  const addFromKey = (key) => {
    const match = /-(\d{4}-\d{2}-\d{2})$/.exec(key);
    if (match) dates.add(match[1]);
  };
  for (const s of state.focusSessions) {
    if (s.date) dates.add(s.date);
  }
  for (const ml of state.manualActivityLogs ?? []) {
    if (ml.date) dates.add(ml.date);
  }
  for (const reward of state.forest.rewardHistory) {
    if (reward.sourceKey.startsWith("act-xp-") || reward.sourceKey.startsWith("daily-champ-xp-")) {
      addFromKey(reward.sourceKey);
    }
  }
  for (const key of Object.keys(state.forest.claimedXpKeys ?? {})) {
    if (key.startsWith("act-xp-") || key.startsWith("daily-champ-xp-")) {
      addFromKey(key);
    }
  }
  for (const key of Object.keys(state.garden?.claimedRewardKeys ?? {})) {
    if (key.startsWith("coin-act-") || key.startsWith("coin-daily-champ-")) {
      addFromKey(key);
    }
  }
  return Array.from(dates).sort();
}
function reconcileActivityProfileXp(state, dateKey = getLocalDateKey(), todayKey = getLocalDateKey()) {
  if (dateKey > todayKey) {
    return { state, xpDelta: 0 };
  }
  let nextXp = state.forest.xp;
  let nextHistory = [...state.forest.rewardHistory];
  const nextClaimedKeys = { ...state.forest.claimedXpKeys ?? {} };
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const existingByKey = new Map(nextHistory.map((r) => [r.sourceKey, r]));
  let historyChanged = false;
  let claimsChanged = false;
  const addReward = (sourceKey, label, xp) => {
    nextXp += xp;
    const reward = {
      id: `rew-${sourceKey}`,
      date: dateKey,
      sourceKey,
      label,
      xp
    };
    nextHistory.unshift(reward);
    existingByKey.set(sourceKey, reward);
    nextClaimedKeys[sourceKey] = nowIso;
    historyChanged = true;
    claimsChanged = true;
  };
  const refundReward = (sourceKey) => {
    const existing = existingByKey.get(sourceKey);
    if (!existing) return;
    nextXp = Math.max(0, nextXp - existing.xp);
    nextHistory = nextHistory.filter((r) => r.sourceKey !== sourceKey);
    existingByKey.delete(sourceKey);
    historyChanged = true;
    if (nextClaimedKeys[sourceKey] && nextClaimedKeys[sourceKey] !== LEGACY_BASELINE_MARKER) {
      delete nextClaimedKeys[sourceKey];
      claimsChanged = true;
    }
  };
  for (const act of state.activityTargets ?? []) {
    const sourceKey = `act-xp-${act.id}-${dateKey}`;
    const rawClaim = nextClaimedKeys[sourceKey];
    if (rawClaim === LEGACY_BASELINE_MARKER) continue;
    const existingReward = existingByKey.get(sourceKey);
    const hasClaim = Boolean(rawClaim || existingReward);
    const eligible = !act.archived && act.enabled;
    const targetMinutes = getActivityTargetMinutesForDate(act, dateKey);
    const mins = getActivityMinutesForDate(state, act.id, dateKey);
    const met = eligible && mins.totalMinutes >= targetMinutes;
    if (met) {
      if (!hasClaim) {
        addReward(
          sourceKey,
          `Daily target reached: ${act.name}`,
          getActivityProfileXpReward(act)
        );
      } else if (!rawClaim) {
        nextClaimedKeys[sourceKey] = nowIso;
        claimsChanged = true;
      }
    } else if (existingReward) {
      refundReward(sourceKey);
    }
  }
  const champKey = `daily-champ-xp-${dateKey}`;
  const rawChampClaim = nextClaimedKeys[champKey];
  if (rawChampClaim !== LEGACY_BASELINE_MARKER) {
    const existingChamp = existingByKey.get(champKey);
    const hasChampClaim = Boolean(rawChampClaim || existingChamp);
    const dailyStatus = evaluateDailyCompletionStatus(state, dateKey);
    if (dailyStatus.isDailyChampion) {
      if (!hasChampClaim) {
        addReward(
          champKey,
          "Daily Champion bonus (active default targets)",
          DAILY_CHAMPION_XP_BONUS
        );
      } else if (!rawChampClaim) {
        nextClaimedKeys[champKey] = nowIso;
        claimsChanged = true;
      }
    } else if (existingChamp) {
      refundReward(champKey);
    }
  }
  if (!historyChanged && !claimsChanged && nextXp === state.forest.xp) {
    return { state, xpDelta: 0 };
  }
  const permanent = nextHistory.filter((r) => isPermanentProfileRewardKey(r.sourceKey));
  const other = nextHistory.filter((r) => !isPermanentProfileRewardKey(r.sourceKey)).slice(0, 500);
  return {
    xpDelta: nextXp - state.forest.xp,
    state: {
      ...state,
      forest: {
        ...state.forest,
        xp: nextXp,
        claimedXpKeys: nextClaimedKeys,
        rewardHistory: [...permanent, ...other]
      }
    }
  };
}
function reconcileAllActivityProfileXp(state, todayKey = getLocalDateKey()) {
  const candidateDates = collectActivityRewardCandidateDates(state).filter((dk) => dk <= todayKey);
  let current = state;
  let totalDelta = 0;
  for (const dk of candidateDates) {
    const res = reconcileActivityProfileXp(current, dk, todayKey);
    if (res.state !== current) {
      current = res.state;
      totalDelta += res.xpDelta;
    }
  }
  return { state: current, xpDelta: totalDelta };
}

// src/services/gardenEngine.ts
function footprintsOverlap(a, b) {
  return a.originX < b.originX + b.width && a.originX + a.width > b.originX && a.originY < b.originY + b.height && a.originY + a.height > b.originY;
}
function isFootprintInsideRegion(fp, region) {
  return fp.originX >= region.originX && fp.originY >= region.originY && fp.originX + fp.width <= region.originX + region.width && fp.originY + fp.height <= region.originY + region.height;
}
function isFootprintInBounds(fp) {
  return Number.isInteger(fp.originX) && Number.isInteger(fp.originY) && Number.isInteger(fp.width) && Number.isInteger(fp.height) && fp.width >= 1 && fp.height >= 1 && fp.originX >= 0 && fp.originY >= 0 && fp.originX + fp.width <= GARDEN_GRID_SIZE && fp.originY + fp.height <= GARDEN_GRID_SIZE;
}
function isFootprintUnlocked(fp, unlockedRegions) {
  if (!isFootprintInBounds(fp)) return false;
  for (let y = fp.originY; y < fp.originY + fp.height; y++) {
    for (let x = fp.originX; x < fp.originX + fp.width; x++) {
      const covered = unlockedRegions.some((rid) => {
        const reg = GARDEN_REGION_MAP.get(rid);
        return reg ? isFootprintInsideRegion({ originX: x, originY: y, width: 1, height: 1 }, reg) : false;
      });
      if (!covered) return false;
    }
  }
  return true;
}
function hasCollision(garden, fp, ignoreObjectId) {
  for (const obj of garden.placedObjects) {
    if (ignoreObjectId && obj.id === ignoreObjectId) continue;
    if (obj.itemId === "dec-path") continue;
    if (footprintsOverlap(fp, obj)) return true;
  }
  for (const crop of garden.plantedCrops) {
    if (ignoreObjectId && crop.id === ignoreObjectId) continue;
    if (footprintsOverlap(fp, crop)) return true;
  }
  return false;
}
function getXpForNextGardenLevel(level) {
  const safeLvl = Math.max(1, Math.floor(level));
  return 80 + (safeLvl - 1) * 45;
}
function getGardenLevelInfo(totalXp) {
  let remaining = Math.max(0, Math.floor(totalXp));
  let level = 1;
  while (level < 99) {
    const needed = getXpForNextGardenLevel(level);
    if (remaining < needed) {
      return {
        level,
        xpIntoLevel: remaining,
        xpForNextLevel: needed,
        progressPercent: Math.min(100, Math.round(remaining / needed * 100))
      };
    }
    remaining -= needed;
    level += 1;
  }
  return { level: 99, xpIntoLevel: remaining, xpForNextLevel: 1, progressPercent: 100 };
}
function getPlantGrowthInfo(crop, nowMs = Date.now()) {
  const plantedMs = Date.parse(crop.plantedAtIso);
  const durationMs = Math.max(1, crop.growthDurationHours) * 36e5;
  const elapsedMs = Number.isFinite(plantedMs) ? Math.max(0, nowMs - plantedMs) : 0;
  const progress = Math.min(1, Math.max(0, elapsedMs / durationMs));
  const remainingMs = Math.max(0, durationMs - elapsedMs);
  let stage = "seed";
  let stageIndex = 1;
  if (progress >= 1) {
    stage = "mature";
    stageIndex = 5;
  } else if (progress >= 0.7) {
    stage = "growing";
    stageIndex = 4;
  } else if (progress >= 0.4) {
    stage = "young";
    stageIndex = 3;
  } else if (progress >= 0.15) {
    stage = "sprout";
    stageIndex = 2;
  }
  return { progress, stage, stageIndex, remainingMs, isMature: progress >= 1 };
}
function getActivityCoinReward(activity) {
  const preset = DEFAULT_ACTIVITY_COIN_REWARDS[activity.id];
  if (preset !== void 0) return preset;
  const scaled = Math.round(activity.dailyTargetMinutes / 6);
  return Math.max(5, Math.min(45, scaled));
}
function getEarnedActivityCoinsForDate(garden, dateKey) {
  let txSum = 0;
  for (const tx of garden.transactions) {
    if (tx.kind === "activity_reward" && tx.dateKey === dateKey && tx.amount > 0) {
      txSum += tx.amount;
    }
  }
  const durable = garden.dailyCoinTotals?.[dateKey] ?? 0;
  return Math.max(durable, txSum);
}
function appendGardenTransaction(transactions, tx) {
  return [tx, ...transactions].slice(0, MAX_VISIBLE_TRANSACTIONS);
}
function claimEligibleActivityCoins(state, dateKey, nowIso = (/* @__PURE__ */ new Date()).toISOString(), todayKey = getLocalDateKey()) {
  let garden = state.garden;
  if (dateKey > todayKey) {
    return { garden, claimedCount: 0, coinsAwarded: 0, blockedByCap: [] };
  }
  let earnedToday = getEarnedActivityCoinsForDate(garden, dateKey);
  let claimedCount = 0;
  let coinsAwarded = 0;
  const blockedByCap = [];
  let nextCoins = garden.coins;
  let nextClaimedKeys = garden.claimedRewardKeys;
  let nextDailyTotals = garden.dailyCoinTotals;
  let nextTransactions = garden.transactions;
  const activeTargets = [...state.activityTargets ?? []].filter((a) => !a.archived && a.enabled).sort((a, b) => a.order - b.order);
  for (const activity of activeTargets) {
    const claimKey = `coin-act-${activity.id}-${dateKey}`;
    if (nextClaimedKeys[claimKey]) continue;
    const mins = getActivityMinutesForDate(state, activity.id, dateKey);
    if (mins.totalMinutes < getActivityTargetMinutesForDate(activity, dateKey)) continue;
    const reward = getActivityCoinReward(activity);
    const remainingCap = Math.max(0, DAILY_GARDEN_COIN_CAP - earnedToday);
    if (earnedToday + reward > DAILY_GARDEN_COIN_CAP) {
      blockedByCap.push({ activityName: activity.name, reward, remainingCap });
      continue;
    }
    if (nextClaimedKeys === garden.claimedRewardKeys) {
      nextClaimedKeys = { ...garden.claimedRewardKeys };
    }
    if (!nextDailyTotals || nextDailyTotals === garden.dailyCoinTotals) {
      nextDailyTotals = { ...garden.dailyCoinTotals ?? {} };
    }
    nextClaimedKeys[claimKey] = nowIso;
    nextCoins += reward;
    earnedToday += reward;
    nextDailyTotals[dateKey] = earnedToday;
    coinsAwarded += reward;
    claimedCount += 1;
    nextTransactions = appendGardenTransaction(nextTransactions, {
      id: `gtx-${claimKey}`,
      dateKey,
      createdAt: nowIso,
      kind: "activity_reward",
      sourceKey: claimKey,
      labelSnapshot: `${activity.name} daily target reached`,
      amount: reward
    });
  }
  const champClaimKey = `coin-daily-champ-${dateKey}`;
  const dailyStatus = evaluateDailyCompletionStatus(state, dateKey);
  if (dailyStatus.isDailyChampion && !nextClaimedKeys[champClaimKey]) {
    const remainingCap = Math.max(0, DAILY_GARDEN_COIN_CAP - earnedToday);
    if (earnedToday + DAILY_CHAMPION_COIN_BONUS <= DAILY_GARDEN_COIN_CAP) {
      if (nextClaimedKeys === garden.claimedRewardKeys) {
        nextClaimedKeys = { ...garden.claimedRewardKeys };
      }
      if (!nextDailyTotals || nextDailyTotals === garden.dailyCoinTotals) {
        nextDailyTotals = { ...garden.dailyCoinTotals ?? {} };
      }
      nextClaimedKeys[champClaimKey] = nowIso;
      nextCoins += DAILY_CHAMPION_COIN_BONUS;
      earnedToday += DAILY_CHAMPION_COIN_BONUS;
      nextDailyTotals[dateKey] = earnedToday;
      coinsAwarded += DAILY_CHAMPION_COIN_BONUS;
      claimedCount += 1;
      nextTransactions = appendGardenTransaction(nextTransactions, {
        id: `gtx-${champClaimKey}`,
        dateKey,
        createdAt: nowIso,
        kind: "activity_reward",
        sourceKey: champClaimKey,
        labelSnapshot: "Daily Champion bonus (all 5 targets)",
        amount: DAILY_CHAMPION_COIN_BONUS
      });
    } else {
      blockedByCap.push({
        activityName: "Daily Champion bonus",
        reward: DAILY_CHAMPION_COIN_BONUS,
        remainingCap
      });
    }
  }
  if (claimedCount > 0) {
    garden = {
      ...garden,
      coins: nextCoins,
      claimedRewardKeys: nextClaimedKeys,
      dailyCoinTotals: nextDailyTotals,
      transactions: nextTransactions
    };
  }
  return { garden, claimedCount, coinsAwarded, blockedByCap };
}
function reconcileGardenProgression(garden, nowMs = Date.now(), nowIso = new Date(nowMs).toISOString()) {
  let xpAdded = 0;
  let nextDiscovered = garden.discoveredSpecies;
  let nextClaimedXp = garden.claimedXpKeys;
  let nextAchievements = garden.unlockedAchievements;
  const newlyDiscovered = [];
  const newlyMatured = [];
  const newlyUnlockedAchievements = [];
  const ensureClaimedCopy = () => {
    if (nextClaimedXp === garden.claimedXpKeys) nextClaimedXp = { ...garden.claimedXpKeys };
  };
  const ensureDiscoveredCopy = () => {
    if (nextDiscovered === garden.discoveredSpecies) nextDiscovered = { ...garden.discoveredSpecies };
  };
  const ensureAchCopy = () => {
    if (nextAchievements === garden.unlockedAchievements) nextAchievements = { ...garden.unlockedAchievements };
  };
  for (const crop of garden.plantedCrops) {
    const def = GARDEN_CATALOG_MAP.get(crop.itemId);
    if (!def) continue;
    if (!nextDiscovered[crop.itemId]) {
      ensureDiscoveredCopy();
      nextDiscovered[crop.itemId] = nowIso;
      newlyDiscovered.push(crop.itemId);
    }
    const discoverKey = `g-discover-${crop.itemId}`;
    if (!nextClaimedXp[discoverKey] && def.discoverXp) {
      ensureClaimedCopy();
      nextClaimedXp[discoverKey] = nowIso;
      xpAdded += def.discoverXp;
    }
    const growth = getPlantGrowthInfo(crop, nowMs);
    if (growth.isMature) {
      const matureKey = `g-first-mature-${crop.itemId}`;
      if (!nextClaimedXp[matureKey] && def.firstMatureXp) {
        ensureClaimedCopy();
        nextClaimedXp[matureKey] = nowIso;
        xpAdded += def.firstMatureXp;
        newlyMatured.push(crop.itemId);
      }
    }
  }
  const discoveredCount = Object.keys(nextDiscovered).length;
  for (const ms of COLLECTION_MILESTONES) {
    if (discoveredCount >= ms.count && !nextClaimedXp[ms.key]) {
      ensureClaimedCopy();
      nextClaimedXp[ms.key] = nowIso;
      xpAdded += ms.xp;
    }
  }
  const matureCount = garden.plantedCrops.filter((c) => getPlantGrowthInfo(c, nowMs).isMature).length;
  const placedCount = garden.placedObjects.length;
  const regionCount = garden.unlockedRegions.length;
  for (const ach of GARDEN_ACHIEVEMENTS) {
    if (nextAchievements[ach.id]) continue;
    let met = false;
    if (ach.id === "gach-first-sprout") met = garden.plantedCrops.length >= 1;
    else if (ach.id === "gach-first-bloom") met = matureCount >= 1;
    else if (ach.id === "gach-decorator") met = placedCount >= 10;
    else if (ach.id === "gach-pioneer") met = regionCount >= 2;
    else if (ach.id === "gach-collector") met = discoveredCount >= 5;
    if (met) {
      ensureAchCopy();
      nextAchievements[ach.id] = nowIso;
      newlyUnlockedAchievements.push(ach.id);
    }
  }
  if (xpAdded === 0 && nextDiscovered === garden.discoveredSpecies && nextClaimedXp === garden.claimedXpKeys && nextAchievements === garden.unlockedAchievements) {
    return { garden, xpAdded: 0, newlyDiscovered, newlyMatured, newlyUnlockedAchievements };
  }
  return {
    xpAdded,
    newlyDiscovered,
    newlyMatured,
    newlyUnlockedAchievements,
    garden: {
      ...garden,
      xp: garden.xp + xpAdded,
      discoveredSpecies: nextDiscovered,
      claimedXpKeys: nextClaimedXp,
      unlockedAchievements: nextAchievements
    }
  };
}
function getRefundUnitPrice(price) {
  return Math.max(1, Math.floor(price * REFUND_RATIO));
}
function purchaseGardenItemPure(garden, itemId, quantity, dateKey, nowIso = (/* @__PURE__ */ new Date()).toISOString()) {
  const def = GARDEN_CATALOG_MAP.get(itemId);
  if (!def) return { ok: false, error: "Item not found in shop catalogue." };
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    return { ok: false, error: "Quantity must be a whole number between 1 and 99." };
  }
  const levelInfo = getGardenLevelInfo(garden.xp);
  if (levelInfo.level < def.unlockLevel) {
    return { ok: false, error: `Requires Garden Level ${def.unlockLevel}.` };
  }
  const cost = def.price * quantity;
  if (garden.coins < cost) {
    return { ok: false, error: `Need ${cost} Coins (you have ${garden.coins}).` };
  }
  const nextInventory = {
    ...garden.inventory,
    [itemId]: (garden.inventory[itemId] ?? 0) + quantity
  };
  const tx = {
    id: `gtx-buy-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    dateKey,
    createdAt: nowIso,
    kind: "purchase",
    labelSnapshot: `Bought ${quantity}\xD7 ${def.name}`,
    amount: -cost
  };
  return {
    ok: true,
    cost,
    garden: {
      ...garden,
      coins: garden.coins - cost,
      inventory: nextInventory,
      transactions: appendGardenTransaction(garden.transactions, tx)
    }
  };
}
function refundGardenItemPure(garden, itemId, quantity, dateKey, nowIso = (/* @__PURE__ */ new Date()).toISOString()) {
  const def = GARDEN_CATALOG_MAP.get(itemId);
  if (!def) return { ok: false, error: "Item not found in catalogue." };
  if (!Number.isInteger(quantity) || quantity < 1) {
    return { ok: false, error: "Quantity must be a positive integer." };
  }
  const owned = garden.inventory[itemId] ?? 0;
  if (owned < quantity) {
    return { ok: false, error: "Not enough unplaced items in inventory." };
  }
  const refundAmount = getRefundUnitPrice(def.price) * quantity;
  const nextInventory = { ...garden.inventory };
  const remaining = owned - quantity;
  if (remaining > 0) nextInventory[itemId] = remaining;
  else delete nextInventory[itemId];
  const tx = {
    id: `gtx-ref-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    dateKey,
    createdAt: nowIso,
    kind: "refund",
    labelSnapshot: `Refunded ${quantity}\xD7 ${def.name} (60%)`,
    amount: refundAmount
  };
  return {
    ok: true,
    refundAmount,
    garden: {
      ...garden,
      coins: garden.coins + refundAmount,
      inventory: nextInventory,
      transactions: appendGardenTransaction(garden.transactions, tx)
    }
  };
}
function getQuestPeriodKey(kind, dateKey) {
  if (kind === "daily") return dateKey;
  if (kind === "long_term") return "all-time";
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMonday);
  return `wk-${getLocalDateKey(dt)}`;
}
function isoToLocalDateKey(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return getLocalDateKey(new Date(ms));
}
function evaluateGardenQuests(garden, todayKey = getLocalDateKey(), nowMs = Date.now()) {
  const [ty, tm, td] = todayKey.split("-").map(Number);
  const baseDate = ty && tm && td ? new Date(ty, tm - 1, td) : new Date(nowMs);
  const weekKeys = new Set(Array.from({ length: 7 }, (_, i) => getOffsetDateKey(i - 6, baseDate)));
  const actRewardsTodayFromTx = garden.transactions.filter(
    (t) => t.kind === "activity_reward" && t.dateKey === todayKey
  ).length;
  const actRewardsTodayFromKeys = Object.keys(garden.claimedRewardKeys).filter(
    (k) => k.startsWith("coin-act-") && k.endsWith(`-${todayKey}`) && garden.claimedRewardKeys[k] !== LEGACY_BASELINE_MARKER
  ).length;
  const actRewardsToday = Math.max(actRewardsTodayFromTx, actRewardsTodayFromKeys);
  const placedToday = garden.plantedCrops.filter((c) => isoToLocalDateKey(c.plantedAtIso) === todayKey).length + garden.placedObjects.filter((o) => !o.protected && isoToLocalDateKey(o.placedAtIso) === todayKey).length;
  const collectedToday = garden.plantedCrops.filter(
    (c) => c.collectedAtIso && isoToLocalDateKey(c.collectedAtIso) === todayKey
  ).length;
  const rewardDaysSet = new Set(
    garden.transactions.filter((t) => t.kind === "activity_reward" && weekKeys.has(t.dateKey)).map((t) => t.dateKey)
  );
  for (const key of Object.keys(garden.claimedRewardKeys)) {
    if (garden.claimedRewardKeys[key] === LEGACY_BASELINE_MARKER) continue;
    const m = /-(\d{4}-\d{2}-\d{2})$/.exec(key);
    if (m && key.startsWith("coin-act-") && weekKeys.has(m[1])) {
      rewardDaysSet.add(m[1]);
    }
  }
  const rewardDaysThisWeek = rewardDaysSet.size;
  const matureCount = garden.plantedCrops.filter((c) => getPlantGrowthInfo(c, nowMs).isMature).length;
  const discoveredCount = Object.keys(garden.discoveredSpecies).length;
  return GARDEN_QUESTS.map((q) => {
    const periodKey = getQuestPeriodKey(q.kind, todayKey);
    const claimKey = `${q.id}::${periodKey}`;
    let current = 0;
    if (q.id === "dq-activity") current = actRewardsToday;
    else if (q.id === "dq-place") current = placedToday;
    else if (q.id === "dq-collect") current = collectedToday;
    else if (q.id === "wq-steady") current = rewardDaysThisWeek;
    else if (q.id === "wq-bloom") current = matureCount;
    else if (q.id === "lq-first-bloom") current = matureCount;
    else if (q.id === "lq-land-steward") current = garden.unlockedRegions.length;
    else if (q.id === "lq-botanist") current = discoveredCount;
    const claimed = Boolean(garden.claimedQuestKeys[claimKey]);
    return {
      ...q,
      current: Math.min(q.target, current),
      periodKey,
      claimKey,
      completed: current >= q.target,
      claimed
    };
  });
}

// src/services/rewardSync.ts
function reconcileAllRewards(state, todayKey = getLocalDateKey(), nowMs = Date.now()) {
  const nowIso = new Date(nowMs).toISOString();
  const xpRes = reconcileAllActivityProfileXp(state, todayKey);
  let current = xpRes.state;
  const achRes = reconcileAchievements(current, todayKey);
  current = achRes.state;
  const candidateDates = collectActivityRewardCandidateDates(current).filter((dk) => dk <= todayKey);
  if (!candidateDates.includes(todayKey)) candidateDates.push(todayKey);
  candidateDates.sort();
  let coinsAwarded = 0;
  let coinClaimsCount = 0;
  const blockedByCap = [];
  for (const dk of candidateDates) {
    if (dk > todayKey) continue;
    const coinRes = claimEligibleActivityCoins(current, dk, nowIso, todayKey);
    if (coinRes.claimedCount > 0) {
      current = { ...current, garden: coinRes.garden };
      coinsAwarded += coinRes.coinsAwarded;
      coinClaimsCount += coinRes.claimedCount;
    }
    for (const block of coinRes.blockedByCap) {
      blockedByCap.push({ dateKey: dk, ...block });
    }
  }
  const gardenRes = reconcileGardenProgression(current.garden, nowMs, nowIso);
  const gardenXpDelta = gardenRes.xpAdded;
  if (gardenRes.garden !== current.garden) {
    current = { ...current, garden: gardenRes.garden };
  }
  const changed = current !== state;
  return {
    state: current,
    changed,
    profileXpDelta: xpRes.xpDelta,
    gardenXpDelta,
    coinsAwarded,
    coinClaimsCount,
    blockedByCap,
    newlyUnlockedAchievements: achRes.newlyUnlocked.map((a) => a.id),
    newlyDiscoveredGardenSpecies: gardenRes.newlyDiscovered,
    newlyMaturedGardenSpecies: gardenRes.newlyMatured,
    newlyUnlockedGardenAchievements: gardenRes.newlyUnlockedAchievements
  };
}

// src/services/schema.ts
var KNOWN_TOP_LEVEL_KEYS = /* @__PURE__ */ new Set([
  "version",
  "settings",
  "habits",
  "tasks",
  "events",
  "waterLogs",
  "sleepLogs",
  "workouts",
  "personalRecords",
  "bodyMetrics",
  "journalEntries",
  "diaryPages",
  "journalDraft",
  "goals",
  "visionItems",
  "forest",
  "finance",
  "learning",
  "career",
  "peaceSessions",
  "memories",
  "focusSessions",
  "activeTimer",
  "focusSessionsCompleted",
  "namajLogs",
  "activityTargets",
  "manualActivityLogs",
  "garden",
  "lastUpdated",
  "exportedAt"
]);
var VALID_GARDEN_TX_KINDS = [
  "activity_reward",
  "quest_reward",
  "purchase",
  "refund",
  "expansion"
];
var VALID_SEASONS = ["spring", "summer", "autumn", "winter"];
var VALID_PRAYERS = ["fajr", "dhuhr", "asr", "maghrib", "isha"];
var VALID_ACTIVITY_TONES = ["sage", "blush", "lavender", "honey", "forest"];
function isObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function isDateKey(v) {
  if (typeof v !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}
function isValidIsoTimestamp(v) {
  if (typeof v !== "string") return false;
  const trimmed = v.trim();
  if (!trimmed) return false;
  const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
  if (!isoPattern.test(trimmed)) return false;
  if (!isDateKey(trimmed.slice(0, 10))) return false;
  return Number.isFinite(Date.parse(trimmed));
}
function isPositiveIntInRange(v, min, max) {
  return typeof v === "number" && Number.isFinite(v) && Number.isInteger(v) && v >= min && v <= max;
}
function safeFinite(v, fallback = 0) {
  const num = Number(v);
  return Number.isFinite(num) ? num : fallback;
}
function sanitizeTimestampMap(mapRaw, allowLegacyMarker = false) {
  const map = {};
  let removed = 0;
  if (!isObject(mapRaw)) return { map, removed };
  for (const [k, v] of Object.entries(mapRaw)) {
    if (!k.trim()) {
      removed += 1;
      continue;
    }
    if (allowLegacyMarker && v === LEGACY_BASELINE_MARKER) {
      map[k] = LEGACY_BASELINE_MARKER;
    } else if (isValidIsoTimestamp(v)) {
      map[k] = v.trim();
    } else {
      removed += 1;
    }
  }
  return { map, removed };
}
function dedupeById(items) {
  const seen = /* @__PURE__ */ new Set();
  const list = [];
  let removed = 0;
  for (const item of items) {
    if (!item || typeof item.id !== "string" || !item.id.trim()) {
      removed += 1;
      continue;
    }
    if (seen.has(item.id)) {
      removed += 1;
      continue;
    }
    seen.add(item.id);
    list.push(item);
  }
  return { list, removed };
}
function sanitizeFocusSessions(raw) {
  if (!Array.isArray(raw)) return { sessions: [], removed: 0 };
  const seenIds = /* @__PURE__ */ new Set();
  const seenKeys = /* @__PURE__ */ new Set();
  const sessions = [];
  let removed = 0;
  for (const item of raw) {
    if (!isObject(item)) {
      removed += 1;
      continue;
    }
    const id = typeof item.id === "string" && item.id.trim() ? item.id.trim() : "";
    const focusedSeconds = Math.max(0, Math.floor(safeFinite(item.focusedSeconds, 0)));
    if (!id || focusedSeconds < 1 || !isDateKey(item.date)) {
      removed += 1;
      continue;
    }
    const dedupKey = typeof item.dedupKey === "string" && item.dedupKey.trim() ? item.dedupKey.trim() : void 0;
    if (seenIds.has(id) || dedupKey && seenKeys.has(dedupKey)) {
      removed += 1;
      continue;
    }
    seenIds.add(id);
    if (dedupKey) seenKeys.add(dedupKey);
    sessions.push({
      id,
      dedupKey,
      date: item.date,
      startedAt: typeof item.startedAt === "string" ? item.startedAt : (/* @__PURE__ */ new Date()).toISOString(),
      endedAt: typeof item.endedAt === "string" ? item.endedAt : (/* @__PURE__ */ new Date()).toISOString(),
      mode: item.mode === "stopwatch" ? "stopwatch" : item.mode === "target" ? "target" : "pomodoro",
      category: typeof item.category === "string" && item.category.trim() ? item.category.trim() : "Deep Work",
      label: typeof item.label === "string" && item.label.trim() ? item.label.trim() : "Focus session",
      focusedSeconds,
      linkedTaskId: typeof item.linkedTaskId === "string" && item.linkedTaskId.trim() ? item.linkedTaskId.trim() : void 0,
      activityId: typeof item.activityId === "string" && item.activityId.trim() ? item.activityId.trim() : void 0,
      notes: typeof item.notes === "string" ? item.notes : void 0
    });
  }
  return { sessions, removed };
}
function sanitizeRewards(raw) {
  if (!Array.isArray(raw)) return { rewards: [], removed: 0 };
  const seenKeys = /* @__PURE__ */ new Set();
  const rewards = [];
  let removed = 0;
  for (const item of raw) {
    if (!isObject(item)) {
      removed += 1;
      continue;
    }
    const sourceKey = typeof item.sourceKey === "string" ? item.sourceKey.trim() : "";
    const xp = Math.max(0, Math.round(safeFinite(item.xp, 0)));
    if (!sourceKey || seenKeys.has(sourceKey)) {
      removed += 1;
      continue;
    }
    seenKeys.add(sourceKey);
    rewards.push({
      id: typeof item.id === "string" && item.id ? item.id : `rew-${sourceKey}`,
      date: isDateKey(item.date) ? item.date : getLocalDateKey(),
      sourceKey,
      label: typeof item.label === "string" ? item.label : "Reward",
      xp
    });
  }
  return { rewards, removed };
}
function sanitizeTransactions(raw) {
  if (!Array.isArray(raw)) return { transactions: [], removed: 0 };
  const { list, removed: idRemoved } = dedupeById(
    raw.filter((item) => isObject(item) && typeof item.id === "string")
  );
  let removed = idRemoved;
  const transactions = [];
  for (const tx of list) {
    const amountBdt = Math.round(safeFinite(tx.amountBdt, NaN) * 100) / 100;
    if (!Number.isFinite(amountBdt) || amountBdt < 0 || !isDateKey(tx.date)) {
      removed += 1;
      continue;
    }
    transactions.push({
      ...tx,
      type: tx.type === "income" ? "income" : "expense",
      title: typeof tx.title === "string" && tx.title.trim() ? tx.title.trim() : "Untitled entry",
      category: typeof tx.category === "string" && tx.category.trim() ? tx.category.trim() : "General",
      amountBdt
    });
  }
  return { transactions, removed };
}
function sanitizeDiaryPages(raw) {
  if (!isObject(raw)) return {};
  const result = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!isDateKey(key) || !isObject(val)) continue;
    const content = typeof val.content === "string" ? val.content : "";
    if (!content.trim()) continue;
    result[key] = {
      date: key,
      content,
      updatedAt: typeof val.updatedAt === "string" ? val.updatedAt : (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  return result;
}
function sanitizeHabits(raw) {
  if (!Array.isArray(raw)) return { habits: [], removed: 0 };
  const { list, removed } = dedupeById(
    raw.filter((h) => isObject(h) && typeof h.id === "string" && typeof h.name === "string")
  );
  const habits = list.map((h) => {
    const cleanHistory = {};
    if (isObject(h.history)) {
      for (const [dk, v] of Object.entries(h.history)) {
        if (isDateKey(dk)) cleanHistory[dk] = Math.max(0, safeFinite(v, 0));
      }
    }
    const cleanRest = Array.isArray(h.restDates) ? Array.from(new Set(h.restDates.filter(isDateKey))) : [];
    const scheduledDays = Array.isArray(h.scheduledDays) ? Array.from(new Set(h.scheduledDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))) : void 0;
    return {
      ...h,
      target: Math.max(1, safeFinite(h.target, 1)),
      xpReward: Math.max(0, Math.min(200, safeFinite(h.xpReward, 20))),
      paused: Boolean(h.paused),
      archived: Boolean(h.archived),
      scheduledDays: scheduledDays && scheduledDays.length > 0 ? scheduledDays : void 0,
      history: cleanHistory,
      restDates: cleanRest,
      createdAt: isDateKey(h.createdAt) ? h.createdAt : getLocalDateKey()
    };
  });
  return { habits, removed };
}
function sanitizeTasks(raw) {
  if (!Array.isArray(raw)) return { tasks: [], removed: 0 };
  const { list, removed } = dedupeById(
    raw.filter((t) => isObject(t) && typeof t.id === "string" && typeof t.title === "string")
  );
  const tasks = list.map((t) => ({
    ...t,
    date: isDateKey(t.date) ? t.date : getLocalDateKey(),
    durationMinutes: Math.max(5, Math.min(720, Math.round(safeFinite(t.durationMinutes, 30)))),
    actualMinutes: t.actualMinutes !== void 0 ? Math.max(0, Math.round(safeFinite(t.actualMinutes, 0))) : void 0,
    deadline: isDateKey(t.deadline) ? t.deadline : void 0,
    completed: Boolean(t.completed),
    priority: t.priority === "high" || t.priority === "low" ? t.priority : "medium",
    recurring: t.recurring === "daily" || t.recurring === "weekly" || t.recurring === "monthly" ? t.recurring : "none"
  }));
  return { tasks, removed };
}
function sanitizeGoals(raw) {
  if (!Array.isArray(raw)) return { goals: [], removed: 0 };
  const { list, removed } = dedupeById(
    raw.filter((g) => isObject(g) && typeof g.id === "string" && typeof g.title === "string")
  );
  const goals = list.map((g) => ({
    ...g,
    priority: g.priority === "high" || g.priority === "low" ? g.priority : "medium",
    status: g.status === "completed" || g.status === "archived" ? g.status : "active",
    milestones: Array.isArray(g.milestones) ? dedupeById(g.milestones.filter((m) => isObject(m) && typeof m.id === "string")).list : [],
    checklist: Array.isArray(g.checklist) ? dedupeById(g.checklist.filter((c) => isObject(c) && typeof c.id === "string")).list : [],
    linkedHabitIds: Array.isArray(g.linkedHabitIds) ? Array.from(new Set(g.linkedHabitIds.filter((s) => typeof s === "string"))) : [],
    linkedTaskIds: Array.isArray(g.linkedTaskIds) ? Array.from(new Set(g.linkedTaskIds.filter((s) => typeof s === "string"))) : []
  }));
  return { goals, removed };
}
function sanitizeJournalEntries(raw) {
  if (!Array.isArray(raw)) return { entries: [], removed: 0 };
  const { list, removed } = dedupeById(
    raw.filter((j) => isObject(j) && typeof j.id === "string")
  );
  const entries = list.map((j) => ({
    ...j,
    date: isDateKey(j.date) ? j.date : getLocalDateKey(),
    energy: [1, 2, 3, 4, 5].includes(j.energy) ? j.energy : 3,
    goodThings: Array.isArray(j.goodThings) ? [String(j.goodThings[0] ?? ""), String(j.goodThings[1] ?? ""), String(j.goodThings[2] ?? "")] : ["", "", ""],
    tags: Array.isArray(j.tags) ? j.tags.filter((t) => typeof t === "string") : []
  }));
  return { entries, removed };
}
function sanitizeActiveTimer(raw) {
  if (!isObject(raw)) return null;
  if (typeof raw.id !== "string" || !raw.id) return null;
  const mode = raw.mode === "stopwatch" ? "stopwatch" : raw.mode === "target" ? "target" : "pomodoro";
  return {
    id: raw.id,
    mode,
    phase: raw.phase === "break" ? "break" : "focus",
    status: raw.status === "running" || raw.status === "paused" ? raw.status : "idle",
    // Target countdowns can span a full day's remaining target (>180m);
    // Pomodoro presets stay capped at 180m as before.
    focusDurationMinutes: Math.max(
      1,
      Math.min(mode === "target" ? 1440 : 180, safeFinite(raw.focusDurationMinutes, 25))
    ),
    breakDurationMinutes: Math.max(1, Math.min(60, safeFinite(raw.breakDurationMinutes, 5))),
    category: typeof raw.category === "string" && raw.category.trim() ? raw.category : "Deep Work",
    label: typeof raw.label === "string" ? raw.label : "",
    linkedTaskId: typeof raw.linkedTaskId === "string" && raw.linkedTaskId.trim() ? raw.linkedTaskId.trim() : void 0,
    activityId: typeof raw.activityId === "string" && raw.activityId.trim() ? raw.activityId.trim() : void 0,
    sessionStartedAtMs: typeof raw.sessionStartedAtMs === "number" ? raw.sessionStartedAtMs : null,
    segmentStartedAtMs: typeof raw.segmentStartedAtMs === "number" ? raw.segmentStartedAtMs : null,
    accumulatedFocusMs: Math.max(0, safeFinite(raw.accumulatedFocusMs, 0)),
    accumulatedBreakMs: Math.max(0, safeFinite(raw.accumulatedBreakMs, 0)),
    breakSegmentStartedAtMs: typeof raw.breakSegmentStartedAtMs === "number" ? raw.breakSegmentStartedAtMs : null
  };
}
function sanitizeJournalDraft(raw) {
  if (!isObject(raw)) return null;
  const goodThings = Array.isArray(raw.goodThings) ? [String(raw.goodThings[0] ?? ""), String(raw.goodThings[1] ?? ""), String(raw.goodThings[2] ?? "")] : ["", "", ""];
  const validMood = ["rough", "low", "okay", "good", "great"].includes(String(raw.mood)) ? raw.mood : "good";
  const validEnergy = [1, 2, 3, 4, 5].includes(Number(raw.energy)) ? Number(raw.energy) : 4;
  return {
    date: isDateKey(raw.date) ? raw.date : getLocalDateKey(),
    title: typeof raw.title === "string" ? raw.title : "",
    mood: validMood,
    energy: validEnergy,
    goodThings,
    areasToImprove: typeof raw.areasToImprove === "string" ? raw.areasToImprove : "",
    tomorrowPriorities: typeof raw.tomorrowPriorities === "string" ? raw.tomorrowPriorities : "",
    body: typeof raw.body === "string" ? raw.body : "",
    tagsInput: typeof raw.tagsInput === "string" ? raw.tagsInput : "",
    savedAt: typeof raw.savedAt === "string" ? raw.savedAt : (/* @__PURE__ */ new Date()).toISOString()
  };
}
function sanitizeAchievements(raw, fallback) {
  if (!Array.isArray(raw)) return fallback;
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of raw) {
    if (!isObject(item) || typeof item.id !== "string" || !item.id.trim() || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push({
      id: item.id,
      title: typeof item.title === "string" ? item.title : item.id,
      description: typeof item.description === "string" ? item.description : "",
      unlocked: Boolean(item.unlocked),
      unlockedDate: isDateKey(item.unlockedDate) ? item.unlockedDate : void 0,
      xpBonus: Math.max(0, Math.round(safeFinite(item.xpBonus, 50))),
      icon: typeof item.icon === "string" ? item.icon : "sprout",
      category: typeof item.category === "string" ? item.category : void 0
    });
  }
  return out.length > 0 ? out : fallback;
}
function sanitizeNamajLogs(raw) {
  if (!isObject(raw)) return { logs: {}, removed: 0 };
  const logs = {};
  let removed = 0;
  for (const [dateKey, val] of Object.entries(raw)) {
    if (!isDateKey(dateKey) || !isObject(val) || !isObject(val.prayers)) {
      removed += 1;
      continue;
    }
    const rawPrayers = val.prayers;
    for (const key of Object.keys(rawPrayers)) {
      if (!VALID_PRAYERS.includes(key)) {
        removed += 1;
      } else if (typeof rawPrayers[key] !== "boolean") {
        removed += 1;
      }
    }
    const prayers = {
      fajr: rawPrayers.fajr === true,
      dhuhr: rawPrayers.dhuhr === true,
      asr: rawPrayers.asr === true,
      maghrib: rawPrayers.maghrib === true,
      isha: rawPrayers.isha === true
    };
    const hasAnyCompleted = VALID_PRAYERS.some((p) => prayers[p]);
    if (!hasAnyCompleted) {
      continue;
    }
    logs[dateKey] = {
      date: dateKey,
      prayers,
      updatedAt: isValidIsoTimestamp(val.updatedAt) ? val.updatedAt.trim() : void 0
    };
  }
  return { logs, removed };
}
function sanitizeActivityTargets(raw) {
  if (!Array.isArray(raw)) return { targets: [], removed: 0 };
  const seenIds = /* @__PURE__ */ new Set();
  const indexed = [];
  let removed = 0;
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!isObject(item)) {
      removed += 1;
      continue;
    }
    const id = typeof item.id === "string" ? item.id.trim() : "";
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!id || !name || seenIds.has(id)) {
      removed += 1;
      continue;
    }
    if (!isPositiveIntInRange(item.dailyTargetMinutes, 1, 1440)) {
      removed += 1;
      continue;
    }
    seenIds.add(id);
    const tone = typeof item.tone === "string" && VALID_ACTIVITY_TONES.includes(item.tone) ? item.tone : void 0;
    const sortOrder = typeof item.order === "number" && Number.isFinite(item.order) && Number.isInteger(item.order) ? item.order : Number.MAX_SAFE_INTEGER;
    const createdAt = isValidIsoTimestamp(item.createdAt) ? item.createdAt.trim() : (/* @__PURE__ */ new Date()).toISOString();
    const historyByDate = /* @__PURE__ */ new Map();
    if (Array.isArray(item.targetHistory)) {
      for (const entry of item.targetHistory) {
        if (isObject(entry) && isDateKey(entry.effectiveFrom) && isPositiveIntInRange(entry.dailyTargetMinutes, 1, 1440)) {
          historyByDate.set(entry.effectiveFrom, entry.dailyTargetMinutes);
        } else {
          removed += 1;
        }
      }
    }
    const targetHistory = Array.from(historyByDate.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([effectiveFrom, dailyTargetMinutes]) => ({ effectiveFrom, dailyTargetMinutes }));
    indexed.push({
      sortOrder,
      originalIndex: i,
      target: {
        id,
        name,
        dailyTargetMinutes: item.dailyTargetMinutes,
        enabled: typeof item.enabled === "boolean" ? item.enabled : true,
        order: 0,
        tone,
        focusCategory: typeof item.focusCategory === "string" && item.focusCategory.trim() ? item.focusCategory.trim() : void 0,
        supportsManualLog: typeof item.supportsManualLog === "boolean" ? item.supportsManualLog : void 0,
        createdAt,
        archived: Boolean(item.archived),
        ...targetHistory.length > 0 ? { targetHistory } : {}
      }
    });
  }
  indexed.sort((a, b) => a.sortOrder - b.sortOrder || a.originalIndex - b.originalIndex);
  const targets = indexed.map((entry, idx) => ({
    ...entry.target,
    order: idx
  }));
  return { targets, removed };
}
function sanitizeManualActivityLogs(raw) {
  if (!Array.isArray(raw)) return { logs: [], removed: 0 };
  const seenIds = /* @__PURE__ */ new Set();
  const logs = [];
  let removed = 0;
  for (const item of raw) {
    if (!isObject(item)) {
      removed += 1;
      continue;
    }
    const id = typeof item.id === "string" ? item.id.trim() : "";
    const activityId = typeof item.activityId === "string" ? item.activityId.trim() : "";
    if (!id || !activityId || seenIds.has(id) || !isDateKey(item.date) || !isPositiveIntInRange(item.durationMinutes, 1, 1440)) {
      removed += 1;
      continue;
    }
    seenIds.add(id);
    logs.push({
      id,
      activityId,
      date: item.date,
      durationMinutes: item.durationMinutes,
      createdAt: isValidIsoTimestamp(item.createdAt) ? item.createdAt.trim() : (/* @__PURE__ */ new Date()).toISOString(),
      note: typeof item.note === "string" && item.note.trim() ? item.note.trim() : void 0
    });
  }
  return { logs, removed };
}
function sanitizeGardenState(raw) {
  if (!isObject(raw)) return { garden: createInitialGardenState(), removed: 0 };
  let removed = 0;
  const coins = isPositiveIntInRange(raw.coins, 0, 1e7) ? raw.coins : 0;
  const xp = isPositiveIntInRange(raw.xp, 0, 1e8) ? raw.xp : 0;
  const unlockedRegions = Array.isArray(raw.unlockedRegions) ? Array.from(
    new Set(
      raw.unlockedRegions.filter(
        (r) => typeof r === "string" && GARDEN_REGION_MAP.has(r)
      )
    )
  ) : ["starter_meadow"];
  if (!unlockedRegions.includes("starter_meadow")) unlockedRegions.unshift("starter_meadow");
  const inventory = {};
  if (isObject(raw.inventory)) {
    for (const [itemId, qty] of Object.entries(raw.inventory)) {
      if (GARDEN_CATALOG_MAP.has(itemId) && isPositiveIntInRange(qty, 1, 9999)) {
        inventory[itemId] = qty;
      } else {
        removed += 1;
      }
    }
  }
  const soilPlots = [];
  if (Array.isArray(raw.soilPlots)) {
    const seen = /* @__PURE__ */ new Set();
    for (const p of raw.soilPlots) {
      if (isObject(p) && isPositiveIntInRange(p.x, 0, GARDEN_GRID_SIZE - 1) && isPositiveIntInRange(p.y, 0, GARDEN_GRID_SIZE - 1)) {
        const key = `${p.x},${p.y}`;
        if (!seen.has(key)) {
          seen.add(key);
          soilPlots.push({ x: p.x, y: p.y });
        }
      } else {
        removed += 1;
      }
    }
  }
  const seenCropIds = /* @__PURE__ */ new Set();
  const plantedCrops = [];
  if (Array.isArray(raw.plantedCrops)) {
    for (const c of raw.plantedCrops) {
      if (!isObject(c)) {
        removed += 1;
        continue;
      }
      const id = typeof c.id === "string" ? c.id.trim() : "";
      const itemId = typeof c.itemId === "string" ? c.itemId.trim() : "";
      const def = GARDEN_CATALOG_MAP.get(itemId);
      if (!id || !def || seenCropIds.has(id) || !isPositiveIntInRange(c.originX, 0, GARDEN_GRID_SIZE - 1) || !isPositiveIntInRange(c.originY, 0, GARDEN_GRID_SIZE - 1) || !isPositiveIntInRange(c.width, 1, 6) || !isPositiveIntInRange(c.height, 1, 6) || c.originX + c.width > GARDEN_GRID_SIZE || c.originY + c.height > GARDEN_GRID_SIZE || !isValidIsoTimestamp(c.plantedAtIso) || !isPositiveIntInRange(c.growthDurationHours, 1, 24 * 365)) {
        removed += 1;
        continue;
      }
      seenCropIds.add(id);
      plantedCrops.push({
        id,
        itemId,
        originX: c.originX,
        originY: c.originY,
        width: c.width,
        height: c.height,
        plantedAtIso: c.plantedAtIso.trim(),
        growthDurationHours: c.growthDurationHours,
        customName: typeof c.customName === "string" && c.customName.trim() ? c.customName.trim() : void 0,
        collectedAtIso: isValidIsoTimestamp(c.collectedAtIso) ? c.collectedAtIso.trim() : void 0
      });
    }
  }
  const seenObjIds = /* @__PURE__ */ new Set();
  const placedObjects = [];
  if (Array.isArray(raw.placedObjects)) {
    for (const o of raw.placedObjects) {
      if (!isObject(o)) {
        removed += 1;
        continue;
      }
      const id = typeof o.id === "string" ? o.id.trim() : "";
      const itemId = typeof o.itemId === "string" ? o.itemId.trim() : "";
      const validItem = GARDEN_CATALOG_MAP.has(itemId) || itemId in LANDMARK_ITEMS;
      if (!id || !validItem || seenObjIds.has(id) || !isPositiveIntInRange(o.originX, 0, GARDEN_GRID_SIZE - 1) || !isPositiveIntInRange(o.originY, 0, GARDEN_GRID_SIZE - 1) || !isPositiveIntInRange(o.width, 1, 6) || !isPositiveIntInRange(o.height, 1, 6) || o.originX + o.width > GARDEN_GRID_SIZE || o.originY + o.height > GARDEN_GRID_SIZE || !isValidIsoTimestamp(o.placedAtIso)) {
        removed += 1;
        continue;
      }
      seenObjIds.add(id);
      placedObjects.push({
        id,
        itemId,
        originX: o.originX,
        originY: o.originY,
        width: o.width,
        height: o.height,
        placedAtIso: o.placedAtIso.trim(),
        protected: Boolean(o.protected)
      });
    }
  }
  const strictTimestampMap = (mapRaw) => {
    const res = sanitizeTimestampMap(mapRaw, false);
    removed += res.removed;
    return res.map;
  };
  const claimTimestampMap = (mapRaw) => {
    const res = sanitizeTimestampMap(mapRaw, true);
    removed += res.removed;
    return res.map;
  };
  const seenTxIds = /* @__PURE__ */ new Set();
  const seenSourceKeys = /* @__PURE__ */ new Set();
  const transactions = [];
  if (Array.isArray(raw.transactions)) {
    for (const tx of raw.transactions) {
      if (!isObject(tx)) {
        removed += 1;
        continue;
      }
      const id = typeof tx.id === "string" ? tx.id.trim() : "";
      const kind = typeof tx.kind === "string" && VALID_GARDEN_TX_KINDS.includes(tx.kind) ? tx.kind : null;
      const sourceKey = typeof tx.sourceKey === "string" && tx.sourceKey.trim() ? tx.sourceKey.trim() : void 0;
      const amount = typeof tx.amount === "number" && Number.isInteger(tx.amount) && Math.abs(tx.amount) <= 1e6 ? tx.amount : null;
      if (!id || !kind || amount === null || seenTxIds.has(id) || sourceKey && seenSourceKeys.has(sourceKey) || !isDateKey(tx.dateKey) || !isValidIsoTimestamp(tx.createdAt)) {
        removed += 1;
        continue;
      }
      seenTxIds.add(id);
      if (sourceKey) seenSourceKeys.add(sourceKey);
      transactions.push({
        id,
        dateKey: tx.dateKey,
        createdAt: tx.createdAt.trim(),
        kind,
        sourceKey,
        labelSnapshot: typeof tx.labelSnapshot === "string" && tx.labelSnapshot.trim() ? tx.labelSnapshot.trim() : kind,
        amount
      });
    }
  }
  const seasonOverride = typeof raw.seasonOverride === "string" && VALID_SEASONS.includes(raw.seasonOverride) ? raw.seasonOverride : "auto";
  const dailyCoinTotals = {};
  if (isObject(raw.dailyCoinTotals)) {
    for (const [dk, val] of Object.entries(raw.dailyCoinTotals)) {
      if (isDateKey(dk) && isPositiveIntInRange(val, 0, 1e4)) {
        dailyCoinTotals[dk] = val;
      } else {
        removed += 1;
      }
    }
  }
  return {
    removed,
    garden: {
      version: 1,
      starterGrantVersion: 1,
      coins,
      xp,
      unlockedRegions,
      inventory,
      soilPlots,
      plantedCrops,
      placedObjects,
      discoveredSpecies: strictTimestampMap(raw.discoveredSpecies),
      claimedRewardKeys: claimTimestampMap(raw.claimedRewardKeys),
      dailyCoinTotals,
      claimedXpKeys: strictTimestampMap(raw.claimedXpKeys),
      claimedQuestKeys: strictTimestampMap(raw.claimedQuestKeys),
      unlockedAchievements: strictTimestampMap(raw.unlockedAchievements),
      transactions: transactions.slice(0, MAX_VISIBLE_TRANSACTIONS),
      seasonOverride,
      ambientEnabled: typeof raw.ambientEnabled === "boolean" ? raw.ambientEnabled : true
    }
  };
}
function migrateAndSanitizeState(raw, _legacyFallback, options) {
  const errors = [];
  const warnings = [];
  const migrationDate = isDateKey(options?.migrationDate) ? options.migrationDate : getLocalDateKey();
  const migrationNowIso = isValidIsoTimestamp(options?.nowIso) ? options.nowIso.trim() : (/* @__PURE__ */ new Date()).toISOString();
  const emptyStats = {
    habits: 0,
    tasks: 0,
    focusSessions: 0,
    journalEntries: 0,
    diaryPages: 0,
    goals: 0,
    transactions: 0,
    namajDays: 0,
    activityTargets: 0,
    manualActivityLogs: 0,
    dedupedRecords: 0
  };
  if (!isObject(raw)) {
    return {
      ok: false,
      errors: ["Backup file must be a valid JSON object."],
      warnings,
      stats: emptyStats
    };
  }
  const version = safeFinite(raw.version, 0);
  if (version !== 1 && version !== 2 && version !== 3 && version !== 4 && version !== 5 && version !== 6) {
    return {
      ok: false,
      errors: [`Unsupported backup schema version (${String(raw.version)}). Expected version 1, 2, 3, 4, 5, or 6.`],
      warnings,
      stats: emptyStats
    };
  }
  if (version < CURRENT_STATE_VERSION) {
    warnings.push(`Migrated schema from v${version} to v6 \u2014 all existing records preserved.`);
  }
  const unknownKeys = Object.keys(raw).filter((k) => !KNOWN_TOP_LEVEL_KEYS.has(k));
  if (unknownKeys.length > 0) {
    warnings.push(
      `Unknown top-level field${unknownKeys.length === 1 ? "" : "s"} detected (${unknownKeys.join(", ")}) \u2014 preserved verbatim in the versioned backup snapshot when present.`
    );
  }
  const base = createCleanUniverseState(migrationNowIso);
  const hasExplicitHabits = Array.isArray(raw.habits);
  const hasExplicitTasks = Array.isArray(raw.tasks);
  const hasExplicitGoals = Array.isArray(raw.goals);
  const hasExplicitJournal = Array.isArray(raw.journalEntries);
  const hasExplicitFocus = Array.isArray(raw.focusSessions);
  const hasExplicitFinance = isObject(raw.finance) && Array.isArray(raw.finance.transactions);
  const hasExplicitNamaj = isObject(raw.namajLogs);
  const hasExplicitActivityTargets = Array.isArray(raw.activityTargets);
  const hasExplicitManualActivityLogs = Array.isArray(raw.manualActivityLogs);
  const hasExplicitGardenKey = Object.prototype.hasOwnProperty.call(raw, "garden");
  const hasExplicitGarden = isObject(raw.garden);
  if (version >= 4 && hasExplicitGardenKey && !hasExplicitGarden) {
    return {
      ok: false,
      errors: [
        "Corrupted v4 Garden state detected (expected a valid object). Existing data was not overwritten."
      ],
      warnings,
      stats: emptyStats
    };
  }
  if (version >= 4 && hasExplicitGarden) {
    const g = raw.garden;
    const hasInvalidCoins = Object.prototype.hasOwnProperty.call(g, "coins") && !isPositiveIntInRange(g.coins, 0, 1e7);
    const hasInvalidXp = Object.prototype.hasOwnProperty.call(g, "xp") && !isPositiveIntInRange(g.xp, 0, 1e8);
    if (hasInvalidCoins || hasInvalidXp) {
      return {
        ok: false,
        errors: [
          "Corrupted v4 Garden state detected (invalid coins or XP). Existing data was not overwritten."
        ],
        warnings,
        stats: emptyStats
      };
    }
  }
  const habitRes = hasExplicitHabits ? sanitizeHabits(raw.habits) : { habits: base.habits, removed: 0 };
  const taskRes = hasExplicitTasks ? sanitizeTasks(raw.tasks) : { tasks: base.tasks, removed: 0 };
  const goalRes = hasExplicitGoals ? sanitizeGoals(raw.goals) : { goals: base.goals, removed: 0 };
  const journalRes = hasExplicitJournal ? sanitizeJournalEntries(raw.journalEntries) : { entries: base.journalEntries, removed: 0 };
  const focusRes = hasExplicitFocus ? sanitizeFocusSessions(raw.focusSessions) : { sessions: version === 1 ? [] : base.focusSessions, removed: 0 };
  const txRes = hasExplicitFinance ? sanitizeTransactions(raw.finance.transactions) : { transactions: base.finance.transactions, removed: 0 };
  const rewardRes = isObject(raw.forest) && Array.isArray(raw.forest.rewardHistory) ? sanitizeRewards(raw.forest.rewardHistory) : { rewards: base.forest.rewardHistory, removed: 0 };
  const namajRes = hasExplicitNamaj ? sanitizeNamajLogs(raw.namajLogs) : { logs: {}, removed: 0 };
  const activityTargetRes = hasExplicitActivityTargets ? sanitizeActivityTargets(raw.activityTargets) : { targets: base.activityTargets, removed: 0 };
  if (version < 6) {
    activityTargetRes.targets = activityTargetRes.targets.map((act) => {
      if (act.id !== "act-programming") return act;
      if (act.dailyTargetMinutes !== 240 && act.dailyTargetMinutes !== 120) return act;
      const historyByDate = /* @__PURE__ */ new Map();
      for (const entry of act.targetHistory ?? []) {
        historyByDate.set(entry.effectiveFrom, entry.dailyTargetMinutes);
      }
      const hasEarlierHistory = Array.from(historyByDate.keys()).some((dk) => dk < migrationDate);
      if (!hasEarlierHistory) {
        const createdDate = isValidIsoTimestamp(act.createdAt) ? act.createdAt.slice(0, 10) : "";
        const legacyStart = isDateKey(createdDate) && createdDate < migrationDate ? createdDate : "1970-01-01";
        historyByDate.set(legacyStart, 240);
      }
      historyByDate.set(migrationDate, 120);
      const targetHistory = Array.from(historyByDate.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([effectiveFrom, dailyTargetMinutes]) => ({ effectiveFrom, dailyTargetMinutes }));
      return { ...act, dailyTargetMinutes: 120, targetHistory };
    });
  }
  const manualActivityRes = hasExplicitManualActivityLogs ? sanitizeManualActivityLogs(raw.manualActivityLogs) : { logs: [], removed: 0 };
  const gardenRes = hasExplicitGarden ? sanitizeGardenState(raw.garden) : { garden: base.garden, removed: 0 };
  const dedupedRecords = habitRes.removed + taskRes.removed + goalRes.removed + journalRes.removed + focusRes.removed + txRes.removed + rewardRes.removed + namajRes.removed + activityTargetRes.removed + manualActivityRes.removed + gardenRes.removed;
  if (dedupedRecords > 0) {
    warnings.push(`Removed ${dedupedRecords} invalid or duplicate record${dedupedRecords === 1 ? "" : "s"} during validation.`);
  }
  const diaryPages = isObject(raw.diaryPages) ? sanitizeDiaryPages(raw.diaryPages) : {};
  const rawSettings = isObject(raw.settings) ? raw.settings : {};
  const rawNotifications = isObject(rawSettings.notifications) ? rawSettings.notifications : {};
  const rawForest = isObject(raw.forest) ? raw.forest : {};
  const rawFinance = isObject(raw.finance) ? raw.finance : {};
  const rawLearning = isObject(raw.learning) ? raw.learning : {};
  const rawCareer = isObject(raw.career) ? raw.career : {};
  const forestClaimRes = sanitizeTimestampMap(rawForest.claimedXpKeys, true);
  let merged = {
    ...base,
    version: CURRENT_STATE_VERSION,
    settings: {
      ...base.settings,
      ...rawSettings,
      dailyFocusTargetMinutes: Math.max(
        15,
        Math.min(480, safeFinite(rawSettings.dailyFocusTargetMinutes, base.settings.dailyFocusTargetMinutes ?? 90))
      ),
      notifications: {
        ...base.settings.notifications,
        ...rawNotifications
      }
    },
    habits: habitRes.habits,
    tasks: taskRes.tasks,
    events: Array.isArray(raw.events) ? dedupeById(raw.events).list : base.events,
    waterLogs: isObject(raw.waterLogs) ? raw.waterLogs : base.waterLogs,
    sleepLogs: Array.isArray(raw.sleepLogs) ? raw.sleepLogs : base.sleepLogs,
    workouts: Array.isArray(raw.workouts) ? raw.workouts : base.workouts,
    personalRecords: Array.isArray(raw.personalRecords) ? raw.personalRecords : base.personalRecords,
    bodyMetrics: Array.isArray(raw.bodyMetrics) ? raw.bodyMetrics : base.bodyMetrics,
    journalEntries: journalRes.entries,
    diaryPages,
    journalDraft: sanitizeJournalDraft(raw.journalDraft),
    goals: goalRes.goals,
    visionItems: Array.isArray(raw.visionItems) ? raw.visionItems : base.visionItems,
    forest: {
      ...base.forest,
      xp: Math.max(0, Math.round(safeFinite(rawForest.xp, base.forest.xp))),
      rewardHistory: rewardRes.rewards,
      claimedXpKeys: forestClaimRes.map,
      achievements: sanitizeAchievements(rawForest.achievements, base.forest.achievements),
      decorations: Array.isArray(rawForest.decorations) ? rawForest.decorations : base.forest.decorations,
      collectedFlowers: Array.isArray(rawForest.collectedFlowers) ? rawForest.collectedFlowers : base.forest.collectedFlowers
    },
    finance: {
      ...base.finance,
      transactions: txRes.transactions,
      budgets: Array.isArray(rawFinance.budgets) ? rawFinance.budgets : base.finance.budgets,
      savingsGoals: Array.isArray(rawFinance.savingsGoals) ? rawFinance.savingsGoals : base.finance.savingsGoals
    },
    learning: {
      ...base.learning,
      ...rawLearning
    },
    career: {
      ...base.career,
      ...rawCareer
    },
    peaceSessions: Array.isArray(raw.peaceSessions) ? raw.peaceSessions : base.peaceSessions,
    memories: Array.isArray(raw.memories) ? raw.memories : base.memories,
    focusSessions: focusRes.sessions,
    activeTimer: sanitizeActiveTimer(raw.activeTimer),
    focusSessionsCompleted: Math.max(
      focusRes.sessions.length,
      Math.round(safeFinite(raw.focusSessionsCompleted, focusRes.sessions.length))
    ),
    namajLogs: namajRes.logs,
    activityTargets: activityTargetRes.targets,
    manualActivityLogs: manualActivityRes.logs,
    garden: gardenRes.garden,
    lastUpdated: typeof raw.lastUpdated === "string" ? raw.lastUpdated : (/* @__PURE__ */ new Date()).toISOString()
  };
  if (version < CURRENT_STATE_VERSION) {
    const forestClaimMap = { ...merged.forest.claimedXpKeys ?? {} };
    for (const reward of merged.forest.rewardHistory) {
      if (!forestClaimMap[reward.sourceKey]) forestClaimMap[reward.sourceKey] = migrationNowIso;
    }
    const gardenClaimMap = { ...merged.garden.claimedRewardKeys };
    for (const tx of merged.garden.transactions) {
      if (tx.kind === "activity_reward" && tx.sourceKey && !gardenClaimMap[tx.sourceKey]) {
        gardenClaimMap[tx.sourceKey] = tx.createdAt;
      }
    }
    for (const act of merged.activityTargets) {
      const logDates = /* @__PURE__ */ new Set();
      for (const s of merged.focusSessions) {
        if (s.activityId === act.id && s.date <= migrationDate) logDates.add(s.date);
      }
      for (const ml of merged.manualActivityLogs) {
        if (ml.activityId === act.id && ml.date <= migrationDate) logDates.add(ml.date);
      }
      for (const dk of logDates) {
        const mins = getActivityMinutesForDate(merged, act.id, dk);
        const target = getActivityTargetMinutesForDate(act, dk);
        if (mins.totalMinutes < target) continue;
        const xpKey = `act-xp-${act.id}-${dk}`;
        if (!forestClaimMap[xpKey]) forestClaimMap[xpKey] = LEGACY_BASELINE_MARKER;
        const coinKey = `coin-act-${act.id}-${dk}`;
        if (!gardenClaimMap[coinKey]) gardenClaimMap[coinKey] = LEGACY_BASELINE_MARKER;
      }
    }
    const candidateDates = /* @__PURE__ */ new Set();
    for (const s of merged.focusSessions) if (s.date <= migrationDate) candidateDates.add(s.date);
    for (const ml of merged.manualActivityLogs) if (ml.date <= migrationDate) candidateDates.add(ml.date);
    for (const dk of Object.keys(merged.namajLogs)) if (dk <= migrationDate) candidateDates.add(dk);
    for (const j of merged.journalEntries) if (j.date <= migrationDate) candidateDates.add(j.date);
    for (const dk of Object.keys(merged.diaryPages ?? {})) if (dk <= migrationDate) candidateDates.add(dk);
    for (const t of merged.tasks) if (t.date <= migrationDate) candidateDates.add(t.date);
    for (const dk of candidateDates) {
      const status = evaluateDailyCompletionStatus(merged, dk);
      if (!status.isDailyChampion) continue;
      const xpKey = `daily-champ-xp-${dk}`;
      if (!forestClaimMap[xpKey]) forestClaimMap[xpKey] = LEGACY_BASELINE_MARKER;
      const coinKey = `coin-daily-champ-${dk}`;
      if (!gardenClaimMap[coinKey]) gardenClaimMap[coinKey] = LEGACY_BASELINE_MARKER;
    }
    merged = {
      ...merged,
      forest: { ...merged.forest, claimedXpKeys: forestClaimMap },
      garden: { ...merged.garden, claimedRewardKeys: gardenClaimMap }
    };
    for (const ev of evaluateAchievements(merged, migrationDate)) {
      if (!ev.met) continue;
      const key = `ach-${ev.id}`;
      if (!forestClaimMap[key]) forestClaimMap[key] = LEGACY_BASELINE_MARKER;
    }
    for (const saved of merged.forest.achievements) {
      if (!saved.unlocked) continue;
      const key = `ach-${saved.id}`;
      if (!forestClaimMap[key]) forestClaimMap[key] = LEGACY_BASELINE_MARKER;
    }
    merged = {
      ...merged,
      forest: { ...merged.forest, claimedXpKeys: forestClaimMap }
    };
    const achReconciled = reconcileAchievements(merged, migrationDate);
    merged = achReconciled.state;
  }
  return {
    ok: true,
    state: merged,
    errors,
    warnings,
    stats: {
      habits: merged.habits.length,
      tasks: merged.tasks.length,
      focusSessions: merged.focusSessions.length,
      journalEntries: merged.journalEntries.length,
      diaryPages: Object.keys(merged.diaryPages).length,
      goals: merged.goals.length,
      transactions: merged.finance.transactions.length,
      namajDays: Object.keys(merged.namajLogs).length,
      activityTargets: merged.activityTargets.length,
      manualActivityLogs: merged.manualActivityLogs.length,
      dedupedRecords
    }
  };
}

// src/services/timer.ts
var DEFAULT_FOCUS_MINUTES = 25;
var DEFAULT_BREAK_MINUTES = 5;
var MIN_SAVABLE_FOCUS_SECONDS = 5;
function createIdleTimer(overrides) {
  return {
    id: `tm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    mode: "pomodoro",
    phase: "focus",
    status: "idle",
    focusDurationMinutes: DEFAULT_FOCUS_MINUTES,
    breakDurationMinutes: DEFAULT_BREAK_MINUTES,
    category: "Deep Work",
    label: "",
    sessionStartedAtMs: null,
    segmentStartedAtMs: null,
    accumulatedFocusMs: 0,
    accumulatedBreakMs: 0,
    breakSegmentStartedAtMs: null,
    ...overrides
  };
}
function getFocusedElapsedMs(timer, nowMs = Date.now()) {
  let total = Math.max(0, timer.accumulatedFocusMs);
  if (timer.status === "running" && timer.phase === "focus" && timer.segmentStartedAtMs !== null) {
    total += Math.max(0, nowMs - timer.segmentStartedAtMs);
  }
  return total;
}
function buildFocusSessionFromTimer(timer, nowMs = Date.now(), notes) {
  const focusedMs = getFocusedElapsedMs(timer, nowMs);
  const focusedSeconds = Math.floor(focusedMs / 1e3);
  if (focusedSeconds < MIN_SAVABLE_FOCUS_SECONDS) return null;
  const endDate = new Date(nowMs);
  const startDate = new Date(timer.sessionStartedAtMs ?? nowMs - focusedMs);
  const label = timer.label.trim() || `${timer.category} session`;
  return {
    id: `fs-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    dedupKey: `timer-${timer.id}`,
    date: getLocalDateKey(endDate),
    startedAt: startDate.toISOString(),
    endedAt: endDate.toISOString(),
    mode: timer.mode,
    category: timer.category || "Deep Work",
    label,
    focusedSeconds,
    linkedTaskId: timer.linkedTaskId,
    activityId: timer.activityId,
    notes: notes?.trim() || void 0
  };
}

// src/services/workspaceCommands.ts
function createCommandContext(requestId, options) {
  const nowMs = options?.nowMs ?? Date.now();
  return {
    requestId,
    todayKey: options?.todayKey ?? getLocalDateKey(new Date(nowMs)),
    nowMs,
    nowIso: new Date(nowMs).toISOString()
  };
}
function isValidDateKeyString(value) {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}
function findFutureDatedRewardClaim(state, todayKey) {
  const isFuture = (value) => typeof value === "string" && isValidDateKeyString(value) && value > todayKey;
  for (const reward of state.forest?.rewardHistory ?? []) {
    if (isFuture(reward.date)) return reward.date;
  }
  for (const habit of state.habits ?? []) {
    for (const [dateKey, value] of Object.entries(habit.history ?? {})) {
      if (isFuture(dateKey) && Number(value) > 0) return dateKey;
    }
  }
  for (const session of state.focusSessions ?? []) {
    if (isFuture(session.date)) return session.date;
  }
  for (const workout of state.workouts ?? []) {
    if (isFuture(workout.date)) return workout.date;
  }
  for (const entry of state.journalEntries ?? []) {
    if (isFuture(entry.date)) return entry.date;
  }
  for (const dateKey of Object.keys(state.namajLogs ?? {})) {
    if (isFuture(dateKey)) return dateKey;
  }
  for (const log of state.manualActivityLogs ?? []) {
    if (isFuture(log.date)) return log.date;
  }
  for (const tx of state.garden?.transactions ?? []) {
    if (isFuture(tx.dateKey)) return tx.dateKey;
  }
  return null;
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function rejectFutureRewardDate(dateKey, ctx) {
  if (dateKey > ctx.todayKey) {
    return {
      status: 422,
      code: "FUTURE_DATE_REWARD",
      message: `Future-dated reward claims are not allowed (${dateKey} is after server date ${ctx.todayKey}).`
    };
  }
  return null;
}
function validateRewardDate(raw, ctx) {
  if (!isValidDateKeyString(raw)) {
    return {
      status: 422,
      code: "INVALID_DATE",
      message: "A valid calendar date (YYYY-MM-DD) is required."
    };
  }
  return rejectFutureRewardDate(raw, ctx);
}
var WORKSPACE_COMMAND_TYPES = [
  "settings/update",
  "xp/award-once",
  "workspace/reset-clean",
  "habit/set-progress",
  "habit/toggle-complete",
  "habit/toggle-rest-day",
  "habit/toggle-paused",
  "habit/archive",
  "habit/delete",
  "habit/save",
  "task/save",
  "task/toggle-complete",
  "task/delete",
  "event/save",
  "event/delete",
  "focus/log-quick",
  "timer/set",
  "focus/complete-timer",
  "timer/discard",
  "focus/delete",
  "water/pour",
  "water/remove-last",
  "water/settings",
  "sleep/log",
  "workout/add",
  "workout/delete",
  "body-metric/add",
  "journal/save",
  "journal/delete",
  "journal/save-draft",
  "diary/save",
  "goal/save",
  "goal/toggle-milestone",
  "goal/toggle-checklist-item",
  "goal/toggle-completed",
  "goal/archive",
  "goal/delete",
  "vision/save",
  "vision/toggle-completed",
  "vision/delete",
  "forest/toggle-decoration",
  "finance/save-transaction",
  "finance/delete-transaction",
  "finance/update-budget",
  "finance/contribute-savings",
  "learning/update-book-pages",
  "learning/add-book",
  "learning/delete-book",
  "learning/advance-lesson",
  "learning/add-study-session",
  "career/toggle-goal",
  "career/toggle-project-milestone",
  "career/add-project",
  "career/save-job-application",
  "career/delete-job-application",
  "career/update-interview-notes",
  "peace/log-session",
  "prayer/toggle",
  "activity/save-target",
  "activity/toggle-enabled",
  "activity/archive-target",
  "activity/reorder",
  "activity/add-manual-log",
  "activity/delete-manual-log",
  "memory/save",
  "memory/delete",
  "garden/purchase",
  "garden/refund",
  "garden/plant",
  "garden/collect",
  "garden/collect-all",
  "garden/uproot",
  "garden/place",
  "garden/move",
  "garden/pickup",
  "garden/unlock-region",
  "garden/claim-quest",
  "garden/update-settings"
];
function trimRewardHistory(rewards, limit = 500) {
  const permanent = rewards.filter((r) => isPermanentProfileRewardKey(r.sourceKey));
  const other = rewards.filter((r) => !isPermanentProfileRewardKey(r.sourceKey)).slice(0, limit);
  return [...permanent, ...other];
}
function addForestReward(state, ctx, sourceKey, label, xp, date, rewardId) {
  return {
    ...state,
    forest: {
      ...state.forest,
      xp: state.forest.xp + xp,
      rewardHistory: trimRewardHistory([
        { id: rewardId ?? `rew-${ctx.requestId}`, date, sourceKey, label, xp },
        ...state.forest.rewardHistory
      ])
    }
  };
}
function awardOnceInState(state, ctx, sourceKey, label, xp, date = ctx.todayKey) {
  if (state.forest.rewardHistory.some((r) => r.sourceKey === sourceKey)) {
    return { state, awarded: false };
  }
  return {
    awarded: true,
    state: addForestReward(state, ctx, sourceKey, label, xp, date)
  };
}
function refundForestReward(state, sourceKey) {
  const existing = state.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
  if (!existing) return { state, refunded: 0 };
  return {
    refunded: existing.xp,
    state: {
      ...state,
      forest: {
        ...state.forest,
        xp: Math.max(0, state.forest.xp - existing.xp),
        rewardHistory: state.forest.rewardHistory.filter((r) => r.sourceKey !== sourceKey)
      }
    }
  };
}
function buildRewardSyncToasts(sync, finalState, options) {
  const toasts = [];
  let blockedCapKey = null;
  if (sync.newlyUnlockedAchievements.length > 0) {
    const first = finalState.forest.achievements.find(
      (a) => a.id === sync.newlyUnlockedAchievements[0]
    );
    if (first) {
      toasts.push({
        message: first.xpBonus > 0 ? `Achievement unlocked: ${first.title} (+${first.xpBonus} XP)` : `Badge unlocked: ${first.title}`,
        tone: "honey"
      });
    }
  }
  if (sync.coinsAwarded > 0) {
    toasts.push({
      message: `Earned +${sync.coinsAwarded} Garden Coins from your rhythm.`,
      tone: "sage"
    });
  } else if (sync.gardenXpDelta > 0) {
    toasts.push({
      message: `Garden blossomed (+${sync.gardenXpDelta} Garden XP).`,
      tone: "honey"
    });
  }
  if (options?.announceBlockedCap && sync.blockedByCap.length > 0) {
    const first = sync.blockedByCap[0];
    const key = `${first.dateKey}|${first.activityName}|${first.reward}`;
    blockedCapKey = key;
    if (options.lastBlockedCapKey !== key) {
      toasts.push({
        message: `Daily cap reached (150 Coins) \u2014 ${first.activityName} (+${first.reward}) needs more headroom.`,
        tone: "honey"
      });
    }
  }
  return { toasts, blockedCapKey };
}
function unchanged(state, result, toasts = []) {
  return { state, changed: false, result, toasts };
}
function reject(original, code, message, status = 422, result = null) {
  return {
    state: original,
    changed: false,
    result,
    toasts: [],
    rejected: { status, code, message }
  };
}
function applyWorkspaceCommand(original, command, ctx) {
  let handler2;
  switch (command.type) {
    case "settings/update": {
      const patch = command.payload?.patch;
      if (!isRecord(patch)) {
        return reject(original, "INVALID_INPUT", "Settings patch must be an object.", 400);
      }
      const next = {
        ...original,
        settings: {
          ...original.settings,
          ...patch,
          notifications: patch.notifications && isRecord(patch.notifications) ? { ...original.settings.notifications, ...patch.notifications } : original.settings.notifications
        }
      };
      handler2 = { state: next, changed: true, result: { ok: true } };
      break;
    }
    case "xp/award-once": {
      const { sourceKey, label, xp } = command.payload ?? {};
      if (typeof sourceKey !== "string" || !sourceKey.trim() || !Number.isFinite(xp) || xp < 0) {
        return reject(original, "INVALID_INPUT", "sourceKey and a non-negative xp value are required.", 400);
      }
      const res = awardOnceInState(original, ctx, sourceKey, typeof label === "string" ? label : sourceKey, xp);
      handler2 = {
        state: res.state,
        changed: res.awarded,
        result: { awarded: res.awarded }
      };
      break;
    }
    case "workspace/reset-clean": {
      const clean = createCleanUniverseState(ctx.nowIso);
      handler2 = {
        state: clean,
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Workspace reset to a clean sanctuary.", tone: "sage" }]
      };
      break;
    }
    // -----------------------------------------------------------------------
    // Habits
    // -----------------------------------------------------------------------
    case "habit/set-progress": {
      const { habitId, value, dateKey } = command.payload;
      const resolvedDate = dateKey ?? ctx.todayKey;
      const dateError = validateRewardDate(resolvedDate, ctx);
      if (dateError) return reject(original, dateError.code, dateError.message, dateError.status);
      const habit = original.habits.find((h) => h.id === habitId);
      if (!habit) {
        handler2 = unchanged(original, { awarded: false, refunded: 0 });
        break;
      }
      const clamped = Math.max(0, Math.round(Number(value) || 0));
      const wasDone = (habit.history[resolvedDate] ?? 0) >= habit.target;
      const isDone = clamped >= habit.target;
      const sourceKey = `habit-${habitId}-${resolvedDate}`;
      const existingReward = original.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
      let next = original;
      let toast = null;
      let awarded = false;
      let refunded = 0;
      if (!wasDone && isDone && !existingReward) {
        awarded = true;
        next = addForestReward(next, ctx, sourceKey, `${habit.name} bloomed`, habit.xpReward, resolvedDate);
        toast = { message: `${habit.name} bloomed (+${habit.xpReward} XP)`, tone: "sage" };
      } else if (wasDone && !isDone && existingReward) {
        const refundRes = refundForestReward(next, sourceKey);
        next = refundRes.state;
        refunded = refundRes.refunded;
        toast = {
          message: `${habit.name} undone (-${existingReward.xp} XP reconciled)`,
          tone: "honey"
        };
      }
      next = {
        ...next,
        habits: next.habits.map(
          (h) => h.id === habitId ? {
            ...h,
            restDates: h.restDates.filter((d) => d !== resolvedDate),
            history: { ...h.history, [resolvedDate]: clamped }
          } : h
        )
      };
      handler2 = {
        state: next,
        changed: true,
        result: { awarded, refunded },
        toasts: toast ? [toast] : []
      };
      break;
    }
    case "habit/toggle-complete": {
      const { habitId, dateKey } = command.payload;
      const resolvedDate = dateKey ?? ctx.todayKey;
      const dateError = validateRewardDate(resolvedDate, ctx);
      if (dateError) return reject(original, dateError.code, dateError.message, dateError.status);
      const habit = original.habits.find((h) => h.id === habitId);
      if (!habit) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      const done = (habit.history[resolvedDate] ?? 0) >= habit.target;
      const value = done ? 0 : habit.target;
      const delegated = applyWorkspaceCommand(
        original,
        { type: "habit/set-progress", payload: { habitId, value, dateKey: resolvedDate } },
        ctx
      );
      if (delegated.rejected) {
        return reject(original, delegated.rejected.code, delegated.rejected.message, delegated.rejected.status);
      }
      handler2 = {
        state: delegated.state,
        changed: delegated.changed,
        result: { ok: true, completed: !done },
        toasts: delegated.toasts
      };
      break;
    }
    case "habit/toggle-rest-day": {
      const { habitId, dateKey } = command.payload;
      const resolvedDate = dateKey ?? ctx.todayKey;
      if (!isValidDateKeyString(resolvedDate)) {
        return reject(original, "INVALID_DATE", "A valid calendar date (YYYY-MM-DD) is required.", 422);
      }
      if (!original.habits.some((h) => h.id === habitId)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      const next = {
        ...original,
        habits: original.habits.map((h) => {
          if (h.id !== habitId) return h;
          const isRest = h.restDates.includes(resolvedDate);
          return {
            ...h,
            restDates: isRest ? h.restDates.filter((d) => d !== resolvedDate) : [...h.restDates, resolvedDate]
          };
        })
      };
      handler2 = {
        state: next,
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Rest day updated gently \u2014 no penalty.", tone: "lavender" }]
      };
      break;
    }
    case "habit/toggle-paused": {
      const { habitId } = command.payload;
      if (!original.habits.some((h) => h.id === habitId)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          habits: original.habits.map((h) => h.id === habitId ? { ...h, paused: !h.paused } : h)
        },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    case "habit/archive": {
      const { habitId } = command.payload;
      if (!original.habits.some((h) => h.id === habitId)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          habits: original.habits.map((h) => h.id === habitId ? { ...h, archived: !h.archived } : h)
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Habit archive updated.", tone: "honey" }]
      };
      break;
    }
    case "habit/delete": {
      const { habitId } = command.payload;
      if (!original.habits.some((h) => h.id === habitId)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          habits: original.habits.filter((h) => h.id !== habitId),
          goals: original.goals.map(
            (g) => g.linkedHabitIds.includes(habitId) ? { ...g, linkedHabitIds: g.linkedHabitIds.filter((id) => id !== habitId) } : g
          )
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Habit removed from your garden.", tone: "blush" }]
      };
      break;
    }
    case "habit/save": {
      const input = command.payload?.habit;
      if (!isRecord(input) || typeof input.name !== "string") {
        return reject(original, "INVALID_INPUT", "Habit data is required.", 400);
      }
      if (input.id) {
        if (!original.habits.some((h) => h.id === input.id)) {
          handler2 = unchanged(original, { ok: false });
          break;
        }
        handler2 = {
          state: {
            ...original,
            habits: original.habits.map((h) => h.id === input.id ? { ...h, ...input } : h)
          },
          changed: true,
          result: { ok: true, id: input.id },
          toasts: [{ message: "Habit updated.", tone: "sage" }]
        };
      } else {
        const created = {
          ...input,
          id: `h-${ctx.requestId}`,
          history: {},
          restDates: [],
          createdAt: ctx.todayKey
        };
        handler2 = {
          state: { ...original, habits: [...original.habits, created] },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: "New blossom planted in your garden.", tone: "sage" }]
        };
      }
      break;
    }
    // -----------------------------------------------------------------------
    // Planner, Calendar & Focus
    // -----------------------------------------------------------------------
    case "task/save": {
      const task = command.payload?.task;
      if (!isRecord(task) || typeof task.title !== "string") {
        return reject(original, "INVALID_INPUT", "Task data is required.", 400);
      }
      if (task.id) {
        if (!original.tasks.some((t) => t.id === task.id)) {
          handler2 = unchanged(original, { ok: false });
          break;
        }
        handler2 = {
          state: {
            ...original,
            tasks: original.tasks.map((t) => t.id === task.id ? { ...t, ...task } : t)
          },
          changed: true,
          result: { ok: true, id: task.id },
          toasts: [{ message: "Task updated.", tone: "sage" }]
        };
      } else {
        const created = { ...task, id: `t-${ctx.requestId}` };
        handler2 = {
          state: { ...original, tasks: [created, ...original.tasks] },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: "Task added to your planner.", tone: "sage" }]
        };
      }
      break;
    }
    case "task/toggle-complete": {
      const { taskId } = command.payload;
      const target = original.tasks.find((t) => t.id === taskId);
      if (!target) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      const nextDone = !target.completed;
      const sourceKey = `task-${taskId}`;
      let next = original;
      let toast = null;
      if (nextDone) {
        const award = awardOnceInState(next, ctx, sourceKey, `Task completed: ${target.title}`, 15, ctx.todayKey);
        next = award.state;
        if (award.awarded) toast = { message: "Task completed (+15 XP)", tone: "sage" };
      } else {
        const existing = next.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
        const refundRes = refundForestReward(next, sourceKey);
        next = refundRes.state;
        if (existing) {
          toast = { message: `Task reopened (-${existing.xp} XP reconciled)`, tone: "honey" };
        }
      }
      next = {
        ...next,
        tasks: next.tasks.map((t) => t.id === taskId ? { ...t, completed: nextDone } : t)
      };
      handler2 = {
        state: next,
        changed: true,
        result: { ok: true, completed: nextDone },
        toasts: toast ? [toast] : []
      };
      break;
    }
    case "task/delete": {
      const { taskId } = command.payload;
      if (!original.tasks.some((t) => t.id === taskId)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          tasks: original.tasks.filter((t) => t.id !== taskId),
          goals: original.goals.map(
            (g) => g.linkedTaskIds.includes(taskId) ? { ...g, linkedTaskIds: g.linkedTaskIds.filter((id) => id !== taskId) } : g
          ),
          activeTimer: original.activeTimer?.linkedTaskId === taskId ? { ...original.activeTimer, linkedTaskId: void 0 } : original.activeTimer
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Task removed.", tone: "blush" }]
      };
      break;
    }
    case "event/save": {
      const event = command.payload?.event;
      if (!isRecord(event) || typeof event.title !== "string") {
        return reject(original, "INVALID_INPUT", "Event data is required.", 400);
      }
      if (event.id) {
        if (!original.events.some((e) => e.id === event.id)) {
          handler2 = unchanged(original, { ok: false });
          break;
        }
        handler2 = {
          state: {
            ...original,
            events: original.events.map((e) => e.id === event.id ? { ...e, ...event } : e)
          },
          changed: true,
          result: { ok: true, id: event.id },
          toasts: [{ message: "Event updated.", tone: "sage" }]
        };
      } else {
        const created = { ...event, id: `e-${ctx.requestId}` };
        handler2 = {
          state: { ...original, events: [...original.events, created] },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: "Event added to your calendar.", tone: "sage" }]
        };
      }
      break;
    }
    case "event/delete": {
      const { eventId } = command.payload;
      if (!original.events.some((e) => e.id === eventId)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: { ...original, events: original.events.filter((e) => e.id !== eventId) },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Event removed.", tone: "blush" }]
      };
      break;
    }
    case "focus/log-quick": {
      const session = {
        id: `fs-${ctx.requestId}`,
        dedupKey: `quick-${ctx.nowMs}`,
        date: ctx.todayKey,
        startedAt: new Date(ctx.nowMs - 25 * 6e4).toISOString(),
        endedAt: ctx.nowIso,
        mode: "pomodoro",
        category: "Deep Work",
        label: "Focus block",
        focusedSeconds: 25 * 60
      };
      let next = {
        ...original,
        focusSessions: [session, ...original.focusSessions],
        focusSessionsCompleted: original.focusSessionsCompleted + 1
      };
      next = addForestReward(next, ctx, `focus-${session.id}`, "Focus block completed", 25, ctx.todayKey);
      handler2 = {
        state: next,
        changed: true,
        result: { session },
        toasts: [{ message: "Focus session complete (+25 XP)", tone: "honey" }]
      };
      break;
    }
    case "timer/set": {
      const sanitized = sanitizeActiveTimer(command.payload?.timer);
      if (!sanitized) {
        return reject(original, "INVALID_INPUT", "Timer state is invalid.", 400);
      }
      handler2 = {
        state: { ...original, activeTimer: sanitized },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    case "focus/complete-timer": {
      const prevTimer = original.activeTimer;
      if (!prevTimer) {
        handler2 = {
          state: original,
          changed: false,
          result: { session: null },
          toasts: [{ message: "Focus at least 5 seconds before saving a session.", tone: "honey" }]
        };
        break;
      }
      const built = buildFocusSessionFromTimer(prevTimer, ctx.nowMs, command.payload?.notes);
      if (!built) {
        handler2 = {
          state: original,
          changed: false,
          result: { session: null },
          toasts: [{ message: "Focus at least 5 seconds before saving a session.", tone: "honey" }]
        };
        break;
      }
      const session = {
        ...built,
        id: `fs-${ctx.requestId}`,
        date: ctx.todayKey
      };
      const isDup = original.focusSessions.some(
        (s) => s.id === session.id || session.dedupKey && s.dedupKey === session.dedupKey
      );
      if (isDup) {
        handler2 = {
          state: { ...original, activeTimer: null },
          changed: true,
          result: { session: null },
          toasts: [{ message: "This focus session was already saved.", tone: "honey" }]
        };
        break;
      }
      const xpAward = Math.min(60, Math.max(10, Math.round(session.focusedSeconds / 60)));
      const addedMinutes = Math.max(1, Math.round(session.focusedSeconds / 60));
      const nextTasks = session.linkedTaskId ? original.tasks.map(
        (t) => t.id === session.linkedTaskId ? { ...t, actualMinutes: (t.actualMinutes ?? 0) + addedMinutes } : t
      ) : original.tasks;
      const nextTimer = prevTimer.mode === "target" ? createIdleTimer({
        id: `tm-${ctx.requestId}`,
        mode: "target",
        focusDurationMinutes: prevTimer.focusDurationMinutes,
        breakDurationMinutes: prevTimer.breakDurationMinutes,
        category: prevTimer.category,
        activityId: prevTimer.activityId,
        linkedTaskId: prevTimer.linkedTaskId
      }) : null;
      let next = {
        ...original,
        tasks: nextTasks,
        focusSessions: [session, ...original.focusSessions],
        focusSessionsCompleted: original.focusSessionsCompleted + 1,
        activeTimer: nextTimer
      };
      next = addForestReward(
        next,
        ctx,
        `focus-${session.id}`,
        `Focus: ${session.label}`,
        xpAward,
        session.date
      );
      const mins = Math.max(1, Math.round(session.focusedSeconds / 60));
      handler2 = {
        state: next,
        changed: true,
        result: { session },
        toasts: [
          {
            message: prevTimer.mode === "target" ? `Target complete! Focus session saved (${mins} min, +${xpAward} XP).` : `Focus session saved (${mins} min).`,
            tone: "sage"
          }
        ]
      };
      break;
    }
    case "timer/discard": {
      const nextTimer = createIdleTimer({
        id: `tm-${ctx.requestId}`,
        mode: original.activeTimer?.mode ?? "pomodoro",
        focusDurationMinutes: original.activeTimer?.focusDurationMinutes ?? 25,
        breakDurationMinutes: original.activeTimer?.breakDurationMinutes ?? 5,
        category: original.activeTimer?.category ?? "Deep Work"
      });
      handler2 = {
        state: { ...original, activeTimer: nextTimer },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Timer reset \u2014 no session saved.", tone: "honey" }]
      };
      break;
    }
    case "focus/delete": {
      const { id } = command.payload;
      const target = original.focusSessions.find((s) => s.id === id);
      if (!target) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      const nextSessions = original.focusSessions.filter((s) => s.id !== id);
      const sourceKey = `focus-${id}`;
      const existingReward = original.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
      const minutesToSubtract = Math.max(1, Math.round(target.focusedSeconds / 60));
      const nextTasks = target.linkedTaskId ? original.tasks.map(
        (t) => t.id === target.linkedTaskId ? { ...t, actualMinutes: Math.max(0, (t.actualMinutes ?? 0) - minutesToSubtract) } : t
      ) : original.tasks;
      let next = {
        ...original,
        tasks: nextTasks,
        focusSessions: nextSessions,
        focusSessionsCompleted: nextSessions.length
      };
      if (existingReward) {
        next = refundForestReward(next, sourceKey).state;
      }
      handler2 = {
        state: next,
        changed: true,
        result: { ok: true, refundedXp: existingReward?.xp ?? 0 },
        postSyncToast: (sync2) => {
          const netDelta = (existingReward ? -existingReward.xp : 0) + sync2.profileXpDelta;
          return {
            message: netDelta < 0 ? `Focus session removed (${netDelta} XP reconciled).` : "Focus session removed.",
            tone: "blush"
          };
        }
      };
      break;
    }
    // -----------------------------------------------------------------------
    // Health
    // -----------------------------------------------------------------------
    case "water/pour": {
      const todayKey = ctx.todayKey;
      const existing = original.waterLogs[todayKey] ?? {
        date: todayKey,
        glasses: 0,
        mlPerGlass: 250,
        goalGlasses: 8,
        entries: []
      };
      const time = new Date(ctx.nowMs).toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      });
      const requestedMl = command.payload?.ml;
      const pourMl = typeof requestedMl === "number" && Number.isFinite(requestedMl) && requestedMl > 0 ? requestedMl : existing.mlPerGlass;
      const nextGlasses = existing.glasses + 1;
      const updatedLog = {
        ...existing,
        glasses: nextGlasses,
        entries: [...existing.entries, { id: `w-${ctx.requestId}`, time, ml: pourMl }]
      };
      const nextHabits = original.habits.map(
        (h) => h.id === "h-water" ? { ...h, history: { ...h.history, [todayKey]: nextGlasses } } : h
      );
      let next = {
        ...original,
        habits: nextHabits,
        waterLogs: { ...original.waterLogs, [todayKey]: updatedLog }
      };
      const sourceKey = `water-goal-${todayKey}`;
      if (nextGlasses >= existing.goalGlasses && !next.forest.rewardHistory.some((r) => r.sourceKey === sourceKey)) {
        next = addForestReward(next, ctx, sourceKey, "Daily hydration goal reached", 25, todayKey);
      }
      handler2 = {
        state: next,
        changed: true,
        result: { ok: true, glasses: nextGlasses },
        toasts: [{ message: "Fresh glass poured.", tone: "sage" }]
      };
      break;
    }
    case "water/remove-last": {
      const todayKey = ctx.todayKey;
      const existing = original.waterLogs[todayKey];
      if (!existing || existing.glasses <= 0) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      const nextGlasses = existing.glasses - 1;
      const sourceKey = `water-goal-${todayKey}`;
      let next = {
        ...original,
        habits: original.habits.map(
          (h) => h.id === "h-water" ? { ...h, history: { ...h.history, [todayKey]: nextGlasses } } : h
        ),
        waterLogs: {
          ...original.waterLogs,
          [todayKey]: {
            ...existing,
            glasses: nextGlasses,
            entries: existing.entries.slice(0, -1)
          }
        }
      };
      if (nextGlasses < existing.goalGlasses) {
        next = refundForestReward(next, sourceKey).state;
      }
      handler2 = { state: next, changed: true, result: { ok: true, glasses: nextGlasses } };
      break;
    }
    case "water/settings": {
      const todayKey = ctx.todayKey;
      const existing = original.waterLogs[todayKey] ?? {
        date: todayKey,
        glasses: 0,
        mlPerGlass: 250,
        goalGlasses: 8,
        entries: []
      };
      const { mlPerGlass, goalGlasses } = command.payload;
      const next = {
        ...original,
        waterLogs: {
          ...original.waterLogs,
          [todayKey]: {
            ...existing,
            mlPerGlass: Math.max(100, Math.min(1e3, Number(mlPerGlass) || 250)),
            goalGlasses: Math.max(1, Math.min(20, Number(goalGlasses) || 8))
          }
        }
      };
      handler2 = {
        state: next,
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Hydration target saved.", tone: "sage" }]
      };
      break;
    }
    case "sleep/log": {
      const entry = command.payload?.entry;
      if (!isRecord(entry)) {
        return reject(original, "INVALID_INPUT", "Sleep entry is required.", 400);
      }
      const durationHours = calculateSleepDurationHours(entry.bedtime, entry.wakeTime);
      const existsIndex = original.sleepLogs.findIndex(
        (s) => s.date === entry.date || entry.id && s.id === entry.id
      );
      const nextEntry = {
        ...entry,
        id: existsIndex >= 0 ? original.sleepLogs[existsIndex].id : `sl-${ctx.requestId}`,
        durationHours
      };
      const nextLogs = existsIndex >= 0 ? original.sleepLogs.map((s, idx) => idx === existsIndex ? nextEntry : s) : [nextEntry, ...original.sleepLogs].sort((a, b) => b.date.localeCompare(a.date));
      handler2 = {
        state: { ...original, sleepLogs: nextLogs },
        changed: true,
        result: { ok: true, id: nextEntry.id },
        toasts: [{ message: "Sleep log saved.", tone: "sage" }]
      };
      break;
    }
    case "workout/add": {
      const entry = command.payload?.entry;
      if (!isRecord(entry)) {
        return reject(original, "INVALID_INPUT", "Workout entry is required.", 400);
      }
      const dateError = validateRewardDate(entry.date, ctx);
      if (dateError) return reject(original, dateError.code, dateError.message, dateError.status);
      const created = { ...entry, id: `wo-${ctx.requestId}` };
      let next = {
        ...original,
        workouts: [created, ...original.workouts]
      };
      next = awardOnceInState(
        next,
        ctx,
        `workout-${entry.date}-${entry.type}`,
        `${entry.type} logged`,
        20,
        ctx.todayKey
      ).state;
      handler2 = {
        state: next,
        changed: true,
        result: { ok: true, id: created.id },
        toasts: [{ message: "Workout added to your log.", tone: "sage" }]
      };
      break;
    }
    case "workout/delete": {
      const { id } = command.payload;
      if (!original.workouts.some((w) => w.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: { ...original, workouts: original.workouts.filter((w) => w.id !== id) },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Workout removed.", tone: "blush" }]
      };
      break;
    }
    case "body-metric/add": {
      const { weightKg, waistCm, restingHr, notes } = command.payload;
      if (!Number.isFinite(weightKg)) {
        return reject(original, "INVALID_INPUT", "A numeric weight is required.", 400);
      }
      const next = {
        ...original,
        bodyMetrics: [
          ...original.bodyMetrics,
          {
            id: `bm-${ctx.requestId}`,
            date: ctx.todayKey,
            weightKg,
            waistCm,
            restingHr,
            notes
          }
        ].sort((a, b) => a.date.localeCompare(b.date))
      };
      handler2 = {
        state: next,
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Body measurement recorded.", tone: "sage" }]
      };
      break;
    }
    // -----------------------------------------------------------------------
    // Journal & Diary
    // -----------------------------------------------------------------------
    case "journal/save": {
      const entry = command.payload?.entry;
      if (!isRecord(entry)) {
        return reject(original, "INVALID_INPUT", "Journal entry is required.", 400);
      }
      if (entry.id) {
        if (!original.journalEntries.some((j) => j.id === entry.id)) {
          handler2 = unchanged(original, { ok: false });
          break;
        }
        if (entry.date && original.journalEntries.some((j) => j.id !== entry.id && j.date === entry.date)) {
          return reject(
            original,
            "INVALID_INPUT",
            "A note already exists for this day \u2014 only one note per day.",
            400
          );
        }
        handler2 = {
          state: {
            ...original,
            journalEntries: original.journalEntries.map(
              (j) => j.id === entry.id ? { ...j, ...entry } : j
            )
          },
          changed: true,
          result: { ok: true, id: entry.id, awarded: false },
          toasts: [{ message: "Entry updated.", tone: "sage" }]
        };
        break;
      }
      const dateError = validateRewardDate(entry.date, ctx);
      if (dateError) return reject(original, dateError.code, dateError.message, dateError.status);
      const sameDay = original.journalEntries.find((j) => j.date === entry.date);
      if (sameDay) {
        handler2 = {
          state: {
            ...original,
            journalEntries: original.journalEntries.map(
              (j) => j.id === sameDay.id ? { ...j, ...entry, id: sameDay.id, createdAt: sameDay.createdAt } : j
            )
          },
          changed: true,
          result: { ok: true, id: sameDay.id, awarded: false },
          toasts: [{ message: "Entry updated.", tone: "sage" }]
        };
        break;
      }
      const created = {
        ...entry,
        id: `j-${ctx.requestId}`,
        createdAt: ctx.nowIso
      };
      const sourceKey = `journal-date-${entry.date}`;
      let next = {
        ...original,
        journalEntries: [created, ...original.journalEntries],
        journalDraft: null
      };
      const award = awardOnceInState(
        next,
        ctx,
        sourceKey,
        "Private reflection written",
        20,
        ctx.todayKey
      );
      next = award.state;
      handler2 = {
        state: next,
        changed: true,
        result: { ok: true, id: created.id, awarded: award.awarded },
        toasts: [
          { message: award.awarded ? "Reflection saved (+20 XP)" : "Reflection saved.", tone: "sage" }
        ]
      };
      break;
    }
    case "journal/delete": {
      const { id } = command.payload;
      if (!original.journalEntries.some((j) => j.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          journalEntries: original.journalEntries.filter((j) => j.id !== id)
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Journal entry deleted.", tone: "blush" }]
      };
      break;
    }
    case "journal/save-draft": {
      const draft = command.payload?.draft;
      if (draft !== null && !isRecord(draft)) {
        return reject(original, "INVALID_INPUT", "Journal draft must be an object or null.", 400);
      }
      handler2 = {
        state: { ...original, journalDraft: draft },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    case "diary/save": {
      const { dateKey, content } = command.payload;
      if (!isValidDateKeyString(dateKey)) {
        return reject(original, "INVALID_DATE", "A valid calendar date (YYYY-MM-DD) is required.", 422);
      }
      if (typeof content !== "string") {
        return reject(original, "INVALID_INPUT", "Diary content must be text.", 400);
      }
      const trimmed = content.trim();
      const nextPages = { ...original.diaryPages ?? {} };
      if (!trimmed) {
        if (!nextPages[dateKey]) {
          handler2 = unchanged(original, { ok: true });
          break;
        }
        delete nextPages[dateKey];
        handler2 = {
          state: { ...original, diaryPages: nextPages },
          changed: true,
          result: { ok: true }
        };
        break;
      }
      nextPages[dateKey] = { date: dateKey, content, updatedAt: ctx.nowIso };
      handler2 = {
        state: { ...original, diaryPages: nextPages },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    // -----------------------------------------------------------------------
    // Goals, Vision, Forest
    // -----------------------------------------------------------------------
    case "goal/save": {
      const goal = command.payload?.goal;
      if (!isRecord(goal) || typeof goal.title !== "string") {
        return reject(original, "INVALID_INPUT", "Goal data is required.", 400);
      }
      if (goal.id) {
        if (!original.goals.some((g) => g.id === goal.id)) {
          handler2 = unchanged(original, { ok: false });
          break;
        }
        handler2 = {
          state: {
            ...original,
            goals: original.goals.map((g) => g.id === goal.id ? { ...g, ...goal } : g)
          },
          changed: true,
          result: { ok: true, id: goal.id },
          toasts: [{ message: "Goal updated.", tone: "sage" }]
        };
      } else {
        const created = {
          ...goal,
          status: goal.status ?? "active",
          priority: goal.priority ?? "medium",
          checklist: goal.checklist ?? [],
          id: `g-${ctx.requestId}`
        };
        handler2 = {
          state: { ...original, goals: [created, ...original.goals] },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: "Goal added to your horizon.", tone: "sage" }]
        };
      }
      break;
    }
    case "goal/toggle-milestone": {
      const { goalId, milestoneId } = command.payload;
      const goal = original.goals.find((g) => g.id === goalId);
      if (!goal || !goal.milestones.some((m) => m.id === milestoneId)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      let next = original;
      let awarded = false;
      let refunded = 0;
      let milestoneTitle = "";
      const nextGoals = original.goals.map((g) => {
        if (g.id !== goalId) return g;
        return {
          ...g,
          milestones: g.milestones.map((m) => {
            if (m.id !== milestoneId) return m;
            milestoneTitle = m.title;
            const done = !m.completed;
            const sourceKey = `milestone-${goalId}-${milestoneId}`;
            const existingReward = next.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
            if (done && !existingReward) {
              awarded = true;
              next = addForestReward(
                next,
                ctx,
                sourceKey,
                `Milestone: ${m.title}`,
                40,
                ctx.todayKey
              );
            } else if (!done && existingReward) {
              const refundRes = refundForestReward(next, sourceKey);
              refunded += refundRes.refunded;
              next = refundRes.state;
            }
            return { ...m, completed: done };
          })
        };
      });
      next = { ...next, goals: nextGoals };
      const toasts2 = [];
      if (awarded) toasts2.push({ message: "Milestone reached (+40 XP)", tone: "honey" });
      else if (refunded > 0) {
        toasts2.push({ message: `Milestone undone (-${refunded} XP reconciled)`, tone: "honey" });
      }
      handler2 = {
        state: next,
        changed: true,
        result: { ok: true, awarded, refunded, title: milestoneTitle },
        toasts: toasts2
      };
      break;
    }
    case "goal/toggle-checklist-item": {
      const { goalId, itemId } = command.payload;
      const goal = original.goals.find((g) => g.id === goalId);
      if (!goal || !(goal.checklist ?? []).some((c) => c.id === itemId)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          goals: original.goals.map(
            (g) => g.id === goalId ? {
              ...g,
              checklist: (g.checklist ?? []).map(
                (c) => c.id === itemId ? { ...c, done: !c.done } : c
              )
            } : g
          )
        },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    case "goal/toggle-completed": {
      const { goalId } = command.payload;
      if (!original.goals.some((g) => g.id === goalId)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          goals: original.goals.map((g) => {
            if (g.id !== goalId) return g;
            const nextStatus = g.status === "completed" ? "active" : "completed";
            return { ...g, status: nextStatus };
          })
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Goal status updated.", tone: "sage" }]
      };
      break;
    }
    case "goal/archive": {
      const { goalId } = command.payload;
      if (!original.goals.some((g) => g.id === goalId)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          goals: original.goals.map((g) => {
            if (g.id !== goalId) return g;
            return { ...g, status: g.status === "archived" ? "active" : "archived" };
          })
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Goal archive updated.", tone: "honey" }]
      };
      break;
    }
    case "goal/delete": {
      const { id } = command.payload;
      if (!original.goals.some((g) => g.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: { ...original, goals: original.goals.filter((g) => g.id !== id) },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Goal removed.", tone: "blush" }]
      };
      break;
    }
    case "vision/save": {
      const item = command.payload?.item;
      if (!isRecord(item) || typeof item.title !== "string") {
        return reject(original, "INVALID_INPUT", "Vision card data is required.", 400);
      }
      if (item.id) {
        if (!original.visionItems.some((v) => v.id === item.id)) {
          handler2 = unchanged(original, { ok: false });
          break;
        }
        handler2 = {
          state: {
            ...original,
            visionItems: original.visionItems.map(
              (v) => v.id === item.id ? { ...v, ...item } : v
            )
          },
          changed: true,
          result: { ok: true, id: item.id },
          toasts: [{ message: "Vision card updated.", tone: "sage" }]
        };
      } else {
        const created = {
          ...item,
          id: `v-${ctx.requestId}`,
          createdAt: ctx.todayKey
        };
        handler2 = {
          state: { ...original, visionItems: [created, ...original.visionItems] },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: "Added to your vision board.", tone: "sage" }]
        };
      }
      break;
    }
    case "vision/toggle-completed": {
      const { id } = command.payload;
      if (!original.visionItems.some((v) => v.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          visionItems: original.visionItems.map(
            (v) => v.id === id ? { ...v, completed: !v.completed } : v
          )
        },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    case "vision/delete": {
      const { id } = command.payload;
      if (!original.visionItems.some((v) => v.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: { ...original, visionItems: original.visionItems.filter((v) => v.id !== id) },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Vision item removed.", tone: "blush" }]
      };
      break;
    }
    case "forest/toggle-decoration": {
      const { id } = command.payload;
      if (!original.forest.decorations.some((d) => d.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          forest: {
            ...original.forest,
            decorations: original.forest.decorations.map(
              (d) => d.id === id ? { ...d, placed: !d.placed } : d
            )
          }
        },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    // -----------------------------------------------------------------------
    // Finance
    // -----------------------------------------------------------------------
    case "finance/save-transaction": {
      const tx = command.payload?.tx;
      if (!isRecord(tx) || typeof tx.title !== "string") {
        return reject(original, "INVALID_INPUT", "Transaction data is required.", 400);
      }
      if (tx.id) {
        if (!original.finance.transactions.some((t) => t.id === tx.id)) {
          handler2 = unchanged(original, { ok: false });
          break;
        }
        handler2 = {
          state: {
            ...original,
            finance: {
              ...original.finance,
              transactions: original.finance.transactions.map(
                (item) => item.id === tx.id ? { ...item, ...tx } : item
              )
            }
          },
          changed: true,
          result: { ok: true, id: tx.id },
          toasts: [{ message: "Transaction updated.", tone: "sage" }]
        };
      } else {
        const created = { ...tx, id: `tx-${ctx.requestId}` };
        handler2 = {
          state: {
            ...original,
            finance: {
              ...original.finance,
              transactions: [created, ...original.finance.transactions]
            }
          },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: "Transaction added.", tone: "sage" }]
        };
      }
      break;
    }
    case "finance/delete-transaction": {
      const { id } = command.payload;
      if (!original.finance.transactions.some((t) => t.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          finance: {
            ...original.finance,
            transactions: original.finance.transactions.filter((t) => t.id !== id)
          }
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Transaction deleted.", tone: "blush" }]
      };
      break;
    }
    case "finance/update-budget": {
      const { id, monthlyLimitBdt } = command.payload;
      if (!original.finance.budgets.some((b) => b.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          finance: {
            ...original.finance,
            budgets: original.finance.budgets.map(
              (b) => b.id === id ? { ...b, monthlyLimitBdt: Math.max(0, Number(monthlyLimitBdt) || 0) } : b
            )
          }
        },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    case "finance/contribute-savings": {
      const { id, deltaBdt } = command.payload;
      if (!original.finance.savingsGoals.some((g) => g.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          finance: {
            ...original.finance,
            savingsGoals: original.finance.savingsGoals.map(
              (g) => g.id === id ? {
                ...g,
                savedBdt: Math.min(
                  g.targetBdt * 1.5,
                  Math.max(0, g.savedBdt + (Number(deltaBdt) || 0))
                )
              } : g
            )
          }
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Savings goal updated.", tone: "sage" }]
      };
      break;
    }
    // -----------------------------------------------------------------------
    // Learning
    // -----------------------------------------------------------------------
    case "learning/update-book-pages": {
      const { id, pagesRead } = command.payload;
      if (!original.learning.books.some((b) => b.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          learning: {
            ...original.learning,
            books: original.learning.books.map((b) => {
              if (b.id !== id) return b;
              const clamped = Math.max(0, Math.min(b.totalPages, Number(pagesRead) || 0));
              return {
                ...b,
                pagesRead: clamped,
                status: clamped >= b.totalPages ? "Finished" : clamped > 0 ? "Reading" : "Queue"
              };
            })
          }
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Reading progress updated.", tone: "sage" }]
      };
      break;
    }
    case "learning/add-book": {
      const book = command.payload?.book;
      if (!isRecord(book) || typeof book.title !== "string") {
        return reject(original, "INVALID_INPUT", "Book data is required.", 400);
      }
      const created = { ...book, id: `bk-${ctx.requestId}` };
      handler2 = {
        state: {
          ...original,
          learning: { ...original.learning, books: [created, ...original.learning.books] }
        },
        changed: true,
        result: { ok: true, id: created.id },
        toasts: [{ message: "Book added to your shelf.", tone: "sage" }]
      };
      break;
    }
    case "learning/delete-book": {
      const { id } = command.payload;
      if (!original.learning.books.some((b) => b.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          learning: {
            ...original.learning,
            books: original.learning.books.filter((b) => b.id !== id)
          }
        },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    case "learning/advance-lesson": {
      const { id } = command.payload;
      if (!original.learning.courses.some((c) => c.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          learning: {
            ...original.learning,
            courses: original.learning.courses.map(
              (c) => c.id === id ? { ...c, completedLessons: Math.min(c.totalLessons, c.completedLessons + 1) } : c
            )
          }
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Lesson marked complete.", tone: "sage" }]
      };
      break;
    }
    case "learning/add-study-session": {
      const { topic, durationMinutes } = command.payload;
      if (typeof topic !== "string" || !Number.isFinite(durationMinutes)) {
        return reject(original, "INVALID_INPUT", "Study topic and duration are required.", 400);
      }
      let next = {
        ...original,
        learning: {
          ...original.learning,
          studySessions: [
            {
              id: `ss-${ctx.requestId}`,
              date: ctx.todayKey,
              topic,
              durationMinutes
            },
            ...original.learning.studySessions
          ]
        }
      };
      next = awardOnceInState(
        next,
        ctx,
        `study-${ctx.todayKey}-${topic}`,
        `Study session: ${topic}`,
        20,
        ctx.todayKey
      ).state;
      handler2 = {
        state: next,
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Study session logged.", tone: "sage" }]
      };
      break;
    }
    // -----------------------------------------------------------------------
    // Career
    // -----------------------------------------------------------------------
    case "career/toggle-goal": {
      const { id } = command.payload;
      if (!original.career.goals.some((g) => g.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          career: {
            ...original.career,
            goals: original.career.goals.map(
              (g) => g.id === id ? { ...g, done: !g.done } : g
            )
          }
        },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    case "career/toggle-project-milestone": {
      const { projectId, milestoneId } = command.payload;
      const project = original.career.projects.find((p) => p.id === projectId);
      if (!project || !project.milestones.some((m) => m.id === milestoneId)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          career: {
            ...original.career,
            projects: original.career.projects.map(
              (p) => p.id === projectId ? {
                ...p,
                milestones: p.milestones.map(
                  (m) => m.id === milestoneId ? { ...m, done: !m.done } : m
                )
              } : p
            )
          }
        },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    case "career/add-project": {
      const project = command.payload?.project;
      if (!isRecord(project) || typeof project.title !== "string") {
        return reject(original, "INVALID_INPUT", "Project data is required.", 400);
      }
      const created = { ...project, id: `cp-${ctx.requestId}` };
      handler2 = {
        state: {
          ...original,
          career: { ...original.career, projects: [created, ...original.career.projects] }
        },
        changed: true,
        result: { ok: true, id: created.id },
        toasts: [{ message: "Project added.", tone: "sage" }]
      };
      break;
    }
    case "career/save-job-application": {
      const app = command.payload?.app;
      if (!isRecord(app) || typeof app.company !== "string") {
        return reject(original, "INVALID_INPUT", "Application data is required.", 400);
      }
      if (app.id) {
        if (!original.career.applications.some((a) => a.id === app.id)) {
          handler2 = unchanged(original, { ok: false });
          break;
        }
        handler2 = {
          state: {
            ...original,
            career: {
              ...original.career,
              applications: original.career.applications.map(
                (a) => a.id === app.id ? { ...a, ...app } : a
              )
            }
          },
          changed: true,
          result: { ok: true, id: app.id },
          toasts: [{ message: "Application updated.", tone: "sage" }]
        };
      } else {
        const created = { ...app, id: `ja-${ctx.requestId}` };
        handler2 = {
          state: {
            ...original,
            career: {
              ...original.career,
              applications: [created, ...original.career.applications]
            }
          },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: "Application tracked.", tone: "sage" }]
        };
      }
      break;
    }
    case "career/delete-job-application": {
      const { id } = command.payload;
      if (!original.career.applications.some((a) => a.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          career: {
            ...original.career,
            applications: original.career.applications.filter((a) => a.id !== id)
          }
        },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    case "career/update-interview-notes": {
      const { notes } = command.payload;
      handler2 = {
        state: {
          ...original,
          career: { ...original.career, interviewNotes: typeof notes === "string" ? notes : "" }
        },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    // -----------------------------------------------------------------------
    // Peace & Namaj
    // -----------------------------------------------------------------------
    case "peace/log-session": {
      const { kind, durationMinutes, notes } = command.payload;
      if (!["Breathing", "Meditation", "Custom Quiet"].includes(kind) || !Number.isFinite(durationMinutes)) {
        return reject(original, "INVALID_INPUT", "A valid peace session kind and duration are required.", 400);
      }
      let next = {
        ...original,
        peaceSessions: [
          {
            id: `pc-${ctx.requestId}`,
            date: ctx.todayKey,
            kind,
            durationMinutes,
            notes
          },
          ...original.peaceSessions
        ]
      };
      next = addForestReward(
        next,
        ctx,
        `peace-${ctx.requestId}`,
        `${kind} (${durationMinutes} min)`,
        20,
        ctx.todayKey,
        `rew-${ctx.requestId}`
      );
      handler2 = {
        state: next,
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Quiet session saved (+20 XP)", tone: "sage" }]
      };
      break;
    }
    case "prayer/toggle": {
      const { dateKey, prayer } = command.payload;
      if (!["fajr", "dhuhr", "asr", "maghrib", "isha"].includes(prayer)) {
        return reject(original, "INVALID_INPUT", "Unknown prayer name.", 400);
      }
      const dateError = validateRewardDate(dateKey, ctx);
      if (dateError) return reject(original, dateError.code, dateError.message, dateError.status);
      const existingDay = original.namajLogs[dateKey];
      const currentPrayers = existingDay ? { ...existingDay.prayers } : { fajr: false, dhuhr: false, asr: false, maghrib: false, isha: false };
      const nextDone = !currentPrayers[prayer];
      currentPrayers[prayer] = nextDone;
      const anyCompleted = currentPrayers.fajr || currentPrayers.dhuhr || currentPrayers.asr || currentPrayers.maghrib || currentPrayers.isha;
      const nextNamajLogs = { ...original.namajLogs };
      if (anyCompleted) {
        nextNamajLogs[dateKey] = {
          date: dateKey,
          prayers: currentPrayers,
          updatedAt: ctx.nowIso
        };
      } else {
        delete nextNamajLogs[dateKey];
      }
      const sourceKey = `namaj-${dateKey}-${prayer}`;
      const existingReward = original.forest.rewardHistory.find((r) => r.sourceKey === sourceKey);
      let next = { ...original, namajLogs: nextNamajLogs };
      let toast = null;
      if (nextDone && !existingReward) {
        next = addForestReward(
          next,
          ctx,
          sourceKey,
          `${PRAYER_LABELS[prayer]} prayer completed`,
          PRAYER_XP_REWARD,
          dateKey
        );
        toast = {
          message: `${PRAYER_LABELS[prayer]} marked (+${PRAYER_XP_REWARD} XP)`,
          tone: "sage"
        };
      } else if (!nextDone && existingReward) {
        next = refundForestReward(next, sourceKey).state;
        toast = {
          message: `${PRAYER_LABELS[prayer]} unmarked (-${existingReward.xp} XP reconciled)`,
          tone: "honey"
        };
      }
      handler2 = {
        state: next,
        changed: true,
        result: { ok: true, completed: nextDone },
        toasts: toast ? [toast] : []
      };
      break;
    }
    // -----------------------------------------------------------------------
    // Activity Targets & Manual Logs
    // -----------------------------------------------------------------------
    case "activity/save-target": {
      const input = command.payload?.input;
      if (!isRecord(input)) {
        return reject(original, "INVALID_INPUT", "Activity target data is required.", 400);
      }
      const cleanName = typeof input.name === "string" ? input.name.trim() : "";
      const target = Math.floor(Number(input.dailyTargetMinutes));
      if (!cleanName || !Number.isInteger(target) || target < 1 || target > 1440) {
        return reject(
          original,
          "INVALID_INPUT",
          "Please enter a valid name and daily target (1\u20131440 min).",
          422
        );
      }
      let nextTargets;
      if (input.id) {
        if (!original.activityTargets.some((a) => a.id === input.id)) {
          handler2 = unchanged(original, { ok: false });
          break;
        }
        nextTargets = original.activityTargets.map((a) => {
          if (a.id !== input.id) return a;
          let targetHistory = a.targetHistory;
          const previousEffectiveTarget = getActivityTargetMinutesForDate(a, ctx.todayKey);
          if (target !== previousEffectiveTarget) {
            const historyMap = /* @__PURE__ */ new Map();
            for (const entry of a.targetHistory ?? []) {
              if (entry.effectiveFrom !== ctx.todayKey) {
                historyMap.set(entry.effectiveFrom, entry.dailyTargetMinutes);
              }
            }
            const hasEarlierEntry = Array.from(historyMap.keys()).some((dk) => dk < ctx.todayKey);
            if (!hasEarlierEntry) {
              const createdDate = /^\d{4}-\d{2}-\d{2}/.test(a.createdAt) ? a.createdAt.slice(0, 10) : "";
              const legacyStart = /^\d{4}-\d{2}-\d{2}$/.test(createdDate) && createdDate < ctx.todayKey ? createdDate : "1970-01-01";
              historyMap.set(legacyStart, previousEffectiveTarget);
            }
            historyMap.set(ctx.todayKey, target);
            targetHistory = Array.from(historyMap.entries()).sort(([x], [y]) => x.localeCompare(y)).map(([effectiveFrom, dailyTargetMinutes]) => ({ effectiveFrom, dailyTargetMinutes }));
          }
          return {
            ...a,
            name: cleanName,
            dailyTargetMinutes: target,
            enabled: input.enabled ?? a.enabled,
            tone: input.tone ?? a.tone,
            focusCategory: typeof input.focusCategory === "string" ? input.focusCategory : void 0,
            supportsManualLog: input.supportsManualLog ?? a.supportsManualLog,
            archived: input.archived ?? a.archived,
            ...targetHistory ? { targetHistory } : {}
          };
        });
      } else {
        const created = {
          id: `act-${ctx.requestId}`,
          name: cleanName,
          dailyTargetMinutes: target,
          enabled: input.enabled ?? true,
          order: original.activityTargets.length,
          tone: input.tone ?? "lavender",
          focusCategory: typeof input.focusCategory === "string" ? input.focusCategory : void 0,
          supportsManualLog: input.supportsManualLog ?? false,
          createdAt: ctx.nowIso,
          archived: false
        };
        nextTargets = [...original.activityTargets, created];
      }
      handler2 = {
        state: { ...original, activityTargets: nextTargets },
        changed: true,
        result: { ok: true },
        toasts: [
          { message: input.id ? "Activity updated." : "Activity target added.", tone: "sage" }
        ]
      };
      break;
    }
    case "activity/toggle-enabled": {
      const { id } = command.payload;
      if (!original.activityTargets.some((a) => a.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          activityTargets: original.activityTargets.map(
            (a) => a.id === id ? { ...a, enabled: !a.enabled } : a
          )
        },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    case "activity/archive-target": {
      const { id } = command.payload;
      if (!original.activityTargets.some((a) => a.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          activityTargets: original.activityTargets.map(
            (a) => a.id === id ? { ...a, archived: !a.archived } : a
          )
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Activity archive updated \u2014 history preserved.", tone: "honey" }]
      };
      break;
    }
    case "activity/reorder": {
      const orderedIds = Array.isArray(command.payload?.orderedIds) ? command.payload.orderedIds : [];
      const byId = new Map(original.activityTargets.map((a) => [a.id, a]));
      const seen = /* @__PURE__ */ new Set();
      const nextTargets = [];
      for (const id of orderedIds) {
        const item = byId.get(id);
        if (item && !seen.has(id)) {
          seen.add(id);
          nextTargets.push({ ...item, order: nextTargets.length });
        }
      }
      for (const item of original.activityTargets) {
        if (!seen.has(item.id)) {
          nextTargets.push({ ...item, order: nextTargets.length });
        }
      }
      handler2 = {
        state: { ...original, activityTargets: nextTargets },
        changed: true,
        result: { ok: true }
      };
      break;
    }
    case "activity/add-manual-log": {
      const { activityId, dateKey, durationMinutes, note } = command.payload;
      if (typeof activityId !== "string" || !activityId.trim()) {
        return reject(original, "INVALID_INPUT", "Enter a valid duration between 1 and 1440 minutes.", 422);
      }
      const mins = Math.floor(Number(durationMinutes));
      if (!Number.isInteger(mins) || mins < 1 || mins > 1440) {
        return reject(original, "INVALID_INPUT", "Enter a valid duration between 1 and 1440 minutes.", 422);
      }
      const dateError = validateRewardDate(dateKey, ctx);
      if (dateError) return reject(original, dateError.code, dateError.message, dateError.status);
      const created = {
        id: `ml-${ctx.requestId}`,
        activityId,
        date: dateKey,
        durationMinutes: mins,
        createdAt: ctx.nowIso,
        note: typeof note === "string" && note.trim() ? note.trim() : void 0
      };
      handler2 = {
        state: {
          ...original,
          manualActivityLogs: [created, ...original.manualActivityLogs]
        },
        changed: true,
        result: { ok: true, id: created.id, durationMinutes: mins },
        toasts: [{ message: `Logged ${mins}m manually.`, tone: "sage" }]
      };
      break;
    }
    case "activity/delete-manual-log": {
      const { id } = command.payload;
      if (!original.manualActivityLogs.some((l) => l.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          manualActivityLogs: original.manualActivityLogs.filter((l) => l.id !== id)
        },
        changed: true,
        result: { ok: true },
        postSyncToast: (sync2) => ({
          message: sync2.profileXpDelta < 0 ? `Manual log removed (${sync2.profileXpDelta} XP reconciled).` : "Manual log removed.",
          tone: "blush"
        })
      };
      break;
    }
    // -----------------------------------------------------------------------
    // Memories
    // -----------------------------------------------------------------------
    case "memory/save": {
      const memory = command.payload?.memory;
      if (!isRecord(memory) || typeof memory.title !== "string") {
        return reject(original, "INVALID_INPUT", "Memory data is required.", 400);
      }
      if (memory.id) {
        if (!original.memories.some((m) => m.id === memory.id)) {
          handler2 = unchanged(original, { ok: false });
          break;
        }
        handler2 = {
          state: {
            ...original,
            memories: original.memories.map(
              (m) => m.id === memory.id ? { ...m, ...memory } : m
            )
          },
          changed: true,
          result: { ok: true, id: memory.id },
          toasts: [{ message: "Memory updated.", tone: "sage" }]
        };
      } else {
        const created = { ...memory, id: `m-${ctx.requestId}` };
        handler2 = {
          state: { ...original, memories: [created, ...original.memories] },
          changed: true,
          result: { ok: true, id: created.id },
          toasts: [{ message: "Memory preserved in your archive.", tone: "sage" }]
        };
      }
      break;
    }
    case "memory/delete": {
      const { id } = command.payload;
      if (!original.memories.some((m) => m.id === id)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: { ...original, memories: original.memories.filter((m) => m.id !== id) },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Memory removed.", tone: "blush" }]
      };
      break;
    }
    // -----------------------------------------------------------------------
    // My Garden
    // -----------------------------------------------------------------------
    case "garden/purchase": {
      const { itemId, quantity } = command.payload;
      const qty = quantity ?? 1;
      const res = purchaseGardenItemPure(original.garden, itemId, qty, ctx.todayKey, ctx.nowIso);
      if (!res.ok) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: res.error, tone: "blush" }]
        };
        break;
      }
      let garden = res.garden;
      if (garden.transactions.length > 0 && garden.transactions[0].kind === "purchase") {
        garden = {
          ...garden,
          transactions: [
            { ...garden.transactions[0], id: `gtx-buy-${ctx.requestId}` },
            ...garden.transactions.slice(1)
          ]
        };
      }
      handler2 = {
        state: { ...original, garden },
        changed: true,
        result: { ok: true, cost: res.cost },
        toasts: [{ message: `Purchased for ${res.cost} Garden Coins.`, tone: "sage" }]
      };
      break;
    }
    case "garden/refund": {
      const { itemId, quantity } = command.payload;
      const qty = quantity ?? 1;
      const res = refundGardenItemPure(original.garden, itemId, qty, ctx.todayKey, ctx.nowIso);
      if (!res.ok) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: res.error, tone: "blush" }]
        };
        break;
      }
      let garden = res.garden;
      if (garden.transactions.length > 0 && garden.transactions[0].kind === "refund") {
        garden = {
          ...garden,
          transactions: [
            { ...garden.transactions[0], id: `gtx-ref-${ctx.requestId}` },
            ...garden.transactions.slice(1)
          ]
        };
      }
      handler2 = {
        state: { ...original, garden },
        changed: true,
        result: { ok: true, refundAmount: res.refundAmount },
        toasts: [
          { message: `Refunded +${res.refundAmount} Garden Coins (60%).`, tone: "honey" }
        ]
      };
      break;
    }
    case "garden/plant": {
      const { itemId, originX, originY } = command.payload;
      const def = GARDEN_CATALOG_MAP.get(itemId);
      if (!def || !def.plantable || !def.growthDurationHours) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: "This item cannot be planted.", tone: "blush" }]
        };
        break;
      }
      const owned = original.garden.inventory[itemId] ?? 0;
      if (owned < 1) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: `You have no ${def.name} in your inventory.`, tone: "blush" }]
        };
        break;
      }
      const fp = { originX, originY, width: def.width, height: def.height };
      if (!isFootprintUnlocked(fp, original.garden.unlockedRegions)) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: "That tile is outside your unlocked regions.", tone: "blush" }]
        };
        break;
      }
      if (hasCollision(original.garden, fp)) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: "That spot is already occupied.", tone: "blush" }]
        };
        break;
      }
      const nextInventory = { ...original.garden.inventory };
      if (owned - 1 > 0) nextInventory[itemId] = owned - 1;
      else delete nextInventory[itemId];
      const crop = {
        id: `crop-${ctx.requestId}`,
        itemId,
        originX,
        originY,
        width: def.width,
        height: def.height,
        plantedAtIso: ctx.nowIso,
        growthDurationHours: def.growthDurationHours
      };
      const progRes = reconcileGardenProgression(
        {
          ...original.garden,
          inventory: nextInventory,
          plantedCrops: [...original.garden.plantedCrops, crop]
        },
        ctx.nowMs,
        ctx.nowIso
      );
      handler2 = {
        state: { ...original, garden: progRes.garden },
        changed: true,
        result: { ok: true, xpAdded: progRes.xpAdded },
        toasts: [
          {
            message: progRes.xpAdded > 0 ? `Planted ${def.name} (+${progRes.xpAdded} Garden XP discovery).` : `Planted ${def.name}.`,
            tone: "sage"
          }
        ]
      };
      break;
    }
    case "garden/collect": {
      const { cropId } = command.payload;
      const crop = original.garden.plantedCrops.find((c) => c.id === cropId);
      if (!crop || crop.collectedAtIso) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      if (!getPlantGrowthInfo(crop, ctx.nowMs).isMature) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: "This plant is still growing.", tone: "honey" }]
        };
        break;
      }
      handler2 = {
        state: {
          ...original,
          garden: {
            ...original.garden,
            plantedCrops: original.garden.plantedCrops.map(
              (c) => c.id === cropId ? { ...c, collectedAtIso: ctx.nowIso } : c
            )
          }
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Collected gently \u2014 the bloom remains in your garden.", tone: "sage" }]
      };
      break;
    }
    case "garden/collect-all": {
      const readyCrops = original.garden.plantedCrops.filter(
        (c) => !c.collectedAtIso && getPlantGrowthInfo(c, ctx.nowMs).isMature
      );
      if (readyCrops.length === 0) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false, collected: 0 },
          toasts: [{ message: "No mature crops are ready to collect yet.", tone: "honey" }]
        };
        break;
      }
      const readyIds = new Set(readyCrops.map((c) => c.id));
      handler2 = {
        state: {
          ...original,
          garden: {
            ...original.garden,
            plantedCrops: original.garden.plantedCrops.map(
              (c) => readyIds.has(c.id) ? { ...c, collectedAtIso: ctx.nowIso } : c
            )
          }
        },
        changed: true,
        result: { ok: true, collected: readyCrops.length },
        toasts: [{ message: `Collected ${readyCrops.length} crop${readyCrops.length === 1 ? "" : "s"} gently \u2014 the blooms remain in your garden.`, tone: "sage" }]
      };
      break;
    }
    case "garden/uproot": {
      const { cropId } = command.payload;
      if (!original.garden.plantedCrops.some((c) => c.id === cropId)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      handler2 = {
        state: {
          ...original,
          garden: {
            ...original.garden,
            plantedCrops: original.garden.plantedCrops.filter((c) => c.id !== cropId)
          }
        },
        changed: true,
        result: { ok: true },
        toasts: [
          { message: "Plant cleared \u2014 all discoveries and XP remain preserved.", tone: "honey" }
        ]
      };
      break;
    }
    case "garden/place": {
      const { itemId, originX, originY } = command.payload;
      const def = GARDEN_CATALOG_MAP.get(itemId);
      if (!def || def.plantable) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: "Select a decoration, furniture, or structure to place.", tone: "blush" }]
        };
        break;
      }
      const owned = original.garden.inventory[itemId] ?? 0;
      if (owned < 1) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: `You have no ${def.name} in inventory.`, tone: "blush" }]
        };
        break;
      }
      const fp = { originX, originY, width: def.width, height: def.height };
      if (!isFootprintUnlocked(fp, original.garden.unlockedRegions)) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: "That tile is outside your unlocked regions.", tone: "blush" }]
        };
        break;
      }
      if (itemId !== "dec-path" && hasCollision(original.garden, fp)) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: "That spot is already occupied.", tone: "blush" }]
        };
        break;
      }
      const nextInventory = { ...original.garden.inventory };
      if (owned - 1 > 0) nextInventory[itemId] = owned - 1;
      else delete nextInventory[itemId];
      const obj = {
        id: `gobj-${ctx.requestId}`,
        itemId,
        originX,
        originY,
        width: def.width,
        height: def.height,
        placedAtIso: ctx.nowIso
      };
      const progRes = reconcileGardenProgression(
        {
          ...original.garden,
          inventory: nextInventory,
          placedObjects: [...original.garden.placedObjects, obj]
        },
        ctx.nowMs,
        ctx.nowIso
      );
      handler2 = {
        state: { ...original, garden: progRes.garden },
        changed: true,
        result: { ok: true },
        toasts: [{ message: `Placed ${def.name}.`, tone: "sage" }]
      };
      break;
    }
    case "garden/move": {
      const { objectId, originX, originY } = command.payload;
      const target = original.garden.placedObjects.find((o) => o.id === objectId);
      if (!target || target.protected) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      const fp = { originX, originY, width: target.width, height: target.height };
      if (!isFootprintUnlocked(fp, original.garden.unlockedRegions)) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: "Cannot move outside unlocked regions.", tone: "blush" }]
        };
        break;
      }
      if (target.itemId !== "dec-path" && hasCollision(original.garden, fp, objectId)) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: "That spot is already occupied.", tone: "blush" }]
        };
        break;
      }
      handler2 = {
        state: {
          ...original,
          garden: {
            ...original.garden,
            placedObjects: original.garden.placedObjects.map(
              (o) => o.id === objectId ? { ...o, originX, originY } : o
            )
          }
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Moved peacefully.", tone: "sage" }]
      };
      break;
    }
    case "garden/pickup": {
      const { objectId } = command.payload;
      const target = original.garden.placedObjects.find((o) => o.id === objectId);
      if (!target || target.protected) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [
            {
              message: target?.protected ? "Protected landmarks cannot be picked up." : "That object could not be picked up.",
              tone: "honey"
            }
          ]
        };
        break;
      }
      handler2 = {
        state: {
          ...original,
          garden: {
            ...original.garden,
            inventory: {
              ...original.garden.inventory,
              [target.itemId]: (original.garden.inventory[target.itemId] ?? 0) + 1
            },
            placedObjects: original.garden.placedObjects.filter((o) => o.id !== objectId)
          }
        },
        changed: true,
        result: { ok: true },
        toasts: [{ message: "Stored back in your inventory.", tone: "sage" }]
      };
      break;
    }
    case "garden/unlock-region": {
      const { regionId } = command.payload;
      const reg = GARDEN_REGION_MAP.get(regionId);
      if (!reg || original.garden.unlockedRegions.includes(regionId)) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      const lvl = getGardenLevelInfo(original.garden.xp).level;
      if (lvl < reg.unlockLevel) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: `Requires Garden Level ${reg.unlockLevel}.`, tone: "blush" }]
        };
        break;
      }
      if (original.garden.coins < reg.coinCost) {
        handler2 = {
          state: original,
          changed: false,
          result: { ok: false },
          toasts: [{ message: `Need ${reg.coinCost} Coins to expand.`, tone: "blush" }]
        };
        break;
      }
      const regionXpKey = `g-region-${regionId}`;
      const regionXp = original.garden.claimedXpKeys[regionXpKey] ? 0 : 100;
      const nextClaimedXp = regionXp ? { ...original.garden.claimedXpKeys, [regionXpKey]: ctx.nowIso } : original.garden.claimedXpKeys;
      const progRes = reconcileGardenProgression(
        {
          ...original.garden,
          coins: original.garden.coins - reg.coinCost,
          xp: original.garden.xp + regionXp,
          unlockedRegions: [...original.garden.unlockedRegions, regionId],
          claimedXpKeys: nextClaimedXp,
          transactions: appendGardenTransaction(original.garden.transactions, {
            id: `gtx-reg-${regionId}`,
            dateKey: ctx.todayKey,
            createdAt: ctx.nowIso,
            kind: "expansion",
            sourceKey: regionXpKey,
            labelSnapshot: `Unlocked ${reg.name}`,
            amount: -reg.coinCost
          })
        },
        ctx.nowMs,
        ctx.nowIso
      );
      handler2 = {
        state: { ...original, garden: progRes.garden },
        changed: true,
        result: { ok: true, xpAdded: regionXp },
        toasts: [{ message: `${reg.name} unlocked! (+${regionXp} Garden XP)`, tone: "honey" }]
      };
      break;
    }
    case "garden/claim-quest": {
      const { questId } = command.payload;
      const preview = evaluateGardenQuests(original.garden, ctx.todayKey, ctx.nowMs).find(
        (q) => q.id === questId
      );
      if (!preview || !preview.completed || preview.claimed) {
        handler2 = unchanged(original, { ok: false });
        break;
      }
      const next = {
        ...original,
        garden: {
          ...original.garden,
          coins: original.garden.coins + preview.coinReward,
          xp: original.garden.xp + preview.xpReward,
          claimedQuestKeys: {
            ...original.garden.claimedQuestKeys,
            [preview.claimKey]: ctx.nowIso
          },
          transactions: appendGardenTransaction(original.garden.transactions, {
            id: `gtx-q-${preview.claimKey}`,
            dateKey: ctx.todayKey,
            createdAt: ctx.nowIso,
            kind: "quest_reward",
            sourceKey: preview.claimKey,
            labelSnapshot: `Quest: ${preview.title}`,
            amount: preview.coinReward
          })
        }
      };
      handler2 = {
        state: next,
        changed: true,
        result: { ok: true, coinReward: preview.coinReward, xpReward: preview.xpReward },
        toasts: [
          {
            message: `Quest claimed: +${preview.coinReward} Coins \xB7 +${preview.xpReward} XP`,
            tone: "honey"
          }
        ]
      };
      break;
    }
    case "garden/update-settings": {
      const patch = command.payload?.patch;
      if (!isRecord(patch)) {
        return reject(original, "INVALID_INPUT", "Garden settings patch must be an object.", 400);
      }
      const nextPatch = {};
      if (typeof patch.seasonOverride === "string") {
        nextPatch.seasonOverride = patch.seasonOverride;
      }
      if (typeof patch.ambientEnabled === "boolean") {
        nextPatch.ambientEnabled = patch.ambientEnabled;
      }
      handler2 = {
        state: { ...original, garden: { ...original.garden, ...nextPatch } },
        changed: Object.keys(nextPatch).length > 0,
        result: { ok: true }
      };
      break;
    }
    default: {
      return reject(original, "UNKNOWN_COMMAND", "Unknown workspace command.", 400);
    }
  }
  if (handler2 === void 0) {
    return reject(original, "UNKNOWN_COMMAND", "Unknown workspace command.", 400);
  }
  const sync = reconcileAllRewards(handler2.state, ctx.todayKey, ctx.nowMs);
  const finalState = sync.state;
  const changed = handler2.changed || sync.changed;
  const toasts = [...handler2.toasts ?? []];
  if (handler2.postSyncToast) {
    const toast = handler2.postSyncToast(sync, finalState);
    if (toast) toasts.push(toast);
  }
  const syncToasts = buildRewardSyncToasts(sync, finalState);
  toasts.push(...syncToasts.toasts);
  return {
    state: finalState,
    changed,
    result: handler2.result ?? { ok: true },
    toasts
  };
}

// server/src/models/Workspace.ts
import mongoose3 from "mongoose";
var { Schema: Schema3 } = mongoose3;
var WORKSPACE_RECEIPT_LIMIT = 100;
var receiptSchema = new Schema3(
  {
    requestId: { type: String, required: true },
    commandType: { type: String, required: true },
    revision: { type: Number, required: true },
    result: { type: Schema3.Types.Mixed, default: null },
    toasts: { type: Schema3.Types.Mixed, default: [] },
    createdAt: { type: Date, required: true }
  },
  { _id: false }
);
var workspaceSchema = new Schema3(
  {
    ownerId: { type: String, required: true, unique: true, index: true },
    revision: { type: Number, required: true, default: 1, min: 1 },
    state: { type: Schema3.Types.Mixed, required: true },
    receipts: { type: [receiptSchema], default: [] },
    createdAt: { type: Date, required: true, default: Date.now },
    updatedAt: { type: Date, required: true, default: Date.now }
  },
  {
    versionKey: false,
    collection: "workspaces",
    minimize: false
  }
);
var WorkspaceModel = mongoose3.models.Workspace ?? mongoose3.model("Workspace", workspaceSchema);

// server/src/workspace/service.ts
function toSnapshot(doc, todayKey) {
  return {
    revision: doc.revision,
    state: doc.state,
    todayKey,
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : new Date(doc.updatedAt).toISOString()
  };
}
function findReceipt(doc, requestId) {
  const receipt = (doc.receipts ?? []).find((item) => item.requestId === requestId);
  if (!receipt) return null;
  return {
    requestId: receipt.requestId,
    commandType: receipt.commandType,
    revision: receipt.revision,
    result: receipt.result,
    toasts: Array.isArray(receipt.toasts) ? receipt.toasts : [],
    createdAt: receipt.createdAt instanceof Date ? receipt.createdAt.toISOString() : new Date(receipt.createdAt).toISOString()
  };
}
function isDuplicateKeyError2(error) {
  return Boolean(
    error && typeof error === "object" && "code" in error && error.code === 11e3
  );
}
async function readWorkspace(ownerId) {
  return await WorkspaceModel.findOne({ ownerId }).lean();
}
async function ensureWorkspace(ownerId, nowMs = Date.now()) {
  const existing = await readWorkspace(ownerId);
  if (existing) return existing;
  const nowDate = new Date(nowMs);
  const clean = createCleanUniverseState(nowDate.toISOString());
  try {
    const inserted = await WorkspaceModel.findOneAndUpdate(
      { ownerId },
      {
        $setOnInsert: {
          ownerId,
          revision: 1,
          state: clean,
          receipts: [],
          createdAt: nowDate,
          updatedAt: nowDate
        }
      },
      { upsert: true, new: true, lean: true }
    );
    if (inserted) return inserted;
  } catch (error) {
    if (!isDuplicateKeyError2(error)) throw error;
  }
  const raced = await readWorkspace(ownerId);
  if (!raced) {
    throw new Error("Unable to initialize workspace.");
  }
  return raced;
}
async function getWorkspaceSnapshot(ownerId, nowMs = Date.now()) {
  const doc = await ensureWorkspace(ownerId, nowMs);
  return toSnapshot(doc, getLocalDateKey(new Date(nowMs)));
}
async function getWorkspaceRevision(ownerId, nowMs = Date.now()) {
  const existing = await WorkspaceModel.findOne({ ownerId }).select("revision updatedAt").lean();
  if (existing) {
    return {
      revision: existing.revision,
      updatedAt: existing.updatedAt instanceof Date ? existing.updatedAt.toISOString() : new Date(existing.updatedAt).toISOString()
    };
  }
  const created = await ensureWorkspace(ownerId, nowMs);
  return {
    revision: created.revision,
    updatedAt: created.updatedAt instanceof Date ? created.updatedAt.toISOString() : new Date(created.updatedAt).toISOString()
  };
}
function assertCommandShape(command) {
  if (!WORKSPACE_COMMAND_TYPES.includes(command.type)) return null;
  const payload = command.payload === void 0 ? {} : command.payload;
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
  return { type: command.type, payload };
}
async function applyWorkspaceCommandRequest(ownerId, input, nowMs = Date.now()) {
  const requestId = input.requestId.trim();
  if (!requestId || requestId.length > 128) {
    return { kind: "rejected", status: 400, code: "INVALID_REQUEST_ID", message: "A valid requestId is required." };
  }
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0) {
    return { kind: "rejected", status: 400, code: "INVALID_REVISION", message: "A valid expectedRevision is required." };
  }
  const command = assertCommandShape(input.command);
  if (!command) {
    return { kind: "rejected", status: 400, code: "UNKNOWN_COMMAND", message: "Unknown or malformed workspace command." };
  }
  const todayKey = getLocalDateKey(new Date(nowMs));
  await ensureWorkspace(ownerId, nowMs);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const doc = await readWorkspace(ownerId);
    if (!doc) throw new Error("Workspace not found after initialization.");
    const replay2 = findReceipt(doc, requestId);
    if (replay2) {
      return {
        kind: "ok",
        replayed: true,
        changed: false,
        snapshot: toSnapshot(doc, todayKey),
        result: replay2.result,
        toasts: replay2.toasts
      };
    }
    if (doc.revision !== input.expectedRevision) {
      return { kind: "conflict", snapshot: toSnapshot(doc, todayKey) };
    }
    const ctx = createCommandContext(requestId, { todayKey, nowMs });
    const outcome = applyWorkspaceCommand(doc.state, command, ctx);
    if (outcome.rejected) {
      return {
        kind: "rejected",
        status: outcome.rejected.status,
        code: outcome.rejected.code,
        message: outcome.rejected.message
      };
    }
    const nextRevision = outcome.changed ? doc.revision + 1 : doc.revision;
    const nowDate = new Date(nowMs);
    const receipt = {
      requestId,
      commandType: command.type,
      revision: nextRevision,
      result: outcome.result ?? null,
      toasts: outcome.toasts,
      createdAt: nowDate
    };
    const update = {
      $push: { receipts: { $each: [receipt], $slice: -WORKSPACE_RECEIPT_LIMIT } }
    };
    if (outcome.changed) {
      update.$set = {
        state: outcome.state,
        revision: nextRevision,
        updatedAt: nowDate
      };
    }
    const updated = await WorkspaceModel.findOneAndUpdate(
      {
        ownerId,
        revision: doc.revision,
        "receipts.requestId": { $ne: requestId }
      },
      update,
      { new: true, lean: true }
    );
    if (updated) {
      return {
        kind: "ok",
        replayed: false,
        changed: outcome.changed,
        snapshot: toSnapshot(updated, todayKey),
        result: outcome.result ?? null,
        toasts: outcome.toasts
      };
    }
  }
  const latest = await readWorkspace(ownerId);
  if (!latest) throw new Error("Workspace not found after update race.");
  const replay = findReceipt(latest, requestId);
  if (replay) {
    return {
      kind: "ok",
      replayed: true,
      changed: false,
      snapshot: toSnapshot(latest, todayKey),
      result: replay.result,
      toasts: replay.toasts
    };
  }
  return { kind: "conflict", snapshot: toSnapshot(latest, todayKey) };
}
async function reconcileWorkspaceRequest(ownerId, input, nowMs = Date.now()) {
  const requestId = input.requestId.trim();
  if (!requestId || requestId.length > 128) {
    return { kind: "rejected", status: 400, code: "INVALID_REQUEST_ID", message: "A valid requestId is required." };
  }
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0) {
    return { kind: "rejected", status: 400, code: "INVALID_REVISION", message: "A valid expectedRevision is required." };
  }
  const todayKey = getLocalDateKey(new Date(nowMs));
  await ensureWorkspace(ownerId, nowMs);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const doc = await readWorkspace(ownerId);
    if (!doc) throw new Error("Workspace not found after initialization.");
    const replay = findReceipt(doc, requestId);
    if (replay) {
      return {
        kind: "ok",
        replayed: true,
        changed: false,
        snapshot: toSnapshot(doc, todayKey),
        result: replay.result,
        toasts: replay.toasts
      };
    }
    if (doc.revision !== input.expectedRevision) {
      return { kind: "conflict", snapshot: toSnapshot(doc, todayKey) };
    }
    const sync = reconcileAllRewards(doc.state, todayKey, nowMs);
    const { toasts } = buildRewardSyncToasts(sync, sync.state, {
      announceBlockedCap: Boolean(input.announceBlockedCap)
    });
    const result = {
      changed: sync.changed,
      profileXpDelta: sync.profileXpDelta,
      gardenXpDelta: sync.gardenXpDelta,
      coinsAwarded: sync.coinsAwarded,
      coinClaimsCount: sync.coinClaimsCount,
      blockedByCap: sync.blockedByCap,
      newlyUnlockedAchievements: sync.newlyUnlockedAchievements,
      newlyDiscoveredGardenSpecies: sync.newlyDiscoveredGardenSpecies,
      newlyMaturedGardenSpecies: sync.newlyMaturedGardenSpecies,
      newlyUnlockedGardenAchievements: sync.newlyUnlockedGardenAchievements
    };
    const nextRevision = sync.changed ? doc.revision + 1 : doc.revision;
    const nowDate = new Date(nowMs);
    const receipt = {
      requestId,
      commandType: "workspace/reconcile",
      revision: nextRevision,
      result,
      toasts,
      createdAt: nowDate
    };
    const update = {
      $push: { receipts: { $each: [receipt], $slice: -WORKSPACE_RECEIPT_LIMIT } }
    };
    if (sync.changed) {
      update.$set = {
        state: sync.state,
        revision: nextRevision,
        updatedAt: nowDate
      };
    }
    const updated = await WorkspaceModel.findOneAndUpdate(
      {
        ownerId,
        revision: doc.revision,
        "receipts.requestId": { $ne: requestId }
      },
      update,
      { new: true, lean: true }
    );
    if (updated) {
      return {
        kind: "ok",
        replayed: false,
        changed: sync.changed,
        snapshot: toSnapshot(updated, todayKey),
        result,
        toasts
      };
    }
  }
  const latest = await readWorkspace(ownerId);
  if (!latest) throw new Error("Workspace not found after reconcile race.");
  return { kind: "conflict", snapshot: toSnapshot(latest, todayKey) };
}
async function importWorkspaceRequest(ownerId, input, nowMs = Date.now()) {
  const requestId = input.requestId.trim();
  if (!requestId || requestId.length > 128) {
    return { kind: "rejected", status: 400, code: "INVALID_REQUEST_ID", message: "A valid requestId is required." };
  }
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0) {
    return { kind: "rejected", status: 400, code: "INVALID_REVISION", message: "A valid expectedRevision is required." };
  }
  if (typeof input.jsonText !== "string" || !input.jsonText.trim()) {
    return { kind: "rejected", status: 400, code: "INVALID_IMPORT", message: "Backup JSON text is required." };
  }
  const todayKey = getLocalDateKey(new Date(nowMs));
  await ensureWorkspace(ownerId, nowMs);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const doc = await readWorkspace(ownerId);
    if (!doc) throw new Error("Workspace not found after initialization.");
    const replay = findReceipt(doc, requestId);
    if (replay) {
      return {
        kind: "ok",
        replayed: true,
        changed: false,
        snapshot: toSnapshot(doc, todayKey),
        result: replay.result,
        toasts: replay.toasts
      };
    }
    if (doc.revision !== input.expectedRevision) {
      return { kind: "conflict", snapshot: toSnapshot(doc, todayKey) };
    }
    let parsed;
    try {
      parsed = JSON.parse(input.jsonText);
    } catch (error) {
      return {
        kind: "rejected",
        status: 400,
        code: "INVALID_IMPORT",
        message: `Invalid JSON syntax: ${error instanceof Error ? error.message : "Unable to parse file."}`
      };
    }
    const validation = migrateAndSanitizeState(parsed, void 0, {
      migrationDate: todayKey,
      nowIso: new Date(nowMs).toISOString()
    });
    if (!validation.ok || !validation.state) {
      return {
        kind: "rejected",
        status: 422,
        code: "IMPORT_VALIDATION_FAILED",
        message: validation.errors[0] ?? "Backup validation failed."
      };
    }
    const futureClaimDate = findFutureDatedRewardClaim(validation.state, todayKey);
    if (futureClaimDate) {
      return {
        kind: "rejected",
        status: 422,
        code: "FUTURE_DATE_REWARD",
        message: `Backup contains future-dated reward data (${futureClaimDate} is after server date ${todayKey}).`
      };
    }
    const sync = reconcileAllRewards(validation.state, todayKey, nowMs);
    const { toasts } = buildRewardSyncToasts(sync, sync.state);
    const result = {
      ok: true,
      errors: validation.errors,
      warnings: validation.warnings,
      stats: validation.stats,
      rewardSync: {
        changed: sync.changed,
        profileXpDelta: sync.profileXpDelta,
        gardenXpDelta: sync.gardenXpDelta,
        coinsAwarded: sync.coinsAwarded
      }
    };
    const nextRevision = doc.revision + 1;
    const nowDate = new Date(nowMs);
    const receipt = {
      requestId,
      commandType: "workspace/import",
      revision: nextRevision,
      result,
      toasts,
      createdAt: nowDate
    };
    const updated = await WorkspaceModel.findOneAndUpdate(
      {
        ownerId,
        revision: doc.revision,
        "receipts.requestId": { $ne: requestId }
      },
      {
        $set: {
          state: sync.state,
          revision: nextRevision,
          updatedAt: nowDate
        },
        $push: { receipts: { $each: [receipt], $slice: -WORKSPACE_RECEIPT_LIMIT } }
      },
      { new: true, lean: true }
    );
    if (updated) {
      return {
        kind: "ok",
        replayed: false,
        changed: true,
        snapshot: toSnapshot(updated, todayKey),
        result,
        toasts
      };
    }
  }
  const latest = await readWorkspace(ownerId);
  if (!latest) throw new Error("Workspace not found after import race.");
  return { kind: "conflict", snapshot: toSnapshot(latest, todayKey) };
}
async function putWorkspaceSnapshot(ownerId, input, nowMs = Date.now()) {
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0) {
    return { kind: "rejected", status: 400, code: "INVALID_REVISION", message: "A valid expectedRevision is required." };
  }
  if (typeof input.state !== "object" || input.state === null || Array.isArray(input.state)) {
    return { kind: "rejected", status: 400, code: "INVALID_STATE", message: "A workspace state object is required." };
  }
  const todayKey = getLocalDateKey(new Date(nowMs));
  await ensureWorkspace(ownerId, nowMs);
  const validation = migrateAndSanitizeState(input.state, void 0, {
    migrationDate: todayKey,
    nowIso: new Date(nowMs).toISOString()
  });
  if (!validation.ok || !validation.state) {
    return {
      kind: "rejected",
      status: 422,
      code: "INVALID_STATE",
      message: validation.errors[0] ?? "Workspace state validation failed."
    };
  }
  const futureClaimDate = findFutureDatedRewardClaim(validation.state, todayKey);
  if (futureClaimDate) {
    return {
      kind: "rejected",
      status: 422,
      code: "FUTURE_DATE_REWARD",
      message: `Workspace contains future-dated reward data (${futureClaimDate} is after server date ${todayKey}).`
    };
  }
  const sync = reconcileAllRewards(validation.state, todayKey, nowMs);
  const { toasts } = buildRewardSyncToasts(sync, sync.state);
  const nowDate = new Date(nowMs);
  const nextRevision = input.expectedRevision + 1;
  const updated = await WorkspaceModel.findOneAndUpdate(
    { ownerId, revision: input.expectedRevision },
    {
      $set: {
        state: sync.state,
        revision: nextRevision,
        updatedAt: nowDate
      }
    },
    { new: true, lean: true }
  );
  if (!updated) {
    const latest = await ensureWorkspace(ownerId, nowMs);
    return { kind: "conflict", snapshot: toSnapshot(latest, todayKey) };
  }
  return {
    kind: "ok",
    replayed: false,
    changed: true,
    snapshot: toSnapshot(updated, todayKey),
    result: { ok: true },
    toasts
  };
}

// server/src/routes/workspace.ts
var requestIdSchema = z2.string().trim().min(1).max(128);
var expectedRevisionSchema = z2.number().int().min(0);
var commandBodySchema = z2.object({
  requestId: requestIdSchema,
  expectedRevision: expectedRevisionSchema,
  command: z2.object({
    type: z2.string().trim().min(1).max(80),
    payload: z2.unknown().optional()
  })
});
var reconcileBodySchema = z2.object({
  requestId: requestIdSchema,
  expectedRevision: expectedRevisionSchema,
  announceBlockedCap: z2.boolean().optional()
});
var resetBodySchema = z2.object({
  requestId: requestIdSchema,
  expectedRevision: expectedRevisionSchema
});
var importBodySchema = z2.object({
  requestId: requestIdSchema,
  expectedRevision: expectedRevisionSchema,
  jsonText: z2.string().min(1).max(2e6)
});
var putBodySchema = z2.object({
  expectedRevision: expectedRevisionSchema,
  state: z2.record(z2.string(), z2.unknown())
});
function sendValidationError2(res, error) {
  res.status(400).json({
    error: "Invalid request body.",
    details: error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message
    }))
  });
}
function sendMutationResult(res, result) {
  if (result.kind === "rejected") {
    res.status(result.status).json({ error: result.message, code: result.code });
    return;
  }
  if (result.kind === "conflict") {
    res.status(409).json({
      code: "WORKSPACE_CONFLICT",
      error: "Workspace revision conflict. Reload the latest workspace state.",
      revision: result.snapshot.revision,
      state: result.snapshot.state,
      todayKey: result.snapshot.todayKey,
      updatedAt: result.snapshot.updatedAt
    });
    return;
  }
  res.json({
    revision: result.snapshot.revision,
    state: result.snapshot.state,
    todayKey: result.snapshot.todayKey,
    updatedAt: result.snapshot.updatedAt,
    result: result.result,
    toasts: result.toasts,
    replayed: result.replayed,
    changed: result.changed
  });
}
function createWorkspaceRouter(config) {
  const router = Router2();
  const requireAuth = createRequireAuth(config);
  router.use(requireAuth);
  router.get("/", async (req, res) => {
    const ownerId = req.auth.owner.id;
    const snapshot = await getWorkspaceSnapshot(ownerId);
    res.json(snapshot);
  });
  router.get("/revision", async (req, res) => {
    const ownerId = req.auth.owner.id;
    const revision = await getWorkspaceRevision(ownerId);
    res.set("Cache-Control", "no-store").json(revision);
  });
  router.post("/commands", requireCsrf, async (req, res) => {
    const parsed = commandBodySchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError2(res, parsed.error);
      return;
    }
    const result = await applyWorkspaceCommandRequest(req.auth.owner.id, parsed.data);
    sendMutationResult(res, result);
  });
  router.post("/reconcile", requireCsrf, async (req, res) => {
    const parsed = reconcileBodySchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError2(res, parsed.error);
      return;
    }
    const result = await reconcileWorkspaceRequest(req.auth.owner.id, parsed.data);
    sendMutationResult(res, result);
  });
  router.post("/reset", requireCsrf, async (req, res) => {
    const parsed = resetBodySchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError2(res, parsed.error);
      return;
    }
    const result = await applyWorkspaceCommandRequest(req.auth.owner.id, {
      requestId: parsed.data.requestId,
      expectedRevision: parsed.data.expectedRevision,
      command: { type: "workspace/reset-clean", payload: {} }
    });
    sendMutationResult(res, result);
  });
  router.post("/import", requireCsrf, async (req, res) => {
    const parsed = importBodySchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError2(res, parsed.error);
      return;
    }
    const result = await importWorkspaceRequest(req.auth.owner.id, parsed.data);
    sendMutationResult(res, result);
  });
  router.put("/", requireCsrf, async (req, res) => {
    const parsed = putBodySchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError2(res, parsed.error);
      return;
    }
    const result = await putWorkspaceSnapshot(req.auth.owner.id, parsed.data);
    sendMutationResult(res, result);
  });
  return router;
}

// server/src/app.ts
function normalizedOriginSet(origins) {
  const result = /* @__PURE__ */ new Set();
  for (const origin of origins) {
    try {
      result.add(new URL(origin).origin);
    } catch {
    }
  }
  return result;
}
function createApp(config) {
  const app = express();
  const allowedOrigins = normalizedOriginSet(config.allowedOrigins);
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, false);
          return;
        }
        try {
          callback(null, allowedOrigins.has(new URL(origin).origin));
        } catch {
          callback(null, false);
        }
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token"],
      maxAge: 600
    })
  );
  app.use(createOriginGuard(config.allowedOrigins));
  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));
  app.use(
    "/api/workspace/revision",
    rateLimit2({
      windowMs: config.apiRateLimitWindowMs,
      limit: Math.max(config.apiRateLimitMax * 6, 3e3),
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json({ error: "Too many requests. Please try again later." });
      }
    })
  );
  app.use(
    "/api",
    rateLimit2({
      windowMs: config.apiRateLimitWindowMs,
      limit: config.apiRateLimitMax,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      skip: (req) => req.originalUrl.split("?")[0] === "/api/workspace/revision",
      handler: (_req, res) => {
        res.status(429).json({ error: "Too many requests. Please try again later." });
      }
    })
  );
  app.get("/api/health", (_req, res) => {
    const connected = mongoose4.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({
      status: connected ? "ok" : "degraded",
      database: connected ? "connected" : "disconnected"
    });
  });
  app.use("/api/auth", createAuthRouter(config));
  app.use("/api/workspace", createWorkspaceRouter(config));
  app.use(notFoundHandler);
  app.use(createErrorHandler(config));
  return app;
}

// server/src/config.ts
import { z as z3 } from "zod";
var envSchema = z3.object({
  NODE_ENV: z3.enum(["development", "production", "test"]).default("development"),
  PORT: z3.coerce.number().int().min(1).max(65535).default(4e3),
  MONGODB_URI: z3.string().trim().min(1, "MONGODB_URI is required."),
  MONGODB_DB_NAME: z3.string().trim().min(1).max(64).optional(),
  OWNER_SETUP_SECRET: z3.string().min(16, "OWNER_SETUP_SECRET must be at least 16 characters (32+ recommended).").max(512),
  SESSION_TTL_HOURS: z3.coerce.number().min(1).max(720).default(168),
  COOKIE_SECURE: z3.enum(["true", "false"]).optional(),
  CORS_ORIGINS: z3.string().default("http://localhost:3000"),
  TRUST_PROXY: z3.string().optional(),
  AUTH_RATE_LIMIT_WINDOW_MINUTES: z3.coerce.number().min(1).max(1440).default(15),
  AUTH_RATE_LIMIT_MAX: z3.coerce.number().int().min(1).max(1e4).default(10),
  API_RATE_LIMIT_WINDOW_MINUTES: z3.coerce.number().min(1).max(1440).default(15),
  API_RATE_LIMIT_MAX: z3.coerce.number().int().min(1).max(1e5).default(600)
});
function normalizeOrigin2(origin) {
  const trimmed = origin.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("unsupported protocol");
    }
    return parsed.origin;
  } catch {
    throw new Error(`Invalid origin in CORS_ORIGINS: ${origin}`);
  }
}
function parseAllowedOrigins(raw) {
  const origins = raw.split(",").map(normalizeOrigin2).filter(Boolean);
  const unique = Array.from(new Set(origins));
  if (unique.length === 0) {
    throw new Error("CORS_ORIGINS must include at least one valid http(s) origin.");
  }
  if (unique.includes("*")) {
    throw new Error("CORS_ORIGINS cannot be a wildcard when credentials are enabled.");
  }
  return unique;
}
function parseTrustProxy(raw) {
  if (raw === void 0 || raw.trim() === "" || raw === "false" || raw === "0") return false;
  if (raw === "true") {
    throw new Error("TRUST_PROXY must be false or a positive integer hop count (e.g. 1).");
  }
  const asNumber = Number(raw);
  if (Number.isInteger(asNumber) && asNumber > 0) return asNumber;
  throw new Error("TRUST_PROXY must be false or a positive integer hop count (e.g. 1).");
}
function loadConfig(env = process.env) {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`).join("; ");
    throw new Error(`Invalid server environment configuration: ${details}`);
  }
  const value = parsed.data;
  if (value.OWNER_SETUP_SECRET.startsWith("replace-with-")) {
    throw new Error("OWNER_SETUP_SECRET must be changed from the placeholder value.");
  }
  const allowedOrigins = parseAllowedOrigins(value.CORS_ORIGINS);
  const cookieSecure = value.COOKIE_SECURE !== void 0 ? value.COOKIE_SECURE === "true" : value.NODE_ENV === "production";
  return {
    nodeEnv: value.NODE_ENV,
    port: value.PORT,
    mongodbUri: value.MONGODB_URI,
    mongodbDbName: value.MONGODB_DB_NAME,
    ownerSetupSecret: value.OWNER_SETUP_SECRET,
    sessionTtlMs: Math.round(value.SESSION_TTL_HOURS * 60 * 60 * 1e3),
    cookieSecure,
    allowedOrigins,
    trustProxy: parseTrustProxy(value.TRUST_PROXY),
    authRateLimitWindowMs: Math.round(value.AUTH_RATE_LIMIT_WINDOW_MINUTES * 60 * 1e3),
    authRateLimitMax: value.AUTH_RATE_LIMIT_MAX,
    apiRateLimitWindowMs: Math.round(value.API_RATE_LIMIT_WINDOW_MINUTES * 60 * 1e3),
    apiRateLimitMax: value.API_RATE_LIMIT_MAX
  };
}

// server/src/db.ts
import mongoose5 from "mongoose";
var connectPromise = null;
async function ensureIndexes() {
  await Promise.all([OwnerModel.init(), SessionModel.init(), WorkspaceModel.init()]);
}
async function connectDatabase(uri, dbName) {
  if (mongoose5.connection.readyState === 0) {
    connectPromise = null;
  }
  if (mongoose5.connection.readyState === 1) {
    await ensureIndexes();
    return mongoose5.connection;
  }
  if (!connectPromise) {
    connectPromise = (async () => {
      await mongoose5.connect(uri, {
        ...dbName ? { dbName } : {},
        serverSelectionTimeoutMS: 1e4,
        autoIndex: true
      });
      await ensureIndexes();
      return mongoose5.connection;
    })().catch((error) => {
      connectPromise = null;
      throw error;
    });
  }
  return connectPromise;
}

// server/src/vercelHandler.ts
var runtimePromise = null;
function getRuntime() {
  if (!runtimePromise) {
    runtimePromise = Promise.resolve().then(() => {
      const config = loadConfig(process.env);
      return { config, app: createApp(config) };
    }).catch((error) => {
      runtimePromise = null;
      throw error;
    });
  }
  return runtimePromise;
}
function normalizeRequestUrl(req) {
  const raw = req.url ?? "/";
  try {
    const url = new URL(raw, "http://localhost");
    let changed = false;
    if ((url.pathname === "/api" || url.pathname === "/api/index") && url.searchParams.has("path")) {
      const pathParam = (url.searchParams.get("path") ?? "").replace(/^\/+/, "");
      url.searchParams.delete("path");
      url.pathname = pathParam ? `/api/${pathParam}` : "/api";
      changed = true;
    } else if (url.pathname === "/api/index") {
      url.pathname = "/api";
      changed = true;
    }
    if (changed) {
      req.url = `${url.pathname}${url.search}`;
    }
  } catch {
  }
}
async function handler(req, res) {
  try {
    const { config, app } = await getRuntime();
    await connectDatabase(config.mongodbUri, config.mongodbDbName);
    normalizeRequestUrl(req);
    app(
      req,
      res
    );
  } catch (error) {
    console.error(
      "[api] Request initialization failed:",
      error instanceof Error ? error.message : error
    );
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Server initialization failed." }));
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}
export {
  handler as default
};
