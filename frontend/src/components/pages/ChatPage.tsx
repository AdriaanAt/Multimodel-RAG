"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import { 
  Send, 
  MessageSquare, 
  Trash2, 
  Settings2, 
  BookOpen, 
  Plus, 
  AlertCircle,
  FileText,
  BarChart3,
  X,
  CheckCircle2,
  Loader2,
  Code,
  Eye,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";

function processCitations(text: string): string {
  return text.replace(
    /\[Source\s+\d+(?:\s*,\s*Source\s+\d+)*\]/g,
    (match) => `<cite class="citation-ref">${match}</cite>`
  );
}

import { api } from "@/lib/api";
import { useWebsocketChat } from "@/hooks/useWebsocketChat";
import { ChatMessage, MessageRole, Citation, ConversationHistory, TableData, ProviderStatusResponse, ProviderType } from "@/types";

const PROVIDER_ICONS: Record<string, string> = {
  groq: "⚡",
  openai: "◆",
  anthropic: "●",
  gemini: "✦",
};

export function ChatPage() {
  const [conversations, setConversations] = useState<ConversationHistory[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // Pipeline Settings
  const [topK, setTopK] = useState(5);
  const [enableReranking, setEnableReranking] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  
  // Input
  const [inputMessage, setInputMessage] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  
  // Selected Citation for details popover/drawer
  const [activeCitation, setActiveCitation] = useState<Citation | null>(null);

  // Markdown source toggle per message
  const [showSource, setShowSource] = useState<Record<number, boolean>>({});

  // Agent/Provider selector state
  const [providers, setProviders] = useState<ProviderStatusResponse[]>([]);
  const [activeProvider, setActiveProvider] = useState("groq");
  const [activeModel, setActiveModel] = useState("");
  const [showAgentSelector, setShowAgentSelector] = useState(false);

  // Inline visualization state
  const [inlineViz, setInlineViz] = useState<{
    messageIndex: number;
    docTitle: string;
    tableData: TableData;
    prompt: string;
    loading: boolean;
    imageBase64: string | null;
    error: string | null;
    generatedCode: string;
  } | null>(null);

  const handleChatVizClick = async (citation: Citation, messageIndex: number) => {
    try {
      const detail = await api.getDocument(citation.document_id);
      if (detail.table_data && detail.table_data.length > 0) {
        setInlineViz({
          messageIndex,
          docTitle: citation.document_title || "Document",
          tableData: detail.table_data[0],
          prompt: "",
          loading: false,
          imageBase64: null,
          error: null,
          generatedCode: "",
        });
      } else {
        toast.error("No table data found for this document");
      }
    } catch (err: unknown) {
      toast.error("Failed to load table data: " + (err instanceof Error ? err.message : String(err)));
    }
  };

  const handleInlineGenerate = async () => {
    if (!inlineViz) return;
    setInlineViz(prev => prev ? { ...prev, loading: true, error: null, imageBase64: null } : null);
    try {
      const response = await api.visualize({
        table_data: inlineViz.tableData,
        user_prompt: inlineViz.prompt || `Visualize the data from ${inlineViz.docTitle}`,
        document_title: inlineViz.docTitle,
      });
      if (response.error) {
        setInlineViz(prev => prev ? { ...prev, loading: false, error: response.error } : null);
        return;
      }
      setInlineViz(prev => prev ? { ...prev, loading: false, imageBase64: response.image_base64, generatedCode: response.code_generated } : null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to generate visualization";
      setInlineViz(prev => prev ? { ...prev, loading: false, error: message } : null);
      toast.error(message);
    }
  };

  // Fetch active conversations list
  const loadConversations = useCallback(async () => {
    try {
      const res = await api.listConversations();
      setConversations(res);
    } catch (err: unknown) {
      console.warn("Failed to load conversations:", err);
    }
  }, []);

  // Fetch messages for active conversation
  const loadConversationHistory = useCallback(async (id: string) => {
    try {
      const history = await api.getConversation(id);
      setMessages(history.messages);
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      toast.error("Failed to load chat history: " + errorMsg);
    }
  }, []);

  // Initialize load conversations on mount
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadConversations();
  }, [loadConversations]);

  // Set initial conversation ID after mount
  useEffect(() => {
    const randId = crypto.randomUUID().substring(0, 8);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActiveConversationId(randId);
  }, []);

  // Load history when switching conversations
  useEffect(() => {
    if (activeConversationId) {
      // Check if conversation exists in our sidebar list
      const exists = conversations.some(c => c.conversation_id === activeConversationId);
      if (exists) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        loadConversationHistory(activeConversationId);
      } else {
        setMessages([]);
      }
    }
  }, [activeConversationId, conversations, loadConversationHistory]);

  // Scroll to bottom helper
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // WebSocket message stream handler callbacks
  const onMessageReceived = (content: string, responseCitations: Citation[]) => {
    // Append full message to locally tracked list
    setMessages(prev => [
      ...prev,
      {
        role: MessageRole.ASSISTANT,
        content: content,
        timestamp: new Date().toISOString(),
        citations: responseCitations,
      }
    ]);
    // Reload sidebar conversation list
    loadConversations();
  };

  const {
    isStreaming,
    streamedResponse,
    citations: streamedCitations,
    statusText,
    error: streamError,
    sendMessage,
  } = useWebsocketChat({
    conversationId: activeConversationId,
    onMessageReceived,
  });

  // Scroll during streaming
  useEffect(() => {
    if (isStreaming) {
      scrollToBottom();
    }
  }, [streamedResponse, isStreaming]);

  // Start a fresh new chat session
  const handleNewChat = () => {
    const newId = crypto.randomUUID().substring(0, 8);
    setActiveConversationId(newId);
    setMessages([]);
    toast.success("Started a new chat session.");
  };

  // Submit query
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim() || isStreaming) return;

    const userQuery = inputMessage.trim();
    setInputMessage("");

    // Optimistically add user message to messages list
    setMessages(prev => [
      ...prev,
      {
        role: MessageRole.USER,
        content: userQuery,
        timestamp: new Date().toISOString(),
        citations: [],
      }
    ]);

    // Send via WebSocket with provider/model
    await sendMessage(userQuery, {
      top_k: topK,
      enable_reranking: enableReranking,
      provider: activeProvider,
      model: activeModel,
    });
  };

  // Delete Conversation session
  const handleDeleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Clear conversation history for this session?")) return;

    try {
      await api.deleteConversation(id);
      toast.success("Conversation cleared.");
      loadConversations();
      if (activeConversationId === id) {
        handleNewChat();
      }
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      toast.error("Failed to delete conversation: " + errorMsg);
    }
  };

  // Load providers and active provider info on mount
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

  const handleSetActiveProvider = async (provider: string) => {
    try {
      const p = providers.find(p => p.provider === provider);
      await api.setActiveProvider({ provider: provider as ProviderType, model: p?.model || "" });
      setActiveProvider(provider);
      setActiveModel(p?.model || "");
      setShowAgentSelector(false);
      toast.success(`Switched to ${provider}`);
      await loadProviders();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error("Failed to switch provider: " + msg);
    }
  };

  // Active provider label
  const activeProviderLabel = providers.find(p => p.provider === activeProvider)?.label || "Groq";

  // Only show providers that have an API key set (groq always has one from env)
  const activatedProviders = providers.filter(p => p.has_key);

  return (
    <div className="flex-1 flex overflow-hidden h-full" style={{ backgroundColor: "var(--bg-body)" }}>
      {/* 1. Left Sidebar: conversation history list */}
      <div
        className="w-64 flex flex-col h-full"
        style={{
          backgroundColor: "var(--surface-warm)",
          borderRight: "1px solid var(--border-color)",
        }}
      >
        <div
          className="p-3"
          style={{ borderBottom: "1px solid var(--border-color)" }}
        >
          <button
            onClick={handleNewChat}
            className="w-full"
            style={{
              backgroundColor: "var(--btn-primary-bg)",
              color: "var(--bg-surface)",
              fontFamily: "var(--font-family)",
              fontSize: 14,
              fontWeight: 500,
              lineHeight: 1,
              letterSpacing: 0,
              border: "none",
              borderRadius: "var(--radius-pill)",
              padding: "10px 20px",
              height: 40,
              cursor: "pointer",
            }}
          >
            <Plus className="h-3.5 w-3.5 inline mr-1.5" style={{ verticalAlign: "middle" }} />
            New Chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {conversations.length === 0 ? (
            <div className="text-center py-10" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-family)", fontSize: 14, fontWeight: 400, lineHeight: 1.5 }}>
              No previous chats.
            </div>
          ) : (
            conversations.map((c) => (
              <div
                key={c.conversation_id}
                onClick={() => setActiveConversationId(c.conversation_id)}
                className="flex items-center justify-between px-3 py-3 cursor-pointer"
                style={{
                  backgroundColor: activeConversationId === c.conversation_id ? "var(--bg-surface)" : "transparent",
                  color: activeConversationId === c.conversation_id ? "var(--text-primary)" : "var(--text-secondary)",
                  borderBottom: "1px solid var(--border-color)",
                  fontFamily: "var(--font-family)",
                  fontSize: 13,
                  fontWeight: activeConversationId === c.conversation_id ? 500 : 400,
                  lineHeight: 1.5,
                  letterSpacing: 0,
                  borderLeft: activeConversationId === c.conversation_id ? "3px solid var(--btn-primary-bg)" : "3px solid transparent",
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate leading-tight">
                    Session {c.conversation_id}
                  </span>
                </div>
                <button
                  onClick={(e) => handleDeleteConversation(c.conversation_id, e)}
                  className="p-1 cursor-pointer"
                  style={{ color: "var(--text-secondary)", opacity: 0 }}
                  title="Delete Session"
                  onMouseEnter={(e) => (e.currentTarget.style.opacity = "1")}
                  onMouseLeave={(e) => (e.currentTarget.style.opacity = "0")}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 2. Main Chat Panel */}
      <div className="flex-1 flex flex-col h-full overflow-hidden" style={{ backgroundColor: "var(--bg-surface)" }}>
        
        {/* Agent selector bar — editorial dark band */}
        <div
          className="flex items-center justify-between shrink-0 select-none"
          style={{
            backgroundColor: "var(--bg-carbon)",
            padding: "6px 16px",
            borderBottom: "1px solid var(--border-strong)",
            minHeight: 36,
          }}
        >
          <div className="flex items-center gap-2">
            <span
              style={{
                fontFamily: "var(--font-family)",
                fontSize: 13,
                fontWeight: 400,
                lineHeight: 1.4,
                letterSpacing: 0,
                color: "rgba(255,255,255,0.7)",
              }}
            >
              Agent:
            </span>
            <div className="relative">
              <button
                onClick={() => setShowAgentSelector(!showAgentSelector)}
                className="flex items-center gap-1.5 px-3 py-1 cursor-pointer"
                style={{
                  backgroundColor: showAgentSelector ? "var(--btn-primary-bg)" : "transparent",
                  color: "#ffffff",
                  fontFamily: "var(--font-family)",
                  fontSize: 13,
                  fontWeight: 500,
                  lineHeight: 1.4,
                  letterSpacing: 0,
                  border: showAgentSelector ? "1px solid var(--btn-primary-bg)" : "1px solid rgba(255,255,255,0.2)",
                  borderRadius: "var(--radius-pill)",
                }}
              >
                <span>{PROVIDER_ICONS[activeProvider] || "⚡"}</span>
                <span>{activeProviderLabel}</span>
                <span style={{ fontSize: 9, marginLeft: 4 }}>▼</span>
              </button>
              
              {showAgentSelector && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowAgentSelector(false)} />
                  <div
                    className="absolute top-full left-0 mt-1 z-20"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      border: "1px solid var(--border-strong)",
                      borderRadius: "var(--radius-lg)",
                      minWidth: 180,
                      boxShadow: "0 8px 32px rgba(0,0,0,0.08)",
                      overflow: "hidden",
                    }}
                  >
                    {activatedProviders.length === 0 ? (
                      <div className="px-3 py-2" style={{ fontFamily: "var(--font-family)", fontSize: 13, lineHeight: 1.5, color: "var(--text-secondary)" }}>
                        No providers configured
                      </div>
                    ) : (
                      activatedProviders.map((p) => (
                        <button
                          key={p.provider}
                          onClick={() => handleSetActiveProvider(p.provider)}
                          className="w-full flex items-center gap-2 px-3 py-2.5 text-left cursor-pointer"
                          style={{
                            fontFamily: "var(--font-family)",
                            fontSize: 13,
                            fontWeight: p.provider === activeProvider ? 500 : 400,
                            lineHeight: 1.5,
                            letterSpacing: 0,
                            color: p.provider === activeProvider ? "var(--bg-surface)" : "var(--text-primary)",
                            backgroundColor: p.provider === activeProvider ? "var(--btn-primary-bg)" : "transparent",
                            borderBottom: "1px solid var(--bg-muted)",
                          }}
                        >
                          <span>{PROVIDER_ICONS[p.provider] || "?"}</span>
                          <span className="flex-1">{p.label}</span>
                          {p.provider === activeProvider && (
                            <CheckCircle2 className="h-3 w-3" style={{ color: "var(--accent-green)" }} />
                          )}
                        </button>
                      ))
                    )}
                    <div style={{ padding: "8px 12px" }}>
                      <span style={{ fontFamily: "var(--font-family)", fontSize: 12, lineHeight: 1.4, color: "var(--text-secondary)" }}>
                        Model: {activeModel || "default"}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              style={{
                fontFamily: "var(--font-family)",
                fontSize: 12,
                fontWeight: 400,
                lineHeight: 1.4,
                letterSpacing: 0,
                color: "rgba(255,255,255,0.7)",
              }}
            >
              Model: <span style={{ color: "#ffffff" }}>{activeModel || "default"}</span>
            </span>
          </div>
        </div>
        
        {/* Messages view area */}
        <div className="flex-1 overflow-y-auto p-6 custom-scrollbar" style={{ backgroundColor: "var(--bg-body)" }}>
          {messages.length === 0 && !isStreaming ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-10 select-none">
              <div
                className="h-16 w-16 flex items-center justify-center mb-4 gradient-orb orb-mint"
                style={{
                  backgroundColor: "var(--bg-panel)",
                  borderRadius: 24,
                }}
              >
                <BookOpen className="h-8 w-8" style={{ color: "var(--accent-brand)" }} />
              </div>
              <h3
                style={{
                  fontFamily: "var(--font-family)",
                  fontSize: 24,
                  fontWeight: 600,
                  lineHeight: 1.2,
                  letterSpacing: "-0.3px",
                  color: "var(--text-primary)",
                  marginBottom: 8,
                }}
              >
                RAG Document Assistant
              </h3>
              <p style={{ fontFamily: "var(--font-family)", fontSize: 14, fontWeight: 400, lineHeight: 1.6, color: "var(--text-secondary)", maxWidth: 340 }}>
                Ask queries across your knowledge base. The assistant retrieves relevant snippets and synthesizes an answer with verifiable citations.
              </p>
            </div>
          ) : (
            <div className="space-y-5" style={{ maxWidth: 800, margin: "0 auto" }}>
              {messages.map((msg, index) => {
                const isUser = msg.role === MessageRole.USER;
                
                return (
                  <div
                    key={index}
                    className="flex flex-col"
                    style={{ alignItems: isUser ? "flex-end" : "flex-start" }}
                  >
                    <div
                      style={{
                        maxWidth: "85%",
                        backgroundColor: isUser ? "var(--msg-user-bg)" : "var(--bg-surface)",
                        color: isUser ? "var(--bg-surface)" : "var(--text-primary)",
                        border: isUser ? "none" : "1px solid var(--border-color)",
                        borderRadius: isUser ? "20px 20px 4px 20px" : "20px 20px 20px 4px",
                        padding: "14px 18px",
                        boxShadow: isUser ? "none" : "0 4px 16px rgba(0,0,0,0.04)",
                      }}
                    >
                      {/* Message Text Content */}
                      {!isUser && showSource[index] ? (
                        <pre
                          style={{
                            fontFamily: "monospace",
                            fontSize: 12,
                            lineHeight: 1.4,
                            whiteSpace: "pre-wrap",
                            overflow: "auto",
                            maxHeight: 384,
                            padding: 12,
                            backgroundColor: "var(--bg-platinum)",
                            border: "1px solid var(--border-color)",
                            borderRadius: "var(--radius-md)",
                          }}
                        >
                          {msg.content}
                        </pre>
                      ) : (
                        <div className={`prose prose-sm leading-normal text-xs md:text-sm font-medium ${isUser ? "prose-invert" : "dark:prose-invert"} prose-p:leading-relaxed markdown-view`}>
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm, remarkMath]}
                            rehypePlugins={[rehypeKatex, rehypeRaw]}
                          >
                            {isUser ? msg.content : processCitations(msg.content)}
                          </ReactMarkdown>
                        </div>
                      )}

                      {/* Markdown view toggle (non-user messages) */}
                      {!isUser && (
                        <div className="source-toggle-group flex justify-end mt-2">
                          <button
                            onClick={() => setShowSource(prev => ({ ...prev, [index]: !prev[index] }))}
                            className="source-toggle-btn flex items-center gap-1 px-2 py-1 cursor-pointer"
                            style={{
                              fontFamily: "var(--font-family)",
                              fontSize: 10,
                              fontWeight: "var(--font-weight-bold)",
                              lineHeight: 1.3,
                              letterSpacing: "var(--letter-spacing)",
                              textTransform: "var(--text-transform)",
                              color: "var(--text-secondary)",
                              border: "1px solid transparent",
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--border-color)"; e.currentTarget.style.backgroundColor = "var(--bg-platinum)"; }}
                            onMouseLeave={(e) => { e.currentTarget.style.borderColor = "transparent"; e.currentTarget.style.backgroundColor = "transparent"; }}
                            title={showSource[index] ? "Show rendered view" : "Show markdown source"}
                          >
                            {showSource[index] ? <Eye className="h-3 w-3" /> : <Code className="h-3 w-3" />}
                            {showSource[index] ? "Rendered" : "Source"}
                          </button>
                        </div>
                      )}

                      {/* Message Citations footer (if any) */}
                      {!isUser && msg.citations.length > 0 && (
                        <div className="mt-3 pt-2.5" style={{ borderTop: "1px solid var(--border-color)" }}>
                          <span
                            style={{
                              fontFamily: "var(--font-family)",
                              fontSize: 10,
                              fontWeight: "var(--font-weight-bold)",
                              lineHeight: 1.3,
                              letterSpacing: "var(--letter-spacing)",
                              textTransform: "var(--text-transform)",
                              color: "var(--text-secondary)",
                              display: "block",
                              marginBottom: 6,
                            }}
                          >
                            Sources cited:
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {msg.citations.map((cit, cIndex) => (
                              <button
                                key={cIndex}
                                onClick={() => setActiveCitation(cit)}
                                className="flex items-center gap-1.5 px-2 py-1 cursor-pointer"
                                style={{
                                  backgroundColor: "var(--bg-platinum)",
                                  border: "1px solid var(--border-color)",
                                  fontFamily: "var(--font-family)",
                                  fontSize: "var(--font-size-sm)",
                                  fontWeight: "var(--font-weight-bold)",
                                  lineHeight: "var(--line-height-sm)",
                                  letterSpacing: "var(--letter-spacing)",
                                  textTransform: "var(--text-transform)",
                                  color: "var(--text-secondary)",
                                }}
                              >
                                <FileText className="h-3 w-3" style={{ color: "var(--accent-brand)" }} />
                                <span className="truncate" style={{ maxWidth: 140 }}>
                                  [{cIndex + 1}] {cit.document_title || "Document"}
                                </span>
                              </button>
                            ))}
                          </div>
                          {msg.citations.some((c: Citation) => c.has_table_data) && (
                            <button
                              onClick={() => {
                                const first = msg.citations.find((c: Citation) => c.has_table_data);
                                if (first) handleChatVizClick(first, index);
                              }}
                              disabled={inlineViz?.messageIndex === index && inlineViz?.loading}
                              className="mt-1.5 flex items-center gap-1.5 px-3 py-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed btn-amber"
                              style={{ height: "auto" }}
                            >
                              <BarChart3 className="h-3 w-3" />
                              Visualize Data
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Inline Visualization */}
                    {inlineViz && inlineViz.messageIndex === index && (
                      <div
                        className="mt-2"
                        style={{
                          width: "85%",
                          backgroundColor: "var(--bg-surface)",
                          border: "1px solid var(--border-color)",
                          padding: 12,
                          borderRadius: "var(--radius-md)",
                          boxShadow: "var(--shadow-button)",
                        }}
                      >
                        {/* Table Preview */}
                        <div className="overflow-x-auto" style={{ border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)" }}>
                          <table className="w-full" style={{ fontFamily: "var(--font-family)", fontSize: "var(--font-size-sm)", lineHeight: "var(--line-height-sm)", borderCollapse: "collapse" }}>
                            <thead>
                              <tr style={{ backgroundColor: "var(--bg-platinum)" }}>
                                {inlineViz.tableData.headers.map((h: string, ci: number) => (
                                  <th key={ci} className="px-2 py-1.5 text-left" style={{ fontWeight: "var(--font-weight-bold)", whiteSpace: "nowrap", borderBottom: "1px solid var(--border-color)" }}>{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {inlineViz.tableData.rows.slice(0, 5).map((row: string[], ri: number) => (
                                <tr key={ri} style={{ borderBottom: "1px solid var(--border-color)" }}>
                                  {inlineViz.tableData.headers.map((_: string, ci: number) => (
                                    <td key={ci} className="px-2 py-1" style={{ whiteSpace: "nowrap" }}>{row[ci] || ""}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Prompt + Generate */}
                        <div className="flex gap-2 mt-2">
                          <input
                            type="text"
                            value={inlineViz.prompt}
                            onChange={(e) => setInlineViz(prev => prev ? { ...prev, prompt: e.target.value } : null)}
                            placeholder='e.g. "bar chart of sales by region"'
                            style={{
                              flex: 1,
                              backgroundColor: "var(--bg-surface)",
                              color: "var(--text-primary)",
                              border: "1px solid var(--border-color)",
                              borderRadius: "var(--radius-md)",
                              padding: "6px 10px",
                              fontFamily: "var(--font-family)",
                              fontSize: 12,
                              lineHeight: 1.4,
                              outline: "none",
                            }}
                            onKeyDown={(e) => { if (e.key === "Enter" && !inlineViz.loading) handleInlineGenerate(); }}
                          />
                          <button
                            onClick={handleInlineGenerate}
                            disabled={inlineViz.loading}
                            className="flex items-center gap-1 px-2.5 py-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            style={{
                              backgroundColor: "var(--accent-amber)",
                              color: "var(--text-on-primary)",
                              fontFamily: "var(--font-family)",
                              fontSize: "var(--font-size-sm)",
                              fontWeight: "var(--font-weight-bold)",
                              lineHeight: "var(--line-height-sm)",
                              letterSpacing: "var(--letter-spacing)",
                              textTransform: "var(--text-transform)",
                              border: "none",
                            }}
                          >
                            {inlineViz.loading ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <BarChart3 className="h-3 w-3" />
                            )}
                            {inlineViz.loading ? "Generating..." : "Generate"}
                          </button>
                          <button
                            onClick={() => setInlineViz(null)}
                            className="px-2 py-1.5 cursor-pointer"
                            style={{
                              backgroundColor: "var(--bg-platinum)",
                              color: "var(--text-secondary)",
                              border: "1px solid var(--border-color)",
                              fontFamily: "var(--font-family)",
                              fontSize: "var(--font-size-sm)",
                              fontWeight: "var(--font-weight-bold)",
                              lineHeight: "var(--line-height-sm)",
                              letterSpacing: "var(--letter-spacing)",
                              textTransform: "var(--text-transform)",
                            }}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>

                        {/* Loading */}
                        {inlineViz.loading && (
                          <div className="flex items-center justify-center py-4" style={{ color: "var(--text-secondary)" }}>
                            <Loader2 className="h-4 w-4 animate-spin mr-2" style={{ color: "var(--accent-amber)" }} />
                            <span style={{ fontFamily: "var(--font-family)", fontSize: "var(--font-size-sm)", fontWeight: "var(--font-weight-bold)", lineHeight: "var(--line-height-sm)", letterSpacing: "var(--letter-spacing)", textTransform: "var(--text-transform)" }}>
                              Generating chart...
                            </span>
                          </div>
                        )}

                        {/* Error */}
                        {inlineViz.error && !inlineViz.loading && (
                          <div className="flex items-start gap-2 p-2 mt-2" style={{ backgroundColor: "var(--bg-platinum)", border: "1px solid var(--accent-red)", borderRadius: "var(--radius-md)" }}>
                            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: "var(--accent-brand)" }} />
                            <div>
                              <p style={{ fontFamily: "var(--font-family)", fontSize: "var(--font-size-sm)", fontWeight: "var(--font-weight-bold)", lineHeight: "var(--line-height-sm)", color: "var(--accent-brand)" }}>Error</p>
                              <p style={{ fontFamily: "var(--font-family)", fontSize: 12, lineHeight: 1.4, color: "var(--text-secondary)" }}>{inlineViz.error}</p>
                            </div>
                          </div>
                        )}

                        {/* Result Image */}
                        {inlineViz.imageBase64 && !inlineViz.loading && (
                          <div className="space-y-2 mt-2">
                            <div style={{ border: "1px solid var(--border-color)", overflow: "hidden", backgroundColor: "var(--bg-surface)", borderRadius: "var(--radius-md)" }}>
                              <img
                                src={`data:image/png;base64,${inlineViz.imageBase64}`}
                                alt="Generated visualization"
                                className="w-full h-auto"
                              />
                            </div>
                            <button
                              onClick={() => setInlineViz(null)}
                              className="cursor-pointer"
                              style={{
                                fontFamily: "var(--font-family)",
                                fontSize: 10,
                                fontWeight: "var(--font-weight-bold)",
                                lineHeight: 1.3,
                                color: "var(--text-secondary)",
                                textDecoration: "underline",
                              }}
                            >
                              Close visualization
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Streaming placeholder bubble */}
              {isStreaming && (streamedResponse || statusText) && (
                <div className="flex justify-start">
                  <div
                    style={{
                      maxWidth: "85%",
                      backgroundColor: "var(--bg-surface)",
                      border: "1px solid var(--border-color)",
                      padding: 14,
                      boxShadow: "var(--shadow-button)",
                    }}
                  >
                    {/* Live streaming text */}
                    {streamedResponse ? (
                      <div className="prose prose-sm leading-normal text-xs md:text-sm font-medium dark:prose-invert prose-p:leading-relaxed markdown-view">
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm, remarkMath]}
                          rehypePlugins={[rehypeKatex, rehypeRaw]}
                        >
                          {processCitations(streamedResponse)}
                        </ReactMarkdown>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 py-1 select-none">
                        <div
                          className="h-3.5 w-3.5"
                          style={{
                            border: "2px solid var(--accent-amber)",
                            borderTopColor: "transparent",
                            borderRadius: "50%",
                            animation: "spin 0.6s linear infinite",
                          }}
                        />
                        <span style={{ fontFamily: "var(--font-family)", fontSize: "var(--font-size-sm)", fontWeight: "var(--font-weight-bold)", lineHeight: "var(--line-height-sm)", letterSpacing: "var(--letter-spacing)", textTransform: "var(--text-transform)", color: "var(--text-secondary)" }}>
                          {statusText || "Retrieving..."}
                        </span>
                      </div>
                    )}
                    
                    {/* Streaming Citations placeholder */}
                    {streamedCitations.length > 0 && (
                      <div className="mt-3 pt-2.5" style={{ borderTop: "1px solid var(--border-color)" }}>
                        <span
                          style={{
                            fontFamily: "var(--font-family)",
                            fontSize: 10,
                            fontWeight: "var(--font-weight-bold)",
                            lineHeight: 1.3,
                            letterSpacing: "var(--letter-spacing)",
                            textTransform: "var(--text-transform)",
                            color: "var(--text-secondary)",
                            display: "block",
                            marginBottom: 6,
                          }}
                        >
                          Sources cited:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {streamedCitations.map((cit, cIndex) => (
                            <button
                              key={cIndex}
                              onClick={() => setActiveCitation(cit)}
                              className="flex items-center gap-1.5 px-2 py-1 cursor-pointer"
                              style={{
                                backgroundColor: "var(--bg-platinum)",
                                border: "1px solid var(--border-color)",
                                fontFamily: "var(--font-family)",
                                fontSize: "var(--font-size-sm)",
                                fontWeight: "var(--font-weight-bold)",
                                lineHeight: "var(--line-height-sm)",
                                letterSpacing: "var(--letter-spacing)",
                                textTransform: "var(--text-transform)",
                                color: "var(--text-secondary)",
                              }}
                            >
                              <FileText className="h-3 w-3" style={{ color: "var(--accent-brand)" }} />
                              <span className="truncate" style={{ maxWidth: 140 }}>
                                [{cIndex + 1}] {cit.document_title || "Document"}
                              </span>
                            </button>
                          ))}
                        </div>
                        {streamedCitations.some((c: Citation) => c.has_table_data) && (
                          <button
                            onClick={() => {
                              const first = streamedCitations.find((c: Citation) => c.has_table_data);
                              if (first) handleChatVizClick(first, messages.length);
                            }}
                            disabled={inlineViz?.messageIndex === messages.length && inlineViz?.loading}
                            className="mt-1.5 flex items-center gap-1.5 px-3 py-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed btn-amber"
                            style={{ height: "auto" }}
                          >
                            <BarChart3 className="h-3 w-3" />
                            Visualize Data
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Streaming error alert banner */}
              {streamError && (
                <div
                  className="flex items-start gap-2 p-3"
                  style={{
                    backgroundColor: "var(--bg-platinum)",
                    border: "1px solid var(--accent-red)",
                    maxWidth: 800,
                    margin: "0 auto",
                  }}
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: "var(--accent-brand)" }} />
                  <div>
                    <span style={{ fontFamily: "var(--font-family)", fontSize: "var(--font-size-sm)", fontWeight: "var(--font-weight-bold)", lineHeight: "var(--line-height-sm)", letterSpacing: "var(--letter-spacing)", textTransform: "var(--text-transform)", color: "var(--accent-brand)" }}>
                      Pipeline Execution Interrupted
                    </span>
                    <p style={{ fontFamily: "var(--font-family)", fontSize: 12, lineHeight: 1.4, color: "var(--text-secondary)", marginTop: 4 }}>{streamError}</p>
                  </div>
                </div>
              )}

              {/* Status display when no streaming text but status is active */}
              {isStreaming && !streamedResponse && statusText && (
                <div className="flex items-center justify-center gap-2 select-none">
                  <div
                    className="h-3 w-3"
                    style={{
                      border: "2px solid var(--accent-amber)",
                      borderTopColor: "transparent",
                      borderRadius: "50%",
                      animation: "spin 0.6s linear infinite",
                    }}
                  />
                  <span style={{ fontFamily: "var(--font-family)", fontSize: "var(--font-size-sm)", fontWeight: "var(--font-weight-bold)", lineHeight: "var(--line-height-sm)", letterSpacing: "var(--letter-spacing)", textTransform: "var(--text-transform)", color: "var(--text-secondary)" }}>
                    {statusText}
                  </span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Input form panel */}
        <div
          className="px-6 py-4"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderTop: "1px solid var(--border-color)",
          }}
        >
          <div className="flex flex-col gap-2" style={{ maxWidth: 800, margin: "0 auto" }}>
            
            {/* Toggleable pipeline parameters */}
            {showSettings && (
              <div
                className="flex items-center gap-4 p-3"
                style={{
                  backgroundColor: "var(--bg-panel)",
                  border: "1px solid var(--border-color)",
                  borderRadius: "var(--radius-lg)",
                }}
              >
                {/* Reranker Option */}
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={enableReranking}
                    onChange={(e) => setEnableReranking(e.target.checked)}
                    className="h-4 w-4 cursor-pointer"
                    style={{ accentColor: "var(--btn-primary-bg)" }}
                  />
                  <span
                    style={{
                      fontFamily: "var(--font-family)",
                      fontSize: 14,
                      fontWeight: 400,
                      lineHeight: 1.5,
                      letterSpacing: 0,
                      color: "var(--text-primary)",
                    }}
                  >
                    Enable Keyword Reranking
                  </span>
                </label>

                {/* Skill library indicator */}
                <div className="flex items-center gap-2 select-none">
                  <Sparkles className="h-3.5 w-3.5" style={{ color: "var(--accent-green)" }} />
                  <span
                    style={{
                      fontFamily: "var(--font-family)",
                      fontSize: 14,
                      fontWeight: 400,
                      lineHeight: 1.5,
                      letterSpacing: 0,
                      color: "var(--text-secondary)",
                    }}
                  >
                    Skill Library Active
                  </span>
                </div>
              </div>
            )}

            {/* Input field */}
            <form onSubmit={handleSubmit} className="flex gap-2">
              {/* Settings toggle btn */}
              <button
                type="button"
                onClick={() => setShowSettings(!showSettings)}
                className="cursor-pointer"
                style={{
                  padding: "10px",
                  backgroundColor: showSettings ? "var(--btn-primary-bg)" : "var(--bg-surface)",
                  color: showSettings ? "var(--bg-surface)" : "var(--text-secondary)",
                  border: "1px solid var(--border-strong)",
                  borderRadius: "var(--radius-pill)",
                  lineHeight: 1,
                  height: 44,
                  width: 44,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
                title="RAG pipeline parameters"
              >
                <Settings2 className="h-4 w-4" />
              </button>

              <input
                type="text"
                placeholder={`Ask via ${activeProviderLabel} (${activeModel || "default model"})...`}
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                disabled={isStreaming}
                style={{
                  flex: 1,
                  backgroundColor: "var(--bg-panel)",
                  color: "var(--text-primary)",
                  border: "1px solid var(--border-strong)",
                  borderRadius: "var(--radius-pill)",
                  padding: "12px 18px",
                  fontFamily: "var(--font-family)",
                  fontSize: 15,
                  lineHeight: 1.5,
                  outline: "none",
                  letterSpacing: "0.15px",
                  height: 44,
                }}
              />

              <button
                type="submit"
                disabled={!inputMessage.trim() || isStreaming}
                className="flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: "var(--btn-primary-bg)",
                  color: "var(--bg-surface)",
                  border: "none",
                  borderRadius: "var(--radius-pill)",
                  padding: "10px 16px",
                  height: 44,
                  lineHeight: 1,
                }}
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* 3. Citation Details modal drawer */}
      {activeCitation && (
        <div
          className="fixed inset-0 flex items-center justify-center p-4 z-50"
          style={{ backgroundColor: "rgba(33, 36, 46, 0.6)" }}
        >
          <div
            className="w-full max-w-xl max-h-[80vh] flex flex-col overflow-hidden"
            style={{
              backgroundColor: "var(--bg-surface)",
              border: "1px solid var(--border-strong)",
              boxShadow: "4px 4px 0 rgba(0,0,0,0.15)",
            }}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between p-4"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderBottom: "1px solid var(--border-strong)",
                
              }}
            >
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4" style={{ color: "var(--accent-brand)" }} />
                <span
                  style={{
                    fontFamily: "var(--font-family)",
                    fontSize: "var(--font-size-sm)",
                    fontWeight: "var(--font-weight-bold)",
                    lineHeight: "var(--line-height-sm)",
                    
                    
                    color: "var(--text-primary)",
                  }}
                >
                  Source Document Segment
                </span>
              </div>
              <button
                onClick={() => setActiveCitation(null)}
                className="p-1 cursor-pointer"
                style={{ color: "var(--text-primary)" }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Content info */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
              <div
                className="grid grid-cols-2 gap-2 p-3"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  border: "1px solid var(--border-color)",
                  
                }}
              >
                <div className="flex flex-col gap-0.5">
                  <span style={{ fontFamily: "var(--font-family)", fontSize: 10, fontWeight: "var(--font-weight-bold)", lineHeight: 1.3,   color: "var(--text-primary)" }}>
                    Document title
                  </span>
                  <span style={{ fontFamily: "var(--font-family)", fontSize: 12, fontWeight: "var(--font-weight-bold)", lineHeight: 1.4, color: "var(--text-primary)" }}>
                    {activeCitation.document_title || "Untitled"}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span style={{ fontFamily: "var(--font-family)", fontSize: 10, fontWeight: "var(--font-weight-bold)", lineHeight: 1.3,   color: "var(--text-primary)" }}>
                    Relevance Score
                  </span>
                  <span style={{ fontFamily: "var(--font-family)", fontSize: 12, fontWeight: "var(--font-weight-bold)", lineHeight: 1.4, color: "var(--accent-brand)" }}>
                    {(activeCitation.score * 100).toFixed(1)}% match
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span style={{ fontFamily: "var(--font-family)", fontSize: 10, fontWeight: "var(--font-weight-bold)", lineHeight: 1.3,   color: "var(--text-primary)" }}>
                    Section Heading
                  </span>
                  <span style={{ fontFamily: "var(--font-family)", fontSize: 12, fontWeight: "var(--font-weight-bold)", lineHeight: 1.4, color: "var(--text-primary)" }}>
                    {activeCitation.section_heading || "Main Content"}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span style={{ fontFamily: "var(--font-family)", fontSize: 10, fontWeight: "var(--font-weight-bold)", lineHeight: 1.3,   color: "var(--text-primary)" }}>
                    Chunk Index
                  </span>
                  <span style={{ fontFamily: "var(--font-family)", fontSize: 12, fontWeight: "var(--font-weight-bold)", lineHeight: 1.4, color: "var(--text-primary)" }}>
                    Segment #{activeCitation.chunk_index + 1}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span style={{ fontFamily: "var(--font-family)", fontSize: 10, fontWeight: "var(--font-weight-bold)", lineHeight: 1.3,   color: "var(--text-primary)" }}>
                  Excerpt Snippet:
                </span>
                <div
                  className="p-3"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    border: "1px solid var(--border-color)",
                    fontFamily: "var(--font-family)",
                    fontSize: 12,
                    fontWeight: 400,
                    lineHeight: 1.4,
                    color: "var(--text-primary)",
                    whiteSpace: "pre-wrap",
                    
                  }}
                >
                  {activeCitation.chunk_text}
                </div>
              </div>
            </div>
            
            {/* Footer */}
            <div
              className="flex justify-end p-3"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderTop: "1px solid var(--border-strong)",
                
              }}
            >
              <button
                onClick={() => setActiveCitation(null)}
                className="cursor-pointer"
                style={{
                  backgroundColor: "var(--bg-carbon)",
                  color: "var(--text-on-primary)",
                  fontFamily: "var(--font-family)",
                  fontSize: "var(--font-size-sm)",
                  fontWeight: "var(--font-weight-bold)",
                  lineHeight: "var(--line-height-sm)",
                  
                  
                  padding: "10px 16px",
                  border: "none",
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
