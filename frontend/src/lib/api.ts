import {
  DocumentListResponse,
  DocumentDetailResponse,
  DocumentUploadResponse,
  ChatRequest,
  ChatResponse,
  ConversationHistory,
  SearchRequest,
  SearchResponse,
  PipelineDebugRequest,
  PipelineDebugResponse,
  PromptTemplateInfo,
  HealthCheckResponse,
  VisualizeRequest,
  VisualizeResponse,
  ListProvidersResponse,
  SetApiKeyRequest,
  SetActiveProviderRequest,
} from "@/types";

// Base API URL default to local port 8000 as configured in backend
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api";

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  const defaultHeaders = {
    "Accept": "application/json",
  };

  const config = {
    ...options,
    headers: {
      ...defaultHeaders,
      ...options?.headers,
    },
  };

  try {
    const response = await fetch(url, config);
    
    if (!response.ok) {
      let errorMessage = "An error occurred while calling the server.";
      try {
        const errorData = await response.json();
        errorMessage = errorData?.detail || errorMessage;
      } catch {
        // Fallback if response is not JSON
        errorMessage = response.statusText || errorMessage;
      }
      throw new ApiError(errorMessage, response.status);
    }
    
    // For endpoints that return empty content (like delete)
    if (response.status === 204) {
      return {} as T;
    }
    
    return await response.json() as T;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    logger_error(error);
    throw new Error("Failed to connect to the backend server. Please verify it is running.");
  }
}

function logger_error(error: unknown) {
  console.error("API Call error:", error);
}

export const api = {
  // --- HEALTH ---
  async getHealth(): Promise<HealthCheckResponse> {
    return request<HealthCheckResponse>("/health");
  },

  // --- DOCUMENTS ---
  async listDocuments(): Promise<DocumentListResponse> {
    return request<DocumentListResponse>("/documents");
  },

  async getDocument(id: string): Promise<DocumentDetailResponse> {
    return request<DocumentDetailResponse>(`/documents/${id}`);
  },

  async uploadFile(file: File): Promise<DocumentUploadResponse> {
    const formData = new FormData();
    formData.append("file", file);
    return request<DocumentUploadResponse>("/documents/upload", {
      method: "POST",
      body: formData,
      // Let browser set content-type for multipart form data
    });
  },

  async uploadUrl(url: string): Promise<DocumentUploadResponse> {
    return request<DocumentUploadResponse>("/documents/url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
  },

  async deleteDocument(id: string): Promise<{ message: string }> {
    return request<{ message: string }>(`/documents/${id}`, {
      method: "DELETE",
    });
  },

  // --- CHAT ---
  async sendChatMessage(payload: ChatRequest): Promise<ChatResponse> {
    return request<ChatResponse>("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  async listConversations(): Promise<ConversationHistory[]> {
    return request<ConversationHistory[]>("/chat/conversations");
  },

  async getConversation(id: string): Promise<ConversationHistory> {
    return request<ConversationHistory>(`/chat/conversations/${id}`);
  },

  async deleteConversation(id: string): Promise<{ message: string }> {
    return request<{ message: string }>(`/chat/conversations/${id}`, {
      method: "DELETE",
    });
  },

  // --- SEARCH ---
  async search(payload: SearchRequest): Promise<SearchResponse> {
    return request<SearchResponse>("/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  // --- PIPELINE ---
  async debugPipeline(payload: PipelineDebugRequest): Promise<PipelineDebugResponse> {
    return request<PipelineDebugResponse>("/pipeline/debug", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  // --- PROMPTS ---
  async listPrompts(): Promise<PromptTemplateInfo[]> {
    return request<PromptTemplateInfo[]>("/prompts");
  },

  async getPrompt(name: string): Promise<{ name: string; content: string }> {
    return request<{ name: string; content: string }>(`/prompts/${name}`);
  },

  async createPrompt(name: string, content: string): Promise<{ message: string }> {
    return request<{ message: string }>(`/prompts/${name}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    });
  },

  async updatePrompt(name: string, content: string): Promise<{ message: string }> {
    return request<{ message: string }>(`/prompts/${name}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    });
  },

  async deletePrompt(name: string): Promise<{ message: string }> {
    return request<{ message: string }>(`/prompts/${name}`, {
      method: "DELETE",
    });
  },

  // --- VISUALIZATION ---
  async visualize(payload: VisualizeRequest): Promise<VisualizeResponse> {
    return request<VisualizeResponse>("/visualize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  // --- PROVIDERS ---
  async listProviders(): Promise<ListProvidersResponse> {
    return request<ListProvidersResponse>("/providers");
  },

  async setApiKey(provider: string, payload: SetApiKeyRequest): Promise<{ message: string }> {
    return request<{ message: string }>(`/providers/${provider}/api-key`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  async deleteApiKey(provider: string): Promise<{ message: string }> {
    return request<{ message: string }>(`/providers/${provider}/api-key`, {
      method: "DELETE",
    });
  },

  async listModels(provider: string): Promise<{ models: string[] }> {
    return request<{ models: string[] }>(`/providers/${provider}/models`);
  },

  async setActiveProvider(payload: SetActiveProviderRequest): Promise<{ message: string }> {
    return request<{ message: string }>("/providers/active", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  async getActiveProvider(): Promise<{ provider: string; model: string }> {
    return request<{ provider: string; model: string }>("/providers/active");
  },

  // Helper to resolve WS url
  getWebSocketUrl(conversationId: string): string {
    const wsBaseUrl = API_BASE_URL.replace(/^http/, "ws");
    return `${wsBaseUrl}/chat/ws/${conversationId}`;
  }
};
