package test

import (
	"net/http"
	"testing"

	"github.com/google/uuid"

	"menu-backend/domain"
	"menu-backend/internal/converter"
)

func TestAPI_NotReceivedRoute(t *testing.T) {
	r, bills, tenant := billsRouter(domain.PlanPro)
	path := "/api/v1/admin/bills/" + uuid.NewString() + "/not-received"
	body := map[string]string{"note": "only 600 arrived"}

	for role, want := range map[string]int{"cashier": 200, "manager": 200, "waiter": 403, "chef": 403} {
		if w, res := send(r, http.MethodPost, path, role, tenant.ID, body); w.Code != want {
			t.Errorf("%s: expected %d, got %d %v", role, want, w.Code, res)
		}
	}
	if last := bills.calls[len(bills.calls)-1]; last != "not-received:only 600 arrived" {
		t.Fatalf("expected the note passed on, got %q", last)
	}

	bills.err = &domain.ValidationError{Message: "say what is wrong, for example the amount that arrived"}
	if w, res := send(r, http.MethodPost, path, "cashier", tenant.ID, map[string]string{"note": ""}); w.Code != 400 || res["error"] != bills.err.Error() {
		t.Fatalf("expected 400 with the reason, got %d %v", w.Code, res)
	}
	bills.err = domain.ErrBillState
	if w, _ := send(r, http.MethodPost, path, "cashier", tenant.ID, body); w.Code != 409 {
		t.Fatalf("a bill that is not collected cannot be reported, expected 409, got %d", w.Code)
	}

	basic, _, basicTenant := billsRouter(domain.PlanBasic)
	if w, _ := send(basic, http.MethodPost, path, "cashier", basicTenant.ID, body); w.Code != http.StatusForbidden {
		t.Fatalf("bills are a Pro feature, expected 403, got %d", w.Code)
	}
}

func TestAPI_BillsOfAnEarlierDayRoute(t *testing.T) {
	r, bills, tenant := billsRouter(domain.PlanPro)

	if w, res := send(r, http.MethodGet, "/api/v1/admin/bills?date=2026-12-01", "cashier", tenant.ID, nil); w.Code != 200 {
		t.Fatalf("expected 200, got %d %v", w.Code, res)
	}
	if last := bills.calls[len(bills.calls)-1]; last != "list-closed:2026-12-01..2026-12-01:cashier" {
		t.Fatalf("expected the day's list, got %q", last)
	}
	if w, res := send(r, http.MethodGet, "/api/v1/admin/bills?from=2026-11-01&to=2026-11-30", "cashier", tenant.ID, nil); w.Code != 200 {
		t.Fatalf("expected 200 for a range, got %d %v", w.Code, res)
	}
	if last := bills.calls[len(bills.calls)-1]; last != "list-closed:2026-11-01..2026-11-30:cashier" {
		t.Fatalf("expected the range's list, got %q", last)
	}
	if w, _ := send(r, http.MethodGet, "/api/v1/admin/bills?from=2026-11-01", "cashier", tenant.ID, nil); w.Code != 400 {
		t.Fatalf("a range needs both ends, got %d", w.Code)
	}
	if w, _ := send(r, http.MethodGet, "/api/v1/admin/bills", "cashier", tenant.ID, nil); w.Code != 200 || bills.calls[len(bills.calls)-1] != "list:cashier" {
		t.Fatalf("without a date the board lists today's bills, got %d %v", w.Code, bills.calls)
	}
	if w, res := send(r, http.MethodGet, "/api/v1/admin/bills?date=yesterday", "cashier", tenant.ID, nil); w.Code != 400 {
		t.Fatalf("a date in another form must be refused, got %d %v", w.Code, res)
	}
}

func TestAPI_CashierEndsShiftWithCashCount(t *testing.T) {
	r, bills, tenant := billsRouter(domain.PlanPro)

	w, res := send(r, http.MethodPost, "/api/v1/admin/shifts/end", "cashier", tenant.ID, map[string]interface{}{"counted_cash": 1250.5, "note": "all there"})
	if w.Code != 200 {
		t.Fatalf("expected 200, got %d %v", w.Code, res)
	}
	if bills.lastClose.CountedCash == nil || *bills.lastClose.CountedCash != 1250.5 || bills.lastClose.Note != "all there" {
		t.Fatalf("expected the count passed on, got %+v", bills.lastClose)
	}

	if w, _ := send(r, http.MethodPost, "/api/v1/admin/shifts/end", "cashier", tenant.ID, map[string]interface{}{"counted_cash": "lots"}); w.Code != 400 {
		t.Fatalf("a count that is not a number must be refused, got %d", w.Code)
	}

	bills.err = &domain.BillsWaitingError{Count: 3}
	w, res = send(r, http.MethodPost, "/api/v1/admin/shifts/end", "cashier", tenant.ID, map[string]interface{}{"counted_cash": 0})
	if w.Code != 409 || res["error"] != "BILLS_WAITING" || res["count"].(float64) != 3 {
		t.Fatalf("expected 409 BILLS_WAITING with the count, got %d %v", w.Code, res)
	}
}

func TestConverter_OptionalAmounts(t *testing.T) {
	if n := converter.FloatPtrToNumeric(nil); n.Valid {
		t.Fatal("no amount must be stored as NULL")
	}
	if converter.NumericToFloatPtr(converter.FloatPtrToNumeric(nil)) != nil {
		t.Fatal("NULL must read back as no amount")
	}
	v := 580.25
	got := converter.NumericToFloatPtr(converter.FloatPtrToNumeric(&v))
	if got == nil || *got != 580.25 {
		t.Fatalf("expected 580.25 back, got %v", got)
	}
}
