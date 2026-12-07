"""API da Retrospectiva Fit. Rodar com `python -m app.servidor`, que desliga o log de acesso."""

from __future__ import annotations

import ipaddress
import json
import os
import re
import threading
import time
from collections import defaultdict, deque
from datetime import date
from urllib.parse import urlsplit
from pathlib import Path

from typing import Callable

import requests
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool

from app import apple
from app.registro import Registro
from app.sessoes import Pedidos, Recusado

FRONTEND = Path(__file__).resolve().parent.parent.parent / "frontend"

CSP = (
    "default-src 'self'; "
    "script-src 'self' https://challenges.cloudflare.com; "
    "frame-src https://challenges.cloudflare.com; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com; "
    "img-src 'self' data: blob:; "
    "connect-src 'self'; "
    "object-src 'none'; worker-src 'none'; manifest-src 'self'; "
    "frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
)

# secrets.token_urlsafe(32)
FORMATO_ID = re.compile(r"[A-Za-z0-9_-]{43}")

CABECALHOS_SEGURANCA = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": CSP,
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
    "Strict-Transport-Security": "max-age=31536000",
}

MENSAGENS = {
    "lotado": "Muita gente ao mesmo tempo. Tenta de novo em alguns minutos.",
    "muitas_tentativas": "Muitas tentativas seguidas. Espera uns minutos.",
    "falha_xiaomi": "A Xiaomi não respondeu como esperado. Tenta de novo.",
    "robo": "Não deu para confirmar que você não é um robô. Recarrega a página e tenta de novo.",
}

MAX_CORPO_APPLE = 1_000_000
MAX_APPLE_POR_IP = 20
JANELA_APPLE_S = 10 * 60
MAX_APPLE_POR_MINUTO = 120


def _montar_apple(corpo: bytes, hoje: date) -> dict | None:
    return apple.montar(json.loads(corpo, parse_constant=_recusar_constante), hoje)


def _recusar_constante(_: str) -> None:
    raise ValueError("constante")


class Limite:
    def __init__(self, maximo: int, janela_s: float) -> None:
        self.maximo, self.janela = maximo, janela_s
        self._vistos: dict[str, deque[float]] = defaultdict(deque)
        self._trava = threading.Lock()

    def permitir(self, ip: str) -> bool:
        agora = time.monotonic()
        with self._trava:
            for chave in [k for k, v in self._vistos.items() if v and v[-1] < agora - self.janela]:
                del self._vistos[chave]
            fila = self._vistos[ip]
            while fila and fila[0] < agora - self.janela:
                fila.popleft()
            if len(fila) >= self.maximo:
                return False
            fila.append(agora)
            return True


TURNSTILE_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
TURNSTILE_ACAO = "login"
TURNSTILE_ACAO_APPLE = "apple"


def verificador_turnstile(segredo: str) -> Callable[[str], bool]:
    def verificar(token: str, acao: str = TURNSTILE_ACAO) -> bool:
        if not token or len(token) > 2048:
            return False
        try:
            r = requests.post(TURNSTILE_URL, data={"secret": segredo, "response": token}, timeout=8)
            dados = r.json()
        except Exception:  # noqa: BLE001
            return False
        # Token do login não vale no envio do iPhone, e vice-versa.
        return dados.get("success") is True and dados.get("action") == acao

    return verificar


def ip_do_cliente(request: Request, cabecalho: str | None) -> str:
    """Só use `cabecalho` se o servidor for alcançável apenas pelo proxy.

    De `X-Forwarded-For` vale só o último item; os anteriores vêm do cliente.
    """
    valor = ""
    if cabecalho:
        valor = request.headers.get(cabecalho, "").strip()
        if cabecalho.lower() == "x-forwarded-for":
            valor = valor.rsplit(",", 1)[-1].strip()
    if not valor:
        valor = request.client.host if request.client else "?"
    return _chave_do_ip(valor[:64])


def _chave_do_ip(ip: str) -> str:
    """IPv6 conta pela rede /64, que o dono troca de endereço à vontade."""
    try:
        endereco = ipaddress.ip_address(ip)
    except ValueError:
        return ip
    if endereco.version == 4:
        return str(endereco)
    if endereco.ipv4_mapped is not None:
        return str(endereco.ipv4_mapped)
    return str(ipaddress.ip_network(f"{endereco}/64", strict=False))


def chamada_de_outro_site(request: Request) -> bool:
    """Impede outro site de usar os visitantes dele para disparar logins aqui."""
    site = request.headers.get("sec-fetch-site")
    if site is not None:
        return site not in ("same-origin", "none")
    origem = request.headers.get("origin")
    if origem is None:
        return False
    hosts = {request.headers.get("host", ""), request.headers.get("x-forwarded-host", "")}
    try:
        return urlsplit(origem).netloc not in hosts - {""}
    except ValueError:
        return True


def id_valido(id_: str) -> bool:
    return FORMATO_ID.fullmatch(id_) is not None


def criar_app(
    pedidos: Pedidos | None = None,
    cabecalho_ip: str | None = None,
    turnstile: tuple[str, Callable[[str], bool]] | None = None,
    hoje: Callable[[], date] = date.today,
    registro: Registro | None = None,
) -> FastAPI:
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    if registro is None:
        registro = Registro(Path(os.environ["REGISTRO"]) if os.environ.get("REGISTRO") else None)
    anotar = registro.anotar
    anotar("site", "inicio", "ok")
    app.state.pedidos = pedidos or Pedidos(registro=registro)
    if cabecalho_ip is None:
        cabecalho_ip = os.environ.get("CABECALHO_IP") or None
    forcar_https = os.environ.get("FORCAR_HTTPS") == "1"
    if turnstile is None:
        chave_site = os.environ.get("TURNSTILE_SITE_KEY", "")
        segredo = os.environ.get("TURNSTILE_SECRET", "")
        if chave_site and segredo:
            turnstile = (chave_site, verificador_turnstile(segredo))

    @app.middleware("http")
    async def cabecalhos(request: Request, call_next):  # type: ignore[no-untyped-def]
        if forcar_https and request.headers.get("x-forwarded-proto", "https") != "https":
            resposta = JSONResponse({"erro": "https"}, 400)
        elif request.url.path.startswith("/api/") and chamada_de_outro_site(request):
            resposta = JSONResponse({"erro": "origem"}, 403)
        else:
            resposta = await call_next(request)
        for nome, valor in CABECALHOS_SEGURANCA.items():
            resposta.headers[nome] = valor
        return resposta

    @app.get("/api/config")
    def config() -> dict:
        return {"turnstile": turnstile[0] if turnstile else None}

    @app.post("/api/login")
    def iniciar(request: Request, x_turnstile: str = Header("")) -> JSONResponse:
        if turnstile and not turnstile[1](x_turnstile):
            anotar("xiaomi", "link", "robo")
            return JSONResponse({"erro": "robo", "mensagem": MENSAGENS["robo"]}, 403)
        ip = ip_do_cliente(request, cabecalho_ip)
        try:
            id_, link = app.state.pedidos.criar(ip)
        except Recusado as exc:
            anotar("xiaomi", "link", exc.codigo)
            return JSONResponse({"erro": exc.codigo, "mensagem": MENSAGENS[exc.codigo]}, 429)
        except Exception:  # noqa: BLE001
            anotar("xiaomi", "link", "falha_xiaomi")
            return JSONResponse({"erro": "falha_xiaomi", "mensagem": MENSAGENS["falha_xiaomi"]}, 502)
        anotar("xiaomi", "link", "ok")
        return JSONResponse({"id": id_, "login_url": link})

    # O id vai em cabeçalho porque endereços aparecem em logs de proxy.
    @app.get("/api/login/estado")
    def acompanhar(x_pedido: str = Header("")) -> dict:
        estado = app.state.pedidos.estado(x_pedido) if id_valido(x_pedido) else None
        if estado is None:
            raise HTTPException(404)
        return estado

    @app.get("/api/resultado")
    def resultado(x_pedido: str = Header("")) -> dict:
        dados = app.state.pedidos.retirar(x_pedido) if id_valido(x_pedido) else None
        if dados is None:
            raise HTTPException(404)
        return dados

    limite_apple = Limite(MAX_APPLE_POR_IP, JANELA_APPLE_S)
    limite_apple_geral = Limite(MAX_APPLE_POR_MINUTO, 60)

    @app.post("/api/apple")
    async def apple_saude(request: Request, x_turnstile: str = Header("")) -> JSONResponse:
        # Limite por IP antes do Turnstile (não consultar a Cloudflare à toa) e
        # Turnstile antes do teto geral (robô não gasta vaga de gente).
        if not limite_apple.permitir(ip_do_cliente(request, cabecalho_ip)):
            anotar("iphone", "envio", "muitas_tentativas")
            return JSONResponse({"erro": "muitas_tentativas", "mensagem": MENSAGENS["muitas_tentativas"]}, 429)
        if turnstile and not await run_in_threadpool(turnstile[1], x_turnstile, TURNSTILE_ACAO_APPLE):
            anotar("iphone", "envio", "robo")
            return JSONResponse({"erro": "robo", "mensagem": MENSAGENS["robo"]}, 403)
        if not limite_apple_geral.permitir("todos"):
            anotar("iphone", "envio", "lotado")
            return JSONResponse({"erro": "muitas_tentativas", "mensagem": MENSAGENS["muitas_tentativas"]}, 429)
        tamanho = request.headers.get("content-length") or "0"
        if not tamanho.isdigit():
            anotar("iphone", "envio", "arquivo")
            return JSONResponse({"erro": "arquivo"}, 400)
        if int(tamanho) > MAX_CORPO_APPLE:
            anotar("iphone", "envio", "arquivo")
            return JSONResponse({"erro": "arquivo"}, 413)
        corpo = bytearray()
        async for pedaco in request.stream():
            corpo += pedaco
            if len(corpo) > MAX_CORPO_APPLE:
                anotar("iphone", "envio", "arquivo")
                return JSONResponse({"erro": "arquivo"}, 413)
        try:
            resultado = await run_in_threadpool(_montar_apple, bytes(corpo), hoje())
        except (ValueError, RecursionError, apple.Invalido):
            anotar("iphone", "envio", "arquivo")
            return JSONResponse({"erro": "arquivo"}, 400)
        if resultado is None:
            anotar("iphone", "envio", "sem_dados")
            return JSONResponse({"erro": "sem_dados"}, 422)
        anotar("iphone", "envio", "ok")
        return JSONResponse(resultado)

    @app.delete("/api/login")
    def cancelar(x_pedido: str = Header("")) -> dict:
        if id_valido(x_pedido):
            app.state.pedidos.cancelar(x_pedido)
        return {"ok": True}

    # Por último, para não engolir as rotas /api.
    if FRONTEND.is_dir():
        app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="site")

    return app


app = criar_app()
