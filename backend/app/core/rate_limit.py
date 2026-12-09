"""Small interface-backed in-memory limiter; replace the store with Postgres later."""

from collections import defaultdict
from threading import Lock
from time import monotonic

from app.core.exceptions import AppError


class RateLimiter:
    def __init__(self) -> None:
        self._events: defaultdict[str, list[float]] = defaultdict(list)
        self._lock = Lock()

    def check(self, key: str, limit: int, window_seconds: int) -> None:
        now = monotonic()
        with self._lock:
            events = [event for event in self._events[key] if event > now - window_seconds]
            if len(events) >= limit:
                retry = max(1, int(events[0] + window_seconds - now))
                raise AppError(
                    "RATE_LIMITED", "Too many requests.", 429, headers={"Retry-After": str(retry)}
                )
            events.append(now)
            self._events[key] = events


limiter = RateLimiter()
