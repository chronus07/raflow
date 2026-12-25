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

    const weekContexts = targetWeeks.map((w) => {
      const backingLimit = criteria.defaultBackingCount;
      const activeRoles = ROLES_ORDER.filter((role) => {
        if (w.roster[role] === NO_ROLE_VALUE) return false;
        if (role === "Backing 2" && backingLimit < 2) return false;
        if (role === "Backing 3" && backingLimit < 3) return false;
        return true;
      });

      const eligibleByRole: Record<string, string[]> = {};
      for (const role of activeRoles) {
        const reqRole = getRequiredMemberRole(role);
        eligibleByRole[role] = activeMembers
          .filter((m) => m.roles.includes(reqRole) && isAvailable(m.id, w.id))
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
      "REGRAS OBRIGATÓRIAS (NUNCA VIOLAR):",
      "1. Para cada semana e função em `activeRoles`, escolha exatamente um nome da lista `eligibleByRole[funcao]` dessa semana, ou deixe \"\" se a lista estiver vazia.",
      "2. Nunca invente nomes e nunca escale alguém fora de `eligibleByRole`.",
      "3. Nunca repita a mesma pessoa em `Backing 1`, `Backing 2` e `Backing 3` no mesmo culto.",
      "",
      "CRITÉRIOS DE PREFERÊNCIA DEFINIDOS PELA LIDERANÇA:",
      `- Equilibrar quantidade de escalas no mês entre os integrantes disponíveis: ${criteria.balanceMonthly ? "SIM" : "NÃO"}`,
      `- Evitar escalar a mesma pessoa em semanas seguidas (quando houver substituto): ${criteria.avoidConsecutiveWeeks ? "SIM" : "NÃO"}`,
      `- Máximo de 1 função por integrante no mesmo culto: ${criteria.maxOneRolePerService ? "SIM (só dobrar se não houver ninguém disponível)" : "NÃO (pode acumular funções se necessário)"}`,
      `- Quantidade padrão de Backings por culto: ${criteria.defaultBackingCount}`,
      criteria.customInstructions.trim()
        ? `- Instruções personalizadas da liderança:\n${criteria.customInstructions.trim()}`
        : "- Sem instruções personalizadas adicionais.",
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
      model: "gemini-3.8-flash",
      input: prompt,
      store: false,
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
      const usedBackings = new Set<string>();

      for (const role of ROLES_ORDER) {
        if (w.roster[role] === NO_ROLE_VALUE) {
          nextRoster[role] = NO_ROLE_VALUE;
          continue;
        }
        if (
          (role === "Backing 2" && criteria.defaultBackingCount < 2) ||
          (role === "Backing 3" && criteria.defaultBackingCount < 3)
        ) {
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
            m.name === candidate &&
            m.roles.includes(reqRole) &&
            isAvailable(m.id, w.id)
        );

        if (!member) {
          nextRoster[role] = "";
          validationWarnings.push(
            `${w.label} (${role}): sugestão "${candidate}" ignorada por indisponibilidade ou falta da função.`
          );
          continue;
        }

        if (role.startsWith("Backing")) {
          if (usedBackings.has(member.name)) {
            nextRoster[role] = "";
            continue;
          }
          usedBackings.add(member.name);
        }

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
