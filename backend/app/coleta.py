"""Login na conta Xiaomi e coleta dos dados do ano.

O ``passToken`` (chave da conta inteira) é apagado logo depois da troca pelo
token do serviço de saúde, sem renovação e sem nada em disco. Os erros daqui
nunca carregam texto de exceções de rede, que pode ter endereços assinados.
"""

from __future__ import annotations

import dataclasses
import threading
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from typing import Any
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

import app  # noqa: F401  (põe vendor/ no sys.path)

import requests
from mifit.auth.qr import (
    LoginResult,
    QrChallenge,
    exchange_sts,
    new_device_id,
    poll_qr_login,
    request_qr_login,
)
from mifit.auth.session import Session
from mifit.domains.activity_daily import fetch_activity_daily
from mifit.domains.heart_rate_daily import fetch_heart_rate_daily
from mifit.domains.profile import fetch_profile
from mifit.domains.sleep import fetch_sleep
from mifit.domains.steps import fetch_steps
from mifit.domains.workouts import fetch_workouts
from mifit.errors import NotificationRequiredError
from mifit.region import SID
from mifit.transport import Transport

FUSO = ZoneInfo("America/Sao_Paulo")

# Contas do Brasil ficam em "us".
REGIOES = ("us", "sg", "de", "i2", "ru", "cn")

PAUSA_S = 1.0


class ErroColeta(Exception):
    """Só carrega um código fixo, nunca a mensagem de outro erro."""

    def __init__(self, codigo: str) -> None:
        super().__init__(codigo)
        self.codigo = codigo


Leitor = Callable[[Transport, int, int], list]

LEITORES: dict[str, Leitor] = {
    "passos": lambda t, a, b: fetch_steps(t, a, b, tz=FUSO).records,
    "sono": lambda t, a, b: fetch_sleep(t, a, b, tz=FUSO).records,
    "fc": lambda t, a, b: fetch_heart_rate_daily(t, a, b, tz=FUSO).records,
    "treinos": lambda t, a, b: fetch_workouts(t, a, b).records,
    "atividade": lambda t, a, b: fetch_activity_daily(t, a, b, tz=FUSO).records,
}


@dataclasses.dataclass(repr=False)
class LoginPendente:

    login_url: str
    _desafio: QrChallenge
    _device_id: str
    _http: Any


def iniciar_login(http: Any = None) -> LoginPendente:
    http = http if http is not None else requests.Session()
    device_id = new_device_id()
    desafio = None
    try:
        desafio = request_qr_login(http, SID, device_id=device_id)
    except Exception:  # noqa: BLE001
        pass  # o erro é levantado fora do except (ver _sem_rastro)
    if (
        desafio is None
        or not link_da_xiaomi(desafio.login_url)
        or not endereco_da_xiaomi(desafio.lp_url)
    ):
        raise ErroColeta("falha_xiaomi")
    return LoginPendente(desafio.login_url, desafio, device_id, http)


def link_da_xiaomi(link: str) -> bool:
    try:
        partes = urlsplit(link)
    except ValueError:
        return False
    host = (partes.hostname or "").lower()
    return partes.scheme == "https" and (host == "xiaomi.com" or host.endswith(".xiaomi.com"))


def endereco_da_xiaomi(link: str) -> bool:
    """A troca do token leva uma assinatura da conta: só segue para a Xiaomi."""
    try:
        partes = urlsplit(link)
    except ValueError:
        return False
    host = (partes.hostname or "").lower()
    dominios = ("xiaomi.com", "mi.com")
    return partes.scheme == "https" and any(host == d or host.endswith("." + d) for d in dominios)


def _esquecer_conexao(pendente: LoginPendente) -> None:
    """Os cookies da sessão do login podem trazer o passToken."""
    http = pendente._http
    try:
        http.cookies.clear()
        http.close()
    except Exception:  # noqa: BLE001 - um cliente de teste pode não ter cookies
        pass
    pendente._http = None


def aguardar_aprovacao(
    pendente: LoginPendente, prazo_s: float, cancelado: threading.Event | None = None
) -> Session:
    """Espera a aprovação e devolve a sessão de saúde, **já sem o passToken**."""
    limite = time.monotonic() + prazo_s
    resultado: LoginResult | None = None
    erro: str | None = None
    while resultado is None and erro is None:
        if cancelado is not None and cancelado.is_set():
            erro = "cancelado"
            break
        restante = limite - time.monotonic()
        if restante <= 0:
            erro = "nao_aprovado"
            break
        try:
            resultado = poll_qr_login(
                pendente._desafio,
                pendente._http,
                timeout_s=min(restante, 120.0),
                device_id=pendente._device_id,
            )
        except requests.Timeout:
            continue
        except NotificationRequiredError:
            erro = "confirmacao_xiaomi"
        except Exception:  # noqa: BLE001
            erro = "falha_xiaomi"
    if erro is not None or resultado is None:
        _esquecer_conexao(pendente)
        raise ErroColeta(erro or "falha_xiaomi")

    sessao: Session | None = None
    try:
        if endereco_da_xiaomi(resultado.location):
            sessao = exchange_sts(resultado, SID, pendente._http, device_id=pendente._device_id)
    except Exception:  # noqa: BLE001
        pass
    finally:
        resultado.pass_token = ""
        resultado.ssecurity = ""
        resultado = None
        _esquecer_conexao(pendente)
    if sessao is None:
        raise ErroColeta("falha_xiaomi")
    return dataclasses.replace(sessao, pass_token="", device_id="")


def _transport(sessao: Session) -> Transport:
    return Transport(sessao, delay_s=PAUSA_S, renew=None)


def descobrir_regiao(sessao: Session, hoje: date, leitor: Leitor | None = None) -> Session:
    """A Xiaomi não diz a região no login, e a padrão (cn) vem vazia fora da China."""
    leitor = leitor or LEITORES["passos"]
    fim = _fim_do_dia(hoje)
    inicio = _inicio_do_dia(hoje - timedelta(days=30))
    for regiao in REGIOES:
        tentativa = dataclasses.replace(sessao, region=regiao)
        try:
            if leitor(_transport_sem_pausa(tentativa), inicio, fim):
                return tentativa
        except Exception:  # noqa: BLE001 - região errada costuma dar erro; segue
            continue
    raise ErroColeta("sem_dados")


def _transport_sem_pausa(sessao: Session) -> Transport:
    return Transport(sessao, delay_s=0, renew=None)


def meses(ano: int, hoje: date) -> list[tuple[int, int]]:
    """Janelas (início, fim) em segundos de cada mês do ano até hoje, no fuso BR."""
    janelas = []
    for mes in range(1, 13):
        primeiro = date(ano, mes, 1)
        if primeiro > hoje:
            break
        ultimo = (date(ano + (mes == 12), mes % 12 + 1, 1)) - timedelta(days=1)
        janelas.append((_inicio_do_dia(primeiro), _fim_do_dia(min(ultimo, hoje))))
    return janelas


def puxar_ano(
    sessao: Session,
    ano: int,
    hoje: date,
    progresso: Callable[[float], None] = lambda _f: None,
    leitores: dict[str, Leitor] | None = None,
    perfil: Callable[[Transport], Any] | None = None,
) -> dict[str, list]:
    leitores = leitores or LEITORES
    janelas = meses(ano, hoje)
    total = len(janelas) * len(leitores) + 1
    feitos = 0
    trava = threading.Lock()

    def avancar() -> None:
        nonlocal feitos
        with trava:
            feitos += 1
            progresso(feitos / total)

    def ler_dominio(nome: str) -> list:
        t = _transport(sessao)
        registros: list = []
        for inicio, fim in janelas:
            registros.extend(leitor_por_nome[nome](t, inicio, fim))
            avancar()
        return registros

    def ler_perfil() -> Any:
        t = _transport(sessao)
        try:
            recs = (perfil or (lambda tt: fetch_profile(tt).records))(t)
            return recs[0] if recs else None
        except Exception:  # noqa: BLE001 - o perfil só dá a meta de passos
            return None
        finally:
            avancar()

    leitor_por_nome = leitores
    with ThreadPoolExecutor(max_workers=len(leitores) + 1) as pool:
        futuros = {nome: pool.submit(ler_dominio, nome) for nome in leitores}
        futuro_perfil = pool.submit(ler_perfil)
        dados: dict[str, Any] = {}
        falhou = False
        for nome, futuro in futuros.items():
            if futuro.exception() is not None:
                falhou = True
            else:
                dados[nome] = futuro.result()
        dados["perfil"] = futuro_perfil.result()
    if falhou:
        raise ErroColeta("falha_xiaomi")
    return dados


def _inicio_do_dia(d: date) -> int:
    return int(datetime(d.year, d.month, d.day, tzinfo=FUSO).timestamp())


def _fim_do_dia(d: date) -> int:
    return _inicio_do_dia(d + timedelta(days=1)) - 1


# ErroColeta é sempre levantado fora de um except: dentro, o Python prende a
# exceção original em __context__ (mesmo com "from None"), com o endereço assinado.
