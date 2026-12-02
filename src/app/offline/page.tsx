export default function OfflinePage() {
  return (
    <main className="offline-page">
      <span className="brand-mark">F</span>
      <h1>Você está offline</h1>
      <p>O app abriu somente o shell seguro. Reconecte-se para consultar valores atualizados.</p>
      <a className="button primary" href="/dashboard">Tentar novamente</a>
    </main>
  );
}
