"""Login session model (memory only).

Adapted from mifit's ``auth/session.py``. retro-fitness removed everything that
writes or reads a session file (``save_session``, ``load_session``): a session
here lives only in memory and is never persisted. Secret fields are never
rendered by ``repr``/``str``.
"""

from __future__ import annotations

from dataclasses import dataclass, field

_REDACTED = "<redacted>"


@dataclass(repr=False)
class Session:
    """The credentials of one Mi account login.

    ``pass_token`` is the account-wide master token. retro-fitness clears it right
    after the STS exchange (see ``app.coleta``) and never renews a session.
    """

    user_id: str
    c_user_id: str
    service_token: str
    ssecurity: str
    region: str
    created_at: str
    extra_cookies: dict[str, str] = field(default_factory=dict)
    pass_token: str = ""
    device_id: str = ""
    renewed_at: str | None = None

    def is_valid(self) -> bool:
        """True iff the session carries both a service token and a user id."""
        return bool(self.service_token) and bool(self.user_id)

    def __repr__(self) -> str:
        return (
            f"{type(self).__name__}("
            f"user_id=<redacted>, c_user_id=<redacted>, "
            f"service_token={_REDACTED}, ssecurity={_REDACTED}, "
            f"pass_token={_REDACTED}, device_id={_REDACTED}, "
            f"region={self.region!r}, created_at={self.created_at!r}, "
            f"extra_cookies=<{len(self.extra_cookies)} cookies, values redacted>)"
        )

    __str__ = __repr__
