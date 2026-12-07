"""Gera os perfis de teste usados pela checagem de layout.

Uso (de dentro de backend/):  python ../ferramentas/gerar-perfis.py SAIDA.json
"""

import json, random, sys
from datetime import date, datetime, timedelta, timezone
sys.path.insert(0, ".")
from app import resumo
from mifit.models.steps import StepRecord
from mifit.models.workouts import Workout
from mifit.models.heart_rate import HeartRateDailySummary
from mifit.models.sleep import SleepRecord, SleepSession
BR = timezone(timedelta(hours=-3))
random.seed(7)
dias = [date(2026, 1, 1) + timedelta(days=i) for i in range(335)]

def treino(d, hora, cod, minutos, km=0):
    t = int(datetime(d.year, d.month, d.day, hora, random.randint(0, 50), tzinfo=BR).timestamp())
    return Workout(start_epoch_s=t, end_epoch_s=t + minutos * 60, utc_offset_s=-10800, sport=None, source_sport_code=cod,
                   duration_s=minutos * 60, distance_m=int(km * 1000), active_kcal=300, total_kcal=None,
                   avg_hr_bpm=None, max_hr_bpm=None, steps=None)

def passos(media):
    return [StepRecord(date=d.isoformat(), steps=max(500, int(random.gauss(media, media * .3))), distance_m=int(media * .75), step_calories=None, epoch_s=0) for d in dias]

def fc(ini, fim):
    return [HeartRateDailySummary(date=d.isoformat(), epoch_s=0, avg_bpm=None, max_bpm=150, min_bpm=None,
            resting_bpm=round(ini + (fim - ini) * i / len(dias))) for i, d in enumerate(dias)]

def sono():
    out = []
    for d in dias:
        ini = int(datetime(d.year, d.month, d.day, 23, random.randint(0, 59), tzinfo=BR).timestamp())
        s = SleepSession(start_epoch_s=ini, end_epoch_s=ini + 7 * 3600, utc_offset_s=-10800, asleep_min=410, deep_min=80, light_min=None, rem_min=None, awake_min=None)
        out.append(SleepRecord(date=d.isoformat(), epoch_s=0, asleep_min=410, deep_min=80, light_min=None, rem_min=None, awake_min=None,
                               avg_hr_bpm=None, min_hr_bpm=None, max_hr_bpm=None, avg_spo2_pct=None, min_spo2_pct=None, max_spo2_pct=None, sessions=[s]))
    return out

def perfil(treinos, media=7000):
    return resumo.montar({"passos": passos(media), "sono": sono(), "fc": fc(64, 59), "atividade": [], "treinos": treinos, "perfil": None})

P = {}
P["nadador_noite"] = perfil([treino(d, 20, 9, 50, 2.1) for d in dias if d.weekday() in (0, 2, 4) and random.random() < .8])
P["ciclista_domingo"] = perfil([treino(d, 7 if random.random() < .4 else 10, 6, 120, 55) for d in dias if d.weekday() == 6 or (d.weekday() == 5 and random.random() < .5)])
P["hibrido"] = perfil([treino(d, 18, 1 if d.weekday() % 2 else 308, 55, 8 if d.weekday() % 2 else 0) for d in dias if d.weekday() < 5 and random.random() < .7])
P["so_anda"] = perfil([], media=11500)
P["virada"] = perfil([treino(d, 17, 308, 60) for d in dias if (d.month >= 7 and d.weekday() < 5 and random.random() < .75) or (d.month < 7 and random.random() < .03)])
P["trilheiro"] = perfil([treino(d, 9, 3, 170, 11) for d in dias if d.weekday() == 5 and random.random() < .5] + [treino(d, 12, 2, 40, 3) for d in dias if d.weekday() == 2 and random.random() < .2])
for k, v in P.items():
    pe = v["persona"]
    print(f"{k:18} {pe['nome']:28} | {pe['frase']} | {pe['selos']}")
json.dump(P, open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False)
