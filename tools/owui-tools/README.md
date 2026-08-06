# Open WebUI Tools

Custom tools for Open WebUI's tool-calling agent profiles.

## How to install a tool

1. Open **http://10.0.0.8:8080** → Admin Panel (top-right avatar → Admin Panel)
2. Go to **Tools** → click **+** (New Tool)
3. Paste the full contents of the `.py` file → Save
4. The tool name comes from the `title:` field in the file header

## Tools in this folder

### `comfyui_tool.py` — ComfyUI Workflow Tool
Connects to ComfyUI at `http://127.0.0.1:8188`.

| Method | Description |
|--------|-------------|
| `list_workflows` | List available ComfyUI node types |
| `queue_workflow` | Queue a workflow JSON (API format) |
| `get_job_status` | Check queue length / job completion |
| `get_history` | Fetch outputs for a completed job |

**Requirements:** `requests` (already in Open WebUI venv)

### `mqtt_tool.py` — MQTT Publish/Subscribe Tool
Connects to Mosquitto broker at `127.0.0.1:1883`.

| Method | Description |
|--------|-------------|
| `publish` | Publish a message to any MQTT topic |
| `read_topic` | Subscribe and collect messages for N seconds |
| `list_common_topics` | Reference list of configured topic namespaces |

**Requirements:** `paho-mqtt>=2.0.0`  
Install: `uv pip install "paho-mqtt>=2.0.0" --python C:\tools\open-webui-venv\Scripts\python.exe`

## Recommended agent profile

- **Base model:** `qwen2.5:3b` (supports tool-calling)
- **Profile name:** "Agent (tools)"
- **Assign:** both tools above
- Use this profile for RFID scope workflows, ComfyUI automation, and Home Assistant control
