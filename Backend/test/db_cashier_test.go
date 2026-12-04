package test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"menu-backend/domain"
	"menu-backend/repository"
	"menu-backend/usecase"
)

// The cashier sees each bill's dishes, with the ones removed after a complaint marked
func TestDB_BillListsItsDishes(t *testing.T) {
	w := newBillWorld(t)
	ctx := context.Background()
	problems, _ := w.problems()
	orderID, billID, items := w.orderWithDishes("5", "s1", dish{"Tibs", 450, 1}, dish{"Buna", 60, 2})

	b := w.bill(billID)
	if len(b.Items) != 2 {
		t.Fatalf("expected both dishes on the bill, got %+v", b.Items)
	}
	got := map[string]domain.BillItem{}
	for _, it := range b.Items {
		got[it.Name] = it
	}
	if got["Buna"].Quantity != 2 || got["Buna"].UnitPrice != 60 || got["Tibs"].Removed {
		t.Fatalf("unexpected dish lines %+v", b.Items)
	}

	p, err := problems.Report(ctx, w.abebe, w.tenant.ID, orderID, items[1], domain.ReasonCold, "")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := problems.Decide(ctx, w.hana, w.tenant.ID, p.ID, domain.DecisionRemove, domain.FaultKitchen); err != nil {
		t.Fatal(err)
	}
	for _, it := range w.bill(billID).Items {
		if it.Name == "Buna" && !it.Removed {
			t.Fatal("a dish taken off the bill must be marked removed")
		}
		if it.Name == "Tibs" && it.Removed {
			t.Fatal("only the removed dish is marked")
		}
	}
}

func TestDB_CashierReportsMoneyNotReceived(t *testing.T) {
	w := newBillWorld(t)
	ctx := context.Background()
	billID := w.order("5", 670, "s1")
	var validation *domain.ValidationError

	if _, err := w.uc.MarkNotReceived(ctx, w.liya, w.tenant.ID, billID, "only 600 arrived"); !errors.Is(err, domain.ErrBillState) {
		t.Fatalf("only collected money can be missing, got %v", err)
	}
	if _, err := w.uc.Collect(ctx, w.abebe, w.tenant.ID, billID, domain.CollectInput{Amount: 670, Method: domain.PayCash}); err != nil {
		t.Fatal(err)
	}
	if _, err := w.uc.MarkNotReceived(ctx, w.liya, w.tenant.ID, billID, "  "); !errors.As(err, &validation) {
		t.Fatalf("the cashier must say what is wrong, got %v", err)
	}
	if _, err := w.uc.MarkNotReceived(ctx, w.liya, w.tenant.ID, billID, strings.Repeat("x", 301)); !errors.As(err, &validation) {
		t.Fatalf("a very long note must be refused, got %v", err)
	}

	b, err := w.uc.MarkNotReceived(ctx, w.liya, w.tenant.ID, billID, "only 600 arrived")
	if err != nil || b.NotReceivedAt == nil || b.NotReceivedNote != "only 600 arrived" || b.NotReceivedByName != "Liya" {
		t.Fatalf("expected the bill flagged by Liya, got %+v %v", b, err)
	}
	if b.Status != domain.BillCollected {
		t.Fatalf("the bill stays waiting for the manager's decision, got %s", b.Status)
	}
	if event, to := w.lastEvent(); event != "bill:not_received" || len(to.Roles) != 1 || to.Roles[0] != domain.RoleManager {
		t.Fatalf("expected the managers alerted, got %s %+v", event, to)
	}

	// The manager finds it in Alerts until the money is confirmed
	problems, _ := w.problems()
	pending, err := problems.Pending(ctx, w.tenant.ID)
	if err != nil || len(pending.NotReceived) != 1 || pending.NotReceived[0].ID != billID {
		t.Fatalf("expected the bill waiting for the manager, got %+v %v", pending, err)
	}
	if _, err := w.uc.Confirm(ctx, w.hana, w.tenant.ID, billID); err != nil {
		t.Fatal(err)
	}
	if pending, _ := problems.Pending(ctx, w.tenant.ID); len(pending.NotReceived) != 0 {
		t.Fatalf("a confirmed bill no longer needs the manager, got %+v", pending.NotReceived)
	}
}

func TestDB_BillsOfAnEarlierDay(t *testing.T) {
	w := newBillWorld(t)
	ctx := context.Background()
	closed := w.order("5", 670, "s1")
	open := w.order("6", 200, "s2")
	if _, err := w.uc.Collect(ctx, w.abebe, w.tenant.ID, closed, domain.CollectInput{Amount: 670, Method: domain.PayCash}); err != nil {
		t.Fatal(err)
	}
	if _, err := w.uc.Confirm(ctx, w.liya, w.tenant.ID, closed); err != nil {
		t.Fatal(err)
	}

	now := time.Now()
	today, err := w.uc.ListClosed(ctx, w.liya, w.tenant.ID, now, now)
	if err != nil || len(today) != 1 || today[0].ID != closed {
		t.Fatalf("a day's list holds only the bills closed that day, got %+v %v", today, err)
	}
	for _, b := range today {
		if b.ID == open {
			t.Fatal("open bills belong to today's board, not to a day's history")
		}
	}
	yesterday, err := w.uc.ListClosed(ctx, w.liya, w.tenant.ID, now.AddDate(0, 0, -1), now.AddDate(0, 0, -1))
	if err != nil || len(yesterday) != 0 {
		t.Fatalf("nothing was closed yesterday, got %+v %v", yesterday, err)
	}
	waiterView, err := w.uc.ListClosed(ctx, w.bereket, w.tenant.ID, now, now)
	if err != nil || len(waiterView) != 0 {
		t.Fatalf("a waiter only sees their own bills, got %+v %v", waiterView, err)
	}

	// A range holds every day in it, both ends included
	week, err := w.uc.ListClosed(ctx, w.liya, w.tenant.ID, now.AddDate(0, 0, -6), now)
	if err != nil || len(week) != 1 || week[0].ID != closed {
		t.Fatalf("the last seven days hold today's closed bill, got %+v %v", week, err)
	}
	before, err := w.uc.ListClosed(ctx, w.liya, w.tenant.ID, now.AddDate(0, 0, -30), now.AddDate(0, 0, -1))
	if err != nil || len(before) != 0 {
		t.Fatalf("a range ending yesterday leaves today out, got %+v %v", before, err)
	}

	// Backwards or very long ranges are refused
	var validation *domain.ValidationError
	if _, err := w.uc.ListClosed(ctx, w.liya, w.tenant.ID, now, now.AddDate(0, 0, -1)); !errors.As(err, &validation) {
		t.Fatalf("a start after the end must be refused, got %v", err)
	}
	if _, err := w.uc.ListClosed(ctx, w.liya, w.tenant.ID, now.AddDate(0, 0, -usecase.MaxHistoryDays), now); !errors.As(err, &validation) {
		t.Fatalf("more than %d days must be refused, got %v", usecase.MaxHistoryDays, err)
	}
	if _, err := w.uc.ListClosed(ctx, w.liya, w.tenant.ID, now.AddDate(0, 0, -(usecase.MaxHistoryDays-1)), now); err != nil {
		t.Fatalf("exactly %d days is allowed, got %v", usecase.MaxHistoryDays, err)
	}
}

func TestDB_CashierShiftTotalsAndCashCount(t *testing.T) {
	w := newBillWorld(t)
	ctx := context.Background()
	reports := usecase.NewReportUsecase(repository.NewReportRepository(w.q), repository.NewProblemRepository(w.tx, w.q), w.repo)

	if _, err := w.uc.StartShift(ctx, w.liya, w.tenant.ID); err != nil {
		t.Fatal(err)
	}
	// Table 5 paid 400 cash and 270 Telebirr; table 6 collected but not confirmed yet
	billA := w.order("5", 670, "s1")
	if _, err := w.uc.Collect(ctx, w.abebe, w.tenant.ID, billA, domain.CollectInput{Amount: 400, Method: domain.PayCash}); err != nil {
		t.Fatal(err)
	}
	if _, err := w.uc.Collect(ctx, w.abebe, w.tenant.ID, billA, domain.CollectInput{Amount: 270, Method: domain.PayTelebirr, Reference: "TX1"}); err != nil {
		t.Fatal(err)
	}
	if _, err := w.uc.Confirm(ctx, w.liya, w.tenant.ID, billA); err != nil {
		t.Fatal(err)
	}
	billB := w.order("6", 200, "s2")
	if _, err := w.uc.Handover(ctx, w.hana, w.tenant.ID, billB, w.bereket.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := w.uc.Collect(ctx, w.bereket, w.tenant.ID, billB, domain.CollectInput{Amount: 200, Method: domain.PayCash}); err != nil {
		t.Fatal(err)
	}

	report, err := reports.MyShift(ctx, w.liya, w.tenant.ID)
	if err != nil {
		t.Fatal(err)
	}
	methods := map[domain.PaymentMethod]domain.MethodTotal{}
	for _, m := range report.ByMethod {
		methods[m.Method] = m
	}
	if methods[domain.PayCash].Amount != 400 || methods[domain.PayTelebirr].Amount != 270 || methods[domain.PayTelebirr].Payments != 1 {
		t.Fatalf("expected 400 cash and 270 Telebirr confirmed, got %+v", report.ByMethod)
	}
	if report.ExpectedCash != 400 || report.Confirmed != 670 {
		t.Fatalf("expected 400 cash in the drawer of 670 confirmed, got %v / %v", report.ExpectedCash, report.Confirmed)
	}
	if report.WaitingBills != 1 || report.WaitingAmount != 200 {
		t.Fatalf("expected table 6's 200 waiting, got %d bills, %v", report.WaitingBills, report.WaitingAmount)
	}
	waiters := map[string]domain.ShiftWaiterTotal{}
	for _, wt := range report.ByWaiter {
		waiters[wt.WaiterName] = wt
	}
	if waiters["Abebe"].Confirmed != 670 || waiters["Abebe"].Bills != 1 || waiters["Bereket"].Waiting != 200 || waiters["Bereket"].Confirmed != 0 {
		t.Fatalf("unexpected per-waiter totals %+v", report.ByWaiter)
	}

	// The only cashier on shift cannot leave while table 6's money waits
	var waiting *domain.BillsWaitingError
	if _, err := w.uc.EndShift(ctx, w.liya, w.tenant.ID, domain.ShiftClose{CountedCash: floatPtr(400)}); !errors.As(err, &waiting) || waiting.Count != 1 {
		t.Fatalf("expected BillsWaitingError for 1 bill, got %v", err)
	}
	if _, err := w.uc.Confirm(ctx, w.liya, w.tenant.ID, billB); err != nil {
		t.Fatal(err)
	}

	var validation *domain.ValidationError
	if _, err := w.uc.EndShift(ctx, w.liya, w.tenant.ID, domain.ShiftClose{}); !errors.As(err, &validation) {
		t.Fatalf("a cashier must enter the cash counted, got %v", err)
	}
	if _, err := w.uc.EndShift(ctx, w.liya, w.tenant.ID, domain.ShiftClose{CountedCash: floatPtr(-5)}); !errors.As(err, &validation) {
		t.Fatalf("a negative count must be refused, got %v", err)
	}

	shift, err := w.uc.EndShift(ctx, w.liya, w.tenant.ID, domain.ShiftClose{CountedCash: floatPtr(580), Note: "20 Birr short, change given"})
	if err != nil {
		t.Fatal(err)
	}
	if shift.ExpectedCash == nil || *shift.ExpectedCash != 600 || shift.CountedCash == nil || *shift.CountedCash != 580 || shift.CloseNote != "20 Birr short, change given" {
		t.Fatalf("expected 600 expected, 580 counted and the note saved, got %+v", shift)
	}

	// After the shift the report still shows the count, for the printed summary
	ended, err := reports.MyShift(ctx, w.liya, w.tenant.ID)
	if err != nil || ended.EndedAt == nil || ended.CountedCash == nil || *ended.CountedCash != 580 || ended.ExpectedCash != 600 || ended.CloseNote == "" {
		t.Fatalf("expected the ended shift's count in the report, got %+v %v", ended, err)
	}
}

// With another cashier still on shift, a cashier can leave while money waits: someone is there to take it
func TestDB_CashierLeavesWhenAnotherCashierIsOnShift(t *testing.T) {
	w := newBillWorld(t)
	ctx := context.Background()
	staff := repository.NewStaffRepository(w.q)
	second, err := staff.Create(ctx, w.tenant.ID, domain.NewStaffInput{FullName: "Mekdes", Phone: "+251911000009", Role: domain.RoleCashier}, "h")
	if err != nil {
		t.Fatal(err)
	}
	mekdes := domain.Actor{ID: second.ID, Role: domain.RoleCashier}
	for _, a := range []domain.Actor{w.liya, mekdes} {
		if _, err := w.uc.StartShift(ctx, a, w.tenant.ID); err != nil {
			t.Fatal(err)
		}
	}
	bill := w.order("5", 300, "s1")
	if _, err := w.uc.Collect(ctx, w.abebe, w.tenant.ID, bill, domain.CollectInput{Amount: 300, Method: domain.PayCash}); err != nil {
		t.Fatal(err)
	}

	if _, err := w.uc.EndShift(ctx, w.liya, w.tenant.ID, domain.ShiftClose{CountedCash: floatPtr(0)}); err != nil {
		t.Fatalf("Mekdes is still on shift, so Liya may leave, got %v", err)
	}
	var waiting *domain.BillsWaitingError
	if _, err := w.uc.EndShift(ctx, mekdes, w.tenant.ID, domain.ShiftClose{CountedCash: floatPtr(0)}); !errors.As(err, &waiting) {
		t.Fatalf("the last cashier cannot leave money waiting, got %v", err)
	}
}

// Waiters still end a shift without a cash count
func TestDB_WaiterEndsShiftWithoutCashCount(t *testing.T) {
	w := newBillWorld(t)
	ctx := context.Background()
	if _, err := w.uc.StartShift(ctx, w.abebe, w.tenant.ID); err != nil {
		t.Fatal(err)
	}
	shift, err := w.uc.EndShift(ctx, w.abebe, w.tenant.ID, domain.ShiftClose{})
	if err != nil || shift.CountedCash != nil || shift.ExpectedCash != nil {
		t.Fatalf("a waiter's shift has no cash count, got %+v %v", shift, err)
	}
}

func floatPtr(v float64) *float64 { return &v }
