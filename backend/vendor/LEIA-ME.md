# vendor/mifit

Cópia enxuta do [Jenwein/mifit](https://github.com/Jenwein/mifit) (licença MIT,
ver `LICENSE` e `THIRD_PARTY_NOTICES`), tirada do commit
`0fe503ccefe41da928f343e3ad021c399304b5b7` (01/12/2026). É a versão revisada em
02/12/2026.

**Não atualizar sem revisar de novo** os arquivos de login e rede
(`auth/qr.py`, `transport.py`, `crypto.py`).

## O que foi copiado sem mudanças

- `auth/qr.py`: login por link/QR e troca pelo token de serviço.
- `transport.py`, `crypto.py`, `region.py`, `errors.py`: requisições assinadas.
- `domains/`: `base`, `days`, `daily_report`, `raw_window`, `steps`, `sleep`,
  `heart_rate_daily`, `workouts`, `activity_daily`, `profile`.
- `models/`: `activity`, `heart_rate`, `profile`, `sleep`, `steps`, `workouts`.

## O que foi mudado ou deixado de fora

- `auth/session.py`: reescrito. Ficou só a classe `Session`, sem salvar nem ler
  arquivo de sessão.
- `__init__.py`: reescrito, sem importar o resto do pacote.
- **Fora:** `auth/renew.py` (renovação com o passToken), `auth/lifetime.py`
  (log de sessão em disco), `paths.py`, `client.py`, `chunks.py`, a linha de
  comando, o servidor MCP, `fds/` (arquivos de GPS dos treinos) e os domínios
  que não usamos.
