"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  CreditCard,
  Landmark,
  LayoutDashboard,
  Lightbulb,
  Menu,
  PiggyBank,
  Settings,
  Unplug
} from "lucide-react";
import { ThemeToggle } from "./theme-toggle";
import { ResponsiveSheet } from "./responsive-sheet";

const navigation = [
  { href: "/dashboard", label: "Visão geral", icon: LayoutDashboard, mobile: true },
  { href: "/transacoes", label: "Transações", icon: ArrowLeftRight, mobile: true },
  { href: "/contas-a-pagar", label: "A pagar", icon: CreditCard, mobile: true },
  { href: "/contas", label: "Contas", icon: Landmark, mobile: true },
  { href: "/orcamentos", label: "Orçamentos", icon: PiggyBank },
  { href: "/recomendacoes", label: "Recomendações", icon: Lightbulb },
  { href: "/relatorios", label: "Relatórios", icon: BarChart3 },
  { href: "/conexoes", label: "Conexões", icon: Unplug },
  { href: "/configuracoes", label: "Configurações", icon: Settings }
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const moreActive = navigation.some((item) => !item.mobile && path.startsWith(item.href));
  return (
    <div className="app-frame">
      <aside className="sidebar">
        <Link className="brand" href="/dashboard" aria-label="Finança Clara">
          <span className="brand-mark">F</span>
          <span>
            <strong>Finança Clara</strong>
            <small>Seu dinheiro, com contexto</small>
          </span>
        </Link>
        <nav className="side-nav" aria-label="Navegação principal">
          {navigation.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className={path.startsWith(href) ? "active" : ""}>
              <Icon size={19} />
              {label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="private-chip">Dados locais e privados</span>
          <ThemeToggle />
        </div>
      </aside>
      <main className="main-content">{children}</main>
      <nav className="mobile-nav" aria-label="Navegação móvel">
        {navigation
          .filter((item) => item.mobile)
          .map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className={path.startsWith(href) ? "active" : ""}>
              <Icon size={21} />
              <span>{label}</span>
            </Link>
          ))}
        <ResponsiveSheet
          key={path}
          title="Mais"
          description="Outras áreas e preferências do aplicativo."
          triggerClassName={moreActive ? "active" : ""}
          trigger={
            <>
              <Menu size={21} />
              <span>Mais</span>
            </>
          }
        >
          <nav className="sheet-navigation" aria-label="Mais opções">
            {navigation
              .filter((item) => !item.mobile)
              .map(({ href, label, icon: Icon }) => (
                <Link key={href} href={href} className={path.startsWith(href) ? "active" : ""}>
                  <Icon size={20} />
                  {label}
                </Link>
              ))}
          </nav>
          <div className="sheet-theme">
            <span>Aparência</span>
            <ThemeToggle />
          </div>
        </ResponsiveSheet>
      </nav>
    </div>
  );
}
