import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { getDb, mapUserRow } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const phone = String(body.phone || "").trim();
    const birthDate = String(body.birthDate || "").trim();
    const password = String(body.password || "");
    const roles: string[] = Array.isArray(body.roles) ? body.roles.map(String) : [];

    if (!name || !phone || !birthDate || !email || !password) {
      return NextResponse.json(
        { error: "Preencha nome, telefone, data de nascimento, e-mail e senha." },
        { status: 400 }
      );
    }

    if (roles.length === 0) {
      return NextResponse.json(
        { error: "Marque pelo menos uma função no ministério." },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: "A senha deve ter pelo menos 6 caracteres." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const existingRes = await db.execute({
      sql: "SELECT id FROM users WHERE LOWER(email) = ?",
      args: [email],
    });

    if (existingRes.rows.length > 0) {
      return NextResponse.json(
        { error: "Já existe um cadastro com este e-mail." },
        { status: 409 }
      );
    }

    const id = "u_" + crypto.randomUUID().slice(0, 8);
    const passwordHash = await bcrypt.hash(password, 10);
    const now = new Date().toISOString();

    await db.execute({
      sql: `INSERT INTO users (id, name, email, phone, birth_date, password_hash, auth_provider, roles_json, access_level, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 'email', ?, 'Membro', 'PENDING', ?)`,
      args: [id, name, email, phone, birthDate, passwordHash, JSON.stringify(roles), now],
    });

    const createdRes = await db.execute({
      sql: "SELECT * FROM users WHERE id = ?",
      args: [id],
    });

    return NextResponse.json(
      {
        user: mapUserRow(createdRes.rows[0] as unknown as Record<string, unknown>),
        message: "Cadastro enviado! Agora aguarde a aprovação do líder e depois tente novamente logar.",
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Erro ao enviar solicitação de cadastro." },
      { status: 500 }
    );
  }
}
