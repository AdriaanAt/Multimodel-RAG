"""
LLM Service (Multi-Provider).

Handles inference via multiple LLM providers:
- Groq
- OpenAI
- Anthropic
- Google Gemini

Uses ProviderManager to determine the active provider and API key.
"""

import logging
import time
from abc import ABC, abstractmethod
from typing import AsyncGenerator, Optional

from app.config import get_settings
from app.services.provider_manager import get_provider_manager
from app.models.provider import ProviderType

logger = logging.getLogger(__name__)


class BaseLLMProvider(ABC):
    """Abstract base class for LLM providers."""

    @abstractmethod
    async def generate(
        self,
        prompt: str,
        system_message: str,
        max_tokens: int,
        temperature: float,
        model: str,
    ) -> tuple[str, dict]:
        """Generate a non-streaming response."""

    @abstractmethod
    async def generate_stream(
        self,
        prompt: str,
        system_message: str,
        max_tokens: int,
        temperature: float,
        model: str,
    ) -> AsyncGenerator[str, None]:
        """Generate a streaming response."""


class GroqProvider(BaseLLMProvider):
    """Groq LLM provider."""

    def __init__(self, api_key: str):
        from groq import AsyncGroq
        self.client = AsyncGroq(api_key=api_key)

    async def generate(
        self,
        prompt: str,
        system_message: str,
        max_tokens: int,
        temperature: float,
        model: str,
    ) -> tuple[str, dict]:
        start = time.time()
        completion = await self.client.chat.completions.create(
            messages=[
                {"role": "system", "content": system_message},
                {"role": "user", "content": prompt},
            ],
            model=model,
            max_tokens=max_tokens,
            temperature=temperature,
        )
        elapsed = (time.time() - start) * 1000
        text = completion.choices[0].message.content or ""
        usage = completion.usage
        usage_info = {
            "prompt_tokens": usage.prompt_tokens if usage else 0,
            "completion_tokens": usage.completion_tokens if usage else 0,
            "total_tokens": usage.total_tokens if usage else 0,
            "llm_time_ms": elapsed,
            "model": model,
        }
        logger.info("Groq: %d tokens in %.1f ms", usage_info["total_tokens"], elapsed)
        return text, usage_info

    async def generate_stream(
        self,
        prompt: str,
        system_message: str,
        max_tokens: int,
        temperature: float,
        model: str,
    ) -> AsyncGenerator[str, None]:
        start = time.time()
        stream = await self.client.chat.completions.create(
            messages=[
                {"role": "system", "content": system_message},
                {"role": "user", "content": prompt},
            ],
            model=model,
            max_tokens=max_tokens,
            temperature=temperature,
            stream=True,
        )
        async for chunk in stream:
            if chunk.choices and chunk.choices[0].delta.content:
                yield chunk.choices[0].delta.content
        elapsed = (time.time() - start) * 1000
        logger.info("Groq streaming complete in %.1f ms", elapsed)


class OpenAIProvider(BaseLLMProvider):
    """OpenAI LLM provider."""

    def __init__(self, api_key: str):
        from openai import AsyncOpenAI
        self.client = AsyncOpenAI(api_key=api_key)

    async def generate(
        self,
        prompt: str,
        system_message: str,
        max_tokens: int,
        temperature: float,
        model: str,
    ) -> tuple[str, dict]:
        start = time.time()
        completion = await self.client.chat.completions.create(
            messages=[
                {"role": "system", "content": system_message},
                {"role": "user", "content": prompt},
            ],
            model=model,
            max_tokens=max_tokens,
            temperature=temperature,
        )
        elapsed = (time.time() - start) * 1000
        text = completion.choices[0].message.content or ""
        usage = completion.usage
        usage_info = {
            "prompt_tokens": usage.prompt_tokens if usage else 0,
            "completion_tokens": usage.completion_tokens if usage else 0,
            "total_tokens": usage.total_tokens if usage else 0,
            "llm_time_ms": elapsed,
            "model": model,
        }
        logger.info("OpenAI: %d tokens in %.1f ms", usage_info["total_tokens"], elapsed)
        return text, usage_info

    async def generate_stream(
        self,
        prompt: str,
        system_message: str,
        max_tokens: int,
        temperature: float,
        model: str,
    ) -> AsyncGenerator[str, None]:
        start = time.time()
        stream = await self.client.chat.completions.create(
            messages=[
                {"role": "system", "content": system_message},
                {"role": "user", "content": prompt},
            ],
            model=model,
            max_tokens=max_tokens,
            temperature=temperature,
            stream=True,
        )
        async for chunk in stream:
            if chunk.choices and chunk.choices[0].delta.content:
                yield chunk.choices[0].delta.content
        elapsed = (time.time() - start) * 1000
        logger.info("OpenAI streaming complete in %.1f ms", elapsed)


class AnthropicProvider(BaseLLMProvider):
    """Anthropic (Claude) LLM provider."""

    def __init__(self, api_key: str):
        from anthropic import AsyncAnthropic
        self.client = AsyncAnthropic(api_key=api_key)

    async def generate(
        self,
        prompt: str,
        system_message: str,
        max_tokens: int,
        temperature: float,
        model: str,
    ) -> tuple[str, dict]:
        start = time.time()
        completion = await self.client.messages.create(
            system=system_message,
            messages=[{"role": "user", "content": prompt}],
            model=model,
            max_tokens=max_tokens,
            temperature=temperature,
        )
        elapsed = (time.time() - start) * 1000
        text = "".join(block.text for block in completion.content if hasattr(block, "text"))
        usage = completion.usage
        usage_info = {
            "prompt_tokens": usage.input_tokens if usage else 0,
            "completion_tokens": usage.output_tokens if usage else 0,
            "total_tokens": (usage.input_tokens + usage.output_tokens) if usage else 0,
            "llm_time_ms": elapsed,
            "model": model,
        }
        logger.info("Anthropic: %d tokens in %.1f ms", usage_info["total_tokens"], elapsed)
        return text, usage_info

    async def generate_stream(
        self,
        prompt: str,
        system_message: str,
        max_tokens: int,
        temperature: float,
        model: str,
    ) -> AsyncGenerator[str, None]:
        start = time.time()
        stream = await self.client.messages.create(
            system=system_message,
            messages=[{"role": "user", "content": prompt}],
            model=model,
            max_tokens=max_tokens,
            temperature=temperature,
            stream=True,
        )
        async for chunk in stream:
            if chunk.type == "content_block_delta" and hasattr(chunk.delta, "text"):
                yield chunk.delta.text
        elapsed = (time.time() - start) * 1000
        logger.info("Anthropic streaming complete in %.1f ms", elapsed)


class OllamaProvider(BaseLLMProvider):
    """Ollama local LLM provider via its OpenAI-compatible /v1 API."""

    def __init__(self, base_url: str):
        from openai import AsyncOpenAI
        self.client = AsyncOpenAI(base_url=f"{base_url}/v1", api_key="ollama")
        self._base_url = base_url

    async def generate(
        self,
        prompt: str,
        system_message: str,
        max_tokens: int,
        temperature: float,
        model: str,
    ) -> tuple[str, dict]:
        start = time.time()
        completion = await self.client.chat.completions.create(
            messages=[
                {"role": "system", "content": system_message},
                {"role": "user", "content": prompt},
            ],
            model=model,
            max_tokens=max_tokens,
            temperature=temperature,
        )
        elapsed = (time.time() - start) * 1000
        text = completion.choices[0].message.content or ""
        usage = completion.usage
        usage_info = {
            "prompt_tokens": usage.prompt_tokens if usage else 0,
            "completion_tokens": usage.completion_tokens if usage else 0,
            "total_tokens": usage.total_tokens if usage else 0,
            "llm_time_ms": elapsed,
            "model": model,
        }
        logger.info("Ollama: %d tokens in %.1f ms", usage_info["total_tokens"], elapsed)
        return text, usage_info

    async def generate_stream(
        self,
        prompt: str,
        system_message: str,
        max_tokens: int,
        temperature: float,
        model: str,
    ) -> AsyncGenerator[str, None]:
        start = time.time()
        stream = await self.client.chat.completions.create(
            messages=[
                {"role": "system", "content": system_message},
                {"role": "user", "content": prompt},
            ],
            model=model,
            max_tokens=max_tokens,
            temperature=temperature,
            stream=True,
        )
        async for chunk in stream:
            if chunk.choices and chunk.choices[0].delta.content:
                yield chunk.choices[0].delta.content
        elapsed = (time.time() - start) * 1000
        logger.info("Ollama streaming complete in %.1f ms", elapsed)


class LMStudioProvider(BaseLLMProvider):
    """LM Studio local LLM provider (OpenAI-compatible API)."""

    def __init__(self, base_url: str):
        from openai import AsyncOpenAI
        # LM Studio accepts any non-empty string as the API key
        self.client = AsyncOpenAI(base_url=base_url, api_key="lm-studio")

    async def generate(
        self,
        prompt: str,
        system_message: str,
        max_tokens: int,
        temperature: float,
        model: str,
    ) -> tuple[str, dict]:
        start = time.time()
        completion = await self.client.chat.completions.create(
            messages=[
                {"role": "system", "content": system_message},
                {"role": "user", "content": prompt},
            ],
            model=model,
            max_tokens=max_tokens,
            temperature=temperature,
        )
        elapsed = (time.time() - start) * 1000
        text = completion.choices[0].message.content or ""
        usage = completion.usage
        usage_info = {
            "prompt_tokens": usage.prompt_tokens if usage else 0,
            "completion_tokens": usage.completion_tokens if usage else 0,
            "total_tokens": usage.total_tokens if usage else 0,
            "llm_time_ms": elapsed,
            "model": model,
        }
        logger.info("LM Studio: %d tokens in %.1f ms", usage_info["total_tokens"], elapsed)
        return text, usage_info

    async def generate_stream(
        self,
        prompt: str,
        system_message: str,
        max_tokens: int,
        temperature: float,
        model: str,
    ) -> AsyncGenerator[str, None]:
        start = time.time()
        stream = await self.client.chat.completions.create(
            messages=[
                {"role": "system", "content": system_message},
                {"role": "user", "content": prompt},
            ],
            model=model,
            max_tokens=max_tokens,
            temperature=temperature,
            stream=True,
        )
        async for chunk in stream:
            if chunk.choices and chunk.choices[0].delta.content:
                yield chunk.choices[0].delta.content
        elapsed = (time.time() - start) * 1000
        logger.info("LM Studio streaming complete in %.1f ms", elapsed)


class GeminiProvider(BaseLLMProvider):
    """Google Gemini LLM provider."""

    def __init__(self, api_key: str):
        import google.generativeai as genai
        genai.configure(api_key=api_key)
        self.client = genai

    async def generate(
        self,
        prompt: str,
        system_message: str,
        max_tokens: int,
        temperature: float,
        model: str,
    ) -> tuple[str, dict]:
        import google.generativeai as genai
        start = time.time()
        gemini_model = genai.GenerativeModel(model)
        full_prompt = f"{system_message}\n\n{prompt}"
        response = await gemini_model.generate_content_async(
            full_prompt,
            generation_config={
                "max_output_tokens": max_tokens,
                "temperature": temperature,
            },
        )
        elapsed = (time.time() - start) * 1000
        text = response.text or ""
        usage_info = {
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "total_tokens": 0,
            "llm_time_ms": elapsed,
            "model": model,
        }
        if hasattr(response, "usage_metadata"):
            um = response.usage_metadata
            usage_info["prompt_tokens"] = um.prompt_token_count
            usage_info["completion_tokens"] = um.candidates_token_count
            usage_info["total_tokens"] = um.total_token_count
        logger.info("Gemini: %d tokens in %.1f ms", usage_info["total_tokens"], elapsed)
        return text, usage_info

    async def generate_stream(
        self,
        prompt: str,
        system_message: str,
        max_tokens: int,
        temperature: float,
        model: str,
    ) -> AsyncGenerator[str, None]:
        import google.generativeai as genai
        start = time.time()
        gemini_model = genai.GenerativeModel(model)
        full_prompt = f"{system_message}\n\n{prompt}"
        stream = await gemini_model.generate_content_async(
            full_prompt,
            generation_config={
                "max_output_tokens": max_tokens,
                "temperature": temperature,
            },
            stream=True,
        )
        async for chunk in stream:
            if chunk.text:
                yield chunk.text
        elapsed = (time.time() - start) * 1000
        logger.info("Gemini streaming complete in %.1f ms", elapsed)


class LLMService:
    """Multi-provider LLM service that dispatches to the active provider."""

    def __init__(self):
        self.settings = get_settings()
        self.provider_manager = get_provider_manager()
        self._providers: dict[str, BaseLLMProvider] = {}

    def _get_provider(self, provider_name: str, api_key: str) -> BaseLLMProvider:
        """Get or create a provider instance."""
        cache_key = f"{provider_name}:{api_key[:10]}"
        if cache_key not in self._providers:
            if provider_name == ProviderType.GROQ.value:
                self._providers[cache_key] = GroqProvider(api_key)
            elif provider_name == ProviderType.OPENAI.value:
                self._providers[cache_key] = OpenAIProvider(api_key)
            elif provider_name == ProviderType.ANTHROPIC.value:
                self._providers[cache_key] = AnthropicProvider(api_key)
            elif provider_name == ProviderType.GEMINI.value:
                self._providers[cache_key] = GeminiProvider(api_key)
            elif provider_name == ProviderType.LMSTUDIO.value:
                self._providers[cache_key] = LMStudioProvider(self.settings.lmstudio_base_url)
            elif provider_name == ProviderType.OLLAMA.value:
                self._providers[cache_key] = OllamaProvider(self.settings.ollama_base_url)
            else:
                raise ValueError(f"Unknown provider: {provider_name}")
        return self._providers[cache_key]

    async def generate(
        self,
        prompt: str,
        system_message: str = "You are a helpful AI assistant that answers questions based on the provided context.",
        max_tokens: int = 2048,
        temperature: float = 0.7,
        provider: str = "",
        model: str = "",
    ) -> tuple[str, dict]:
        """Generate a response using the active provider."""
        if not provider or not model:
            provider, api_key, model = self.provider_manager.get_active_provider()
        else:
            api_key = self.provider_manager.get_api_key(provider)

        if not api_key:
            raise RuntimeError(f"No API key configured for provider: {provider}")

        provider_instance = self._get_provider(provider, api_key)
        return await provider_instance.generate(prompt, system_message, max_tokens, temperature, model)

    async def generate_stream(
        self,
        prompt: str,
        system_message: str = "You are a helpful AI assistant that answers questions based on the provided context.",
        max_tokens: int = 2048,
        temperature: float = 0.7,
        provider: str = "",
        model: str = "",
    ) -> AsyncGenerator[str, None]:
        """Generate a streaming response using the active provider."""
        if not provider or not model:
            provider, api_key, model = self.provider_manager.get_active_provider()
        else:
            api_key = self.provider_manager.get_api_key(provider)

        if not api_key:
            raise RuntimeError(f"No API key configured for provider: {provider}")

        provider_instance = self._get_provider(provider, api_key)
        async for token in provider_instance.generate_stream(prompt, system_message, max_tokens, temperature, model):
            yield token


_llm_service: Optional[LLMService] = None


def get_llm_service() -> LLMService:
    """Get the singleton LLM service instance."""
    global _llm_service
    if _llm_service is None:
        _llm_service = LLMService()
    return _llm_service