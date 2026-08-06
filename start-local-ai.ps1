#Requires -Version 5.1
<#
.SYNOPSIS
    Start the full local AI stack: Ollama, Qdrant, Open WebUI, Multimodel-RAG backend.

.DESCRIPTION
    Services started:
      - Ollama          http://10.0.0.8:11434   (already runs as Windows service / app)
      - Qdrant          http://10.0.0.8:6333
      - Open WebUI      http://10.0.0.8:8080
      - RAG backend     http://10.0.0.8:8000
      - Mosquitto MQTT  mqtt://10.0.0.8:1883  ws://10.0.0.8:9001
      - ComfyUI         http://10.0.0.8:8188

    All services bind 0.0.0.0 so they are reachable from the tablet (10.0.0.17).

.NOTES
    Run once after install; Windows Task Scheduler can call this at logon.
    To add a new Ollama model:  ollama pull <model-name>
    Mosquitto installer: C:\Users\Adriaan\AppData\Local\Temp\mosquitto-setup.exe (run as admin)
#>

Set-StrictMode -Version Latest
$ErrorActionPreference = "Continue"

# ── Paths ──────────────────────────────────────────────────────────────────────
$QDRANT_EXE      = "C:\tools\qdrant\qdrant.exe"
$QDRANT_DIR      = "C:\tools\qdrant"
$OPENWEBUI_VENV  = "C:\tools\open-webui-venv"
$BACKEND_DIR     = "G:\Workspace\Github\Multimodel-RAG\backend"
$LOG_DIR         = "C:\tools\ai-logs"

New-Item -ItemType Directory -Path $LOG_DIR -Force | Out-Null

function Write-Step { param([string]$msg) Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Write-OK   { param([string]$msg) Write-Host "    OK: $msg"   -ForegroundColor Green }
function Write-Warn { param([string]$msg) Write-Host "    WARN: $msg" -ForegroundColor Yellow }

# ── 1. Ollama ─────────────────────────────────────────────────────────────────
Write-Step "Checking Ollama..."
$ollamaRunning = $false
try {
    $resp = Invoke-RestMethod "http://127.0.0.1:11434/api/tags" -TimeoutSec 3 -ErrorAction Stop
    Write-OK "Ollama is already running"
    $ollamaRunning = $true
} catch {}

if (-not $ollamaRunning) {
    Write-Step "Starting Ollama..."
    $ollamaExe = (Get-Command ollama -ErrorAction SilentlyContinue)?.Source
    if ($ollamaExe) {
        Start-Process -FilePath $ollamaExe -ArgumentList "serve" -WindowStyle Hidden
        Start-Sleep -Seconds 5
        Write-OK "Ollama started"
    } else {
        Write-Warn "ollama.exe not found in PATH — install from https://ollama.com/download/windows"
    }
}

# ── 2. Qdrant ─────────────────────────────────────────────────────────────────
Write-Step "Checking Qdrant..."
$qdrantRunning = $false
try {
    $null = Invoke-RestMethod "http://127.0.0.1:6333/healthz" -TimeoutSec 3 -ErrorAction Stop
    Write-OK "Qdrant is already running"
    $qdrantRunning = $true
} catch {}

if (-not $qdrantRunning) {
    if (Test-Path $QDRANT_EXE) {
        Write-Step "Starting Qdrant..."
        $qdrantLog = "$LOG_DIR\qdrant.log"
        Start-Process -FilePath $QDRANT_EXE `
            -WorkingDirectory $QDRANT_DIR `
            -RedirectStandardOutput $qdrantLog `
            -RedirectStandardError  "$qdrantLog.err" `
            -WindowStyle Hidden
        Start-Sleep -Seconds 4
        Write-OK "Qdrant started — log: $qdrantLog"
    } else {
        Write-Warn "qdrant.exe not found at $QDRANT_EXE"
        Write-Warn "Run setup: see README or re-run setup instructions"
    }
}

# ── 3. Open WebUI ─────────────────────────────────────────────────────────────
Write-Step "Checking Open WebUI..."
$webuiRunning = $false
try {
    $null = Invoke-WebRequest "http://127.0.0.1:8080" -TimeoutSec 3 -ErrorAction Stop -UseBasicParsing
    Write-OK "Open WebUI is already running"
    $webuiRunning = $true
} catch {}

if (-not $webuiRunning) {
    $owuiExe = "$OPENWEBUI_VENV\Scripts\open-webui.exe"
    if (Test-Path $owuiExe) {
        Write-Step "Starting Open WebUI..."
        $webuiLog = "$LOG_DIR\open-webui.log"
        $env:OLLAMA_BASE_URL = "http://localhost:11434"
        # Keep authentication enabled so named user accounts can be created and used across devices.
        $env:WEBUI_AUTH       = "True"
        $env:ENABLE_SIGNUP    = "True"
        Start-Process -FilePath $owuiExe `
            -ArgumentList "serve", "--host", "0.0.0.0", "--port", "8080" `
            -RedirectStandardOutput $webuiLog `
            -RedirectStandardError  "$webuiLog.err" `
            -WindowStyle Hidden
        Write-OK "Open WebUI starting — log: $webuiLog"
        Write-OK "URL: http://10.0.0.8:8080  (allow ~30s for first launch)"
    } else {
        Write-Warn "Open WebUI not found at $owuiExe"
        Write-Warn "Install with:"
        Write-Warn "  uv venv $OPENWEBUI_VENV --python 3.12"
        Write-Warn "  uv pip install open-webui --python `"$OPENWEBUI_VENV\Scripts\python.exe`""
    }
}

# ── 4. Multimodel-RAG Backend ─────────────────────────────────────────────────
Write-Step "Checking RAG backend..."
$ragRunning = $false
try {
    $null = Invoke-RestMethod "http://127.0.0.1:8000/health" -TimeoutSec 3 -ErrorAction Stop
    Write-OK "RAG backend is already running"
    $ragRunning = $true
} catch {}

if (-not $ragRunning) {
    # Entry point is app/main.py — must run as module from $BACKEND_DIR
    if (Test-Path "$BACKEND_DIR\app\main.py") {
        Write-Step "Starting RAG backend..."
        $ragLog = "$LOG_DIR\rag-backend.log"
        # Use the backend's own venv if it exists, otherwise fall back to system python
        $backendPython = if (Test-Path "$BACKEND_DIR\.venv\Scripts\python.exe") {
            "$BACKEND_DIR\.venv\Scripts\python.exe"
        } elseif (Test-Path "$BACKEND_DIR\venv\Scripts\python.exe") {
            "$BACKEND_DIR\venv\Scripts\python.exe"
        } else {
            (Get-Command python -ErrorAction SilentlyContinue)?.Source
        }

        if ($backendPython) {
            Start-Process -FilePath $backendPython `
                -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000" `
                -WorkingDirectory $BACKEND_DIR `
                -RedirectStandardOutput $ragLog `
                -RedirectStandardError  "$ragLog.err" `
                -WindowStyle Hidden
            Write-OK "RAG backend starting — log: $ragLog"
        } else {
            Write-Warn "Could not find Python for RAG backend"
        }
    } else {
        Write-Warn "RAG backend not found at $BACKEND_DIR\app\main.py"
    }
}

# ── 5. Mosquitto MQTT Broker ───────────────────────────────────────────────────
Write-Step "Checking Mosquitto MQTT broker..."
$mosquittoRunning = $false
try {
    $tcpTest = New-Object System.Net.Sockets.TcpClient
    $tcpTest.Connect("127.0.0.1", 1883)
    $tcpTest.Close()
    Write-OK "Mosquitto is already running on port 1883"
    $mosquittoRunning = $true
} catch {}

if (-not $mosquittoRunning) {
    $mosquittoExe = "C:\Program Files\mosquitto\mosquitto.exe"
    $mosquittoConf = "C:\tools\mosquitto\mosquitto.conf"
    if (Test-Path $mosquittoExe) {
        Write-Step "Starting Mosquitto..."
        $mqttLog = "$LOG_DIR\mosquitto.log"
        Start-Process -FilePath $mosquittoExe `
            -ArgumentList "-c", $mosquittoConf `
            -RedirectStandardOutput $mqttLog `
            -RedirectStandardError  "$mqttLog.err" `
            -WindowStyle Hidden
        Start-Sleep -Seconds 3
        Write-OK "Mosquitto started — MQTT port 1883, WebSocket 9001 — log: $mqttLog"
    } else {
        Write-Warn "mosquitto.exe not found — install from $env:TEMP\mosquitto-setup.exe (run as admin)"
    }
}

# ── 6. ComfyUI ────────────────────────────────────────────────────────────────
Write-Step "Checking ComfyUI..."
$comfyRunning = $false
try {
    $null = Invoke-RestMethod "http://127.0.0.1:8188/system_stats" -TimeoutSec 3 -ErrorAction Stop
    Write-OK "ComfyUI is already running on port 8188"
    $comfyRunning = $true
} catch {}

if (-not $comfyRunning) {
    # Detect common ComfyUI install locations
    $comfyPaths = @(
        "C:\ComfyUI\main.py",
        "C:\tools\ComfyUI\main.py",
        "$env:USERPROFILE\ComfyUI\main.py",
        "G:\ComfyUI\main.py"
    )
    $comfyMainPy = $comfyPaths | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($comfyMainPy) {
        $comfyDir = Split-Path $comfyMainPy
        $comfyLog = "$LOG_DIR\comfyui.log"
        $comfyPy = (Get-Command python -ErrorAction SilentlyContinue)?.Source
        Write-Step "Starting ComfyUI from $comfyDir..."
        Start-Process -FilePath $comfyPy `
            -ArgumentList "main.py", "--listen", "0.0.0.0", "--port", "8188", "--cpu" `
            -WorkingDirectory $comfyDir `
            -RedirectStandardOutput $comfyLog `
            -RedirectStandardError  "$comfyLog.err" `
            -WindowStyle Hidden
        Write-OK "ComfyUI starting — log: $comfyLog"
    } else {
        Write-Warn "ComfyUI main.py not found in common locations. Start manually if needed."
        Write-Warn "Expected paths checked: $($comfyPaths -join ', ')"
    }
}

# ── Summary ───────────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor White
Write-Host " Local AI Stack — Service URLs" -ForegroundColor White
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor White
Write-Host "  Ollama API     http://10.0.0.8:11434"
Write-Host "  Qdrant         http://10.0.0.8:6333"
Write-Host "  Open WebUI     http://10.0.0.8:8080   (tablet: open this)"
Write-Host "  RAG Backend    http://10.0.0.8:8000"
Write-Host "  MQTT Broker    mqtt://10.0.0.8:1883  ws://10.0.0.8:9001"
Write-Host "  ComfyUI        http://10.0.0.8:8188"
Write-Host ""
Write-Host "  Add a model:   ollama pull <name>"
Write-Host "  Useful models already pulled: llama3.2, qwen2.5:3b, gemma4"
Write-Host "  Logs:          $LOG_DIR"
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor White
