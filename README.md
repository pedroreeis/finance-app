# Finança Clara

Aplicação financeira pessoal single-user com Next.js, SQLite e integração server-side com Pluggy/Meu Pluggy. Valores monetários são persistidos em centavos inteiros. Categorias, conciliações e recomendações usam regras determinísticas.

## Configuração

Requisitos: Node.js 22+ e npm.

```bash
npm install
copy .env.example .env
npm run password:hash -- "sua-senha-com-10-ou-mais-caracteres"
npm run db:migrate
npm run dev
```

O comando imprime uma linha `APP_PASSWORD_HASH=...` pronta para arquivos `.env`: copie a linha completa, incluindo as barras antes de cada `$`. Em painéis de hospedagem, use o valor sem essas barras. Gere também um `SESSION_SECRET` aleatório com pelo menos 32 caracteres e reinicie o servidor depois de alterar o ambiente. O app abre em `http://localhost:3000`.

Após cinco senhas incorretas, o acesso fica bloqueado por 15 minutos. Em acesso administrativo à VPS, use `npm run auth:unlock` para remover somente as tentativas malsucedidas e liberar o login imediatamente.

Variáveis obrigatórias em produção:

- `APP_PASSWORD_HASH`: hash bcrypt criado pelo comando acima.
- `SESSION_SECRET`: segredo longo e aleatório para assinar sessões.
- `DATABASE_PATH`: caminho persistente do SQLite, por exemplo `./data/finance.db`.
- `PUBLIC_BASE_URL`: URL pública HTTPS.

Para a integração bancária, preencha `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` e `PLUGGY_WEBHOOK_SECRET`. `TZ`, `APP_LOCALE` e `APP_CURRENCY` possuem padrões brasileiros.

O conector MeuPluggy usa OAuth e exige que `PUBLIC_BASE_URL` seja uma URL HTTPS pública; `localhost` não pode receber o retorno da autorização. Valide credenciais, Connect Token e o estado do conector com `npm run pluggy:check`.

## Uso

- Meu Pluggy: abra **Conexões** e use **Conectar novo banco** uma vez para cada banco autorizado no Meu Pluggy. Também é possível registrar um `itemId` existente, inclusive quando `GET /v2/items` está desabilitado.
- Sincronização: use o botão da conexão ou execute `npm run sync`. O comando importa os dados já disponíveis no proxy; não força atualização bancária upstream.
- Webhooks: execute `npm run pluggy:webhooks` para cadastrar ou atualizar de forma idempotente os eventos usados pelo app. As chamadas usam `https://seu-dominio/api/webhooks/pluggy` e o header `X-Pluggy-Webhook-Secret` com o mesmo valor de `PLUGGY_WEBHOOK_SECRET`.
- Planilha: em **Configurações → Migração da planilha**, selecione o XLSX, revise o preview e confirme. A importação é transacional.
- Backup: em **Configurações → Backup e exportação**, baixe JSON completo, CSV ou XLSX consolidado.

## Qualidade e produção

```bash
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run build
```

VPS nativa, sem Docker:

```bash
systemctl status financa-clara
curl --fail http://127.0.0.1:3001/api/health
```

Os artefatos de `systemd` e backup estão em `deploy/`. O banco deve ficar em armazenamento persistente e nunca dentro de uma release descartável. Docker permanece apenas como alternativa opcional; a instalação recomendada nesta VPS é Node.js nativo atrás de proxy ou Cloudflare Tunnel.
