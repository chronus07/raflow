import { NextResponse } from "next/server";
import { requireLeader } from "@/lib/auth";
import { getDb, listUsers } from "@/lib/db";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireLeader();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  try {
    const { id } = await context.params;
    const body = await request.json();
    const db = await getDb();

    const existingRes = await db.execute({
      sql: "SELECT id, access_level, status, roles_json FROM users WHERE id = ?",
      args: [id],
    });
    const existing = existingRes.rows[0];

    if (!existing) {
      return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });
    }

    if (id === auth.user.id && body.status === "BLOCKED") {
      return NextResponse.json(
        { error: "Você não pode bloquear sua própria conta de líder." },
        { status: 400 }
      );
    }

    const accessLevel = ["Líder", "Ministro", "Músico", "Som / Mídia"].includes(
      body.accessLevel
    )
      ? body.accessLevel
      : String(existing.access_level);

    const status = ["PENDING", "ACTIVE", "BLOCKED"].includes(body.status)
      ? body.status
      : String(existing.status);

    const rolesJson = Array.isArray(body.roles)
      ? JSON.stringify(body.roles.map(String))
      : String(existing.roles_json);

    await db.execute({
      sql: "UPDATE users SET access_level = ?, status = ?, roles_json = ? WHERE id = ?",
      args: [accessLevel, status, rolesJson, id],
    });

    return NextResponse.json({ users: await listUsers() });
  } catch {
    return NextResponse.json(
      { error: "Erro ao atualizar permissões do usuário." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireLeader();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  const { id } = await context.params;
  if (id === auth.user.id) {
    return NextResponse.json(
      { error: "Você não pode excluir sua própria conta." },
      { status: 400 }
    );
  }

  const db = await getDb();
  await db.execute({ sql: "DELETE FROM users WHERE id = ?", args: [id] });
  return NextResponse.json({ users: await listUsers() });
}
