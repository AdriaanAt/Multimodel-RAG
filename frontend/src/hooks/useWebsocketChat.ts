import { useState, useEffect, useRef, useCallback } from "react";
import { api } from "@/lib/api";
import { Citation } from "@/types";

export interface UseWebsocketChatProps {
  conversationId: string;
  onMessageReceived?: (content: string, citations: Citation[]) => void;
  onStatusChange?: (status: string) => void;
}

export function useWebsocketChat({
  conversationId,
  onMessageReceived,
  onStatusChange,
}: UseWebsocketChatProps) {
  const [isConnected, setIsConnected] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamedResponse, setStreamedResponse] = useState("");
  const [citations, setCitations] = useState<Citation[]>([]);
  const [statusText, setStatusText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const socketRef = useRef<WebSocket | null>(null);
  const accumulatedResponseRef = useRef("");

  // Clean up WebSocket on unmount
  useEffect(() => {
    return () => {
      if (socketRef.current) {
        socketRef.current.close();
      }
    };
  }, []);

  const connect = useCallback(() => {
    if (socketRef.current && (socketRef.current.readyState === WebSocket.OPEN || socketRef.current.readyState === WebSocket.CONNECTING)) {
      return Promise.resolve(socketRef.current);
    }

    return new Promise<WebSocket>((resolve, reject) => {
      const url = api.getWebSocketUrl(conversationId);
      const ws = new WebSocket(url);
      socketRef.current = ws;

      ws.onopen = () => {
        setIsConnected(true);
        setError(null);
        resolve(ws);
      };

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          
          switch (message.type) {
            case "status":
              setStatusText(message.data);
              if (onStatusChange) onStatusChange(message.data);
              break;
              
            case "citations":
              setCitations(message.data);
              break;
              
            case "token":
              accumulatedResponseRef.current += message.data;
              setStreamedResponse(accumulatedResponseRef.current);
              break;
              
            case "done":
              setIsStreaming(false);
              setStatusText("");
              if (onMessageReceived) {
                onMessageReceived(accumulatedResponseRef.current, citations);
              }
              break;
              
            case "error":
              setError(message.data);
              setIsStreaming(false);
              break;
              
            default:
              console.warn("Unknown socket message type:", message.type);
          }
        } catch (e) {
          console.error("Failed to parse WebSocket message:", e);
        }
      };

      ws.onerror = (err) => {
        console.error("WebSocket error:", err);
        setError("WebSocket connection failed.");
        setIsConnected(false);
        setIsStreaming(false);
        reject(err);
      };

      ws.onclose = () => {
        setIsConnected(false);
        setIsStreaming(false);
        socketRef.current = null;
      };
    });
  }, [conversationId, onMessageReceived, onStatusChange, citations]);

  const sendMessage = useCallback(
    async (
      messageText: string,
      options?: { 
        top_k?: number; 
        enable_reranking?: boolean; 
        provider?: string;
        model?: string;
      }
    ) => {
      setError(null);
      setStreamedResponse("");
      setCitations([]);
      setStatusText("Connecting...");
      setIsStreaming(true);
      accumulatedResponseRef.current = "";

      try {
        let ws = socketRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) {
          ws = await connect();
        }

        const payload = {
          message: messageText,
          top_k: options?.top_k ?? 5,
          enable_reranking: options?.enable_reranking ?? false,
          provider: options?.provider,
          model: options?.model,
        };

        ws.send(JSON.stringify(payload));
      } catch (err) {
        console.error("Error sending message via WebSocket:", err);
        setError("Failed to connect to chat stream. Please retry.");
        setIsStreaming(false);
        setStatusText("");
      }
    },
    [connect]
  );

  const disconnect = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.close();
      socketRef.current = null;
    }
    setIsConnected(false);
    setIsStreaming(false);
  }, []);

  return {
    isConnected,
    isStreaming,
    streamedResponse,
    citations,
    statusText,
    error,
    sendMessage,
    disconnect,
    connect,
  };
}
