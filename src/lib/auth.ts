import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { getDb, mapUserRow } from "./db";
import type { PublicUser } from "./types";

export const SESSION_COOKIE = "louvor_session";

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET || "raflow-dev-fallback-secret-change-me";
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(userId: string): Promise<string> {
  return new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("14d")
    .sign(getSecretKey());
}

export async function setSessionCookie(userId: string) {
  const token = await createSessionToken(userId);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 14,
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function getSessionUser(): Promise<PublicUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE)?.value;
    if (!token) return null;

    const { payload } = await jwtVerify(token, getSecretKey());
    if (!payload.sub || typeof payload.sub !== "string") return null;

    const db = await getDb();
    const res = await db.execute({
      sql: "SELECT id, name, email, phone, birth_date, auth_provider, roles_json, access_level, status, created_at FROM users WHERE id = ?",
      args: [payload.sub],
    });

    const row = res.rows[0];
    if (!row) return null;
    return mapUserRow(row as unknown as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function requireActiveUser(): Promise<
  { user: PublicUser; error?: never } | { user?: never; error: { status: number; message: string } }
> {
  const user = await getSessionUser();
  if (!user) {
    return { error: { status: 401, message: "Não autenticado." } };
  }
  if (user.status === "PENDING") {
    return { error: { status: 403, message: "Cadastro aguardando aprovação do líder." } };
  }
  if (user.status === "BLOCKED") {
    return { error: { status: 403, message: "Acesso bloqueado pela liderança." } };
  }
  return { user };
}

export async function requireLeader(): Promise<
  { user: PublicUser; error?: never } | { user?: never; error: { status: number; message: string } }
> {
  const res = await requireActiveUser();
  if (res.error) return res;
  if (res.user.accessLevel !== "Líder") {
    return { error: { status: 403, message: "Acesso restrito a Líderes." } };
  }
  return res;
}
