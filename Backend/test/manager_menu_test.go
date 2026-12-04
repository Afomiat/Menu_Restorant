package test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"

	"menu-backend/db/sqlc"
	"menu-backend/delivery/http/router"
	"menu-backend/domain"
	"menu-backend/internal/security"
	"menu-backend/repository"
	"menu-backend/usecase"
)

// The public menu leaves hidden dishes and categories out; the manager's full list keeps them
func TestDB_MenuListsHiddenOnlyForManager(t *testing.T) {
	tx := dbTx(t)
	q := sqlc.New(tx)
	ctx := context.Background()
	tenantID := newDBTenant(t, q, "hidden-menu-test")
	menu := repository.NewMenuRepository(q)

	shown := &domain.Category{TenantID: tenantID, Name: "Mains", IsActive: true}
	hidden := &domain.Category{TenantID: tenantID, Name: "Seasonal", IsActive: false}
	for _, c := range []*domain.Category{shown, hidden} {
		if err := menu.CreateCategory(ctx, c); err != nil {
			t.Fatal(err)
		}
	}
	tibs := &domain.MenuItem{TenantID: tenantID, CategoryID: shown.ID, Name: "Tibs", Price: 450, IsAvailable: true}
	secret := &domain.MenuItem{TenantID: tenantID, CategoryID: shown.ID, Name: "Secret dish", Price: 300, IsAvailable: false}
	for _, it := range []*domain.MenuItem{tibs, secret} {
		if err := menu.CreateItem(ctx, it); err != nil {
			t.Fatal(err)
		}
	}

	public, _ := menu.ListMenuItems(ctx, tenantID)
	all, _ := menu.ListAllMenuItems(ctx, tenantID)
	if len(public) != 1 || public[0].Name != "Tibs" {
		t.Fatalf("customers must not see the hidden dish, got %+v", public)
	}
	if len(all) != 2 {
		t.Fatalf("the manager must see both dishes, got %d", len(all))
	}

	publicCats, _ := menu.ListCategories(ctx, tenantID)
	allCats, _ := menu.ListAllCategories(ctx, tenantID)
	if len(publicCats) != 1 || publicCats[0].Name != "Mains" {
		t.Fatalf("customers must not see the hidden category, got %+v", publicCats)
	}
	if len(allCats) != 2 {
		t.Fatalf("the manager must see both categories, got %d", len(allCats))
	}
}

func adminMenuRepo(tenant *domain.Tenant) *mockMenuRepo {
	catID := uuid.New()
	return &mockMenuRepo{
		category:       &domain.Category{ID: catID, TenantID: tenant.ID, Name: "Mains", IsActive: true},
		hiddenCategory: &domain.Category{ID: uuid.New(), TenantID: tenant.ID, Name: "Seasonal", IsActive: false},
		item:           &domain.MenuItem{ID: uuid.New(), TenantID: tenant.ID, CategoryID: catID, Name: "Tibs", Price: 450, IsAvailable: true},
		hiddenItem:     &domain.MenuItem{ID: uuid.New(), TenantID: tenant.ID, CategoryID: catID, Name: "Secret dish", Price: 300, IsAvailable: false},
	}
}

func TestAPI_AdminMenuIncludesHiddenDishes(t *testing.T) {
	jwtSecret := "test-jwt-secret-32-chars-long"
	tenant := &domain.Tenant{ID: uuid.New(), Slug: "hidden-api", Name: "Hidden API", Plan: domain.PlanBasic, IsActive: true}
	menuRepo := adminMenuRepo(tenant)
	r, _ := setupTestRouterWithBills(tenant, "test-secret-key-32-chars-long", jwtSecret, nil, func(d *router.RouterDependencies) {
		d.MenuUsecase = usecase.NewMenuUsecase(&mockTenantRepo{tenant: tenant}, menuRepo)
	})

	get := func(path, role string) (int, domain.FullMenu) {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		if role != "" {
			token, _ := security.GenerateJWT(uuid.New(), tenant.ID, role, jwtSecret, time.Hour)
			req.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		var body struct {
			Data domain.FullMenu `json:"data"`
		}
		_ = json.Unmarshal(w.Body.Bytes(), &body)
		return w.Code, body.Data
	}

	code, menu := get("/api/v1/admin/menu", "manager")
	if code != http.StatusOK {
		t.Fatalf("expected 200 for the manager, got %d", code)
	}
	if len(menu.Items) != 2 || len(menu.Categories) != 2 {
		t.Fatalf("the manager's menu must include hidden dishes and categories, got %d dishes, %d categories", len(menu.Items), len(menu.Categories))
	}
	if menu.Tenant == nil || menu.Tenant.Slug != tenant.Slug {
		t.Fatalf("the manager's menu must carry the restaurant, got %+v", menu.Tenant)
	}

	if code, _ := get("/api/v1/admin/menu", "chef"); code != http.StatusForbidden {
		t.Fatalf("only managers may load the full menu, got %d for a chef", code)
	}
	if code, _ := get("/api/v1/admin/menu", ""); code != http.StatusUnauthorized {
		t.Fatalf("the full menu needs a login, got %d", code)
	}

	code, public := get("/api/v1/menus/"+tenant.Slug, "")
	if code != http.StatusOK || len(public.Items) != 1 || len(public.Categories) != 1 {
		t.Fatalf("customers must only get visible dishes and categories, got %d: %d dishes, %d categories", code, len(public.Items), len(public.Categories))
	}
}
