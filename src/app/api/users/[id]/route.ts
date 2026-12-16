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
    const db = getDb();

    const existing = db
      .prepare("SELECT id, access_level, status, roles_json FROM users WHERE id = ?")
      .get(id) as
      | { id: string; access_level: string; status: string; roles_json: string }
      | undefined;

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
      : existing.access_level;

    const status = ["PENDING", "ACTIVE", "BLOCKED"].includes(body.status)
      ? body.status
      : existing.status;

    const rolesJson = Array.isArray(body.roles)
      ? JSON.stringify(body.roles.map(String))
      : existing.roles_json;

    db.prepare(
      "UPDATE users SET access_level = ?, status = ?, roles_json = ? WHERE id = ?"
    ).run(accessLevel, status, rolesJson, id);

    return NextResponse.json({ users: listUsers() });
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

  const db = getDb();
  db.prepare("DELETE FROM users WHERE id = ?").run(id);
  return NextResponse.json({ users: listUsers() });
}
