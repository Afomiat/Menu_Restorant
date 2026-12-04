package controller

import (
	"bytes"
	"io"
	"net/http"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
	"menu-backend/delivery/http/middleware"
	"menu-backend/domain"
)

const (
	maxImageUploadBytes     = 5 << 20 // 5MB image ceiling (matches UI validator)
	maxMultipartUploadBytes = 6 << 20 // 6MB multipart envelope headroom
)

var unsafeSVGPattern = regexp.MustCompile(`(?is)<\s*script|javascript:|on[a-z]+\s*=`)

type UploadController struct {
	uploadUsecase domain.UploadUsecase
}

func NewUploadController(uploadUsecase domain.UploadUsecase) *UploadController {
	return &UploadController{uploadUsecase: uploadUsecase}
}

type CloudinarySignRequest struct {
	Folder string `json:"folder"` // e.g. "dishes", "branding"
}

// SignCloudinaryUpload handles POST /api/v1/admin/uploads/cloudinary-sign
func (ctrl *UploadController) SignCloudinaryUpload(c *gin.Context) {
	tenantID, ok := middleware.GetTenantIDFromContext(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "restaurant tenant identification missing"})
		return
	}

	var req CloudinarySignRequest
	_ = c.ShouldBindJSON(&req)

	params, err := ctrl.uploadUsecase.GenerateUploadSignature(c.Request.Context(), tenantID, req.Folder)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data": params,
	})
}

// UploadImage handles POST /api/v1/admin/uploads (Supabase Storage in production, local disk fallback in dev).
func (ctrl *UploadController) UploadImage(c *gin.Context) {
	tenantID, ok := middleware.GetTenantIDFromContext(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "restaurant tenant identification missing"})
		return
	}

	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxMultipartUploadBytes)
	fileHeader, err := c.FormFile("file")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "image file is required (max 5MB)"})
		return
	}
	if fileHeader.Size <= 0 || fileHeader.Size > maxImageUploadBytes {
		c.JSON(http.StatusBadRequest, gin.H{"error": "image file must be between 1 byte and 5MB"})
		return
	}

	src, err := fileHeader.Open()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "failed to read uploaded image"})
		return
	}
	defer src.Close()

	data, err := io.ReadAll(io.LimitReader(src, maxImageUploadBytes+1))
	if err != nil || int64(len(data)) > maxImageUploadBytes {
		c.JSON(http.StatusBadRequest, gin.H{"error": "image file exceeds 5MB limit"})
		return
	}

	contentType, ext, ok := detectAllowedImageType(data, fileHeader.Filename)
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "unsupported image format (use PNG, JPG, WEBP, GIF, or clean SVG)"})
		return
	}

	uploaded, err := ctrl.uploadUsecase.UploadImage(c.Request.Context(), tenantID, c.PostForm("folder"), contentType, ext, data)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data": uploaded,
	})
}

func detectAllowedImageType(data []byte, originalName string) (contentType string, ext string, ok bool) {
	mimeType := http.DetectContentType(data)
	switch mimeType {
	case "image/jpeg":
		return "image/jpeg", ".jpg", true
	case "image/png":
		return "image/png", ".png", true
	case "image/webp":
		return "image/webp", ".webp", true
	case "image/gif":
		return "image/gif", ".gif", true
	}

	if strings.EqualFold(filepath.Ext(originalName), ".svg") && strings.HasPrefix(mimeType, "text/") {
		lower := bytes.ToLower(data)
		if bytes.Contains(lower, []byte("<svg")) && !unsafeSVGPattern.Match(data) {
			return "image/svg+xml", ".svg", true
		}
	}
	return "", "", false
}
