import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb, mapUserRow } from "@/lib/db";
import { setSessionCookie } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    if (!email || !password) {
      return NextResponse.json(
        { error: "Informe e-mail e senha." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const res = await db.execute({
      sql: "SELECT * FROM users WHERE LOWER(email) = ?",
      args: [email],
    });
    const row = res.rows[0] as Record<string, unknown> | undefined;

    if (!row || !row.password_hash) {
      return NextResponse.json(
        { error: "E-mail ou senha inválidos." },
        { status: 401 }
      );
    }

    const valid = await bcrypt.compare(password, String(row.password_hash));
    if (!valid) {
      return NextResponse.json(
        { error: "E-mail ou senha inválidos." },
        { status: 401 }
      );
    }

    if (row.status === "PENDING") {
      return NextResponse.json(
        { error: "Seu cadastro ainda está pendente de aprovação pelo líder." },
        { status: 403 }
      );
    }

    if (row.status === "BLOCKED") {
      return NextResponse.json(
        { error: "Seu acesso foi bloqueado pela liderança." },
        { status: 403 }
      );
    }

    await setSessionCookie(String(row.id));
    return NextResponse.json({ user: mapUserRow(row) });
  } catch {
    return NextResponse.json(
      { error: "Erro interno ao realizar login." },
      { status: 500 }
    );
  }
}
