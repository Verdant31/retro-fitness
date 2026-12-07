"""Retrospectiva a partir do app Saúde do iPhone.

O navegador lê o arquivo exportado (frontend/apple.js) e manda só os totais
de cada dia, neste formato:

    ano: int
    passos:    [dia, passos, metros]
    sono:      [dia, min dormindo, min de sono profundo | null, [[início (s), min, fuso (s)], ...]]
    fc:        [dia, repouso | null, máxima | null]
    atividade: [dia, min de exercício, kcal ativas]
    treinos:   [tipo do app Saúde, início (s), fuso (s), duração (s), metros, kcal, em ambiente fechado]
"""

from __future__ import annotations

import re
from datetime import date, datetime, timezone
from types import SimpleNamespace
from typing import Any

from app import resumo

MAX_DIAS = 366
MAX_TREINOS = 3000
MAX_SESSOES = 12
DIA = re.compile(r"\d{4}-\d{2}-\d{2}")
TIPO = re.compile(r"[A-Za-z]{0,40}")

# Tipo de treino do app Saúde (HKWorkoutActivityType sem o prefixo) ->
# (código do Mi Fitness, quando existe, e nome na tela).
TREINOS: dict[str, tuple[int | None, str]] = {
    "Running": (1, "Corrida"),
    "Walking": (2, "Caminhada"),
    "Hiking": (3, "Trilha"),
    "Cycling": (6, "Ciclismo"),
    "HandCycling": (6, "Ciclismo"),
    "Swimming": (9, "Natação"),
    "StairClimbing": (300, "Escada"),
    "Stairs": (300, "Escada"),
    "TraditionalStrengthTraining": (308, "Musculação"),
    "FunctionalStrengthTraining": (None, "Treino funcional"),
    "CrossTraining": (None, "Treino funcional"),
    "CoreTraining": (None, "Treino funcional"),
    "HighIntensityIntervalTraining": (None, "HIIT"),
    "MixedCardio": (None, "Cardio"),
    "Elliptical": (None, "Elíptico"),
    "Rowing": (None, "Remo"),
    "Yoga": (None, "Yoga"),
    "Pilates": (None, "Pilates"),
    "MindAndBody": (None, "Yoga"),
    "Flexibility": (None, "Alongamento"),
    "Cooldown": (None, "Alongamento"),
    "Dance": (None, "Dança"),
    "CardioDance": (None, "Dança"),
    "SocialDance": (None, "Dança"),
    "Barre": (None, "Dança"),
    "Soccer": (None, "Futebol"),
    "Basketball": (None, "Basquete"),
    "Volleyball": (None, "Vôlei"),
    "Tennis": (None, "Tênis"),
    "TableTennis": (None, "Tênis de mesa"),
    "Badminton": (None, "Badminton"),
    "Boxing": (None, "Luta"),
    "Kickboxing": (None, "Luta"),
    "MartialArts": (None, "Luta"),
    "Wrestling": (None, "Luta"),
    "JumpRope": (None, "Pular corda"),
    "Climbing": (None, "Escalada"),
    "SkatingSports": (None, "Patins"),
    "SurfingSports": (None, "Surfe"),
    "PaddleSports": (None, "Remo"),
}
CODIGO_BIKE_INDOOR = 7


class Invalido(Exception):
    pass


def _dia(valor: Any, ano: int) -> str:
    if not isinstance(valor, str) or not DIA.fullmatch(valor):
        raise Invalido
    try:
        d = date.fromisoformat(valor)
    except ValueError:
        raise Invalido from None
    if d.year != ano:
        raise Invalido
    return valor


def _num(valor: Any, minimo: float, maximo: float, nulo: bool = False) -> Any:
    if valor is None and nulo:
        return None
    if isinstance(valor, bool) or not isinstance(valor, (int, float)) or not minimo <= valor <= maximo:
        raise Invalido
    return int(round(valor))


def _lista(corpo: dict, chave: str, maximo: int, campos: int) -> list:
    itens = corpo.get(chave, [])
    if not isinstance(itens, list) or len(itens) > maximo:
        raise Invalido
    for item in itens:
        if not isinstance(item, list) or len(item) != campos:
            raise Invalido
    return itens


def _sem_repetir(dias: list[str]) -> None:
    if len(set(dias)) != len(dias):
        raise Invalido


def registros(corpo: Any, hoje: date) -> dict[str, Any]:
    if not isinstance(corpo, dict) or corpo.get("ano") != hoje.year:
        raise Invalido
    ano = hoje.year
    # Instantes aceitos: o ano inteiro, com folga para fusos e para a noite de 31/12.
    ini_ano = datetime(ano, 1, 1, tzinfo=timezone.utc).timestamp() - 2 * 86400
    fim_ano = datetime(ano + 1, 1, 1, tzinfo=timezone.utc).timestamp() + 2 * 86400
    fuso = (-14 * 3600, 14 * 3600)

    passos = [
        SimpleNamespace(date=_dia(d, ano), steps=_num(p, 0, 200_000), distance_m=_num(m, 0, 300_000))
        for d, p, m in _lista(corpo, "passos", MAX_DIAS, 3)
    ]
    sono = []
    for d, minutos, profundo, sessoes in _lista(corpo, "sono", MAX_DIAS, 4):
        if not isinstance(sessoes, list) or len(sessoes) > MAX_SESSOES:
            raise Invalido
        lista = []
        for s in sessoes:
            if not isinstance(s, list) or len(s) != 3:
                raise Invalido
            lista.append(SimpleNamespace(
                start_epoch_s=_num(s[0], ini_ano, fim_ano), asleep_min=_num(s[1], 0, 1440),
                utc_offset_s=_num(s[2], *fuso),
            ))
        sono.append(SimpleNamespace(
            date=_dia(d, ano), asleep_min=_num(minutos, 0, 1440),
            deep_min=_num(profundo, 0, 1440, nulo=True), sessions=lista,
        ))
    fc = [
        SimpleNamespace(date=_dia(d, ano), resting_bpm=_num(r, 25, 150, nulo=True), max_bpm=_num(m, 30, 250, nulo=True))
        for d, r, m in _lista(corpo, "fc", MAX_DIAS, 3)
    ]
    atividade = [
        SimpleNamespace(date=_dia(d, ano), activity_min=_num(m, 0, 1440), active_kcal=_num(k, 0, 20_000))
        for d, m, k in _lista(corpo, "atividade", MAX_DIAS, 3)
    ]
    treinos = []
    for tipo, inicio, fuso_s, duracao, metros, kcal, fechado in _lista(corpo, "treinos", MAX_TREINOS, 7):
        if not isinstance(tipo, str) or not TIPO.fullmatch(tipo) or not isinstance(fechado, bool):
            raise Invalido
        codigo, nome = TREINOS.get(tipo, (None, "Outros"))
        if codigo == 6 and fechado:
            codigo, nome = CODIGO_BIKE_INDOOR, "Bike indoor"
        treinos.append(SimpleNamespace(
            source_sport_code=codigo, modalidade=nome,
            start_epoch_s=_num(inicio, ini_ano, fim_ano), utc_offset_s=_num(fuso_s, *fuso),
            duration_s=_num(duracao, 0, 7 * 86400), distance_m=_num(metros, 0, 1_000_000),
            total_kcal=None, active_kcal=_num(kcal, 0, 20_000),
        ))
    for lista in (passos, sono, fc, atividade):
        _sem_repetir([r.date for r in lista])
    return {"passos": passos, "sono": sono, "fc": fc, "atividade": atividade, "treinos": treinos, "perfil": None}


def montar(corpo: Any, hoje: date) -> dict[str, Any] | None:
    """None se não houver nada do ano."""
    dados = registros(corpo, hoje)
    if not any(dados[k] for k in ("passos", "sono", "fc", "treinos")):
        return None
    return {**resumo.montar(dados), "fonte": "apple"}

