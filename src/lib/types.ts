export type AccessLevel = "Líder" | "Ministro" | "Músico" | "Som / Mídia";
export type UserStatus = "PENDING" | "ACTIVE" | "BLOCKED";
export type AuthProvider = "email" | "google";
export type SongLevel = "Dominada" | "Em Ensaio" | "Nova";

export const ROLES_ORDER = [
  "Ministro",
  "Backing",
  "Violão",
  "Guitarra",
  "Teclado",
  "Baixo",
  "Bateria",
] as const;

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
  setlist: string[];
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

export function getWeekConflictLabel(thuOk: boolean, sunOk: boolean): string {
  if (!thuOk && !sunOk) return "Sem Qui e Dom";
  if (!thuOk) return "Sem ensaio (Qui)";
  if (!sunOk) return "Sem culto (Dom)";
  return "";
}
