package controller

import (
	"errors"
	"log"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"menu-backend/delivery/http/middleware"
	"menu-backend/domain"
	"menu-backend/internal/ws"
)

type OrderController struct {
	orderUsecase domain.OrderUsecase
	billUsecase  domain.BillUsecase
	hub          *ws.Hub
	// notifier sends targeted alerts to live screens and, with push on, to locked phones
	notifier domain.Notifier
}

func NewOrderController(orderUsecase domain.OrderUsecase, billUsecase domain.BillUsecase, hub *ws.Hub, notifier domain.Notifier) *OrderController {
	if notifier == nil && hub != nil {
		notifier = hub
	}
	return &OrderController{
		orderUsecase: orderUsecase,
		billUsecase:  billUsecase,
		hub:          hub,
		notifier:     notifier,
	}
}

type OrderItemModifierRequest struct {
	ModifierID   uuid.UUID `json:"modifier_id" binding:"required"`
	ModifierName string    `json:"modifier_name"`
	PriceApplied float64   `json:"price_applied"`
}

type OrderItemRequest struct {
	MenuItemID uuid.UUID                  `json:"menu_item_id" binding:"required"`
	ItemName   string                     `json:"item_name"`
	UnitPrice  float64                    `json:"unit_price"`
	Quantity   int32                      `json:"quantity" binding:"required,gt=0,lte=50"`
	Notes      string                     `json:"notes" binding:"max=500"`
	Modifiers  []OrderItemModifierRequest `json:"modifiers"`
}

type PlaceOrderRequest struct {
	TableNumber string             `json:"table_number" binding:"required,max=20"`
	TableToken  string             `json:"table_token" binding:"max=128"`
	Items       []OrderItemRequest `json:"items" binding:"required,min=1,max=50"`
}

// PlaceOrder handles POST /api/v1/menus/:slug/orders
// Customers place an order. Initiates the 60-second Undo window.
func (ctrl *OrderController) PlaceOrder(c *gin.Context) {
	tenant, ok := middleware.GetTenantFromContext(c)
	if !ok || tenant == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "restaurant context missing"})
		return
	}

	var req PlaceOrderRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Retrieve or generate customer session token
	sessionToken := c.GetHeader("X-Session-Token")
	if sessionToken == "" {
		sessionToken = uuid.New().String()
	}

	// Map input to domain items
	domainItems := make([]domain.CreateOrderItemInput, len(req.Items))
	for i, it := range req.Items {
		var domainMods []domain.OrderItemModifier
		for _, m := range it.Modifiers {
			domainMods = append(domainMods, domain.OrderItemModifier{
				ModifierID:   m.ModifierID,
				ModifierName: m.ModifierName,
				PriceApplied: m.PriceApplied,
			})
		}
		domainItems[i] = domain.CreateOrderItemInput{
			MenuItemID: it.MenuItemID,
			ItemName:   it.ItemName,
			UnitPrice:  it.UnitPrice,
			Quantity:   it.Quantity,
			Notes:      it.Notes,
			Modifiers:  domainMods,
		}
	}

	orderInput := domain.CreateOrderInput{
		TenantID:             tenant.ID,
		TableNumber:          req.TableNumber,
		TableToken:           req.TableToken,
		CustomerSessionToken: sessionToken,
		Items:                domainItems,
	}

	order, err := ctrl.orderUsecase.PlaceOrder(c.Request.Context(), orderInput)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Pro: the order goes on its table's bill (opening one for the table's first order)
	if ctrl.billUsecase != nil {
		if err := ctrl.billUsecase.AttachOrder(c.Request.Context(), tenant, order); err != nil {
			log.Printf("order %s: could not put it on the table's bill: %v", order.ID, err)
		}
	}

	// Broadcast real-time order to chefs + managers + the table's waiter only (B5)
	if ctrl.notifier != nil {
		audience := domain.Audience{Roles: []domain.Role{domain.RoleChef, domain.RoleManager}}
		if order.WaiterID != nil {
			audience.UserIDs = []uuid.UUID{*order.WaiterID}
		}
		ctrl.notifier.NotifyStaff(tenant.ID, audience, "order:created", order)
	}

	c.JSON(http.StatusCreated, gin.H{
		"message":              "Order placed successfully",
		"order":                order,
		"session_token":        sessionToken,
		"grace_period_seconds": 60,
		"grace_period_ends_at": order.GracePeriodEndsAt,
	})
}

// UndoOrder handles POST /api/v1/menus/:slug/orders/:id/undo
// Allows customer to cancel the order within the 60-second grace window
func (ctrl *OrderController) UndoOrder(c *gin.Context) {
	tenant, ok := middleware.GetTenantFromContext(c)
	if !ok || tenant == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "restaurant context missing"})
		return
	}

	orderIDStr := c.Param("id")
	orderID, err := uuid.Parse(orderIDStr)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid order ID"})
		return
	}

	sessionToken := c.GetHeader("X-Session-Token")
	if sessionToken == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "X-Session-Token header is required to undo an order"})
		return
	}

	if err := ctrl.orderUsecase.UndoOrder(c.Request.Context(), tenant.ID, orderID, sessionToken); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Broadcast cancellation event to kitchen screen
	if ctrl.hub != nil {
		ctrl.hub.BroadcastToTenant(tenant.ID, "order:cancelled", gin.H{"order_id": orderID})
	}

	c.JSON(http.StatusOK, gin.H{
		"message":  "Order successfully cancelled",
		"order_id": orderID,
	})
}

// GetOrder handles GET /api/v1/menus/:slug/orders/:id
// Customers poll or track their live order status using their session token
func (ctrl *OrderController) GetOrder(c *gin.Context) {
	tenant, ok := middleware.GetTenantFromContext(c)
	if !ok || tenant == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "restaurant context missing"})
		return
	}

	orderIDStr := c.Param("id")
	orderID, err := uuid.Parse(orderIDStr)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid order ID"})
		return
	}

	sessionToken := c.GetHeader("X-Session-Token")
	if sessionToken == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "X-Session-Token header is required to track an order"})
		return
	}

	order, err := ctrl.orderUsecase.GetOrderByID(c.Request.Context(), tenant.ID, orderID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "order not found"})
		return
	}

	// Security: customer can only track their own session's order
	if order.CustomerSessionToken != sessionToken {
		c.JSON(http.StatusForbidden, gin.H{"error": "unauthorized to view this order"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data": order,
	})
}

// ListActiveOrders handles GET /api/v1/admin/orders
// Returns live orders for the kitchen display system (KDS)
func (ctrl *OrderController) ListActiveOrders(c *gin.Context) {
	tenantID, ok := middleware.GetTenantIDFromContext(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "restaurant tenant identification missing"})
		return
	}

	orders, err := ctrl.orderUsecase.GetActiveKitchenOrders(c.Request.Context(), tenantID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to fetch kitchen orders"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data": orders,
	})
}

// UpdateOrderStatus handles PATCH /api/v1/admin/orders/:id/status
// Chef or waiter moves order status (preparing, ready, delivered, cancelled)
func (ctrl *OrderController) UpdateOrderStatus(c *gin.Context) {
	tenantID, ok := middleware.GetTenantIDFromContext(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "restaurant tenant identification missing"})
		return
	}

	orderIDStr := c.Param("id")
	orderID, err := uuid.Parse(orderIDStr)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid order ID"})
		return
	}

	var req struct {
		Status string `json:"status" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "status is required"})
		return
	}

	// Map frontend "complete" alias to backend StatusDelivered
	if req.Status == "complete" {
		req.Status = string(domain.StatusDelivered)
	}

	// Validate allowed status transitions
	orderStatus := domain.OrderStatus(req.Status)
	switch orderStatus {
	case domain.StatusNotStarted, domain.StatusPreparing, domain.StatusReady, domain.StatusDelivered, domain.StatusCancelled:
		// Valid
	default:
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid status; allowed: not_started, preparing, ready, delivered, cancelled"})
		return
	}

	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return
	}
	actor := domain.Actor{ID: claims.UserID, Role: domain.NormalizeRole(claims.Role)}

	order, err := ctrl.orderUsecase.UpdateKitchenStatus(c.Request.Context(), actor, tenantID, orderID, orderStatus)
	switch {
	case errors.Is(err, domain.ErrStatusNotAllowed):
		c.JSON(http.StatusForbidden, gin.H{"error": err.Error()})
		return
	case errors.Is(err, domain.ErrBillState):
		c.JSON(http.StatusConflict, gin.H{"error": err.Error()})
		return
	case errors.Is(err, pgx.ErrNoRows):
		c.JSON(http.StatusNotFound, gin.H{"error": "order not found"})
		return
	case err != nil:
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update order status"})
		return
	}

	// Broadcast status update to kitchen + managers + the table's waiter only (B5)
	if ctrl.notifier != nil {
		statusAudience := domain.Audience{Roles: []domain.Role{domain.RoleChef, domain.RoleManager}}
		if order.WaiterID != nil {
			waiterID := *order.WaiterID
			alreadyIn := false
			for _, id := range statusAudience.UserIDs {
				if id == waiterID {
					alreadyIn = true
				}
			}
			if !alreadyIn {
				statusAudience.UserIDs = append(statusAudience.UserIDs, waiterID)
			}
		}
		ctrl.notifier.NotifyStaff(tenantID, statusAudience, "order:status_updated", gin.H{
			"order_id":     orderID,
			"status":       orderStatus,
			"table_number": order.TableNumber,
		})
		// Food ready rings a bell for the table's waiter only (or the managers without one)
		if orderStatus == domain.StatusReady {
			ctrl.notifier.NotifyStaff(tenantID, domain.WaiterOrManagers(order.WaiterID), "order:ready", gin.H{
				"order_id":     orderID,
				"table_number": order.TableNumber,
			})
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"message":  "order status updated successfully",
		"order_id": orderID,
		"status":   orderStatus,
	})
}

// MyTables handles GET /api/v1/admin/my-tables
// A waiter gets the tables they look after with their open orders; a manager gets every table
func (ctrl *OrderController) MyTables(c *gin.Context) {
	tenantID, ok := middleware.GetTenantIDFromContext(c)
	claims, hasClaims := middleware.GetAuthClaims(c)
	if !ok || !hasClaims {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return
	}

	waiterID := uuid.Nil
	if domain.NormalizeRole(claims.Role) == domain.RoleWaiter {
		waiterID = claims.UserID
	}

	tables, err := ctrl.orderUsecase.TablesWithOrders(c.Request.Context(), tenantID, waiterID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load tables"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": tables})
}

// CancelTableOrders handles DELETE /api/v1/admin/orders/table/:number
func (ctrl *OrderController) CancelTableOrders(c *gin.Context) {
	tenantID, ok := middleware.GetTenantIDFromContext(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "restaurant tenant identification missing"})
		return
	}
	tableNumber := strings.TrimSpace(c.Param("number"))
	if tableNumber == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "table number is required"})
		return
	}
	if !ctrl.mayCancel(c, tenantID) {
		return
	}
	if err := ctrl.orderUsecase.BulkCancelTableOrders(c.Request.Context(), tenantID, tableNumber); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to cancel table orders"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "table orders cancelled"})
}

// mayCancel answers 403 unless the signed-in person may cancel kitchen orders
func (ctrl *OrderController) mayCancel(c *gin.Context, tenantID uuid.UUID) bool {
	claims, ok := middleware.GetAuthClaims(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return false
	}
	actor := domain.Actor{ID: claims.UserID, Role: domain.NormalizeRole(claims.Role)}
	if !ctrl.orderUsecase.MayCancelKitchenOrders(c.Request.Context(), actor, tenantID) {
		c.JSON(http.StatusForbidden, gin.H{"error": domain.ErrStatusNotAllowed.Error()})
		return false
	}
	return true
}

// CancelAllActiveOrders handles DELETE /api/v1/admin/orders
func (ctrl *OrderController) CancelAllActiveOrders(c *gin.Context) {
	tenantID, ok := middleware.GetTenantIDFromContext(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "restaurant tenant identification missing"})
		return
	}
	if !ctrl.mayCancel(c, tenantID) {
		return
	}
	if err := ctrl.orderUsecase.BulkCancelAllActive(c.Request.Context(), tenantID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to cancel all orders"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "all active orders cancelled"})
}
