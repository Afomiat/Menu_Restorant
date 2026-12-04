package test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"

	"menu-backend/domain"
	"menu-backend/internal/security"
	"menu-backend/usecase"
)

// Below Pro there are no staff accounts, so the manager runs the kitchen; on Pro only the chef and waiters do
func TestManagerRunsKitchen(t *testing.T) {
	for plan, want := range map[domain.PlanTier]bool{domain.PlanBasic: true, domain.PlanPlus: true, domain.PlanPro: false} {
		if got := domain.ManagerRunsKitchen(&domain.Tenant{Plan: plan}); got != want {
			t.Errorf("%s: got %v, want %v", plan, got, want)
		}
	}
	if domain.ManagerRunsKitchen(nil) {
		t.Error("an unknown restaurant must not hand the kitchen to the manager")
	}
}

func TestOrderUsecase_PlusManagerRunsTheKitchen(t *testing.T) {
	all := []domain.OrderStatus{domain.StatusNotStarted, domain.StatusPreparing, domain.StatusReady, domain.StatusDelivered, domain.StatusCancelled}
	manager := domain.Actor{ID: uuid.New(), Role: domain.RoleManager}

	for _, plan := range []domain.PlanTier{domain.PlanPlus, domain.PlanPro} {
		tenantID := uuid.New()
		orderRepo := &mockOrderRepo{createdOrder: &domain.Order{TableNumber: "5"}}
		uc := usecase.NewOrderUsecase(orderRepo, &mockTenantRepo{tenant: &domain.Tenant{ID: tenantID, Plan: plan}},
			&mockTableRepo{table: &domain.RestaurantTable{TenantID: tenantID, TableNumber: "5"}}, &mockMenuRepo{}, "secret")

		for _, status := range all {
			_, err := uc.UpdateKitchenStatus(context.Background(), manager, tenantID, uuid.New(), status)
			if plan == domain.PlanPlus && err != nil {
				t.Errorf("Plus: the manager must be able to set %s, got %v", status, err)
			}
			if plan == domain.PlanPro && !errors.Is(err, domain.ErrStatusNotAllowed) {
				t.Errorf("Pro: the manager must not set %s, got %v", status, err)
			}
		}
		if plan == domain.PlanPlus && (len(orderRepo.statusCalls) != len(all) || orderRepo.statusCalls[0].actor != manager.ID) {
			t.Errorf("Plus: every step must be saved under the manager, got %+v", orderRepo.statusCalls)
		}
		if plan == domain.PlanPro && len(orderRepo.statusCalls) != 0 {
			t.Errorf("Pro: a refused step must not reach the database, got %+v", orderRepo.statusCalls)
		}

		if got := uc.MayCancelKitchenOrders(context.Background(), manager, tenantID); got != (plan == domain.PlanPlus) {
			t.Errorf("%s: MayCancelKitchenOrders for the manager = %v", plan, got)
		}
		chef := domain.Actor{ID: uuid.New(), Role: domain.RoleChef}
		if !uc.MayCancelKitchenOrders(context.Background(), chef, tenantID) {
			t.Errorf("%s: the chef must always be able to cancel", plan)
		}
		waiter := domain.Actor{ID: uuid.New(), Role: domain.RoleWaiter}
		if uc.MayCancelKitchenOrders(context.Background(), waiter, tenantID) {
			t.Errorf("%s: a waiter must not cancel kitchen orders", plan)
		}
	}
}

func TestAPI_KitchenRoutesForPlusAndProManagers(t *testing.T) {
	jwtSecret := "test-jwt-secret-32-chars-long"
	statusBody, _ := json.Marshal(map[string]string{"status": "preparing"})
	servedBody, _ := json.Marshal(map[string]string{"status": "complete"})

	cases := []struct {
		plan domain.PlanTier
		role string
		want int
	}{
		{domain.PlanPlus, "manager", http.StatusOK},
		{domain.PlanPro, "manager", http.StatusForbidden},
		{domain.PlanPro, "chef", http.StatusOK},
		{domain.PlanPlus, "chef", http.StatusOK},
	}
	for _, tc := range cases {
		t.Run(string(tc.plan)+" "+tc.role, func(t *testing.T) {
			tenant := &domain.Tenant{ID: uuid.New(), Slug: "kitchen-" + string(tc.plan), Name: "Kitchen", Plan: tc.plan, IsActive: true}
			r, _ := setupTestRouter(tenant, "test-secret-key-32-chars-long", jwtSecret)
			token, _ := security.GenerateJWT(uuid.New(), tenant.ID, tc.role, jwtSecret, time.Hour)

			call := func(method, path string, body []byte) int {
				req := httptest.NewRequest(method, path, bytes.NewReader(body))
				req.Header.Set("Authorization", "Bearer "+token)
				req.Header.Set("Content-Type", "application/json")
				w := httptest.NewRecorder()
				r.ServeHTTP(w, req)
				return w.Code
			}

			order := "/api/v1/admin/orders/" + uuid.NewString() + "/status"
			if got := call(http.MethodPatch, order, statusBody); got != tc.want {
				t.Errorf("start cooking: got %d, want %d", got, tc.want)
			}
			if got := call(http.MethodDelete, "/api/v1/admin/orders/table/5", nil); got != tc.want {
				t.Errorf("cancel a table: got %d, want %d", got, tc.want)
			}
			if got := call(http.MethodDelete, "/api/v1/admin/orders", nil); got != tc.want {
				t.Errorf("clear the kitchen: got %d, want %d", got, tc.want)
			}
			if tc.role == "manager" {
				// On Plus the manager also marks food served, since there are no waiters
				if got := call(http.MethodPatch, order, servedBody); got != tc.want {
					t.Errorf("served: got %d, want %d", got, tc.want)
				}
			}
		})
	}
}
