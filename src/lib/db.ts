import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import type {
  AccessLevel,
  AuthProvider,
  AvailabilityEntry,
  PublicUser,
  SongItem,
  SongLevel,
  UserStatus,
  WeekSchedule,
} from "./types";

const globalForDb = globalThis as unknown as {
  __louvorDb?: DatabaseSync;
};

function initSchemaAndSeed(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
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
  `);

  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM users").get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = new Date().toISOString();
  const demoPassHash = bcrypt.hashSync("123456", 10);

  const insertUser = db.prepare(`
    INSERT INTO users (id, name, email, phone, password_hash, auth_provider, roles_json, access_level, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedUsers: Array<[string, string, string, string, string, AuthProvider, string[], AccessLevel, UserStatus]> = [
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
    insertUser.run(u[0], u[1], u[2], u[3], u[4], u[5], JSON.stringify(u[6]), u[7], u[8], now);
  }

  const insertWeek = db.prepare(`
    INSERT INTO weeks (id, month_id, label, title, rehearsal_date, rehearsal_time, service_date, service_time, minister_name, roster_json, setlist_json, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedWeeks: Array<[string, string, string, string, string, string, string, string, string, Record<string, string>, string[], number]> = [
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
    insertWeek.run(w[0], w[1], w[2], w[3], w[4], w[5], w[6], w[7], w[8], JSON.stringify(w[9]), JSON.stringify(w[10]), w[11]);
  }

  const insertAvail = db.prepare(`
    INSERT INTO availability (user_id, week_id, thu_ok, sun_ok, reason, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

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
    insertAvail.run(a[0], a[1], a[2], a[3], a[4], now);
  }

  const insertSong = db.prepare(`
    INSERT INTO songs (id, title, artist, bpm, level, category, x, y, keys_json, youtube_url, cifra_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedSongs: Array<[string, string, string, string, SongLevel, string, number, number, Array<{ minister: string; key: string }>]> = [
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
    insertSong.run(s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], JSON.stringify(s[8]), "", "");
  }
}

export function getDb(): DatabaseSync {
  if (globalForDb.__louvorDb) {
    return globalForDb.__louvorDb;
  }

  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const dbPath = path.join(dataDir, "louvor.db");
  const db = new DatabaseSync(dbPath);
  initSchemaAndSeed(db);
  globalForDb.__louvorDb = db;
  return db;
}

interface RawUserRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  password_hash: string | null;
  auth_provider: AuthProvider;
  google_sub: string | null;
  roles_json: string;
  access_level: AccessLevel;
  status: UserStatus;
  created_at: string;
}

export function mapUserRow(row: RawUserRow): PublicUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    authProvider: row.auth_provider,
    roles: JSON.parse(row.roles_json || "[]"),
    accessLevel: row.access_level,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function listUsers(): PublicUser[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT id, name, email, phone, password_hash, auth_provider, google_sub, roles_json, access_level, status, created_at FROM users ORDER BY created_at DESC")
    .all() as unknown as RawUserRow[];
  return rows.map(mapUserRow);
}

export function listWeeks(): WeekSchedule[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM weeks ORDER BY sort_order ASC, id ASC")
    .all() as Array<{
      id: string;
      month_id: string;
      label: string;
      title: string;
      rehearsal_date: string;
      rehearsal_time: string;
      service_date: string;
      service_time: string;
      minister_name: string;
      roster_json: string;
      setlist_json: string;
      sort_order: number;
    }>;

  return rows.map((r) => ({
    id: r.id,
    monthId: r.month_id,
    label: r.label,
    title: r.title,
    rehearsalDate: r.rehearsal_date,
    rehearsalTime: r.rehearsal_time,
    serviceDate: r.service_date,
    serviceTime: r.service_time,
    ministerName: r.minister_name,
    roster: JSON.parse(r.roster_json || "{}"),
    setlist: JSON.parse(r.setlist_json || "[]"),
    sortOrder: r.sort_order,
  }));
}

export function listAvailability(userId?: string): AvailabilityEntry[] {
  const db = getDb();
  const rows = (
    userId
      ? db.prepare("SELECT * FROM availability WHERE user_id = ?").all(userId)
      : db.prepare("SELECT * FROM availability").all()
  ) as Array<{
    user_id: string;
    week_id: string;
    thu_ok: number;
    sun_ok: number;
    reason: string;
    updated_at: string;
  }>;

  return rows.map((r) => ({
    userId: r.user_id,
    weekId: r.week_id,
    thuOk: r.thu_ok === 1,
    sunOk: r.sun_ok === 1,
    reason: r.reason,
    updatedAt: r.updated_at,
  }));
}

export function listSongs(): SongItem[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM songs ORDER BY title ASC").all() as Array<{
    id: string;
    title: string;
    artist: string;
    bpm: string;
    level: SongLevel;
    category: string;
    x: number;
    y: number;
    keys_json: string;
    youtube_url: string;
    cifra_url: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    artist: r.artist,
    bpm: r.bpm,
    level: r.level,
    category: r.category,
    x: r.x,
    y: r.y,
    keys: JSON.parse(r.keys_json || "[]"),
    youtubeUrl: r.youtube_url || "",
    cifraUrl: r.cifra_url || "",
  }));
}
