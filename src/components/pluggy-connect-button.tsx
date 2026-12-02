"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import type { PluggyConnectProps } from "react-pluggy-connect";

const PluggyConnect = dynamic<PluggyConnectProps>(
  () => import("react-pluggy-connect").then((module) => module.PluggyConnect),
  { ssr: false, loading: () => <p className="subtle">Carregando conexão segura…</p> }
);

type Item = Parameters<NonNullable<PluggyConnectProps["onSuccess"]>>[0]["item"];
type RegisterableItem = Item | { id: string };

function asRecord(value: unknown) {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function existingItemIds(error: unknown) {
  const root = asRecord(error);
  const data = asRecord(root?.data);
  const nestedData = asRecord(data?.data);
  const candidates = [root?.items, data?.items, nestedData?.items];

  return [
    ...new Set(
      candidates
        .flatMap((value) => (Array.isArray(value) ? value : []))
        .filter((value): value is string => typeof value === "string" && value.length > 0)
    )
  ];
}

async function registerItem(item: RegisterableItem) {
  const response = await fetch("/api/pluggy/items", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ item })
  });
  const data = await response.json();
  return { response, data };
}

export function PluggyConnectButton({ includeSandbox = false }: { includeSandbox?: boolean }) {
  const [token, setToken] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function prepare() {
    setMessage("Preparando conexão segura…");
    const response = await fetch("/api/pluggy/connect-token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}"
    });
    const data = await response.json();
    if (!response.ok) {
      setMessage(data.error || "Não foi possível iniciar.");
      return;
    }
    setToken(data.accessToken);
    setMessage("");
  }

  if (!token) {
    return (
      <div>
        <button className="button primary" onClick={prepare}>Conectar novo banco</button>
        {message ? <p className="subtle">{message}</p> : null}
      </div>
    );
  }

  return (
    <div className="pluggy-widget">
      <PluggyConnect
        connectToken={token}
        includeSandbox={includeSandbox}
        forceOauthInBrowser
        onSuccess={async ({ item }) => {
          setMessage("Conexão criada. Importando dados…");
          const { response, data } = await registerItem(item);
          setMessage(response.ok ? "Conexão salva com sucesso." : data.error || "Conexão salva; sincronize novamente em instantes.");
          setToken(null);
          window.location.reload();
        }}
        onError={async (error) => {
          const item = error.data?.item;
          if (item?.id) await registerItem(item).catch(() => null);
          const duplicateIds = existingItemIds(error);
          if (error.message?.includes("ITEM_USER_ALREADY_EXISTS") || duplicateIds.length) {
            if (duplicateIds[0]) {
              setMessage("Conexão existente encontrada. Recuperando o vínculo…");
              const { response } = await registerItem({ id: duplicateIds[0] });
              setToken(null);
              if (response.ok) {
                window.location.reload();
                return;
              }
            }
            setToken(null);
            setMessage("Esta conta já está conectada à aplicação na Pluggy. Copie o Item ID no Dashboard Pluggy e use “Registrar itemId existente”.");
            return;
          }
          const status = item?.executionStatus ? ` Código: ${item.executionStatus}.` : "";
          const reference = item?.id ? ` Item: ${item.id}.` : "";
          setMessage(`${error.message || "A conexão não foi concluída."}${status}${reference}`);
        }}
        onLoadError={(error) => setMessage(`Não foi possível carregar o Connect: ${error.message}`)}
      />
      {message ? <p className="form-error" role="alert">{message}</p> : null}
    </div>
  );
}
