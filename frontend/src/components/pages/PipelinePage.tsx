"use client";

import React, { useState } from "react";
import { 
  Play, 
  AlertCircle, 
  ChevronRight,
  CheckCircle,
  Code,
  Eye,
  FileText,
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
import { PipelineStage } from "@/types";

export function PipelinePage() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [stages, setStages] = useState<PipelineStage[]>([]);
  const [finalResponse, setFinalResponse] = useState("");
  const [totalTime, setTotalTime] = useState(0);
  const [citations, setCitations] = useState<unknown[]>([]);
  const [expandedStage, setExpandedStage] = useState<number | null>(null);
  const [showFinalSource, setShowFinalSource] = useState(false);
  const [stageMdPreview, setStageMdPreview] = useState<Record<string, boolean>>({});

  // Fields in stage data that contain renderable markdown text
  const MARKDOWN_FIELDS = ["context", "rendered_prompt", "constructed_prompt_preview", "expanded_query"];

  const handleDebugPipeline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setStages([]);
    setFinalResponse("");
    setCitations([]);

    try {
      const res = await api.debugPipeline({
        query: query.trim(),
        top_k: 5,
      });

      setStages(res.stages);
      setFinalResponse(res.final_response);
      setTotalTime(res.total_time_ms);
      setCitations(res.citations);
      
      toast.success("Pipeline execution traced successfully");
    } catch (err: unknown) {
      toast.error("Pipeline debug failed: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setLoading(false);
    }
  };

  const getStageStatusColor = (status: string) => {
    switch (status) {
      case "completed":
      case "success":
        return {
          backgroundColor: "var(--bg-platinum)",
          color: "var(--text-primary)",
          borderColor: "var(--border-color)",
        };
      case "error":
        return {
          backgroundColor: "rgba(230, 0, 18, 0.1)",
          color: "var(--accent-red)",
          borderColor: "rgba(230, 0, 18, 0.2)",
        };
      case "running":
        return {
          backgroundColor: "rgba(61, 79, 151, 0.1)",
          color: "var(--text-secondary)",
          borderColor: "rgba(61, 79, 151, 0.2)",
          animation: "pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        };
      default:
        return {
          backgroundColor: "rgba(236, 171, 55, 0.1)",
          color: "var(--accent-amber)",
          borderColor: "rgba(236, 171, 55, 0.2)",
        };
    }
  };

  const [hoveredSubmit, setHoveredSubmit] = useState(false);
  const [hoveredStageIndex, setHoveredStageIndex] = useState<number | null>(null);
  const [hoveredPreviewBtn, setHoveredPreviewBtn] = useState<string | null>(null);
  const [hoveredSourceBtn, setHoveredSourceBtn] = useState(false);

  return (
    <div className="flex-1 flex flex-col p-6 overflow-y-auto custom-scrollbar space-y-6" style={{ fontFamily: "var(--font-family)", backgroundColor: "var(--bg-body)" }}>
      
      {/* Input Section */}
      <div style={{ backgroundColor: "var(--bg-panel)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)", padding: "24px", maxWidth: "896px", margin: "0 auto", width: "100%", boxShadow: "var(--shadow-panel)" }}>
        <form onSubmit={handleDebugPipeline} className="flex flex-col gap-4">
          <div>
            <label className="text-xs font-bold uppercase tracking-wider mb-2 block" style={{ color: "var(--text-secondary)", fontFamily: "var(--font-family)" }}>
              Test Query
            </label>
            <textarea
              placeholder="Enter a question to trace through the entire pipeline..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              required
              className="w-full p-4 text-sm h-24 resize-none"
              style={{ backgroundColor: "var(--bg-surface)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)", color: "var(--text-primary)", fontFamily: "var(--font-family)" }}
            />
          </div>

          <div className="flex items-center gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
            <Sparkles className="h-4 w-4" style={{ color: "var(--accent-amber)" }} />
            <span>Skill Library active — LLM self-selects the right skill for your query.</span>
          </div>

          <button
            type="submit"
            disabled={loading}
            onMouseEnter={() => setHoveredSubmit(true)}
            onMouseLeave={() => setHoveredSubmit(false)}
            className="px-6 py-3 font-bold text-sm flex items-center gap-2 justify-center transition-colors cursor-pointer w-full"
            style={{
              backgroundColor: loading ? "rgba(246, 141, 31, 0.4)" : hoveredSubmit ? "var(--accent-signal)" : "var(--accent-signal)",
              color: "var(--text-on-primary)",
              borderRadius: "var(--radius-md)",
              fontFamily: "var(--font-family)",
              border: "none",
            }}
          >
            <Play className="h-4 w-4" />
            {loading ? "Tracing Pipeline..." : "Execute & Trace Pipeline"}
          </button>
        </form>
      </div>

      {/* Pipeline Stages Visualizer */}
      {stages.length > 0 && (
        <div className="max-w-4xl mx-auto w-full space-y-3">
          {/* Summary Stats */}
          <div className="grid grid-cols-3 gap-4 text-center text-xs select-none" style={{ backgroundColor: "var(--bg-platinum)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)", padding: "16px", fontFamily: "var(--font-family)", boxShadow: "var(--shadow-panel)" }}>
            <div className="flex flex-col">
              <span className="uppercase text-[9px] font-bold" style={{ color: "var(--text-secondary)" }}>Total Time</span>
              <span className="font-bold mt-1" style={{ color: "var(--text-primary)" }}>{totalTime.toFixed(1)} ms</span>
            </div>
            <div className="flex flex-col">
              <span className="uppercase text-[9px] font-bold" style={{ color: "var(--text-secondary)" }}>Stages Executed</span>
              <span className="font-bold mt-1" style={{ color: "var(--text-primary)" }}>{stages.length}</span>
            </div>
            <div className="flex flex-col">
              <span className="uppercase text-[9px] font-bold" style={{ color: "var(--text-secondary)" }}>Citations</span>
              <span className="font-bold mt-1" style={{ color: "var(--accent-amber)" }}>{citations.length}</span>
            </div>
          </div>

          {/* Stages List */}
          <div className="space-y-3">
            {stages.map((stage, index) => (
              <div key={index} style={{ backgroundColor: "var(--bg-panel)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)", overflow: "hidden", boxShadow: "var(--shadow-panel)" }}>
                {/* Stage Header */}
                <button
                  onClick={() => setExpandedStage(expandedStage === index ? null : index)}
                  onMouseEnter={() => setHoveredStageIndex(index)}
                  onMouseLeave={() => setHoveredStageIndex(null)}
                  className="w-full p-4 flex items-center justify-between transition-colors cursor-pointer"
                  style={{ backgroundColor: hoveredStageIndex === index ? "rgba(222, 222, 222, 0.3)" : "transparent", border: "none", textAlign: "left", fontFamily: "var(--font-family)" }}
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <span className="h-8 w-8 flex items-center justify-center font-bold text-xs shrink-0" style={{ ...getStageStatusColor(stage.status), borderRadius: "var(--radius-md)" }}>
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex flex-col">
                      <span className="font-semibold text-sm truncate" style={{ color: "var(--text-primary)" }}>{stage.stage_name}</span>
                      <span className="text-xs" style={{ color: "var(--text-secondary)" }}>{stage.duration_ms.toFixed(1)} ms</span>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 transition-transform" style={{ color: "var(--text-secondary)", transform: expandedStage === index ? "rotate(90deg)" : "rotate(0deg)" }} />
                </button>

                {/* Stage Details */}
                {expandedStage === index && (
                  <div className="p-4 space-y-4" style={{ borderTop: "1px solid var(--border-color)", backgroundColor: "rgba(222, 222, 222, 0.1)" }}>
                    
                    {/* Status badge */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider px-2.5 py-1 border" style={{ ...getStageStatusColor(stage.status), borderRadius: "var(--radius-md)" }}>
                        {stage.status}
                      </span>
                      {stage.error && (
                        <span className="text-xs font-semibold flex items-center gap-1" style={{ color: "var(--accent-red)" }}>
                          <AlertCircle className="h-3 w-3" />
                          {stage.error}
                        </span>
                      )}
                    </div>

                    {/* Input Data */}
                    {Object.keys(stage.input_data).length > 0 && (
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>Input Data</span>
                          {MARKDOWN_FIELDS.some(f => f in stage.input_data) && (
                            <button
                              onClick={() => setStageMdPreview(prev => ({ ...prev, [`input-${index}`]: !prev[`input-${index}`] }))}
                              onMouseEnter={() => setHoveredPreviewBtn(`input-${index}`)}
                              onMouseLeave={() => setHoveredPreviewBtn(null)}
                              className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold transition-all cursor-pointer"
                              style={{
                                color: hoveredPreviewBtn === `input-${index}` ? "var(--text-primary)" : "var(--text-secondary)",
                                backgroundColor: hoveredPreviewBtn === `input-${index}` ? "rgba(222, 222, 222, 0.5)" : "transparent",
                                border: hoveredPreviewBtn === `input-${index}` ? "1px solid var(--border-strong)" : "1px solid transparent",
                                borderRadius: "var(--radius-md)",
                                fontFamily: "var(--font-family)",
                              }}
                            >
                              {stageMdPreview[`input-${index}`] ? <Eye className="h-3 w-3" /> : <FileText className="h-3 w-3" />}
                              {stageMdPreview[`input-${index}`] ? "View Raw" : "Preview MD"}
                            </button>
                          )}
                        </div>
                        {stageMdPreview[`input-${index}`] ? (
                          <div className="prose prose-sm max-w-none p-3 max-h-64 overflow-auto" style={{ backgroundColor: "rgba(222, 222, 222, 0.1)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)", color: "var(--text-primary)" }}>
                            {MARKDOWN_FIELDS.filter(f => f in stage.input_data).map(f => (
                              <div key={f} className="mb-3">
                                <span className="text-[10px] font-bold uppercase block mb-1" style={{ color: "var(--text-secondary)" }}>{f}</span>
                                <ReactMarkdown
                                  remarkPlugins={[remarkGfm, remarkMath]}
                                  rehypePlugins={[rehypeKatex, rehypeRaw]}
                                >
                                  {processCitations(String(stage.input_data[f] || ""))}
                                </ReactMarkdown>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <pre className="p-3 text-[10px] overflow-auto max-h-48 font-mono" style={{ backgroundColor: "var(--bg-surface)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)", color: "var(--text-primary)" }}>
                            {JSON.stringify(stage.input_data, null, 2)}
                          </pre>
                        )}
                      </div>
                    )}

                    {/* Output Data */}
                    {Object.keys(stage.output_data).length > 0 && (
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>Output Data</span>
                          {MARKDOWN_FIELDS.some(f => f in stage.output_data) && (
                            <button
                              onClick={() => setStageMdPreview(prev => ({ ...prev, [`output-${index}`]: !prev[`output-${index}`] }))}
                              onMouseEnter={() => setHoveredPreviewBtn(`output-${index}`)}
                              onMouseLeave={() => setHoveredPreviewBtn(null)}
                              className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold transition-all cursor-pointer"
                              style={{
                                color: hoveredPreviewBtn === `output-${index}` ? "var(--text-primary)" : "var(--text-secondary)",
                                backgroundColor: hoveredPreviewBtn === `output-${index}` ? "rgba(222, 222, 222, 0.5)" : "transparent",
                                border: hoveredPreviewBtn === `output-${index}` ? "1px solid var(--border-strong)" : "1px solid transparent",
                                borderRadius: "var(--radius-md)",
                                fontFamily: "var(--font-family)",
                              }}
                            >
                              {stageMdPreview[`output-${index}`] ? <Eye className="h-3 w-3" /> : <FileText className="h-3 w-3" />}
                              {stageMdPreview[`output-${index}`] ? "View Raw" : "Preview MD"}
                            </button>
                          )}
                        </div>
                        {stageMdPreview[`output-${index}`] ? (
                          <div className="prose prose-sm max-w-none p-3 max-h-64 overflow-auto" style={{ backgroundColor: "rgba(222, 222, 222, 0.1)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)", color: "var(--text-primary)" }}>
                            {MARKDOWN_FIELDS.filter(f => f in stage.output_data).map(f => (
                              <div key={f} className="mb-3">
                                <span className="text-[10px] font-bold uppercase block mb-1" style={{ color: "var(--text-secondary)" }}>{f}</span>
                                <ReactMarkdown
                                  remarkPlugins={[remarkGfm, remarkMath]}
                                  rehypePlugins={[rehypeKatex, rehypeRaw]}
                                >
                                  {processCitations(String(stage.output_data[f] || ""))}
                                </ReactMarkdown>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <pre className="p-3 text-[10px] overflow-auto max-h-48 font-mono" style={{ backgroundColor: "var(--bg-surface)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)", color: "var(--text-primary)" }}>
                            {JSON.stringify(stage.output_data, null, 2)}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Final Response */}
      {finalResponse && (
        <div className="max-w-4xl mx-auto w-full p-6 space-y-4" style={{ backgroundColor: "var(--bg-panel)", border: "1px solid var(--border-color)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-panel)" }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle className="h-5 w-5" style={{ color: "var(--accent-amber)" }} />
              <h3 className="font-bold text-sm" style={{ color: "var(--text-primary)", fontFamily: "var(--font-family)" }}>Final LLM Response</h3>
            </div>
            <button
              onClick={() => setShowFinalSource(!showFinalSource)}
              onMouseEnter={() => setHoveredSourceBtn(true)}
              onMouseLeave={() => setHoveredSourceBtn(false)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold transition-all cursor-pointer"
              style={{
                color: hoveredSourceBtn ? "var(--text-primary)" : "var(--text-secondary)",
                backgroundColor: hoveredSourceBtn ? "rgba(222, 222, 222, 0.5)" : "transparent",
                border: "1px solid var(--border-color)",
                borderRadius: "var(--radius-md)",
                fontFamily: "var(--font-family)",
              }}
              title={showFinalSource ? "Show rendered view" : "Show markdown source"}
            >
              {showFinalSource ? <Eye className="h-3.5 w-3.5" /> : <Code className="h-3.5 w-3.5" />}
              {showFinalSource ? "Rendered" : "Source"}
            </button>
          </div>
          {showFinalSource ? (
            <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap overflow-auto max-h-96 p-4" style={{ backgroundColor: "rgba(222, 222, 222, 0.2)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-color)", color: "var(--text-primary)" }}>
              {finalResponse}
            </pre>
          ) : (
            <div className="prose prose-sm max-w-none text-xs leading-relaxed markdown-view" style={{ color: "var(--text-secondary)" }}>
              <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkMath]}
                rehypePlugins={[rehypeKatex, rehypeRaw]}
              >
                {processCitations(finalResponse)}
              </ReactMarkdown>
            </div>
          )}
        </div>
      )}

      {/* No Results */}
      {!loading && stages.length === 0 && query && (
        <div className="max-w-4xl mx-auto w-full text-center py-12 text-xs font-semibold select-none" style={{ color: "var(--text-secondary)" }}>
          Click &quot;Execute &amp; Trace Pipeline&quot; to visualize the execution flow.
        </div>
      )}
    </div>
  );
}
