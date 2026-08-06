"""
title: MQTT Publish/Subscribe Tool
author: local
description: Publish messages to MQTT topics and read recent retained/queued messages. Supports home/ (Home Assistant) and rfid/ (Impinj RFID) namespaces. Broker at 127.0.0.1:1883.
requirements: paho-mqtt>=2.0.0
version: 0.1.0
"""
import json, time
from typing import Optional

BROKER = "127.0.0.1"
PORT   = 1883

class Tools:
    def publish(self, topic: str, message: str, retain: bool = False) -> str:
        """Publish a message to an MQTT topic. Example topics: home/lights/living, rfid/reader1/tags."""
        try:
            import paho.mqtt.client as mqtt
            client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
            client.connect(BROKER, PORT, keepalive=5)
            result = client.publish(topic, message, retain=retain)
            client.disconnect()
            if result.rc == 0:
                return f"Published to {topic}: {message}"
            return f"Publish failed (rc={result.rc})"
        except Exception as e:
            return f"MQTT error: {e}"

    def read_topic(self, topic: str, timeout_seconds: int = 3) -> str:
        """Subscribe to an MQTT topic and return messages received within timeout_seconds."""
        try:
            import paho.mqtt.client as mqtt
            messages = []

            def on_message(client, userdata, msg):
                messages.append(f"{msg.topic}: {msg.payload.decode(errors='replace')}")

            client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
            client.on_message = on_message
            client.connect(BROKER, PORT, keepalive=5)
            client.subscribe(topic)
            client.loop_start()
            time.sleep(max(1, min(timeout_seconds, 10)))
            client.loop_stop()
            client.disconnect()
            if messages:
                return "\n".join(messages[-20:])
            return f"No messages received on {topic} within {timeout_seconds}s."
        except Exception as e:
            return f"MQTT error: {e}"

    def list_common_topics(self) -> str:
        """Return a reference list of common topic namespaces configured for this setup."""
        return (
            "Home Assistant namespace: home/#\n"
            "  home/lights/<room>  — on/off/brightness\n"
            "  home/sensors/<name> — temperature, motion, etc.\n"
            "  home/switch/<name>  — smart plug control\n\n"
            "RFID / Impinj namespace: rfid/#\n"
            "  rfid/reader/<id>/tags   — tag reads (EPC, RSSI, timestamp)\n"
            "  rfid/reader/<id>/status — reader health\n"
            "  rfid/scope/<job_id>     — scope/test job events\n\n"
            "ComfyUI events (optional): comfy/#\n"
            "  comfy/job/queued   — prompt_id when job queued\n"
            "  comfy/job/done     — prompt_id + output filename when complete"
        )
