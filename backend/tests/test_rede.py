"""IP do cliente atrás do proxy, HTTPS e cabeçalhos de segurança."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import criar_app
from app.sessoes import Pedidos


class PedidosQueAnotam(Pedidos):
    def __init__(self) -> None:
        super().__init__()
        self.ips: list[str] = []

    def criar(self, ip: str) -> tuple[str, str]:
        self.ips.append(ip)
        return "id", "https://exemplo.invalid/login"


def _ip(cabecalho, headers):
    pedidos = PedidosQueAnotam()
    TestClient(criar_app(pedidos, cabecalho_ip=cabecalho)).post("/api/login", headers=headers)
    return pedidos.ips[0]


def test_sem_proxy_ignora_cabecalhos_inventados():
    assert _ip("", {"X-Forwarded-For": "1.2.3.4", "Fly-Client-IP": "5.6.7.8"}) == "testclient"


def test_fly_client_ip():
    assert _ip("Fly-Client-IP", {"Fly-Client-IP": "200.1.2.3"}) == "200.1.2.3"


def test_x_forwarded_for_vale_so_o_ultimo():
    # O cliente pode mandar "1.1.1.1" para fugir do limite; o proxy acrescenta o real no fim.
    assert _ip("X-Forwarded-For", {"X-Forwarded-For": "1.1.1.1, 200.1.2.3"}) == "200.1.2.3"


def test_cabecalho_ausente_cai_no_ip_da_conexao():
    assert _ip("Fly-Client-IP", {}) == "testclient"


def test_cabecalhos_de_seguranca_em_tudo():
    cliente = TestClient(criar_app(PedidosQueAnotam(), cabecalho_ip=""))
    for caminho in ("/", "/api/login/estado"):
        r = cliente.get(caminho)
        assert "frame-ancestors 'none'" in r.headers["content-security-policy"]
        assert r.headers["strict-transport-security"].startswith("max-age=")
        assert r.headers["x-frame-options"] == "DENY"
        assert r.headers["cache-control"] == "no-store"
        assert "server" not in r.headers


def test_forcar_https_recusa_http(monkeypatch):
    monkeypatch.setenv("FORCAR_HTTPS", "1")
    pedidos = PedidosQueAnotam()
    cliente = TestClient(criar_app(pedidos, cabecalho_ip=""))
    assert cliente.post("/api/login", headers={"X-Forwarded-Proto": "http"}).status_code == 400
    assert pedidos.ips == []
    assert cliente.post("/api/login", headers={"X-Forwarded-Proto": "https"}).status_code == 200


def test_lista_de_ips_nao_cresce_para_sempre():
    agora = [0.0]
    pedidos = Pedidos(relogio=lambda: agora[0])
    pedidos._por_ip["9.9.9.9"].append(0.0)
    agora[0] = 11 * 60
    pedidos.estado("qualquer")
    assert "9.9.9.9" not in pedidos._por_ip


def test_ipv6_conta_pela_rede():
    a = _ip("Fly-Client-IP", {"Fly-Client-IP": "2804:14c:1:2:aaaa::1"})
    b = _ip("Fly-Client-IP", {"Fly-Client-IP": "2804:14c:1:2:bbbb::9"})
    assert a == b == "2804:14c:1:2::/64"
    assert _ip("Fly-Client-IP", {"Fly-Client-IP": "::ffff:200.1.2.3"}) == "200.1.2.3"


def test_so_aceita_link_da_xiaomi():
    from app.coleta import link_da_xiaomi

    assert link_da_xiaomi("https://account.xiaomi.com/longPolling/login?ticket=abc")
    assert link_da_xiaomi("https://sgp.account.xiaomi.com/x")
    for ruim in (
        "http://account.xiaomi.com/x",
        "https://xiaomi.com.golpe.io/x",
        "https://golpexiaomi.com/x",
        "javascript:alert(1)",
        "https://account.xiaomi.com@golpe.io/x",
    ):
        assert not link_da_xiaomi(ruim), ruim


def test_pedido_com_erro_libera_a_vaga_rapido():
    from app.sessoes import PRAZO_ERRO_S, Pedido

    agora = [0.0]
    pedidos = Pedidos(relogio=lambda: agora[0])
    pedidos._pedidos["x"] = Pedido(id="x", criado=0.0, estado="erro", pronto_em=0.0)
    agora[0] = PRAZO_ERRO_S + 1
    assert pedidos.estado("x") is None


def test_falha_ao_iniciar_devolve_a_vaga():
    from app import coleta

    def falha():
        raise coleta.ErroColeta("falha_xiaomi")

    pedidos = Pedidos(iniciar=falha)
    cliente = TestClient(criar_app(pedidos, cabecalho_ip=""))
    assert cliente.post("/api/login").status_code == 502
    assert pedidos._pedidos == {}


def test_cancelar_para_a_coleta():
    import threading
    from datetime import date

    from app import coleta

    meses_lidos = []
    pronto_para_cancelar = threading.Event()

    def puxar(sessao, ano, hoje, progresso):
        for i in range(12):
            meses_lidos.append(i)
            if i == 2:
                pronto_para_cancelar.set()
                cancelado_de_fato.wait(2)
            progresso((i + 1) / 12)
        return {"passos": [], "perfil": None}

    cancelado_de_fato = threading.Event()

    class Pendente:
        login_url = "https://account.xiaomi.com/x"

    pedidos = Pedidos(
        iniciar=lambda: Pendente(),
        aguardar=lambda p, prazo, cancelado: object(),
        regiao=lambda s, hoje: s,
        puxar=puxar,
        hoje=lambda: date(2026, 12, 2),
    )
    id_, _link = pedidos.criar("1.2.3.4")
    assert pronto_para_cancelar.wait(2)
    pedidos.cancelar(id_)
    cancelado_de_fato.set()
    for _ in range(100):
        if len(meses_lidos) >= 4 or threading.active_count() == 1:
            break
        threading.Event().wait(0.01)
    assert meses_lidos == [0, 1, 2]


def test_api_recusa_chamada_de_outro_site():
    pedidos = PedidosQueAnotam()
    cliente = TestClient(criar_app(pedidos, cabecalho_ip=""))
    for cabecalhos in (
        {"Sec-Fetch-Site": "cross-site"},
        {"Sec-Fetch-Site": "same-site"},
        {"Origin": "https://golpe.example"},
    ):
        r = cliente.post("/api/login", headers=cabecalhos)
        assert r.status_code == 403, cabecalhos
        assert "content-security-policy" in r.headers
    assert pedidos.ips == []
    # A própria página e programas fora do navegador continuam passando.
    assert cliente.post("/api/login", headers={"Sec-Fetch-Site": "same-origin"}).status_code == 200
    assert cliente.post("/api/login", headers={"Origin": "http://testserver"}).status_code == 200
    assert cliente.post("/api/login").status_code == 200
    # As páginas do site em si não passam por essa trava.
    assert cliente.get("/", headers={"Sec-Fetch-Site": "cross-site"}).status_code == 200


def test_id_fora_do_formato_nem_chega_aos_pedidos():
    class Espiao(PedidosQueAnotam):
        consultas: list = []

        def estado(self, id_):
            self.consultas.append(id_)
            return None

    pedidos = Espiao()
    cliente = TestClient(criar_app(pedidos, cabecalho_ip=""))
    for ruim in ("", "abc", "a" * 44, "a" * 42 + "!", "a" * 5000):
        assert cliente.get("/api/login/estado", headers={"X-Pedido": ruim}).status_code == 404
    assert pedidos.consultas == []
    assert cliente.get("/api/login/estado", headers={"X-Pedido": "a" * 43}).status_code == 404
    assert pedidos.consultas == ["a" * 43]


def test_teto_de_logins_por_minuto_no_servidor_inteiro():
    from app import sessoes

    class Pendente:
        login_url = "https://account.xiaomi.com/x"

    agora = [0.0]
    pedidos = Pedidos(
        iniciar=lambda: Pendente(),
        aguardar=lambda *a: (_ for _ in ()).throw(sessoes.coleta.ErroColeta("nao_aprovado")),
        relogio=lambda: agora[0],
    )
    feitos = 0
    with __import__("pytest").raises(sessoes.Recusado) as erro:
        for i in range(sessoes.MAX_NOVOS_POR_MINUTO + 1):
            pedidos.criar(f"10.0.{i}.1")
            feitos += 1
    assert erro.value.codigo == "lotado" and feitos == sessoes.MAX_NOVOS_POR_MINUTO
    agora[0] = 61
    with pedidos._trava:
        pedidos._pedidos.clear()
    pedidos.criar("10.9.9.9")


def test_enderecos_que_a_xiaomi_manda_chamar():
    from app.coleta import endereco_da_xiaomi

    for bom in ("https://account.xiaomi.com/lp/x", "https://sts.api.io.mi.com/sts", "https://mi.com/a"):
        assert endereco_da_xiaomi(bom), bom
    for ruim in ("http://sts.api.io.mi.com/sts", "https://evilmi.com/x", "https://mi.com.golpe.io/x", "https://golpe.io/?h=mi.com", "ftp://mi.com/x"):
        assert not endereco_da_xiaomi(ruim), ruim


def test_erro_solto_em_thread_nao_imprime_a_mensagem(caplog):
    import threading

    from app import servidor

    antes = threading.excepthook, __import__("sys").excepthook
    try:
        servidor.configurar_logs()
        t = threading.Thread(target=lambda: (_ for _ in ()).throw(ValueError("https://x?clientSign=SEGREDO")))
        t.start()
        t.join()
    finally:
        threading.excepthook, __import__("sys").excepthook = antes
    assert "SEGREDO" not in caplog.text
    assert "ValueError" in caplog.text


def test_turnstile_barra_login_sem_token_valido():
    pedidos = PedidosQueAnotam()
    vistos = []

    def verificar(token):
        vistos.append(token)
        return token == "token-bom"

    cliente = TestClient(criar_app(pedidos, cabecalho_ip="", turnstile=("chave-publica", verificar)))
    assert cliente.get("/api/config").json() == {"turnstile": "chave-publica"}
    for cabecalhos in ({}, {"X-Turnstile": "token-ruim"}):
        r = cliente.post("/api/login", headers=cabecalhos)
        assert r.status_code == 403 and r.json()["erro"] == "robo"
    # Barrado antes de contar no limite e antes de chamar a Xiaomi.
    assert pedidos.ips == []
    assert cliente.post("/api/login", headers={"X-Turnstile": "token-bom"}).status_code == 200
    assert len(pedidos.ips) == 1
    assert vistos == ["", "token-ruim", "token-bom"]


def test_turnstile_desligado_sem_chave_secreta(monkeypatch):
    monkeypatch.setenv("TURNSTILE_SITE_KEY", "chave-publica")
    monkeypatch.delenv("TURNSTILE_SECRET", raising=False)
    cliente = TestClient(criar_app(PedidosQueAnotam(), cabecalho_ip=""))
    assert cliente.get("/api/config").json() == {"turnstile": None}
    assert cliente.post("/api/login").status_code == 200


def test_verificador_turnstile_confere_sucesso_e_acao(monkeypatch):
    from app import main

    respostas = []

    class Resp:
        def __init__(self, dados):
            self._dados = dados

        def json(self):
            return self._dados

    def post_falso(url, data, timeout):
        assert url == main.TURNSTILE_URL and data["secret"] == "segredo" and timeout <= 10
        return Resp(respostas.pop(0))

    monkeypatch.setattr(main.requests, "post", post_falso)
    verificar = main.verificador_turnstile("segredo")
    respostas[:] = [
        {"success": True, "action": "login"},
        {"success": True, "action": "outra"},
        {"success": False, "action": "login"},
        {"success": "true", "action": "login"},
    ]
    assert [verificar("t") for _ in range(4)] == [True, False, False, False]
    # Cada caminho tem a sua ação: token do login não vale no iPhone, e vice-versa.
    respostas[:] = [{"success": True, "action": "apple"}, {"success": True, "action": "login"}]
    assert verificar("t", "apple") is True
    assert verificar("t", "apple") is False
    # Token vazio ou enorme nem vai para a Cloudflare.
    assert not verificar("") and not verificar("x" * 3000)

    def post_quebrado(*a, **k):
        raise main.requests.ConnectionError("sem rede")

    monkeypatch.setattr(main.requests, "post", post_quebrado)
    assert not verificar("t")
