"""A small cache for the class lists the dashboard refreshes every few seconds (NFR-09;
docs/architecture/CACHING.md).

Two API worker processes run side by side, so a cache that is emptied "on change" in one would stay old in
the other.
Instead the key holds school_class.data_version, which database triggers raise on every change that
shows in these lists, whoever makes it (an app upload, a parent's answer, the jobs worker, the admin
command). A changed class is a new key, so an old list is never served; TTL_S only covers what changes
by the clock (a request that expires).

Who may see the class is checked in the database on every request, before the cache is asked; the key
also names the view, and a list holds one class only, so nothing crosses between teachers or classes.
Entries live in memory only.
"""

from __future__ import annotations

import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from typing import TypeVar
from uuid import UUID

T = TypeVar("T")
TTL_S = 15.0
MAX_ENTRIES = 200


class ClassCache:
    def __init__(self, ttl_s: float = TTL_S, clock: Callable[[], float] = time.monotonic) -> None:
        self._ttl, self._clock = ttl_s, clock
        self._lock = threading.Lock()
        self._kept: OrderedDict[tuple[UUID, str], tuple[int, float, object]] = OrderedDict()
        self.hits = self.misses = 0

    def get(self, class_id: UUID, view: str, version: int, make: Callable[[], T]) -> T:
        """The list for this version of the class, made with `make` when it is not here. `version` must
        be read before `make` reads the list: a change in between then only costs one extra miss."""
        key = (class_id, view)
        with self._lock:
            kept = self._kept.get(key)
            if kept is not None and kept[0] == version and self._clock() < kept[1]:
                self.hits += 1
                self._kept.move_to_end(key)
                return kept[2]  # type: ignore[return-value]
            self.misses += 1
        value = make()
        with self._lock:
            self._kept[key] = (version, self._clock() + self._ttl, value)
            self._kept.move_to_end(key)
            while len(self._kept) > MAX_ENTRIES:
                self._kept.popitem(last=False)
        return value
