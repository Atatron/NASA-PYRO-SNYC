"""What keeps a small host alive when several people ask at once: one computation per question, a bounded cache, one heavy request at a time."""
from __future__ import annotations

import asyncio
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pytest

from pyrosync import cache
from pyrosync.gate import OneAtATime


@pytest.fixture(autouse=True)
def empty_cache():
    cache.invalidate()
    yield
    cache.invalidate()


def test_the_same_question_is_worked_out_once():
    calls = []

    def slow():
        calls.append(1)
        time.sleep(0.05)
        return {"n": 1}

    with ThreadPoolExecutor(6) as pool:
        answers = list(pool.map(lambda _: cache.get_or_compute("same", slow), range(6)))
    assert len(calls) == 1 and all(a is answers[0] for a in answers)


def test_different_questions_do_not_wait_for_each_other():
    both = threading.Barrier(2, timeout=5)
    with ThreadPoolExecutor(2) as pool:
        assert list(pool.map(lambda k: cache.get_or_compute(k, lambda: (both.wait(), k)[1]), ["a", "b"])) == ["a", "b"]


def test_a_failed_attempt_is_not_kept_and_the_next_one_tries_again():
    def fail():
        raise RuntimeError("no")

    with pytest.raises(RuntimeError):
        cache.get_or_compute("k", fail)
    assert cache.get_or_compute("k", lambda: 5) == 5


def test_a_computation_may_ask_for_another_one():
    assert cache.get_or_compute("outer", lambda: cache.get_or_compute("inner", lambda: 2) + 1) == 3


@pytest.mark.parametrize("value, low, high", [
    (np.zeros(1_000_000, np.float64), 8_000_000, 8_100_000),
    ({"x": np.zeros(500_000, np.int32)}, 2_000_000, 2_100_000),
    ([{"date": f"2020-01-{i:05d}", "n": i} for i in range(10_000)], 1_500_000, 4_500_000),
    ([None] * 100_000, 700_000, 1_000_000),
])
def test_the_size_of_a_result_is_estimated(value, low, high):
    assert low <= cache.weight(value) <= high


def test_the_oldest_results_go_when_the_memory_for_them_is_used_up(monkeypatch):
    monkeypatch.setenv("PYROSYNC_CACHE_MB", "10")
    megabytes = lambda n: np.zeros(n * 1_000_000, np.uint8)
    for k in "abc":
        cache.get_or_compute(k, lambda: megabytes(3))
    cache.get_or_compute("a", lambda: pytest.fail("a is still there"))  # and is now the most recent
    cache.get_or_compute("d", lambda: megabytes(3))
    assert cache.get_or_compute("b", lambda: "again") == "again"
    cache.get_or_compute("a", lambda: pytest.fail("a was used recently"))


def test_a_result_larger_than_the_whole_cache_is_returned_but_not_kept(monkeypatch):
    monkeypatch.setenv("PYROSYNC_CACHE_MB", "1")
    cache.get_or_compute("small", lambda: 1)
    assert len(cache.get_or_compute("big", lambda: np.zeros(3_000_000, np.uint8))) == 3_000_000
    assert cache.get_or_compute("big", lambda: "again") == "again"
    cache.get_or_compute("small", lambda: pytest.fail("a big result must not push out the others"))


# ---------------------------------------------------------------- one at a time
class Host:
    """An app that notes how many requests it works on at the same moment."""

    def __init__(self) -> None:
        self.now = self.most = 0
        self.order: list[str] = []

    async def __call__(self, scope, receive, send):
        self.now += 1
        self.most = max(self.most, self.now)
        self.order.append(scope["path"])
        await asyncio.sleep(0.03)
        self.now -= 1
        if scope["path"].endswith("fails"):
            raise RuntimeError("no")
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await asyncio.sleep(0.05)
        await send({"type": "http.response.body", "body": b""})


def visitor(body=(b"",), leaves_after=None):
    """What a server hands over for one request: the body in parts, and later the news that the visitor has gone."""
    parts = [{"type": "http.request", "body": b, "more_body": i < len(body) - 1} for i, b in enumerate(body)]

    async def receive():
        if parts:
            return parts.pop(0)
        await asyncio.sleep(60 if leaves_after is None else leaves_after)
        return {"type": "http.disconnect"}
    return receive


def ask(app, paths, kind="http", leaving=()):
    """Sends the requests shortly after one another. Returns the status of every answer, or the error."""
    async def one(path, after):
        await asyncio.sleep(after)
        said = []

        async def send(msg):
            said.append(msg)
        await app({"type": kind, "path": path, "method": "GET", "headers": []}, visitor(leaves_after=0.01 if path in leaving else None), send)
        return said[0]["status"] if said and "status" in said[0] else None

    async def everyone():
        return await asyncio.gather(*(one(p, i * 0.002) for i, p in enumerate(paths)), return_exceptions=True)
    return asyncio.run(everyone())


def test_heavy_requests_are_worked_on_one_after_the_other_in_the_order_they_came():
    host = Host()
    ask(OneAtATime(host, free=("/api/health",)), paths := [f"/api/{k}" for k in "abcde"])
    assert host.most == 1 and host.order == paths


def test_light_requests_do_not_queue():
    host = Host()
    ask(OneAtATime(host, free=("/api/health",)), ["/api/a", "/api/health", "/api/health"])
    assert host.most == 3


def test_the_next_one_starts_while_the_last_answer_is_still_being_sent():
    host, began = Host(), time.perf_counter()
    ask(OneAtATime(host, free=()), ["/api/a", "/api/b", "/api/c"])
    assert time.perf_counter() - began < 3 * 0.08


def test_a_request_that_fails_leaves_the_queue():
    host = Host()
    result = ask(OneAtATime(host, free=()), ["/api/fails", "/api/b"])
    assert isinstance(result[0], RuntimeError) and host.order == ["/api/fails", "/api/b"]


def test_other_traffic_passes():
    host = Host()
    ask(OneAtATime(host, free=()), ["/", "/x"], kind="lifespan")
    assert host.most == 2


def test_pages_and_pictures_do_not_wait_for_a_question():
    host = Host()
    ask(OneAtATime(host), ["/api/a", "/", "/assets/index.js"])
    assert host.most == 3


def test_someone_who_has_left_gives_up_the_place():
    host = Host()
    ask(OneAtATime(host), ["/api/a", "/api/gone", "/api/b"], leaving=("/api/gone",))
    assert host.order == ["/api/a", "/api/b"]


def test_when_too_many_wait_the_next_one_hears_so_at_once():
    host = Host()
    answers = ask(OneAtATime(host, most=2), [f"/api/{k}" for k in "abcde"])
    assert answers == [200, 200, 200, 503, 503] and host.order == ["/api/a", "/api/b", "/api/c"]


def test_nobody_waits_longer_than_the_host_allows():
    host = Host()
    assert ask(OneAtATime(host, patience=0.02), ["/api/a", "/api/b"]) == [200, 503]
    assert ask(OneAtATime(host, patience=0.02), ["/api/a"]) == [200]  # the first in line does not wait


def test_a_refusal_says_when_to_come_back_and_is_not_kept_anywhere():
    said = []

    async def send(msg):
        said.append(msg)

    async def run():
        gate = OneAtATime(Host(), most=0)
        gate._line.append(object())
        await gate({"type": "http", "path": "/api/a", "method": "GET", "headers": []}, visitor(), send)
    asyncio.run(run())
    head = dict(said[0]["headers"])
    assert head[b"retry-after"] == b"5" and head[b"cache-control"] == b"no-store" and b"detail" in said[1]["body"]


def test_a_file_that_is_made_while_it_is_sent_keeps_its_place_to_the_end():
    class Slow(Host):
        async def __call__(self, scope, receive, send):
            self.now += 1
            self.most = max(self.most, self.now)
            await send({"type": "http.response.start", "status": 200, "headers": []})
            await asyncio.sleep(0.03)
            self.now -= 1
            await send({"type": "http.response.body", "body": b""})
    host = Slow()
    ask(OneAtATime(host, only=("/api/export/observations.zip",), whole=True), ["/api/export/observations.zip"] * 3)
    assert host.most == 1
    ask(OneAtATime(host, only=("/api/export/observations.zip",), whole=True), ["/api/export/observations.zip", "/api/a"])
    assert host.most == 2


def test_a_request_that_waited_arrives_complete():
    """The queue reads ahead to notice who has left. The app behind it still gets every part of the body, in order, and the end."""
    got = []

    async def app(scope, receive, send):
        await asyncio.sleep(0.03)
        while scope["path"] == "/api/b":
            msg = await receive()
            got.append(msg.get("body", msg["type"]))
            if not msg.get("more_body"):
                break
        if scope["path"] == "/api/b":
            got.append((await receive())["type"])
        await send({"type": "http.response.start", "status": 200, "headers": []})

    async def run():
        gate = OneAtATime(app)

        async def send(_msg):
            pass
        ask_one = lambda path, who: gate({"type": "http", "path": path, "method": "POST", "headers": []}, who, send)
        await asyncio.gather(ask_one("/api/a", visitor()), ask_one("/api/b", visitor((b"1", b"2", b"3"), leaves_after=0.05)))
    asyncio.run(run())
    assert got == [b"1", b"2", b"3", "http.disconnect"]


def test_the_queue_works_when_every_request_has_its_own_event_loop():
    """Some hosts start a loop per request, which an asyncio lock does not survive."""
    host = Host()
    app = OneAtATime(host, free=())
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda k: ask(app, [f"/api/{k}"]), "abcd"))
    assert host.most == 1 and len(host.order) == 4
