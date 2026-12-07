"""Transforma os registros do ano nos números da retrospectiva."""

from __future__ import annotations

import collections
from datetime import date, datetime, timedelta, timezone
from statistics import mean
from typing import Any

META_PADRAO = 8000
FUSO_PADRAO_S = -3 * 3600  # Brasília, quando o treino não diz o fuso

# Fora disso é relógio esquecido ligado.
TREINO_MIN_S = 60
TREINO_MAX_S = 5 * 3600

MIN_DIAS_PASSOS = 30
MIN_DIAS_CORACAO = 30
MIN_TREINOS = 5
MIN_NOITES_COMPLETO = 30
MIN_NOITES_POUCO = 5

# Tabela XiaomiWorkoutType do Gadgetbridge.
MODALIDADES = {
    1: "Corrida",
    2: "Caminhada",
    3: "Trilha",
    4: "Trekking",
    5: "Corrida em trilha",
    6: "Ciclismo",
    7: "Bike indoor",
    8: "Treino livre",
    9: "Natação",
    300: "Escada",
    301: "Escada",
    308: "Musculação",
}
GRUPO = {  # modalidade -> família usada na persona
    "Corrida": "corrida",
    "Corrida em trilha": "trilha",
    "Caminhada": "caminhada",
    "Trilha": "trilha",
    "Trekking": "trilha",
    "Ciclismo": "bike",
    "Bike indoor": "bike",
    "Musculação": "forca",
    "Treino livre": "forca",
    "Escada": "forca",
    "Natação": "agua",
    "Treino funcional": "forca",
    "HIIT": "forca",
    "Yoga": "equilibrio",
    "Pilates": "equilibrio",
    "Alongamento": "equilibrio",
    "Dança": "danca",
    "Futebol": "bola",
    "Basquete": "bola",
    "Vôlei": "bola",
    "Tênis": "bola",
    "Tênis de mesa": "bola",
    "Badminton": "bola",
    "Luta": "luta",
    "Cardio": "cardio",
    "Elíptico": "cardio",
    "Remo": "cardio",
    "Pular corda": "cardio",
}

MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho",
         "agosto", "setembro", "outubro", "novembro", "dezembro"]
DIAS_SEMANA = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"]

KM_MARATONA = 42.195
KM_SP_RIO = 430
KCAL_BRIGADEIRO = 100
KCAL_PIZZA_GRANDE = 2300


def montar(dados: dict[str, Any]) -> dict[str, Any]:
    perfil = dados.get("perfil")
    meta = getattr(perfil, "step_goal", None)
    passos = _passos(dados.get("passos") or [], meta or META_PADRAO)
    # O app Saúde não exporta a meta.
    passos["meta_propria"] = bool(meta)
    sono = _sono(dados.get("sono") or [])
    coracao = _coracao(dados.get("fc") or [])
    treinos = _treinos(dados.get("treinos") or [])
    atividade = _atividade(dados.get("atividade") or [])
    return {
        "passos": passos,
        "sono": sono,
        "coracao": coracao,
        "treinos": treinos,
        "atividade": atividade,
        "curiosidades": _curiosidades(passos, treinos, atividade),
        "persona": persona(passos, treinos, coracao),
    }


def _passos(regs: list, meta: int) -> dict[str, Any]:
    dias = {r.date: r for r in regs if (r.steps or 0) > 0}
    if not dias:
        return {"mostrar": False, "dias": 0}
    total = sum(r.steps for r in dias.values())
    top = max(dias.values(), key=lambda r: r.steps)
    por_mes: collections.Counter[int] = collections.Counter()
    por_semana: collections.Counter[tuple[int, int]] = collections.Counter()
    for r in dias.values():
        d = date.fromisoformat(r.date)
        por_mes[d.month] += r.steps
        por_semana[d.isocalendar()[:2]] += r.steps
    mes_top = max(por_mes, key=por_mes.get)
    (ano_s, sem), passos_sem = por_semana.most_common(1)[0]
    segunda = date.fromisocalendar(ano_s, sem, 1)
    return {
        "mostrar": len(dias) >= MIN_DIAS_PASSOS,
        "dias": len(dias),
        "total": total,
        "km": round(sum(r.distance_m or 0 for r in dias.values()) / 1000, 1),
        "media_dia": round(total / len(dias)),
        "dia_recorde": {"data": top.date, "passos": top.steps},
        "mes_mais_ativo": {"mes": MESES[mes_top - 1], "passos": por_mes[mes_top]},
        "por_mes": [por_mes.get(m, 0) for m in range(1, 13)],
        "melhor_semana": {"inicio": segunda.isoformat(), "passos": passos_sem},
        "meta": meta,
        "dias_na_meta": sum(1 for r in dias.values() if r.steps >= meta),
        "maior_sequencia_meta": _maior_sequencia(
            [date.fromisoformat(d) for d, r in dias.items() if r.steps >= meta], timedelta(days=1)
        ),
    }


def _maior_sequencia(itens: list[date], passo: timedelta) -> int:
    melhor = atual = 0
    anterior: date | None = None
    for d in sorted(set(itens)):
        atual = atual + 1 if anterior is not None and d - anterior == passo else 1
        melhor = max(melhor, atual)
        anterior = d
    return melhor


def _sono(regs: list) -> dict[str, Any]:
    noites = [r for r in regs if (r.asleep_min or 0) > 0]
    if len(noites) < MIN_NOITES_POUCO:
        return {"mostrar": False, "modo": "nenhum", "noites": len(noites)}
    melhor = max(noites, key=lambda r: r.asleep_min)
    base = {
        "mostrar": True,
        "noites": len(noites),
        "melhor_noite": {"data": melhor.date, "min": melhor.asleep_min},
    }
    if len(noites) < MIN_NOITES_COMPLETO:
        return {**base, "modo": "pouco"}
    profundo = [r.deep_min for r in noites if r.deep_min is not None]
    return {
        **base,
        "modo": "completo",
        "hora_dormir": _hora_dormir(noites),
        "horas_total": round(sum(r.asleep_min for r in noites) / 60),
        "media_min": round(mean(r.asleep_min for r in noites)),
        "media_profundo_min": round(mean(profundo)) if profundo else None,
    }


def _hora_dormir(noites: list) -> str | None:
    # Minutos desde o meio-dia, para 23h e 1h ficarem perto.
    desde_meio_dia = []
    for r in noites:
        sessoes = [x for x in (getattr(r, "sessions", None) or []) if x.asleep_min >= 180]
        if not sessoes:
            continue
        noite = max(sessoes, key=lambda x: x.asleep_min)
        offset = noite.utc_offset_s if noite.utc_offset_s is not None else FUSO_PADRAO_S
        local = datetime.fromtimestamp(noite.start_epoch_s, timezone.utc) + timedelta(seconds=offset)
        desde_meio_dia.append((local.hour * 60 + local.minute - 720) % 1440)
    if len(desde_meio_dia) < MIN_NOITES_POUCO:
        return None
    m = (round(mean(desde_meio_dia)) + 720) % 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def _coracao(regs: list) -> dict[str, Any]:
    repouso = sorted((r.date, r.resting_bpm) for r in regs if r.resting_bpm)
    if not repouso:
        return {"mostrar": False, "dias": 0}
    inicio = round(mean(b for _d, b in repouso[:30]))
    fim = round(mean(b for _d, b in repouso[-30:]))
    maximo = max((r for r in regs if r.max_bpm), key=lambda r: r.max_bpm, default=None)
    return {
        "mostrar": len(repouso) >= MIN_DIAS_CORACAO,
        "dias": len(repouso),
        "repouso_media": round(mean(b for _d, b in repouso)),
        "repouso_inicio_ano": inicio,
        "repouso_fim_ano": fim,
        "repouso_variacao": fim - inicio,
        "pico": {"data": maximo.date, "bpm": maximo.max_bpm} if maximo else None,
    }


def nome_modalidade(w: Any) -> str:
    return getattr(w, "modalidade", None) or MODALIDADES.get(w.source_sport_code, "Outros")


def _hora_local(w: Any) -> datetime:
    offset = w.utc_offset_s if w.utc_offset_s is not None else FUSO_PADRAO_S
    return datetime.fromtimestamp(w.start_epoch_s, timezone.utc) + timedelta(seconds=offset)


def _treinos(regs: list) -> dict[str, Any]:
    validos = [w for w in regs if w.duration_s and TREINO_MIN_S <= w.duration_s <= TREINO_MAX_S]
    descartados = len(regs) - len(validos)
    if not validos:
        return {"mostrar": False, "quantidade": 0, "descartados": descartados}

    por_mod: collections.Counter[str] = collections.Counter()
    min_mod: collections.Counter[str] = collections.Counter()
    km_grupo: collections.Counter[str] = collections.Counter()
    cedo = noite = almoco = fds = 0
    horas: collections.Counter[int] = collections.Counter()
    dias_sem: collections.Counter[int] = collections.Counter()
    meses: collections.Counter[int] = collections.Counter()
    semanas: list[date] = []
    for w in validos:
        nome = nome_modalidade(w)
        por_mod[nome] += 1
        min_mod[nome] += w.duration_s // 60
        km_grupo[GRUPO.get(nome, "outros")] += (w.distance_m or 0) / 1000
        local = _hora_local(w)
        cedo += 4 <= local.hour < 8
        almoco += 11 <= local.hour < 14
        noite += local.hour >= 19 or local.hour < 4
        fds += local.weekday() >= 5
        horas[local.hour] += 1
        dias_sem[local.weekday()] += 1
        meses[local.month] += 1
        semanas.append(local.date() - timedelta(days=local.weekday()))

    longo = max(validos, key=lambda w: w.duration_s)
    minutos = sum(w.duration_s for w in validos) // 60
    mes_top = meses.most_common(1)[0][0]
    n = len(validos)
    pct = lambda x: round(100 * x / n)  # noqa: E731
    semanas_periodo = (max(semanas) - min(semanas)).days // 7 + 1
    return {
        "mostrar": len(validos) >= MIN_TREINOS,
        "quantidade": len(validos),
        "descartados": descartados,
        "minutos": minutos,
        "horas": round(minutos / 60),
        "km": round(sum(w.distance_m or 0 for w in validos) / 1000, 1),
        "kcal": sum((w.total_kcal or w.active_kcal or 0) for w in validos),
        "por_modalidade": dict(por_mod.most_common()),
        "minutos_por_modalidade": dict(min_mod.most_common()),
        "favorita": por_mod.most_common(1)[0][0],
        "mais_longo": {
            "modalidade": nome_modalidade(longo),
            "min": longo.duration_s // 60,
            "data": _hora_local(longo).date().isoformat(),
        },
        "media_min": round(minutos / n),
        "km_por_grupo": {g: round(km, 1) for g, km in km_grupo.most_common() if km >= 1},
        "pct_cedo": pct(cedo),
        "pct_almoco": pct(almoco),
        "pct_noite": pct(noite),
        "pct_fim_de_semana": pct(fds),
        "semestres": [sum(meses[m] for m in range(1, 7)), sum(meses[m] for m in range(7, 13))],
        "ultimo_mes": max(meses),
        "semanas_ativas": len(set(semanas)),
        "semanas_periodo": semanas_periodo,
        "hora_favorita": horas.most_common(1)[0][0],
        "dia_favorito": DIAS_SEMANA[dias_sem.most_common(1)[0][0]],
        "mes_mais_treinos": {"mes": MESES[mes_top - 1], "treinos": meses[mes_top]},
        "por_mes": [meses.get(m, 0) for m in range(1, 13)],
        "maior_sequencia_semanas": _maior_sequencia(semanas, timedelta(days=7)),
        "codigos_sem_nome": sorted(
            {w.source_sport_code for w in validos if w.source_sport_code not in MODALIDADES}
            - {None}
        ),
    }


def _atividade(regs: list) -> dict[str, Any]:
    if not regs:
        return {"dias": 0}
    return {
        "dias": len(regs),
        "minutos_ativos": sum(r.activity_min or 0 for r in regs),
        "kcal_ativas": sum(r.active_kcal or 0 for r in regs),
    }


def _curiosidades(passos: dict, treinos: dict, atividade: dict) -> dict[str, Any]:
    km = passos.get("km") or 0
    kcal = atividade.get("kcal_ativas") or treinos.get("kcal") or 0
    return {
        "maratonas": round(km / KM_MARATONA, 1),
        "viagens_sp_rio": round(km / KM_SP_RIO, 1),
        "brigadeiros": round(kcal / KCAL_BRIGADEIRO),
        "pizzas_grandes": round(kcal / KCAL_PIZZA_GRANDE),
        "filmes_de_2h": round((treinos.get("minutos") or 0) / 120),
    }


# Perfil = arquétipo (o que a pessoa mais fez) + traço mais forte do ano. Os
# outros traços viram selos. O relógio não informa o sexo, então nenhum título
# flexiona gênero.

ARQUETIPOS = {
    "forca": ("Rato de Academia", "A academia já devia cobrar aluguel de você."),
    "corrida": ("Lenda do Asfalto", "Asfalto, fone de ouvido e quilômetros na conta."),
    "bike": ("Fera do Pedal", "Duas rodas e nenhuma desculpa."),
    "caminhada": ("Pé na Estrada", "Rua, parque ou orla: você foi ver o mundo a pé."),
    "trilha": ("Alma de Trilha", "Asfalto é pouco: você foi atrás de terra e subida."),
    "agua": ("Tubarão da Piscina", "Na água você se sente em casa."),
    "hibrido": ("Motor Híbrido", "Corrida e musculação na mesma medida: fôlego e força."),
    "triatlo": ("Alma de Triatlo", "Nadar, pedalar e correr: você fez os três."),
    "completo": ("Canivete Suíço", "Um pouco de tudo, e tudo com vontade."),
    "equilibrio": ("Mestre do Equilíbrio", "Postura, respiração e calma, treino após treino."),
    "danca": ("Pé de Valsa", "Com música tocando, o seu corpo não para."),
    "bola": ("Craque do Jogo", "Bola rolando e jogo marcado na agenda."),
    "luta": ("Faixa Preta", "Guarda alta e disciplina, round após round."),
    "cardio": ("Fôlego de Aço", "Cardio em dia: o fôlego agradece."),
    "livre": ("Estilo Próprio", "Treino do seu jeito, sem seguir receita."),
    "andarilho": ("Sola Gasta", "Sem treino marcado, mas sempre em movimento."),
    "passo_firme": ("Passo Firme", "Sem treino marcado, e mesmo assim acima da média do mundo."),
    "comeco": ("Primeiro Capítulo", "Todo atleta começou por algum lugar. O seu foi este ano."),
}

TITULOS = {
    "forca": {
        "cedo": "Ferro da Madrugada", "noite": "Coruja da Academia", "almoco": "Ferro na Hora do Almoço",
        "fds": "Força de Fim de Semana", "constancia": "Relógio Suíço do Ferro", "volume": "Máquina de Academia",
        "longo": "Maratona de Séries", "curto": "Treino Expresso", "arrancada": "Virada de Chave",
        "largada": "Largada Forte",
    },
    "corrida": {
        "cedo": "Pace do Amanhecer", "noite": "Asfalto Noturno", "almoco": "Corrida do Meio-Dia",
        "fds": "Longão de Domingo", "constancia": "Rodagem Sem Falta", "volume": "Máquina de Quilômetros",
        "longo": "Fôlego de Maratona", "curto": "Tiro Curto", "arrancada": "Ritmo em Alta",
        "largada": "Largada Forte",
    },
    "bike": {
        "cedo": "Pedal do Amanhecer", "noite": "Pedal Noturno", "almoco": "Pedal do Meio-Dia",
        "fds": "Pedal de Domingo", "constancia": "Giro Sem Pausa", "volume": "Máquina de Pedal",
        "longo": "Giro de Longa Distância", "curto": "Giro Rápido", "arrancada": "Marcha Acima",
        "largada": "Largada no Pedal",
    },
    "caminhada": {
        "cedo": "Caminhada do Amanhecer", "noite": "Passo da Noite", "almoco": "Volta do Almoço",
        "fds": "Passeio de Domingo", "constancia": "Passo Sem Falta", "volume": "Máquina de Passos",
        "longo": "Alma de Peregrino", "curto": "Volta no Quarteirão", "arrancada": "Passo Acelerado",
        "largada": "Largada a Pé",
    },
    "trilha": {
        "cedo": "Trilha do Nascer do Sol", "noite": "Trilha à Luz da Lua", "almoco": "Trilha do Meio-Dia",
        "fds": "Trilha de Fim de Semana", "constancia": "Trilha Sem Pausa", "volume": "Máquina de Trilha",
        "longo": "Fôlego de Montanha", "curto": "Trilha Expressa", "arrancada": "Subida Forte",
        "largada": "Largada na Trilha",
    },
    "agua": {
        "cedo": "Raia do Amanhecer", "noite": "Raia Noturna", "almoco": "Mergulho do Almoço",
        "fds": "Mergulho de Domingo", "constancia": "Raia Sem Pausa", "volume": "Máquina de Braçadas",
        "longo": "Fôlego de Travessia", "curto": "Mergulho Expresso", "arrancada": "Braçada em Alta",
        "largada": "Largada na Raia",
    },
}

COMBINA = {
    "forca": ("hibrido", "completo"),
    "corrida": ("hibrido", "bike"),
    "bike": ("triatlo", "corrida"),
    "caminhada": ("trilha", "andarilho"),
    "trilha": ("caminhada", "corrida"),
    "agua": ("triatlo", "completo"),
    "hibrido": ("forca", "corrida"),
    "triatlo": ("agua", "bike"),
    "completo": ("hibrido", "triatlo"),
    "equilibrio": ("danca", "caminhada"),
    "danca": ("equilibrio", "cardio"),
    "bola": ("corrida", "luta"),
    "luta": ("forca", "bola"),
    "cardio": ("forca", "corrida"),
    "livre": ("completo", "hibrido"),
    "andarilho": ("caminhada", "passo_firme"),
    "passo_firme": ("andarilho", "comeco"),
    "comeco": ("passo_firme", "caminhada"),
}

# Nas misturas o título não muda com o traço.
MISTURAS = {"hibrido", "triatlo", "completo"}

VERBO_KM = {
    "corrida": "corridos", "bike": "pedalados", "caminhada": "caminhados",
    "trilha": "de trilha", "agua": "nadados",
}


def _n(x: float) -> str:
    if isinstance(x, float) and not x.is_integer():
        return f"{x:,.1f}".replace(",", "_").replace(".", ",").replace("_", ".")
    return f"{int(x):,}".replace(",", ".")


def persona(passos: dict, treinos: dict, coracao: dict | None = None) -> dict[str, Any]:
    arquetipo = _arquetipo(passos, treinos)
    tracos = _tracos(treinos) if treinos.get("quantidade", 0) >= MIN_TREINOS else []
    nome, frase = ARQUETIPOS[arquetipo]
    traco = None
    if tracos and arquetipo not in MISTURAS and tracos[0][0] in TITULOS.get(arquetipo, {}):
        traco = tracos[0][0]
        nome = TITULOS[arquetipo][traco]
        frase = tracos[0][2]
    elif arquetipo in ("andarilho", "passo_firme"):
        frase = f"Sem treino marcado, mas {_n(passos.get('media_dia', 0))} passos por dia, em média."
    selos = [texto for chave, _s, _f, texto in tracos if chave != traco]
    selos += _selos_extras(arquetipo, passos, treinos, coracao or {}, {c for c, *_ in tracos})
    return {
        "chave": arquetipo,
        "traco": traco,
        "nome": nome,
        "frase": frase,
        "selos": selos[:3],
        "combina": [ARQUETIPOS[c][0] for c in COMBINA[arquetipo]],
    }


def _arquetipo(passos: dict, treinos: dict) -> str:
    quantidade = treinos.get("quantidade", 0)
    if quantidade < MIN_TREINOS:
        media = passos.get("media_dia", 0)
        if media >= 10000:
            return "andarilho"
        # Acima da média mundial de cerca de 5 mil passos (Althoff et al., 2017).
        return "passo_firme" if media >= 7000 else "comeco"

    familias: collections.Counter[str] = collections.Counter()
    for nome, n in (treinos.get("por_modalidade") or {}).items():
        familias[GRUPO.get(nome, "outros")] += n
    parte = {f: n / quantidade for f, n in familias.items()}
    tres = ("corrida", "bike", "agua")
    if all(parte.get(f, 0) >= 0.15 for f in tres) and sum(parte.get(f, 0) for f in tres) >= 0.6:
        return "triatlo"
    familia, n = familias.most_common(1)[0]
    if parte.get("corrida", 0) >= 0.3 and parte.get("forca", 0) >= 0.3 and n / quantidade < 0.65:
        return "hibrido"
    if n / quantidade < 0.5:
        variadas = [f for f, p in parte.items() if f != "outros" and p >= 0.1]
        if len(variadas) >= 3 or familia == "outros":
            return "completo"
    return familia if familia in ARQUETIPOS else "livre"


def _tracos(t: dict) -> list[tuple[str, float, str, str]]:
    """(chave, força, frase, selo), do mais forte para o mais fraco."""
    n = t["quantidade"]
    media = t.get("media_min", 0)
    a, b = t.get("semestres", [0, 0])
    ativas, periodo = t.get("semanas_ativas", 0), t.get("semanas_periodo", 1)
    achados = []
    if t.get("pct_cedo", 0) >= 50:
        p = t["pct_cedo"]
        achados.append(("cedo", p / 100 + 0.1, f"{p}% dos seus treinos começaram antes das 8h.", f"{p}% antes das 8h"))
    if t.get("pct_noite", 0) >= 50:
        p = t["pct_noite"]
        achados.append(("noite", p / 100 + 0.1, f"{p}% dos seus treinos começaram depois das 19h.", f"{p}% depois das 19h"))
    if t.get("pct_almoco", 0) >= 45:
        p = t["pct_almoco"]
        achados.append(("almoco", p / 100 + 0.1, f"{p}% dos seus treinos foram entre 11h e 14h.", f"{p}% na hora do almoço"))
    if t.get("pct_fim_de_semana", 0) >= 60:
        p = t["pct_fim_de_semana"]
        achados.append(("fds", p / 100, f"{p}% dos seus treinos caíram no sábado ou no domingo.", f"{p}% no fim de semana"))
    if periodo >= 12 and ativas / periodo >= 0.8:
        todas = ativas == periodo
        achados.append((
            "constancia", ativas / periodo,
            f"Você treinou em todas as {periodo} semanas desde o primeiro treino." if todas
            else f"Você treinou em {ativas} das {periodo} semanas desde o primeiro treino.",
            f"Todas as {periodo} semanas com treino" if todas else f"{ativas} de {periodo} semanas com treino",
        ))
    if n >= 200:
        achados.append((
            "volume", min(1.0, n / 250) + 0.05,
            f"{_n(n)} treinos no ano, perto de {round(n / 52)} por semana.", f"{_n(n)} treinos no ano",
        ))
    if media >= 85:
        achados.append(("longo", 0.8, f"Os seus treinos duraram {media} minutos, em média.", f"{media} min por treino"))
    elif 0 < media <= 25:
        achados.append(("curto", 0.75, f"Entra, faz e sai: {media} minutos por treino, em média.", f"{media} min por treino"))
    if b >= 15 and b >= 2 * a:
        x = "muito mais" if a == 0 else f"{_n(round(b / a, 1))} vezes mais"
        achados.append(("arrancada", 0.7, f"O segundo semestre teve {x} treinos que o primeiro.", "2º semestre mais forte"))
    # Antes de novembro, todo mundo pareceria ter parado.
    if a >= 15 and a >= 2 * b and t.get("ultimo_mes", 0) >= 11:
        x = "muito mais" if b == 0 else f"{_n(round(a / b, 1))} vezes mais"
        achados.append(("largada", 0.6, f"O primeiro semestre teve {x} treinos que o segundo.", "1º semestre mais forte"))
    return sorted(achados, key=lambda x: -x[1])


def _selos_extras(arquetipo: str, passos: dict, treinos: dict, coracao: dict, tracos: set) -> list[str]:
    selos = []
    if treinos.get("maior_sequencia_semanas", 0) >= 6 and "constancia" not in tracos:
        selos.append(f"{treinos['maior_sequencia_semanas']} semanas seguidas")
    km = treinos.get("km_por_grupo") or {}
    grupo = arquetipo if arquetipo in VERBO_KM else next(iter(km), None)
    if grupo in VERBO_KM and km.get(grupo, 0) >= 20:
        selos.append(f"{_n(round(km[grupo]))} km {VERBO_KM[grupo]}")
    if passos.get("mostrar") and passos.get("dias_na_meta", 0) >= 30:
        if passos.get("meta_propria", True):
            selos.append(f"Meta de passos em {passos['dias_na_meta']} dias")
        else:
            selos.append(f"{_n(passos['meta'])} passos ou mais em {passos['dias_na_meta']} dias")
    if coracao.get("mostrar") and coracao.get("repouso_variacao", 0) <= -3:
        selos.append(f"Coração em repouso {-coracao['repouso_variacao']} bpm mais calmo")
    return selos
