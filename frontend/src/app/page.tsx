"use client";

import React, { useState } from "react";
import { Sidebar, ActiveTab } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { ChatPage } from "@/components/pages/ChatPage";
import { DocumentsPage } from "@/components/pages/DocumentsPage";
import { SearchPage } from "@/components/pages/SearchPage";
import { PipelinePage } from "@/components/pages/PipelinePage";
import { PromptsPage } from "@/components/pages/PromptsPage";
import { SettingsPage } from "@/components/pages/SettingsPage";

export default function Home() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("chat");
  const [isCollapsed, setIsCollapsed] = useState(false);

  const getPageTitle = () => {
    switch (activeTab) {
      case "chat":
        return "AI Assistant";
      case "documents":
        return "Document Management";
      case "search":
        return "Semantic Search Sandbox";
      case "pipeline":
        return "RAG Pipeline Tracer";
      case "prompts":
        return "Prompt Template Manager";
      case "settings":
        return "System Settings";
      default:
        return "AetherRAG";
    }
  };

  const renderActivePage = () => {
    switch (activeTab) {
      case "chat":
        return <ChatPage />;
      case "documents":
        return <DocumentsPage />;
      case "search":
        return <SearchPage />;
      case "pipeline":
        return <PipelinePage />;
      case "prompts":
        return <PromptsPage />;
      case "settings":
        return <SettingsPage />;
      default:
        return (
          <div className="flex-1 flex items-center justify-center">
            <span style={{ color: "var(--text-secondary)", fontFamily: "var(--font-family)", fontSize: 12 }}>
              Select a module from the sidebar.
            </span>
          </div>
        );
    }
  };

  return (
    <main className="h-screen w-screen overflow-hidden flex atmos-bg" style={{ backgroundColor: "var(--bg-body)" }}>
      {/* Collapsible Sidebar */}
      <Sidebar 
        activeTab={activeTab} 
        setActiveTab={setActiveTab} 
        isCollapsed={isCollapsed} 
        setIsCollapsed={setIsCollapsed} 
      />

      {/* Main Content Workspace */}
      <div className="flex-1 h-screen flex flex-col overflow-hidden">
        {/* Page Header */}
        <Header title={getPageTitle()} />

        {/* Scrollable Page Canvas */}
        <div className="flex-1 overflow-hidden relative flex flex-col" style={{ backgroundColor: "var(--bg-body)" }}>
          {renderActivePage()}
        </div>
      </div>
    </main>
  );
}
