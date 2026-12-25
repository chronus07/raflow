import { NextResponse } from "next/server";
import { requireLeader } from "@/lib/auth";
import { getAiScheduleCriteria, saveAiScheduleCriteria } from "@/lib/db";

export async function GET() {
  const auth = await requireLeader();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  const criteria = await getAiScheduleCriteria();
  return NextResponse.json({ criteria });
}

export async function PUT(request: Request) {
  const auth = await requireLeader();
  if (auth.error) {
    return NextResponse.json({ error: auth.error.message }, { status: auth.error.status });
  }

  try {
    const body = await request.json();
    const criteria = await saveAiScheduleCriteria(body?.criteria ?? body);
    return NextResponse.json({ criteria });
  } catch {
    return NextResponse.json(
      { error: "Erro ao salvar critérios da IA." },
      { status: 500 }
    );
  }
}
