"""
Security middleware module.

Defines HTTP security headers middleware and configures the API rate limiter.
"""

import time
import logging
from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from slowapi import Limiter
from slowapi.util import get_remote_address

logger = logging.getLogger(__name__)

# Initialize rate limiter
limiter = Limiter(key_func=get_remote_address, default_limits=["60 per minute"])


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """
    Middleware that adds security headers to all responses.
    
    Enforces rules from the secure web backend guidelines:
    - X-Content-Type-Options: nosniff
    - X-Frame-Options: DENY (anti-clickjacking)
    - Content-Security-Policy: frame-ancestors 'self' / default-src 'self'
    - Cache-Control: no-store (for data APIs)
    """

    async def dispatch(self, request: Request, call_next) -> Response:
        response: Response = await call_next(request)
        
        # Prevent MIME type sniffing
        response.headers["X-Content-Type-Options"] = "nosniff"
        
        # Clickjacking protection
        response.headers["X-Frame-Options"] = "DENY"
        
        # Strict Content Security Policy
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; "
            "frame-ancestors 'none'; "
            "object-src 'none'; "
            "base-uri 'self';"
        )
        
        # API Cache control: do not cache API data responses
        if request.url.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
            response.headers["Pragma"] = "no-cache"

        return response


class RequestLoggingMiddleware(BaseHTTPMiddleware):
    """Middleware for detailed request/response performance logging."""

    async def dispatch(self, request: Request, call_next) -> Response:
        start_time = time.time()
        
        # Exclude health check and metrics from noisy logging
        is_noiseless = request.url.path in ("/api/health", "/health")
        
        if not is_noiseless:
            logger.info("Request started: %s %s", request.method, request.url.path)
            
        try:
            response = await call_next(request)
            process_time_ms = (time.time() - start_time) * 1000
            
            if not is_noiseless:
                logger.info(
                    "Request finished: %s %s - status %d - took %.2fms",
                    request.method,
                    request.url.path,
                    response.status_code,
                    process_time_ms,
                )
            return response
        except Exception as e:
            process_time_ms = (time.time() - start_time) * 1000
            logger.exception(
                "Request failed: %s %s - exception %s - took %.2fms",
                request.method,
                request.url.path,
                str(e),
                process_time_ms,
            )
            # Rethrow to let FastAPI exception handlers manage the response
            raise e
