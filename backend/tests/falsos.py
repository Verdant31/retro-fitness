"""Respostas falsas do servidor de contas da Xiaomi, com segredos marcados."""

from __future__ import annotations

import json

SEGREDOS = {
    "pass_token": "SEGREDO-PASSTOKEN-123",
    "ssecurity": "U0VHUkVETy1TU0VDVVJJVFk=",  # base64 válido
    "service_token": "SEGREDO-SERVICETOKEN-456",
    "lp": "https://account.xiaomi.com/lp/SEGREDO-LONGPOLL-789",
    "sts": "https://sts.api.io.mi.com/sts?d=SEGREDO-STS-000",
    "client_sign_marca": "clientSign",
}


class Resp:
    def __init__(self, status=200, body="", cookies=None, headers=None):
        self.status_code = status
        self.text = body
        self.cookies = dict(cookies or {})
        self.headers = dict(headers or {})


class ContaFalsa:
    """Imita account.xiaomi.com: link de login, long poll aprovado e troca STS."""

    def __init__(self, *, sts_falha: Exception | None = None, poll_timeouts: int = 0):
        self.sts_falha = sts_falha
        self.poll_timeouts = poll_timeouts
        self.chamadas: list[str] = []

    def get(self, url, **kwargs):
        self.chamadas.append(url)
        if "longPolling/loginUrl" in url:
            corpo = {
                "code": 0,
                "loginUrl": "https://account.xiaomi.com/longPolling/login?ticket=abc",
                "qr": "https://account.xiaomi.com/qr.png",
                "lp": SEGREDOS["lp"],
            }
            return Resp(body="&&&START&&&" + json.dumps(corpo))
        if url == SEGREDOS["lp"]:
            if self.poll_timeouts:
                self.poll_timeouts -= 1
                import requests

                raise requests.ReadTimeout(f"timeout lendo {SEGREDOS['lp']}")
            corpo = {
                "code": 0,
                "userId": "111",
                "cUserId": "c111",
                "passToken": SEGREDOS["pass_token"],
                "ssecurity": SEGREDOS["ssecurity"],
                "nonce": 12345,
                "location": SEGREDOS["sts"],
            }
            return Resp(body="&&&START&&&" + json.dumps(corpo))
        if url == SEGREDOS["sts"]:
            if self.sts_falha is not None:
                raise self.sts_falha
            return Resp(status=200, cookies={"miothealth_serviceToken": SEGREDOS["service_token"]})
        raise AssertionError(f"endereço inesperado: {url}")
