"use client";

import React, { useState } from "react";
import {
  ALL_MINISTRY_ROLES,
  type AccessLevel,
  type PublicUser,
} from "@/lib/types";
import { Check, Eye, Trash2, X } from "lucide-react";

function formatDateBr(value?: string): string {
  if (!value) return "Não informado";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString("pt-BR");
  }
  return value;
}

function formatDateTimeBr(value?: string): string {
  if (!value) return "Não informado";
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return value;
}

interface AccessTabProps {
  currentUser: PublicUser;
  members: PublicUser[];
  pendingUsers: PublicUser[];
  blockedUsers: PublicUser[];
  onUpdated: () => Promise<void>;
  onToast: (msg: string) => void;
}

export default function AccessTab({
  currentUser,
  members,
  pendingUsers,
  blockedUsers,
  onUpdated,
  onToast,
}: AccessTabProps) {
  const [search, setSearch] = useState("");
  const [approveRoles, setApproveRoles] = useState<Record<string, AccessLevel>>(
    {}
  );
  const [editingRolesUser, setEditingRolesUser] = useState<PublicUser | null>(
    null
  );
  const [draftRoles, setDraftRoles] = useState<string[]>([]);
  const [deletingUser, setDeletingUser] = useState<PublicUser | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [viewingMember, setViewingMember] = useState<PublicUser | null>(null);

  async function patchUser(
    id: string,
    payload: { accessLevel?: AccessLevel; status?: string; roles?: string[] }
  ) {
    try {
      const res = await fetch(`/api/users/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Erro ao atualizar usuário.");
        return false;
      }
      await onUpdated();
      return true;
    } catch {
      onToast("Erro de conexão.");
      return false;
    }
  }

  async function rejectUser(id: string) {
    try {
      const res = await fetch(`/api/users/${id}`, { method: "DELETE" });
      if (res.ok) {
        await onUpdated();
        onToast("Solicitação recusada e removida.");
      }
    } catch {
      onToast("Erro ao recusar solicitação.");
    }
  }

  async function deleteUserAccount(userToDelete: PublicUser) {
    setDeleting(true);
    try {
      const res = await fetch(`/api/users/${userToDelete.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Erro ao excluir cadastro.");
        return;
      }
      setDeletingUser(null);
      await onUpdated();
      onToast(`Cadastro de ${userToDelete.name} excluído.`);
    } catch {
      onToast("Erro de conexão ao excluir cadastro.");
    } finally {
      setDeleting(false);
    }
  }

  const allManaged = [...members, ...blockedUsers].filter(
    (u) =>
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">Gestão de Membros</h2>
          <p className="text-sm text-[var(--muted)]">
            Aprove novos integrantes que se cadastraram por E-mail/Senha ou
            Google, ajuste funções e defina permissões.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="badge-warning px-3 py-1.5 rounded-xl text-xs font-semibold">
            {pendingUsers.length} pendente(s)
          </span>
          <span className="badge-success px-3 py-1.5 rounded-xl text-xs font-semibold">
            {members.length} ativo(s)
          </span>
        </div>
      </div>

      {/* Pending Queue */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5">
        <h3 className="text-sm font-bold mb-3">
          Solicitações Aguardando Aprovação
        </h3>
        {pendingUsers.length === 0 ? (
          <div className="text-xs text-[var(--muted)] py-2">
            Nenhuma solicitação pendente no momento.
          </div>
        ) : (
          <div className="space-y-3">
            {pendingUsers.map((p) => {
              const chosenLevel = approveRoles[p.id] || "Membro";
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold">{p.name}</span>
                      <span className="badge-info px-2 py-0.5 rounded-md text-xs">
                        {p.authProvider === "google" ? "Google" : "E-mail/Senha"}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--muted)] mt-0.5">
                      {p.email}
                      {p.phone ? ` • ${p.phone}` : ""}
                      {p.birthDate ? ` • Nasc: ${p.birthDate}` : ""} • Funções:{" "}
                      {p.roles.length ? p.roles.join(", ") : "Não informado"}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={chosenLevel}
                      onChange={(e) =>
                        setApproveRoles((prev) => ({
                          ...prev,
                          [p.id]: e.target.value as AccessLevel,
                        }))
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs"
                    >
                      <option value="Membro">Membro</option>
                      <option value="Líder">Líder</option>
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await patchUser(p.id, {
                          status: "ACTIVE",
                          accessLevel: chosenLevel,
                        });
                        if (ok)
                          onToast(`${p.name} aprovado(a) como ${chosenLevel}!`);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Aprovar
                    </button>
                    <button
                      type="button"
                      onClick={() => rejectUser(p.id)}
                      className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs text-rose-500 hover:bg-rose-500/10"
                    >
                      Recusar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Members Table */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-bold">Membros Cadastrados</h3>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar membro..."
            className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs"
          />
        </div>
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-[var(--border)] text-xs text-[var(--muted)]">
              <th className="py-2.5 pr-4 font-medium">Integrante</th>
              <th className="py-2.5 pr-4 font-medium">Login</th>
              <th className="py-2.5 pr-4 font-medium">Funções no Ministério</th>
              <th className="py-2.5 pr-4 font-medium">Permissão</th>
              <th className="py-2.5 pr-4 font-medium">Status</th>
              <th className="py-2.5 text-right font-medium">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)] text-sm">
            {allManaged.map((m) => (
              <tr key={m.id}>
                <td className="py-3 pr-4">
                  <div className="font-semibold text-sm">{m.name}</div>
                  <div className="text-xs text-[var(--muted)]">{m.email}</div>
                  <div className="text-[11px] text-[var(--muted)] mt-0.5">
                    {m.phone || "Sem telefone"} • Nasc:{" "}
                    {formatDateBr(m.birthDate)}
                  </div>
                </td>
                <td className="py-3 pr-4">
                  <span className="badge-info px-2 py-0.5 rounded-md text-xs">
                    {m.authProvider === "google" ? "Google" : "E-mail/Senha"}
                  </span>
                </td>
                <td className="py-3 pr-4 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[var(--muted)]">
                      {m.roles.join(", ") || "Nenhuma"}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRolesUser(m);
                        setDraftRoles(m.roles);
                      }}
                      className="text-[var(--primary)] font-semibold hover:underline"
                    >
                      Editar
                    </button>
                  </div>
                </td>
                <td className="py-3 pr-4">
                  <select
                    value={m.accessLevel}
                    onChange={async (e) => {
                      const val = e.target.value as AccessLevel;
                      const ok = await patchUser(m.id, { accessLevel: val });
                      if (ok)
                        onToast(`Permissão de ${m.name} alterada para ${val}`);
                    }}
                    className="px-2 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs"
                  >
                    <option value="Líder">Líder</option>
                    <option value="Membro">Membro</option>
                  </select>
                </td>
                <td className="py-3 pr-4">
                  <span
                    className={`${
                      m.status === "ACTIVE" ? "badge-success" : "badge-danger"
                    } px-2 py-0.5 rounded-full text-xs font-medium`}
                  >
                    {m.status === "ACTIVE" ? "Ativo" : "Bloqueado"}
                  </span>
                </td>
                <td className="py-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setViewingMember(m)}
                      title="Ver dados cadastrais completos"
                      className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card)]"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Dados
                    </button>
                    {m.id !== currentUser.id && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            const nextStatus =
                              m.status === "ACTIVE" ? "BLOCKED" : "ACTIVE";
                            const ok = await patchUser(m.id, { status: nextStatus });
                            if (ok)
                              onToast(
                                `${m.name} ${
                                  nextStatus === "ACTIVE"
                                    ? "reativado(a)"
                                    : "bloqueado(a)"
                                }!`
                              );
                          }}
                          className="text-xs font-medium px-2.5 py-1 rounded-lg border border-[var(--border)] hover:opacity-80"
                        >
                          {m.status === "ACTIVE" ? "Bloquear" : "Reativar"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingUser(m)}
                          title="Excluir cadastro"
                          className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Excluir
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Modal: Confirmar Exclusão */}
      {deletingUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-md space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Excluir cadastro</h3>
              <button
                type="button"
                onClick={() => setDeletingUser(null)}
                className="p-1 text-[var(--muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[var(--muted)]">
              Tem certeza que deseja excluir permanentemente o cadastro de{" "}
              <strong className="text-[var(--fg)]">{deletingUser.name}</strong>{" "}
              ({deletingUser.email})? Ele também será removido das escalas em
              que estiver alocado.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeletingUser(null)}
                className="px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => deleteUserAccount(deletingUser)}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? "Excluindo..." : "Confirmar Exclusão"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Editar Funções do Membro */}
      {editingRolesUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-md space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                Funções — {editingRolesUser.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRolesUser(null)}
                className="p-1 text-[var(--muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {ALL_MINISTRY_ROLES.map((r) => {
                const active = draftRoles.includes(r);
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() =>
                      setDraftRoles((prev) =>
                        prev.includes(r)
                          ? prev.filter((x) => x !== r)
                          : [...prev, r]
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs border transition ${
                      active
                        ? "bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)] font-semibold"
                        : "bg-[var(--surface)] border-[var(--border)]"
                    }`}
                  >
                    {r}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={async () => {
                const ok = await patchUser(editingRolesUser.id, {
                  roles: draftRoles,
                });
                if (ok) {
                  setEditingRolesUser(null);
                  onToast("Funções atualizadas!");
                }
              }}
              className="w-full py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
            >
              Salvar Funções
            </button>
          </div>
        </div>
      )}

      {/* Modal: Dados Cadastrais do Membro */}
      {viewingMember && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-lg space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">Dados Cadastrais</h3>
                <p className="text-xs text-[var(--muted)]">
                  Informações registradas pelo integrante no cadastro
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingMember(null)}
                className="p-1 text-[var(--muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-[var(--muted)] mb-0.5">Nome completo</div>
                <div className="font-semibold text-sm">{viewingMember.name}</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-[var(--muted)] mb-0.5">E-mail</div>
                <div className="font-semibold break-all">
                  {viewingMember.email}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-[var(--muted)] mb-0.5">
                  Telefone / WhatsApp
                </div>
                <div className="font-semibold">
                  {viewingMember.phone || "Não informado"}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-[var(--muted)] mb-0.5">
                  Data de nascimento
                </div>
                <div className="font-semibold">
                  {formatDateBr(viewingMember.birthDate)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-[var(--muted)] mb-0.5">Tipo de login</div>
                <div className="font-semibold">
                  {viewingMember.authProvider === "google"
                    ? "Google"
                    : "E-mail/Senha"}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-[var(--muted)] mb-0.5">Permissão</div>
                <div className="font-semibold">{viewingMember.accessLevel}</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-[var(--muted)] mb-0.5">Status</div>
                <div className="font-semibold">
                  {viewingMember.status === "ACTIVE"
                    ? "Ativo"
                    : viewingMember.status === "PENDING"
                      ? "Pendente"
                      : "Bloqueado"}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-[var(--muted)] mb-0.5">
                  Data do cadastro
                </div>
                <div className="font-semibold">
                  {formatDateTimeBr(viewingMember.createdAt)}
                </div>
              </div>
              <div className="sm:col-span-2 p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-[var(--muted)] mb-1.5">
                  Funções no Ministério
                </div>
                {viewingMember.roles.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {viewingMember.roles.map((r) => (
                      <span
                        key={r}
                        className="px-2 py-0.5 rounded-md bg-[var(--card)] border border-[var(--border)] text-xs font-medium"
                      >
                        {r}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="text-[var(--muted)]">
                    Nenhuma função informada
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setViewingMember(null)}
                className="px-4 py-2 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-semibold"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
