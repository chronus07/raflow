export type AccessLevel = "Líder" | "Membro";
export type UserStatus = "PENDING" | "ACTIVE" | "BLOCKED";
export type AuthProvider = "email" | "google";
export type SongLevel = "Dominada" | "Em Ensaio" | "Nova";

export const SONG_CATEGORIES = [
  "Adoração",
  "Celebração",
  "Worship",
  "Groove",
  "Pentecostal",
] as const;

export type SongCategory = string;

export interface CategoryItem {
  id: string;
  name: string;
  badgeClass: string;
  sortOrder: number;
}

export const ROLES_ORDER = [
  "Ministro",
  "Backing 1",
  "Backing 2",
  "Backing 3",
  "Violão",
  "Guitarra",
  "Teclado",
  "Baixo",
  "Bateria",
] as const;

export function getRequiredMemberRole(slotName: string): string {
  if (slotName.startsWith("Backing")) return "Backing";
  return slotName;
}

export const NO_ROLE_VALUE = "__NONE__";
export const NO_ROLE_LABEL = "Não terá na escala";

export function isRoleFilled(val?: string): boolean {
  return Boolean(val && val !== NO_ROLE_VALUE);
}

export function isRoleOmitted(val?: string): boolean {
  return val === NO_ROLE_VALUE;
}

export function getEffectiveMinister(w: WeekSchedule): string {
  const rosterMin = w.roster?.Ministro;
  if (rosterMin && rosterMin !== NO_ROLE_VALUE) return rosterMin;
  const guestMin = w.guests?.find((g) => g.role === "Ministro")?.name;
  if (guestMin) return guestMin;
  return "";
}

export interface GuestEntry {
  name: string;
  role: string;
}

export function normalizeGuests(raw: unknown): GuestEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item): GuestEntry | null => {
      if (!item || typeof item !== "object") return null;
      const obj = item as { name?: unknown; role?: unknown };
      const name = typeof obj.name === "string" ? obj.name.trim() : "";
      const role = typeof obj.role === "string" && obj.role.trim() ? obj.role.trim() : "Violão";
      if (!name) return null;
      return { name, role };
    })
    .filter((x): x is GuestEntry => Boolean(x));
}

export function normalizeRoster(raw: unknown): Record<string, string> {
  const obj =
    raw && typeof raw === "object"
      ? { ...(raw as Record<string, string>) }
      : {};
  if (obj.Backing && !obj["Backing 1"]) {
    obj["Backing 1"] = obj.Backing;
  }
  delete obj.Backing;
  return obj;
}

export const ALL_MINISTRY_ROLES = [
  "Ministro",
  "Backing",
  "Violão",
  "Guitarra",
  "Teclado",
  "Baixo",
  "Bateria",
  "Som / Mídia",
] as const;

export type RosterRole = (typeof ROLES_ORDER)[number];

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  birthDate: string;
  authProvider: AuthProvider;
  roles: string[];
  accessLevel: AccessLevel;
  status: UserStatus;
  createdAt: string;
}

export interface SetlistEntry {
  songId: string;
  minister?: string;
  customTitle?: string;
}

export function normalizeSetlist(
  raw: unknown,
  fallbackMinister = ""
): SetlistEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item): SetlistEntry | null => {
      if (typeof item === "string") {
        return { songId: item, minister: fallbackMinister || undefined };
      }
      if (item && typeof item === "object" && "songId" in item) {
        const obj = item as {
          songId: unknown;
          minister?: unknown;
          customTitle?: unknown;
        };
        const customTitle =
          typeof obj.customTitle === "string" && obj.customTitle.trim()
            ? obj.customTitle.trim()
            : undefined;
        return {
          songId: String(obj.songId),
          minister:
            typeof obj.minister === "string" && obj.minister.trim()
              ? obj.minister.trim()
              : fallbackMinister || undefined,
          ...(customTitle ? { customTitle } : {}),
        };
      }
      return null;
    })
    .filter((x): x is SetlistEntry => Boolean(x && x.songId));
}

export interface WeekSchedule {
  id: string;
  monthId: string;
  label: string;
  title: string;
  rehearsalDate: string;
  rehearsalTime: string;
  serviceDate: string;
  serviceTime: string;
  ministerName: string;
  roster: Record<string, string>;
  guests: GuestEntry[];
  guestMinistry: string;
  moisesUrl: string;
  setlist: SetlistEntry[];
  sortOrder: number;
}

export interface AvailabilityEntry {
  userId: string;
  weekId: string;
  thuOk: boolean;
  sunOk: boolean;
  reason: string;
  updatedAt: string;
}

export interface SongMinisterKey {
  minister: string;
  key: string;
}

export interface SongItem {
  id: string;
  title: string;
  artist: string;
  bpm: string;
  level: SongLevel;
  category: string;
  x: number;
  y: number;
  keys: SongMinisterKey[];
  youtubeUrl: string;
  cifraUrl: string;
}

export interface AiScheduleCriteria {
  balanceMonthly: boolean;
  avoidConsecutiveWeeks: boolean;
  maxOneRolePerService: boolean;
  defaultBackingCount: 1 | 2 | 3;
  customInstructions: string;
}

export const DEFAULT_AI_CRITERIA: AiScheduleCriteria = {
  balanceMonthly: true,
  avoidConsecutiveWeeks: true,
  maxOneRolePerService: true,
  defaultBackingCount: 2,
  customInstructions: "",
};

export function normalizeAiCriteria(raw: unknown): AiScheduleCriteria {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_AI_CRITERIA };
  const obj = raw as Partial<AiScheduleCriteria>;
  const backing =
    obj.defaultBackingCount === 1 ||
    obj.defaultBackingCount === 2 ||
    obj.defaultBackingCount === 3
      ? obj.defaultBackingCount
      : DEFAULT_AI_CRITERIA.defaultBackingCount;
  return {
    balanceMonthly:
      typeof obj.balanceMonthly === "boolean"
        ? obj.balanceMonthly
        : DEFAULT_AI_CRITERIA.balanceMonthly,
    avoidConsecutiveWeeks:
      typeof obj.avoidConsecutiveWeeks === "boolean"
        ? obj.avoidConsecutiveWeeks
        : DEFAULT_AI_CRITERIA.avoidConsecutiveWeeks,
    maxOneRolePerService:
      typeof obj.maxOneRolePerService === "boolean"
        ? obj.maxOneRolePerService
        : DEFAULT_AI_CRITERIA.maxOneRolePerService,
    defaultBackingCount: backing,
    customInstructions:
      typeof obj.customInstructions === "string" ? obj.customInstructions : "",
  };
}

export function getWeekConflictLabel(thuOk: boolean, sunOk: boolean): string {
  if (!thuOk && !sunOk) return "Sem Qui e Dom";
  if (!thuOk) return "Sem ensaio (Qui)";
  if (!sunOk) return "Sem culto (Dom)";
  return "";
}

const MONTH_NAMES_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export function formatMonthLabel(monthId: string): string {
  const [yStr, mStr] = monthId.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return monthId;
  return `${MONTH_NAMES_PT[m - 1]} ${y}`;
}

export function shiftMonth(monthId: string, delta: number): string {
  const [yStr, mStr] = monthId.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return "2027-01";
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  const ny = d.getUTCFullYear();
  const nm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${ny}-${nm}`;
}

export function isValidMonthId(monthId: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(monthId);
}
