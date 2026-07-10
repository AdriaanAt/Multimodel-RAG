"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, Plus, Save, Trash2, Sparkles, Eye, PencilLine } from "lucide-react";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { api } from "@/lib/api";
import { PromptTemplateInfo } from "@/types";

function SkillListItem({
  template,
  isActive,
  onSelect,
  onDelete,
  badge,
}: {
  template: PromptTemplateInfo;
  isActive: boolean;
  onSelect: (name: string) => void;
  onDelete: (name: string) => void;
  badge: React.ReactNode;
}) {
  return (
    <div
      className="border p-3 transition-all"
      style={{
        borderColor: isActive ? "var(--border-strong)" : "var(--border-color)",
        backgroundColor: isActive ? "var(--sidebar-item-active)" : "transparent",
        
      }}
    >
      <button
        onClick={() => onSelect(template.name)}
        className="w-full text-left cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4" style={{ color: "var(--accent-brand)" }} />
          <span className="text-sm font-semibold truncate flex-1" style={{ fontFamily: "var(--font-family)", color: "var(--text-primary)" }}>
            {template.name}
          </span>
          {badge}
        </div>
        <p
          className="text-[11px] mt-2 line-clamp-2"
          style={{ fontFamily: "var(--font-family)", color: "var(--text-secondary)" }}
        >
          {template.description || "Markdown skill instructions"}
        </p>
      </button>
      <button
        onClick={() => onDelete(template.name)}
        className="mt-3 text-[11px] cursor-pointer"
        style={{ fontFamily: "var(--font-family)", color: "var(--accent-red)" }}
      >
        <Trash2 className="h-3.5 w-3.5 inline mr-1" />
        Delete
      </button>
    </div>
  );
}

export function PromptsPage() {
  const [templates, setTemplates] = useState<PromptTemplateInfo[]>([]);
  const [activeTemplate, setActiveTemplate] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [newTemplateName, setNewTemplateName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [creatingNew, setCreatingNew] = useState(false);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listPrompts();
      setTemplates(res);
      if (!activeTemplate && res.length > 0) {
        setActiveTemplate(res[0].name);
      }
    } catch (err: unknown) {
      toast.error("Failed to load skills: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setLoading(false);
    }
  }, [activeTemplate]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadTemplates();
  }, [loadTemplates]);

  useEffect(() => {
    const loadSelectedTemplate = async () => {
      if (!activeTemplate) {
        setContent("");
        return;
      }

      try {
        const res = await api.getPrompt(activeTemplate);
        setContent(res.content);
      } catch (err: unknown) {
        toast.error(`Failed to load ${activeTemplate}: ${err instanceof Error ? err.message : String(err)}`);
      }
    };

    loadSelectedTemplate();
  }, [activeTemplate]);

  const chatSkills = useMemo(() => templates.filter(t => t.is_chat_skill), [templates]);
  const systemPrompts = useMemo(() => templates.filter(t => !t.is_chat_skill), [templates]);

  const handleSelectTemplate = (name: string) => {
    setCreatingNew(false);
    setActiveTemplate(name);
    setNewTemplateName("");
  };

  const handleCreateNew = () => {
    setCreatingNew(true);
    setActiveTemplate(null);
    setContent("# New Skill\n\nWrite instructions for your skill here. Use placeholders like {context}, {query}, and {chat_history}.\n");
    setNewTemplateName("");
  };

  const handleSave = async () => {
    if (creatingNew && !newTemplateName.trim()) {
      toast.error("Please enter a skill name.");
      return;
    }

    const templateName = creatingNew ? newTemplateName.trim() : activeTemplate;
    if (!templateName) {
      toast.error("No skill selected.");
      return;
    }

    setSaving(true);
    const toastId = toast.loading(creatingNew ? "Creating skill..." : "Saving skill...");

    try {
      if (creatingNew) {
        await api.createPrompt(templateName, content);
      } else {
        await api.updatePrompt(templateName, content);
      }

      toast.success(`Skill "${templateName}" saved.`, { id: toastId });
      setCreatingNew(false);
      setActiveTemplate(templateName);
      await loadTemplates();
    } catch (err: unknown) {
      toast.error((err instanceof Error ? err.message : String(err)), { id: toastId });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (name: string) => {
    if (!confirm(`Delete skill "${name}"?`)) return;

    const toastId = toast.loading("Deleting skill...");
    try {
      await api.deletePrompt(name);
      toast.success("Skill deleted.", { id: toastId });
      if (activeTemplate === name) {
        setActiveTemplate(null);
        setContent("");
      }
      await loadTemplates();
    } catch (err: unknown) {
      toast.error((err instanceof Error ? err.message : String(err)), { id: toastId });
    }
  };

  const templateSummary = useMemo(() => {
    if (!content) return "No skill content yet.";
    return content.length > 180 ? `${content.slice(0, 180)}...` : content;
  }, [content]);

  const SkillBadge = ({ isChatSkill }: { isChatSkill: boolean }) => (
    isChatSkill
      ? <span
          className="text-[10px] px-1.5 py-0.5 font-semibold"
          style={{
            backgroundColor: "rgba(236, 171, 55, 0.15)",
            color: "var(--accent-brand)",
            borderRadius: "var(--radius-md)",
            fontFamily: "var(--font-family)",
          }}
        >
          Chat Skill
        </span>
      : <span
          className="text-[10px] px-1.5 py-0.5 font-semibold"
          style={{
            backgroundColor: "rgba(236, 171, 55, 0.15)",
            color: "var(--accent-brand)",
            borderRadius: "var(--radius-md)",
            fontFamily: "var(--font-family)",
          }}
        >
          System
        </span>
  );

  return (
    <div className="flex-1 flex overflow-hidden h-full" style={{ backgroundColor: "var(--bg-body)", fontFamily: "var(--font-family)" }}>
      <div
        className="w-80 flex flex-col h-full"
        style={{ backgroundColor: "var(--bg-panel)", borderRight: "1px solid var(--border-color)" }}
      >
        <div className="p-5" style={{ borderBottom: "1px solid var(--border-color)" }}>
          <button
            onClick={handleCreateNew}
            className="w-full py-2.5 px-4 text-sm flex items-center justify-center gap-2 cursor-pointer"
            style={{
              backgroundColor: "var(--accent-brand)",
              color: "var(--text-on-primary)",
              borderRadius: "var(--radius-md)",
              fontFamily: "var(--font-family)",
              fontWeight: "var(--font-weight-bold)",
              fontSize: "13px",
              
              border: "none",
              
            }}
          >
            <Plus className="h-4 w-4" />
            New Skill
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 custom-scrollbar space-y-2">
          {loading ? (
            <div className="flex items-center justify-center py-10">
              <div
                className="h-6 w-6 animate-spin"
                style={{
                  border: "2px solid var(--accent-brand)",
                  borderTopColor: "transparent",
                  borderRadius: "50%",
                }}
              />
            </div>
          ) : templates.length === 0 ? (
            <div className="text-center text-xs py-10" style={{ fontFamily: "var(--font-family)", color: "var(--text-secondary)" }}>
              No skills available yet.
            </div>
          ) : (
            <>
              {chatSkills.length > 0 && (
                <>
                  <div
                    className="text-[10px] uppercase font-bold tracking-wider px-1 py-2 select-none"
                    style={{ fontFamily: "var(--font-family)", color: "var(--text-secondary)",  }}
                  >
                    Chat Skills ({chatSkills.length})
                  </div>
                  {chatSkills.map((template) => (
                    <SkillListItem
                      key={template.name}
                      template={template}
                      isActive={activeTemplate === template.name}
                      onSelect={handleSelectTemplate}
                      onDelete={handleDelete}
                      badge={<SkillBadge isChatSkill={true} />}
                    />
                  ))}
                </>
              )}
              {systemPrompts.length > 0 && (
                <>
                  <div
                    className="text-[10px] uppercase font-bold tracking-wider px-1 pt-4 pb-2 select-none"
                    style={{ fontFamily: "var(--font-family)", color: "var(--text-secondary)",  }}
                  >
                    System Prompts ({systemPrompts.length})
                  </div>
                  {systemPrompts.map((template) => (
                    <SkillListItem
                      key={template.name}
                      template={template}
                      isActive={activeTemplate === template.name}
                      onSelect={handleSelectTemplate}
                      onDelete={handleDelete}
                      badge={<SkillBadge isChatSkill={false} />}
                    />
                  ))}
                </>
              )}
            </>
          )}
        </div>
      </div>

      <div className="flex-1 flex flex-col overflow-hidden">
        <div
          className="p-5 flex items-center justify-between"
          style={{ borderBottom: "1px solid var(--border-color)", backgroundColor: "var(--bg-panel)" }}
        >
          <div>
            <h2 className="text-sm font-semibold" style={{ fontFamily: "var(--font-family)", color: "var(--text-primary)" }}>
              Skill Editor
            </h2>
            <p className="text-xs mt-1" style={{ fontFamily: "var(--font-family)", color: "var(--text-secondary)" }}>
              Chat skills are loaded as a library — the LLM reads all of them and self-selects which to follow based on the user's query. Create custom skills to extend its capabilities.
            </p>
          </div>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold flex items-center gap-2 cursor-pointer"
            style={{
              backgroundColor: saving ? "rgba(99, 102, 241, 0.6)" : "var(--btn-primary-bg)",
              color: "var(--text-on-primary)",
              borderRadius: "var(--radius-md)",
              fontFamily: "var(--font-family)",
              fontSize: "13px",
              
              border: "none",
              
            }}
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Skill"}
          </button>
        </div>

        <div className="flex-1 grid grid-cols-1 xl:grid-cols-2 overflow-hidden">
          <div className="flex flex-col overflow-hidden" style={{ borderRight: "1px solid var(--border-color)" }}>
            <div className="p-4" style={{ borderBottom: "1px solid var(--border-color)" }}>
              <label
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ fontFamily: "var(--font-family)", color: "var(--text-secondary)",  }}
              >
                Skill Name
              </label>
              {creatingNew ? (
                <input
                  value={newTemplateName}
                  onChange={(e) => setNewTemplateName(e.target.value)}
                  placeholder="e.g. my_custom_skill"
                  className="mt-2 w-full px-3 py-2 text-sm"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--text-primary)",
                    border: "1px solid var(--border-color)",
                    borderRadius: "var(--radius-md)",
                    fontFamily: "var(--font-family)",
                    fontSize: "12px",
                  }}
                />
              ) : (
                <div
                  className="mt-2 flex items-center gap-2 px-3 py-2 text-sm"
                  style={{
                    backgroundColor: "transparent",
                    border: "1px solid var(--border-color)",
                    fontFamily: "var(--font-family)",
                    color: "var(--text-primary)",
                    
                  }}
                >
                  <PencilLine className="h-4 w-4" style={{ color: "var(--accent-brand)" }} />
                  <span className="font-medium">{activeTemplate ?? "Select a skill"}</span>
                </div>
              )}
            </div>

            <div className="p-4 flex-1 overflow-auto">
              <label
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ fontFamily: "var(--font-family)", color: "var(--text-secondary)",  }}
              >
                Skill Instructions (Markdown)
              </label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="mt-2 w-full h-[calc(100%-2rem)] min-h-[320px] p-4 font-mono text-xs leading-6"
                placeholder="Write your skill instructions here. Use {context}, {query}, and {chat_history} as placeholders..."
                style={{
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--text-primary)",
                  border: "1px solid var(--border-color)",
                  borderRadius: "var(--radius-md)",
                  fontFamily: "monospace",
                  fontSize: "12px",
                  lineHeight: "24px",
                }}
              />
            </div>
          </div>

          <div className="flex flex-col overflow-hidden">
            <div className="p-4" style={{ borderBottom: "1px solid var(--border-color)" }}>
              <div className="flex items-center gap-2 text-sm font-semibold" style={{ fontFamily: "var(--font-family)", color: "var(--text-primary)" }}>
                <Eye className="h-4 w-4" style={{ color: "var(--accent-brand)" }} />
                Live Preview
              </div>
              <p className="text-xs mt-1" style={{ fontFamily: "var(--font-family)", color: "var(--text-secondary)" }}>
                Placeholders like {'{context}'}, {'{query}'}, {'{chat_history}'} are provided globally by the RAG pipeline.
              </p>
            </div>

            <div className="flex-1 overflow-auto p-5">
              <div
                className="p-4"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  border: "1px solid var(--border-color)",
                  
                }}
              >
                <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider mb-3" style={{ fontFamily: "var(--font-family)", color: "var(--text-secondary)",  }}>
                  <Sparkles className="h-3.5 w-3.5" style={{ color: "var(--accent-brand)" }} />
                  Skill Preview
                </div>
                <div className="max-w-none text-sm leading-relaxed" style={{ fontFamily: "var(--font-family)", color: "var(--text-secondary)", fontSize: "12px", lineHeight: "1.4" }}>
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{content || "Start typing skill instructions to preview them here."}</ReactMarkdown>
                </div>
              </div>

              <div
                className="mt-4 p-4"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  border: "1px solid var(--border-color)",
                  
                }}
              >
                <div className="text-[11px] uppercase tracking-wider mb-2" style={{ fontFamily: "var(--font-family)", color: "var(--text-secondary)",  }}>
                  Skill Summary
                </div>
                <p className="text-sm leading-relaxed" style={{ fontFamily: "var(--font-family)", color: "var(--text-secondary)", fontSize: "12px", lineHeight: "1.4" }}>
                  {templateSummary}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
