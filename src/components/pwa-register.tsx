"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function installedAsApp() {
  return window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

function iosDevice() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function PwaRegister() {
  const [update, setUpdate] = useState<ServiceWorkerRegistration | null>(null);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [showIosInstall, setShowIosInstall] = useState(false);
  const online = useSyncExternalStore(
    (callback) => {
      window.addEventListener("online", callback);
      window.addEventListener("offline", callback);
      return () => {
        window.removeEventListener("online", callback);
        window.removeEventListener("offline", callback);
      };
    },
    () => navigator.onLine,
    () => true
  );
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js?v=2", { scope: "/", updateViaCache: "none" }).then((registration) => {
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          worker?.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) setUpdate(registration);
          });
        });
      });
    }
    const installHintTimer = window.setTimeout(() => {
      if (!installedAsApp() && sessionStorage.getItem("pwa-install-dismissed") !== "yes") {
        setShowIosInstall(iosDevice());
      }
    }, 0);
    const onInstallPrompt = (event: Event) => {
      event.preventDefault();
      if (!installedAsApp()) setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setShowIosInstall(false);
    };
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.clearTimeout(installHintTimer);
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  const offline = !online;
  return (
    <>
      {offline || update ? (
        <div className="network-toast" role="status">
          {offline ? "Você está offline. Os valores exibidos podem estar desatualizados." : "Uma nova versão está disponível."}
          {update ? (
            <button
              onClick={() => {
                update.waiting?.postMessage({ type: "SKIP_WAITING" });
                window.location.reload();
              }}
            >
              Atualizar
            </button>
          ) : null}
        </div>
      ) : null}
      {showIosInstall || installPrompt ? (
        <aside className="pwa-install-card" aria-label="Instalar Finança Clara">
          <div>
            <strong>Instale o Finança Clara</strong>
            {showIosInstall ? (
              <p>No Safari, toque em <b>Compartilhar</b> e depois em <b>Adicionar à Tela de Início</b>. Ative “Abrir como App Web” e toque em “Adicionar”.</p>
            ) : (
              <p>Use o app em tela cheia e abra mais rápido pelo seu celular.</p>
            )}
          </div>
          <div className="pwa-install-actions">
            {installPrompt ? (
              <button
                className="button primary small"
                onClick={async () => {
                  await installPrompt.prompt();
                  const choice = await installPrompt.userChoice;
                  if (choice.outcome === "accepted") setInstallPrompt(null);
                }}
              >
                Instalar
              </button>
            ) : null}
            <button
              className="link-button"
              onClick={() => {
                sessionStorage.setItem("pwa-install-dismissed", "yes");
                setInstallPrompt(null);
                setShowIosInstall(false);
              }}
              aria-label="Fechar instruções de instalação"
            >
              Agora não
            </button>
          </div>
        </aside>
      ) : null}
    </>
  );
}
