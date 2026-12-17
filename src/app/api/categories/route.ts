import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { requireActiveUser } from "@/lib/auth";
import { getDb, listCategories } from "@/lib/db";

const ALLOWED_BADGES = [
  "badge-success",
  "badge-info",
  "badge-purple",
  "badge-warning",
  "badge-danger",
];

export async function POST(request: Request) {
  const auth = await requireActiveUser();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  if (auth.user.accessLevel !== "Líder" && auth.user.accessLevel !== "Ministro") {
    return NextResponse.json(
      { error: "Apenas Líderes e Ministros podem cadastrar categorias." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const name = String(body.name || "").trim();
    const badgeClass = ALLOWED_BADGES.includes(String(body.badgeClass))
      ? String(body.badgeClass)
      : "badge-info";

    if (!name) {
      return NextResponse.json(
        { error: "Informe o nome da categoria." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const existing = await db.execute({
      sql: "SELECT id FROM categories WHERE LOWER(name) = LOWER(?)",
      args: [name],
    });
    if (existing.rows.length > 0) {
      return NextResponse.json(
        { error: "Já existe uma categoria com este nome." },
        { status: 409 }
      );
    }

    const maxRes = await db.execute(
      "SELECT COALESCE(MAX(sort_order), 0) as maxOrder FROM categories"
    );
    const maxOrder = Number(maxRes.rows[0]?.maxOrder ?? 0);
    const id = "cat_" + crypto.randomUUID().slice(0, 8);

    await db.execute({
      sql: "INSERT INTO categories (id, name, badge_class, sort_order) VALUES (?, ?, ?, ?)",
      args: [id, name, badgeClass, maxOrder + 1],
    });

    return NextResponse.json(
      { categories: await listCategories() },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Erro ao criar categoria." },
      { status: 500 }
    );
  }
}
