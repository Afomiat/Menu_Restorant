package domain

import (
	"context"

	"github.com/google/uuid"
)

type SignedUploadParams struct {
	Signature string `json:"signature"`
	Timestamp int64  `json:"timestamp"`
	APIKey    string `json:"api_key"`
	CloudName string `json:"cloud_name"`
	Folder    string `json:"folder"`
}

type UploadedMedia struct {
	URL     string `json:"url"`
	Storage string `json:"storage"`
}

// UploadRepository defines the storage adapter contract for signing Cloudinary uploads.
type UploadRepository interface {
	SignUpload(ctx context.Context, folder string, timestamp int64) (*SignedUploadParams, error)
}

// MediaStorageRepository persists uploaded image bytes and returns their public URL.
type MediaStorageRepository interface {
	Name() string
	IsConfigured() bool
	Upload(ctx context.Context, objectPath, contentType string, data []byte) (string, error)
}

type UploadUsecase interface {
	ResolveUploadFolder(ctx context.Context, tenantID uuid.UUID, subfolder string) (string, error)
	GenerateUploadSignature(ctx context.Context, tenantID uuid.UUID, subfolder string) (*SignedUploadParams, error)
	UploadImage(ctx context.Context, tenantID uuid.UUID, subfolder, contentType, ext string, data []byte) (*UploadedMedia, error)
}

