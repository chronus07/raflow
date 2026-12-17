import { NextResponse } from "next/server";
import { requireLeader } from "@/lib/auth";
import { getDb, listCategories } from "@/lib/db";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireLeader();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  const { id } = await context.params;
  const db = await getDb();

  const allCats = await listCategories();
  if (allCats.length <= 1) {
    return NextResponse.json(
      { error: "É necessário manter pelo menos uma categoria no mural." },
      { status: 400 }
    );
  }

  const target = allCats.find((c) => c.id === id);
  if (!target) {
    return NextResponse.json({ error: "Categoria não encontrada." }, { status: 404 });
  }

  const fallback = allCats.find((c) => c.id !== id)!;
  await db.execute({
    sql: "UPDATE songs SET category = ? WHERE category = ?",
    args: [fallback.name, target.name],
  });
  await db.execute({
    sql: "DELETE FROM categories WHERE id = ?",
    args: [id],
  });

  return NextResponse.json({ categories: await listCategories() });
}
