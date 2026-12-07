import re
import threading
import time
from datetime import date

from fastapi.testclient import TestClient

from app import coleta, registro
from app.main import criar_app
from app.registro import Registro
from app.sessoes import Pedidos

LINHA = re.compile(r"\d{4}-\d\d-\d\d \d\d:\d\d:\d\d  [a-z_?]+ +[a-z_?]+ +[a-z_?]+")


def _linhas(arquivo):
    texto = arquivo.read_text(encoding="utf-8") if arquivo.exists() else ""
    return [linha.split()[2:] for linha in texto.splitlines()]


def _esperar(condicao, prazo=5.0):
    fim = time.monotonic() + prazo
    while not condicao():
        assert time.monotonic() < fim, "demorou demais"
        time.sleep(0.01)


class Pendente:
    login_url = "https://account.xiaomi.com/link-secreto-123"


def test_sem_arquivo_nao_anota_nada(tmp_path):
    Registro().anotar("xiaomi", "link", "ok")  # não quebra
    assert list(tmp_path.iterdir()) == []


def test_linha_tem_so_horario_e_palavras_da_lista(tmp_path):
    arquivo = tmp_path / "registro" / "eventos.log"
    r = Registro(arquivo)
    r.anotar("xiaomi", "link", "falha_xiaomi")
    r.anotar("xiaomi", "link", "https://x.com/?token=abc")  # nunca entra texto de fora
    r.fechar()
    linhas = arquivo.read_text(encoding="utf-8").splitlines()
    assert all(LINHA.fullmatch(linha) for linha in linhas)
    assert [linha.split()[2:] for linha in linhas] == [["xiaomi", "link", "falha_xiaomi"], ["xiaomi", "link", "?"]]


def test_arquivo_nao_cresce_sem_parar(tmp_path, monkeypatch):
    monkeypatch.setattr(registro, "TAMANHO_MAX", 2_000)
    arquivo = tmp_path / "eventos.log"
    r = Registro(arquivo)
    for _ in range(500):
        r.anotar("iphone", "envio", "ok")
    r.fechar()
    nomes = sorted(p.name for p in tmp_path.iterdir())
    assert nomes == ["eventos.log", "eventos.log.1", "eventos.log.2"]
    assert all(p.stat().st_size <= 2_100 for p in tmp_path.iterdir())


def test_pedido_de_link_que_falha_fica_anotado(tmp_path):
    arquivo = tmp_path / "eventos.log"
    reg = Registro(arquivo)

    def falha():
        raise coleta.ErroColeta("falha_xiaomi")

    cli = TestClient(criar_app(Pedidos(iniciar=falha, registro=reg), cabecalho_ip="", registro=reg))
    for _ in range(3):
        assert cli.post("/api/login").status_code == 502
    reg.fechar()
    assert _linhas(arquivo) == [["site", "inicio", "ok"]] + [["xiaomi", "link", "falha_xiaomi"]] * 3


def test_login_inteiro_anotado_sem_nada_de_quem_usou(tmp_path):
    arquivo = tmp_path / "eventos.log"
    reg = Registro(arquivo)
    pedidos = Pedidos(
        iniciar=lambda: Pendente(),
        aguardar=lambda p, prazo, cancelado: object(),
        regiao=lambda s, hoje: s,
        puxar=lambda s, ano, hoje, progresso: {"passos": [], "perfil": None},
        hoje=lambda: date(2026, 12, 4),
        registro=reg,
    )
    cli = TestClient(criar_app(pedidos, cabecalho_ip="", registro=reg))
    r = cli.post("/api/login", headers={"X-Forwarded-For": "203.0.113.9"})
    id_ = r.json()["id"]
    _esperar(lambda: cli.get("/api/login/estado", headers={"X-Pedido": id_}).json()["estado"] == "pronto")
    _esperar(lambda: len(_linhas(arquivo)) == 3)
    reg.fechar()
    # A coleta roda em outra thread e pode terminar antes de a rota anotar o "ok".
    assert sorted(_linhas(arquivo)) == [["site", "inicio", "ok"], ["xiaomi", "fim", "pronto"], ["xiaomi", "link", "ok"]]
    texto = arquivo.read_text(encoding="utf-8")
    for segredo in (id_, "link-secreto-123", "testclient", "203.0.113.9"):
        assert segredo not in texto


def test_login_cancelado_nao_vira_erro_interno(tmp_path):
    arquivo = tmp_path / "eventos.log"
    reg = Registro(arquivo)
    comecou = threading.Event()

    def puxar(sessao, ano, hoje, progresso):
        comecou.set()
        for i in range(200):
            time.sleep(0.01)
            progresso(i / 200)  # levanta Cancelado depois do cancelamento
        return {"passos": [], "perfil": None}

    pedidos = Pedidos(
        iniciar=lambda: Pendente(),
        aguardar=lambda p, prazo, cancelado: object(),
        regiao=lambda s, hoje: s,
        puxar=puxar,
        hoje=lambda: date(2026, 12, 4),
        registro=reg,
    )
    cli = TestClient(criar_app(pedidos, cabecalho_ip="", registro=reg))
    id_ = cli.post("/api/login").json()["id"]
    assert comecou.wait(5)
    cli.delete("/api/login", headers={"X-Pedido": id_})
    _esperar(lambda: len(_linhas(arquivo)) == 3)
    reg.fechar()
    assert _linhas(arquivo)[-1] == ["xiaomi", "fim", "cancelado"]


def test_envios_do_iphone_anotados(tmp_path):
    from tests.test_apple import HOJE, corpo

    arquivo = tmp_path / "eventos.log"
    reg = Registro(arquivo)
    cli = TestClient(criar_app(turnstile=None, hoje=lambda: HOJE, registro=reg))
    vazio = {"ano": 2026, "passos": [], "sono": [], "fc": [], "atividade": [], "treinos": []}
    assert cli.post("/api/apple", json=corpo()).status_code == 200
    assert cli.post("/api/apple", json=vazio).status_code == 422
    assert cli.post("/api/apple", content=b"{").status_code == 400
    reg.fechar()
    assert [l[2] for l in _linhas(arquivo)[1:]] == ["ok", "sem_dados", "arquivo"]
