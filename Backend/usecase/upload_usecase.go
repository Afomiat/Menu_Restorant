package usecase

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"menu-backend/domain"
)

type uploadUsecase struct {
	tenantRepo     domain.TenantRepository
	uploadRepo     domain.UploadRepository
	primaryStorage domain.MediaStorageRepository
	localStorage   domain.MediaStorageRepository
	environment    string
}

func NewUploadUsecase(
	tenantRepo domain.TenantRepository,
	uploadRepo domain.UploadRepository,
	primaryStorage domain.MediaStorageRepository,
	localStorage domain.MediaStorageRepository,
	environment string,
) domain.UploadUsecase {
	return &uploadUsecase{
		tenantRepo:     tenantRepo,
		uploadRepo:     uploadRepo,
		primaryStorage: primaryStorage,
		localStorage:   localStorage,
		environment:    environment,
	}
}

func (u *uploadUsecase) ResolveUploadFolder(ctx context.Context, tenantID uuid.UUID, subfolder string) (string, error) {
	// 1. Verify tenant exists in database via TenantRepository
	tenant, err := u.tenantRepo.GetByID(ctx, tenantID)
	if err != nil || tenant == nil {
		return "", errors.New("restaurant tenant not found")
	}

	cleanSubfolder := strings.TrimSpace(subfolder)
	cleanSubfolder = strings.ReplaceAll(cleanSubfolder, "..", "")
	cleanSubfolder = strings.ReplaceAll(cleanSubfolder, "\\", "")
	cleanSubfolder = strings.Trim(cleanSubfolder, "/")
	if cleanSubfolder == "" || strings.Contains(cleanSubfolder, "/") {
		cleanSubfolder = "dishes"
	}

	// Multi-tenant folder scoping: azai/tenants/{tenant_slug}/{subfolder}
	return fmt.Sprintf("azai/tenants/%s/%s", tenant.Slug, cleanSubfolder), nil
}

func (u *uploadUsecase) GenerateUploadSignature(ctx context.Context, tenantID uuid.UUID, subfolder string) (*domain.SignedUploadParams, error) {
	folder, err := u.ResolveUploadFolder(ctx, tenantID, subfolder)
	if err != nil {
		return nil, err
	}
	timestamp := time.Now().Unix()

	// 2. Delegate cryptographic signature generation to the UploadRepository adapter
	return u.uploadRepo.SignUpload(ctx, folder, timestamp)
}

func (u *uploadUsecase) UploadImage(ctx context.Context, tenantID uuid.UUID, subfolder, contentType, ext string, data []byte) (*domain.UploadedMedia, error) {
	folder, err := u.ResolveUploadFolder(ctx, tenantID, subfolder)
	if err != nil {
		return nil, err
	}

	objectPath := folder + "/" + uuid.New().String() + ext

	// Production and configured dev environments upload straight to persistent cloud storage (Supabase Storage).
	if u.primaryStorage != nil && u.primaryStorage.IsConfigured() {
		url, err := u.primaryStorage.Upload(ctx, objectPath, contentType, data)
		if err != nil {
			return nil, err
		}
		return &domain.UploadedMedia{URL: url, Storage: u.primaryStorage.Name()}, nil
	}

	if strings.EqualFold(strings.TrimSpace(u.environment), "production") {
		return nil, errors.New("supabase storage credentials are not configured on the server")
	}

	if u.localStorage == nil || !u.localStorage.IsConfigured() {
		return nil, errors.New("no media storage backend is configured")
	}

	url, err := u.localStorage.Upload(ctx, objectPath, contentType, data)
	if err != nil {
		return nil, err
	}
	return &domain.UploadedMedia{URL: url, Storage: u.localStorage.Name()}, nil
}
