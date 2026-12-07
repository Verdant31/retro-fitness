"""Roda o fluxo inteiro pela API e procura os segredos em todo lugar visível.

Se um token aparecer numa resposta, num log ou no estado guardado dos pedidos,
o teste falha.
"""

from __future__ import annotations

import logging
import time
from datetime import date

import pytest
import requests
from fastapi.testclient import TestClient

from app import coleta
from app.main import criar_app
from app.sessoes import Pedidos
from falsos import SEGREDOS, ContaFalsa
from mifit.models.steps import StepRecord


def _esperar(cliente, id_, estados=("pronto", "erro"), limite=5.0):
    fim = time.monotonic() + limite
    while time.monotonic() < fim:
        r = cliente.get("/api/login/estado", headers={"X-Pedido": id_})
        if r.json()["estado"] in estados:
            return r
        time.sleep(0.02)
    raise AssertionError("pedido não terminou")


def _app(conta, sessoes_vistas):
    def regiao(sessao, hoje):
        sessoes_vistas.append(sessao)
        return sessao

    def puxar(sessao, ano, hoje, progresso):
        sessoes_vistas.append(sessao)
        progresso(1.0)
        return {
            "passos": [StepRecord(date="2026-05-01", steps=12000, distance_m=9000, step_calories=300, epoch_s=0)],
            "perfil": None,
        }

    pedidos = Pedidos(
        iniciar=lambda: coleta.iniciar_login(conta),
        regiao=regiao,
        puxar=puxar,
        hoje=lambda: date(2026, 12, 2),
    )
    return pedidos, TestClient(criar_app(pedidos))


def _sem_segredo(texto: str) -> None:
    for nome, valor in SEGREDOS.items():
        if nome == "client_sign_marca":
            continue
        assert valor not in texto, f"vazou {nome}"


def test_fluxo_feliz_nao_vaza(caplog):
    caplog.set_level(logging.DEBUG)
    vistas: list = []
    pedidos, cliente = _app(ContaFalsa(), vistas)

    respostas = []
    r = cliente.post("/api/login")
    respostas.append(r.text)
    id_ = r.json()["id"]
    respostas.append(_esperar(cliente, id_).text)
    final = cliente.get("/api/resultado", headers={"X-Pedido": id_})
    respostas.append(final.text)

    assert final.json()["passos"]["total"] == 12000
    # Entregue uma vez só, depois some.
    assert cliente.get("/api/resultado", headers={"X-Pedido": id_}).status_code == 404
    assert cliente.get("/api/login/estado", headers={"X-Pedido": id_}).status_code == 404

    # A coleta nunca recebeu a chave mestra.
    assert vistas and all(s.pass_token == "" for s in vistas)

    _sem_segredo("\n".join(respostas))
    _sem_segredo(caplog.text)
    _sem_segredo(repr(pedidos.__dict__))


@pytest.mark.parametrize(
    "falha",
    [
        requests.ConnectionError(f"Max retries {SEGREDOS['sts']}?clientSign=x"),
        ValueError(f"resposta estranha com {SEGREDOS['pass_token']}"),
    ],
)
def test_erro_na_troca_nao_vaza(caplog, falha):
    caplog.set_level(logging.DEBUG)
    pedidos, cliente = _app(ContaFalsa(sts_falha=falha), [])

    r = cliente.post("/api/login")
    final = _esperar(cliente, r.json()["id"])
    assert final.json()["estado"] == "erro"
    assert final.json()["erro"] == "falha_xiaomi"
    _sem_segredo(r.text + final.text)
    _sem_segredo(caplog.text)
    _sem_segredo(repr(pedidos.__dict__))
    for p in pedidos._pedidos.values():
        _sem_segredo(repr(vars(p)))


def test_limite_por_ip():
    pedidos, cliente = _app(ContaFalsa(), [])
    codigos = [cliente.post("/api/login").status_code for _ in range(6)]
    assert codigos[:5] == [200] * 5
    assert codigos[5] == 429
