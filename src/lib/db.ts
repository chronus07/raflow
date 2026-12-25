import { createClient, type Client } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import {
  DEFAULT_AI_CRITERIA,
  isValidMonthId,
  normalizeAiCriteria,
  normalizeGuests,
  normalizeRoster,
  normalizeSetlist,
  type AccessLevel,
  type AiScheduleCriteria,
  type AuthProvider,
  type AvailabilityEntry,
  type CategoryItem,
  type PublicUser,
  type SongItem,
  type SongLevel,
  type UserStatus,
  type WeekSchedule,
} from "./types";

const globalForDb = globalThis as unknown as {
  __raflowClient?: Client;
  __raflowInitPromise?: Promise<void>;
};

function getClient(): Client {
  if (globalForDb.__raflowClient) {
    return globalForDb.__raflowClient;
  }

  const tursoUrl = process.env.TURSO_DATABASE_URL;
  const tursoToken = process.env.TURSO_AUTH_TOKEN;

  if (tursoUrl) {
    globalForDb.__raflowClient = createClient({
      url: tursoUrl,
      authToken: tursoToken || undefined,
    });
    return globalForDb.__raflowClient;
  }

  // Local fallback: local SQLite file in data/louvor.db
  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const dbPath = path.join(dataDir, "louvor.db");
  globalForDb.__raflowClient = createClient({
    url: `file:${dbPath}`,
  });
  return globalForDb.__raflowClient;
}

async function initSchemaAndSeed(client: Client) {
  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      birth_date TEXT NOT NULL DEFAULT '',
      password_hash TEXT,
      auth_provider TEXT NOT NULL DEFAULT 'email',
      google_sub TEXT,
      roles_json TEXT NOT NULL DEFAULT '[]',
      access_level TEXT NOT NULL DEFAULT 'Membro',
      status TEXT NOT NULL DEFAULT 'PENDING',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS weeks (
      id TEXT PRIMARY KEY,
      month_id TEXT NOT NULL,
      label TEXT NOT NULL,
      title TEXT NOT NULL,
      rehearsal_date TEXT NOT NULL,
      rehearsal_time TEXT NOT NULL,
      service_date TEXT NOT NULL,
      service_time TEXT NOT NULL,
      minister_name TEXT NOT NULL DEFAULT '',
      roster_json TEXT NOT NULL DEFAULT '{}',
      guests_json TEXT NOT NULL DEFAULT '[]',
      guest_ministry TEXT NOT NULL DEFAULT '',
      moises_url TEXT NOT NULL DEFAULT '',
      setlist_json TEXT NOT NULL DEFAULT '[]',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS availability (
      user_id TEXT NOT NULL,
      week_id TEXT NOT NULL,
      thu_ok INTEGER NOT NULL DEFAULT 1,
      sun_ok INTEGER NOT NULL DEFAULT 1,
      reason TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, week_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (week_id) REFERENCES weeks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS songs (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      bpm TEXT NOT NULL DEFAULT '70 BPM • 4/4',
      level TEXT NOT NULL DEFAULT 'Dominada',
      category TEXT NOT NULL DEFAULT 'Adoração',
      x INTEGER NOT NULL DEFAULT 20,
      y INTEGER NOT NULL DEFAULT 60,
      keys_json TEXT NOT NULL DEFAULT '[]',
      youtube_url TEXT NOT NULL DEFAULT '',
      cifra_url TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      badge_class TEXT NOT NULL DEFAULT 'badge-info',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS initialized_months (
      month_id TEXT PRIMARY KEY
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  // Seed default categories if table is empty (works on existing Turso DBs too)
  const catCountRes = await client.execute("SELECT COUNT(*) as cnt FROM categories");
  if (Number(catCountRes.rows[0]?.cnt ?? 0) === 0) {
    const defaultCats: Array<[string, string, string, number]> = [
      ["cat_adoracao", "Adoração", "badge-success", 1],
      ["cat_celebracao", "Celebração", "badge-info", 2],
      ["cat_worship", "Worship", "badge-purple", 3],
      ["cat_groove", "Groove", "badge-warning", 4],
      ["cat_pentecostal", "Pentecostal", "badge-danger", 5],
      ["cat_novas_sugestoes", "Música Nova", "badge-info", 6],
    ];
    for (const c of defaultCats) {
      await client.execute({
        sql: "INSERT OR IGNORE INTO categories (id, name, badge_class, sort_order) VALUES (?, ?, ?, ?)",
        args: [c[0], c[1], c[2], c[3]],
      });
    }
  }

  // Safe migration for existing databases (e.g. Turso)
  try {
    await client.execute("ALTER TABLE users ADD COLUMN birth_date TEXT NOT NULL DEFAULT ''");
  } catch {
    // Column already exists
  }

  try {
    await client.execute("ALTER TABLE weeks ADD COLUMN guests_json TEXT NOT NULL DEFAULT '[]'");
  } catch {
    // Column already exists
  }

  try {
    await client.execute("ALTER TABLE weeks ADD COLUMN moises_url TEXT NOT NULL DEFAULT ''");
  } catch {
    // Column already exists
  }

  try {
    await client.execute("ALTER TABLE weeks ADD COLUMN guest_ministry TEXT NOT NULL DEFAULT ''");
  } catch {
    // Column already exists
  }

  // Unify legacy access_level values ('Ministro', 'Músico', 'Som / Mídia') into 'Membro'
  await client.execute(
    "UPDATE users SET access_level = 'Membro' WHERE access_level != 'Líder'"
  );

  // Ensure owner super-user account (evertonrcsilva@gmail.com) is always Líder & ACTIVE
  const ownerEmail = "evertonrcsilva@gmail.com";
  const ownerRes = await client.execute({
    sql: "SELECT id FROM users WHERE LOWER(email) = ?",
    args: [ownerEmail],
  });
  if (ownerRes.rows.length > 0) {
    await client.execute({
      sql: "UPDATE users SET access_level = 'Líder', status = 'ACTIVE' WHERE LOWER(email) = ?",
      args: [ownerEmail],
    });
  } else {
    const ownerPassHash = bcrypt.hashSync("123456", 10);
    await client.execute({
      sql: `INSERT INTO users (id, name, email, phone, birth_date, password_hash, auth_provider, roles_json, access_level, status, created_at)
            VALUES (?, ?, ?, '', '', ?, 'google', ?, 'Líder', 'ACTIVE', ?)`,
      args: [
        "u_owner",
        "Everton Silva",
        ownerEmail,
        ownerPassHash,
        JSON.stringify(["Ministro", "Violão"]),
        new Date().toISOString(),
      ],
    });
  }

  // Only seed initial songs if songs table is empty on a brand-new database
  const songCountRes = await client.execute("SELECT COUNT(*) as cnt FROM songs");
  if (Number(songCountRes.rows[0]?.cnt ?? 0) > 0) return;

  const seedSongs: Array<
    [string, string, string, string, SongLevel, string, number, number, Array<{ minister: string; key: string }>]
  > = [
    ["song1", "Bondade de Deus", "Isaías Saad", "", "Dominada", "Adoração", 18, 54, []],
    ["song3", "Lugar Secreto", "Gabriela Rocha", "", "Dominada", "Adoração", 18, 290, []],
    ["song2", "Ele Vem", "Gabriel Guedes", "", "Dominada", "Celebração", 394, 54, []],
    ["song4", "A Casa É Sua", "Casa Worship", "", "Em Ensaio", "Celebração", 394, 290, []],
    ["song5", "Me Atraiu", "Gabriela Rocha", "", "Nova", "Worship", 770, 54, []],
    ["song6", "És Tudo", "Morada", "", "Em Ensaio", "Worship", 770, 290, []],
  ];

  for (const s of seedSongs) {
    await client.execute({
      sql: `INSERT INTO songs (id, title, artist, bpm, level, category, x, y, keys_json, youtube_url, cifra_url)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], JSON.stringify(s[8]), "", ""],
    });
  }
}

export async function getDb(): Promise<Client> {
  const client = getClient();
  if (!globalForDb.__raflowInitPromise) {
    globalForDb.__raflowInitPromise = initSchemaAndSeed(client).catch((err) => {
      globalForDb.__raflowInitPromise = undefined;
      throw err;
    });
  }
  await globalForDb.__raflowInitPromise;
  return client;
}

export function mapUserRow(row: Record<string, unknown>): PublicUser {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    phone: String(row.phone || ""),
    birthDate: String(row.birth_date || ""),
    authProvider: String(row.auth_provider) as AuthProvider,
    roles: JSON.parse(String(row.roles_json || "[]")),
    accessLevel: String(row.access_level) as AccessLevel,
    status: String(row.status) as UserStatus,
    createdAt: String(row.created_at),
  };
}

export async function listUsers(): Promise<PublicUser[]> {
  const db = await getDb();
  const res = await db.execute(
    "SELECT id, name, email, phone, birth_date, auth_provider, roles_json, access_level, status, created_at FROM users ORDER BY created_at DESC"
  );
  return res.rows.map((r) => mapUserRow(r as unknown as Record<string, unknown>));
}

function formatBrShort(date: Date): string {
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}`;
}

async function ensureMonthWeeks(monthId: string) {
  if (!isValidMonthId(monthId)) return;
  const db = await getDb();

  const initRes = await db.execute({
    sql: "SELECT month_id FROM initialized_months WHERE month_id = ?",
    args: [monthId],
  });
  if (initRes.rows.length > 0) return;

  const existing = await db.execute({
    sql: "SELECT COUNT(*) as cnt FROM weeks WHERE month_id = ?",
    args: [monthId],
  });
  if (Number(existing.rows[0]?.cnt ?? 0) > 0) {
    await db.execute({
      sql: "INSERT OR IGNORE INTO initialized_months (month_id) VALUES (?)",
      args: [monthId],
    });
    return;
  }

  const [yStr, mStr] = monthId.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();

  const emptyRoster = JSON.stringify({
    Ministro: "",
    "Backing 1": "",
    "Backing 2": "",
    "Backing 3": "",
    Violão: "",
    Guitarra: "",
    Teclado: "",
    Baixo: "",
    Bateria: "",
  });

  let weekNum = 1;
  for (let day = 1; day <= daysInMonth; day++) {
    const sunDate = new Date(Date.UTC(year, monthIdx, day));
    if (sunDate.getUTCDay() !== 0) continue; // 0 = Sunday

    const thuDate = new Date(Date.UTC(year, monthIdx, day - 3));
    const id = `w_${monthId}_${weekNum}`;
    const label = `Semana ${weekNum}`;
    const title = "Culto de Domingo";
    const rehearsalDate = `Qui ${formatBrShort(thuDate)}`;
    const serviceDate = `Dom ${formatBrShort(sunDate)}`;

    await db.execute({
      sql: `INSERT OR IGNORE INTO weeks (id, month_id, label, title, rehearsal_date, rehearsal_time, service_date, service_time, minister_name, roster_json, setlist_json, sort_order)
            VALUES (?, ?, ?, ?, ?, '20:00', ?, '19:00', '', ?, '[]', ?)`,
      args: [id, monthId, label, title, rehearsalDate, serviceDate, emptyRoster, weekNum],
    });
    weekNum++;
  }

  await db.execute({
    sql: "INSERT OR IGNORE INTO initialized_months (month_id) VALUES (?)",
    args: [monthId],
  });
}

function parseServiceSortKey(serviceDate: string, serviceTime: string): number {
  const match = serviceDate.match(/(\d{1,2})\/(\d{1,2})/);
  const day = match ? Number(match[1]) : 99;
  const month = match ? Number(match[2]) : 99;
  const timeMatch = serviceTime.match(/(\d{1,2}):(\d{2})/);
  const hh = timeMatch ? Number(timeMatch[1]) : 19;
  const mm = timeMatch ? Number(timeMatch[2]) : 0;
  return month * 1000000 + day * 10000 + hh * 100 + mm;
}

export async function resequenceMonthWeeks(monthId: string) {
  const db = await getDb();
  const res = await db.execute({
    sql: "SELECT id, label, service_date, service_time, sort_order FROM weeks WHERE month_id = ?",
    args: [monthId],
  });

  const sorted = [...res.rows].sort(
    (a, b) =>
      parseServiceSortKey(String(a.service_date || ""), String(a.service_time || "")) -
      parseServiceSortKey(String(b.service_date || ""), String(b.service_time || ""))
  );

  for (let i = 0; i < sorted.length; i++) {
    const row = sorted[i];
    const desiredOrder = i + 1;
    const currentLabel = String(row.label || "").trim();
    const desiredLabel =
      !currentLabel || /^Semana\s+\d+$/i.test(currentLabel)
        ? `Semana ${desiredOrder}`
        : currentLabel;

    if (
      Number(row.sort_order) !== desiredOrder ||
      currentLabel !== desiredLabel
    ) {
      await db.execute({
        sql: "UPDATE weeks SET sort_order = ?, label = ? WHERE id = ?",
        args: [desiredOrder, desiredLabel, String(row.id)],
      });
    }
  }
}

export async function listWeeks(monthId?: string): Promise<WeekSchedule[]> {
  const db = await getDb();
  if (monthId) {
    await ensureMonthWeeks(monthId);
    await resequenceMonthWeeks(monthId);
  }
  const res = monthId
    ? await db.execute({
        sql: "SELECT * FROM weeks WHERE month_id = ? ORDER BY sort_order ASC, id ASC",
        args: [monthId],
      })
    : await db.execute("SELECT * FROM weeks ORDER BY sort_order ASC, id ASC");

  return res.rows.map((r) => ({
    id: String(r.id),
    monthId: String(r.month_id),
    label: String(r.label),
    title: String(r.title),
    rehearsalDate: String(r.rehearsal_date),
    rehearsalTime: String(r.rehearsal_time),
    serviceDate: String(r.service_date),
    serviceTime: String(r.service_time),
    ministerName: String(r.minister_name || ""),
    roster: normalizeRoster(JSON.parse(String(r.roster_json || "{}"))),
    guests: normalizeGuests(JSON.parse(String(r.guests_json || "[]"))),
    guestMinistry: String(r.guest_ministry || ""),
    moisesUrl: String(r.moises_url || ""),
    setlist: normalizeSetlist(
      JSON.parse(String(r.setlist_json || "[]")),
      String(r.minister_name || "")
    ),
    sortOrder: Number(r.sort_order || 0),
  }));
}

export async function listAvailability(userId?: string): Promise<AvailabilityEntry[]> {
  const db = await getDb();
  const res = userId
    ? await db.execute({
        sql: "SELECT * FROM availability WHERE user_id = ?",
        args: [userId],
      })
    : await db.execute("SELECT * FROM availability");

  return res.rows.map((r) => ({
    userId: String(r.user_id),
    weekId: String(r.week_id),
    thuOk: Number(r.thu_ok) === 1,
    sunOk: Number(r.sun_ok) === 1,
    reason: String(r.reason || ""),
    updatedAt: String(r.updated_at),
  }));
}

export async function listSongs(): Promise<SongItem[]> {
  const db = await getDb();
  const res = await db.execute("SELECT * FROM songs ORDER BY title ASC");
  return res.rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    artist: String(r.artist),
    bpm: String(r.bpm),
    level: String(r.level) as SongLevel,
    category: String(r.category),
    x: Number(r.x),
    y: Number(r.y),
    keys: JSON.parse(String(r.keys_json || "[]")),
    youtubeUrl: String(r.youtube_url || ""),
    cifraUrl: String(r.cifra_url || ""),
  }));
}

export async function listCategories(): Promise<CategoryItem[]> {
  const db = await getDb();
  const res = await db.execute(
    "SELECT id, name, badge_class, sort_order FROM categories ORDER BY sort_order ASC, name ASC"
  );
  return res.rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    badgeClass: String(r.badge_class || "badge-info"),
    sortOrder: Number(r.sort_order || 0),
  }));
}

const AI_CRITERIA_KEY = "ai_schedule_criteria";

export async function getAiScheduleCriteria(): Promise<AiScheduleCriteria> {
  const db = await getDb();
  const res = await db.execute({
    sql: "SELECT value_json FROM app_settings WHERE key = ?",
    args: [AI_CRITERIA_KEY],
  });
  if (res.rows.length === 0) return { ...DEFAULT_AI_CRITERIA };
  try {
    return normalizeAiCriteria(JSON.parse(String(res.rows[0].value_json)));
  } catch {
    return { ...DEFAULT_AI_CRITERIA };
  }
}

export async function saveAiScheduleCriteria(
  input: unknown
): Promise<AiScheduleCriteria> {
  const clean = normalizeAiCriteria(input);
  const db = await getDb();
  await db.execute({
    sql: `INSERT INTO app_settings (key, value_json, updated_at)
          VALUES (?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    args: [AI_CRITERIA_KEY, JSON.stringify(clean), new Date().toISOString()],
  });
  return clean;
}
