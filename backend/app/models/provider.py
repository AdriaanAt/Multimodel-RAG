"""Pydantic models for LLM provider management."""

from enum import Enum
from pydantic import BaseModel


class ProviderType(str, Enum):
    """Supported LLM providers."""
    GROQ = "groq"
    OPENAI = "openai"
    ANTHROPIC = "anthropic"
    GEMINI = "gemini"
    LMSTUDIO = "lmstudio"
    OLLAMA = "ollama"


PROVIDER_MODELS: dict[str, list[str]] = {
    ProviderType.GROQ.value: [
        "llama-3.3-70b-versatile",
        "llama-3.1-8b-instant",
        "mixtral-8x7b-32768",
        "gemma2-9b-it",
    ],
    ProviderType.OPENAI.value: [
        "gpt-4o",
        "gpt-4o-mini",
        "gpt-4-turbo",
        "gpt-3.5-turbo",
    ],
    ProviderType.ANTHROPIC.value: [
        "claude-3-5-sonnet-20241022",
        "claude-3-5-haiku-20241022",
        "claude-3-opus-20240229",
    ],
    ProviderType.GEMINI.value: [
        "gemini-2.5-flash",
        "gemini-2.5-pro",
        "gemini-2.0-flash",
        "gemini-2.0-flash-lite",
    ],
    ProviderType.LMSTUDIO.value: [
        "google/gemma-4-e4b",
        "qwen3.6-35b-a3b-uncensored-genesis-hermes-v5",
        "nvidia/nemotron-3-nano-omni",
        "google/functiongemma-270m",
    ],
    ProviderType.OLLAMA.value: [
        "llama3.2:latest",
        "qwen2.5:3b",
        "gemma4:latest",
        "qwen3.6:latest",
        "qwen2.5:32b",
        "llama3:latest",
    ],
}


PROVIDER_LABELS: dict[str, str] = {
    ProviderType.GROQ.value: "Groq",
    ProviderType.OPENAI.value: "OpenAI",
    ProviderType.ANTHROPIC.value: "Anthropic",
    ProviderType.GEMINI.value: "Google Gemini",
    ProviderType.LMSTUDIO.value: "LM Studio (Local)",
    ProviderType.OLLAMA.value: "Ollama (Local)",
}


class ProviderConfig(BaseModel):
    """Configuration for a single LLM provider."""
    provider: str
    api_key: str = ""
    active: bool = False
    model: str = ""
    models: list[str] = []


class ProviderStatusResponse(BaseModel):
    """Status of a provider for the frontend."""
    provider: str
    label: str
    has_key: bool
    active: bool
    model: str
    models: list[str]


class SetApiKeyRequest(BaseModel):
    """Request to set an API key for a provider."""
    api_key: str


class SetActiveProviderRequest(BaseModel):
    """Request to set the active provider."""
    provider: str
    model: str = ""


class ListProvidersResponse(BaseModel):
    """Response listing all providers."""
    providers: list[ProviderStatusResponse]
    active_provider: str = ""
    active_model: str = ""
