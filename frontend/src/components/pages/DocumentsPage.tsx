"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { 
  Upload, 
  Globe, 
  Trash2, 
  Clock, 
  Layers, 
  File, 
  AlertCircle, 
  ChevronRight,
  BarChart3,
  Database
} from "lucide-react";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { api } from "@/lib/api";
import { Document, DocumentStatus, DocumentFormat, ChunkResponse, TableData } from "@/types";
import { VisualizeModal } from "@/components/visualization/VisualizeModal";

export function DocumentsPage() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [urlInput, setUrlInput] = useState("");
  const [isUrlSubmitting, setIsUrlSubmitting] = useState(false);
  
  // Details pane state
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<Document | null>(null);
  const [docChunks, setDocChunks] = useState<ChunkResponse[]>([]);
  const [metadataMarkdown, setMetadataMarkdown] = useState("");
  const [activeDetailsTab, setActiveDetailsTab] = useState<"chunks" | "metadata">("chunks");
  const [isDetailsLoading, setIsDetailsLoading] = useState(false);

  // Visualization modal state
  const [vizDoc, setVizDoc] = useState<Document | null>(null);
  const [vizTableData, setVizTableData] = useState<TableData | null>(null);
  const [vizLoading, setVizLoading] = useState(false);

  // Hover state for interactive buttons
  const [hoveredVizDocId, setHoveredVizDocId] = useState<string | null>(null);
  const [hoveredDeleteDocId, setHoveredDeleteDocId] = useState<string | null>(null);

  const handleVizClick = async (doc: Document) => {
    if (!doc.has_tabular_data) return;
    setVizLoading(true);
    setVizDoc(doc);
    try {
      const detail = await api.getDocument(doc.id);
      if (detail.table_data && detail.table_data.length > 0) {
        setVizTableData(detail.table_data[0]);
      } else {
        toast.error("No table data found for this document");
        setVizDoc(null);
      }
    } catch (err: unknown) {
      toast.error("Failed to load table data: " + (err instanceof Error ? err.message : String(err)));
      setVizDoc(null);
    } finally {
      setVizLoading(false);
    }
  };

  // Load documents list
  const fetchDocuments = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.listDocuments();
      setDocuments(res.documents);
    } catch (err: unknown) {
      toast.error("Failed to load documents: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchDocuments();
    
    // Poll documents list every 5 seconds to track ingestion progress
    const interval = setInterval(() => {
      fetchDocuments(true);
    }, 5000);
    return () => clearInterval(interval);
  }, [fetchDocuments]);

  // Load single document details (chunks, metadata markdown)
  const fetchDocDetails = async (id: string) => {
    setIsDetailsLoading(true);
    try {
      const res = await api.getDocument(id);
      setSelectedDoc(res.document);
      setDocChunks(res.chunks);
      setMetadataMarkdown(res.metadata_markdown);
    } catch (err: unknown) {
      toast.error("Failed to load document details: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setIsDetailsLoading(false);
    }
  };

  useEffect(() => {
    if (selectedDocId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fetchDocDetails(selectedDocId);
    } else {
      setSelectedDoc(null);
      setDocChunks([]);
      setMetadataMarkdown("");
    }
  }, [selectedDocId]);

  // File Upload handler
  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    if (acceptedFiles.length === 0) return;
    
    const file = acceptedFiles[0];
    const toastId = toast.loading(`Uploading ${file.name}...`);
    
    try {
      await api.uploadFile(file);
      toast.success(`${file.name} uploaded successfully. Ingestion pipeline started.`, { id: toastId });
      fetchDocuments(true);
    } catch (err: unknown) {
      toast.error(`Upload failed: ${err instanceof Error ? err.message : String(err)}`, { id: toastId });
    }
  }, [fetchDocuments]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    maxFiles: 1,
    accept: {
      "application/pdf": [".pdf"],
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
      "text/markdown": [".md"],
      "text/plain": [".txt"],
      "text/csv": [".csv"],
      "text/html": [".html", ".htm"]
    }
  });

  // URL Scraper upload
  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;

    setIsUrlSubmitting(true);
    const toastId = toast.loading(`Registering URL: ${urlInput}...`);
    try {
      await api.uploadUrl(urlInput);
      toast.success("URL registered. Ingestion pipeline started.", { id: toastId });
      setUrlInput("");
      fetchDocuments(true);
    } catch (err: unknown) {
      toast.error(`URL submit failed: ${err instanceof Error ? err.message : String(err)}`, { id: toastId });
    } finally {
      setIsUrlSubmitting(false);
    }
  };

  // Delete Document handler
  const handleDeleteDoc = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation(); // Avoid selecting the document
    if (!confirm("Are you sure you want to delete this document? All chunk vectors will be removed from Qdrant.")) return;

    const toastId = toast.loading("Deleting document...");
    try {
      await api.deleteDocument(id);
      toast.success("Document deleted successfully.", { id: toastId });
      if (selectedDocId === id) {
        setSelectedDocId(null);
      }
      fetchDocuments(true);
    } catch (err: unknown) {
      toast.error(`Delete failed: ${err instanceof Error ? err.message : String(err)}`, { id: toastId });
    }
  };

  // Status badge styles mapping
  const getStatusBadge = (status: DocumentStatus) => {
    switch (status) {
      case DocumentStatus.INDEXED:
        return (
          <span style={{
            padding: "2px 12px",
            fontSize: 11,
            fontWeight: 500,
            letterSpacing: "0.3px",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            backgroundColor: "#16a34a",
            color: "var(--bg-surface)",
            fontFamily: "var(--font-family)",
            borderRadius: "var(--radius-pill, 9999px)",
          }}>
            Indexed
          </span>
        );
      case DocumentStatus.ERROR:
        return (
          <span style={{
            padding: "2px 12px",
            fontSize: 11,
            fontWeight: 500,
            letterSpacing: "0.3px",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            backgroundColor: "var(--accent-red)",
            color: "var(--bg-surface)",
            fontFamily: "var(--font-family)",
            borderRadius: "var(--radius-pill, 9999px)",
          }}>
            Error
          </span>
        );
      case DocumentStatus.UPLOADING:
        return (
          <span className="animate-pulse" style={{
            padding: "2px 12px",
            fontSize: 11,
            fontWeight: 500,
            letterSpacing: "0.3px",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            backgroundColor: "var(--border-strong)",
            color: "var(--text-primary)",
            fontFamily: "var(--font-family)",
            borderRadius: "var(--radius-pill, 9999px)",
          }}>
            Uploading
          </span>
        );
      default:
        return (
          <span className="animate-pulse" style={{
            padding: "2px 12px",
            fontSize: 11,
            fontWeight: 500,
            letterSpacing: "0.3px",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            backgroundColor: "var(--bg-muted)",
            color: "var(--text-primary)",
            fontFamily: "var(--font-family)",
            borderRadius: "var(--radius-pill, 9999px)",
          }}>
            {status.replace("_", " ")}
          </span>
        );
    }
  };

  const getFormatIcon = (format: DocumentFormat) => {
    if (format === DocumentFormat.URL) return <Globe style={{ width: 16, height: 16, color: "var(--text-secondary)" }} />;
    return <File style={{ width: 16, height: 16, color: "var(--text-secondary)" }} />;
  };

  return (
    <>
      <style>{`
        @keyframes nino-spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
      <div className="flex-1 flex overflow-hidden h-full" style={{ fontFamily: "var(--font-family)" }}>
        {/* Left panel: upload & documents list */}
        <div className="flex-1 flex flex-col p-6 overflow-y-auto custom-scrollbar space-y-6" style={{ backgroundColor: "var(--bg-body)" }}>
          
          {/* Upload grids */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* File Upload drag area */}
            <div 
              {...getRootProps()} 
              className="p-8 flex flex-col items-center justify-center text-center cursor-pointer gradient-orb orb-lavender"
              style={{
                backgroundColor: isDragActive ? "var(--bg-panel)" : "var(--bg-surface)",
                border: isDragActive ? "2px solid var(--btn-primary-bg)" : "1px dashed var(--border-strong)",
                borderRadius: "var(--radius-xl)",
                transition: "border-color 0.2s, background-color 0.2s",
              }}
            >
              <input {...getInputProps()} />
              <Upload className="h-10 w-10 mb-4" style={{ color: "var(--text-primary)" }} />
              <span style={{ fontFamily: "var(--font-family)", fontSize: 16, fontWeight: 500, lineHeight: 1.5, color: "var(--text-primary)" }}>Drag & drop document here</span>
              <span className="mt-2" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-family)", fontSize: 14, fontWeight: 400, lineHeight: 1.5, letterSpacing: "0.14px" }}>
                Supports PDF, DOCX, Markdown, Text, CSV, HTML (Max 50MB)
              </span>
            </div>

            {/* Web URL indexing field */}
            <div className="p-6 flex flex-col justify-center" style={{
              backgroundColor: "var(--bg-surface)",
              border: "1px solid var(--border-color)",
              borderRadius: "var(--radius-xl)",
            }}>
              <div className="flex items-center gap-2 mb-3">
                <Globe style={{ width: 18, height: 18, color: "var(--text-primary)" }} />
                <span style={{ fontFamily: "var(--font-family)", fontSize: 16, fontWeight: 500, color: "var(--text-primary)" }}>Index Web Page URL</span>
              </div>
              <form onSubmit={handleUrlSubmit} className="flex gap-2">
                <input
                  type="url"
                  placeholder="https://example.com/article"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  required
                  className="flex-1 px-3.5 py-2.5 text-sm"
                  style={{
                    backgroundColor: "var(--bg-panel)",
                    border: "1px solid var(--border-strong)",
                    borderRadius: "var(--radius-pill)",
                    color: "var(--text-primary)",
                    fontFamily: "var(--font-family)",
                    outline: "none",
                    height: 40,
                  }}
                />
                <button
                  type="submit"
                  disabled={isUrlSubmitting}
                  className="px-5 py-2.5 text-sm flex items-center gap-1.5 cursor-pointer shrink-0"
                  style={{
                    backgroundColor: isUrlSubmitting ? "var(--border-strong)" : "var(--btn-primary-bg)",
                    color: "var(--bg-surface)",
                    borderRadius: "var(--radius-pill)",
                    fontFamily: "var(--font-family)",
                    border: "none",
                    height: 40,
                    fontWeight: 500,
                    transition: "background-color 0.2s",
                  }}
                >
                  {isUrlSubmitting ? "Scraping..." : "Scrape"}
                </button>
              </form>
              <span className="text-xs mt-2 select-none" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-family)", letterSpacing: "0.14px" }}>
                Retrieves web page text content, cleans navigation tags, and feeds it into the pipeline.
              </span>
            </div>
          </div>

          {/* Documents list */}
          <div className="flex-1 flex flex-col overflow-hidden card-elevated" style={{
            minHeight: "300px",
          }}>
            <div className="p-5 flex items-center justify-between" style={{
              borderBottom: "1px solid var(--border-color)",
            }}>
              <div className="flex items-center gap-2">
                <Database style={{ width: 18, height: 18, color: "var(--text-primary)" }} />
                <h2 style={{ fontFamily: "var(--font-family)", fontSize: 18, fontWeight: 600, color: "var(--text-primary)", letterSpacing: "-0.2px" }}>Document Registry</h2>
              </div>
              <span className="text-xs font-medium px-3 py-1" style={{
                color: "var(--text-secondary)",
                backgroundColor: "var(--bg-panel)",
                borderRadius: "var(--radius-pill)",
                fontFamily: "var(--font-family)",
                border: "1px solid var(--border-color)",
              }}>
                {documents.length} Total
              </span>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar">
              {loading ? (
                <div className="h-full flex items-center justify-center p-10">
                  <div style={{
                    width: 28,
                    height: 28,
                    border: "2px solid var(--border-color)",
                    borderTopColor: "var(--btn-primary-bg)",
                    borderRadius: "50%",
                    animation: "nino-spin 1s linear infinite",
                  }} />
                </div>
              ) : documents.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-12" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-family)" }}>
                  <File style={{ width: 36, height: 36, marginBottom: 12, color: "var(--border-strong)" }} />
                  <span style={{ fontFamily: "var(--font-family)", fontSize: 18, fontWeight: 500, color: "var(--text-secondary)" }}>No documents indexed yet</span>
                  <span className="mt-1 max-w-xs" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-family)", fontSize: 14, lineHeight: 1.5, letterSpacing: "0.14px" }}>Upload files or submit web URLs above to kickstart retrieval.</span>
                </div>
              ) : (
                <div>
                  {documents.map((doc) => (
                    <div
                      key={doc.id}
                      onClick={() => setSelectedDocId(doc.id)}
                      className="flex items-center justify-between px-5 py-4 cursor-pointer"
                      style={{
                        borderTop: "1px solid var(--border-color)",
                        backgroundColor: selectedDocId === doc.id ? "var(--bg-panel)" : "var(--bg-surface)",
                        transition: "background-color 0.15s",
                      }}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="h-9 w-9 flex items-center justify-center shrink-0" style={{
                          backgroundColor: "var(--bg-panel)",
                          border: "1px solid var(--border-color)",
                          borderRadius: "var(--radius-lg)",
                        }}>
                          {getFormatIcon(doc.format)}
                        </div>
                        <div className="min-w-0 flex flex-col">
                          <span style={{ fontFamily: "var(--font-family)", fontSize: 15, fontWeight: 500, color: "var(--text-primary)" }} className="truncate max-w-xs md:max-w-md">
                            {doc.original_filename}
                          </span>
                          <div className="flex items-center gap-3 mt-0.5" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-family)", fontSize: 13, fontWeight: 400, letterSpacing: "0.13px" }}>
                            <span>
                              {doc.file_size ? `${(doc.file_size / 1024).toFixed(1)} KB` : "Scraped URL"}
                            </span>
                            <span>•</span>
                            <span>{new Date(doc.upload_date).toLocaleDateString()}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {getStatusBadge(doc.status)}
                        {doc.has_tabular_data && (
                          <button
                            onClick={(e) => { e.stopPropagation(); handleVizClick(doc); }}
                            className="p-2 cursor-pointer shrink-0"
                            style={{
                              color: hoveredVizDocId === doc.id ? "var(--btn-primary-bg)" : "var(--text-secondary)",
                              backgroundColor: hoveredVizDocId === doc.id ? "var(--bg-muted)" : "transparent",
                              borderRadius: "var(--radius-pill)",
                              border: "none",
                              transition: "color 0.2s, background-color 0.2s",
                            }}
                            title="Visualize Data"
                            onMouseEnter={() => setHoveredVizDocId(doc.id)}
                            onMouseLeave={() => setHoveredVizDocId(null)}
                          >
                            <BarChart3 style={{ width: 15, height: 15 }} />
                          </button>
                        )}
                        <button
                          onClick={(e) => handleDeleteDoc(doc.id, e)}
                          className="p-2 cursor-pointer shrink-0"
                          style={{
                            color: hoveredDeleteDocId === doc.id ? "var(--accent-red)" : "var(--text-secondary)",
                            backgroundColor: hoveredDeleteDocId === doc.id ? "rgba(239, 68, 68, 0.1)" : "transparent",
                            borderRadius: "var(--radius-pill)",
                            border: "none",
                            transition: "color 0.2s, background-color 0.2s",
                          }}
                          title="Delete Document"
                          onMouseEnter={() => setHoveredDeleteDocId(doc.id)}
                          onMouseLeave={() => setHoveredDeleteDocId(null)}
                        >
                          <Trash2 style={{ width: 15, height: 15 }} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right panel: document details drawer */}
        {selectedDocId && (
          <div className="flex flex-col h-full card-elevated" style={{
            width: "450px",
            borderLeft: "1px solid var(--border-color)",
            position: "relative",
            zIndex: 10,
            borderRadius: 0,
          }}>
            {/* Header */}
            <div className="px-5 py-4 flex items-center justify-between" style={{
              borderBottom: "1px solid var(--border-color)",
            }}>
              <div className="min-w-0 flex flex-col">
                <h3 style={{ fontFamily: "var(--font-family)", fontSize: 18, fontWeight: 600, color: "var(--text-primary)", letterSpacing: "-0.2px" }} className="truncate">
                  {selectedDoc?.original_filename || "Document Details"}
                </h3>
                <span className="text-xs mt-0.5" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-family)" }}>ID: {selectedDocId}</span>
              </div>
              <button
                onClick={() => setSelectedDocId(null)}
                className="text-xs cursor-pointer"
                style={{ color: "var(--text-secondary)", fontFamily: "var(--font-family)", border: "1px solid var(--border-strong)", background: "var(--bg-surface)", borderRadius: "var(--radius-pill)", padding: "4px 14px", lineHeight: 1.4, fontWeight: 400 }}
              >
                Close
              </button>
            </div>

            {/* Details loading spinner */}
            {isDetailsLoading ? (
              <div className="flex-1 flex items-center justify-center">
                <div style={{
                  width: 28,
                  height: 28,
                  border: "2px solid var(--border-color)",
                  borderTopColor: "var(--btn-primary-bg)",
                  borderRadius: "50%",
                  animation: "nino-spin 1s linear infinite",
                }} />
              </div>
            ) : !selectedDoc ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-family)" }}>
                <AlertCircle style={{ width: 24, height: 24, color: "var(--text-secondary)", marginBottom: 8 }} />
                <span style={{ fontFamily: "var(--font-family)" }}>Failed to fetch details.</span>
              </div>
            ) : (
              <div className="flex-1 flex flex-col overflow-hidden">
                {/* Pipeline summary specs */}
                <div className="px-5 py-3.5 grid grid-cols-2 gap-3" style={{
                  backgroundColor: "var(--bg-panel)",
                  borderBottom: "1px solid var(--border-color)",
                }}>
                  <div className="flex items-center gap-2" style={{ fontFamily: "var(--font-family)" }}>
                    <Clock style={{ width: 14, height: 14, color: "var(--text-secondary)" }} />
                    <div className="flex flex-col">
                      <span className="uppercase tracking-wider" style={{ fontSize: "9px", color: "var(--text-secondary)", fontFamily: "var(--font-family)", fontWeight: 600 }}>Ingest time</span>
                      <span style={{
                        color: "var(--bg-surface)",
                        fontFamily: "var(--font-family)",
                        backgroundColor: "var(--btn-primary-bg)",
                        padding: "1px 10px",
                        borderRadius: "var(--radius-pill)",
                        fontSize: 12,
                        fontWeight: 500,
                        display: "inline-block",
                        marginTop: 2,
                        width: "fit-content",
                      }}>{selectedDoc.processing_time_ms ? `${(selectedDoc.processing_time_ms / 1000).toFixed(2)}s` : "Pending"}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2" style={{ fontFamily: "var(--font-family)" }}>
                    <Layers style={{ width: 14, height: 14, color: "var(--text-secondary)" }} />
                    <div className="flex flex-col">
                      <span className="uppercase tracking-wider" style={{ fontSize: "9px", color: "var(--text-secondary)", fontFamily: "var(--font-family)", fontWeight: 600 }}>Chunks count</span>
                      <span style={{ color: "var(--text-primary)", fontFamily: "var(--font-family)", fontSize: 13, fontWeight: 500, marginTop: 2 }}>{selectedDoc.chunk_count}</span>
                    </div>
                  </div>
                </div>

                {/* Tabs selector */}
                <div className="flex" style={{
                  borderBottom: "1px solid var(--border-color)",
                  backgroundColor: "var(--bg-panel)",
                }}>
                  <button
                    onClick={() => setActiveDetailsTab("chunks")}
                    className="flex-1 py-3 text-xs cursor-pointer"
                    style={{
                      borderBottom: activeDetailsTab === "chunks" ? "2px solid var(--btn-primary-bg)" : "2px solid transparent",
                      color: activeDetailsTab === "chunks" ? "var(--text-primary)" : "var(--text-secondary)",
                      backgroundColor: activeDetailsTab === "chunks" ? "var(--bg-surface)" : "transparent",
                      fontFamily: "var(--font-family)",
                      fontWeight: 500,
                      letterSpacing: "0.5px",
                      borderLeft: "none",
                      borderRight: "none",
                      borderTop: "none",
                      transition: "color 0.15s, background-color 0.15s",
                    }}
                  >
                    Chunks ({docChunks.length})
                  </button>
                  <button
                    onClick={() => setActiveDetailsTab("metadata")}
                    className="flex-1 py-3 text-xs cursor-pointer"
                    style={{
                      borderBottom: activeDetailsTab === "metadata" ? "2px solid var(--btn-primary-bg)" : "2px solid transparent",
                      color: activeDetailsTab === "metadata" ? "var(--text-primary)" : "var(--text-secondary)",
                      backgroundColor: activeDetailsTab === "metadata" ? "var(--bg-surface)" : "transparent",
                      fontFamily: "var(--font-family)",
                      fontWeight: 500,
                      letterSpacing: "0.5px",
                      borderLeft: "none",
                      borderRight: "none",
                      borderTop: "none",
                      transition: "color 0.15s, background-color 0.15s",
                    }}
                  >
                    Generated Metadata
                  </button>
                </div>

                {/* Tab views */}
                <div className="flex-1 overflow-y-auto p-5 custom-scrollbar" style={{ backgroundColor: "var(--bg-surface)" }}>
                  
                  {/* 1. Chunks View */}
                  {activeDetailsTab === "chunks" && (
                    <div className="space-y-4">
                      {selectedDoc.status === DocumentStatus.ERROR && (
                        <div className="p-4 flex items-start gap-2.5" style={{
                          border: "1px solid rgba(220, 38, 38, 0.2)",
                          backgroundColor: "rgba(239, 68, 68, 0.1)",
                          borderRadius: "var(--radius-lg)",
                        }}>
                          <AlertCircle style={{ width: 16, height: 16, color: "var(--accent-red)", flexShrink: 0, marginTop: 1 }} />
                          <div className="flex flex-col">
                            <span style={{ color: "var(--accent-red)", fontFamily: "var(--font-family)", fontSize: 13, fontWeight: 600 }}>Ingestion Pipeline Failed</span>
                            <span className="mt-1 leading-normal" style={{ color: "#7f1d1d", fontFamily: "var(--font-family)", fontSize: 13, lineHeight: 1.5 }}>{selectedDoc.error_message}</span>
                          </div>
                        </div>
                      )}
                      
                      {docChunks.length === 0 ? (
                        <div className="text-center py-10" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-family)", fontSize: 14, lineHeight: 1.5 }}>
                          No chunks available yet. Ingestion status: {selectedDoc.status}.
                        </div>
                      ) : (
                        docChunks.map((chunk) => (
                          <div key={chunk.chunk_id} className="p-4 space-y-2" style={{
                            backgroundColor: "var(--bg-panel)",
                            border: "1px solid var(--border-color)",
                            borderRadius: "var(--radius-lg)",
                          }}>
                            <div className="flex items-center justify-between select-none" style={{
                              fontSize: 11,
                              color: "var(--text-secondary)",
                              fontWeight: 600,
                              borderBottom: "1px solid var(--border-color)",
                              paddingBottom: 8,
                              fontFamily: "var(--font-family)",
                            }}>
                              <span style={{
                                color: "var(--text-primary)",
                                backgroundColor: "var(--bg-muted)",
                                padding: "2px 10px",
                                borderRadius: "var(--radius-pill)",
                              }}>Chunk #{chunk.chunk_index + 1}</span>
                              <span style={{ color: "var(--text-secondary)", fontWeight: 400 }}>{chunk.token_count} tokens</span>
                            </div>
                            {chunk.section_heading && (
                              <span style={{ fontFamily: "var(--font-family)", fontSize: 13, fontWeight: 500, color: "var(--text-primary)", display: "flex", alignItems: "center", gap: 4 }}>
                                <ChevronRight style={{ width: 12, height: 12, color: "var(--text-secondary)" }} />
                                {chunk.section_heading}
                              </span>
                            )}
                            <p style={{ fontFamily: "var(--font-family)", fontSize: 13, lineHeight: 1.6, color: "var(--text-primary)", whiteSpace: "pre-wrap" }}>
                              {chunk.text}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {/* 2. Metadata View */}
                  {activeDetailsTab === "metadata" && (
                    <div className="markdown-view prose prose-sm max-w-none" style={{ color: "var(--text-primary)", fontFamily: "var(--font-family)", fontSize: 13, lineHeight: 1.6 }}>
                      {metadataMarkdown ? (
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {metadataMarkdown}
                        </ReactMarkdown>
                      ) : (
                        <div className="text-center py-10" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-family)", fontSize: 14, lineHeight: 1.5 }}>
                          {selectedDoc.status === DocumentStatus.INDEXED
                            ? "No metadata markdown generated."
                            : "Metadata is generated during pipeline execution."}
                        </div>
                      )}
                    </div>
                  )}

                </div>
              </div>
            )}
          </div>
        )}

        {/* Visualization Modal */}
        {vizDoc && vizTableData && (
          <VisualizeModal
            tableData={vizTableData}
            documentTitle={vizDoc.original_filename}
            onClose={() => { setVizDoc(null); setVizTableData(null); }}
          />
        )}
      </div>
    </>
  );
}
