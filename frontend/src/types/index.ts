/**
 * TypeScript definitions mirroring backend Pydantic models.
 */

export enum DocumentFormat {
  PDF = "pdf",
  DOCX = "docx",
  MARKDOWN = "md",
  TEXT = "txt",
  CSV = "csv",
  HTML = "html",
  URL = "url",
  XLSX = "xlsx"
}

export enum DocumentStatus {
  UPLOADING = "uploading",
  PARSING = "parsing",
  CHUNKING = "chunking",
  GENERATING_METADATA = "generating_metadata",
  EMBEDDING = "embedding",
  INDEXING = "indexing",
  INDEXED = "indexed",
  ERROR = "error"
}

export interface DocumentMetadata {
  title: string;
  summary: string;
  category: string;
  subcategory: string;
  keywords: string[];
  tags: string[];
  topics: string[];
  domain: string;
  language: string;
  entities: string[];
  document_type: string;
  source: string;
  creation_date: string;
  additional_attributes: Record<string, unknown>;
}

export interface Document {
  id: string;
  original_filename: string;
  stored_filename: string;
  format: DocumentFormat;
  file_size: number;
  status: DocumentStatus;
  chunk_count: number;
  metadata?: DocumentMetadata;
  upload_date: string; // ISO String
  processing_time_ms: number;
  error_message: string;
  raw_text_preview: string;
  has_tabular_data: boolean;
}

export interface DocumentUploadResponse {
  document_id: string;
  status: DocumentStatus;
  message: string;
}

export interface DocumentListResponse {
  documents: Document[];
  total: number;
}

export interface ChunkResponse {
  chunk_id: string;
  chunk_index: number;
  text: string;
  section_heading: string;
  token_count: number;
  has_embedding: boolean;
  has_table_data: boolean;
}

export interface DocumentDetailResponse {
  document: Document;
  chunks: ChunkResponse[];
  metadata_markdown: string;
  table_data: TableData[];
}

export enum MessageRole {
  USER = "user",
  ASSISTANT = "assistant",
  SYSTEM = "system"
}

export interface Citation {
  document_id: string;
  document_title: string;
  chunk_id: string;
  chunk_text: string;
  chunk_index: number;
  section_heading: string;
  score: number;
  has_table_data: boolean;
}

export interface ChatMessage {
  role: MessageRole;
  content: string;
  timestamp: string; // ISO String
  citations: Citation[];
}

export interface ChatRequest {
  message: string;
  conversation_id?: string;
  top_k?: number;
  enable_reranking?: boolean;
  prompt_template?: string;
}

export interface ChatDebugInfo {
  retrieval_time_ms: number;
  llm_time_ms: number;
  total_time_ms: number;
  chunks_retrieved: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  prompt_template_used: string;
  constructed_prompt_preview: string;
  model_used: string;
}

export interface ChatResponse {
  message: string;
  conversation_id: string;
  citations: Citation[];
  debug?: ChatDebugInfo;
}

export interface ConversationHistory {
  conversation_id: string;
  messages: ChatMessage[];
  created_at: string;
}

export interface PipelineDebugRequest {
  query: string;
  top_k?: number;
  prompt_template?: string;
}

export interface PipelineStage {
  stage_name: string;
  stage_index: number;
  input_data: Record<string, unknown>;
  output_data: Record<string, unknown>;
  duration_ms: number;
  status: string;
  error: string;
}

export interface PipelineDebugResponse {
  stages: PipelineStage[];
  final_response: string;
  total_time_ms: number;
  citations: Citation[];
}

export interface SearchRequest {
  query: string;
  top_k?: number;
  category?: string;
  tags?: string[];
  domain?: string;
  document_ids?: string[];
  enable_reranking?: boolean;
}

export interface SearchResult {
  chunk_id: string;
  document_id: string;
  document_title: string;
  text: string;
  section_heading: string;
  score: number;
  metadata_text: string;
  chunk_index: number;
}

export interface SearchDebugInfo {
  query_embedding_time_ms: number;
  vector_search_time_ms: number;
  reranking_time_ms: number;
  total_vectors_searched: number;
  filters_applied: Record<string, unknown>;
  embedding_dimension: number;
}

export interface SearchResponse {
  results: SearchResult[];
  total_results: number;
  query: string;
  search_time_ms: number;
  debug?: SearchDebugInfo;
}

export interface PromptTemplateInfo {
  name: string;
  filename: string;
  description: string;
  size: number;
  is_chat_skill: boolean;
}

export interface HealthCheckResponse {
  status: "healthy" | "degraded";
  services: {
    qdrant: string;
    ollama: string;
  };
}

export interface TableData {
  headers: string[];
  rows: string[][];
  caption: string;
}

export interface VisualizeRequest {
  table_data: TableData;
  user_prompt: string;
  document_title: string;
}

export interface VisualizeResponse {
  image_base64: string;
  code_generated: string;
  error: string;
}

export type ProviderType = "groq" | "openai" | "anthropic" | "gemini";

export interface ProviderConfig {
  provider: ProviderType;
  api_key: string;
  active: boolean;
  model: string;
  models: string[];
}

export interface ProviderStatusResponse {
  provider: ProviderType;
  label: string;
  has_key: boolean;
  active: boolean;
  model: string;
  models: string[];
}

export interface ListProvidersResponse {
  providers: ProviderStatusResponse[];
  active_provider: string;
  active_model: string;
}

export interface SetApiKeyRequest {
  api_key: string;
}

export interface SetActiveProviderRequest {
  provider: ProviderType;
  model?: string;
}

export interface ChatRequest {
  message: string;
  conversation_id?: string;
  top_k?: number;
  enable_reranking?: boolean;
  prompt_template?: string;
  provider?: ProviderType;
  model?: string;
}
