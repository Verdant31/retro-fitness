from datetime import date, datetime, timedelta, timezone

from app import resumo
from mifit.models.heart_rate import HeartRateDailySummary
from mifit.models.sleep import SleepRecord
from mifit.models.steps import StepRecord
from mifit.models.workouts import Workout

BR = -3 * 3600


def _treino(dia: date, hora: int, codigo: int, minutos: int) -> Workout:
    inicio = int(datetime(dia.year, dia.month, dia.day, hora, tzinfo=timezone(timedelta(hours=-3))).timestamp())
    return Workout(
        start_epoch_s=inicio, end_epoch_s=inicio + minutos * 60, utc_offset_s=BR,
        sport=None, source_sport_code=codigo, duration_s=minutos * 60, distance_m=None,
        active_kcal=300, total_kcal=None, avg_hr_bpm=None, max_hr_bpm=None, steps=None,
    )


def _dias(n: int, inicio=date(2026, 1, 1)):
    return [inicio + timedelta(days=i) for i in range(n)]


def _passos(n: int, por_dia: int = 9000):
    return [StepRecord(date=d.isoformat(), steps=por_dia, distance_m=7000, step_calories=None, epoch_s=0) for d in _dias(n)]


def _noites(n: int, minutos: int = 420):
    return [
        SleepRecord(date=d.isoformat(), epoch_s=0, asleep_min=minutos + i, deep_min=90, light_min=None,
                    rem_min=None, awake_min=None, avg_hr_bpm=None, min_hr_bpm=None, max_hr_bpm=None,
                    avg_spo2_pct=None, min_spo2_pct=None, max_spo2_pct=None)
        for i, d in enumerate(_dias(n))
    ]


def test_treinos_absurdos_sao_descartados():
    t = resumo._treinos([
        _treino(date(2026, 3, 2), 18, 308, 60),
        _treino(date(2026, 3, 3), 18, 308, 26 * 60),  # relógio esquecido ligado
        _treino(date(2026, 3, 4), 18, 308, 0),
    ])
    assert t["quantidade"] == 1
    assert t["descartados"] == 2
    assert t["mais_longo"]["min"] == 60


def test_modalidades_por_codigo():
    t = resumo._treinos([_treino(date(2026, 3, 2), 7, c, 40) for c in (1, 3, 7, 308, 999)])
    assert set(t["por_modalidade"]) == {"Corrida", "Trilha", "Bike indoor", "Musculação", "Outros"}
    assert t["codigos_sem_nome"] == [999]


def test_hora_dia_e_sequencia_de_semanas():
    # Treinos às 6h nas segundas de 4 semanas seguidas, depois um buraco, depois mais 1.
    segundas = [date(2026, 3, 2) + timedelta(weeks=i) for i in range(4)] + [date(2026, 5, 4)]
    t = resumo._treinos([_treino(d, 6, 308, 50) for d in segundas])
    assert t["hora_favorita"] == 6
    assert t["dia_favorito"] == "segunda"
    assert t["maior_sequencia_semanas"] == 4
    assert t["mes_mais_treinos"]["mes"] == "março"
    assert t["por_mes"] == [0, 0, 4, 0, 1, 0, 0, 0, 0, 0, 0, 0]


def test_sono_muda_de_angulo_com_pouco_dado():
    assert resumo._sono(_noites(3))["mostrar"] is False
    pouco = resumo._sono(_noites(11))
    assert pouco["modo"] == "pouco" and "media_min" not in pouco
    assert pouco["melhor_noite"]["min"] == 430
    completo = resumo._sono(_noites(40))
    assert completo["modo"] == "completo" and completo["media_min"] > 0


def test_passos_meta_e_sequencia():
    regs = _passos(10, 9000) + [
        StepRecord(date="2026-02-01", steps=2000, distance_m=1500, step_calories=None, epoch_s=0)
    ]
    p = resumo._passos(regs, meta=8000)
    assert p["dias_na_meta"] == 10
    assert p["maior_sequencia_meta"] == 10
    assert p["mostrar"] is False  # menos de 30 dias
    assert resumo._passos(_passos(40), 8000)["mostrar"] is True
    assert p["por_mes"][:3] == [90000, 2000, 0] and len(p["por_mes"]) == 12


def test_coracao_variacao():
    regs = [
        HeartRateDailySummary(date=d.isoformat(), epoch_s=0, avg_bpm=80, max_bpm=150 + i % 5,
                              min_bpm=50, resting_bpm=70 if i < 30 else 60)
        for i, d in enumerate(_dias(90))
    ]
    c = resumo._coracao(regs)
    assert c["repouso_inicio_ano"] == 70 and c["repouso_fim_ano"] == 60
    assert c["repouso_variacao"] == -10


def _serie(codigo, hora, n=10, inicio=date(2026, 3, 2), passo=1, minutos=45):
    return [_treino(inicio + timedelta(days=i * passo), hora, codigo, minutos) for i in range(n)]


def test_personas_arquetipo_e_traco():
    p = lambda regs: resumo.persona({}, resumo._treinos(regs))  # noqa: E731
    sem_treino = resumo._treinos([])
    assert resumo.persona({"media_dia": 3000}, sem_treino)["chave"] == "comeco"
    assert resumo.persona({"media_dia": 8000}, sem_treino)["nome"] == "Passo Firme"
    assert resumo.persona({"media_dia": 12000}, sem_treino)["chave"] == "andarilho"

    # Horário: o título muda e a frase traz o número.
    cedo = p(_serie(308, 6))
    assert (cedo["chave"], cedo["traco"], cedo["nome"]) == ("forca", "cedo", "Ferro da Madrugada")
    assert cedo["frase"].startswith("100% dos seus treinos começaram antes das 8h")
    assert p(_serie(308, 21))["nome"] == "Coruja da Academia"
    assert p(_serie(1, 6))["nome"] == "Pace do Amanhecer"
    assert p(_serie(7, 12))["nome"] == "Pedal do Meio-Dia"
    # Sem traço forte: título do arquétipo.
    assert p(_serie(308, 17))["nome"] == "Rato de Academia"
    # Fim de semana: só sábados (2026-03-07), um por semana.
    assert p(_serie(1, 9, n=10, inicio=date(2026, 3, 7), passo=7))["nome"] == "Longão de Domingo"
    # Duração e trilha.
    assert p(_serie(3, 9, minutos=150))["nome"] == "Fôlego de Montanha"
    assert p(_serie(9, 16, minutos=20))["nome"] == "Mergulho Expresso"


def test_personas_misturas():
    p = lambda regs: resumo.persona({}, resumo._treinos(regs))  # noqa: E731
    dias = lambda codigos: [  # noqa: E731
        _treino(date(2026, 3, 2) + timedelta(days=i), 17, c, 45) for i, c in enumerate(codigos)
    ]
    assert p(dias([1] * 5 + [308] * 5))["chave"] == "hibrido"
    assert p(dias([1] * 3 + [6] * 3 + [9] * 3))["chave"] == "triatlo"
    assert p(dias([1, 1, 6, 6, 308, 308, 2, 3]))["chave"] == "completo"
    # Nas misturas o título não muda com o traço; o traço vira selo.
    mista = p([_treino(date(2026, 3, 2) + timedelta(days=i), 6, c, 45) for i, c in enumerate([1] * 5 + [308] * 5)])
    assert mista["nome"] == "Motor Híbrido" and "100% antes das 8h" in mista["selos"]


def test_virada_de_semestre():
    poucos = _serie(308, 17, n=5, inicio=date(2026, 2, 2), passo=7)
    muitos = _serie(308, 17, n=20, inicio=date(2026, 8, 3), passo=4)
    assert resumo.persona({}, resumo._treinos(poucos + muitos))["traco"] == "arrancada"
    # Primeiro semestre forte só vale com o ano visto até novembro.
    cedo = _serie(308, 17, n=20, inicio=date(2026, 1, 5), passo=4)
    assert resumo.persona({}, resumo._treinos(cedo + _serie(308, 17, n=3, inicio=date(2026, 8, 3))))["traco"] != "largada"
    fim = _serie(308, 17, n=3, inicio=date(2026, 11, 2), passo=7)
    assert resumo.persona({}, resumo._treinos(cedo + fim))["traco"] == "largada"


def test_catalogo_de_personas():
    for chave in resumo.ARQUETIPOS:  # todo perfil tem dois "combina com" que existem
        assert len(resumo.COMBINA[chave]) == 2 and set(resumo.COMBINA[chave]) <= set(resumo.ARQUETIPOS)
    tracos = {"cedo", "noite", "almoco", "fds", "constancia", "volume", "longo", "curto", "arrancada", "largada"}
    for arquetipo, titulos in resumo.TITULOS.items():
        assert set(titulos) == tracos, arquetipo
    todos = [n for n, _f in resumo.ARQUETIPOS.values()] + [t for d in resumo.TITULOS.values() for t in d.values()]
    # Nenhum título no masculino genérico (o relógio não diz o sexo da pessoa).
    for proibido in ("Corredor", "Madrugador", "Explorador", "Andarilho", "Ciclista", "Atleta Completo"):
        assert not any(proibido in t for t in todos), proibido


def test_montar_so_devolve_tipos_simples():
    dados = {
        "passos": _passos(40), "sono": _noites(11), "fc": [], "atividade": [],
        "treinos": [_treino(date(2026, 3, 2) + timedelta(days=i), 17, 308, 60) for i in range(8)],
        "perfil": None,
    }
    saida = resumo.montar(dados)

    def checar(v):
        if isinstance(v, dict):
            for x in v.values():
                checar(x)
        elif isinstance(v, list):
            for x in v:
                checar(x)
        else:
            assert v is None or isinstance(v, (str, int, float, bool)), type(v)

    checar(saida)
    assert saida["persona"]["nome"] == "Rato de Academia"
    assert saida["persona"]["combina"] == ["Motor Híbrido", "Canivete Suíço"]
    assert saida["curiosidades"]["filmes_de_2h"] == 4


def test_triatlo_so_quando_os_tres_esportes_sao_boa_parte_do_ano():
    p = lambda codigos: resumo.persona({}, resumo._treinos([  # noqa: E731
        _treino(date(2026, 1, 5) + timedelta(days=i), 17, c, 45) for i, c in enumerate(codigos)
    ]))
    # Academia em 55%, e um pouco de cada um dos três: não é triatleta.
    assert p([308] * 11 + [1, 1, 1, 6, 6, 6, 9, 9, 9])["chave"] == "forca"
    assert p([1, 6, 9] * 4)["chave"] == "triatlo"


def test_modalidade_que_o_site_nao_conhece_nao_vira_um_pouco_de_tudo():
    p = lambda regs: resumo.persona({}, resumo._treinos(regs))  # noqa: E731
    desconhecida = p(_serie(999, 9))
    assert desconhecida["chave"] == "livre" and desconhecida["nome"] == "Estilo Próprio"


def test_constancia_total_diz_todas():
    semanal = _serie(308, 17, n=20, inicio=date(2026, 1, 7), passo=7)
    p = resumo.persona({}, resumo._treinos(semanal))
    assert p["frase"] == "Você treinou em todas as 20 semanas desde o primeiro treino."


def test_selo_de_passos_sem_a_meta_da_pessoa():
    passos = {**resumo._passos(_passos(40, 9000), 8000), "meta_propria": False}
    selos = resumo.persona(passos, resumo._treinos([]))["selos"]
    assert "8.000 passos ou mais em 40 dias" in selos
    assert not any("Meta" in s for s in selos)
