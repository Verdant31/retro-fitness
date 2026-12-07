"""Sobe a API sem log de acesso e com requests/urllib3 em WARNING (em DEBUG eles
imprimem endereços com parâmetros de login)."""

from __future__ import annotations

import logging
import os
import sys
import threading

import uvicorn


def configurar_logs() -> None:
    logging.basicConfig(level=logging.WARNING, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    for nome in ("urllib3", "requests", "uvicorn.access"):
        logging.getLogger(nome).setLevel(logging.WARNING)
    logging.getLogger("uvicorn.access").disabled = True
    # A mensagem de um erro de rede pode ter um endereço assinado: sai só o tipo.
    log = logging.getLogger("retro")
    threading.excepthook = lambda a: log.error("erro não tratado numa thread: %s", a.exc_type.__name__)
    sys.excepthook = lambda tipo, _v, _tb: log.error("erro não tratado: %s", tipo.__name__)


def main() -> None:
    configurar_logs()
    uvicorn.run(
        "app.main:app",
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", "8000")),
        access_log=False,
        proxy_headers=False,
        log_config=None,
        server_header=False,
        limit_concurrency=300,
    )


if __name__ == "__main__":
    main()
