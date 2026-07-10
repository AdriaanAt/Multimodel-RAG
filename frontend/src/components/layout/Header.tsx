"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Sun, Moon, Activity, RefreshCw } from "lucide-react";
import { useTheme } from "../Providers";
import { api } from "@/lib/api";
import { HealthCheckResponse } from "@/types";

interface HeaderProps {
  title: string;
}

export function Header({ title }: HeaderProps) {
  const { theme, toggleTheme } = useTheme();
  const [healthStatus, setHealthStatus] = useState<"healthy" | "degraded" | "disconnected">("disconnected");
  const [isChecking, setIsChecking] = useState(false);
  const [healthDetails, setHealthDetails] = useState<HealthCheckResponse | null>(null);

  const checkHealth = useCallback(async () => {
    setIsChecking(true);
    try {
      const res = await api.getHealth();
      setHealthDetails(res);
      setHealthStatus(res.status);
    } catch (err) {
      console.warn("Health check failed:", err);
      setHealthStatus("disconnected");
      setHealthDetails(null);
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    const runHealthCheck = () => {
      window.setTimeout(() => {
        void checkHealth();
      }, 0);
    };

    runHealthCheck();

    const interval = window.setInterval(runHealthCheck, 15000);
    return () => window.clearInterval(interval);
  }, [checkHealth]);

  const getStatusColor = () => {
    switch (healthStatus) {
      case "healthy":
        return "var(--accent-green)";
      case "degraded":
        return "var(--accent-amber)";
      case "disconnected":
      default:
        return "var(--accent-red)";
    }
  };

  const getStatusText = () => {
    switch (healthStatus) {
      case "healthy":
        return "Connected";
      case "degraded":
        return "Degraded";
      case "disconnected":
      default:
        return "Disconnected";
    }
  };

  return (
    <header
      className="flex items-center justify-between z-20 select-none"
      style={{
        backgroundColor: "var(--bg-surface)",
        height: 60,
        padding: "0 24px",
        borderBottom: "1px solid var(--border-color)",
      }}
    >
      {/* Title */}
      <h1
        style={{
          fontFamily: "var(--font-family)",
          fontSize: 20,
          fontWeight: 600,
          lineHeight: 1.3,
          letterSpacing: "-0.3px",
          color: "var(--text-primary)",
        }}
      >
        {title}
      </h1>

      {/* Right Controls */}
      <div className="flex items-center gap-2">
        {/* Connection Status Indicator */}
        <div
          onClick={checkHealth}
          className="flex items-center gap-2 px-3 py-1.5 cursor-pointer"
          style={{
            backgroundColor: "var(--bg-panel)",
            border: "1px solid var(--border-color)",
            borderRadius: "var(--radius-md)",
            transition: "all 0.2s ease",
          }}
          title={
            healthDetails
              ? `Qdrant: ${healthDetails.services.qdrant}, Ollama: ${healthDetails.services.ollama}`
              : "Backend server connection status. Click to refresh."
          }
        >
          <span
            className="h-2 w-2 rounded-full"
            style={{
              backgroundColor: getStatusColor(),
            }}
          />
          <span
            style={{
              fontFamily: "var(--font-family)",
              fontSize: "var(--font-size-xs)",
              fontWeight: "var(--font-weight-medium)",
              lineHeight: "var(--line-height-sm)",
              color: "var(--text-secondary)",
            }}
          >
            {getStatusText()}
          </span>
          {isChecking ? (
            <RefreshCw className="h-2.5 w-2.5 animate-spin" style={{ color: "var(--text-secondary)" }} />
          ) : (
            <Activity className="h-2.5 w-2.5" style={{ color: "var(--text-secondary)" }} />
          )}
        </div>

        {/* Theme Toggle */}
        <button
          onClick={toggleTheme}
          className="flex items-center justify-center p-2 cursor-pointer"
          style={{
            backgroundColor: "var(--bg-panel)",
            border: "1px solid var(--border-color)",
            borderRadius: "var(--radius-md)",
            color: "var(--text-primary)",
            height: 34,
            width: 34,
            transition: "all 0.2s ease",
          }}
          title={theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
        >
          {theme === "light" ? (
            <Moon className="h-4 w-4" />
          ) : (
            <Sun className="h-4 w-4" />
          )}
        </button>
      </div>
    </header>
  );
}
