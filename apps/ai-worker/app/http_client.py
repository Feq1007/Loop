"""Worker 进程内共享 HTTP 客户端池。

保留调用方的 `follow_redirects=False` 与逐跳 SSRF 校验；
仅复用 TCP/TLS 连接与连接池，不改变安全策略。
"""

from contextlib import asynccontextmanager
from typing import AsyncIterator, Dict, Optional, Tuple

import httpx

_ClientKey = Tuple[float, bool, Tuple[Tuple[str, str], ...]]
_CLIENTS: Dict[_ClientKey, httpx.AsyncClient] = {}


def _client_key(
    timeout: float,
    trust_env: bool,
    headers: Optional[Dict[str, str]],
) -> _ClientKey:
    normalized_headers = tuple(sorted((str(k), str(v)) for k, v in (headers or {}).items()))
    return (float(timeout), bool(trust_env), normalized_headers)


def get_http_client(
    *,
    timeout: float = 30.0,
    trust_env: bool = True,
    headers: Optional[Dict[str, str]] = None,
) -> httpx.AsyncClient:
    """返回同配置可复用的 AsyncClient；不同超时/代理/默认头使用不同池。"""
    key = _client_key(timeout, trust_env, headers)
    existing = _CLIENTS.get(key)
    if existing is not None and not existing.is_closed:
        return existing
    client = httpx.AsyncClient(
        timeout=httpx.Timeout(float(timeout)),
        follow_redirects=False,
        trust_env=bool(trust_env),
        headers=headers or {},
        limits=httpx.Limits(
            max_connections=20,
            max_keepalive_connections=10,
            keepalive_expiry=30.0,
        ),
    )
    _CLIENTS[key] = client
    return client


@asynccontextmanager
async def http_client_scope(
    *,
    timeout: float = 30.0,
    trust_env: bool = True,
    headers: Optional[Dict[str, str]] = None,
) -> AsyncIterator[httpx.AsyncClient]:
    """与 `async with httpx.AsyncClient()` 同形，但离开作用域时不关闭共享客户端。"""
    yield get_http_client(timeout=timeout, trust_env=trust_env, headers=headers)


async def close_http_clients() -> None:
    """关闭全部共享客户端；重复调用安全。"""
    clients = list(_CLIENTS.values())
    _CLIENTS.clear()
    for client in clients:
        try:
            await client.aclose()
        except Exception:
            pass
