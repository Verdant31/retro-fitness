"""Uma linha por tentativa, só com horário, caminho, etapa e resultado:

    2026-12-04 21:14:03  xiaomi  link   falha_xiaomi

O que não for palavra simples vira "?", para nada de fora entrar no arquivo.
"""

from __future__ import annotations

import logging
import re
from datetime import datetime
from logging.handlers import RotatingFileHandler
from pathlib import Path
from zoneinfo import ZoneInfo

FUSO = ZoneInfo("America/Sao_Paulo")
TAMANHO_MAX = 1_000_000
COPIAS = 2
PALAVRA = re.compile(r"[a-z_]{1,24}")


class Registro:
    def __init__(self, arquivo: Path | None = None) -> None:
        self._log: logging.Logger | None = None
        if arquivo is None:
            return
        try:
            arquivo.parent.mkdir(parents=True, exist_ok=True)
            saida = RotatingFileHandler(arquivo, maxBytes=TAMANHO_MAX, backupCount=COPIAS, encoding="utf-8")
        except OSError:
            logging.getLogger("retro").warning("não deu para abrir o arquivo de registro")
            return
        saida.setFormatter(logging.Formatter("%(message)s"))
        # Fora da árvore do logging, para não ir à saída padrão.
        log = logging.Logger("retro.registro", logging.INFO)
        log.addHandler(saida)
        self._log = log

    def anotar(self, caminho: str, etapa: str, resultado: str) -> None:
        if self._log is None:
            return
        partes = [p if PALAVRA.fullmatch(p) else "?" for p in (caminho, etapa, resultado)]
        agora = datetime.now(FUSO).strftime("%Y-%m-%d %H:%M:%S")
        self._log.info("%s  %-6s  %-5s  %s", agora, *partes)

    def fechar(self) -> None:
        if self._log is not None:
            for saida in self._log.handlers:
                saida.close()
