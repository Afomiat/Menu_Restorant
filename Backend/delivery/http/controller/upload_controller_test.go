package controller

import (
	"bytes"
	"context"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"menu-backend/delivery/http/middleware"
	"menu-backend/domain"
	"menu-backend/repository"
	"menu-backend/usecase"
)

type stubTenantRepo struct {
	domain.TenantRepository
	tenant *domain.Tenant
}

func (s *stubTenantRepo) GetByID(_ context.Context, _ uuid.UUID) (*domain.Tenant, error) {
	return s.tenant, nil
}

type stubUploadRepo struct{}

func (s *stubUploadRepo) SignUpload(_ context.Context, _ string, _ int64) (*domain.SignedUploadParams, error) {
	return nil, nil
}

type stubMediaStorage struct {
	name       string
	configured bool
	url        string
	err        error
	lastPath   string
	lastType   string
	lastData   []byte
}

func (s *stubMediaStorage) Name() string     { return s.name }
func (s *stubMediaStorage) IsConfigured() bool { return s.configured }
func (s *stubMediaStorage) Upload(_ context.Context, objectPath, contentType string, data []byte) (string, error) {
	s.lastPath = objectPath
	s.lastType = contentType
	s.lastData = data
	if s.err != nil {
		return "", s.err
	}
	if s.url != "" {
		return s.url, nil
	}
	return "https://proj.supabase.co/storage/v1/object/public/menu-images/" + objectPath, nil
}

func newMultipartUploadReq(t *testing.T, fieldName, filename, folder string, payload []byte) *http.Request {
	t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	if folder != "" {
		if err := mw.WriteField("folder", folder); err != nil {
			t.Fatal(err)
		}
	}
	fw, err := mw.CreateFormFile(fieldName, filename)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := fw.Write(payload); err != nil {
		t.Fatal(err)
	}
	if err := mw.Close(); err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/v1/admin/uploads", &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	return req
}

func TestUploadImage_UsesSupabaseInProductionWhenConfigured(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tenantID := uuid.New()
	supa := &stubMediaStorage{name: "supabase", configured: true}
	uc := usecase.NewUploadUsecase(
		&stubTenantRepo{tenant: &domain.Tenant{ID: tenantID, Slug: "demo-pro"}},
		&stubUploadRepo{},
		supa,
		repository.NewLocalDiskStorageRepository(t.TempDir()),
		"production",
	)
	ctrl := NewUploadController(uc)

	r := gin.New()
	r.POST("/api/v1/admin/uploads", func(c *gin.Context) {
		c.Set(middleware.TenantIDContextKey, tenantID)
		ctrl.UploadImage(c)
	})

	pngBytes := []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0, 0, 0, 13, 'I', 'H', 'D', 'R'}
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, newMultipartUploadReq(t, "file", "logo.png", "branding", pngBytes))

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if supa.lastType != "image/png" {
		t.Fatalf("expected image/png, got %q", supa.lastType)
	}
	if !strings.HasPrefix(supa.lastPath, "azai/tenants/demo-pro/branding/") || !strings.HasSuffix(supa.lastPath, ".png") {
		t.Fatalf("unexpected object path: %q", supa.lastPath)
	}

	var resp struct {
		Data domain.UploadedMedia `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if resp.Data.Storage != "supabase" || !strings.Contains(resp.Data.URL, "supabase.co/storage/v1/object/public/menu-images/") {
		t.Fatalf("unexpected response: %+v", resp.Data)
	}
}

func TestUploadImage_FallsBackToLocalDiskInDevelopment(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tenantID := uuid.New()
	tmpDir := t.TempDir()
	uc := usecase.NewUploadUsecase(
		&stubTenantRepo{tenant: &domain.Tenant{ID: tenantID, Slug: "demo-pro"}},
		&stubUploadRepo{},
		&stubMediaStorage{name: "supabase", configured: false},
		repository.NewLocalDiskStorageRepository(tmpDir),
		"development",
	)
	ctrl := NewUploadController(uc)

	r := gin.New()
	r.POST("/api/v1/admin/uploads", func(c *gin.Context) {
		c.Set(middleware.TenantIDContextKey, tenantID)
		ctrl.UploadImage(c)
	})

	pngBytes := []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0, 0, 0, 13, 'I', 'H', 'D', 'R'}
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, newMultipartUploadReq(t, "file", "banner.png", "branding", pngBytes))

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var resp struct {
		Data domain.UploadedMedia `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if resp.Data.Storage != "local" || !strings.HasPrefix(resp.Data.URL, "/uploads/azai/tenants/demo-pro/branding/") {
		t.Fatalf("unexpected response: %+v", resp.Data)
	}
	rel := strings.TrimPrefix(resp.Data.URL, "/uploads/")
	if _, err := os.Stat(filepath.Join(tmpDir, filepath.FromSlash(rel))); err != nil {
		t.Fatalf("expected file on disk: %v", err)
	}
}

func TestUploadImage_RejectsScriptedSVGAndUnconfiguredProduction(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tenantID := uuid.New()
	tenantRepo := &stubTenantRepo{tenant: &domain.Tenant{ID: tenantID, Slug: "demo-pro"}}

	// 1. Rejects scripted SVG
	devUC := usecase.NewUploadUsecase(tenantRepo, &stubUploadRepo{}, nil, repository.NewLocalDiskStorageRepository(t.TempDir()), "development")
	devCtrl := NewUploadController(devUC)
	rDev := gin.New()
	rDev.POST("/api/v1/admin/uploads", func(c *gin.Context) {
		c.Set(middleware.TenantIDContextKey, tenantID)
		devCtrl.UploadImage(c)
	})
	rec := httptest.NewRecorder()
	rDev.ServeHTTP(rec, newMultipartUploadReq(t, "file", "bad.svg", "branding", []byte(`<svg><script>alert(1)</script></svg>`)))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for scripted svg, got %d", rec.Code)
	}

	// 2. Rejects production upload when Supabase Storage is not configured
	prodUC := usecase.NewUploadUsecase(tenantRepo, &stubUploadRepo{}, &stubMediaStorage{name: "supabase", configured: false}, repository.NewLocalDiskStorageRepository(t.TempDir()), "production")
	prodCtrl := NewUploadController(prodUC)
	rProd := gin.New()
	rProd.POST("/api/v1/admin/uploads", func(c *gin.Context) {
		c.Set(middleware.TenantIDContextKey, tenantID)
		prodCtrl.UploadImage(c)
	})
	recProd := httptest.NewRecorder()
	rProd.ServeHTTP(recProd, newMultipartUploadReq(t, "file", "logo.png", "branding", []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}))
	if recProd.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 in production without Supabase keys, got %d", recProd.Code)
	}
}
