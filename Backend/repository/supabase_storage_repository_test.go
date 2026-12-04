package repository

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"

	"menu-backend/config"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func jsonResponse(status int, body string) *http.Response {
	return &http.Response{
		StatusCode: status,
		Header:     make(http.Header),
		Body:       io.NopCloser(strings.NewReader(body)),
	}
}

func TestSupabaseStorageRepository_UploadsAndCreatesMissingBucket(t *testing.T) {
	var mu sync.Mutex
	var calls []string
	var createdBucket bool
	var gotAuth, gotAPIKey, gotContentType, gotUpsert string
	var gotBody []byte

	baseURL := "https://example.supabase.co"
	repo := NewSupabaseStorageRepository(&config.Config{
		SupabaseURL:            baseURL,
		SupabaseServiceRoleKey: "test-service-role-key",
		SupabaseStorageBucket:  "menu-images",
	}).(*supabaseStorageRepository)

	repo.client = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			mu.Lock()
			defer mu.Unlock()
			calls = append(calls, r.Method+" "+r.URL.Path)

			if r.URL.Path == "/storage/v1/bucket" && r.Method == http.MethodPost {
				var payload map[string]any
				if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
					t.Fatal(err)
				}
				if payload["id"] != "menu-images" || payload["public"] != true {
					t.Fatalf("unexpected bucket payload: %+v", payload)
				}
				createdBucket = true
				return jsonResponse(http.StatusOK, `{"name":"menu-images"}`), nil
			}

			if r.URL.Path == "/storage/v1/object/menu-images/azai/tenants/demo-pro/branding/logo.png" && r.Method == http.MethodPost {
				if !createdBucket {
					return jsonResponse(http.StatusNotFound, `{"statusCode":"404","error":"Bucket not found","message":"Bucket not found"}`), nil
				}
				gotAuth = r.Header.Get("Authorization")
				gotAPIKey = r.Header.Get("apikey")
				gotContentType = r.Header.Get("Content-Type")
				gotUpsert = r.Header.Get("x-upsert")
				gotBody, _ = io.ReadAll(r.Body)
				return jsonResponse(http.StatusOK, `{"Key":"menu-images/azai/tenants/demo-pro/branding/logo.png"}`), nil
			}

			return jsonResponse(http.StatusNotFound, `{}`), nil
		}),
	}

	if !repo.IsConfigured() {
		t.Fatal("expected repo to report configured")
	}

	payload := []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}
	publicURL, err := repo.Upload(context.Background(), "azai/tenants/demo-pro/branding/logo.png", "image/png", payload)
	if err != nil {
		t.Fatalf("unexpected upload error: %v", err)
	}

	expectedURL := baseURL + "/storage/v1/object/public/menu-images/azai/tenants/demo-pro/branding/logo.png"
	if publicURL != expectedURL {
		t.Fatalf("expected %q, got %q", expectedURL, publicURL)
	}
	if gotAuth != "Bearer test-service-role-key" || gotAPIKey != "test-service-role-key" {
		t.Fatalf("missing auth headers: auth=%q apikey=%q", gotAuth, gotAPIKey)
	}
	if gotContentType != "image/png" || gotUpsert != "true" {
		t.Fatalf("unexpected upload headers: content-type=%q upsert=%q", gotContentType, gotUpsert)
	}
	if !bytes.Equal(gotBody, payload) {
		t.Fatalf("uploaded body mismatch")
	}
	if len(calls) != 3 {
		t.Fatalf("expected 3 HTTP calls (upload -> bucket create -> retry), got %v", calls)
	}
}

func TestSupabaseStorageRepository_DoesNotLeakSecretOnFailure(t *testing.T) {
	secret := "super-secret-service-role"
	repo := NewSupabaseStorageRepository(&config.Config{
		SupabaseURL:            "https://example.supabase.co",
		SupabaseServiceRoleKey: secret,
		SupabaseStorageBucket:  "menu-images",
	}).(*supabaseStorageRepository)

	repo.client = &http.Client{
		Transport: roundTripFunc(func(_ *http.Request) (*http.Response, error) {
			return jsonResponse(http.StatusUnauthorized, `{"message":"Invalid JWT"}`), nil
		}),
	}

	_, err := repo.Upload(context.Background(), "a/b.png", "image/png", []byte("png"))
	if err == nil {
		t.Fatal("expected error on 401")
	}
	if strings.Contains(err.Error(), secret) {
		t.Fatalf("error leaked service role secret: %v", err)
	}
}
