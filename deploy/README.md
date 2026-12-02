# Deploy nativo na VPS

O serviço roda como `financa-clara`, em `127.0.0.1:3001`, com SQLite persistente em `/var/lib/financa-clara/finance.db`. A publicação HTTPS é feita pelo Cloudflare Tunnel existente, sem expor a porta 3001.

Arquivos:

- `financa-clara.service`: aplicação Next.js.
- `financa-clara-backup.service` e `.timer`: backup diário do SQLite, com retenção de 14 dias.
- `scripts/backup.sh`: usa o comando seguro `.backup` do SQLite e gera SHA-256.

Verificações operacionais:

```bash
systemctl status --no-pager financa-clara financa-clara-backup.timer
curl --fail http://127.0.0.1:3001/api/health
journalctl -u financa-clara -n 100 --no-pager
```
