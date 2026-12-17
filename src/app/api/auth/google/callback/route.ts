import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { SignJWT } from "jose";
import { getDb, mapUserRow } from "@/lib/db";
import { setSessionCookie } from "@/lib/auth";

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET || "raflow-dev-fallback-secret-change-me";
  return new TextEncoder().encode(secret);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = process.env.NEXT_PUBLIC_APP_URL || url.origin;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  const cookieStore = await cookies();
  const savedState = cookieStore.get("louvor_oauth_state")?.value;
  cookieStore.delete("louvor_oauth_state");

  if (!code || !state || !savedState || state !== savedState) {
    return NextResponse.redirect(`${origin}/login?oauth_error=state`);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(`${origin}/login?google_unconfigured=1`);
  }

  try {
    const redirectUri = `${origin}/api/auth/google/callback`;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      return NextResponse.redirect(`${origin}/login?oauth_error=token`);
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      return NextResponse.redirect(`${origin}/login?oauth_error=token`);
    }

    const profileRes = await fetch(
      "https://www.googleapis.com/oauth2/v2/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      }
    );

    if (!profileRes.ok) {
      return NextResponse.redirect(`${origin}/login?oauth_error=profile`);
    }

    const profile = (await profileRes.json()) as {
      id: string;
      email: string;
      name: string;
    };

    const email = profile.email.toLowerCase();
    const db = await getDb();
    const findRes = await db.execute({
      sql: "SELECT * FROM users WHERE LOWER(email) = ? OR google_sub = ?",
      args: [email, profile.id],
    });
    let userRow = findRes.rows[0] as Record<string, unknown> | undefined;

    if (!userRow) {
      const id = "u_" + crypto.randomUUID().slice(0, 8);
      const now = new Date().toISOString();
      await db.execute({
        sql: `INSERT INTO users (id, name, email, phone, birth_date, password_hash, auth_provider, google_sub, roles_json, access_level, status, created_at)
              VALUES (?, ?, ?, '', '', NULL, 'google', ?, '[]', 'Membro', 'PENDING', ?)`,
        args: [id, profile.name || email, email, profile.id, now],
      });

      const pendingToken = await new SignJWT({ sub: id, email, name: profile.name || "" })
        .setProtectedHeader({ alg: "HS256" })
        .setExpirationTime("30m")
        .sign(getSecretKey());

      cookieStore.set("raflow_google_pending", pendingToken, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 30,
      });

      const params = new URLSearchParams({
        complete_google: "1",
        name: profile.name || "",
        email,
      });
      return NextResponse.redirect(`${origin}/login?${params.toString()}`);
    }

    await db.execute({
      sql: "UPDATE users SET google_sub = ?, auth_provider = 'google' WHERE id = ?",
      args: [profile.id, String(userRow.id)],
    });

    const refreshed = await db.execute({
      sql: "SELECT * FROM users WHERE id = ?",
      args: [String(userRow.id)],
    });
    userRow = refreshed.rows[0] as unknown as Record<string, unknown>;
    const mapped = mapUserRow(userRow);

    if (mapped.status === "BLOCKED") {
      return NextResponse.redirect(`${origin}/login?blocked=1`);
    }

    if (!mapped.phone || !mapped.birthDate || mapped.roles.length === 0) {
      const pendingToken = await new SignJWT({
        sub: mapped.id,
        email: mapped.email,
        name: mapped.name,
      })
        .setProtectedHeader({ alg: "HS256" })
        .setExpirationTime("30m")
        .sign(getSecretKey());

      cookieStore.set("raflow_google_pending", pendingToken, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 30,
      });

      const params = new URLSearchParams({
        complete_google: "1",
        name: mapped.name,
        email: mapped.email,
      });
      if (mapped.phone) params.set("phone", mapped.phone);
      if (mapped.birthDate) params.set("birthDate", mapped.birthDate);
      if (mapped.roles.length > 0) params.set("roles", mapped.roles.join(","));

      return NextResponse.redirect(`${origin}/login?${params.toString()}`);
    }

    if (mapped.status === "PENDING") {
      return NextResponse.redirect(`${origin}/login?pending=1`);
    }

    await setSessionCookie(mapped.id);
    return NextResponse.redirect(`${origin}/`);
  } catch {
    return NextResponse.redirect(`${origin}/login?oauth_error=unknown`);
  }
}
