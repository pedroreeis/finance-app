import { LockKeyhole } from "lucide-react";
import { redirect } from "next/navigation";
import { isAuthenticated, passwordHashIsConfigured } from "@/lib/auth";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await isAuthenticated()) redirect("/dashboard");
  const { error } = await searchParams;
  const message =
    error === "blocked"
      ? "Muitas tentativas. Aguarde 15 minutos e tente novamente."
      : error === "config"
        ? "O hash da senha está ausente ou foi alterado pelo arquivo de ambiente. Gere-o novamente e copie a linha completa."
      : error === "invalid"
        ? "Senha incorreta."
        : null;
  const hasPasswordHash = passwordHashIsConfigured();
  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="brand login-brand">
          <span className="brand-mark">F</span>
          <span><strong>Finança Clara</strong><small>Gestão financeira pessoal</small></span>
        </div>
        <div className="login-copy">
          <span className="eyebrow">Acesso privado</span>
          <h1>Seu patrimônio começa com clareza.</h1>
          <p>Entre para acompanhar contas, cartões, compromissos e orçamento em um só lugar.</p>
        </div>
        <form action="/api/auth/login" method="post" className="login-form">
          <label htmlFor="password">Senha</label>
          <div className="input-with-icon"><LockKeyhole size={18} /><input id="password" name="password" type="password" autoComplete="current-password" required autoFocus /></div>
          {message ? <p className="form-error" role="alert">{message}</p> : null}
          {!hasPasswordHash ? <p className="form-warning">Defina um APP_PASSWORD_HASH válido antes do primeiro acesso.</p> : null}
          <button className="button primary" type="submit">Entrar</button>
        </form>
        <p className="security-note">Sessão protegida por cookie HttpOnly. Nenhum dado financeiro é salvo no navegador.</p>
      </section>
      <aside className="login-aside" aria-hidden="true">
        <div className="aside-stat"><span>Visão mensal</span><strong>Planeje antes de pagar.</strong></div>
        <div className="aside-lines"><i /><i /><i /><i /><i /></div>
      </aside>
    </main>
  );
}
