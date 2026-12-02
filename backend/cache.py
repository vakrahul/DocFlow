"""Redis extraction job cache with automatic in-memory TTL fallback."""

from __future__ import annotations

import json
import threading
import time
from typing import Any

from config import settings

try:
    import redis  # type: ignore
except ImportError:  # pragma: no cover
    redis = None


class ExtractionCache:
    """Caches extraction JSON results keyed by PDF SHA-256."""

    def __init__(self, redis_url: str | None = None, ttl_seconds: int | None = None):
        self.redis_url = redis_url or settings.REDIS_URL
        self.ttl_seconds = ttl_seconds or settings.CACHE_TTL_SECONDS
        self._lock = threading.Lock()
        self._memory: dict[str, tuple[float, str]] = {}
        self._client = None
        self._redis_connected = False
        self.hits = 0
        self.misses = 0
        self._try_connect_redis()

    def _try_connect_redis(self) -> None:
        if redis is None or not self.redis_url:
            self._redis_connected = False
            return
        try:
            client = redis.Redis.from_url(
                self.redis_url,
                decode_responses=True,
                protocol=2,
                socket_connect_timeout=0.35,
                socket_timeout=0.35,
            )
            client.ping()
            self._client = client
            self._redis_connected = True
        except Exception:
            self._client = None
            self._redis_connected = False

    def _prune_expired_locked(self) -> None:
        now = time.monotonic()
        expired = [k for k, (exp, _) in self._memory.items() if exp <= now]
        for k in expired:
            self._memory.pop(k, None)

    def get(self, key: str) -> dict[str, Any] | None:
        full_key = f"docflow:extract:{key}"
        if self._redis_connected and self._client is not None:
            try:
                raw = self._client.get(full_key)
                if raw is not None:
                    self.hits += 1
                    return json.loads(raw)
                self.misses += 1
                return None
            except Exception:
                self._redis_connected = False

        with self._lock:
            self._prune_expired_locked()
            entry = self._memory.get(full_key)
            if entry is not None:
                exp, raw = entry
                if exp > time.monotonic():
                    self.hits += 1
                    return json.loads(raw)
                self._memory.pop(full_key, None)
            self.misses += 1
            return None

    def set(self, key: str, value: dict[str, Any]) -> None:
        full_key = f"docflow:extract:{key}"
        payload = json.dumps(value)
        if self._redis_connected and self._client is not None:
            try:
                self._client.set(full_key, payload, ex=self.ttl_seconds)
                return
            except Exception:
                self._redis_connected = False

        with self._lock:
            self._prune_expired_locked()
            self._memory[full_key] = (time.monotonic() + self.ttl_seconds, payload)

    def clear(self) -> None:
        if self._redis_connected and self._client is not None:
            try:
                keys = self._client.keys("docflow:extract:*")
                if keys:
                    self._client.delete(*keys)
            except Exception:
                self._redis_connected = False
        with self._lock:
            self._memory.clear()

    def stats(self) -> dict[str, Any]:
        with self._lock:
            self._prune_expired_locked()
            mem_count = len(self._memory)
        keys_stored = mem_count
        if self._redis_connected and self._client is not None:
            try:
                keys_stored = len(self._client.keys("docflow:extract:*"))
            except Exception:
                self._redis_connected = False
        return {
            "backend": "redis" if self._redis_connected else "memory_ttl_fallback",
            "redis_connected": self._redis_connected,
            "ttl_seconds": self.ttl_seconds,
            "hits": self.hits,
            "misses": self.misses,
            "keys_stored": keys_stored,
        }


extraction_cache = ExtractionCache()
