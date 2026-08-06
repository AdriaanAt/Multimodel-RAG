# Local AI Platform — Agent Ecosystem

## Architecture Overview

```
                    ┌─────────────────────────────┐
                    │        Open WebUI :8080       │
                    │  (chat · tools · pipelines)   │
                    └──────┬──────────┬────────────┘
                           │          │
              ┌────────────▼──┐  ┌────▼───────────────┐
              │  Orchestrator │  │  Model Profiles     │
              │  (Supervisor) │  │  (per-role models)  │
              └────────┬──────┘  └────────────────────┘
         ┌─────────────┼──────────────────────┐
         ▼             ▼                       ▼
    ┌─────────┐  ┌──────────┐         ┌──────────────┐
    │Architect│  │  Coder   │         │ MQTT/IoT     │
    │ /Assist │  │  Agent   │         │  Agent       │
    └────┬────┘  └────┬─────┘         └──────┬───────┘
         │            │                       │
    ┌────▼──────────────────────────────────────────┐
    │              Ollama :11434                     │
    │  local-supervisor · local-deployer             │
    │  qwen2.5:3b · llama3.2 · qwen3:14b            │
    └────────────────────────────────────────────────┘
         │            │                       │
    ┌────▼────┐  ┌────▼────┐         ┌────────▼────┐
    │ Qdrant  │  │ComfyUI  │         │ Mosquitto   │
    │  :6333  │  │  :8188  │         │  :1883/:9001│
    └─────────┘  └─────────┘         └─────────────┘
```

## Agent Roles

| Agent | Model | Purpose |
|-------|-------|---------|
| **Supervisor / Orchestrator** | `local-supervisor` | Routes tasks, assigns agents, manages daily to-dos and jobs |
| **Architect / Assist** | `local-deployer` or `qwen3:14b` | System-level advisor, infrastructure decisions, plans |
| **Coder / Code Review** | `qwen2.5:3b` | Code gen, refactor, review — supports tool calling |
| **ComfyUI Expert** | `local-comfy-expert` | ComfyUI workflows, image gen, node editing |
| **General Chat** | `llama3.2` | Quick questions, summaries, writing |
| **RAG / Research** | `llama3.2` + Qdrant | Document search, citations |
| **MQTT / IoT** | `qwen2.5:3b` + mqtt_tool | Publish/subscribe, RFID events, HA integration |

## Model Assignments

```
Tool-calling agents  → qwen2.5:3b   (1.9 GB, fast, tools-capable)
Code / reasoning     → qwen3:14b    (9.3 GB) or qwen3.5:latest
Orchestration        → local-supervisor (uses qwen3:14b base)
Deployment / infra   → local-deployer   (uses qwen3:14b base)
ComfyUI specialist   → local-comfy-expert
Embeddings (RAG)     → nomic-embed-text
Multimodal (images)  → qwen3-vl:latest or qwen3-vl:2b
```

## Open WebUI Setup

For each agent, create a **Model Profile** in Open WebUI:

1. Go to **Workspace → Models → + New Model**
2. Set the base model (Ollama model name)
3. Paste the system prompt from `agents/prompts/`
4. Enable relevant tools (ComfyUI tool, MQTT tool)
5. Save with a descriptive name

## Tool Assignments by Agent

| Agent | ComfyUI Tool | MQTT Tool | RAG |
|-------|-------------|-----------|-----|
| ComfyUI Expert | ✅ | ❌ | optional |
| MQTT/IoT Agent | ❌ | ✅ | ❌ |
| Architect | ❌ | ❌ | ✅ |
| Coder | ❌ | optional | ✅ |
| Supervisor | ✅ | ✅ | ✅ |

## Daily Workflow

1. Open `http://10.0.0.8:8080` from any device
2. Select the appropriate model profile for your task
3. The Supervisor model can delegate to specialist agents via tool calls
4. All conversations stored in Open WebUI; RAG docs in Qdrant

## Adding New Agents

1. Create an Ollama Modelfile (see `agents/modelfiles/`)
2. Build: `ollama create my-agent -f agents/modelfiles/my-agent.Modelfile`
3. Create a matching Open WebUI model profile
4. Add system prompt to `agents/prompts/`
