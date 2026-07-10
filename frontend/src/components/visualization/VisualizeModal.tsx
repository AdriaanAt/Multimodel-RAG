"use client";

import React, { useState } from "react";
import { BarChart3, X, Loader2, AlertCircle, ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";

import { api } from "@/lib/api";
import { TableData } from "@/types";

interface VisualizeModalProps {
  tableData: TableData;
  documentTitle: string;
  onClose: () => void;
}

export function VisualizeModal({ tableData, documentTitle, onClose }: VisualizeModalProps) {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [generatedCode, setGeneratedCode] = useState<string>("");
  const [showAllRows, setShowAllRows] = useState(false);

  const displayRows = showAllRows ? tableData.rows : tableData.rows.slice(0, 5);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    setImageBase64(null);
    setShowCode(false);

    try {
      const response = await api.visualize({
        table_data: tableData,
        user_prompt: prompt || `Visualize the data from ${documentTitle}`,
        document_title: documentTitle,
      });

      if (response.error) {
        setError(response.error);
        return;
      }

      setImageBase64(response.image_base64);
      setGeneratedCode(response.code_generated);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to generate visualization";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: "rgba(33, 36, 46, 0.6)" }}
    >
      <div
        className="w-[700px] max-w-[90vw] max-h-[90vh] flex flex-col overflow-hidden"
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
            backgroundColor: "var(--bg-platinum)",
            borderBottom: "1px solid var(--border-strong)",
            boxShadow: "var(--shadow-button)",
          }}
        >
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4" style={{ color: "var(--accent-brand)" }} />
            <h2
              style={{
                fontFamily: "var(--font-family)",
                fontSize: "var(--font-size-sm)",
                fontWeight: "var(--font-weight-bold)",
                lineHeight: "var(--line-height-sm)",
                letterSpacing: "var(--letter-spacing)",
                textTransform: "var(--text-transform)",
                color: "var(--text-primary)",
              }}
            >
              Data Visualization
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 cursor-pointer"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3" style={{ fontFamily: "var(--font-family)" }}>
          {/* Table Preview */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3
                style={{
                  fontFamily: "var(--font-family)",
                  fontSize: 10,
                  fontWeight: "var(--font-weight-bold)",
                  lineHeight: 1.3,
                  letterSpacing: "var(--letter-spacing)",
                  textTransform: "var(--text-transform)",
                  color: "var(--text-secondary)",
                }}
              >
                Data Preview — {tableData.rows.length} rows
                {tableData.caption ? ` (${tableData.caption})` : ""}
              </h3>
              {tableData.rows.length > 5 && (
                <button
                  onClick={() => setShowAllRows(!showAllRows)}
                  className="flex items-center gap-1 cursor-pointer"
                  style={{
                    fontFamily: "var(--font-family)",
                    fontSize: "var(--font-size-sm)",
                    fontWeight: "var(--font-weight-bold)",
                    lineHeight: "var(--line-height-sm)",
                    letterSpacing: "var(--letter-spacing)",
                    textTransform: "var(--text-transform)",
                    color: "var(--accent-gold)",
                  }}
                >
                  {showAllRows ? "Show less" : `Show all ${tableData.rows.length}`}
                  {showAllRows ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>
              )}
            </div>
            <div style={{ border: "1px solid var(--border-color)", overflowX: "auto" }}>
              <table className="w-full" style={{ fontFamily: "var(--font-family)", fontSize: "var(--font-size-sm)", lineHeight: "var(--line-height-sm)", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ backgroundColor: "var(--bg-platinum)" }}>
                    {tableData.headers.map((h: string, i: number) => (
                      <th key={i} className="px-2 py-1.5 text-left" style={{ fontWeight: "var(--font-weight-bold)", whiteSpace: "nowrap", borderBottom: "1px solid var(--border-color)" }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {displayRows.map((row: string[], ri: number) => (
                    <tr key={ri} style={{ borderBottom: "1px solid var(--border-color)" }}>
                      {tableData.headers.map((_: string, ci: number) => (
                        <td key={ci} className="px-2 py-1" style={{ whiteSpace: "nowrap" }}>
                          {row[ci] || ""}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Prompt Input */}
          <div>
            <label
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
              What kind of chart?
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder='e.g. "bar chart of sales by region"'
                style={{
                  flex: 1,
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--text-primary)",
                  border: "1px solid var(--border-color)",
                  borderRadius: "var(--radius-md)",
                  padding: "8px 12px",
                  fontFamily: "var(--font-family)",
                  fontSize: 12,
                  lineHeight: 1.4,
                  outline: "none",
                }}
                onKeyDown={(e) => { if (e.key === "Enter" && !loading) handleGenerate(); }}
              />
              <button
                onClick={handleGenerate}
                disabled={loading}
                className="flex items-center gap-1.5 px-4 py-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
                  boxShadow: "var(--shadow-button)",
                }}
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BarChart3 className="h-3.5 w-3.5" />
                )}
                {loading ? "Generating..." : "Generate"}
              </button>
            </div>
          </div>

          {/* Loading State */}
          {loading && (
            <div className="flex flex-col items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin mb-2" style={{ color: "var(--accent-amber)" }} />
              <span
                style={{
                  fontFamily: "var(--font-family)",
                  fontSize: "var(--font-size-sm)",
                  fontWeight: "var(--font-weight-bold)",
                  lineHeight: "var(--line-height-sm)",
                  letterSpacing: "var(--letter-spacing)",
                  textTransform: "var(--text-transform)",
                  color: "var(--text-secondary)",
                }}
              >
                Generating chart...
              </span>
              <span style={{ fontFamily: "var(--font-family)", fontSize: "var(--font-size-sm)", lineHeight: "var(--line-height-sm)", color: "var(--text-secondary)", marginTop: 2 }}>
                This may take a few seconds
              </span>
            </div>
          )}

          {/* Error State */}
          {error && !loading && (
            <div
              className="flex items-start gap-2 p-3"
              style={{ backgroundColor: "rgba(230, 0, 18, 0.08)", border: "1px solid var(--accent-red)" }}
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: "var(--accent-red)" }} />
              <div>
                <p style={{ fontFamily: "var(--font-family)", fontSize: "var(--font-size-sm)", fontWeight: "var(--font-weight-bold)", lineHeight: "var(--line-height-sm)", color: "var(--accent-red)" }}>Error</p>
                <p style={{ fontFamily: "var(--font-family)", fontSize: 12, lineHeight: 1.4, color: "var(--text-secondary)", marginTop: 2 }}>{error}</p>
                <button
                  onClick={handleGenerate}
                  className="cursor-pointer"
                  style={{
                    fontFamily: "var(--font-family)",
                    fontSize: "var(--font-size-sm)",
                    fontWeight: "var(--font-weight-bold)",
                    lineHeight: "var(--line-height-sm)",
                    letterSpacing: "var(--letter-spacing)",
                    textTransform: "var(--text-transform)",
                    color: "var(--accent-red)",
                    textDecoration: "underline",
                    marginTop: 6,
                  }}
                >
                  Try again
                </button>
              </div>
            </div>
          )}

          {/* Result Image */}
          {imageBase64 && !loading && (
            <div className="space-y-2">
              <h3
                style={{
                  fontFamily: "var(--font-family)",
                  fontSize: 10,
                  fontWeight: "var(--font-weight-bold)",
                  lineHeight: 1.3,
                  letterSpacing: "var(--letter-spacing)",
                  textTransform: "var(--text-transform)",
                  color: "var(--text-secondary)",
                }}
              >
                Result
              </h3>
              <div style={{ border: "1px solid var(--border-color)", overflow: "hidden", backgroundColor: "var(--bg-surface)" }}>
                <img
                  src={`data:image/png;base64,${imageBase64}`}
                  alt="Generated visualization"
                  className="w-full h-auto"
                />
              </div>

              {/* Show Generated Code (collapsible) */}
              {generatedCode && (
                <div>
                  <button
                    onClick={() => setShowCode(!showCode)}
                    className="flex items-center gap-1 cursor-pointer"
                    style={{
                      fontFamily: "var(--font-family)",
                      fontSize: "var(--font-size-sm)",
                      fontWeight: "var(--font-weight-bold)",
                      lineHeight: "var(--line-height-sm)",
                      letterSpacing: "var(--letter-spacing)",
                      textTransform: "var(--text-transform)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {showCode ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    {showCode ? "Hide" : "Show"} generated code
                  </button>
                  {showCode && (
                    <pre
                      style={{
                        marginTop: 6,
                        backgroundColor: "var(--bg-platinum)",
                        border: "1px solid var(--border-color)",
                        padding: 12,
                        fontFamily: "monospace",
                        fontSize: "var(--font-size-sm)",
                        lineHeight: 1.4,
                        overflowX: "auto",
                        maxHeight: 256,
                        overflowY: "auto",
                      }}
                    >
                      <code>{generatedCode}</code>
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex justify-end p-3"
          style={{
            backgroundColor: "var(--bg-platinum)",
            borderTop: "1px solid var(--border-strong)",
            boxShadow: "var(--shadow-button)",
          }}
        >
          <button
            onClick={onClose}
            className="cursor-pointer"
            style={{
              backgroundColor: "var(--bg-carbon)",
              color: "var(--text-on-primary)",
              fontFamily: "var(--font-family)",
              fontSize: "var(--font-size-sm)",
              fontWeight: "var(--font-weight-bold)",
              lineHeight: "var(--line-height-sm)",
              letterSpacing: "var(--letter-spacing)",
              textTransform: "var(--text-transform)",
              padding: "8px 16px",
              border: "none",
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
