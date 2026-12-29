"use client";

import React, { useMemo, useState } from "react";
import {
  formatMonthLabel,
  getEffectiveMinister,
  isRoleFilled,
  isRoleOmitted,
  NO_ROLE_LABEL,
  NO_ROLE_VALUE,
  ROLES_ORDER,
  type PublicUser,
  type SongItem,
  type WeekSchedule,
} from "@/lib/types";
import MonthSwitcher from "./MonthSwitcher";
import { Copy, ExternalLink, ListMusic, Share2, X } from "lucide-react";

interface OverviewTabProps {
  user: PublicUser;
  monthId: string;
  loadingMonth: boolean;
  onChangeMonth: (nextMonthId: string) => void;
  weeks: WeekSchedule[];
  songs: SongItem[];
  members: PublicUser[];
  onEditWeek: (weekId: string) => void;
  onToast: (msg: string) => void;
}

function levelBadgeClass(level: string) {
  if (level === "Dominada") return "badge-success";
  if (level === "Em Ensaio") return "badge-warning";
  return "badge-purple";
}

export default function OverviewTab({
  user,
  monthId,
  loadingMonth,
  onChangeMonth,
  weeks,
  songs,
  members,
  onEditWeek,
  onToast,
}: OverviewTabProps) {
  const [mode, setMode] = useState<"byDay" | "matrix">("byDay");
  const [highlightMember, setHighlightMember] = useState<string>("all");
  const [showWhatsappModal, setShowWhatsappModal] = useState(false);

  const isLeader = user.accessLevel === "Líder";
  const isSelf = (name?: string) => Boolean(name && name === user.name);

  const stats = useMemo(() => {
    const counts: Record<string, number> = {};
    members.forEach((m) => {
      counts[m.name] = 0;
    });

    let totalFilled = 0;
    let totalSlots = 0;
    const uniquePeople = new Set<string>();
    const songUsageMap: Record<
      string,
      Array<{
        weekLabel: string;
        serviceDate: string;
        minister: string;
        key: string;
      }>
    > = {};

    weeks.forEach((w) => {
      if (!w.guestMinistry) {
        const peopleInWeek = new Set<string>();
        ROLES_ORDER.forEach((r) => {
          const person = w.roster[r];
          if (person !== NO_ROLE_VALUE) {
            totalSlots++;
          }
          if (isRoleFilled(person)) {
            totalFilled++;
            uniquePeople.add(person);
            peopleInWeek.add(person);
          }
        });
        peopleInWeek.forEach((p) => {
          counts[p] = (counts[p] || 0) + 1;
        });
      }

      const effectiveMin = getEffectiveMinister(w);
      w.setlist.forEach((entry) => {
        const sg = songs.find((s) => s.id === entry.songId);
        if (!sg) return;
        if (!songUsageMap[entry.songId]) songUsageMap[entry.songId] = [];
        const songMin = entry.minister || effectiveMin;
        const matchKey = songMin
          ? sg?.keys.find((k) => k.minister === songMin)
          : undefined;
        songUsageMap[entry.songId].push({
          weekLabel: w.label,
          serviceDate: w.serviceDate,
          minister: songMin || "A definir",
          key: matchKey ? matchKey.key : sg?.keys[0]?.key || "—",
        });
      });
    });

    return {
      counts,
      totalFilled,
      totalSlots,
      uniquePeopleCount: uniquePeople.size,
      songUsageMap,
      uniqueSongIds: Object.keys(songUsageMap),
    };
  }, [weeks, songs, members]);

  const ROLE_EMOJI: Record<string, string> = {
    Ministro: "🎤",
    "Backing 1": "🎙️",
    "Backing 2": "🎙️",
    "Backing 3": "🎙️",
    Violão: "🎸",
    Guitarra: "⚡",
    Teclado: "🎹",
    Baixo: "🔊",
    Bateria: "🥁",
  };

  const whatsappText = useMemo(() => {
    const lines = [
      `🔥 *ESCALA & REPERTÓRIO — ${formatMonthLabel(monthId).toUpperCase()}* 🙌`,
      "_Família Real Amor Music, já está no ar a nossa escala do mês! Vamos nos preparar com excelência, oração e unidade para servir ao Senhor._ 🎶✨",
    ];
    weeks.forEach((w) => {
      lines.push("");
      lines.push("━━━━━━━━━━━━━━━━━━━━");
      lines.push(`📅 *${w.label.toUpperCase()} • ${w.title}*`);
      lines.push(`🗓️ *Culto:* ${w.serviceDate} às ${w.serviceTime}`);
      lines.push(`🎸 *Ensaio:* ${w.rehearsalDate} às ${w.rehearsalTime}`);
      lines.push("");
      if (w.guestMinistry) {
        lines.push("🌟 *Ministério de Louvor Convidado:*");
        lines.push(`🙏 ${w.guestMinistry}`);
      } else {
        lines.push("👥 *Equipe Escalada:*");
        ROLES_ORDER.forEach((r) => {
          const val = w.roster[r];
          if (isRoleFilled(val)) {
            const emoji = ROLE_EMOJI[r] || "🎵";
            lines.push(`${emoji} ${r}: ${val}`);
          } else if (!val) {
            const guestForRole = w.guests.find((g) => g.role === r);
            if (guestForRole) {
              const emoji = ROLE_EMOJI[r] || "🎵";
              lines.push(`${emoji} ${r}: ${guestForRole.name} (Convidado)`);
            }
          }
        });
        if (w.guests.length > 0) {
          lines.push(
            `✨ Convidados: ${w.guests
              .map((g) => `${g.name} (${g.role})`)
              .join(", ")}`
          );
        }
      }
      lines.push("");
      lines.push("🎵 *Repertório do Culto:*");
      if (w.setlist.length === 0) {
        lines.push("A definir");
      } else {
        w.setlist.forEach((entry, idx) => {
          if (entry.customTitle) {
            lines.push(`${idx + 1}. ${entry.customTitle}`);
            return;
          }
          const sg = songs.find((s) => s.id === entry.songId);
          if (!sg) return;
          const songMin = entry.minister || getEffectiveMinister(w);
          const mk = songMin
            ? sg.keys.find((k) => k.minister === songMin)
            : undefined;
          const tomStr = mk ? `*Tom: ${mk.key}*` : "*Sem tom*";
          const minStr = songMin ? ` (Min: ${songMin.split(" ")[0]})` : "";
          lines.push(`${idx + 1}. ${sg.title} — ${tomStr}${minStr}`);
        });
      }
      if (w.moisesUrl) {
        lines.push("");
        lines.push("🎧 *Playlist no Moises para ensaiar:*");
        lines.push(`👉 ${w.moisesUrl}`);
      }
    });
    lines.push("");
    lines.push("━━━━━━━━━━━━━━━━━━━━");
    lines.push("💡 *Lembretes importantes:*");
    lines.push(
      "✅ Confira suas datas e ensaie com antecedência pelo Moises!"
    );
    lines.push("⚠️ Qualquer imprevisto, avise a liderança o quanto antes.");
    lines.push(
      "📲 Dúvidas ou indisponibilidades para o próximo mês: acesse o portal RaFlow!"
    );
    lines.push("");
    lines.push(
      '_"Tudo quanto fizerdes, fazei-o de todo o coração, como ao Senhor." (Colossenses 3:23)_ ❤️🔥'
    );
    return lines.join("\n");
  }, [weeks, songs, monthId]);

  async function copyWhatsapp() {
    try {
      await navigator.clipboard.writeText(whatsappText);
      onToast("Resumo copiado para colar no WhatsApp!");
      setShowWhatsappModal(false);
    } catch {
      onToast("Selecione o texto e copie manualmente.");
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5">
        <div>
          <div className="flex flex-wrap items-center gap-3 mb-1">
            <h2 className="text-xl font-bold">
              Visão Geral do Mês — {formatMonthLabel(monthId)}
            </h2>
            <MonthSwitcher
              monthId={monthId}
              loading={loadingMonth}
              onChangeMonth={onChangeMonth}
            />
          </div>
          <p className="text-sm text-[var(--muted)]">
            Veja cada dia de culto separado com os{" "}
            <strong>integrantes escalados</strong> e o{" "}
            <strong>repertório específico daquele dia</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-[var(--surface)] border border-[var(--border)] rounded-xl p-1">
            <button
              type="button"
              onClick={() => setMode("byDay")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                mode === "byDay"
                  ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                  : "text-[var(--muted)]"
              }`}
            >
              Por Dia de Culto
            </button>
            <button
              type="button"
              onClick={() => setMode("matrix")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                mode === "matrix"
                  ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                  : "text-[var(--muted)]"
              }`}
            >
              Quadro Comparativo
            </button>
          </div>

          <select
            value={highlightMember}
            onChange={(e) => setHighlightMember(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs"
          >
            <option value="all">Destacar integrante: Todos</option>
            {members.map((m) => (
              <option key={m.id} value={m.name}>
                Destacar: {m.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowWhatsappModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold hover:opacity-95 transition"
          >
            <Share2 className="w-3.5 h-3.5" />
            Exportar WhatsApp
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4">
          <div className="text-xs text-[var(--muted)]">Dias de culto no mês</div>
          <div className="text-2xl font-bold mt-1">{weeks.length} cultos</div>
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4">
          <div className="text-xs text-[var(--muted)]">
            Músicas únicas no mês
          </div>
          <div className="text-2xl font-bold mt-1">
            {stats.uniqueSongIds.length} músicas
          </div>
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4">
          <div className="text-xs text-[var(--muted)]">Pessoas escaladas</div>
          <div className="text-2xl font-bold mt-1">
            {stats.uniquePeopleCount} integrantes
          </div>
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4">
          <div className="text-xs text-[var(--muted)]">Vagas preenchidas</div>
          <div className="text-2xl font-bold mt-1 text-emerald-500">
            {stats.totalFilled}/{stats.totalSlots}
          </div>
        </div>
      </div>

      {/* Participation counts */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4">
        <div className="text-xs font-semibold text-[var(--muted)] mb-2">
          Participações no mês por integrante (clique para destacar nos dias)
        </div>
        <div className="flex flex-wrap gap-2">
          {Object.entries(stats.counts).map(([name, cnt]) => {
            const active = highlightMember === name;
            const self = isSelf(name);
            return (
              <button
                key={name}
                type="button"
                onClick={() =>
                  setHighlightMember((prev) => (prev === name ? "all" : name))
                }
                className={`px-3 py-1.5 rounded-xl border text-xs flex items-center gap-2 transition ${
                  active
                    ? "bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]"
                    : self
                      ? "bg-[var(--primary)]/10 border-[var(--primary)]/50 text-[var(--fg)] hover:opacity-85"
                      : "bg-[var(--surface)] border-[var(--border)] hover:opacity-85"
                }`}
              >
                <span className="font-medium">
                  {name}
                  {self ? " (Você)" : ""}
                </span>
                <span className="font-bold">{cnt}x</span>
              </button>
            );
          })}
        </div>
      </div>

      {mode === "byDay" ? (
        <div className="space-y-4">
          {weeks.map((w) => {
            const requiredWeek = ROLES_ORDER.filter(
              (r) => w.roster[r] !== NO_ROLE_VALUE
            ).length;
            const filledWeek = ROLES_ORDER.filter(
              (r) =>
                isRoleFilled(w.roster[r]) ||
                w.guests.some((g) => g.role === r)
            ).length;
            const effectiveMinister = getEffectiveMinister(w);
            const hasSelf =
              !w.guestMinistry && ROLES_ORDER.some((r) => isSelf(w.roster[r]));
            const hasHl =
              highlightMember !== "all" &&
              ROLES_ORDER.some((r) => w.roster[r] === highlightMember);
            const dimmed = highlightMember !== "all" && !hasHl;

            return (
              <div
                key={w.id}
                className={`bg-[var(--card)] border rounded-2xl p-5 transition ${
                  hasHl
                    ? "border-[var(--primary)]"
                    : hasSelf
                      ? "border-[var(--primary)]/50"
                      : "border-[var(--border)]"
                } ${dimmed ? "opacity-55" : ""}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-[var(--border)]">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="px-3 py-1 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-bold">
                      {w.label} • {w.serviceDate}
                    </span>
                    <div>
                      <h3 className="text-base font-bold leading-tight">
                        {w.title} ({w.serviceTime})
                      </h3>
                      <div className="text-xs text-[var(--muted)]">
                        Ensaio: {w.rehearsalDate} às {w.rehearsalTime}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {hasSelf && (
                      <span className="badge-success px-2.5 py-1 rounded-full text-xs font-bold">
                        Você está escalado(a)
                      </span>
                    )}
                    <span className="badge-info px-2.5 py-1 rounded-full text-xs font-semibold">
                      {w.guestMinistry
                        ? "Ministério Convidado"
                        : `${filledWeek}/${requiredWeek} escalados`}
                    </span>
                    <span className="badge-purple px-2.5 py-1 rounded-full text-xs font-semibold">
                      {w.setlist.length} músicas
                    </span>
                    {isLeader && (
                      <button
                        type="button"
                        onClick={() => onEditWeek(w.id)}
                        className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:opacity-85 text-xs font-medium"
                      >
                        Editar dia
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Escalados do Dia */}
                  <div className="lg:col-span-6 space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                      Integrantes Escalados ({w.serviceDate})
                    </div>
                    {w.guestMinistry ? (
                      <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--primary)]/40 space-y-1">
                        <span className="badge-purple inline-block px-2 py-0.5 rounded text-[11px] font-semibold">
                          Ministério de Louvor Convidado
                        </span>
                        <div className="text-sm font-bold text-[var(--fg)]">
                          {w.guestMinistry}
                        </div>
                      </div>
                    ) : (
                      <>
                        {w.guests.length > 0 && (
                          <div className="p-3 rounded-xl bg-[var(--primary)]/10 border border-[var(--primary)]/40 space-y-1.5">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--primary)]">
                              Convidados em Destaque
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {w.guests.map((g, i) => (
                                <span
                                  key={`${g.name}-${i}`}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--primary)]/30 text-xs shadow-xs"
                                >
                                  <strong className="font-bold text-[var(--fg)]">
                                    {g.name}
                                  </strong>
                                  <span className="badge-purple px-1.5 py-0.5 rounded text-[11px] font-semibold">
                                    {g.role}
                                  </span>
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ROLES_ORDER.map((role) => {
                        const person = w.roster[role];
                        const guestForRole = !person
                          ? w.guests.find((g) => g.role === role)
                          : undefined;
                        const isHl =
                          highlightMember !== "all"
                            ? person === highlightMember
                            : isSelf(person);
                        return (
                          <div
                            key={role}
                            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${
                              isHl
                                ? "bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]"
                                : "bg-[var(--surface)] border-[var(--border)]"
                            }`}
                          >
                            <span
                              className={`text-xs font-medium ${
                                isHl ? "opacity-90" : "text-[var(--muted)]"
                              }`}
                            >
                              {role}
                            </span>
                            {isRoleOmitted(person) ? (
                              <span className="text-xs text-[var(--muted)] italic">
                                {NO_ROLE_LABEL}
                              </span>
                            ) : person ? (
                              <span className="text-xs font-bold">{person}</span>
                            ) : guestForRole ? (
                              <span className="text-xs font-bold text-[var(--primary)]">
                                {guestForRole.name} (Convidado)
                              </span>
                            ) : (
                              <span className="text-xs text-[var(--muted)] italic">
                                {NO_ROLE_LABEL}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                      </>
                    )}
                  </div>

                  {/* Repertório do Dia */}
                  <div className="lg:col-span-6 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                        Repertório do Dia ({w.serviceDate})
                      </div>
                      <div className="text-xs text-[var(--muted)]">
                        Ministro Principal:{" "}
                        <strong className="text-[var(--fg)]">
                          {effectiveMinister || "A definir"}
                        </strong>
                      </div>
                    </div>

                    {w.setlist.length === 0 ? (
                      <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--muted)]">
                        Nenhuma música selecionada para este culto ainda.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {w.setlist.map((entry, idx) => {
                          const sg = songs.find((s) => s.id === entry.songId);
                          if (entry.customTitle) {
                            return (
                              <div
                                key={`${entry.songId}-${idx}`}
                                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]"
                              >
                                <div className="flex items-center gap-2.5">
                                  <span className="w-6 h-6 rounded-md bg-[var(--card)] border border-[var(--border)] text-xs font-bold flex items-center justify-center shrink-0">
                                    {idx + 1}
                                  </span>
                                  <div className="text-sm font-semibold leading-tight">
                                    {entry.customTitle}
                                  </div>
                                </div>
                                <span className="badge-purple px-2 py-0.5 rounded-md text-xs font-medium">
                                  Convidado
                                </span>
                              </div>
                            );
                          }
                          if (!sg) return null;
                          const songMin = entry.minister || effectiveMinister;
                          const mk = songMin
                            ? sg.keys.find((k) => k.minister === songMin)
                            : undefined;
                          return (
                            <div
                              key={`${entry.songId}-${idx}`}
                              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]"
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="w-6 h-6 rounded-md bg-[var(--card)] border border-[var(--border)] text-xs font-bold flex items-center justify-center shrink-0">
                                  {idx + 1}
                                </span>
                                <div>
                                  <div className="text-sm font-semibold leading-tight">
                                    {sg.title}
                                  </div>
                                  <div className="text-xs text-[var(--muted)]">
                                    {sg.artist} • Ministro:{" "}
                                    <strong
                                      className={
                                        isSelf(songMin)
                                          ? "text-[var(--primary)]"
                                          : "text-[var(--fg)]"
                                      }
                                    >
                                      {songMin || "A definir"}
                                    </strong>
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`${
                                    mk ? "badge-info" : "badge-warning"
                                  } px-2.5 py-0.5 rounded-md text-xs font-bold`}
                                >
                                  {mk ? `Tom: ${mk.key}` : "Sem tom"}
                                </span>
                                <span
                                  className={`${levelBadgeClass(
                                    sg.level
                                  )} px-2 py-0.5 rounded-md text-xs font-medium`}
                                >
                                  {sg.level}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {w.moisesUrl && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                        <div className="min-w-0 flex-1">
                          <div className="inline-flex items-center gap-1.5 text-xs font-bold">
                            <ListMusic className="w-3.5 h-3.5 text-[var(--primary)]" />
                            Playlist do Moises
                          </div>
                          <a
                            href={w.moisesUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block text-xs text-[var(--primary)] hover:underline truncate mt-0.5"
                          >
                            {w.moisesUrl}
                          </a>
                        </div>
                        <a
                          href={w.moisesUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold hover:opacity-90 shrink-0"
                        >
                          Abrir Playlist
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 overflow-x-auto">
            <h3 className="text-base font-bold mb-3">
              Quadro Comparativo de Escalados
            </h3>
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs text-[var(--muted)]">
                  <th className="py-2.5 pr-4 font-medium w-32">Função</th>
                  {weeks.map((w) => (
                    <th key={w.id} className="py-2.5 px-3 font-medium">
                      <div className="font-bold text-[var(--fg)]">
                        {w.label} • {w.serviceDate}
                      </div>
                      <div className="text-xs text-[var(--muted)]">
                        Ensaio {w.rehearsalDate}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] text-sm">
                {ROLES_ORDER.map((role) => (
                  <tr key={role}>
                    <td className="py-3 pr-4 text-xs font-semibold text-[var(--muted)]">
                      {role}
                    </td>
                    {weeks.map((w) => {
                      const person = w.roster[role];
                      const guestForRole = !person
                        ? w.guests.find((g) => g.role === role)
                        : undefined;
                      const isHl =
                        highlightMember !== "all"
                          ? person === highlightMember
                          : isSelf(person);
                      const dimmed =
                        highlightMember !== "all" &&
                        person &&
                        person !== highlightMember;
                      return (
                        <td key={w.id} className="py-3 px-3">
                          {w.guestMinistry ? (
                            role === "Ministro" ? (
                              <span className="badge-purple inline-block px-2.5 py-1 rounded-lg text-xs font-semibold">
                                {w.guestMinistry}
                              </span>
                            ) : (
                              <span className="text-xs text-[var(--muted)]">
                                —
                              </span>
                            )
                          ) : isRoleOmitted(person) ? (
                            <span className="inline-block px-2 py-0.5 rounded-md text-xs bg-[var(--surface)] text-[var(--muted)] border border-[var(--border)] italic">
                              {NO_ROLE_LABEL}
                            </span>
                          ) : person ? (
                            <span
                              className={`inline-block px-2.5 py-1 rounded-lg text-xs font-medium ${
                                isHl
                                  ? "bg-[var(--primary)] text-[var(--primary-fg)] font-semibold"
                                  : "bg-[var(--surface)] border border-[var(--border)]"
                              } ${dimmed ? "opacity-40" : ""}`}
                            >
                              {person}
                            </span>
                          ) : guestForRole ? (
                            <span className="badge-purple inline-block px-2 py-0.5 rounded-md text-xs font-semibold">
                              {guestForRole.name} (Convidado)
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded-md text-xs bg-[var(--surface)] text-[var(--muted)] border border-[var(--border)] italic">
                              {NO_ROLE_LABEL}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {weeks.some((w) => w.guests.length > 0) && (
                  <tr>
                    <td className="py-3 pr-4 text-xs font-semibold text-[var(--muted)]">
                      Convidados
                    </td>
                    {weeks.map((w) => (
                      <td key={w.id} className="py-3 px-3">
                        {w.guests.length > 0 ? (
                          <div className="flex flex-col gap-1">
                            {w.guests.map((g, i) => (
                              <span
                                key={`${g.name}-${i}`}
                                className="inline-block px-2 py-0.5 rounded-md text-xs bg-[var(--surface)] border border-[var(--border)]"
                              >
                                {g.name} ({g.role})
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-[var(--muted)]">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold">
                  Repertório Consolidado do Mês
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  Músicas escolhidas no mês com os respectivos dias e tons
                </p>
              </div>
              <span className="badge-info px-2.5 py-1 rounded-full text-xs font-medium">
                {stats.uniqueSongIds.length} músicas no mês
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {stats.uniqueSongIds.map((songId) => {
                const sg = songs.find((s) => s.id === songId);
                if (!sg) return null;
                const usages = stats.songUsageMap[songId];
                return (
                  <div
                    key={songId}
                    className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold">{sg.title}</div>
                        <div className="text-xs text-[var(--muted)]">
                          {sg.artist}
                        </div>
                      </div>
                      <span
                        className={`${levelBadgeClass(
                          sg.level
                        )} px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0`}
                      >
                        {sg.level}
                      </span>
                    </div>
                    <div className="space-y-1.5 pt-2 border-t border-[var(--border)]">
                      {usages.map((u, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs"
                        >
                          <span>
                            <strong>{u.weekLabel}</strong> ({u.serviceDate}) •{" "}
                            {u.minister.split(" ")[0]}
                          </span>
                          <span className="badge-info px-2 py-0.5 rounded font-bold">
                            Tom: {u.key}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Export Modal */}
      {showWhatsappModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-lg space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                Resumo da Escala e Repertório (WhatsApp)
              </h3>
              <button
                type="button"
                onClick={() => setShowWhatsappModal(false)}
                className="p-1 text-[var(--muted)] hover:text-[var(--fg)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              readOnly
              rows={12}
              value={whatsappText}
              className="w-full p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-mono"
            />
            <button
              type="button"
              onClick={copyWhatsapp}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar Texto
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
