"""Gera um exportar.zip falso do app Saúde do iPhone, para testar a leitura.

Uso:  python ferramentas/gerar-export-apple.py SAIDA.zip [ESPERADO.json]

O arquivo imita o que o iPhone exporta: iPhone e Apple Watch contando os mesmos
passos, sono com fases (e o "na cama" do iPhone, que não conta), frequência
cardíaca, treinos no formato antigo (totais na marcação) e no do iOS 16 (totais
em <WorkoutStatistics>), registros com <MetadataEntry> dentro e dados de 2025,
que precisam ser ignorados. ESPERADO.json traz os totais que a leitura tem que dar.
"""

from __future__ import annotations

import json
import sys
import zipfile
from datetime import date, datetime, timedelta, timezone

ANO = 2026
FIM = date(2026, 12, 2)
BR = timezone(timedelta(hours=-3))
IPHONE = "iPhone de Teste"
WATCH = "Apple Watch de Teste"
DEV_IPHONE = "&lt;&lt;HKDevice: 0x280a1c0f0&gt;, name:iPhone, manufacturer:Apple Inc., model:iPhone, hardware:iPhone14,5, software:17.4&gt;"
DEV_WATCH = "&lt;&lt;HKDevice: 0x280a1c2d0&gt;, name:Apple Watch, manufacturer:Apple Inc., model:Watch, hardware:Watch6,1, software:10.4&gt;"


def fmt(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%d %H:%M:%S -0300")


def hora(d: date, h: float) -> datetime:
    return datetime(d.year, d.month, d.day, tzinfo=BR) + timedelta(hours=h)


def rec(tipo, fonte, dev, unit, ini, fim, valor, meta=None):
    base = (f'<Record type="{tipo}" sourceName="{fonte}" sourceVersion="17.4" device="{dev}" '
            f'unit="{unit}" creationDate="{fmt(fim)}" startDate="{fmt(ini)}" endDate="{fmt(fim)}" value="{valor}"')
    if not meta:
        return f" {base}/>\n"
    filhos = "".join(f'  <MetadataEntry key="{k}" value="{v}"/>\n' for k, v in meta.items())
    return f" {base}>\n{filhos} </Record>\n"


def cat(tipo, fonte, dev, ini, fim, valor):
    return (f' <Record type="{tipo}" sourceName="{fonte}" sourceVersion="10.4" device="{dev}" '
            f'creationDate="{fmt(fim)}" startDate="{fmt(ini)}" endDate="{fmt(fim)}" value="{valor}"/>\n')


def gerar():
    partes = ['<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE HealthData [\n<!ELEMENT HealthData (ExportDate,Me,(Record|Correlation|Workout|ActivitySummary|ClinicalRecord)*)>\n]>\n',
              '<HealthData locale="pt_BR">\n <ExportDate value="2026-12-02 21:00:00 -0300"/>\n',
              ' <Me HKCharacteristicTypeIdentifierDateOfBirth="1990-01-01" HKCharacteristicTypeIdentifierBiologicalSex="HKBiologicalSexFemale"/>\n']
    esperado = {"passos": {}, "sono": {}, "repouso": {}, "fc_max": {}, "atividade": {}, "treinos": []}

    # 2025: muito registro que tem que ser ignorado.
    d = date(2025, 6, 1)
    while d < date(2026, 1, 1):
        for h in range(0, 24, 2):
            partes.append(rec("HKQuantityTypeIdentifierHeartRate", WATCH, DEV_WATCH, "count/min", hora(d, h), hora(d, h), 190))
        partes.append(rec("HKQuantityTypeIdentifierStepCount", IPHONE, DEV_IPHONE, "count", hora(d, 10), hora(d, 11), 99999))
        d += timedelta(days=1)

    # A noite de 31/12/2025 para 01/01/2026 conta para 2026.
    ini = hora(date(2025, 12, 31), 23)
    partes.append(cat("HKCategoryTypeIdentifierSleepAnalysis", WATCH, DEV_WATCH, ini, ini + timedelta(hours=8),
                      "HKCategoryValueSleepAnalysisAsleepCore"))
    esperado["sono"]["2026-01-01"] = [480, 0]

    d = date(ANO, 1, 1)
    n = 0
    while d <= FIM:
        com_relogio = d >= date(ANO, 3, 1)
        # Passos: iPhone e relógio contam o dia; fica a fonte que contou mais.
        p_iphone = 6000 + (n % 5) * 300
        p_watch = 8000 + (n % 7) * 500 if com_relogio else 0
        for fonte, dev, total in ((IPHONE, DEV_IPHONE, p_iphone), (WATCH, DEV_WATCH, p_watch)):
            if not total:
                continue
            for h in range(8, 20):
                partes.append(rec("HKQuantityTypeIdentifierStepCount", fonte, dev, "count", hora(d, h), hora(d, h + .9), total // 12))
                partes.append(rec("HKQuantityTypeIdentifierDistanceWalkingRunning", fonte, dev, "km",
                                  hora(d, h), hora(d, h + .9), round(total // 12 * 0.0007, 5)))
        melhor = max(p_iphone // 12 * 12, p_watch // 12 * 12)
        metros = melhor * 0.7
        esperado["passos"][d.isoformat()] = [melhor, round(metros)]

        if com_relogio:
            # Coração: repouso uma vez por dia; vários batimentos com metadado.
            rep = 64 - n // 60
            partes.append(rec("HKQuantityTypeIdentifierRestingHeartRate", WATCH, DEV_WATCH, "count/min", hora(d, 5), hora(d, 23), rep))
            esperado["repouso"][d.isoformat()] = rep
            maximo = 150 + n % 20
            for h, v in ((7, 80), (12, maximo), (18, 120)):
                partes.append(rec("HKQuantityTypeIdentifierHeartRate", WATCH, DEV_WATCH, "count/min", hora(d, h), hora(d, h), v,
                                  {"HKMetadataKeyHeartRateMotionContext": "0"}))
            esperado["fc_max"][d.isoformat()] = maximo
            # Energia ativa (kJ de propósito, para testar a conversão) e minutos de exercício.
            kcal = 400 + n % 50
            partes.append(rec("HKQuantityTypeIdentifierActiveEnergyBurned", WATCH, DEV_WATCH, "kJ", hora(d, 9), hora(d, 10), round(kcal * 4.184, 3)))
            partes.append(rec("HKQuantityTypeIdentifierAppleExerciseTime", WATCH, DEV_WATCH, "min", hora(d, 9), hora(d, 10), 30))
            partes.append(rec("HKQuantityTypeIdentifierAppleExerciseTime", WATCH, DEV_WATCH, "min", hora(d, 18), hora(d, 18.5), 12))
            esperado["atividade"][d.isoformat()] = [42, kcal]

            # Sono da noite anterior, terminando neste dia: fases do relógio + "na cama" do iPhone.
            if d > date(ANO, 3, 1):
                deita = hora(d - timedelta(days=1), 23 + (n % 3) / 6)  # 23h00, 23h10 ou 23h20
                fases = [("AsleepCore", 90), ("AsleepDeep", 45), ("AsleepREM", 30), ("Awake", 5),
                         ("AsleepCore", 120), ("AsleepDeep", 25), ("AsleepREM", 40), ("AsleepCore", 60)]
                t = deita
                partes.append(cat("HKCategoryTypeIdentifierSleepAnalysis", IPHONE, DEV_IPHONE, deita - timedelta(minutes=20),
                                  deita + timedelta(hours=9), "HKCategoryValueSleepAnalysisInBed"))
                dormiu = profundo = 0
                for fase, mins in fases:
                    fim = t + timedelta(minutes=mins)
                    partes.append(cat("HKCategoryTypeIdentifierSleepAnalysis", WATCH, DEV_WATCH, t, fim, f"HKCategoryValueSleepAnalysis{fase}"))
                    if fase != "Awake":
                        dormiu += mins
                    if fase == "AsleepDeep":
                        profundo += mins
                    t = fim
                esperado["sono"][d.isoformat()] = [dormiu, profundo]

        # Treinos.
        dia_sem = d.weekday()
        if dia_sem in (0, 2, 4):  # corrida de manhã, formato antigo
            ini = hora(d, 6.5)
            partes.append(
                f' <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="32.5" durationUnit="min" '
                f'totalDistance="5.2" totalDistanceUnit="km" totalEnergyBurned="310" totalEnergyBurnedUnit="kcal" '
                f'sourceName="{WATCH}" sourceVersion="9.4" device="{DEV_WATCH}" creationDate="{fmt(ini + timedelta(minutes=33))}" '
                f'startDate="{fmt(ini)}" endDate="{fmt(ini + timedelta(minutes=32.5))}">\n'
                f'  <MetadataEntry key="HKIndoorWorkout" value="0"/>\n'
                f'  <WorkoutEvent type="HKWorkoutEventTypeSegment" date="{fmt(ini)}" duration="5" durationUnit="min"/>\n'
                f'  <WorkoutRoute sourceName="{WATCH}" creationDate="{fmt(ini)}" startDate="{fmt(ini)}" endDate="{fmt(ini)}">\n'
                f'   <FileReference path="/workout-routes/route_{d.isoformat()}.gpx"/>\n'
                f'  </WorkoutRoute>\n </Workout>\n')
            esperado["treinos"].append(["Running", int(ini.timestamp()), 1950, 5200, 310, False])
        if dia_sem in (1, 3):  # musculação à noite, formato do iOS 16
            ini = hora(d, 19)
            partes.append(
                f' <Workout workoutActivityType="HKWorkoutActivityTypeTraditionalStrengthTraining" duration="55" durationUnit="min" '
                f'sourceName="{WATCH}" sourceVersion="10.4" device="{DEV_WATCH}" creationDate="{fmt(ini)}" '
                f'startDate="{fmt(ini)}" endDate="{fmt(ini + timedelta(minutes=55))}">\n'
                f'  <MetadataEntry key="HKIndoorWorkout" value="1"/>\n'
                f'  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" startDate="{fmt(ini)}" endDate="{fmt(ini)}" sum="280.4" unit="kcal"/>\n'
                f'  <WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" startDate="{fmt(ini)}" endDate="{fmt(ini)}" average="120" minimum="80" maximum="160" unit="count/min"/>\n'
                f' </Workout>\n')
            esperado["treinos"].append(["TraditionalStrengthTraining", int(ini.timestamp()), 3300, 0, 280, True])
        if dia_sem == 5:  # bike indoor
            ini = hora(d, 9)
            partes.append(
                f' <Workout workoutActivityType="HKWorkoutActivityTypeCycling" duration="45" durationUnit="min" '
                f'sourceName="{WATCH}" sourceVersion="10.4" device="{DEV_WATCH}" creationDate="{fmt(ini)}" '
                f'startDate="{fmt(ini)}" endDate="{fmt(ini + timedelta(minutes=45))}">\n'
                f'  <MetadataEntry key="HKIndoorWorkout" value="1"/>\n'
                f'  <WorkoutStatistics type="HKQuantityTypeIdentifierDistanceCycling" startDate="{fmt(ini)}" endDate="{fmt(ini)}" sum="18.3" unit="km"/>\n'
                f'  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" startDate="{fmt(ini)}" endDate="{fmt(ini)}" sum="400" unit="kcal"/>\n'
                f' </Workout>\n')
            esperado["treinos"].append(["Cycling", int(ini.timestamp()), 2700, 18300, 400, True])
        if dia_sem == 6 and n % 14 == 6:  # yoga de vez em quando
            ini = hora(d, 17)
            partes.append(
                f' <Workout workoutActivityType="HKWorkoutActivityTypeYoga" duration="40" durationUnit="min" '
                f'sourceName="{WATCH}" device="{DEV_WATCH}" creationDate="{fmt(ini)}" startDate="{fmt(ini)}" '
                f'endDate="{fmt(ini + timedelta(minutes=40))}"/>\n')
            esperado["treinos"].append(["Yoga", int(ini.timestamp()), 2400, 0, 0, False])
        d += timedelta(days=1)
        n += 1
    partes.append(' <ActivitySummary dateComponents="2026-12-01" activeEnergyBurned="450" activeEnergyBurnedGoal="500" activeEnergyBurnedUnit="kcal"/>\n')
    partes.append("</HealthData>\n")
    return "".join(partes), esperado


def main() -> None:
    saida = sys.argv[1]
    xml, esperado = gerar()
    with zipfile.ZipFile(saida, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("apple_health_export/export.xml", xml)
        z.writestr("apple_health_export/export_cda.xml", '<?xml version="1.0"?><ClinicalDocument>' + "x" * 50_000 + "</ClinicalDocument>")
        z.writestr("apple_health_export/workout-routes/route_2026-03-02.gpx", "<gpx></gpx>")
    if len(sys.argv) > 2:
        with open(sys.argv[2], "w", encoding="utf-8") as f:
            json.dump(esperado, f)
    print(f"{saida}: {len(xml) / 1e6:.1f} MB de XML")


if __name__ == "__main__":
    main()
