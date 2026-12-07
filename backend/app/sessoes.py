"""Pedidos de login em andamento, só na memória. O resultado é entregue uma vez."""

from __future__ import annotations

import secrets
import threading
import time
from collections import defaultdict, deque
from dataclasses import dataclass, field
from datetime import date
from typing import Any, Callable

from app import coleta, resumo
from app.registro import Registro

PRAZO_APROVACAO_S = 5 * 60  # tempo para a pessoa fazer o sign in na Xiaomi
PRAZO_RESULTADO_S = 10 * 60  # tempo para buscar o resultado depois de pronto
PRAZO_ERRO_S = 60  # um pedido com erro só precisa durar até a página ler o erro
MAX_PEDIDOS = 40
MAX_POR_IP = 5
JANELA_IP_S = 10 * 60
# Todos os logins saem do IP do servidor; uma enxurrada faria a Xiaomi bloqueá-lo.
MAX_NOVOS_POR_MINUTO = 30


class Cancelado(Exception):
    pass


class Recusado(Exception):
    def __init__(self, codigo: str) -> None:
        super().__init__(codigo)
        self.codigo = codigo


@dataclass(repr=False)
class Pedido:
    id: str
    criado: float
    estado: str = "aguardando_aprovacao"  # -> coletando -> pronto | erro
    progresso: float = 0.0
    erro: str | None = None
    pronto_em: float | None = None
    resultado: dict[str, Any] | None = None
    cancelado: threading.Event = field(default_factory=threading.Event)

    def publico(self) -> dict[str, Any]:
        return {"estado": self.estado, "progresso": round(self.progresso, 2), "erro": self.erro}


class Pedidos:
    def __init__(
        self,
        *,
        iniciar: Callable[[], coleta.LoginPendente] = coleta.iniciar_login,
        aguardar: Callable[..., Any] = coleta.aguardar_aprovacao,
        regiao: Callable[..., Any] = coleta.descobrir_regiao,
        puxar: Callable[..., Any] = coleta.puxar_ano,
        hoje: Callable[[], date] = date.today,
        relogio: Callable[[], float] = time.monotonic,
        registro: Registro | None = None,
    ) -> None:
        self._registro = registro or Registro()
        self._iniciar, self._aguardar, self._regiao, self._puxar = iniciar, aguardar, regiao, puxar
        self._hoje, self._relogio = hoje, relogio
        self._pedidos: dict[str, Pedido] = {}
        self._por_ip: dict[str, deque[float]] = defaultdict(deque)
        self._novos: deque[float] = deque()
        self._trava = threading.Lock()


    def criar(self, ip: str) -> tuple[str, str]:
        agora = self._relogio()
        with self._trava:
            self._limpar(agora)
            if len(self._pedidos) >= MAX_PEDIDOS:
                raise Recusado("lotado")
            while self._novos and agora - self._novos[0] > 60:
                self._novos.popleft()
            if len(self._novos) >= MAX_NOVOS_POR_MINUTO:
                raise Recusado("lotado")
            fila = self._por_ip[ip]
            while fila and agora - fila[0] > JANELA_IP_S:
                fila.popleft()
            if len(fila) >= MAX_POR_IP:
                raise Recusado("muitas_tentativas")
            fila.append(agora)
            self._novos.append(agora)
            # Reserva antes de chamar a Xiaomi, senão pedidos simultâneos furam o limite.
            pedido = Pedido(id=secrets.token_urlsafe(32), criado=agora)
            self._pedidos[pedido.id] = pedido

        try:
            pendente = self._iniciar()
        except BaseException:
            with self._trava:
                self._pedidos.pop(pedido.id, None)
            raise
        link = pendente.login_url
        # Argumento direto da Thread ficaria preso nela, com a sessão do login.
        caixa = [pendente]
        del pendente
        threading.Thread(target=self._rodar, args=(pedido, caixa), daemon=True).start()
        return pedido.id, link

    def estado(self, id_: str) -> dict[str, Any] | None:
        with self._trava:
            self._limpar(self._relogio())
            pedido = self._pedidos.get(id_)
            return pedido.publico() if pedido else None

    def retirar(self, id_: str) -> dict[str, Any] | None:
        with self._trava:
            pedido = self._pedidos.get(id_)
            if pedido is None or pedido.estado != "pronto":
                return None
            del self._pedidos[id_]
            resultado, pedido.resultado = pedido.resultado, None
            return resultado

    def cancelar(self, id_: str) -> None:
        with self._trava:
            pedido = self._pedidos.pop(id_, None)
        if pedido is not None:
            pedido.cancelado.set()
            pedido.resultado = None


    def _rodar(self, pedido: Pedido, caixa: list) -> None:
        pendente = caixa.pop()
        sessao = None
        codigo: str | None = None
        try:
            sessao = self._aguardar(pendente, PRAZO_APROVACAO_S, pedido.cancelado)
            pendente = None
            pedido.estado = "coletando"
            hoje = self._hoje()
            sessao = self._regiao(sessao, hoje)

            def progresso(fracao: float) -> None:
                if pedido.cancelado.is_set():
                    raise Cancelado
                pedido.progresso = fracao

            dados = self._puxar(sessao, hoje.year, hoje, progresso)
            sessao = None
            pedido.resultado = resumo.montar(dados)
            del dados
            pedido.pronto_em = self._relogio()
            pedido.estado = "pronto"
            pedido.progresso = 1.0
        except coleta.ErroColeta as exc:
            codigo = exc.codigo
        except Exception:  # noqa: BLE001 - nunca registrar o texto: pode ter segredo
            codigo = "interno"
        finally:
            sessao = None
            pendente = None
        if codigo is not None:
            pedido.erro = codigo
            pedido.estado = "erro"
            pedido.pronto_em = self._relogio()
        if pedido.cancelado.is_set():
            codigo = "cancelado"
        self._registro.anotar("xiaomi", "fim", codigo or "pronto")

    def _limpar(self, agora: float) -> None:
        """Chamar com a trava."""
        vencidos = [
            p.id
            for p in self._pedidos.values()
            if (p.pronto_em is not None and agora - p.pronto_em > PRAZO_RESULTADO_S)
            or (p.estado == "erro" and p.pronto_em is not None and agora - p.pronto_em > PRAZO_ERRO_S)
            or (p.pronto_em is None and agora - p.criado > PRAZO_APROVACAO_S + 5 * 60)
        ]
        for id_ in vencidos:
            p = self._pedidos.pop(id_)
            p.cancelado.set()
            p.resultado = None
        for ip in [ip for ip, fila in self._por_ip.items() if not fila or agora - fila[-1] > JANELA_IP_S]:
            del self._por_ip[ip]
