import { createClient, type Client } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import {
  isValidMonthId,
  normalizeSetlist,
  type AccessLevel,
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
      access_level TEXT NOT NULL DEFAULT 'Músico',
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

  const countRes = await client.execute("SELECT COUNT(*) as cnt FROM users");
  const cnt = Number(countRes.rows[0]?.cnt ?? 0);
  if (cnt > 1) return;

  const now = new Date().toISOString();
  const demoPassHash = bcrypt.hashSync("123456", 10);

  const seedUsers: Array<
    [string, string, string, string, string, AuthProvider, string[], AccessLevel, UserStatus]
  > = [
    ["u1", "Ana Silva", "ana@igreja.org", "(11) 99100-0001", demoPassHash, "google", ["Ministro", "Violão", "Backing"], "Líder", "ACTIVE"],
    ["u2", "Lucas Mendes", "lucas@igreja.org", "(11) 99100-0002", demoPassHash, "email", ["Ministro", "Violão", "Baixo"], "Ministro", "ACTIVE"],
    ["u3", "Carla Rocha", "carla@gmail.com", "(11) 99100-0003", demoPassHash, "google", ["Ministro", "Backing"], "Ministro", "ACTIVE"],
    ["u4", "Pedro Lima", "pedro@gmail.com", "(11) 99100-0004", demoPassHash, "google", ["Guitarra"], "Músico", "ACTIVE"],
    ["u5", "Mateus Oliveira", "mateus@igreja.org", "(11) 99100-0005", demoPassHash, "email", ["Teclado"], "Músico", "ACTIVE"],
    ["u6", "Bruno Dias", "bruno@gmail.com", "(11) 99100-0006", demoPassHash, "google", ["Baixo"], "Músico", "ACTIVE"],
    ["u7", "Rafael Souza", "rafael@igreja.org", "(11) 99100-0007", demoPassHash, "email", ["Bateria"], "Músico", "ACTIVE"],
    ["u8", "Gabriel Costa", "gabriel@gmail.com", "(11) 99100-0008", demoPassHash, "google", ["Bateria", "Violão"], "Músico", "ACTIVE"],
    ["u9", "Mariana Alves", "mariana@igreja.org", "(11) 99100-0009", demoPassHash, "email", ["Backing", "Teclado"], "Músico", "ACTIVE"],
    ["u10", "Júlia Ferreira", "julia.f@gmail.com", "(11) 99200-0010", demoPassHash, "google", ["Backing", "Ministro"], "Músico", "PENDING"],
    ["u11", "Thiago Alves", "thiago.alves@igreja.org", "(11) 99200-0011", demoPassHash, "email", ["Bateria", "Som / Mídia"], "Músico", "PENDING"],
  ];

  for (const u of seedUsers) {
    await client.execute({
      sql: `INSERT INTO users (id, name, email, phone, password_hash, auth_provider, roles_json, access_level, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [u[0], u[1], u[2], u[3], u[4], u[5], JSON.stringify(u[6]), u[7], u[8], now],
    });
  }

  const seedWeeks: Array<
    [string, string, string, string, string, string, string, string, string, Record<string, string>, string[], number]
  > = [
    [
      "w1", "2027-01", "Semana 1", "Culto da Família", "Qui 07/01", "20:00", "Dom 10/01", "19:00", "Ana Silva",
      { Ministro: "Ana Silva", Backing: "Carla Rocha", Violão: "Ana Silva", Guitarra: "Pedro Lima", Teclado: "Mateus Oliveira", Baixo: "Lucas Mendes", Bateria: "Rafael Souza" },
      ["song1", "song2", "song4"], 1,
    ],
    [
      "w2", "2027-01", "Semana 2", "Culto de Adoração", "Qui 14/01", "20:00", "Dom 17/01", "19:00", "Lucas Mendes",
      { Ministro: "Lucas Mendes", Backing: "Carla Rocha", Violão: "Lucas Mendes", Guitarra: "Pedro Lima", Teclado: "Mateus Oliveira", Baixo: "Bruno Dias", Bateria: "Rafael Souza" },
      ["song2", "song5", "song1"], 2,
    ],
    [
      "w3", "2027-01", "Semana 3", "Culto da Palavra", "Qui 21/01", "20:00", "Dom 24/01", "19:00", "Carla Rocha",
      { Ministro: "Carla Rocha", Backing: "", Violão: "Lucas Mendes", Guitarra: "Pedro Lima", Teclado: "Mateus Oliveira", Baixo: "Bruno Dias", Bateria: "Gabriel Costa" },
      ["song3", "song4", "song6"], 3,
    ],
    [
      "w4", "2027-01", "Semana 4", "Santa Ceia", "Qui 28/01", "20:00", "Dom 31/01", "19:00", "Ana Silva",
      { Ministro: "Ana Silva", Backing: "Carla Rocha", Violão: "Ana Silva", Guitarra: "Pedro Lima", Teclado: "Mateus Oliveira", Baixo: "Bruno Dias", Bateria: "Rafael Souza" },
      ["song1", "song3", "song6"], 4,
    ],
  ];

  for (const w of seedWeeks) {
    await client.execute({
      sql: `INSERT INTO weeks (id, month_id, label, title, rehearsal_date, rehearsal_time, service_date, service_time, minister_name, roster_json, setlist_json, sort_order)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [w[0], w[1], w[2], w[3], w[4], w[5], w[6], w[7], w[8], JSON.stringify(w[9]), JSON.stringify(w[10]), w[11]],
    });
  }

  const availSeed: Array<[string, string, number, number, string]> = [
    ["u1", "w2", 0, 1, "Faculdade na quinta à noite"],
    ["u1", "w3", 1, 0, "Viagem em família"],
    ["u2", "w4", 0, 0, "Retiro jovens"],
    ["u6", "w1", 0, 1, "Plantão na quinta"],
    ["u7", "w3", 0, 0, "Trabalho fora"],
    ["u8", "w2", 0, 1, "Curso quinta à noite"],
    ["u9", "w3", 0, 0, "Viagem"],
  ];

  for (const a of availSeed) {
    await client.execute({
      sql: `INSERT INTO availability (user_id, week_id, thu_ok, sun_ok, reason, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [a[0], a[1], a[2], a[3], a[4], now],
    });
  }

  const seedSongs: Array<
    [string, string, string, string, SongLevel, string, number, number, Array<{ minister: string; key: string }>]
  > = [
    ["song1", "Bondade de Deus", "Isaías Saad", "63 BPM • 4/4", "Dominada", "Adoração", 18, 54, [
      { minister: "Ana Silva", key: "G" }, { minister: "Lucas Mendes", key: "E" }, { minister: "Carla Rocha", key: "A" },
    ]],
    ["song3", "Lugar Secreto", "Gabriela Rocha", "68 BPM • 4/4", "Dominada", "Adoração", 18, 290, [
      { minister: "Ana Silva", key: "C" }, { minister: "Carla Rocha", key: "D" },
    ]],
    ["song2", "Ele Vem", "Gabriel Guedes", "128 BPM • 4/4", "Dominada", "Celebração", 394, 54, [
      { minister: "Lucas Mendes", key: "E" }, { minister: "Ana Silva", key: "G" },
    ]],
    ["song4", "A Casa É Sua", "Casa Worship", "72 BPM • 4/4", "Em Ensaio", "Celebração", 394, 290, [
      { minister: "Ana Silva", key: "D" }, { minister: "Carla Rocha", key: "C" },
    ]],
    ["song5", "Me Atraiu", "Gabriela Rocha", "66 BPM • 6/8", "Nova", "Novas", 770, 54, [
      { minister: "Lucas Mendes", key: "F" }, { minister: "Ana Silva", key: "G" },
    ]],
    ["song6", "És Tudo", "Morada", "74 BPM • 4/4", "Em Ensaio", "Novas", 770, 290, [
      { minister: "Carla Rocha", key: "B" }, { minister: "Lucas Mendes", key: "A" },
    ]],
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
    Backing: "",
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
    roster: JSON.parse(String(r.roster_json || "{}")),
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
