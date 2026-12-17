import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { jwtVerify } from "jose";
import { getDb, mapUserRow } from "@/lib/db";
import { setSessionCookie } from "@/lib/auth";

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET || "raflow-dev-fallback-secret-change-me";
  return new TextEncoder().encode(secret);
}

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const pendingToken = cookieStore.get("raflow_google_pending")?.value;
    if (!pendingToken) {
      return NextResponse.json(
        { error: "Sessão de cadastro Google expirada. Clique em Continuar com Google novamente." },
        { status: 401 }
      );
    }

    const { payload } = await jwtVerify(pendingToken, getSecretKey());
    const userId = typeof payload.sub === "string" ? payload.sub : "";
    if (!userId) {
      return NextResponse.json({ error: "Token inválido." }, { status: 401 });
    }

    const body = await request.json();
    const name = String(body.name || "").trim();
    const phone = String(body.phone || "").trim();
    const birthDate = String(body.birthDate || "").trim();
    const roles: string[] = Array.isArray(body.roles) ? body.roles.map(String) : [];

    if (!name || !phone || !birthDate) {
      return NextResponse.json(
        { error: "Preencha nome completo, telefone e data de nascimento." },
        { status: 400 }
      );
    }

    if (roles.length === 0) {
      return NextResponse.json(
        { error: "Marque pelo menos uma função no ministério." },
        { status: 400 }
      );
    }

    const db = await getDb();
    await db.execute({
      sql: "UPDATE users SET name = ?, phone = ?, birth_date = ?, roles_json = ? WHERE id = ?",
      args: [name, phone, birthDate, JSON.stringify(roles), userId],
    });

    cookieStore.delete("raflow_google_pending");

    const res = await db.execute({
      sql: "SELECT * FROM users WHERE id = ?",
      args: [userId],
    });
    const row = res.rows[0] as Record<string, unknown> | undefined;
    if (!row) {
      return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });
    }

    const user = mapUserRow(row);
    if (user.status === "ACTIVE") {
      await setSessionCookie(user.id);
      return NextResponse.json({ user, active: true });
    }

    return NextResponse.json({
      user,
      active: false,
      message: "Cadastro concluído! Agora aguarde a aprovação do líder e depois tente novamente logar.",
    });
  } catch {
    return NextResponse.json(
      { error: "Erro ao concluir cadastro." },
      { status: 500 }
    );
  }
}
