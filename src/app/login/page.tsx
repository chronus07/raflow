"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ALL_MINISTRY_ROLES } from "@/lib/types";
import { CheckCircle2, ShieldAlert } from "lucide-react";

function GoogleIcon() {
  return (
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
  );
}

function RoleCheckboxes({
  selected,
  onToggle,
}: {
  selected: string[];
  onToggle: (role: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {ALL_MINISTRY_ROLES.map((role) => {
        const checked = selected.includes(role);
        return (
          <label
            key={role}
            className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs cursor-pointer transition select-none ${
              checked
                ? "bg-[var(--primary)]/10 border-[var(--primary)] text-[var(--fg)] font-semibold"
                : "bg-[var(--surface)] border-[var(--border)] text-[var(--fg)] hover:opacity-90"
            }`}
          >
            <input
              type="checkbox"
              checked={checked}
              onChange={() => onToggle(role)}
              className="w-4 h-4 rounded accent-[var(--primary)] cursor-pointer"
            />
            <span>{role}</span>
          </label>
        );
      })}
    </div>
  );
}

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const isCompleteGoogle = searchParams.get("complete_google") === "1";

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
      return "Cadastro realizado! Agora aguarde a aprovação do líder e depois tente novamente logar.";
    }
    if (searchParams.get("google_unconfigured") === "1") {
      return "Para ativar o login Google, configure GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET nas variáveis de ambiente.";
    }
    return "";
  });

  // Login state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Register state
  const [regName, setRegName] = useState(() => searchParams.get("name") || "");
  const [regPhone, setRegPhone] = useState(() => searchParams.get("phone") || "");
  const [regBirthDate, setRegBirthDate] = useState(
    () => searchParams.get("birthDate") || ""
  );
  const [regEmail, setRegEmail] = useState(() => searchParams.get("email") || "");
  const [regPassword, setRegPassword] = useState("");
  const [regRoles, setRegRoles] = useState<string[]>(() => {
    const raw = searchParams.get("roles") || "";
    return raw ? raw.split(",").filter(Boolean) : [];
  });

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
          birthDate: regBirthDate,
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
          "Cadastro enviado! Agora aguarde a aprovação do líder e depois tente novamente logar."
      );
      setRegName("");
      setRegPhone("");
      setRegBirthDate("");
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

  async function handleCompleteGoogle(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/complete-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: regName,
          phone: regPhone,
          birthDate: regBirthDate,
          roles: regRoles,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Não foi possível concluir o cadastro.");
        return;
      }
      if (data.active) {
        router.push("/");
        router.refresh();
        return;
      }
      setInfoMsg(
        data.message ||
          "Cadastro concluído! Agora aguarde a aprovação do líder e depois tente novamente logar."
      );
      router.replace("/login?pending=1");
    } catch {
      setErrorMsg("Erro de conexão com o servidor.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-[var(--bg)]">
      <div className="w-full max-w-md bg-[var(--card)] border border-[var(--border)] rounded-2xl p-6 sm:p-8 shadow-sm">
        {/* Logo + RaFlow Name Only */}
        <div className="flex flex-col items-center text-center mb-6">
          <img
            src="/raflow-logo.jpg"
            alt="RaFlow"
            className="w-16 h-16 rounded-2xl object-cover border border-[var(--border)] shadow-md mb-3"
          />
          <h1 className="text-2xl font-bold tracking-tight">RaFlow</h1>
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

        {isCompleteGoogle ? (
          <form onSubmit={handleCompleteGoogle} className="space-y-3.5">
            <div className="text-center mb-2">
              <div className="text-sm font-bold">Complete seu cadastro</div>
              <div className="text-xs text-[var(--muted)]">{regEmail}</div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                Nome completo
              </label>
              <input
                type="text"
                required
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="Seu nome completo"
                className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Telefone (WhatsApp)
                </label>
                <input
                  type="tel"
                  required
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="(11) 99999-0000"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Data de nascimento
                </label>
                <input
                  type="date"
                  required
                  value={regBirthDate}
                  onChange={(e) => setRegBirthDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">
                Funções que você exerce no ministério
              </label>
              <RoleCheckboxes selected={regRoles} onToggle={toggleRole} />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] font-semibold text-sm hover:opacity-95 transition disabled:opacity-60"
            >
              {loading ? "Salvando..." : "Finalizar Cadastro"}
            </button>
          </form>
        ) : (
          <>
            {/* Mode Switcher */}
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
                Entrar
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
                Cadastrar
              </button>
            </div>

            {tab === "login" ? (
              <div className="space-y-4">
                <a
                  href="/api/auth/google"
                  className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:opacity-90 transition font-medium text-sm"
                >
                  <GoogleIcon />
                  Entrar com Google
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
                      placeholder="seuemail@gmail.com"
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
                    {loading ? "Entrando..." : "Entrar no RaFlow"}
                  </button>
                </form>
              </div>
            ) : (
              <div className="space-y-4">
                <a
                  href="/api/auth/google"
                  className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:opacity-90 transition font-medium text-sm"
                >
                  <GoogleIcon />
                  Cadastrar com Google
                </a>

                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-[var(--border)]" />
                  <span className="text-xs text-[var(--muted)]">
                    ou preencha seu cadastro por e-mail
                  </span>
                  <div className="h-px flex-1 bg-[var(--border)]" />
                </div>

                <form onSubmit={handleRegister} className="space-y-3">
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

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">
                        Telefone (WhatsApp)
                      </label>
                      <input
                        type="tel"
                        required
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="(11) 99999-0000"
                        className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">
                        Data de nascimento
                      </label>
                      <input
                        type="date"
                        required
                        value={regBirthDate}
                        onChange={(e) => setRegBirthDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">
                        E-mail
                      </label>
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
                        Senha (mín. 6)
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
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1.5">
                      Marque suas funções no ministério
                    </label>
                    <RoleCheckboxes selected={regRoles} onToggle={toggleRole} />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-xl bg-[var(--primary)] text-[var(--primary-fg)] font-semibold text-sm hover:opacity-95 transition disabled:opacity-60"
                  >
                    {loading ? "Enviando..." : "Enviar Cadastro"}
                  </button>
                </form>
              </div>
            )}
          </>
        )}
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
