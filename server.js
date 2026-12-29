var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/types/queue.ts
var DEFAULT_OVERLAY_COLORS;
var init_queue = __esm({
  "src/types/queue.ts"() {
    DEFAULT_OVERLAY_COLORS = {
      bg_primary: "#0c0c0e",
      header_bg: "#141418",
      card_bg: "#18181d",
      card_border: "#27272a",
      text_primary: "#f4f4f5",
      text_secondary: "#a1a1aa",
      accent_color: "#3b82f6",
      queue_number_color: "#ffffff",
      vip_badge_color: "#a855f7",
      vvip_badge_color: "#eab308",
      live_indicator_color: "#ef4444"
    };
  }
});

// src/server/db.ts
var db_exports = {};
__export(db_exports, {
  db: () => db,
  generateSecureOverlayToken: () => generateSecureOverlayToken
});
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
function generateSecureOverlayToken() {
  return "1v1_" + crypto.randomBytes(12).toString("hex");
}
function generateRandomKey(prefix = "sb_", bytes = 8) {
  return prefix + crypto.randomBytes(bytes).toString("hex");
}
function getDefaultInitialData() {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  return {
    users: [],
    overlay_tokens: [],
    settings: {},
    players: [],
    queue: [],
    donations: [],
    webhook_events: [],
    activity_logs: [],
    sessions: {},
    platform_promotion: {
      id: "promo_default",
      enabled: false,
      title: "STREAMER PRO OVERLAY 1V1",
      description: "Ingin overlay live antrian interaktif seperti ini di stream kamu? Bikin akun gratis sekarang!",
      link_url: "https://antrian-streamer.app",
      position: "overlay_bottom",
      created_at: now,
      updated_at: now
    }
  };
}
var ORIGINAL_DATA_DIR, ORIGINAL_DB_FILE, DATA_DIR, DB_FILE, Database, db;
var init_db = __esm({
  "src/server/db.ts"() {
    init_queue();
    ORIGINAL_DATA_DIR = path.resolve(process.cwd(), "data");
    ORIGINAL_DB_FILE = path.resolve(ORIGINAL_DATA_DIR, "db.json");
    DATA_DIR = process.env.VERCEL ? path.resolve("/tmp", "data") : ORIGINAL_DATA_DIR;
    DB_FILE = path.resolve(DATA_DIR, "db.json");
    Database = class {
      constructor() {
        this.data = this.loadData();
      }
      loadData() {
        try {
          if (!fs.existsSync(DATA_DIR)) {
            fs.mkdirSync(DATA_DIR, { recursive: true });
          }
          if (!fs.existsSync(DB_FILE) && fs.existsSync(ORIGINAL_DB_FILE)) {
            try {
              fs.copyFileSync(ORIGINAL_DB_FILE, DB_FILE);
            } catch (e) {
              console.warn("Failed to copy original db.json to Vercel /tmp/data:", e);
            }
          }
          let sourceFile = DB_FILE;
          if (!fs.existsSync(sourceFile) && fs.existsSync(ORIGINAL_DB_FILE)) {
            sourceFile = ORIGINAL_DB_FILE;
          }
          if (fs.existsSync(sourceFile)) {
            const raw = JSON.parse(fs.readFileSync(sourceFile, "utf-8"));
            if (Array.isArray(raw.users)) {
              raw.users = raw.users.filter((u) => u.id !== "usr_demo");
            } else {
              raw.users = [];
            }
            if (Array.isArray(raw.overlay_tokens)) {
              raw.overlay_tokens = raw.overlay_tokens.filter((t) => t.user_id !== "usr_demo");
            } else {
              raw.overlay_tokens = [];
            }
            if (raw.settings && raw.settings["usr_demo"]) {
              delete raw.settings["usr_demo"];
            }
            if (Array.isArray(raw.players)) {
              raw.players = raw.players.filter((p) => p.user_id !== "usr_demo");
            }
            if (Array.isArray(raw.queue)) {
              raw.queue = raw.queue.filter((q) => q.user_id !== "usr_demo");
            }
            if (Array.isArray(raw.donations)) {
              raw.donations = raw.donations.filter((d) => d.user_id !== "usr_demo");
            }
            if (!raw.sessions) raw.sessions = {};
            if (!raw.platform_promotion) {
              raw.platform_promotion = {
                id: "promo_default",
                enabled: false,
                title: "STREAMER PRO OVERLAY 1V1",
                description: "Ingin overlay live antrian interaktif seperti ini di stream kamu? Bikin akun gratis sekarang!",
                link_url: "https://antrian-streamer.app",
                position: "overlay_bottom",
                created_at: (/* @__PURE__ */ new Date()).toISOString(),
                updated_at: (/* @__PURE__ */ new Date()).toISOString()
              };
            }
            return raw;
          }
        } catch (e) {
          console.error("Failed to load db.json, initializing clean production default", e);
        }
        const defaultData = getDefaultInitialData();
        this.saveData(defaultData);
        return defaultData;
      }
      saveData(dataToSave = this.data) {
        try {
          if (!fs.existsSync(DATA_DIR)) {
            fs.mkdirSync(DATA_DIR, { recursive: true });
          }
          fs.writeFileSync(DB_FILE, JSON.stringify(dataToSave, null, 2), "utf-8");
        } catch (err) {
          console.error("Error saving db.json", err);
        }
      }
      /* ==========================================================================
         USER & AUTH MANAGEMENT
         ========================================================================== */
      getAllUsers() {
        return this.data.users;
      }
      getUser(userId) {
        let user = this.data.users.find((u) => u.id === userId);
        if (!user) {
          this.data = this.loadData();
          user = this.data.users.find((u) => u.id === userId);
        }
        return user || null;
      }
      getUserByEmail(email) {
        const cleanEmail = email.toLowerCase().trim();
        return this.data.users.find((u) => u.email.toLowerCase() === cleanEmail) || null;
      }
      getUserByAuthId(authUserId) {
        if (!authUserId) return null;
        return this.data.users.find((u) => u.auth_user_id === authUserId) || null;
      }
      findOrCreateSupabaseUser(params) {
        const cleanEmail = params.email.toLowerCase().trim();
        let existing = this.getUserByAuthId(params.auth_user_id) || this.getUserByEmail(cleanEmail);
        const now = (/* @__PURE__ */ new Date()).toISOString();
        if (existing) {
          if (!existing.auth_user_id) {
            existing.auth_user_id = params.auth_user_id;
          }
          if (params.name) existing.name = params.name;
          if (params.avatar_url) existing.avatar_url = params.avatar_url;
          existing.updated_at = now;
          this.ensureUserSettings(existing.id);
          this.saveData();
          const sessionToken2 = this.createSession(existing.id);
          return { user: existing, token: sessionToken2, isNew: false };
        }
        const role = this.data.users.length === 0 ? "admin" : "streamer";
        const newUserId = params.auth_user_id;
        const newUser = {
          id: newUserId,
          auth_user_id: params.auth_user_id,
          email: cleanEmail,
          name: params.name || cleanEmail.split("@")[0],
          avatar_url: params.avatar_url || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(cleanEmail)}`,
          role,
          created_at: now,
          updated_at: now
        };
        this.data.users.push(newUser);
        const streamerToken = generateSecureOverlayToken();
        const webhookKey = generateRandomKey("sb_wh_", 6);
        const webhookSecret = generateRandomKey("sb_sec_", 10);
        this.data.overlay_tokens.push({
          id: "tok_" + crypto.randomBytes(6).toString("hex"),
          user_id: newUserId,
          token: streamerToken,
          created_at: now
        });
        this.data.settings[newUserId] = {
          id: "settings_" + newUserId,
          user_id: newUserId,
          streamer_token: streamerToken,
          webhook_key: webhookKey,
          webhook_secret: webhookSecret,
          title: "ANTRIAN BY1",
          theme: "obsidian",
          font_size: "medium",
          max_visible_players: 5,
          animation: "smooth",
          opacity: 96,
          card_size: "normal",
          spacing: 8,
          sociabuzz_url: `https://sociabuzz.com/${cleanEmail.split("@")[0]}`,
          min_donation: 1e4,
          vip_min_donation: 25e3,
          vvip_min_donation: 5e4,
          max_queue_limit: 50,
          sound_alert: true,
          allow_free_queue: false,
          live_badge_text: "LIVE",
          hide_playing_in_overlay: false,
          dashboard_ui_theme: "dark",
          panel_width: 440,
          show_id: true,
          show_vip_badge: true,
          show_live_badge: true,
          border_radius: 22,
          enable_animation: true,
          animation_speed: "normal",
          allow_promotion: false,
          custom_colors: { ...DEFAULT_OVERLAY_COLORS },
          created_at: now,
          updated_at: now
        };
        this.logActivity(newUserId, `Akun streamer baru terdaftar via Supabase Auth (${cleanEmail})`, "edit");
        this.saveData();
        const sessionToken = this.createSession(newUserId);
        return { user: newUser, token: sessionToken, isNew: true };
      }
      findOrCreateGoogleUser(params) {
        return this.findOrCreateSupabaseUser({
          auth_user_id: "legacy_" + crypto.createHash("md5").update(params.email).digest("hex"),
          email: params.email,
          name: params.name,
          avatar_url: params.avatar_url
        });
      }
      createSession(userId) {
        const sessionToken = "sess_" + crypto.randomBytes(24).toString("base64url");
        const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1e3;
        this.data.sessions[sessionToken] = { user_id: userId, expires_at: expiresAt };
        this.saveData();
        return sessionToken;
      }
      getUserBySession(sessionToken) {
        if (!sessionToken) return null;
        let session = this.data.sessions[sessionToken];
        if (!session) {
          this.data = this.loadData();
          session = this.data.sessions[sessionToken];
        }
        if (!session) return null;
        if (session.expires_at < Date.now()) {
          delete this.data.sessions[sessionToken];
          this.saveData();
          return null;
        }
        return this.getUser(session.user_id);
      }
      destroySession(sessionToken) {
        if (this.data.sessions[sessionToken]) {
          delete this.data.sessions[sessionToken];
          this.saveData();
        }
      }
      /* ==========================================================================
         TOKEN & ROUTING LOOKUP
         ========================================================================== */
      getUserIdByOverlayToken(token) {
        if (!token) return null;
        const activeToken = this.data.overlay_tokens.find(
          (t) => t.token === token && !t.revoked_at
        );
        if (activeToken) return activeToken.user_id;
        for (const [userId, settings] of Object.entries(this.data.settings)) {
          if (settings.streamer_token === token) {
            const isRevoked = this.data.overlay_tokens.some(
              (t) => t.token === token && t.revoked_at
            );
            if (!isRevoked) return userId;
          }
        }
        return null;
      }
      getUserIdByWebhookKey(keyOrToken) {
        if (!keyOrToken) return null;
        for (const [userId, settings] of Object.entries(this.data.settings)) {
          if (settings.webhook_key === keyOrToken || settings.streamer_token === keyOrToken || settings.webhook_secret === keyOrToken) {
            return userId;
          }
        }
        return null;
      }
      regenerateStreamerToken(userId) {
        const newToken = generateSecureOverlayToken();
        const now = (/* @__PURE__ */ new Date()).toISOString();
        this.data.overlay_tokens.forEach((t) => {
          if (t.user_id === userId && !t.revoked_at) {
            t.revoked_at = now;
          }
        });
        this.data.overlay_tokens.push({
          id: "tok_" + crypto.randomBytes(6).toString("hex"),
          user_id: userId,
          token: newToken,
          created_at: now
        });
        this.ensureUserSettings(userId);
        this.data.settings[userId].streamer_token = newToken;
        this.data.settings[userId].updated_at = now;
        this.saveData();
        this.logActivity(userId, `Link OBS Overlay digenerate ulang (Token lama ${newToken.slice(0, 8)}... dicabut)`, "edit");
        return newToken;
      }
      /* ==========================================================================
         PLATFORM PROMOTIONS & ADMIN ANALYTICS
         ========================================================================== */
      getPlatformAnalytics() {
        const totalStreamers = this.data.users.length;
        const activeStreamers = new Set(this.data.queue.map((q) => q.user_id)).size;
        const totalPlayers = this.data.players.length;
        const totalDonationsCount = this.data.donations.length;
        const totalDonationsAmount = this.data.donations.reduce((sum, d) => sum + (d.amount || 0), 0);
        const totalWebhookEvents = this.data.webhook_events.length;
        return {
          total_streamers: totalStreamers,
          active_streamers: activeStreamers,
          total_queue_players: totalPlayers,
          total_donations_count: totalDonationsCount,
          total_donations_amount: totalDonationsAmount,
          total_webhook_events: totalWebhookEvents
        };
      }
      getPlatformPromotion() {
        return this.data.platform_promotion || {
          id: "promo_default",
          enabled: false,
          title: "STREAMER PRO OVERLAY 1V1",
          description: "Ingin overlay live antrian interaktif seperti ini di stream kamu? Bikin akun gratis sekarang!",
          link_url: "https://antrian-streamer.app",
          position: "overlay_bottom",
          created_at: (/* @__PURE__ */ new Date()).toISOString(),
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        };
      }
      updatePlatformPromotion(promo) {
        const current = this.getPlatformPromotion();
        const updated = {
          ...current,
          ...promo,
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        };
        this.data.platform_promotion = updated;
        this.saveData();
        return updated;
      }
      /* ==========================================================================
         SETTINGS MANAGEMENT (PER USER)
         ========================================================================== */
      ensureUserSettings(userId) {
        if (!this.data.settings[userId]) {
          const now = (/* @__PURE__ */ new Date()).toISOString();
          const token = generateSecureOverlayToken();
          const webhookKey = generateRandomKey("sb_wh_", 6);
          const webhookSecret = generateRandomKey("sb_sec_", 10);
          this.data.settings[userId] = {
            id: "settings_" + userId,
            user_id: userId,
            streamer_token: token,
            webhook_key: webhookKey,
            webhook_secret: webhookSecret,
            title: "ANTRIAN BY1",
            theme: "obsidian",
            font_size: "medium",
            max_visible_players: 5,
            animation: "smooth",
            opacity: 96,
            card_size: "normal",
            spacing: 8,
            sociabuzz_url: "https://sociabuzz.com",
            min_donation: 1e4,
            vip_min_donation: 25e3,
            vvip_min_donation: 5e4,
            max_queue_limit: 50,
            sound_alert: true,
            allow_free_queue: false,
            live_badge_text: "LIVE",
            hide_playing_in_overlay: false,
            dashboard_ui_theme: "dark",
            panel_width: 440,
            show_id: true,
            show_vip_badge: true,
            show_live_badge: true,
            border_radius: 22,
            enable_animation: true,
            animation_speed: "normal",
            allow_promotion: false,
            custom_colors: { ...DEFAULT_OVERLAY_COLORS },
            created_at: now,
            updated_at: now
          };
          this.data.overlay_tokens.push({
            id: "tok_" + crypto.randomBytes(6).toString("hex"),
            user_id: userId,
            token,
            created_at: now
          });
          this.saveData();
        }
        if (!this.data.settings[userId].streamer_token || this.data.settings[userId].streamer_token.trim() === "" || this.data.settings[userId].streamer_token === "TOKEN") {
          const now = (/* @__PURE__ */ new Date()).toISOString();
          const newToken = generateSecureOverlayToken();
          this.data.settings[userId].streamer_token = newToken;
          const activeTok = this.data.overlay_tokens.find(
            (t) => t.user_id === userId && !t.revoked_at
          );
          if (!activeTok) {
            this.data.overlay_tokens.push({
              id: "tok_" + crypto.randomBytes(6).toString("hex"),
              user_id: userId,
              token: newToken,
              created_at: now
            });
          } else {
            activeTok.token = newToken;
          }
          this.saveData();
        }
        if (!this.data.settings[userId].custom_colors) {
          this.data.settings[userId].custom_colors = { ...DEFAULT_OVERLAY_COLORS };
        }
        return this.data.settings[userId];
      }
      getSettings(userId) {
        const s = this.ensureUserSettings(userId);
        const user = this.getUser(userId);
        return {
          ...s,
          streamer_name: user?.name,
          custom_colors: {
            ...DEFAULT_OVERLAY_COLORS,
            ...s.custom_colors || {}
          }
        };
      }
      updateSettings(userId, updates) {
        this.ensureUserSettings(userId);
        const current = this.data.settings[userId];
        const safeUpdates = { ...updates };
        delete safeUpdates.streamer_token;
        delete safeUpdates.webhook_key;
        delete safeUpdates.webhook_secret;
        delete safeUpdates.id;
        delete safeUpdates.user_id;
        this.data.settings[userId] = {
          ...current,
          ...safeUpdates,
          // Strictly preserve original security credentials
          streamer_token: current.streamer_token,
          webhook_key: current.webhook_key,
          webhook_secret: current.webhook_secret,
          id: current.id,
          user_id: current.user_id,
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        };
        this.saveData();
        return this.data.settings[userId];
      }
      /* ==========================================================================
         ACTIVITY LOGS (PER USER)
         ========================================================================== */
      logActivity(userId, text, type) {
        const newLog = {
          id: "log-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
          user_id: userId,
          text,
          type,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        };
        this.data.activity_logs.unshift(newLog);
        const userLogs = this.data.activity_logs.filter((l) => l.user_id === userId);
        if (userLogs.length > 100) {
          const logsToKeep = userLogs.slice(0, 100);
          const otherLogs = this.data.activity_logs.filter((l) => l.user_id !== userId);
          this.data.activity_logs = [...logsToKeep, ...otherLogs];
        }
        this.saveData();
      }
      getActivityLogs(userId, limit = 20) {
        return this.data.activity_logs.filter((l) => l.user_id === userId).slice(0, limit);
      }
      /* ==========================================================================
         QUEUE & PLAYERS (PER USER)
         ========================================================================== */
      getActiveQueue(userId) {
        const userQueue = this.data.queue.filter((q) => q.user_id === userId);
        const playing = userQueue.filter((q) => q.status === "PLAYING").map((q) => this.hydrateQueueItem(userId, q));
        const queued = userQueue.filter((q) => q.status === "QUEUED").sort((a, b) => a.position - b.position).map((q) => this.hydrateQueueItem(userId, q));
        return [...playing, ...queued];
      }
      getAllQueue(userId) {
        return this.data.queue.filter((q) => q.user_id === userId).map((q) => this.hydrateQueueItem(userId, q));
      }
      hydrateQueueItem(userId, q) {
        const player = this.data.players.find(
          (p) => p.user_id === userId && p.id === q.player_id
        ) || {
          id: q.player_id,
          name: "Unknown",
          game_id: "-",
          membership: "REGULAR",
          status: q.status,
          created_at: q.joined_at,
          updated_at: q.joined_at
        };
        const donation = this.data.donations.find(
          (d) => d.user_id === userId && d.claimed_by_player_id === q.player_id
        );
        return {
          ...q,
          player,
          donation
        };
      }
      reindexQueuePositions(userId) {
        const userQueue = this.data.queue.filter((q) => q.user_id === userId);
        const playing = userQueue.find((q) => q.status === "PLAYING");
        if (playing) {
          playing.position = 1;
        }
        const queuedItems = userQueue.filter((q) => q.status === "QUEUED").sort((a, b) => a.position - b.position);
        let startPos = playing ? 2 : 1;
        for (const item of queuedItems) {
          item.position = startPos++;
        }
      }
      addPlayerToQueue(userId, params) {
        const settings = this.getSettings(userId);
        const activeQueue = this.getActiveQueue(userId);
        if (activeQueue.length >= settings.max_queue_limit) {
          return { success: false, message: "Antrian sudah penuh! Silakan coba lagi nanti." };
        }
        const duplicate = activeQueue.find(
          (item) => item.player.game_id.toLowerCase() === params.game_id.toLowerCase().trim()
        );
        if (duplicate) {
          return {
            success: false,
            message: `ID Game ${params.game_id} sudah ada dalam antrian aktif (Posisi #${duplicate.position})!`
          };
        }
        let membership = params.membership || "REGULAR";
        let matchedDonation;
        if (params.donation_id) {
          const trimmedDonationId = params.donation_id.trim();
          const don = this.data.donations.find(
            (d) => d.user_id === userId && (d.id === trimmedDonationId || d.external_donation_id.toLowerCase() === trimmedDonationId.toLowerCase()) && d.status === "UNCLAIMED"
          );
          if (don) {
            matchedDonation = don;
            if (don.amount >= settings.vvip_min_donation) {
              membership = "VVIP";
            } else if (don.amount >= settings.vip_min_donation) {
              membership = "VIP";
            }
          } else if (!settings.allow_free_queue && !params.membership) {
            return {
              success: false,
              message: "Kode/ID Donasi tidak valid atau sudah pernah digunakan!"
            };
          }
        } else if (!settings.allow_free_queue && !params.membership) {
          return {
            success: false,
            message: "Kode Donasi wajib diisi untuk bergabung antrian."
          };
        }
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const playerId = "p-" + crypto.randomUUID().slice(0, 8);
        const newPlayer = {
          id: playerId,
          user_id: userId,
          name: params.name.trim(),
          game_id: params.game_id.trim(),
          membership,
          status: "QUEUED",
          created_at: now,
          updated_at: now
        };
        this.data.players.push(newPlayer);
        const currentMaxPosition = activeQueue.reduce((max, q) => Math.max(max, q.position), 0);
        const queueId = "q-" + crypto.randomUUID().slice(0, 8);
        const newQueueItem = {
          id: queueId,
          user_id: userId,
          player_id: playerId,
          position: currentMaxPosition + 1,
          status: "QUEUED",
          joined_at: now
        };
        if (membership === "VVIP" || membership === "VIP") {
          const queuedList = this.data.queue.filter(
            (q) => q.user_id === userId && q.status === "QUEUED"
          );
          let insertIndex = queuedList.length;
          for (let i = 0; i < queuedList.length; i++) {
            const qp = this.data.players.find(
              (p) => p.user_id === userId && p.id === queuedList[i].player_id
            );
            if (!qp) continue;
            if (membership === "VVIP") {
              if (qp.membership !== "VVIP") {
                insertIndex = i;
                break;
              }
            } else if (membership === "VIP") {
              if (qp.membership === "REGULAR") {
                insertIndex = i;
                break;
              }
            }
          }
          if (insertIndex < queuedList.length) {
            const targetPos = queuedList[insertIndex].position;
            newQueueItem.position = targetPos;
            for (let i = insertIndex; i < queuedList.length; i++) {
              queuedList[i].position += 1;
            }
          }
        }
        this.data.queue.push(newQueueItem);
        this.reindexQueuePositions(userId);
        if (matchedDonation) {
          matchedDonation.status = "CLAIMED";
          matchedDonation.claimed_by_player_id = playerId;
          matchedDonation.claimed_at = now;
        }
        this.saveData();
        this.logActivity(
          userId,
          `${newPlayer.name} (${newPlayer.game_id}) masuk antrian #${newQueueItem.position} [${membership}]`,
          "join"
        );
        return {
          success: true,
          message: "Berhasil masuk antrian!",
          queueItem: this.hydrateQueueItem(userId, newQueueItem)
        };
      }
      nextMatch(userId) {
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const userQueue = this.data.queue.filter((q) => q.user_id === userId);
        const currentPlayingQueue = userQueue.find((q) => q.status === "PLAYING");
        let donePlayer = null;
        if (currentPlayingQueue) {
          currentPlayingQueue.status = "DONE";
          const p = this.data.players.find(
            (pl) => pl.user_id === userId && pl.id === currentPlayingQueue.player_id
          );
          if (p) {
            p.status = "DONE";
            p.updated_at = now;
            donePlayer = p;
          }
        }
        const queuedItems = userQueue.filter((q) => q.status === "QUEUED").sort((a, b) => a.position - b.position);
        let nextPlayer = null;
        if (queuedItems.length > 0) {
          const nextQueue = queuedItems[0];
          nextQueue.status = "PLAYING";
          nextQueue.position = 1;
          const p = this.data.players.find(
            (pl) => pl.user_id === userId && pl.id === nextQueue.player_id
          );
          if (p) {
            p.status = "PLAYING";
            p.updated_at = now;
            nextPlayer = p;
          }
        }
        this.reindexQueuePositions(userId);
        this.saveData();
        if (donePlayer) {
          this.logActivity(userId, `${donePlayer.name} selesai bermain (DONE)`, "done");
        }
        if (nextPlayer) {
          this.logActivity(userId, `${nextPlayer.name} sekarang bermain (LIVE)`, "play");
        }
        return { currentDone: donePlayer, newPlaying: nextPlayer };
      }
      setPlaying(userId, queueId) {
        const target = this.data.queue.find((q) => q.user_id === userId && q.id === queueId);
        if (!target) return false;
        const currentPlaying = this.data.queue.find(
          (q) => q.user_id === userId && q.status === "PLAYING" && q.id !== queueId
        );
        if (currentPlaying) {
          currentPlaying.status = "DONE";
          const prevPlayer = this.data.players.find(
            (p) => p.user_id === userId && p.id === currentPlaying.player_id
          );
          if (prevPlayer) prevPlayer.status = "DONE";
        }
        target.status = "PLAYING";
        const player = this.data.players.find(
          (p) => p.user_id === userId && p.id === target.player_id
        );
        if (player) {
          player.status = "PLAYING";
          this.logActivity(userId, `${player.name} diset sebagai sedang bermain (LIVE)`, "play");
        }
        this.reindexQueuePositions(userId);
        this.saveData();
        return true;
      }
      setDone(userId, queueId) {
        const target = this.data.queue.find((q) => q.user_id === userId && q.id === queueId);
        if (!target) return false;
        target.status = "DONE";
        const player = this.data.players.find(
          (p) => p.user_id === userId && p.id === target.player_id
        );
        if (player) {
          player.status = "DONE";
          this.logActivity(userId, `${player.name} selesai bermain (DONE)`, "done");
        }
        this.reindexQueuePositions(userId);
        this.saveData();
        return true;
      }
      skipPlayer(userId, queueId) {
        const target = this.data.queue.find((q) => q.user_id === userId && q.id === queueId);
        if (!target) return false;
        target.status = "SKIPPED";
        const player = this.data.players.find(
          (p) => p.user_id === userId && p.id === target.player_id
        );
        if (player) {
          player.status = "SKIPPED";
          this.logActivity(userId, `${player.name} di-skip dari antrian`, "skip");
        }
        this.reindexQueuePositions(userId);
        this.saveData();
        return true;
      }
      removePlayer(userId, targetId) {
        const cleanId = String(targetId || "").trim();
        if (!cleanId) return false;
        let index = this.data.queue.findIndex(
          (q) => q.user_id === userId && (q.id === cleanId || q.player_id === cleanId)
        );
        if (index === -1) {
          const pl = this.data.players.find(
            (p) => p.user_id === userId && (p.id === cleanId || p.game_id.toLowerCase() === cleanId.toLowerCase())
          );
          if (pl) {
            index = this.data.queue.findIndex((q) => q.user_id === userId && q.player_id === pl.id);
          }
        }
        if (index === -1) return false;
        const [removed] = this.data.queue.splice(index, 1);
        const player = this.data.players.find(
          (p) => p.user_id === userId && p.id === removed.player_id
        );
        if (player) {
          player.status = "CANCELLED";
          player.updated_at = (/* @__PURE__ */ new Date()).toISOString();
          this.logActivity(userId, `${player.name} dihapus dari antrian`, "skip");
        }
        this.reindexQueuePositions(userId);
        this.saveData();
        return true;
      }
      editPlayer(userId, playerId, updates) {
        const player = this.data.players.find(
          (p) => p.user_id === userId && p.id === playerId
        );
        if (!player) return false;
        if (updates.name) player.name = updates.name.trim();
        if (updates.game_id) player.game_id = updates.game_id.trim();
        if (updates.membership) player.membership = updates.membership;
        player.updated_at = (/* @__PURE__ */ new Date()).toISOString();
        this.logActivity(userId, `Data player ${player.name} berhasil diperbarui`, "edit");
        this.saveData();
        return true;
      }
      movePosition(userId, queueId, direction) {
        const queuedItems = this.data.queue.filter((q) => q.user_id === userId && q.status === "QUEUED").sort((a, b) => a.position - b.position);
        const index = queuedItems.findIndex((q) => q.id === queueId);
        if (index === -1) return false;
        if (direction === "up" && index > 0) {
          const temp = queuedItems[index].position;
          queuedItems[index].position = queuedItems[index - 1].position;
          queuedItems[index - 1].position = temp;
          this.reindexQueuePositions(userId);
          this.saveData();
          this.logActivity(userId, "Posisi antrian digeser ke atas", "reorder");
          return true;
        } else if (direction === "down" && index < queuedItems.length - 1) {
          const temp = queuedItems[index].position;
          queuedItems[index].position = queuedItems[index + 1].position;
          queuedItems[index + 1].position = temp;
          this.reindexQueuePositions(userId);
          this.saveData();
          this.logActivity(userId, "Posisi antrian digeser ke bawah", "reorder");
          return true;
        }
        return false;
      }
      /* ==========================================================================
         DONATIONS (PER USER)
         ========================================================================== */
      getDonations(userId) {
        return this.data.donations.filter((d) => d.user_id === userId).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      }
      addDonation(userId, params) {
        const existing = this.data.donations.find(
          (d) => d.user_id === userId && d.external_donation_id === params.external_donation_id
        );
        if (existing) {
          return { success: false, duplicate: true, donation: existing };
        }
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const newDonation = {
          id: "don-" + crypto.randomUUID().slice(0, 8),
          user_id: userId,
          external_donation_id: params.external_donation_id,
          donor_name: params.donor_name,
          amount: Number(params.amount) || 0,
          message: params.message || "",
          status: "UNCLAIMED",
          created_at: now
        };
        this.data.donations.unshift(newDonation);
        this.logActivity(
          userId,
          `Donasi Sociabuzz masuk: ${newDonation.donor_name} (Rp ${newDonation.amount.toLocaleString(
            "id-ID"
          )}) [${newDonation.external_donation_id}]`,
          "donation"
        );
        this.saveData();
        return { success: true, donation: newDonation };
      }
      /* ==========================================================================
         WEBHOOK EVENT LOGS (PER USER)
         ========================================================================== */
      saveWebhookEvent(userId, params) {
        const newEvent = {
          id: "wh-" + crypto.randomUUID().slice(0, 8),
          user_id: userId,
          provider: params.provider,
          external_event_id: params.external_event_id,
          payload: params.payload,
          processed: !params.error,
          error: params.error,
          created_at: (/* @__PURE__ */ new Date()).toISOString()
        };
        this.data.webhook_events.unshift(newEvent);
        const userEvents = this.data.webhook_events.filter((e) => e.user_id === userId);
        if (userEvents.length > 50) {
          const kept = userEvents.slice(0, 50);
          const others = this.data.webhook_events.filter((e) => e.user_id !== userId);
          this.data.webhook_events = [...kept, ...others];
        }
        this.saveData();
        return newEvent;
      }
      getWebhookEvents(userId, limit = 30) {
        return this.data.webhook_events.filter((w) => w.user_id === userId).slice(0, limit);
      }
      /* ==========================================================================
         STATISTICS (PER USER)
         ========================================================================== */
      getStats(userId) {
        const active = this.getActiveQueue(userId);
        const playing = active.find((q) => q.status === "PLAYING") || null;
        const queued = active.filter((q) => q.status === "QUEUED");
        const next = queued.length > 0 ? queued[0] : null;
        const today = (/* @__PURE__ */ new Date()).toDateString();
        const totalDonationsToday = this.data.donations.filter((d) => d.user_id === userId && new Date(d.created_at).toDateString() === today).reduce((sum, d) => sum + d.amount, 0);
        const doneToday = this.data.players.filter(
          (p) => p.user_id === userId && p.status === "DONE" && new Date(p.updated_at).toDateString() === today
        ).length;
        return {
          total_queued: queued.length,
          currently_playing: playing,
          done_today: doneToday,
          total_donations_today: totalDonationsToday,
          next_player: next
        };
      }
    };
    db = new Database();
  }
});

// server.ts
init_db();
import express from "express";
import cors from "cors";
import path2 from "node:path";
import { fileURLToPath } from "node:url";
import dotenv2 from "dotenv";
import { createClient as createClient2 } from "@supabase/supabase-js";
import { createServer as createViteServer } from "vite";

// src/server/supabase.ts
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
dotenv.config({ override: true });
var SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "https://zondbeazeoxrrsglefpz.supabase.co").trim();
var SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_PhT5QT7rBEm3eBs47Jn8Qg_VGqgFMdl").trim();
var supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_KEY, {
  db: { schema: "queue_v2" },
  auth: { persistSession: false },
  global: {
    headers: {
      "Accept-Profile": "queue_v2",
      "Content-Profile": "queue_v2"
    }
  }
});

// src/server/sociabuzz.ts
var SociabuzzService = class {
  verifySignature(rawBody, secret, signatureHeader) {
    if (!signatureHeader || !secret) {
      return true;
    }
    try {
      const crypto2 = __require("node:crypto");
      const hmac = crypto2.createHmac("sha256", secret);
      const digest = hmac.update(rawBody).digest("hex");
      return crypto2.timingSafeEqual(
        Buffer.from(digest, "utf-8"),
        Buffer.from(signatureHeader, "utf-8")
      );
    } catch (e) {
      console.error("[SociabuzzService] Failed to verify signature:", e);
      return false;
    }
  }
  async processWebhook(userId, payload, rawPayloadString = JSON.stringify(payload), headers = {}) {
    const externalId = String(
      payload.id || payload.donation_id || payload.transaction_id || payload.external_id || payload.order_id || payload.invoice_number || `SB-${Date.now()}`
    );
    const donorName = String(
      payload.donor_name || payload.donor || payload.name || payload.supporter_name || payload.from || payload.nama || "Anonim"
    ).trim();
    const rawAmount = payload.amount ?? payload.nominal ?? payload.gross_amount ?? payload.total ?? payload.donation_amount ?? 0;
    const amount = typeof rawAmount === "string" ? parseFloat(rawAmount.replace(/[^0-9.]/g, "")) || 0 : Number(rawAmount) || 0;
    const message = String(
      payload.message ?? payload.pesan ?? payload.note ?? payload.comment ?? ""
    ).trim();
    try {
      const { data, error } = await supabaseAdmin.rpc("process_donation_webhook", {
        p_user_id: userId,
        p_provider: "sociabuzz",
        p_external_id: externalId,
        p_donor_name: donorName,
        p_amount: amount,
        p_message: message,
        p_payload: payload
      });
      if (!error && data) {
        return {
          success: true,
          donation: data.donation,
          queueCreated: data.queueCreated
        };
      }
      if (error) {
        console.warn(`[SociabuzzService] RPC notice: ${error.message}. Using fallback donation handler.`);
      }
    } catch (err) {
      console.warn("[SociabuzzService] RPC call exception, using fallback handler:", err);
    }
    const { db: db2 } = await Promise.resolve().then(() => (init_db(), db_exports));
    const result = db2.addDonation(userId, {
      external_donation_id: externalId,
      donor_name: donorName,
      amount,
      message
    });
    return {
      success: result.success,
      duplicate: result.duplicate,
      donation: result.donation,
      queueCreated: false
    };
  }
};
var sociabuzzService = new SociabuzzService();

// src/server/realtime.ts
init_db();
var RealtimeHub = class {
  constructor() {
    this.clients = /* @__PURE__ */ new Map();
    const heartbeatTimer = setInterval(() => {
      this.sendHeartbeat();
    }, 15e3);
    heartbeatTimer.unref();
  }
  addClient(id, res, token, explicitUserId, isAdmin = false) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    let userId = explicitUserId;
    if (!userId && token) {
      userId = db.getUserIdByOverlayToken(token) || void 0;
    }
    if (!userId) {
      userId = token ? "unknown" : "";
    }
    const client = { id, res, token, userId, isAdmin };
    this.clients.set(id, client);
    const settings = db.getSettings(userId);
    const queue = db.getActiveQueue(userId);
    const stats = db.getStats(userId);
    this.sendEvent(client, "init", {
      timestamp: Date.now(),
      settings: isAdmin ? settings : {
        title: settings.title,
        theme: settings.theme,
        font_size: settings.font_size,
        max_visible_players: settings.max_visible_players,
        animation: settings.animation,
        opacity: settings.opacity,
        card_size: settings.card_size,
        spacing: settings.spacing,
        sound_alert: settings.sound_alert,
        live_badge_text: settings.live_badge_text,
        hide_playing_in_overlay: settings.hide_playing_in_overlay ?? true,
        panel_width: settings.panel_width,
        show_id: settings.show_id,
        show_vip_badge: settings.show_vip_badge,
        show_live_badge: settings.show_live_badge,
        border_radius: settings.border_radius,
        enable_animation: settings.enable_animation,
        allow_promotion: settings.allow_promotion ?? false,
        custom_colors: settings.custom_colors,
        streamer_name: settings.streamer_name,
        user_id: userId
      },
      queue,
      stats: isAdmin ? stats : void 0
    });
    res.on("close", () => {
      this.clients.delete(id);
    });
  }
  broadcastQueueChange(userId, reason = "queue_update") {
    if (!userId) return;
    const queue = db.getActiveQueue(userId);
    const settings = db.getSettings(userId);
    const stats = db.getStats(userId);
    const logs = db.getActivityLogs(userId, 10);
    for (const [, client] of this.clients) {
      if (client.userId !== userId) continue;
      try {
        const clientData = {
          reason,
          timestamp: Date.now(),
          queue,
          settings: client.isAdmin ? settings : {
            title: settings.title,
            theme: settings.theme,
            font_size: settings.font_size,
            max_visible_players: settings.max_visible_players,
            animation: settings.animation,
            opacity: settings.opacity,
            card_size: settings.card_size,
            spacing: settings.spacing,
            sound_alert: settings.sound_alert,
            live_badge_text: settings.live_badge_text,
            hide_playing_in_overlay: settings.hide_playing_in_overlay ?? true,
            panel_width: settings.panel_width,
            show_id: settings.show_id,
            show_vip_badge: settings.show_vip_badge,
            show_live_badge: settings.show_live_badge,
            border_radius: settings.border_radius,
            enable_animation: settings.enable_animation,
            allow_promotion: settings.allow_promotion ?? false,
            custom_colors: settings.custom_colors,
            streamer_name: settings.streamer_name,
            user_id: userId
          },
          stats: client.isAdmin ? stats : void 0,
          logs: client.isAdmin ? logs : void 0
        };
        client.res.write(`event: queue_update
data: ${JSON.stringify(clientData)}

`);
      } catch (err) {
        console.error("Error broadcasting to client", client.id, err);
      }
    }
  }
  sendEvent(client, event, data) {
    try {
      client.res.write(`event: ${event}
data: ${JSON.stringify(data)}

`);
    } catch (e) {
      console.error("Error sending event", e);
    }
  }
  sendHeartbeat() {
    for (const [, client] of this.clients) {
      try {
        client.res.write(": heartbeat\n\n");
      } catch {
        this.clients.delete(client.id);
      }
    }
  }
};
var realtimeHub = new RealtimeHub();

// server.ts
init_queue();
dotenv2.config({ override: true });
var __filename = fileURLToPath(import.meta.url);
var __dirname = path2.dirname(__filename);
var PORT = 3e3;
var app = express();
var SUPABASE_URL2 = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "https://zondbeazeoxrrsglefpz.supabase.co").trim();
var SUPABASE_KEY2 = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_PhT5QT7rBEm3eBs47Jn8Qg_VGqgFMdl").trim();
function getSupabaseHost() {
  try {
    const raw = SUPABASE_URL2 || "";
    const normalized = raw.startsWith("http") ? raw : `https://${raw}`;
    return new URL(normalized).hostname;
  } catch {
    return "unknown";
  }
}
function isUUID(val) {
  return Boolean(
    val && typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim())
  );
}
function sanitizeLogMessage(msg) {
  const str = typeof msg === "string" ? msg : JSON.stringify(msg);
  return str.replace(/([a-zA-Z0-9_\-]{20,})/g, (match) => {
    if (match.startsWith("sb_") || match.startsWith("ey") || match.startsWith("1v1_") || match.startsWith("sess_") || match.startsWith("tok_")) {
      return match.slice(0, 7) + "***";
    }
    return match;
  });
}
var supabaseServer = createClient2(SUPABASE_URL2, SUPABASE_KEY2, {
  db: { schema: "queue_v2" },
  auth: { persistSession: false }
});
var supabaseAdmin2 = process.env.SUPABASE_SERVICE_ROLE_KEY ? createClient2(SUPABASE_URL2, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  db: { schema: "queue_v2" },
  auth: { persistSession: false }
}) : supabaseServer;
function getSupabaseClient(sessionToken, supaAuthHeader) {
  const candidateJwt = (supaAuthHeader && supaAuthHeader.startsWith("eyJ") ? supaAuthHeader : void 0) || (sessionToken && sessionToken.startsWith("eyJ") ? sessionToken : void 0);
  const authHeaders = {
    "Accept-Profile": "queue_v2",
    "Content-Profile": "queue_v2"
  };
  if (candidateJwt) {
    authHeaders["Authorization"] = `Bearer ${candidateJwt}`;
  } else if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    authHeaders["Authorization"] = `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`;
  }
  const clientKey = process.env.SUPABASE_SERVICE_ROLE_KEY || SUPABASE_KEY2;
  return createClient2(SUPABASE_URL2, clientKey, {
    db: { schema: "queue_v2" },
    auth: { persistSession: false },
    global: {
      headers: authHeaders
    }
  });
}
var OVERLAY_SETTINGS_COLUMNS = /* @__PURE__ */ new Set([
  "title",
  "theme",
  "font_size",
  "max_visible_players",
  "animation",
  "opacity",
  "card_size",
  "spacing",
  "sociabuzz_url",
  "min_donation",
  "vip_min_donation",
  "vvip_min_donation",
  "max_queue_limit",
  "sound_alert",
  "allow_free_queue",
  "live_badge_text",
  "hide_playing_in_overlay",
  "panel_width",
  "show_id",
  "show_vip_badge",
  "show_live_badge",
  "border_radius",
  "enable_animation",
  "allow_promotion",
  "custom_colors",
  "animation_speed",
  "dashboard_ui_theme"
]);
var PROTECTED_CREDENTIAL_COLUMNS = /* @__PURE__ */ new Set([
  "streamer_token",
  "webhook_key",
  "webhook_secret",
  "id",
  "user_id",
  "created_at"
]);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
var joinRateLimitMap = /* @__PURE__ */ new Map();
function checkRateLimit(ip) {
  const now = Date.now();
  const entry = joinRateLimitMap.get(ip);
  if (!entry || entry.resetAt < now) {
    joinRateLimitMap.set(ip, { count: 1, resetAt: now + 6e4 });
    return true;
  }
  if (entry.count >= 20) {
    return false;
  }
  entry.count++;
  return true;
}
async function requireAuth(req, res, next) {
  const authHeader = req.headers["authorization"];
  let bearerToken = "";
  if (authHeader && authHeader.startsWith("Bearer ")) {
    bearerToken = authHeader.slice(7).trim();
  }
  const customSessionToken = (req.headers["x-session-token"] || req.query.session_token || "").trim();
  let user = null;
  let validatedJwt = void 0;
  if (bearerToken && bearerToken.startsWith("eyJ")) {
    try {
      const { data, error } = await supabaseServer.auth.getUser(bearerToken);
      if (!error && data?.user) {
        validatedJwt = bearerToken;
        user = db.getUserByAuthId(data.user.id);
        if (!user) {
          const syncResult = db.findOrCreateSupabaseUser({
            auth_user_id: data.user.id,
            email: data.user.email || "",
            name: data.user.user_metadata?.full_name || data.user.user_metadata?.name || data.user.email?.split("@")[0],
            avatar_url: data.user.user_metadata?.avatar_url || data.user.user_metadata?.picture
          });
          user = syncResult.user;
        }
      } else if (error) {
        console.warn("[requireAuth] Bearer JWT validation failed:", error.message);
      }
    } catch (e) {
      console.warn("[requireAuth] Bearer JWT validation exception:", e);
    }
  }
  if (!user) {
    const candidateSessionToken = customSessionToken || (bearerToken.startsWith("sess_") ? bearerToken : "");
    if (candidateSessionToken) {
      user = db.getUserBySession(candidateSessionToken);
    }
  }
  const supaAuthHeader = (req.headers["x-supabase-auth"] || "").trim();
  if (supaAuthHeader.startsWith("eyJ")) {
    try {
      const { data, error } = await supabaseServer.auth.getUser(supaAuthHeader);
      if (!error && data?.user) {
        validatedJwt = supaAuthHeader;
        if (!user) {
          user = db.getUserByAuthId(data.user.id);
          if (!user) {
            const syncResult = db.findOrCreateSupabaseUser({
              auth_user_id: data.user.id,
              email: data.user.email || "",
              name: data.user.user_metadata?.full_name || data.user.user_metadata?.name || data.user.email?.split("@")[0],
              avatar_url: data.user.user_metadata?.avatar_url || data.user.user_metadata?.picture
            });
            user = syncResult.user;
          }
        } else if (!user.auth_user_id) {
          user.auth_user_id = data.user.id;
        }
      }
    } catch (e) {
      console.warn("[requireAuth] Fallback JWT validation notice:", e);
    }
  }
  if (!user) {
    res.status(401).json({
      error: "Akses ditolak: Sesi login telah berakhir atau tidak valid. Silakan login kembali dengan akun Google/Email Anda."
    });
    return;
  }
  req.user = user;
  req.supabaseJwt = validatedJwt;
  req.supabaseClient = getSupabaseClient(validatedJwt);
  next();
}
app.post("/api/auth/session", async (req, res) => {
  const authHeader = req.headers["authorization"];
  let accessToken = "";
  if (authHeader && authHeader.startsWith("Bearer ")) {
    accessToken = authHeader.slice(7).trim();
  } else if (req.body.access_token) {
    accessToken = String(req.body.access_token).trim();
  }
  let verifiedAuthUserId = null;
  let verifiedEmail = null;
  let verifiedName = void 0;
  let verifiedAvatarUrl = void 0;
  if (accessToken && accessToken.startsWith("eyJ")) {
    try {
      const { data, error } = await supabaseServer.auth.getUser(accessToken);
      if (error || !data?.user) {
        console.warn("[Auth Session] Supabase token verification failed:", error?.message);
        res.status(401).json({ error: "Token autentikasi Supabase tidak valid atau telah kadaluarsa." });
        return;
      }
      verifiedAuthUserId = data.user.id;
      verifiedEmail = data.user.email || null;
      verifiedName = data.user.user_metadata?.full_name || data.user.user_metadata?.name || verifiedEmail?.split("@")[0];
      verifiedAvatarUrl = data.user.user_metadata?.avatar_url || data.user.user_metadata?.picture;
    } catch (e) {
      console.error("[Auth Session] Exception validating token:", e);
      res.status(401).json({ error: "Gagal memverifikasi sesi autentikasi dengan Supabase." });
      return;
    }
  } else {
    res.status(401).json({
      error: "Akses ditolak: Token autentikasi Supabase (Bearer JWT) yang valid wajib disertakan."
    });
    return;
  }
  if (!verifiedAuthUserId || !verifiedEmail) {
    res.status(400).json({ error: "Data identitas pengguna Supabase tidak lengkap." });
    return;
  }
  const result = db.findOrCreateSupabaseUser({
    auth_user_id: verifiedAuthUserId,
    email: verifiedEmail,
    name: req.body.name?.trim() || verifiedName,
    avatar_url: req.body.avatar_url || verifiedAvatarUrl
  });
  res.json({
    success: true,
    user: result.user,
    sessionToken: result.token,
    isNew: result.isNew,
    settings: db.getSettings(result.user.id)
  });
});
app.get("/api/auth/me", requireAuth, (req, res) => {
  const user = req.user;
  res.json({
    user,
    settings: db.getSettings(user.id)
  });
});
app.post("/api/auth/logout", (req, res) => {
  const authHeader = req.headers["authorization"];
  if (authHeader && authHeader.startsWith("Bearer ")) {
    db.destroySession(authHeader.slice(7).trim());
  }
  res.json({ success: true, message: "Berhasil keluar." });
});
app.get("/api/admin/platform/analytics", requireAuth, (req, res) => {
  if (req.user?.role !== "admin") {
    res.status(403).json({ error: "Akses ditolak: Hanya Administrator Platform yang diizinkan." });
    return;
  }
  res.json({
    analytics: db.getPlatformAnalytics(),
    users: db.getAllUsers().map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      created_at: u.created_at
    }))
  });
});
app.get("/api/admin/platform/promotion", requireAuth, (_req, res) => {
  res.json({ promotion: db.getPlatformPromotion() });
});
app.post("/api/admin/platform/promotion", requireAuth, (req, res) => {
  if (req.user?.role !== "admin") {
    res.status(403).json({ error: "Akses ditolak: Hanya Administrator Platform yang dapat mengubah promosi." });
    return;
  }
  const updated = db.updatePlatformPromotion(req.body);
  realtimeHub.broadcastQueueChange("all", "platform_promotion_updated");
  res.json({ success: true, promotion: updated });
});
app.get("/api/public/platform/promotion", (_req, res) => {
  res.json({ promotion: db.getPlatformPromotion() });
});
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", time: (/* @__PURE__ */ new Date()).toISOString() });
});
app.get("/api/realtime", (req, res) => {
  const token = req.query.token;
  const sessionToken = req.query.session_token || req.headers["authorization"]?.replace("Bearer ", "");
  const user = sessionToken ? db.getUserBySession(sessionToken) : null;
  const isAdmin = Boolean(user);
  const clientId = "client-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6);
  realtimeHub.addClient(clientId, res, token, user?.id, isAdmin);
});
function sanitizePublicOverlaySettings(raw, streamerName) {
  const customColors = raw && typeof raw.custom_colors === "object" && raw.custom_colors !== null ? raw.custom_colors : {};
  return {
    title: raw?.title || "ANTRIAN SELANJUTNYA",
    theme: raw?.theme || "obsidian",
    font_size: raw?.font_size || "medium",
    max_visible_players: raw?.max_visible_players ?? 5,
    animation: raw?.animation || "smooth",
    opacity: raw?.opacity ?? 96,
    card_size: raw?.card_size || "normal",
    spacing: raw?.spacing ?? 8,
    sociabuzz_url: raw?.sociabuzz_url || "https://sociabuzz.com",
    min_donation: raw?.min_donation ?? 1e4,
    vip_min_donation: raw?.vip_min_donation ?? 25e3,
    vvip_min_donation: raw?.vvip_min_donation ?? 5e4,
    max_queue_limit: raw?.max_queue_limit ?? 50,
    sound_alert: raw?.sound_alert !== false,
    allow_free_queue: Boolean(raw?.allow_free_queue),
    live_badge_text: raw?.live_badge_text || "LIVE",
    hide_playing_in_overlay: raw?.hide_playing_in_overlay ?? true,
    panel_width: raw?.panel_width ?? 440,
    show_id: raw?.show_id !== false,
    show_vip_badge: raw?.show_vip_badge !== false,
    show_live_badge: raw?.show_live_badge !== false,
    border_radius: raw?.border_radius ?? 22,
    enable_animation: raw?.enable_animation !== false,
    allow_promotion: raw?.allow_promotion ?? true,
    animation_speed: raw?.animation_speed || "normal",
    dashboard_ui_theme: raw?.dashboard_ui_theme || "neobrutalism",
    streamer_name: streamerName || raw?.streamer_name,
    custom_colors: {
      ...DEFAULT_OVERLAY_COLORS,
      ...customColors
    }
  };
}
app.get("/api/public/overlay/:token", async (req, res) => {
  const { token } = req.params;
  let targetUserId = null;
  let streamerName = void 0;
  targetUserId = db.getUserIdByOverlayToken(token);
  if (!targetUserId && supabaseAdmin2) {
    try {
      const { data: stRows } = await supabaseAdmin2.from("streamers").select("id, display_name, overlay_title, settings");
      if (stRows) {
        for (const row of stRows) {
          const s = row.settings;
          if (s && (s.streamer_token === token || s.webhook_key === token)) {
            targetUserId = row.id;
            break;
          }
        }
      }
    } catch (e) {
      console.warn("[Overlay Token Supabase Resolution Notice]", e);
    }
  }
  if (!targetUserId) {
    res.status(404).json({ error: "Overlay tidak ditemukan atau link sudah dicabut/kadaluarsa." });
    return;
  }
  let supaSettings = null;
  if (supabaseAdmin2) {
    try {
      let { data: stRow, error: stErr } = await supabaseAdmin2.from("streamers").select("id, display_name, overlay_title, settings").eq("id", targetUserId).maybeSingle();
      if (stRow) {
        const rawJson = typeof stRow.settings === "object" && stRow.settings !== null ? stRow.settings : {};
        supaSettings = {
          ...rawJson,
          title: stRow.overlay_title || rawJson.title,
          streamer_name: stRow.display_name || rawJson.streamer_name
        };
        if (stRow.display_name) {
          streamerName = stRow.display_name;
        }
      }
    } catch (e) {
      console.warn("[SSE Streamers Lookup Notice]", e);
    }
  }
  const localSettings = db.getSettings(targetUserId);
  const combinedSettings = {
    ...localSettings,
    ...supaSettings || {}
  };
  const safeSettings = sanitizePublicOverlaySettings(combinedSettings, streamerName || localSettings.streamer_name);
  let queueToReturn = [];
  if (supabaseAdmin2) {
    try {
      const { data: activeQueue } = await supabaseAdmin2.from("queue_entries").select("id, streamer_id, player_name, game_id, note, source, status, queue_position, donation_amount, donation_currency, donation_message, created_at, updated_at").eq("streamer_id", targetUserId).in("status", ["QUEUED", "PLAYING", "WAITING"]).order("queue_position", { ascending: true });
      if (activeQueue && activeQueue.length > 0) {
        queueToReturn = activeQueue.map((qe) => ({
          id: qe.id,
          player_id: qe.id,
          position: qe.queue_position ?? 1,
          status: qe.status,
          joined_at: qe.created_at,
          player: {
            id: qe.id,
            name: qe.player_name,
            game_id: qe.game_id || "-",
            membership: qe.donation_amount && Number(qe.donation_amount) > 0 ? "VIP" : "REGULAR",
            status: qe.status,
            created_at: qe.created_at,
            updated_at: qe.updated_at
          }
        }));
      }
    } catch (e) {
      console.warn("[Queue Entries Query Notice]", e);
    }
  }
  if (queueToReturn.length === 0) {
    queueToReturn = db.getActiveQueue(targetUserId);
  }
  const platformPromo = db.getPlatformPromotion();
  res.json({
    settings: safeSettings,
    queue: queueToReturn,
    promotion: safeSettings.allow_promotion && platformPromo.enabled ? platformPromo : null
  });
});
app.post("/api/public/join", (req, res) => {
  const clientIp = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "127.0.0.1";
  if (!checkRateLimit(clientIp)) {
    res.status(429).json({ error: "Terlalu banyak permintaan. Silakan tunggu 1 menit." });
    return;
  }
  const { name, game_id, donation_id, streamer_token } = req.body;
  if (!name || typeof name !== "string" || name.trim().length === 0) {
    res.status(400).json({ error: "Nama player wajib diisi." });
    return;
  }
  if (!game_id || typeof game_id !== "string" || game_id.trim().length === 0) {
    res.status(400).json({ error: "ID Game wajib diisi." });
    return;
  }
  const targetToken = streamer_token;
  if (!targetToken) {
    res.status(400).json({ error: "Token streamer diperlukan untuk bergabung ke antrian." });
    return;
  }
  const targetUserId = db.getUserIdByOverlayToken(targetToken);
  if (!targetUserId) {
    res.status(404).json({ error: "Streamer tidak ditemukan atau token overlay sudah tidak aktif." });
    return;
  }
  const cleanName = name.replace(/[<>&"']/g, "").trim().slice(0, 30);
  const cleanGameId = game_id.replace(/[<>&"']/g, "").trim().slice(0, 30);
  const cleanDonationId = donation_id ? String(donation_id).replace(/[<>&"']/g, "").trim().slice(0, 40) : void 0;
  const result = db.addPlayerToQueue(targetUserId, {
    name: cleanName,
    game_id: cleanGameId,
    donation_id: cleanDonationId
  });
  if (!result.success) {
    res.status(400).json({ error: result.message });
    return;
  }
  realtimeHub.broadcastQueueChange(targetUserId, "viewer_join");
  res.json({
    success: true,
    message: result.message,
    queueItem: result.queueItem
  });
});
app.get("/api/public/status/:id", (req, res) => {
  const { id } = req.params;
  const streamerToken = req.query.token;
  if (!streamerToken) {
    res.status(400).json({ error: "Token streamer diperlukan" });
    return;
  }
  const userId = db.getUserIdByOverlayToken(streamerToken);
  if (!userId) {
    res.status(404).json({ error: "Streamer tidak ditemukan" });
    return;
  }
  const activeQueue = db.getActiveQueue(userId);
  const found = activeQueue.find(
    (q) => q.player_id === id || q.player.game_id.toLowerCase() === id.toLowerCase()
  );
  if (!found) {
    res.status(404).json({ error: "Player tidak ditemukan dalam antrian aktif" });
    return;
  }
  res.json({ item: found });
});
async function handleSociabuzzWebhook(req, res) {
  const streamerKey = req.params.streamerKey || req.query.key || req.query.token || req.headers["x-sociabuzz-token"] || req.headers["x-streamer-key"];
  const targetUserId = streamerKey ? db.getUserIdByWebhookKey(streamerKey) : null;
  if (!targetUserId) {
    res.status(404).json({ error: "Streamer tidak ditemukan atau Webhook key/token tidak valid." });
    return;
  }
  const streamerSettings = db.getSettings(targetUserId);
  const signature = req.headers["x-sociabuzz-signature"] || req.headers["x-signature"];
  const rawBody = JSON.stringify(req.body);
  if (streamerSettings.webhook_secret && signature) {
    if (!sociabuzzService.verifySignature(rawBody, streamerSettings.webhook_secret, signature)) {
      res.status(403).json({ error: "Invalid Sociabuzz signature" });
      return;
    }
  }
  const result = await sociabuzzService.processWebhook(
    targetUserId,
    req.body,
    rawBody,
    req.headers
  );
  if (!result.success && result.duplicate) {
    res.status(200).json({ status: "ignored_duplicate", message: result.error });
    return;
  }
  res.status(200).json({
    status: "success",
    donation: result.donation,
    queueCreated: result.queueCreated
  });
}
app.post("/api/webhooks/sociabuzz", handleSociabuzzWebhook);
app.post("/api/webhooks/sociabuzz/:streamerKey", handleSociabuzzWebhook);
app.get("/api/admin/dashboard", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const authUserId = req.user.auth_user_id;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
  let supaSettings = null;
  let streamerName = void 0;
  try {
    const candidateIds = Array.from(new Set([authUserId, userId].filter(Boolean)));
    let streamerRow = null;
    for (const searchId of candidateIds) {
      try {
        const qv2Client = typeof client?.schema === "function" ? client.schema("queue_v2") : client;
        const qv2Query = qv2Client.from("streamers").select("id, display_name, overlay_title, settings");
        const { data, error } = isUUID(searchId) ? await qv2Query.or(`id.eq.${searchId},auth_user_id.eq.${searchId}`).maybeSingle() : await qv2Query.eq("id", searchId).maybeSingle();
        if (data) {
          streamerRow = data;
          break;
        }
        if (error && (error.code === "PGRST106" || error.message?.includes("Invalid schema"))) {
          const pubQuery = client.from("streamers").select("id, display_name, overlay_title, settings");
          const { data: pubData } = isUUID(searchId) ? await pubQuery.or(`id.eq.${searchId},auth_user_id.eq.${searchId}`).maybeSingle() : await pubQuery.eq("id", searchId).maybeSingle();
          if (pubData) {
            streamerRow = pubData;
            break;
          }
        }
      } catch (e) {
        console.warn("[Supabase Dashboard Streamers Query Notice]", sanitizeLogMessage(e?.message || e));
      }
    }
    if (streamerRow) {
      const sJson = typeof streamerRow.settings === "object" && streamerRow.settings !== null ? streamerRow.settings : {};
      supaSettings = {
        ...sJson,
        title: streamerRow.overlay_title || sJson.title,
        streamer_name: streamerRow.display_name || sJson.streamer_name
      };
      if (streamerRow.display_name) {
        streamerName = streamerRow.display_name;
      }
    }
  } catch (err) {
    console.warn("[Supabase Dashboard Fetch Notice]", err);
  }
  const localSettings = db.getSettings(userId);
  const supaColors = supaSettings && typeof supaSettings.custom_colors === "object" && supaSettings.custom_colors !== null ? supaSettings.custom_colors : localSettings.custom_colors || {};
  const mergedSettings = {
    ...localSettings,
    ...supaSettings || {},
    title: supaSettings?.title || supaSettings?.overlay_title || localSettings.title || "ANTRIAN BY1",
    streamer_name: streamerName || supaSettings?.streamer_name || localSettings.streamer_name || req.user?.name,
    min_donation: typeof supaSettings?.min_donation === "number" ? supaSettings.min_donation : Number(supaSettings?.min_donation) || localSettings.min_donation || 1e4,
    sociabuzz_url: supaSettings?.sociabuzz_url || localSettings.sociabuzz_url || "https://sociabuzz.com",
    animation_speed: supaSettings?.animation_speed || localSettings.animation_speed || "normal",
    dashboard_ui_theme: supaSettings?.dashboard_ui_theme || localSettings.dashboard_ui_theme || "neobrutalism",
    custom_colors: {
      ...DEFAULT_OVERLAY_COLORS,
      ...supaColors
    }
  };
  if (supaSettings) {
    db.updateSettings(userId, mergedSettings);
  }
  res.json({
    user: req.user,
    settings: mergedSettings,
    queue: db.getActiveQueue(userId),
    donations: db.getDonations(userId),
    stats: db.getStats(userId),
    logs: db.getActivityLogs(userId, 20),
    webhook_events: db.getWebhookEvents(userId, 20)
  });
});
app.post("/api/admin/queue/next", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
  try {
    const { data: currentPlaying } = await client.from("queue_entries").select("id").eq("streamer_id", userId).eq("status", "PLAYING").maybeSingle();
    const { data: nextQueued } = await client.from("queue_entries").select("id").eq("streamer_id", userId).eq("status", "QUEUED").order("queue_position", { ascending: true }).maybeSingle();
    if (currentPlaying) {
      await client.rpc("set_player_status", { p_entry_id: currentPlaying.id, p_status: "DONE" });
    }
    if (nextQueued) {
      await client.rpc("set_player_status", { p_entry_id: nextQueued.id, p_status: "PLAYING" });
    }
  } catch (err) {
    console.warn("[Queue Next RPC Notice]", err);
  }
  db.nextMatch(userId);
  realtimeHub.broadcastQueueChange(userId, "next_match");
  res.json({ success: true, queue: db.getActiveQueue(userId) });
});
app.post("/api/admin/queue/play", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const { queue_id } = req.body;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
  try {
    await client.rpc("set_player_status", { p_entry_id: queue_id, p_status: "PLAYING" });
  } catch (err) {
    console.warn("[Queue Play RPC Notice]", err);
  }
  db.setPlaying(userId, queue_id);
  realtimeHub.broadcastQueueChange(userId, "player_playing");
  res.json({ success: true, queue: db.getActiveQueue(userId) });
});
app.post("/api/admin/queue/done", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const { queue_id } = req.body;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
  try {
    await client.rpc("set_player_status", { p_entry_id: queue_id, p_status: "DONE" });
  } catch (err) {
    console.warn("[Queue Done RPC Notice]", err);
  }
  db.setDone(userId, queue_id);
  realtimeHub.broadcastQueueChange(userId, "player_done");
  res.json({ success: true, queue: db.getActiveQueue(userId) });
});
app.post("/api/admin/queue/skip", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const { queue_id } = req.body;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
  try {
    await client.rpc("set_player_status", { p_entry_id: queue_id, p_status: "SKIPPED" });
  } catch (err) {
    console.warn("[Queue Skip RPC Notice]", err);
  }
  db.skipPlayer(userId, queue_id);
  realtimeHub.broadcastQueueChange(userId, "player_skipped");
  res.json({ success: true, queue: db.getActiveQueue(userId) });
});
app.post("/api/admin/queue/remove", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const targetId = req.body.queue_id || req.body.id || req.body.player_id;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
  try {
    await client.rpc("delete_player", { p_entry_id: targetId });
  } catch (err) {
    console.warn("[Queue Remove RPC Notice]", err);
  }
  db.removePlayer(userId, targetId);
  realtimeHub.broadcastQueueChange(userId, "player_removed");
  res.json({ success: true, queue: db.getActiveQueue(userId) });
});
app.post("/api/admin/queue/edit", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const { player_id, name, game_id, note } = req.body;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
  try {
    await client.rpc("update_player", { p_entry_id: player_id, p_player_name: name, p_game_id: game_id, p_note: note });
  } catch (err) {
    console.warn("[Queue Edit RPC Notice]", err);
  }
  db.editPlayer(userId, player_id, { name, game_id });
  realtimeHub.broadcastQueueChange(userId, "player_edited");
  res.json({ success: true, queue: db.getActiveQueue(userId) });
});
app.post("/api/admin/queue/move", requireAuth, (req, res) => {
  const userId = req.user.id;
  const { queue_id, direction } = req.body;
  const success = db.movePosition(userId, queue_id, direction);
  if (success) {
    realtimeHub.broadcastQueueChange(userId, "queue_reordered");
    res.json({ success: true, queue: db.getActiveQueue(userId) });
  } else {
    res.status(400).json({ error: "Gagal memindahkan posisi" });
  }
});
app.post("/api/admin/queue/manual-add", requireAuth, async (req, res) => {
  const userId = req.user.id;
  const { name, game_id, note } = req.body;
  const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
  try {
    await client.rpc("add_player", { p_player_name: name, p_game_id: game_id, p_note: note });
  } catch (err) {
    console.warn("[Queue Add RPC Notice]", err);
  }
  const result = db.addPlayerToQueue(userId, { name, game_id, membership: "REGULAR" });
  realtimeHub.broadcastQueueChange(userId, "player_manually_added");
  res.json({ success: true, queueItem: result.queueItem, queue: db.getActiveQueue(userId) });
});
app.post("/api/admin/settings", requireAuth, async (req, res) => {
  try {
    const userId = req.user?.id || "usr_unknown";
    const authUserId = req.user?.auth_user_id;
    const client = req.supabaseClient || getSupabaseClient(req.supabaseJwt);
    const localExisting = db.getSettings(userId) || {};
    const body = typeof req.body === "object" && req.body !== null ? req.body : {};
    const displayName = typeof body.streamer_name === "string" && body.streamer_name.trim() ? body.streamer_name.trim() : req.user?.name || "Streamer";
    const overlayTitle = typeof body.title === "string" && body.title.trim() ? body.title.trim() : typeof body.overlay_title === "string" && body.overlay_title.trim() ? body.overlay_title.trim() : localExisting.title || "ANTRIAN BY1";
    const minDonation = typeof body.min_donation !== "undefined" ? Number(body.min_donation) : localExisting.min_donation ?? 1e4;
    const sociabuzzUrl = typeof body.sociabuzz_url === "string" && body.sociabuzz_url.trim() ? body.sociabuzz_url.trim() : localExisting.sociabuzz_url || "https://sociabuzz.com";
    const settingsJson = {
      ...typeof localExisting === "object" && localExisting !== null ? localExisting : {},
      title: overlayTitle,
      min_donation: minDonation,
      sociabuzz_url: sociabuzzUrl
    };
    for (const [key, value] of Object.entries(body)) {
      if (PROTECTED_CREDENTIAL_COLUMNS.has(key)) {
        continue;
      }
      if (OVERLAY_SETTINGS_COLUMNS.has(key)) {
        if (key === "title") {
          settingsJson.title = overlayTitle;
        } else if (key === "min_donation") {
          settingsJson.min_donation = minDonation;
        } else if (key === "sociabuzz_url") {
          settingsJson.sociabuzz_url = sociabuzzUrl;
        } else if (key === "custom_colors") {
          if (typeof value === "object" && value !== null) {
            settingsJson.custom_colors = value;
          }
        } else if (key === "animation_speed") {
          settingsJson.animation_speed = String(value);
        } else if (key === "dashboard_ui_theme") {
          settingsJson.dashboard_ui_theme = String(value);
        } else {
          settingsJson[key] = value;
        }
      }
    }
    let rpcSuccess = false;
    let rpcError = null;
    const supabaseHost = getSupabaseHost();
    try {
      const qv2Client = typeof client?.schema === "function" ? client.schema("queue_v2") : client;
      const { data: rpcData, error: rpcErr } = await qv2Client.rpc("update_my_settings", {
        p_display_name: displayName,
        p_overlay_title: overlayTitle,
        p_settings: settingsJson
      });
      if (!rpcErr) {
        rpcSuccess = true;
      } else {
        if (rpcErr.code === "PGRST106" || rpcErr.message?.includes("Invalid schema") || rpcErr.code === "PGRST202") {
          const { error: pubErr } = await client.rpc("update_my_settings", {
            p_display_name: displayName,
            p_overlay_title: overlayTitle,
            p_settings: settingsJson
          });
          if (!pubErr) {
            rpcSuccess = true;
          } else {
            rpcError = pubErr.message;
          }
        } else {
          rpcError = rpcErr.message;
        }
      }
    } catch (err) {
      rpcError = err?.message || "RPC invocation failed";
    }
    if (!rpcSuccess && client) {
      const streamerTargetIds = Array.from(new Set([authUserId, userId].filter(Boolean)));
      for (const targetId of streamerTargetIds) {
        try {
          const qv2Client = typeof client.schema === "function" ? client.schema("queue_v2") : client;
          const query = qv2Client.from("streamers").update({
            display_name: displayName,
            overlay_title: overlayTitle,
            settings: settingsJson,
            updated_at: (/* @__PURE__ */ new Date()).toISOString()
          });
          const { data: stUpd, error: stErr } = isUUID(targetId) ? await query.or(`id.eq.${targetId},auth_user_id.eq.${targetId}`).select("id") : await query.eq("id", targetId).select("id");
          if (!stErr && stUpd && stUpd.length > 0) {
            rpcSuccess = true;
            rpcError = null;
            break;
          }
          if (stErr && (stErr.code === "PGRST106" || stErr.message?.includes("Invalid schema"))) {
            const pubQuery = client.from("streamers").update({
              display_name: displayName,
              overlay_title: overlayTitle,
              settings: settingsJson,
              updated_at: (/* @__PURE__ */ new Date()).toISOString()
            });
            const { data: pubUpd, error: pubErr } = isUUID(targetId) ? await pubQuery.or(`id.eq.${targetId},auth_user_id.eq.${targetId}`).select("id") : await pubQuery.eq("id", targetId).select("id");
            if (!pubErr && pubUpd && pubUpd.length > 0) {
              rpcSuccess = true;
              rpcError = null;
              break;
            }
          }
        } catch (e) {
          console.warn("[Direct streamers update notice]", sanitizeLogMessage(e?.message || e));
        }
      }
    }
    const updatedSettings = db.updateSettings(userId, {
      ...settingsJson,
      title: overlayTitle,
      streamer_name: displayName,
      min_donation: minDonation,
      sociabuzz_url: sociabuzzUrl
    });
    try {
      realtimeHub.broadcastQueueChange(userId, "settings_updated");
    } catch (e) {
      console.warn("[broadcastQueueChange notice]", sanitizeLogMessage(e?.message || e));
    }
    const activeCustomColors = settingsJson.custom_colors || updatedSettings.custom_colors || DEFAULT_OVERLAY_COLORS;
    const returnedSettings = {
      ...updatedSettings,
      ...settingsJson,
      id: "set_" + userId,
      user_id: userId,
      streamer_name: displayName,
      title: overlayTitle,
      min_donation: minDonation,
      sociabuzz_url: sociabuzzUrl,
      custom_colors: activeCustomColors,
      animation_speed: settingsJson.animation_speed || updatedSettings.animation_speed || "normal",
      dashboard_ui_theme: settingsJson.dashboard_ui_theme || updatedSettings.dashboard_ui_theme || "neobrutalism"
    };
    const auditInfo = {
      streamer_id: userId,
      authUserId: authUserId || null,
      operation: "queue_v2.update_my_settings",
      rpcSuccess,
      rpcError: rpcError ? sanitizeLogMessage(rpcError) : null,
      supabaseHost
    };
    res.json({
      success: true,
      supabase_persisted: rpcSuccess,
      settings: returnedSettings,
      audit: auditInfo
    });
  } catch (outerErr) {
    const safeError = sanitizeLogMessage(outerErr?.message || "Internal server error");
    console.error("[API /api/admin/settings Fatal]", safeError);
    res.status(500).json({
      success: false,
      error: "Server HTTP error 500 saat menyimpan pengaturan.",
      details: safeError
    });
  }
});
app.post("/api/admin/settings/regenerate-token", requireAuth, (req, res) => {
  const userId = req.user.id;
  const newToken = db.regenerateStreamerToken(userId);
  realtimeHub.broadcastQueueChange(userId, "token_regenerated");
  res.json({ success: true, token: newToken });
});
app.get("/api/admin/webhooks/logs", requireAuth, (req, res) => {
  const userId = req.user.id;
  res.json({
    events: db.getWebhookEvents(userId, 50),
    settings: db.getSettings(userId)
  });
});
app.post("/api/admin/simulate-donation", requireAuth, (req, res) => {
  const userId = req.user.id;
  const { donor_name, amount, message, game_id } = req.body;
  const testId = "SB-TEST-" + Math.floor(1e5 + Math.random() * 9e5);
  const payload = {
    id: testId,
    donor_name: donor_name || "Budi Gaming",
    amount: amount || 25e3,
    message: message || (game_id ? `Mabar bang ID: ${game_id}` : "Semangat streamernya!"),
    created_at: (/* @__PURE__ */ new Date()).toISOString()
  };
  if (game_id) {
    payload.game_id = game_id;
    payload.queue_input = game_id;
  }
  const result = sociabuzzService.processWebhook(
    userId,
    payload,
    JSON.stringify(payload),
    { "x-simulated": "true", "user-agent": "AI-Studio-SociabuzzSimulator/1.0" }
  );
  realtimeHub.broadcastQueueChange(userId, "simulated_donation");
  res.json(result);
});
async function startServer() {
  const isProduction = process.env.NODE_ENV === "production";
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path2.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path2.resolve(distPath, "index.html"));
    });
  }
  if (process.env.VERCEL !== "1") {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`\u{1F680} Multi-User Streamer Queue & OBS Overlay Server running at http://localhost:${PORT}`);
    });
  }
}
if (process.env.VERCEL !== "1") {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
  });
}
var server_default = app;
export {
  app,
  server_default as default
};
