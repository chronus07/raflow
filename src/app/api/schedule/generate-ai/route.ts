import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireLeader } from "@/lib/auth";
import {
  getAiScheduleCriteria,
  listAvailability,
  listUsers,
  listWeeks,
} from "@/lib/db";
import {
  getRequiredMemberRole,
  isValidMonthId,
  NO_ROLE_VALUE,
  normalizeAiCriteria,
  ROLES_ORDER,
} from "@/lib/types";

export const maxDuration = 60;

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function extractExcludedMembers(
  instructions: string,
  members: Array<{ name: string }>
): Set<string> {
  const normalized = normalizeText(instructions || "");
  const excluded = new Set<string>();
  const regex =
    /\bnao\s+(?:escalar|colocar|incluir)\s+(?:a\s+|o\s+)?([^\n.,;]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(normalized)) !== null) {
    const targetSegment = match[1]
      .split(/\b(?:esse|este|neste|nesse|em|por|a pedido|porque|pois)\b/)[0]
      .trim();
    if (!targetSegment) continue;
    for (const m of members) {
      const parts = normalizeText(m.name)
        .split(/\s+/)
        .filter((p) => p.length >= 4);
      const first = parts[0] || "";
      if (
        first &&
        (targetSegment.includes(first) ||
          (first.length >= 5 && targetSegment.includes(first.slice(0, 5))))
      ) {
        excluded.add(m.name);
      }
    }
  }
  return excluded;
}

interface AiWeekOutput {
  weekId: string;
  roster: Record<string, string>;
  notes?: string;
}

interface AiScheduleResponse {
  summary: string;
  warnings: string[];
  weeks: AiWeekOutput[];
}

export async function POST(request: Request) {
  const auth = await requireLeader();
  if (auth.error) {
    return NextResponse.json(
      { error: auth.error.message },
      { status: auth.error.status }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY não configurada no servidor. Adicione a variável de ambiente na Vercel e no .env.local.",
      },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const rawMonth = String(body.monthId || "2027-01").trim();
    const monthId = isValidMonthId(rawMonth) ? rawMonth : "2027-01";

    const criteria = body.criteria
      ? normalizeAiCriteria(body.criteria)
      : await getAiScheduleCriteria();

    const [weeks, users, availList] = await Promise.all([
      listWeeks(monthId),
      listUsers(),
      listAvailability(),
    ]);

    const activeMembers = users.filter((u) => u.status === "ACTIVE");
    const targetWeeks = weeks.filter((w) => !w.guestMinistry);

    if (targetWeeks.length === 0) {
      return NextResponse.json(
        {
          error:
            "Não há cultos editáveis neste mês (todos estão marcados como Ministério de Louvor Convidado ou não há cultos cadastrados).",
        },
        { status: 400 }
      );
    }

    const isAvailable = (userId: string, weekId: string) => {
      const av = availList.find(
        (a) => a.userId === userId && a.weekId === weekId
      );
      return av ? av.thuOk && av.sunOk : true;
    };

    const excludedMembers = extractExcludedMembers(
      criteria.customInstructions,
      activeMembers
    );

    const weekContexts = targetWeeks.map((w) => {
      const activeRoles = ROLES_ORDER.filter(
        (role) => role !== "Backing 3" && w.roster[role] !== NO_ROLE_VALUE
      );

      const eligibleByRole: Record<string, string[]> = {};
      for (const role of activeRoles) {
        const reqRole = getRequiredMemberRole(role);
        eligibleByRole[role] = activeMembers
          .filter(
            (m) =>
              !excludedMembers.has(m.name) &&
              m.roles.includes(reqRole) &&
              isAvailable(m.id, w.id)
          )
          .map((m) => m.name);
      }

      return {
        weekId: w.id,
        label: w.label,
        title: w.title,
        serviceDate: w.serviceDate,
        rehearsalDate: w.rehearsalDate,
        activeRoles,
        eligibleByRole,
      };
    });

    const prompt = [
      "Você é o assistente de montagem de escalas do ministério de louvor Real Amor Music (portal RaFlow).",
      "Sua tarefa é montar a escala dos cultos do mês escolhendo APENAS nomes exatos presentes na lista `eligibleByRole` de cada função e semana.",
      "",
      "REGRAS IMPLÍCITAS OBRIGATÓRIAS (NUNCA VIOLAR):",
      "1. Para cada semana e função em `activeRoles`, escolha exatamente um nome da lista `eligibleByRole[funcao]` dessa semana, ou deixe \"\" se a lista estiver vazia.",
      "2. Nunca invente nomes e nunca escale alguém que esteja indisponível ou sem a função cadastrada (ou seja, nunca escale fora de `eligibleByRole`).",
      "3. Nunca escale a mesma pessoa em mais de 1 função no mesmo culto (ex.: nunca colocar a mesma pessoa no Teclado e no Baixo no mesmo dia, nem repetir em Backing 1 e 2).",
      "4. Nos vocais, escale apenas 1 Ministro e 2 Backings (Backing 1 e Backing 2); deixe Backing 3 vazio (\"\") para preenchimento manual em eventos especiais.",
      "5. FOLGA APÓS MINISTRAR: Sempre que alguém for escalado como 'Ministro' na semana N, dê FOLGA TOTAL a essa pessoa na semana N+1 (não a escale nem como Ministro, nem como Backing, nem como Instrumentista na semana N+1), a menos que não exista nenhum outro integrante disponível para a vaga ou que ela já tenha indisponibilidade marcada em outra semana.",
      "6. EQUILÍBRIO GERAL: Distribua as escalas entre todos os integrantes elegíveis (inclusive todos os Backings), evitando escalar a mesma pessoa em todas as semanas do mês.",
      "",
      "INTEGRANTES E FUNÇÕES CADASTRADAS (para associar apelidos/primeiros nomes):",
      ...activeMembers.map(
        (m) => `- "${m.name}" (funções: ${m.roles.join(", ") || "nenhuma"})`
      ),
      "",
      "PROMPT / CRITÉRIOS DEFINIDOS PELA LIDERANÇA (SIGA TODOS RIGOROSAMENTE):",
      criteria.customInstructions.trim()
        ? criteria.customInstructions.trim()
        : "Equilibrar a quantidade de escalas no mês entre os integrantes disponíveis e evitar semanas seguidas quando houver substituto.",
      "",
      "DADOS DOS CULTOS E DISPONIBILIDADES DO MÊS:",
      JSON.stringify(weekContexts, null, 2),
      "",
      "Responda em português do Brasil seguindo exatamente o schema JSON solicitado.",
    ].join("\n");

    const rosterProperties: Record<string, { type: string }> = {};
    for (const r of ROLES_ORDER) {
      rosterProperties[r] = { type: "string" };
    }

    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      input: prompt,
      store: false,
      generation_config: { thinking_level: "high" },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            summary: {
              type: "string",
              description:
                "Resumo curto em português explicando como a escala foi distribuída.",
            },
            warnings: {
              type: "array",
              items: { type: "string" },
              description:
                "Alertas sobre funções sem ninguém disponível ou compromissos feitos.",
            },
            weeks: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  weekId: { type: "string" },
                  roster: {
                    type: "object",
                    properties: rosterProperties,
                  },
                  notes: {
                    type: "string",
                    description: "Observação breve sobre este culto (opcional).",
                  },
                },
                required: ["weekId", "roster"],
              },
            },
          },
          required: ["summary", "warnings", "weeks"],
        },
      },
    });

    const rawText = interaction.output_text;
    if (!rawText) {
      return NextResponse.json(
        { error: "A IA não retornou resposta. Tente novamente." },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(rawText) as AiScheduleResponse;
    const validationWarnings = [...(parsed.warnings || [])];

    const sanitizedWeeks = targetWeeks.map((w) => {
      const aiWeek = (parsed.weeks || []).find((x) => x.weekId === w.id);
      const nextRoster: Record<string, string> = {};
      const usedInWeek = new Set<string>();

      for (const role of ROLES_ORDER) {
        if (w.roster[role] === NO_ROLE_VALUE) {
          nextRoster[role] = NO_ROLE_VALUE;
          continue;
        }
        if (role === "Backing 3") {
          nextRoster[role] = "";
          continue;
        }

        const candidate = String(aiWeek?.roster?.[role] || "").trim();
        if (!candidate) {
          nextRoster[role] = "";
          continue;
        }

        const reqRole = getRequiredMemberRole(role);
        const member = activeMembers.find(
          (m) =>
            !excludedMembers.has(m.name) &&
            m.name === candidate &&
            m.roles.includes(reqRole) &&
            isAvailable(m.id, w.id)
        );

        if (!member) {
          nextRoster[role] = "";
          validationWarnings.push(
            `${w.label} (${role}): "${candidate}" ignorado(a) por indisponibilidade ou falta da função.`
          );
          continue;
        }

        if (usedInWeek.has(member.name)) {
          nextRoster[role] = "";
          validationWarnings.push(
            `${w.label} (${role}): "${member.name}" já estava escalado(a) em outra função neste culto.`
          );
          continue;
        }
        usedInWeek.add(member.name);

        nextRoster[role] = member.name;
      }

      return {
        weekId: w.id,
        label: w.label,
        title: w.title,
        serviceDate: w.serviceDate,
        roster: nextRoster,
        notes: aiWeek?.notes || "",
      };
    });

    // Enforce rest week after serving as Ministro when a valid substitute exists
    const countTotalAssignments = (name: string) =>
      sanitizedWeeks.reduce(
        (acc, wk) =>
          acc +
          ROLES_ORDER.filter((r) => wk.roster[r] === name).length,
        0
      );

    for (let i = 1; i < sanitizedWeeks.length; i++) {
      const prevMinister = sanitizedWeeks[i - 1].roster.Ministro;
      if (!prevMinister || prevMinister === NO_ROLE_VALUE) continue;

      const prevMemberObj = activeMembers.find((m) => m.name === prevMinister);
      const hasUnavailInMonth = prevMemberObj
        ? targetWeeks.some((tw) => !isAvailable(prevMemberObj.id, tw.id))
        : false;
      if (hasUnavailInMonth) continue;

      const currWeek = sanitizedWeeks[i];
      const usedCurr = new Set(
        ROLES_ORDER.map((r) => currWeek.roster[r]).filter(
          (v) => v && v !== NO_ROLE_VALUE
        )
      );

      for (const role of ROLES_ORDER) {
        if (currWeek.roster[role] !== prevMinister) continue;
        const reqRole = getRequiredMemberRole(role);
        const candidates = activeMembers
          .filter(
            (m) =>
              m.name !== prevMinister &&
              !excludedMembers.has(m.name) &&
              m.roles.includes(reqRole) &&
              isAvailable(m.id, currWeek.weekId) &&
              !usedCurr.has(m.name)
          )
          .sort((a, b) => countTotalAssignments(a.name) - countTotalAssignments(b.name));

        if (candidates.length > 0) {
          const sub = candidates[0];
          usedCurr.delete(prevMinister);
          usedCurr.add(sub.name);
          currWeek.roster[role] = sub.name;
        }
      }
    }

    return NextResponse.json({
      preview: {
        summary: parsed.summary || "Escala gerada com sucesso pela IA.",
        warnings: Array.from(new Set(validationWarnings)),
        weeks: sanitizedWeeks,
      },
    });
  } catch (err) {
    console.error("Erro ao gerar escala com IA:", err);
    return NextResponse.json(
      { error: "Erro ao consultar a IA Gemini para gerar a escala." },
      { status: 500 }
    );
  }
}
