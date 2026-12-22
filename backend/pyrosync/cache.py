"""Small in-process result cache. Keys always include the dataset revision.

Every question is worked out once, however many ask it at the same time, and the results together stay below a fixed amount of
memory (PYROSYNC_CACHE_MB): the read-only demo has 2 GB for everything, and one answer about all days takes a few of them.
"""
from __future__ import annotations

import json
import os
import sys
import threading
from collections import OrderedDict
from contextlib import contextmanager
from itertools import islice
from typing import Any, Callable, Iterator

import numpy as np

DEFAULT_MB = 400
_SAMPLE = 40  # elements of a long list or dict that are weighed to judge the rest

_lock = threading.Lock()
_store: "OrderedDict[str, tuple[Any, int]]" = OrderedDict()  # key -> result and its size in bytes
_total = 0
_turns: dict[str, tuple[threading.RLock, int]] = {}  # key -> lock and how many hold it or wait for it
stats = {"hits": 0, "misses": 0, "invalidations": 0}
_listeners: list[Callable[[], None]] = []  # other in-process caches cleared together with this one (v1.2)


def make_key(name: str, revision: int, params: dict) -> str:
    return f"{name}|rev={revision}|" + json.dumps(params, sort_keys=True, default=str)


def weight(x: Any, depth: int = 0) -> int:
    """Bytes a result takes, near enough: long lists and dicts are judged by a sample."""
    if isinstance(x, np.ndarray):
        return x.nbytes + 100
    size = 0 if x is None or isinstance(x, bool) else sys.getsizeof(x)
    if depth > 12 or not isinstance(x, (dict, list, tuple, set)):
        return size + (weight(vars(x), depth + 1) if hasattr(x, "__dict__") and depth <= 12 else 0)
    parts = list(islice(x.items() if isinstance(x, dict) else x, 0, None, max(1, len(x) // _SAMPLE)))
    inside = sum(weight(p, depth + 1) if not isinstance(x, dict) else weight(p[0], depth + 1) + weight(p[1], depth + 1) for p in parts)
    return size + round(inside * len(x) / max(1, len(parts)))


@contextmanager
def turn(key: str) -> Iterator[None]:
    """One at a time per key. The second one to ask then finds the first one's result."""
    with _lock:
        lock, waiting = _turns.get(key, (threading.RLock(), 0))
        _turns[key] = (lock, waiting + 1)
    try:
        with lock:
            yield
    finally:
        with _lock:
            lock, waiting = _turns[key]
            if waiting > 1:
                _turns[key] = (lock, waiting - 1)
            else:
                del _turns[key]


def _find(key: str) -> tuple[Any, int] | None:
    with _lock:
        hit = _store.get(key)
        if hit is not None:
            _store.move_to_end(key)
            stats["hits"] += 1
        return hit


def _keep(key: str, value: Any) -> None:
    global _total
    size, room = weight(value), float(os.environ.get("PYROSYNC_CACHE_MB") or DEFAULT_MB) * 1e6
    with _lock:
        stats["misses"] += 1
        if size > room:
            return
        _store[key] = (value, size)
        _total += size
        while _total > room:
            _total -= _store.popitem(last=False)[1][1]


def get_or_compute(key: str, fn: Callable[[], Any]) -> Any:
    hit = _find(key)
    if hit is None:
        with turn(key):
            hit = _find(key)
            if hit is None:
                value = fn()
                _keep(key, value)
                return value
    return hit[0]


def invalidate() -> None:
    global _total
    with _lock:
        _store.clear()
        _total = 0
        stats["invalidations"] += 1
    for fn in list(_listeners):
        fn()
