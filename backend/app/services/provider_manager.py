"""
Provider Manager Service.

Manages LLM provider API keys, active provider selection, and model lists.
Persists configuration to a JSON file (like the document registry).
"""

import json
import logging
from pathlib import Path
from typing import Optional

from app.config import get_settings
from app.models.provider import (
    PROVIDER_MODELS,
    PROVIDER_LABELS,
    ProviderType,
    ProviderConfig,
    ProviderStatusResponse,
    ListProvidersResponse,
)

logger = logging.getLogger(__name__)


class ProviderManager:
    """Manages LLM provider configurations persisted to a JSON file."""

    def __init__(self):
        self.settings = get_settings()
        self.config_file = self.settings.get_cache_path().parent / "providers.json"
        self._ensure_config_exists()

    def _ensure_config_exists(self) -> None:
        """Create the config file with defaults if it doesn't exist."""
        if not self.config_file.exists():
            self._write_raw({
                "active_provider": ProviderType.LMSTUDIO.value,
                "active_model": "google/gemma-4-e4b",
                "providers": {},
            })

    def _read_raw(self) -> dict:
        try:
            if not self.config_file.exists():
                return {}
            with open(self.config_file, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            logger.error("Failed to read provider config: %s", e)
            return {}

    def _write_raw(self, data: dict) -> None:
        try:
            self.config_file.parent.mkdir(parents=True, exist_ok=True)
            with open(self.config_file, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=2)
        except Exception as e:
            logger.error("Failed to write provider config: %s", e)

    def _get_provider_config(self, data: dict, provider: str) -> ProviderConfig:
        """Get a ProviderConfig from raw data, with defaults."""
        raw = data.get("providers", {}).get(provider, {})
        models = PROVIDER_MODELS.get(provider, [])
        return ProviderConfig(
            provider=provider,
            api_key=raw.get("api_key", ""),
            active=raw.get("active", False),
            model=raw.get("model", models[0] if models else ""),
            models=models,
        )

    def list_providers(self) -> ListProvidersResponse:
        """List all providers with their status."""
        data = self._read_raw()
        active_provider = data.get("active_provider", ProviderType.GROQ.value)
        active_model = data.get("active_model", "")

        providers = []
        for ptype in ProviderType:
            config = self._get_provider_config(data, ptype.value)
            is_active = ptype.value == active_provider
            has_key = bool(config.api_key)
            if ptype.value == ProviderType.GROQ.value and not has_key:
                has_key = bool(self.settings.groq_api_key)
            label = PROVIDER_LABELS.get(ptype.value, ptype.value)
            providers.append(ProviderStatusResponse(
                provider=ptype.value,
                label=label,
                has_key=has_key,
                active=is_active,
                model=config.model if is_active else "",
                models=config.models,
            ))

        active_cfg = self._get_provider_config(data, active_provider)
        if not active_model:
            active_model = active_cfg.model

        return ListProvidersResponse(
            providers=providers,
            active_provider=active_provider,
            active_model=active_model,
        )

    def get_api_key(self, provider: str) -> str:
        """Get the API key for a provider."""
        if provider in (ProviderType.LMSTUDIO.value, ProviderType.OLLAMA.value):
            return "ollama"  # Local providers accept any non-empty string
        data = self._read_raw()
        config = self._get_provider_config(data, provider)
        if not config.api_key and provider == ProviderType.GROQ.value:
            return self.settings.groq_api_key
        return config.api_key

    def set_api_key(self, provider: str, api_key: str) -> None:
        """Set the API key for a provider."""
        data = self._read_raw()
        if "providers" not in data:
            data["providers"] = {}
        if provider not in data["providers"]:
            data["providers"][provider] = {}
        data["providers"][provider]["api_key"] = api_key
        models = PROVIDER_MODELS.get(provider, [])
        if not data["providers"][provider].get("model") and models:
            data["providers"][provider]["model"] = models[0]
        self._write_raw(data)
        logger.info("API key set for provider '%s'", provider)

    def delete_api_key(self, provider: str) -> bool:
        """Remove the API key for a provider."""
        data = self._read_raw()
        if provider in data.get("providers", {}):
            data["providers"][provider]["api_key"] = ""
            if data.get("active_provider") == provider:
                data["active_provider"] = ProviderType.GROQ.value
            self._write_raw(data)
            logger.info("API key removed for provider '%s'", provider)
            return True
        return False

    def get_active_provider(self) -> tuple[str, str, str]:
        """Returns (provider_name, api_key, model) for the active provider."""
        data = self._read_raw()
        active_provider = data.get("active_provider", ProviderType.LMSTUDIO.value)
        config = self._get_provider_config(data, active_provider)
        active_model = data.get("active_model") or config.model

        if not config.api_key:
            if active_provider == ProviderType.GROQ.value:
                config.api_key = self.settings.groq_api_key
            elif active_provider in (ProviderType.LMSTUDIO.value, ProviderType.OLLAMA.value):
                config.api_key = "ollama"

        return active_provider, config.api_key, active_model

    def set_active_provider(self, provider: str, model: str = "") -> None:
        """Set the active provider and optionally the model."""
        data = self._read_raw()
        if provider not in [p.value for p in ProviderType]:
            raise ValueError(f"Unknown provider: {provider}")
        data["active_provider"] = provider
        if model:
            data["active_model"] = model
        elif "providers" not in data or provider not in data.get("providers", {}):
            models = PROVIDER_MODELS.get(provider, [])
            data["active_model"] = models[0] if models else ""
        self._write_raw(data)
        logger.info("Active provider set to '%s' (model: %s)", provider, data.get("active_model", ""))

    def set_model(self, provider: str, model: str) -> None:
        """Set the model for a provider."""
        data = self._read_raw()
        if "providers" not in data:
            data["providers"] = {}
        if provider not in data["providers"]:
            data["providers"][provider] = {}
        data["providers"][provider]["model"] = model
        if data.get("active_provider") == provider:
            data["active_model"] = model
        self._write_raw(data)
        logger.info("Model set to '%s' for provider '%s'", model, provider)


_provider_manager: Optional[ProviderManager] = None


def get_provider_manager() -> ProviderManager:
    """Get the singleton provider manager instance."""
    global _provider_manager
    if _provider_manager is None:
        _provider_manager = ProviderManager()
    return _provider_manager
