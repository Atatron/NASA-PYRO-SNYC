"""One heavy request at a time, for hosts with little memory and one processor.

Working on several answers at once would not finish them sooner there, it would only add up their memory. Requests wait in the
order in which they came. The next one starts as soon as an answer is ready, before it has been sent. A file that is still being
worked out while it is sent needs a line of its own that it holds to the end (`whole`).
"""
from __future__ import annotations

import asyncio
import time
from collections import deque

from starlette.responses import JSONResponse

_LOOK_AGAIN = 0.01  # seconds; a lock from asyncio belongs to one event loop, and a host may start one per request
_BUSY = "Many questions are waiting for this server. Try again in a few seconds."


class _Inbox:
    """The messages of a request that waits. They are read ahead to notice who has left, and handed on complete."""

    def __init__(self, receive) -> None:
        self._receive, self._kept, self._next = receive, deque(), None

    async def still_there(self, seconds: float) -> bool:
        """Waits for a moment, or until the next message. False once the visitor has left."""
        self._next = self._next or asyncio.ensure_future(self._receive())
        done, _ = await asyncio.wait({self._next}, timeout=seconds)
        if not done:
            return True
        message, self._next = self._next.result(), None
        self._kept.append(message)
        return message["type"] != "http.disconnect"

    async def receive(self):
        if self._kept:
            return self._kept.popleft()
        if self._next is not None:
            message, self._next = self._next, None
            return await message
        return await self._receive()

    def close(self) -> None:
        if self._next is not None:
            self._next.cancel()


class OneAtATime:
    """Pure ASGI middleware for the paths that start with one of `only` and with none of `free`.

    `most` requests may wait, and none longer than `patience` seconds: a host stops whatever takes longer than its own limit.
    """

    def __init__(self, asgi, free: tuple[str, ...] = (), only: tuple[str, ...] = ("/api/",), whole: bool = False,
                 most: int = 24, patience: float = 40.0) -> None:
        self.asgi, self.free, self.only, self.whole, self.most, self.patience = asgi, tuple(free), tuple(only), whole, most, patience
        self._line: deque[object] = deque()  # the first one is being worked on

    async def __call__(self, scope, receive, send):
        path = scope.get("path", "")
        if scope["type"] != "http" or not path.startswith(self.only) or path.startswith(self.free):
            return await self.asgi(scope, receive, send)
        if len(self._line) > self.most:
            return await self._refuse(scope, receive, send)
        ticket, inbox, until = object(), _Inbox(receive), time.monotonic() + self.patience

        def leave() -> None:
            if ticket in self._line:
                self._line.remove(ticket)

        async def send_and_leave(msg):
            leave()  # the answer is complete when its first part is sent
            await send(msg)

        self._line.append(ticket)
        try:
            while self._line[0] is not ticket:
                if not await inbox.still_there(_LOOK_AGAIN) or time.monotonic() > until:
                    return await self._refuse(scope, receive, send)
            await self.asgi(scope, inbox.receive, send if self.whole else send_and_leave)
        finally:
            leave()
            inbox.close()

    async def _refuse(self, scope, receive, send) -> None:
        await JSONResponse({"detail": _BUSY}, 503, headers={"Retry-After": "5", "Cache-Control": "no-store"})(scope, receive, send)
