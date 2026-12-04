package repository

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"menu-backend/config"
	"menu-backend/domain"
)

type supabaseStorageRepository struct {
	baseURL    string
	serviceKey string
	bucket     string
	client     *http.Client
}

// NewSupabaseStorageRepository uploads images to a public Supabase Storage bucket via REST API.
func NewSupabaseStorageRepository(cfg *config.Config) domain.MediaStorageRepository {
	bucket := strings.TrimSpace(cfg.SupabaseStorageBucket)
	if bucket == "" {
		bucket = "menu-images"
	}
	return &supabaseStorageRepository{
		baseURL:    strings.TrimRight(strings.TrimSpace(cfg.SupabaseURL), "/"),
		serviceKey: strings.TrimSpace(cfg.SupabaseServiceRoleKey),
		bucket:     bucket,
		client:     &http.Client{Timeout: 15 * time.Second},
	}
}

func (r *supabaseStorageRepository) Name() string {
	return "supabase"
}

func (r *supabaseStorageRepository) IsConfigured() bool {
	return r.baseURL != "" && r.serviceKey != "" && r.bucket != ""
}

func (r *supabaseStorageRepository) Upload(ctx context.Context, objectPath, contentType string, data []byte) (string, error) {
	if !r.IsConfigured() {
		return "", errors.New("supabase storage credentials are not configured on the server")
	}

	cleanPath := strings.TrimLeft(objectPath, "/")
	escapedPath := escapeObjectPath(cleanPath)
	bucketEscaped := url.PathEscape(r.bucket)
	endpoint := fmt.Sprintf("%s/storage/v1/object/%s/%s", r.baseURL, bucketEscaped, escapedPath)

	status, body, err := r.postObject(ctx, endpoint, contentType, data)
	if err != nil {
		return "", err
	}

	// Auto-create the public bucket once if it has not been initialized yet.
	if (status == http.StatusNotFound || status == http.StatusBadRequest) && strings.Contains(strings.ToLower(body), "bucket") {
		if ensureErr := r.ensurePublicBucket(ctx); ensureErr == nil {
			status, body, err = r.postObject(ctx, endpoint, contentType, data)
			if err != nil {
				return "", err
			}
		}
	}

	if status < 200 || status >= 300 {
		return "", fmt.Errorf("supabase storage upload failed (status %d): %s", status, extractStorageMessage(body))
	}

	return fmt.Sprintf("%s/storage/v1/object/public/%s/%s", r.baseURL, bucketEscaped, escapedPath), nil
}

func (r *supabaseStorageRepository) postObject(ctx context.Context, endpoint, contentType string, data []byte) (int, string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(data))
	if err != nil {
		return 0, "", err
	}
	req.Header.Set("Authorization", "Bearer "+r.serviceKey)
	req.Header.Set("apikey", r.serviceKey)
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("x-upsert", "true")

	resp, err := r.client.Do(req)
	if err != nil {
		return 0, "", fmt.Errorf("failed to reach supabase storage: %w", err)
	}
	defer resp.Body.Close()

	respBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	return resp.StatusCode, string(respBytes), nil
}

func (r *supabaseStorageRepository) ensurePublicBucket(ctx context.Context) error {
	payload, _ := json.Marshal(map[string]any{
		"id":     r.bucket,
		"name":   r.bucket,
		"public": true,
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, r.baseURL+"/storage/v1/bucket", bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+r.serviceKey)
	req.Header.Set("apikey", r.serviceKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := r.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 200 && resp.StatusCode < 300 || resp.StatusCode == http.StatusConflict {
		return nil
	}
	return fmt.Errorf("failed to ensure supabase bucket (status %d)", resp.StatusCode)
}

func escapeObjectPath(path string) string {
	parts := strings.Split(path, "/")
	for i, part := range parts {
		parts[i] = url.PathEscape(part)
	}
	return strings.Join(parts, "/")
}

func extractStorageMessage(body string) string {
	var parsed struct {
		Message string `json:"message"`
		Error   string `json:"error"`
	}
	if json.Unmarshal([]byte(body), &parsed) == nil {
		if parsed.Message != "" {
			return parsed.Message
		}
		if parsed.Error != "" {
			return parsed.Error
		}
	}
	trimmed := strings.TrimSpace(body)
	if trimmed == "" {
		return "unknown storage error"
	}
	return trimmed
}

type localDiskStorageRepository struct {
	rootDir string
}

// NewLocalDiskStorageRepository stores uploaded images on local disk for development without cloud credentials.
func NewLocalDiskStorageRepository(rootDir string) domain.MediaStorageRepository {
	if strings.TrimSpace(rootDir) == "" {
		rootDir = "uploads"
	}
	return &localDiskStorageRepository{rootDir: rootDir}
}

func (r *localDiskStorageRepository) Name() string {
	return "local"
}

func (r *localDiskStorageRepository) IsConfigured() bool {
	return strings.TrimSpace(r.rootDir) != ""
}

func (r *localDiskStorageRepository) Upload(_ context.Context, objectPath, _ string, data []byte) (string, error) {
	cleanPath := strings.TrimLeft(objectPath, "/")
	diskPath := filepath.Join(r.rootDir, filepath.FromSlash(cleanPath))
	if err := os.MkdirAll(filepath.Dir(diskPath), 0o755); err != nil {
		return "", fmt.Errorf("failed to prepare local upload storage: %w", err)
	}
	if err := os.WriteFile(diskPath, data, 0o644); err != nil {
		return "", fmt.Errorf("failed to save uploaded image: %w", err)
	}
	return "/uploads/" + cleanPath, nil
}
