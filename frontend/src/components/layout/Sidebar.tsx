"use client";

import React, { useState } from "react";
import { 
  MessageSquare, 
  FileText, 
  Search, 
  Cpu, 
  Terminal, 
  Settings, 
  ChevronLeft, 
  ChevronRight,
  Wrench,
} from "lucide-react";

export type ActiveTab = "chat" | "documents" | "search" | "pipeline" | "prompts" | "settings";

interface SidebarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  isCollapsed: boolean;
  setIsCollapsed: (collapsed: boolean) => void;
}

export function Sidebar({ 
  activeTab, 
  setActiveTab, 
  isCollapsed, 
  setIsCollapsed 
}: SidebarProps) {

  const [showDevTools, setShowDevTools] = useState(false);

  const mainNavItems = [
    { id: "chat" as ActiveTab, label: "AI Chat", icon: MessageSquare },
    { id: "documents" as ActiveTab, label: "Documents", icon: FileText },
    { id: "prompts" as ActiveTab, label: "Prompt Templates", icon: Terminal },
    { id: "settings" as ActiveTab, label: "Settings", icon: Settings },
  ];

  return (
    <div 
      className="h-screen flex flex-col z-30 select-none"
      style={{ backgroundColor: "var(--sidebar-bg)", width: isCollapsed ? 72 : 250 }}
    >
      {/* Sidebar Header / Logo */}
      <div className="flex items-center justify-between px-4 py-4" style={{ borderBottom: "1px solid var(--sidebar-border)" }}>
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0" style={{
            background: "linear-gradient(135deg, #6366f1, #818cf8)",
          }}>
            <span style={{ color: "#ffffff", fontFamily: "var(--font-family)", fontSize: 13, lineHeight: 1, fontWeight: 700, letterSpacing: "-0.5px" }}>
              Ar
            </span>
          </div>
          {!isCollapsed && (
            <div className="flex flex-col">
              <span style={{ color: "#f1f5f9", fontFamily: "var(--font-family)", fontSize: 16, fontWeight: 600, lineHeight: 1.2, letterSpacing: "-0.2px" }}>
                AetherRAG
              </span>
              <span style={{ color: "var(--sidebar-text)", fontSize: 11, fontFamily: "var(--font-family)", fontWeight: 400, lineHeight: 1.4 }}>
                Document Intelligence
              </span>
            </div>
          )}
        </div>
        
        {!isCollapsed && (
          <button 
            onClick={() => setIsCollapsed(true)}
            className="flex items-center justify-center p-1 cursor-pointer"
            style={{ color: "var(--sidebar-text)", transition: "color 0.2s ease" }}
            title="Collapse Sidebar"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Navigation Items */}
      <div className="flex-1 py-3 px-2 space-y-1 overflow-y-auto custom-scrollbar">
        {mainNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className="w-full flex items-center gap-3 px-3 py-2.5 cursor-pointer"
              style={{
                backgroundColor: isActive ? "var(--sidebar-item-active)" : "transparent",
                color: isActive ? "var(--sidebar-text-active)" : "var(--sidebar-text)",
                borderRadius: "var(--radius-md)",
                fontFamily: "var(--font-family)",
                fontSize: 14,
                fontWeight: isActive ? 500 : 400,
                lineHeight: 1.4,
                letterSpacing: 0,
                transition: "all 0.2s ease",
                borderLeft: isActive ? "3px solid var(--accent-brand)" : "3px solid transparent",
              }}
              title={item.label}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              {!isCollapsed && (
                <span>{item.label}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Dev Tools + Sidebar Footer */}
      <div style={{ borderTop: "1px solid var(--sidebar-border)" }}>
        {isCollapsed ? (
          <div className="p-2">
            <button
              onClick={() => setIsCollapsed(false)}
              className="w-full flex items-center justify-center py-2.5 cursor-pointer"
              style={{ color: "var(--sidebar-text)", transition: "color 0.2s ease" }}
              title="Expand Sidebar"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        ) : (
          <>
            {/* Dev Tools Toggle */}
            <div className="px-2 py-2">
              <button
                onClick={() => setShowDevTools(!showDevTools)}
                className="w-full flex items-center gap-3 px-3 py-2.5 cursor-pointer"
                style={{
                  color: showDevTools ? "var(--sidebar-text-active)" : "var(--sidebar-text)",
                  fontFamily: "var(--font-family)",
                  fontSize: 13,
                  fontWeight: 400,
                  lineHeight: 1.4,
                  border: `1px solid ${showDevTools ? "rgba(99, 102, 241, 0.3)" : "var(--sidebar-border)"}`,
                  borderRadius: "var(--radius-md)",
                  transition: "all 0.2s ease",
                }}
                title="Developer Tools"
              >
                <Wrench className="h-3.5 w-3.5 shrink-0" />
                <span>Dev Tools</span>
                <ChevronRight className={`h-3 w-3 ml-auto transition-transform ${showDevTools ? "rotate-90" : ""}`} />
              </button>

              {showDevTools && (
                <div className="mt-1 space-y-0.5">
                  <button
                    onClick={() => { setActiveTab("search"); setShowDevTools(false); }}
                    className="w-full flex items-center gap-3 px-3 py-2 cursor-pointer"
                    style={{
                      backgroundColor: activeTab === "search" ? "var(--sidebar-item-active)" : "transparent",
                      color: activeTab === "search" ? "var(--sidebar-text-active)" : "var(--sidebar-text)",
                      fontFamily: "var(--font-family)",
                      fontSize: 13,
                      fontWeight: activeTab === "search" ? 500 : 400,
                      lineHeight: 1.4,
                      borderRadius: "var(--radius-md)",
                      transition: "all 0.2s ease",
                    }}
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>Semantic Search</span>
                  </button>
                  <button
                    onClick={() => { setActiveTab("pipeline"); setShowDevTools(false); }}
                    className="w-full flex items-center gap-3 px-3 py-2 cursor-pointer"
                    style={{
                      backgroundColor: activeTab === "pipeline" ? "var(--sidebar-item-active)" : "transparent",
                      color: activeTab === "pipeline" ? "var(--sidebar-text-active)" : "var(--sidebar-text)",
                      fontFamily: "var(--font-family)",
                      fontSize: 13,
                      fontWeight: activeTab === "pipeline" ? 500 : 400,
                      lineHeight: 1.4,
                      borderRadius: "var(--radius-md)",
                      transition: "all 0.2s ease",
                    }}
                  >
                    <Cpu className="h-3.5 w-3.5 shrink-0" />
                    <span>Pipeline Visualizer</span>
                  </button>
                </div>
              )}
            </div>

            {/* Version footer */}
            <div className="px-3 pb-3">
              <div className="text-center py-1.5" style={{ border: "1px solid var(--sidebar-border)", borderRadius: "var(--radius-md)" }}>
                <span style={{ color: "var(--sidebar-text)", fontSize: 10, fontFamily: "var(--font-family)", fontWeight: 400, lineHeight: 1.3 }}>
                  Backend v1.0.0
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
