"""Ponto de partida na Square Cloud (MAIN do squarecloud.app)."""

import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent / "backend"
sys.path.insert(0, str(BACKEND))
os.chdir(BACKEND)

os.environ.setdefault("CABECALHO_IP", "CF-Connecting-IP")
os.environ.setdefault("HOST", "0.0.0.0")
os.environ.setdefault("PORT", "80")
os.environ.setdefault("REGISTRO", str(Path(__file__).resolve().parent / "registro" / "eventos.log"))
# Chave pública. A verificação só liga com TURNSTILE_SECRET no painel.
os.environ.setdefault("TURNSTILE_SITE_KEY", "0x4AAAAAAGeRCMedf7DlYzOg")

from app import servidor  # noqa: E402

servidor.main()
