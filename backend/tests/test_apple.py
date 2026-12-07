from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app import apple
from app.main import criar_app

HOJE = date(2026, 12, 3)
BR = -3 * 3600


def _epoch(d: date, hora: int) -> int:
    return int(datetime(d.year, d.month, d.day, hora, tzinfo=timezone(timedelta(hours=-3))).timestamp())


def _dias(n: int, inicio=date(2026, 1, 1)):
    return [inicio + timedelta(days=i) for i in range(n)]


def corpo(n_dias=60, treinos=None):
    return {
        "ano": 2026,
        "passos": [[d.isoformat(), 9000, 6500] for d in _dias(n_dias)],
        "sono": [[d.isoformat(), 420, 70, [[_epoch(d, 0) - 3600, 420, BR]]] for d in _dias(n_dias)],
        "fc": [[d.isoformat(), 60, 150] for d in _dias(n_dias)],
        "atividade": [[d.isoformat(), 35, 420] for d in _dias(n_dias)],
        "treinos": treinos if treinos is not None else [
            ["Running", _epoch(d, 6), BR, 1800, 5000, 300, False] for d in _dias(20, date(2026, 3, 2))
        ],
    }


def test_monta_o_mesmo_resumo_do_mi_fitness():
    r = apple.montar(corpo(), HOJE)
    assert r["fonte"] == "apple"
    assert r["passos"]["mostrar"] and r["passos"]["dias"] == 60
    assert r["passos"]["meta"] == 8000  # o app Saúde não exporta meta de passos
    assert r["sono"]["modo"] == "completo"
    assert r["sono"]["hora_dormir"] == "23:00"
    assert r["coracao"]["repouso_media"] == 60
    assert r["treinos"]["por_modalidade"] == {"Corrida": 20}
    assert r["persona"]["chave"] == "corrida"


def test_tipos_do_app_saude_viram_modalidades():
    d = date(2026, 5, 4)
    treinos = [
        [t, _epoch(d, 7), BR, 2400, 0, 200, fechado]
        for t, fechado in [("Yoga", False), ("Cycling", True), ("Cycling", False),
                           ("FunctionalStrengthTraining", False), ("Curling", False)]
    ]
    r = apple.montar(corpo(treinos=treinos), HOJE)
    assert set(r["treinos"]["por_modalidade"]) == {"Yoga", "Bike indoor", "Ciclismo", "Treino funcional", "Outros"}
    assert r["treinos"]["codigos_sem_nome"] == []


@pytest.mark.parametrize("tipo, chave, nome", [
    ("Yoga", "equilibrio", "Mestre do Equilíbrio"),
    ("Pilates", "equilibrio", "Mestre do Equilíbrio"),
    ("Dance", "danca", "Pé de Valsa"),
    ("Soccer", "bola", "Craque do Jogo"),
    ("Boxing", "luta", "Faixa Preta"),
    ("Elliptical", "cardio", "Fôlego de Aço"),
    ("Surfing", "livre", "Estilo Próprio"),  # tipo que o site não conhece
])
def test_modalidade_unica_do_app_saude_tem_perfil_proprio(tipo, chave, nome):
    treinos = [[tipo, _epoch(d, 9), BR, 2700, 0, 250, False] for d in _dias(20, date(2026, 3, 2))[::3]]
    p = apple.montar(corpo(treinos=treinos), HOJE)["persona"]
    assert (p["chave"], p["nome"]) == (chave, nome)


def test_sem_meta_de_passos_no_app_saude():
    r = apple.montar(corpo(), HOJE)
    assert r["passos"]["meta_propria"] is False


def test_so_iphone_sem_relogio():
    # Sem relógio: só passos e distância.
    c = corpo()
    c.update(sono=[], fc=[], atividade=[], treinos=[])
    r = apple.montar(c, HOJE)
    assert r["passos"]["mostrar"]
    assert not r["sono"]["mostrar"] and not r["coracao"]["mostrar"] and not r["treinos"]["mostrar"]


def test_arquivo_sem_nada_do_ano():
    assert apple.montar({"ano": 2026, "passos": [], "sono": [], "fc": [], "atividade": [], "treinos": []}, HOJE) is None


@pytest.mark.parametrize("estrago", [
    lambda c: c.update(ano=2025),
    lambda c: c["passos"].append(["2025-12-31", 10, 10]),  # outro ano
    lambda c: c["passos"].append(c["passos"][0]),  # dia repetido
    lambda c: c["passos"].__setitem__(0, ["2026-02-30", 10, 10]),
    lambda c: c["passos"].__setitem__(0, ["2026-01-01", -5, 10]),
    lambda c: c["passos"].__setitem__(0, ["2026-01-01", "9000", 10]),
    lambda c: c["passos"].__setitem__(0, ["2026-01-01", True, 10]),
    lambda c: c["fc"].__setitem__(0, ["2026-01-01", 400, None]),
    lambda c: c["sono"][0][3].extend([[0, 1, 0]] * 12),
    lambda c: c["treinos"].append(["<script>", 0, 0, 60, 0, 0, False]),
    lambda c: c["treinos"].append(["Running", 10, BR, 60, 0, 0, False]),  # instante fora do ano
    lambda c: c.update(passos=[["2026-01-01", 1, 1]] * 400),
    lambda c: c.update(treinos="x"),
])
def test_recusa_corpo_estranho(estrago):
    c = corpo()
    estrago(c)
    with pytest.raises(apple.Invalido):
        apple.montar(c, HOJE)


def _cliente():
    return TestClient(criar_app(turnstile=None, hoje=lambda: HOJE))


def test_rota():
    cli = _cliente()
    r = cli.post("/api/apple", json=corpo(), headers={"Sec-Fetch-Site": "same-origin"})
    assert r.status_code == 200
    assert r.json()["fonte"] == "apple"
    assert r.headers["Cache-Control"] == "no-store"
    assert cli.post("/api/apple", content=b"{", headers={"Sec-Fetch-Site": "same-origin"}).status_code == 400
    vazio = {"ano": 2026, "passos": [], "sono": [], "fc": [], "atividade": [], "treinos": []}
    assert cli.post("/api/apple", json=vazio).json()["erro"] == "sem_dados"


def test_rota_recusa_outro_site_e_corpo_grande():
    cli = _cliente()
    assert cli.post("/api/apple", json={}, headers={"Sec-Fetch-Site": "cross-site"}).status_code == 403
    grande = b"[" + b"0," * 600_000 + b"0]"
    assert cli.post("/api/apple", content=grande).status_code == 413


@pytest.mark.parametrize("conteudo", [
    b"[" * 100_000 + b"]" * 100_000,          # aninhado demais, para estourar o leitor
    b'{"ano": 2026, "passos": [["2026-01-01", NaN, 0]]}',
    b'{"ano": 2026, "passos": [["2026-01-01", Infinity, 0]]}',
    b"\xff\xfe\x00",                           # nem é texto
])
def test_rota_recusa_corpo_malicioso_sem_erro_500(conteudo):
    r = _cliente().post("/api/apple", content=conteudo)
    assert r.status_code == 400
    assert r.json()["erro"] == "arquivo"


def test_rota_recusa_tamanho_malformado():
    r = _cliente().post("/api/apple", content=b"{}", headers={"Content-Length": "abc"})
    assert r.status_code in (400, 422)


def test_rota_tem_teto_geral_mesmo_com_muitos_ips(monkeypatch):
    from app import main
    cli = _cliente()
    ips = iter(range(10_000))  # cada pedido de um IP diferente
    monkeypatch.setattr(main, "ip_do_cliente", lambda request, cabecalho: f"10.{next(ips)}.0.1")
    codigos = [cli.post("/api/apple", content=b"{}").status_code for _ in range(130)]
    assert codigos[:120] == [400] * 120
    assert codigos[120:] == [429] * 10


def test_rota_tem_limite_por_ip():
    cli = _cliente()
    codigos = [cli.post("/api/apple", content=b"{}").status_code for _ in range(25)]
    assert codigos[:20] == [400] * 20
    assert codigos[20:] == [429] * 5


def test_rota_exige_verificacao_anti_robo_do_iphone():
    vistos = []

    def verificar(token, acao="login"):
        vistos.append((token, acao))
        return token == "token-bom" and acao == "apple"

    cli = TestClient(criar_app(turnstile=("chave-publica", verificar), hoje=lambda: HOJE))
    for cabecalhos in ({}, {"X-Turnstile": "token-ruim"}):
        r = cli.post("/api/apple", json=corpo(), headers=cabecalhos)
        assert r.status_code == 403 and r.json()["erro"] == "robo"
    r = cli.post("/api/apple", json=corpo(), headers={"X-Turnstile": "token-bom"})
    assert r.status_code == 200 and r.json()["fonte"] == "apple"
    # Sempre confere com a ação do iPhone, nunca com a do login.
    assert {acao for _, acao in vistos} == {"apple"}


def test_robo_reprovado_nao_gasta_o_teto_geral(monkeypatch):
    from app import main
    ips = iter(range(10_000))
    monkeypatch.setattr(main, "ip_do_cliente", lambda request, cabecalho: f"10.{next(ips)}.0.1")
    cli = TestClient(criar_app(turnstile=("chave-publica", lambda token, acao="login": token == "ok"), hoje=lambda: HOJE))
    for _ in range(200):
        assert cli.post("/api/apple", content=b"{}", headers={"X-Turnstile": "x"}).status_code == 403
    # Gente de verdade ainda passa depois da enxurrada de robôs.
    assert cli.post("/api/apple", json=corpo(), headers={"X-Turnstile": "ok"}).status_code == 200


def test_robo_no_mesmo_ip_para_no_limite_antes_de_consultar_a_cloudflare():
    consultas = []
    cli = TestClient(criar_app(turnstile=("chave-publica", lambda token, acao="login": consultas.append(token) or False), hoje=lambda: HOJE))
    codigos = [cli.post("/api/apple", content=b"{}", headers={"X-Turnstile": "x"}).status_code for _ in range(30)]
    assert codigos[:20] == [403] * 20 and codigos[20:] == [429] * 10
    assert len(consultas) == 20
