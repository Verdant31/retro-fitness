from datetime import date

import pytest
import requests

from app import coleta
from falsos import SEGREDOS, ContaFalsa


def _login(conta):
    pendente = coleta.iniciar_login(conta)
    return pendente, coleta.aguardar_aprovacao(pendente, prazo_s=30)


def test_login_devolve_sessao_sem_chave_mestra():
    _p, sessao = _login(ContaFalsa())
    assert sessao.service_token == SEGREDOS["service_token"]
    assert sessao.pass_token == ""
    assert sessao.device_id == ""
    assert SEGREDOS["service_token"] not in repr(sessao)
    assert SEGREDOS["ssecurity"] not in str(sessao)


def test_login_aguenta_timeouts_do_long_poll():
    _p, sessao = _login(ContaFalsa(poll_timeouts=2))
    assert sessao.pass_token == ""


def test_falha_na_troca_nao_carrega_erro_original():
    conta = ContaFalsa(sts_falha=requests.ConnectionError(f"falhou {SEGREDOS['sts']}"))
    pendente = coleta.iniciar_login(conta)
    with pytest.raises(coleta.ErroColeta) as info:
        coleta.aguardar_aprovacao(pendente, prazo_s=30)
    erro = info.value
    assert erro.codigo == "falha_xiaomi"
    assert erro.__context__ is None and erro.__cause__ is None


def test_prazo_esgotado():
    pendente = coleta.iniciar_login(ContaFalsa())
    with pytest.raises(coleta.ErroColeta) as info:
        coleta.aguardar_aprovacao(pendente, prazo_s=0)
    assert info.value.codigo == "nao_aprovado"


def test_descobre_a_regiao_com_dados():
    _p, sessao = _login(ContaFalsa())
    vistas = []

    def leitor(t, _a, _b):
        vistas.append(t.session.region)
        if t.session.region == "sg":
            raise RuntimeError("região errada")
        return ["dia"] if t.session.region == "de" else []

    achada = coleta.descobrir_regiao(sessao, date(2026, 12, 2), leitor)
    assert achada.region == "de"
    assert vistas == ["us", "sg", "de"]


def test_sem_dados_em_regiao_nenhuma():
    _p, sessao = _login(ContaFalsa())
    with pytest.raises(coleta.ErroColeta) as info:
        coleta.descobrir_regiao(sessao, date(2026, 12, 2), lambda *_: [])
    assert info.value.codigo == "sem_dados"


def test_meses_ate_hoje():
    janelas = coleta.meses(2026, date(2026, 12, 2))
    assert len(janelas) == 12
    assert all(a < b for a, b in janelas)
    assert all(janelas[i][1] + 1 == janelas[i + 1][0] for i in range(11))
    # 02/12/2026 23:59:59 em Brasília = 03/12/2026 02:59:59 UTC
    assert janelas[-1][1] == 1796266799


def test_puxar_ano_em_paralelo_com_progresso():
    _p, sessao = _login(ContaFalsa())
    leitores = {nome: (lambda t, a, b, n=nome: [(n, a)]) for nome in ("passos", "sono")}
    fracoes = []
    dados = coleta.puxar_ano(
        sessao, 2026, date(2026, 3, 10), fracoes.append, leitores, perfil=lambda t: []
    )
    assert len(dados["passos"]) == 3 and len(dados["sono"]) == 3
    assert dados["perfil"] is None
    assert sorted(fracoes)[-1] == 1.0


def test_puxar_ano_falha_sem_detalhes():
    _p, sessao = _login(ContaFalsa())

    def quebra(t, a, b):
        raise requests.ConnectionError(f"erro em {SEGREDOS['sts']}")

    with pytest.raises(coleta.ErroColeta) as info:
        coleta.puxar_ano(sessao, 2026, date(2026, 2, 1), leitores={"passos": quebra}, perfil=lambda t: [])
    assert info.value.__context__ is None


def test_login_esquece_a_conexao_com_os_cookies():
    # A sessão HTTP do login guarda os Set-Cookie da Xiaomi, que podem trazer o passToken.
    class ContaComCookies(ContaFalsa):
        def __init__(self):
            super().__init__()
            self.cookies = requests.cookies.RequestsCookieJar()
            self.cookies.set("passToken", SEGREDOS["pass_token"])
            self.fechada = False

        def close(self):
            self.fechada = True

    conta = ContaComCookies()
    pendente, _sessao = _login(conta)
    assert pendente._http is None
    assert len(conta.cookies) == 0 and conta.fechada


def test_login_recusa_link_fora_da_xiaomi(monkeypatch):
    class Desafio:
        login_url = "https://golpe.example/login"

    monkeypatch.setattr(coleta, "request_qr_login", lambda *a, **k: Desafio())
    with pytest.raises(coleta.ErroColeta):
        coleta.iniciar_login(ContaFalsa())
