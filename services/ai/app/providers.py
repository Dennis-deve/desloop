from typing import Protocol

import httpx


class ProviderError(Exception):
    """Any failure that should make the gateway try the next provider."""


class Provider(Protocol):
    name: str

    async def complete(self, messages: list[dict[str, str]], max_tokens: int) -> str: ...


class OpenAICompatibleProvider:
    """Works with hosted APIs and with a local Ollama server, which exposes the same /chat/completions shape."""

    def __init__(self, name: str, base_url: str, model: str, api_key: str = "", timeout: float = 15.0,
                 client: httpx.AsyncClient | None = None):
        self.name = name
        self._url = base_url.rstrip("/") + "/chat/completions"
        self._model = model
        self._headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        self._timeout = timeout
        self._client = client

    async def complete(self, messages: list[dict[str, str]], max_tokens: int) -> str:
        payload = {"model": self._model, "messages": messages, "max_tokens": max_tokens}
        try:
            if self._client:
                res = await self._client.post(self._url, json=payload, headers=self._headers, timeout=self._timeout)
            else:
                async with httpx.AsyncClient() as c:
                    res = await c.post(self._url, json=payload, headers=self._headers, timeout=self._timeout)
            res.raise_for_status()
            text = res.json()["choices"][0]["message"]["content"]
        except (httpx.HTTPError, KeyError, IndexError, ValueError) as err:
            raise ProviderError(f"{self.name}: {err}") from err
        if not isinstance(text, str) or not text.strip():
            raise ProviderError(f"{self.name}: empty answer")
        return text.strip()
