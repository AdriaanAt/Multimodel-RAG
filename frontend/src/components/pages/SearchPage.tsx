"use client";

import React, { useState, useEffect } from "react";
import { 
  Search, 
  Settings2, 
  FileText, 
  Tag, 
  Award,
  ChevronRight
} from "lucide-react";
import { toast } from "sonner";

import { api } from "@/lib/api";
import { SearchResult, Document, SearchDebugInfo } from "@/types";

export function SearchPage() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searchStats, setSearchStats] = useState<{ searchTimeMs: number; debug?: SearchDebugInfo } | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);

  // Filters State
  const [showFilters, setShowFilters] = useState(false);
  const [topK, setTopK] = useState(5);
  const [category, setCategory] = useState("");
  const [domain, setDomain] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [selectedDocId, setSelectedDocId] = useState("");
  const [enableReranking, setEnableReranking] = useState(false);

  // Load documents list for the filter selector
  useEffect(() => {
    const fetchDocs = async () => {
      try {
        const res = await api.listDocuments();
        setDocuments(res.documents);
      } catch (err: unknown) {
        console.warn("Failed to load documents list:", err);
      }
    };
    fetchDocs();
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setResults([]);
    setSearchStats(null);

    const tags = tagInput
      .split(",")
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    const document_ids = selectedDocId ? [selectedDocId] : [];

    try {
      const res = await api.search({
        query: query.trim(),
        top_k: topK,
        category: category.trim() || undefined,
        domain: domain.trim() || undefined,
        tags: tags.length > 0 ? tags : undefined,
        document_ids: document_ids.length > 0 ? document_ids : undefined,
        enable_reranking: enableReranking,
      });

      setResults(res.results);
      setSearchStats({
        searchTimeMs: res.search_time_ms,
        debug: res.debug,
      });
      
      if (res.results.length === 0) {
        toast.info("No matching segments found.");
      }
    } catch (err: unknown) {
      toast.error("Search failed: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col p-6 overflow-y-auto custom-scrollbar space-y-6" style={{ backgroundColor: "var(--bg-body)", fontFamily: "var(--font-family)" }}>
      
      {/* Search Input Card */}
      <div className="p-6 max-w-4xl mx-auto w-full" style={{ backgroundColor: "var(--bg-periwinkle)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-panel)" }}>
        <form onSubmit={handleSearch} className="flex flex-col gap-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-3.5 h-4.5 w-4.5" style={{ color: "var(--text-secondary)" }} />
              <input
                type="text"
                placeholder="Submit a test query to find matching vector nodes..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                required
                className="w-full pl-11 pr-4 py-3.5 text-sm"
                style={{ backgroundColor: "var(--bg-surface)", color: "var(--text-primary)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)", fontFamily: "var(--font-family)" }}
              />
            </div>
            
            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className="p-3.5 cursor-pointer shrink-0 flex items-center justify-center transition-all"
              style={{ 
                border: "1px solid var(--border-strong)", 
                borderRadius: "var(--radius-md)", 
                backgroundColor: showFilters ? "var(--bg-platinum)" : "transparent",
                color: showFilters ? "var(--accent-amber)" : "var(--text-secondary)"
              }}
              title="Toggle filters"
            >
              <Settings2 className="h-5 w-5" />
            </button>

            <button
              type="submit"
              disabled={loading}
              className="px-6 py-3.5 font-bold text-sm shrink-0 cursor-pointer"
              style={{ 
                backgroundColor: loading ? "rgba(246, 141, 31, 0.5)" : "var(--accent-signal)", 
                color: "var(--text-on-primary)", 
                borderRadius: "var(--radius-md)", 
                border: "none",
                fontFamily: "var(--font-family)"
              }}
            >
              {loading ? "Searching..." : "Search"}
            </button>
          </div>

          {/* Collapsible Advanced Filters */}
          {showFilters && (
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs animate-slide-up select-none" style={{ backgroundColor: "var(--bg-panel)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-strong)" }}>
              {/* 1. Limit slider */}
              <div className="flex flex-col gap-1.5">
                <label className="font-bold flex items-center justify-between" style={{ color: "var(--text-secondary)" }}>
                  <span>Retrieve Limit (Top K)</span>
                  <span className="font-semibold" style={{ color: "var(--accent-amber)" }}>{topK}</span>
                </label>
                <input
                  type="range"
                  min="1"
                  max="30"
                  value={topK}
                  onChange={(e) => setTopK(parseInt(e.target.value))}
                  className="w-full mt-1"
                />
              </div>

              {/* 2. Category input */}
              <div className="flex flex-col gap-1.5">
                <label className="font-bold" style={{ color: "var(--text-secondary)" }}>Category Filter</label>
                <input
                  type="text"
                  placeholder="e.g. Technology, Legal"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="px-2.5 py-2 text-xs"
                  style={{ backgroundColor: "var(--bg-surface)", color: "var(--text-primary)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)", fontFamily: "var(--font-family)" }}
                />
              </div>

              {/* 3. Domain input */}
              <div className="flex flex-col gap-1.5">
                <label className="font-bold" style={{ color: "var(--text-secondary)" }}>Domain Filter</label>
                <input
                  type="text"
                  placeholder="e.g. Computer Science"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  className="px-2.5 py-2 text-xs"
                  style={{ backgroundColor: "var(--bg-surface)", color: "var(--text-primary)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)", fontFamily: "var(--font-family)" }}
                />
              </div>

              {/* 4. Tags input */}
              <div className="flex flex-col gap-1.5">
                <label className="font-bold" style={{ color: "var(--text-secondary)" }}>Tags (Comma-separated)</label>
                <input
                  type="text"
                  placeholder="e.g. python, tutorial"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  className="px-2.5 py-2 text-xs"
                  style={{ backgroundColor: "var(--bg-surface)", color: "var(--text-primary)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)", fontFamily: "var(--font-family)" }}
                />
              </div>

              {/* 5. Document ID selector */}
              <div className="flex flex-col gap-1.5">
                <label className="font-bold" style={{ color: "var(--text-secondary)" }}>Target Document</label>
                <select
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                  className="p-2 text-xs"
                  style={{ backgroundColor: "var(--bg-surface)", color: "var(--text-primary)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)", fontFamily: "var(--font-family)" }}
                >
                  <option value="">All Documents</option>
                  {documents.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.original_filename}
                    </option>
                  ))}
                </select>
              </div>

              {/* 6. Reranker option */}
              <div className="flex items-center">
                <label className="flex items-center gap-2 cursor-pointer font-bold" style={{ color: "var(--text-secondary)" }}>
                  <input
                    type="checkbox"
                    checked={enableReranking}
                    onChange={(e) => setEnableReranking(e.target.checked)}
                    className="h-4.5 w-4.5 cursor-pointer"
                  />
                  <div className="flex flex-col">
                    <span>Enable Reranking Heuristic</span>
                    <span className="text-[10px] font-normal" style={{ color: "var(--text-secondary)" }}>Weights hits with keyword overlaps.</span>
                  </div>
                </label>
              </div>
            </div>
          )}
        </form>
      </div>

      {/* Diagnostics / Stats display */}
      {searchStats && (
        <div className="p-4 max-w-4xl mx-auto w-full grid grid-cols-2 md:grid-cols-4 gap-4 text-center text-xs select-none animate-fade-in" style={{ backgroundColor: "var(--bg-periwinkle)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-panel)" }}>
          <div className="flex flex-col">
            <span className="uppercase text-[9px] font-bold" style={{ color: "var(--text-secondary)" }}>Search latency</span>
            <span className="font-bold mt-1" style={{ color: "var(--text-primary)" }}>{searchStats.searchTimeMs.toFixed(1)} ms</span>
          </div>
          <div className="flex flex-col">
            <span className="uppercase text-[9px] font-bold" style={{ color: "var(--text-secondary)" }}>Vector lookup</span>
            <span className="font-bold mt-1" style={{ color: "var(--text-primary)" }}>
              {searchStats.debug?.vector_search_time_ms ? `${searchStats.debug.vector_search_time_ms.toFixed(1)} ms` : "0 ms"}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="uppercase text-[9px] font-bold" style={{ color: "var(--text-secondary)" }}>Embedding lookup</span>
            <span className="font-bold mt-1" style={{ color: "var(--text-primary)" }}>
              {searchStats.debug?.query_embedding_time_ms ? `${searchStats.debug.query_embedding_time_ms.toFixed(1)} ms` : "0 ms"}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="uppercase text-[9px] font-bold" style={{ color: "var(--text-secondary)" }}>Vectors searched</span>
            <span className="font-bold mt-1" style={{ color: "var(--accent-amber)" }}>
              {searchStats.debug?.total_vectors_searched || results.length} nodes
            </span>
          </div>
        </div>
      )}

      {/* Search results list */}
      <div className="max-w-4xl mx-auto w-full space-y-4">
        {loading ? (
          <div className="flex items-center justify-center p-12">
            <div className="h-8 w-8 animate-spin" style={{ border: "2px solid var(--accent-amber)", borderTopColor: "transparent", borderRadius: "50%" }} />
          </div>
        ) : results.length === 0 ? (
          searchStats && (
            <div className="text-center py-12 text-xs font-semibold select-none" style={{ color: "var(--text-secondary)" }}>
              No matching snippets found. Try adjustment of filters.
            </div>
          )
        ) : (
          results.map((res, index) => (
            <div
              key={res.chunk_id}
              className="p-5 space-y-3.5 transition-colors animate-fade-in"
              style={{ backgroundColor: "var(--bg-periwinkle)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-panel)" }}
            >
              {/* Header metrics */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] font-semibold pb-3 select-none" style={{ color: "var(--text-secondary)", borderBottom: "1px solid var(--border-color)" }}>
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 font-bold" style={{ backgroundColor: "var(--accent-amber)", color: "var(--text-on-primary)", borderRadius: "var(--radius-md)" }}>Node {index + 1}</span>
                  <div className="flex items-center gap-1">
                    <FileText className="h-3 w-3" style={{ color: "var(--text-secondary)" }} />
                    <span className="max-w-[200px] truncate" style={{ color: "var(--text-primary)" }}>{res.document_title || "Untitled Document"}</span>
                  </div>
                  {res.section_heading && (
                    <div className="flex items-center gap-0.5" style={{ color: "var(--text-secondary)" }}>
                      <ChevronRight className="h-3 w-3" />
                      <span className="max-w-[150px] truncate">{res.section_heading}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 px-2 py-0.5" style={{ backgroundColor: "color-mix(in srgb, var(--accent-amber) 10%, transparent)", color: "var(--accent-amber)", borderRadius: "var(--radius-md)" }}>
                    <Award className="h-3 w-3" />
                    <span>{(res.score * 100).toFixed(1)}% Relevance</span>
                  </div>
                  <span className="text-[10px] px-1.5 py-0.5" style={{ color: "var(--text-secondary)", backgroundColor: "var(--bg-platinum)", borderRadius: "var(--radius-md)" }}>Idx #{res.chunk_index + 1}</span>
                </div>
              </div>

              {/* Chunk text content */}
              <p className="text-xs md:text-sm font-medium leading-relaxed whitespace-pre-wrap" style={{ color: "var(--text-secondary)" }}>
                {res.text}
              </p>

              {/* Meta tags prefix context */}
              {res.metadata_text && (
                <div className="flex items-center gap-1.5 text-[10px] font-semibold p-2.5 select-none" style={{ color: "var(--text-secondary)", backgroundColor: "var(--bg-platinum)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)" }}>
                  <Tag className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent-amber)" }} />
                  <span className="truncate">{res.metadata_text}</span>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
