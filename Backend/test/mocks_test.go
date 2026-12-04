package test

import (
	"context"
	"time"

	"github.com/google/uuid"

	"menu-backend/domain"
)

// --- Shared Mock Implementations for Tests ---

type mockTenantRepo struct {
	tenant *domain.Tenant
	err    error
}

func (m *mockTenantRepo) GetBySlug(ctx context.Context, slug string) (*domain.Tenant, error) {
	return m.tenant, m.err
}
func (m *mockTenantRepo) GetByID(ctx context.Context, id uuid.UUID) (*domain.Tenant, error) {
	return m.tenant, m.err
}
func (m *mockTenantRepo) Create(ctx context.Context, tenant *domain.Tenant) error {
	return m.err
}
func (m *mockTenantRepo) UpdatePlan(ctx context.Context, id uuid.UUID, plan domain.PlanTier) error {
	return m.err
}
func (m *mockTenantRepo) UpdateTheme(ctx context.Context, id uuid.UUID, themeConfig map[string]interface{}) (*domain.Tenant, error) {
	return m.tenant, m.err
}
func (m *mockTenantRepo) UpdateSettings(ctx context.Context, id uuid.UUID, settings domain.TenantSettings) (*domain.Tenant, error) {
	if m.err != nil {
		return nil, m.err
	}
	m.tenant.Settings = settings
	return m.tenant, nil
}
func (m *mockTenantRepo) ListActive(ctx context.Context) ([]domain.Tenant, error) {
	if m.tenant != nil {
		return []domain.Tenant{*m.tenant}, nil
	}
	return nil, m.err
}

type mockTableRepo struct {
	table *domain.RestaurantTable
	err   error
}

func (m *mockTableRepo) GetByNumber(ctx context.Context, tenantID uuid.UUID, tableNumber string) (*domain.RestaurantTable, error) {
	return m.table, m.err
}
func (m *mockTableRepo) ListByTenant(ctx context.Context, tenantID uuid.UUID) ([]domain.RestaurantTable, error) {
	if m.table != nil {
		return []domain.RestaurantTable{*m.table}, nil
	}
	return nil, m.err
}
func (m *mockTableRepo) Create(ctx context.Context, table *domain.RestaurantTable) error {
	return m.err
}
func (m *mockTableRepo) UpdateQRSecret(ctx context.Context, id, tenantID uuid.UUID, qrSecret string) error {
	return m.err
}
func (m *mockTableRepo) UpdateWaiter(ctx context.Context, tenantID, tableID uuid.UUID, waiterID *uuid.UUID) (*domain.RestaurantTable, error) {
	if m.table == nil || m.table.ID != tableID {
		return nil, domain.ErrTableNotFound
	}
	m.table.AssignedWaiterID = waiterID
	t := *m.table
	return &t, nil
}

type mockMenuRepo struct {
	item     *domain.MenuItem
	category *domain.Category
	modifier *domain.Modifier
	// hidden dish and category: only the manager's full list returns them
	hiddenItem     *domain.MenuItem
	hiddenCategory *domain.Category
	err            error
}

func (m *mockMenuRepo) ListCategories(ctx context.Context, tenantID uuid.UUID) ([]domain.Category, error) {
	if m.category != nil {
		return []domain.Category{*m.category}, nil
	}
	return nil, m.err
}
func (m *mockMenuRepo) ListAllCategories(ctx context.Context, tenantID uuid.UUID) ([]domain.Category, error) {
	categories, err := m.ListCategories(ctx, tenantID)
	if m.hiddenCategory != nil {
		categories = append(categories, *m.hiddenCategory)
	}
	return categories, err
}
func (m *mockMenuRepo) ListAllMenuItems(ctx context.Context, tenantID uuid.UUID) ([]domain.MenuItem, error) {
	items, err := m.ListMenuItems(ctx, tenantID)
	if m.hiddenItem != nil {
		items = append(items, *m.hiddenItem)
	}
	return items, err
}
func (m *mockMenuRepo) GetCategoryByID(ctx context.Context, tenantID, categoryID uuid.UUID) (*domain.Category, error) {
	return m.category, m.err
}
func (m *mockMenuRepo) CreateCategory(ctx context.Context, cat *domain.Category) error {
	return m.err
}
func (m *mockMenuRepo) UpdateCategory(ctx context.Context, cat *domain.Category) error {
	return m.err
}
func (m *mockMenuRepo) DeleteCategory(ctx context.Context, tenantID, categoryID uuid.UUID) error {
	return m.err
}
func (m *mockMenuRepo) ListMenuItems(ctx context.Context, tenantID uuid.UUID) ([]domain.MenuItem, error) {
	if m.item != nil {
		return []domain.MenuItem{*m.item}, nil
	}
	return nil, m.err
}
func (m *mockMenuRepo) ListItemsByCategory(ctx context.Context, tenantID, categoryID uuid.UUID) ([]domain.MenuItem, error) {
	return nil, nil
}
func (m *mockMenuRepo) GetItemByID(ctx context.Context, tenantID, itemID uuid.UUID) (*domain.MenuItem, error) {
	return m.item, m.err
}
func (m *mockMenuRepo) CreateItem(ctx context.Context, item *domain.MenuItem) error {
	return m.err
}
func (m *mockMenuRepo) UpdateItem(ctx context.Context, item *domain.MenuItem) error {
	return m.err
}
func (m *mockMenuRepo) ToggleSoldOut(ctx context.Context, tenantID, itemID uuid.UUID, isSoldOut bool) error {
	return m.err
}
func (m *mockMenuRepo) DeleteItem(ctx context.Context, tenantID, itemID uuid.UUID) error {
	return m.err
}
func (m *mockMenuRepo) GetModifierByID(ctx context.Context, tenantID, modifierID uuid.UUID) (*domain.Modifier, error) {
	if m.modifier != nil {
		return m.modifier, nil
	}
	return nil, m.err
}
func (m *mockMenuRepo) GetModifierForMenuItem(ctx context.Context, tenantID, menuItemID, modifierID uuid.UUID) (*domain.Modifier, error) {
	if m.modifier != nil {
		return m.modifier, nil
	}
	return nil, m.err
}

type mockOrderRepo struct {
	createdOrder *domain.Order
	err          error
	cancelCalled bool
	// statusCalls records UpdateStatus calls: status and who
	statusCalls []statusCall
	veryLate    []domain.LateOrder
	alerted     []uuid.UUID
}

type statusCall struct {
	status domain.OrderStatus
	actor  uuid.UUID
}

func (m *mockOrderRepo) Create(ctx context.Context, order *domain.Order) error {
	m.createdOrder = order
	order.ID = uuid.New()
	return m.err
}
func (m *mockOrderRepo) GetByID(ctx context.Context, tenantID, orderID uuid.UUID) (*domain.Order, error) {
	return m.createdOrder, m.err
}
func (m *mockOrderRepo) ListActiveByTenant(ctx context.Context, tenantID uuid.UUID) ([]domain.Order, error) {
	if m.createdOrder != nil {
		return []domain.Order{*m.createdOrder}, nil
	}
	return nil, m.err
}
func (m *mockOrderRepo) ListTableOrdersForOpenBills(ctx context.Context, tenantID uuid.UUID) ([]domain.Order, error) {
	return m.ListActiveByTenant(ctx, tenantID)
}
func (m *mockOrderRepo) UpdateStatus(ctx context.Context, tenantID, orderID uuid.UUID, status domain.OrderStatus, actorID uuid.UUID) (*domain.Order, error) {
	if m.err != nil {
		return nil, m.err
	}
	m.statusCalls = append(m.statusCalls, statusCall{status: status, actor: actorID})
	tableNumber := "4"
	if m.createdOrder != nil {
		tableNumber = m.createdOrder.TableNumber
	}
	return &domain.Order{ID: orderID, TenantID: tenantID, TableNumber: tableNumber, Status: status}, nil
}
func (m *mockOrderRepo) ListVeryLate(ctx context.Context, now time.Time) ([]domain.LateOrder, error) {
	var late []domain.LateOrder
	for _, o := range m.veryLate {
		if !now.Before(o.StartedAt.Add(time.Duration(o.TargetMinutes*2) * time.Minute)) {
			late = append(late, o)
		}
	}
	return late, m.err
}
func (m *mockOrderRepo) MarkVeryLateAlerted(ctx context.Context, orderID uuid.UUID) error {
	m.alerted = append(m.alerted, orderID)
	kept := m.veryLate[:0]
	for _, o := range m.veryLate {
		if o.ID != orderID {
			kept = append(kept, o)
		}
	}
	m.veryLate = kept
	return m.err
}
func (m *mockOrderRepo) CancelInGrace(ctx context.Context, tenantID, orderID uuid.UUID, sessionToken string) error {
	m.cancelCalled = true
	return m.err
}
func (m *mockOrderRepo) BulkCancelTableOrders(_ context.Context, _ uuid.UUID, _ string) error {
	return m.err
}
func (m *mockOrderRepo) BulkCancelAllActive(_ context.Context, _ uuid.UUID) error {
	return m.err
}

type mockTenantUsecase struct {
	tenant  *domain.Tenant
	hasPlan bool
	err     error
}

func (m *mockTenantUsecase) GetTenantBySlug(ctx context.Context, slug string) (*domain.Tenant, error) {
	return m.tenant, m.err
}
func (m *mockTenantUsecase) GetTenantByID(ctx context.Context, id uuid.UUID) (*domain.Tenant, error) {
	return m.tenant, m.err
}
func (m *mockTenantUsecase) UpdatePlan(ctx context.Context, actorID, id uuid.UUID, plan domain.PlanTier) error {
	return m.err
}
func (m *mockTenantUsecase) UpdateTheme(ctx context.Context, id uuid.UUID, themeConfig map[string]interface{}) (*domain.Tenant, error) {
	return m.tenant, m.err
}
func (m *mockTenantUsecase) UpdateSettings(ctx context.Context, actorID, tenantID uuid.UUID, changes domain.TenantSettingsChanges) (*domain.TenantSettings, error) {
	return nil, m.err
}
func (m *mockTenantUsecase) VerifyPlanAccess(ctx context.Context, tenantID uuid.UUID, min domain.PlanTier) (bool, error) {
	return m.hasPlan, m.err
}
func (m *mockTenantUsecase) ListActive(ctx context.Context) ([]domain.Tenant, error) {
	if m.tenant != nil {
		return []domain.Tenant{*m.tenant}, nil
	}
	return nil, m.err
}

type mockBillRepo struct {
	bill          *domain.Bill
	err           error
	cashiersCount int
	// cashier tools: waiting bills, cash confirmed in the shift, the open shift, and what EndShift saved
	waitingCount  int
	confirmedCash float64
	openShift     *domain.Shift
	lastClose     domain.ShiftCloseRecord
}

func (m *mockBillRepo) ActiveBillForTable(ctx context.Context, tenantID uuid.UUID, table *domain.RestaurantTable) (uuid.UUID, error) {
	if m.bill != nil {
		return m.bill.ID, nil
	}
	return uuid.Nil, m.err
}
func (m *mockBillRepo) AttachOrder(ctx context.Context, orderID, billID uuid.UUID) error {
	return m.err
}
func (m *mockBillRepo) List(ctx context.Context, tenantID uuid.UUID, filter domain.BillFilter) ([]domain.Bill, error) {
	if m.bill != nil {
		return []domain.Bill{*m.bill}, nil
	}
	return nil, m.err
}
func (m *mockBillRepo) Get(ctx context.Context, tenantID, billID uuid.UUID) (*domain.Bill, error) {
	return m.bill, m.err
}
func (m *mockBillRepo) AddPayment(ctx context.Context, tenantID, billID uuid.UUID, input domain.CollectInput, actorID uuid.UUID) error {
	return m.err
}
func (m *mockBillRepo) SetStatus(ctx context.Context, tenantID, billID uuid.UUID, status domain.BillStatus, actorID uuid.UUID) error {
	return m.err
}
func (m *mockBillRepo) SetWaiter(ctx context.Context, tenantID, billID uuid.UUID, waiterID *uuid.UUID) error {
	return m.err
}
func (m *mockBillRepo) MoveToTable(ctx context.Context, tenantID, billID uuid.UUID, table *domain.RestaurantTable) error {
	return m.err
}
func (m *mockBillRepo) Merge(ctx context.Context, tenantID, fromBillID, toBillID uuid.UUID, table *domain.RestaurantTable) error {
	return m.err
}
func (m *mockBillRepo) CountWaiterUnpaid(ctx context.Context, tenantID, waiterID uuid.UUID) (int, error) {
	return 0, m.err
}
func (m *mockBillRepo) CountOnShiftCashiers(ctx context.Context, tenantID uuid.UUID) (int, error) {
	return m.cashiersCount, m.err
}
func (m *mockBillRepo) RequestedBillForTable(ctx context.Context, tenantID uuid.UUID, tableNumber string) (*domain.Bill, error) {
	return m.bill, m.err
}
func (m *mockBillRepo) SessionOrderedOnBill(ctx context.Context, billID uuid.UUID, sessionToken string) (bool, error) {
	return true, m.err
}
func (m *mockBillRepo) ListDue(ctx context.Context, now time.Time) ([]domain.BillDue, error) {
	return nil, m.err
}
func (m *mockBillRepo) MarkReminded(ctx context.Context, due domain.BillDue) error {
	return m.err
}
func (m *mockBillRepo) OpenShift(ctx context.Context, userID uuid.UUID) (*domain.Shift, error) {
	return m.openShift, m.err
}
func (m *mockBillRepo) StartShift(ctx context.Context, tenantID, userID uuid.UUID) (*domain.Shift, error) {
	return nil, m.err
}
func (m *mockBillRepo) CountWaitingToConfirm(ctx context.Context, tenantID uuid.UUID) (int, error) {
	return m.waitingCount, m.err
}
func (m *mockBillRepo) ConfirmedCash(ctx context.Context, tenantID, cashierID uuid.UUID, from, to time.Time) (float64, error) {
	return m.confirmedCash, m.err
}
func (m *mockBillRepo) MarkNotReceived(ctx context.Context, tenantID, billID, actorID uuid.UUID, note string) (bool, error) {
	if m.err != nil {
		return false, m.err
	}
	return m.bill != nil && m.bill.Status == domain.BillCollected, nil
}
func (m *mockBillRepo) EndShift(ctx context.Context, userID uuid.UUID, record domain.ShiftCloseRecord) (*domain.Shift, error) {
	m.lastClose = record
	return nil, m.err
}
