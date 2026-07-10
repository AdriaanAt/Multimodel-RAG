"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Settings2, ShieldCheck, Bot, Database, Save, KeyRound, CheckCircle2, Eye, EyeOff, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { ProviderStatusResponse, ProviderType } from "@/types";

interface SettingsState {
  backendUrl: string;
  ollamaUrl: string;
  embeddingModel: string;
  llmModel: string;
  topK: number;
  reranking: boolean;
}

const defaultSettings: SettingsState = {
  backendUrl: "http://127.0.0.1:8000/api",
  ollamaUrl: "http://localhost:11434",
  embeddingModel: "nomic-embed-text",
  llmModel: "llama-3.3-70b-versatile",
  topK: 5,
  reranking: false,
};

const PROVIDER_ICONS: Record<string, string> = {
  groq: "⚡",
  openai: "◆",
  anthropic: "●",
  gemini: "✦",
};

const PROVIDER_COLORS: Record<string, string> = {
  groq: "#f59e0b",
  openai: "#6366f1",
  anthropic: "#f59e0b",
  gemini: "#6366f1",
};

export function SettingsPage() {
  const [settings, setSettings] = useState<SettingsState>(() => {
    try {
      const saved = localStorage.getItem("rag-settings");
      if (saved) {
        return { ...defaultSettings, ...JSON.parse(saved) };
      }
    } catch {
      // ignore invalid local storage
    }
    return defaultSettings;
  });
  const [saving, setSaving] = useState(false);

  const [providers, setProviders] = useState<ProviderStatusResponse[]>([]);
  const [activeProvider, setActiveProvider] = useState("");
  const [activeModel, setActiveModel] = useState("");
  const [apiKeys, setApiKeys] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<Record<string, boolean>>({});
  const [visibleKeys, setVisibleKeys] = useState<Record<string, boolean>>({});

  const loadProviders = useCallback(async () => {
    try {
      const res = await api.listProviders();
      setProviders(res.providers);
      setActiveProvider(res.active_provider);
      setActiveModel(res.active_model);
    } catch (err: unknown) {
      console.warn("Failed to load providers:", err);
    }
  }, []);

  useEffect(() => {
    loadProviders();
  }, [loadProviders]);

  const handleSaveApiKey = async (provider: string) => {
    const key = apiKeys[provider]?.trim();
    if (!key) {
      toast.error("Please enter an API key.");
      return;
    }
    setSavingKey(prev => ({ ...prev, [provider]: true }));
    try {
      await api.setApiKey(provider, { api_key: key });
      toast.success(`API key saved for ${provider}`);
      setApiKeys(prev => ({ ...prev, [provider]: "" }));
      await loadProviders();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error("Failed to save API key: " + msg);
    } finally {
      setSavingKey(prev => ({ ...prev, [provider]: false }));
    }
  };

  const handleDeleteApiKey = async (provider: string) => {
    try {
      await api.deleteApiKey(provider);
      toast.success(`API key removed for ${provider}`);
      await loadProviders();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error("Failed to delete API key: " + msg);
    }
  };

  const handleSetModel = async (provider: string, model: string) => {
    try {
      await api.setActiveProvider({ provider: provider as ProviderType, model });
      setActiveModel(model);
      if (activeProvider === provider) {
        toast.success(`Model set to ${model}`);
      }
      await loadProviders();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error("Failed to set model: " + msg);
    }
  };

  const handleSetActive = async (provider: string) => {
    try {
      const p = providers.find(p => p.provider === provider);
      await api.setActiveProvider({ provider: provider as ProviderType, model: p?.model || "" });
      setActiveProvider(provider);
      setActiveModel(p?.model || "");
      toast.success(`Switched to ${provider}`);
      await loadProviders();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error("Failed to switch provider: " + msg);
    }
  };

  const handleSave = () => {
    setSaving(true);
    try {
      localStorage.setItem("rag-settings", JSON.stringify(settings));
      toast.success("Settings saved locally.");
    } catch {
      toast.error("Unable to save settings in this browser.");
    } finally {
      setSaving(false);
    }
  };

  /* Shared input style */
  const inputStyle: React.CSSProperties = {
    backgroundColor: "var(--bg-panel)",
    color: "var(--text-primary)",
    borderRadius: "var(--radius-md)",
    border: "1px solid var(--border-color)",
    fontFamily: "var(--font-family)",
    height: 40,
    paddingLeft: 14,
    paddingRight: 14,
    fontSize: 14,
    transition: "border-color 0.2s ease",
    outline: "none",
  };

  const labelStyle: React.CSSProperties = {
    fontFamily: "var(--font-family)",
    fontSize: 13,
    fontWeight: 500,
    color: "var(--text-primary)",
  };

  const sectionHeadingStyle: React.CSSProperties = {
    fontFamily: "var(--font-family)",
    fontSize: 18,
    fontWeight: 600,
    color: "var(--text-primary)",
    letterSpacing: "-0.2px",
  };

  const descStyle: React.CSSProperties = {
    fontFamily: "var(--font-family)",
    fontSize: 14,
    fontWeight: 400,
    lineHeight: 1.6,
    color: "var(--text-secondary)",
  };

  return (
    <div className="flex-1 flex flex-col p-6 overflow-y-auto custom-scrollbar" style={{ backgroundColor: "var(--bg-body)" }}>
      <div className="max-w-5xl mx-auto w-full" style={{ display: "flex", flexDirection: "column", gap: "24px" }}>

        {/* System Settings Header */}
        <div className="p-6 flex flex-col md:flex-row md:items-end md:justify-between gap-4 card-elevated">
          <div>
            <div className="flex items-center gap-2">
              <Settings2 className="h-5 w-5" style={{ color: "var(--accent-brand)" }} />
              <h2 style={sectionHeadingStyle}>System Settings</h2>
            </div>
            <p className="mt-2 max-w-2xl" style={descStyle}>Tune the local RAG experience, API endpoints, retrieval defaults, and model preferences for your environment.</p>
          </div>
          <button
            onClick={handleSave}
            className="flex items-center gap-2 cursor-pointer btn-amber"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Connection & Services */}
          <div className="p-6 card-elevated" style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
          }}>
            <div className="flex items-center gap-2" style={sectionHeadingStyle}>
              <Database className="h-4 w-4" style={{ color: "var(--accent-brand)" }} />
              Connection & Services
            </div>

            <label className="block" style={labelStyle}>
              Backend API URL
              <input
                value={settings.backendUrl}
                onChange={(e) => setSettings({ ...settings, backendUrl: e.target.value })}
                className="mt-2 w-full px-3 py-2.5 text-sm"
                style={inputStyle}
              />
            </label>

            <label className="block" style={labelStyle}>
              Ollama URL
              <input
                value={settings.ollamaUrl}
                onChange={(e) => setSettings({ ...settings, ollamaUrl: e.target.value })}
                className="mt-2 w-full px-3 py-2.5 text-sm"
                style={inputStyle}
              />
            </label>

            <div className="p-4 card-soft">
              <div className="flex items-center gap-2 mb-2" style={{ ...labelStyle, fontSize: 13 }}>
                <ShieldCheck className="h-4 w-4" style={{ color: "var(--accent-brand)" }} />
                Secure defaults
              </div>
              <ul className="list-disc pl-5 space-y-1" style={{ ...descStyle, fontSize: 13 }}>
                <li>Backend binds to 127.0.0.1 for local testing.</li>
                <li>API credentials stay in environment variables.</li>
                <li>Uploaded files are stored with UUID-safe names.</li>
              </ul>
            </div>
          </div>

          {/* Models & Retrieval */}
          <div className="p-6 card-elevated" style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
          }}>
            <div className="flex items-center gap-2" style={sectionHeadingStyle}>
              <Bot className="h-4 w-4" style={{ color: "var(--accent-brand)" }} />
              Models & Retrieval
            </div>

            <label className="block" style={labelStyle}>
              Embedding Model
              <input
                value={settings.embeddingModel}
                onChange={(e) => setSettings({ ...settings, embeddingModel: e.target.value })}
                className="mt-2 w-full px-3 py-2.5 text-sm"
                style={inputStyle}
              />
            </label>

            <label className="block" style={labelStyle}>
              LLM Model
              <input
                value={settings.llmModel}
                onChange={(e) => setSettings({ ...settings, llmModel: e.target.value })}
                className="mt-2 w-full px-3 py-2.5 text-sm"
                style={inputStyle}
              />
            </label>

            <label className="block" style={labelStyle}>
              Top-K Retrieval
              <input
                type="range"
                min="1"
                max="15"
                value={settings.topK}
                onChange={(e) => setSettings({ ...settings, topK: Number(e.target.value) })}
                className="mt-2 w-full"
                style={{ accentColor: "var(--accent-brand)" }}
              />
              <span className="mt-1 block" style={{ fontWeight: 500, color: "var(--text-primary)", fontSize: 14, fontFamily: "var(--font-family)" }}>{settings.topK} chunks</span>
            </label>

            <label className="flex items-start gap-2 cursor-pointer" style={labelStyle}>
              <input
                type="checkbox"
                checked={settings.reranking}
                onChange={(e) => setSettings({ ...settings, reranking: e.target.checked })}
                className="mt-0.5 h-4 w-4"
                style={{ accentColor: "var(--accent-brand)" }}
              />
              <span>
                Enable reranking heuristic
                <span className="mt-1 block font-normal" style={descStyle}>Boosts results using keyword overlap after vector retrieval.</span>
              </span>
            </label>
          </div>
        </div>

        {/* LLM Providers */}
        <div className="p-6 card-elevated" style={{
          display: "flex",
          flexDirection: "column",
          gap: "16px",
        }}>
          <div className="flex items-center gap-2" style={sectionHeadingStyle}>
            <KeyRound className="h-5 w-5" style={{ color: "var(--accent-brand)" }} />
            LLM Providers
          </div>
          <p style={descStyle}>
            Manage API keys and select models for each LLM provider. Groq is always available. Other providers appear in the chat agent selector once you set an API key.
          </p>

          <div className="space-y-3">
            {providers.map((p) => {
              const isGroq = p.provider === "groq";
              const colorValue = PROVIDER_COLORS[p.provider] || "#f59e0b";
              const icon = PROVIDER_ICONS[p.provider] || "?";
              const isActive = p.provider === activeProvider;

              return (
                <div
                  key={p.provider}
                  className="p-5"
                  style={{
                    borderRadius: "var(--radius-lg)",
                    border: isActive ? "1.5px solid var(--accent-brand)" : "1px solid var(--border-color)",
                    backgroundColor: "var(--bg-surface)",
                    transition: "border-color 0.2s ease",
                  }}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-lg" style={{ color: colorValue }}>{icon}</span>
                      <div>
                        <span style={{ fontFamily: "var(--font-family)", fontSize: 15, fontWeight: 500, color: "var(--text-primary)" }}>{p.label}</span>
                        {isGroq && (
                          <span className="ml-2 text-[10px] uppercase tracking-wider px-2 py-0.5" style={{
                            color: "var(--text-secondary)",
                            backgroundColor: "var(--bg-muted)",
                            borderRadius: "var(--radius-md)",
                            fontFamily: "var(--font-family)",
                            fontWeight: 500,
                          }}>
                            Always Available
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {p.has_key && !isGroq && (
                        <span className="flex items-center gap-1 text-xs" style={{ color: "var(--accent-green)", fontFamily: "var(--font-family)", fontWeight: 500 }}>
                          <CheckCircle2 className="h-3 w-3" />
                          Key Set
                        </span>
                      )}
                      {!isActive && p.has_key && (
                        <button
                          onClick={() => handleSetActive(p.provider)}
                          className="px-3 py-1 cursor-pointer text-xs btn-amber"
                          style={{ height: 30, fontSize: 12, padding: "4px 12px" }}
                        >
                          Activate
                        </button>
                      )}
                      {isActive && (
                        <span className="flex items-center gap-1 text-xs px-3 py-1" style={{
                          color: "var(--accent-brand)",
                          backgroundColor: "rgba(99, 102, 241, 0.1)",
                          borderRadius: "var(--radius-md)",
                          fontFamily: "var(--font-family)",
                          fontWeight: 500,
                        }}>
                          Active
                        </span>
                      )}
                    </div>
                  </div>

                  {!isGroq && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="flex-1 relative">
                        <input
                          type={visibleKeys[p.provider] ? "text" : "password"}
                          placeholder={p.has_key ? "••••••••" : `Enter ${p.label} API key`}
                          value={apiKeys[p.provider] ?? ""}
                          onChange={(e) => setApiKeys(prev => ({ ...prev, [p.provider]: e.target.value }))}
                          className="w-full px-3 py-2 text-xs pr-8"
                          style={{
                            ...inputStyle,
                            height: 36,
                            fontSize: 13,
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setVisibleKeys(prev => ({ ...prev, [p.provider]: !prev[p.provider] }))}
                          className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                          style={{
                            color: "var(--accent-muted)",
                            backgroundColor: "transparent",
                            border: "none",
                          }}
                        >
                          {visibleKeys[p.provider] ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                      <button
                        onClick={() => handleSaveApiKey(p.provider)}
                        disabled={savingKey[p.provider]}
                        className="flex items-center gap-1.5 cursor-pointer shrink-0 px-4 py-2 text-xs btn-amber"
                        style={{
                          opacity: savingKey[p.provider] ? 0.6 : 1,
                          height: 36,
                          fontSize: 12,
                        }}
                      >
                        <Save className="h-3 w-3" />
                        {savingKey[p.provider] ? "Saving..." : "Save Key"}
                      </button>
                      {p.has_key && (
                        <button
                          onClick={() => handleDeleteApiKey(p.provider)}
                          className="flex items-center gap-1.5 cursor-pointer shrink-0 px-4 py-2 text-xs"
                          style={{
                            color: "var(--accent-red)",
                            backgroundColor: "var(--bg-surface)",
                            borderRadius: "var(--radius-md)",
                            border: "1px solid var(--accent-red)",
                            fontFamily: "var(--font-family)",
                            fontWeight: 500,
                            height: 36,
                            transition: "all 0.2s ease",
                          }}
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      )}
                    </div>
                  )}

                  {isGroq && (
                    <div className="text-xs px-3 py-2" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-family)", backgroundColor: "var(--bg-panel)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)" }}>
                      API key loaded from <code style={{ color: "var(--text-primary)", fontWeight: 500 }}>GROQ_API_KEY</code> environment variable.
                    </div>
                  )}

                  <div className="mt-3">
                    <label style={{ fontSize: 12, fontWeight: 500, color: "var(--text-primary)", fontFamily: "var(--font-family)", display: "block", marginBottom: 4 }}>
                      Model
                    </label>
                    <select
                      value={isActive ? activeModel : p.model}
                      onChange={(e) => handleSetModel(p.provider, e.target.value)}
                      style={{
                        ...inputStyle,
                        height: 36,
                        width: "100%",
                        fontSize: 13,
                      }}
                    >
                      {p.models.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
