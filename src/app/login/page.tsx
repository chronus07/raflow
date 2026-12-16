"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ALL_MINISTRY_ROLES } from "@/lib/types";
import { CheckCircle2, ShieldAlert, KeyRound } from "lucide-react";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [tab, setTab] = useState<"login" | "register">("login");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>(() => {
    if (searchParams.get("blocked") === "1") {
      return "Seu acesso foi bloqueado pela liderança.";
    }
    if (searchParams.get("oauth_error")) {
      return "Não foi possível concluir o login com o Google. Tente novamente.";
    }
    return "";
  });

  const [infoMsg, setInfoMsg] = useState<string>(() => {
    if (searchParams.get("pending") === "1") {
      return "Seu cadastro via Google foi registrado e está aguardando aprovação do líder.";
    }
    if (searchParams.get("google_unconfigured") === "1") {
      return "Login Google pronto no servidor! Para ativar com sua conta Google, preencha GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no arquivo .env.local.";
    }
    return "";
  });

  // Login state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Register state
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regRoles, setRegRoles] = useState<string[]>([]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Falha ao entrar.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setErrorMsg("Erro de conexão com o servidor.");
    } finally {
      setLoading(false);
    }
  }

  async function quickDemoLogin(demoEmail: string) {
    setErrorMsg("");
    setInfoMsg("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: demoEmail, password: "123456" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Falha ao entrar.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setErrorMsg("Erro de conexão.");
    } finally {
      setLoading(false);
    }
  }

  function toggleRole(role: string) {
    setRegRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: regName,
          phone: regPhone,
          email: regEmail,
          password: regPassword,
          roles: regRoles,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Não foi possível enviar o cadastro.");
        return;
      }
      setInfoMsg(
        data.message ||
          "Cadastro enviado! Aguarde a aprovação do líder para liberar seu acesso."
      );
      setRegName("");
      setRegPhone("");
      setRegEmail("");
      setRegPassword("");
      setRegRoles([]);
      setTab("login");
    } catch {
      setErrorMsg("Erro de conexão com o servidor.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-[var(--bg)]">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Left Presentation */}
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-5">
              <img
                src="/raflow-logo.jpg"
                alt="RaFlow"
                className="w-11 h-11 rounded-xl object-cover border border-[var(--border)] shadow-sm"
              />
              <div>
                <div className="text-base font-bold leading-tight">RaFlow</div>
                <div className="text-xs text-[var(--muted)]">
                  Ministério de Louvor • Portal Oficial
                </div>
              </div>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold leading-tight mb-3">
              Gestão de escalas, ensaios e repertório do ministério.
            </h1>
            <p className="text-sm text-[var(--muted)] mb-6">
              Acesso controlado pela liderança. Entre com sua conta Google ou
              e-mail cadastrado.
            </p>

            <div className="space-y-3">
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <span className="w-7 h-7 rounded-lg badge-success flex items-center justify-center text-xs font-bold shrink-0">
                  1
                </span>
                <div>
                  <div className="text-sm font-semibold">
                    Disponibilidade semanal (Quinta + Domingo)
                  </div>
                  <div className="text-xs text-[var(--muted)]">
                    Só fica apto para a escala quem pode participar do ensaio na
                    quinta e do culto no domingo.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <span className="w-7 h-7 rounded-lg badge-info flex items-center justify-center text-xs font-bold shrink-0">
                  2
                </span>
                <div>
                  <div className="text-sm font-semibold">
                    Visão Geral por Dia de Culto
                  </div>
                  <div className="text-xs text-[var(--muted)]">
                    Veja quem foi escalado e o repertório de cada culto em um só
                    lugar.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <span className="w-7 h-7 rounded-lg badge-purple flex items-center justify-center text-xs font-bold shrink-0">
                  3
                </span>
                <div>
                  <div className="text-sm font-semibold">
                    Mural de Repertório estilo Figma
                  </div>
                  <div className="text-xs text-[var(--muted)]">
                    Organize músicas em um quadro visual com tom por ministro e
                    nível de domínio.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Local Demo Access */}
          <div className="mt-6 pt-5 border-t border-[var(--border)]">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)] mb-2.5">
              <KeyRound className="w-3.5 h-3.5" />
              Acesso rápido para testar agora (senha padrão: 123456)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => quickDemoLogin("ana@igreja.org")}
                className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:opacity-90 text-left transition"
              >
                <div className="text-xs font-bold">Ana Silva (Líder)</div>
                <div className="text-xs text-[var(--muted)]">
                  Monta escalas + aprova acessos
                </div>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => quickDemoLogin("lucas@igreja.org")}
                className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:opacity-90 text-left transition"
              >
                <div className="text-xs font-bold">
                  Lucas Mendes (Integrante)
                </div>
                <div className="text-xs text-[var(--muted)]">
                  Indisponibilidade + visão mensal
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 sm:p-8 flex flex-col justify-center">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--surface)] border border-[var(--border)] mb-5">
            <button
              type="button"
              onClick={() => {
                setTab("login");
                setErrorMsg("");
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition ${
                tab === "login"
                  ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                  : "text-[var(--muted)]"
              }`}
            >
              Entrar na conta
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("register");
                setErrorMsg("");
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition ${
                tab === "register"
                  ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                  : "text-[var(--muted)]"
              }`}
            >
              Solicitar cadastro
            </button>
          </div>

          {errorMsg && (
            <div className="mb-4 p-3 rounded-xl badge-danger text-xs flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 p-3 rounded-xl badge-info text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {tab === "login" ? (
            <div className="space-y-4">
              <a
                href="/api/auth/google"
                className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:opacity-90 transition font-medium text-sm"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-2H12z"
                  />
                  <path
                    fill="#34A853"
                    d="M3.6 7.4l3.2 2.3C7.7 7.6 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.6 7.4z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M12 21.5c2.6 0 4.8-.9 6.4-2.4l-3-2.4c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5C4.8 19.3 8.1 21.5 12 21.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M21.1 12.2c0-.6-.1-1.1-.2-2H12v3.9h5.5c-.3 1.4-1.1 2.4-2.1 3.1l3 2.4c1.8-1.6 2.7-4.1 2.7-7.4z"
                  />
                </svg>
                Continuar com Google
              </a>

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-[var(--border)]" />
                <span className="text-xs text-[var(--muted)]">
                  ou com e-mail e senha
                </span>
                <div className="h-px flex-1 bg-[var(--border)]" />
              </div>

              <form onSubmit={handleLogin} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium mb-1.5">
                    E-mail
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seuemail@igreja.org"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm focus:outline-none focus:border-[var(--primary)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1.5">
                    Senha
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm focus:outline-none focus:border-[var(--primary)]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] font-semibold text-sm hover:opacity-95 transition disabled:opacity-60"
                >
                  {loading ? "Entrando..." : "Entrar no Portal"}
                </button>
              </form>
            </div>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Nome completo
                  </label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Ex: Gabriel Costa"
                    className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    WhatsApp
                  </label>
                  <input
                    type="text"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="(11) 99999-0000"
                    className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">E-mail</label>
                <input
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="gabriel@gmail.com"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Senha (mínimo 6 caracteres)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Crie uma senha"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1.5">
                  Suas funções no ministério
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_MINISTRY_ROLES.map((role) => {
                    const active = regRoles.includes(role);
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => toggleRole(role)}
                        className={`px-2.5 py-1 rounded-lg text-xs border transition ${
                          active
                            ? "bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)] font-semibold"
                            : "bg-[var(--surface)] border-[var(--border)]"
                        }`}
                      >
                        {role}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-3 rounded-xl badge-warning text-xs">
                Seu cadastro fica como <strong>Pendente</strong> até o líder
                aprovar e liberar seu acesso.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="submit"
                  disabled={loading}
                  className="py-2.5 px-3 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] font-semibold text-xs hover:opacity-95 transition"
                >
                  {loading ? "Enviando..." : "Enviar Cadastro"}
                </button>
                <a
                  href="/api/auth/google"
                  className="py-2.5 px-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:opacity-90 font-medium text-xs transition text-center"
                >
                  Solicitar com Google
                </a>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-[var(--muted)]">
          Carregando...
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
