package middleware

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

// SecurityHeadersMiddleware adds standard OWASP defense headers to every HTTP response
func SecurityHeadersMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("X-Frame-Options", "DENY")
		c.Header("Referrer-Policy", "strict-origin-when-cross-origin")
		c.Header("X-XSS-Protection", "1; mode=block")
		c.Next()
	}
}

// MaxBodySizeMiddleware limits the maximum request body size to prevent memory exhaustion attacks
func MaxBodySizeMiddleware(maxBytes int64) gin.HandlerFunc {
	return func(c *gin.Context) {
		// Image upload routes enforce their own 6MB multipart cap.
		if c.Request.Body != nil &&
			c.Request.URL.Path != "/api/v1/admin/uploads" &&
			c.Request.URL.Path != "/api/v1/admin/uploads/local" {
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxBytes)
		}
		c.Next()
	}
}
