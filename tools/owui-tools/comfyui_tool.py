"""
title: ComfyUI Workflow Tool
author: local
description: Queue ComfyUI workflows, check job status, and list available workflows. Connects to ComfyUI running on http://127.0.0.1:8188.
requirements: requests
version: 0.1.0
"""
import json, uuid, requests
from typing import Optional

COMFY_URL = "http://127.0.0.1:8188"

class Tools:
    def list_workflows(self) -> str:
        """List all saved workflows (object_info endpoint names)."""
        try:
            r = requests.get(f"{COMFY_URL}/object_info", timeout=5)
            names = list(r.json().keys())[:30]
            return "Available node types (sample): " + ", ".join(names)
        except Exception as e:
            return f"Error connecting to ComfyUI: {e}"

    def queue_workflow(self, workflow_json: str) -> str:
        """Queue a ComfyUI workflow. Pass the workflow as a JSON string (API format). Returns the prompt_id."""
        try:
            workflow = json.loads(workflow_json)
            payload = {"prompt": workflow, "client_id": str(uuid.uuid4())}
            r = requests.post(f"{COMFY_URL}/prompt", json=payload, timeout=10)
            data = r.json()
            if "prompt_id" in data:
                return f"Queued. prompt_id: {data['prompt_id']}"
            return f"Response: {json.dumps(data)}"
        except Exception as e:
            return f"Error queuing workflow: {e}"

    def get_job_status(self, prompt_id: Optional[str] = None) -> str:
        """Get current queue status. Optionally pass a prompt_id to check if that job is done."""
        try:
            q = requests.get(f"{COMFY_URL}/queue", timeout=5).json()
            running = q.get("queue_running", [])
            pending = q.get("queue_pending", [])
            result = f"Running: {len(running)}, Pending: {len(pending)}"
            if prompt_id:
                all_ids = [j[1] for j in running + pending if len(j) > 1]
                result += f"\nprompt_id {prompt_id}: {'still in queue' if prompt_id in all_ids else 'completed or not found'}"
            return result
        except Exception as e:
            return f"Error: {e}"

    def get_history(self, prompt_id: str) -> str:
        """Get output/result for a completed ComfyUI job by prompt_id."""
        try:
            r = requests.get(f"{COMFY_URL}/history/{prompt_id}", timeout=5)
            data = r.json()
            if not data:
                return "No history found for that prompt_id."
            outputs = data.get(prompt_id, {}).get("outputs", {})
            images = []
            for node_id, out in outputs.items():
                for img in out.get("images", []):
                    images.append(f"node {node_id}: {img.get('filename','?')} ({img.get('subfolder','')})")
            return "Outputs: " + ("; ".join(images) if images else json.dumps(outputs)[:400])
        except Exception as e:
            return f"Error: {e}"
