# Architectural Design Document: Shopping Cart Engine

This document outlines the High-Level Design (HLD) and Low-Level Design (LLD) patterns, database schema logic, validation strategy, edge case mitigations, and architectural trade-offs applied to the Adaptive E-Commerce Cart Engine.

---

## 1. High-Level Design (HLD)

The microservice follows a standard **layered architecture** to enforce the separation of concerns. It is designed to run behind an API gateway in a distributed containerized environment.

```mermaid
graph TD
  Client[Client Application] -->|HTTP Request with x-user-id| Gateway[API Gateway / Load Balancer]
  Gateway -->|Route & Header| App[Express Application app.js]
  
  subgraph Middleware Layer
    App --> Auth[Auth Session Isolator]
    Auth --> RateLimit[IP Rate Limiter]
    RateLimit --> Validator[Joi Schema Validator]
  end

  subgraph Controller Layer
    Validator --> CartCtrl[Cart Controller]
    CartCtrl --> PricingSvc[Pricing Service]
  end

  subgraph Database Layer
    CartCtrl -->|Read/Write Carts| MongoCart[(MongoDB: Carts Collection)]
    CartCtrl -->|Atomic Stock Updates| MongoProd[(MongoDB: Products Collection)]
    PricingSvc -->|Read active promos| MongoCamp[(MongoDB: Campaigns Collection)]
  end
```

### HLD Principles Applied:
* **Stateless Authenticated Requests**: The cart service relies on the caller (typically an API Gateway or user authentication proxy) to validate sessions and forward the user's ID via the `x-user-id` header. This makes the service horizontally scalable, as individual server instances do not need to share local session stores.
* **Resilient Connectivity**: The connection to MongoDB (`db.js`) includes a structured connection loop with a retry threshold (5 attempts) and delay intervals (5000ms). This prevents the application container from crashing if MongoDB is temporarily restarting or experiencing network jitter during start-up.
* **Granular Security and Resource Protection**: Rate limits protect endpoints against distributed denial of service (DDoS) and scripting attacks. General GET requests have normal thresholds, while sensitive actions (like checkout confirmations) are isolated and rate-limited more strictly.

---

## 2. Low-Level Design (LLD)

### A. Cart Lifecycle State Machine (Feature X)
Active carts undergo state transitions to preserve data integrity and support future business analytics (e.g. retargeting users with abandoned carts). Rather than deleting carts outright, they are archived using a status-based state machine:

```mermaid
stateDiagram-v2
  [*] --> active: Item Ingested (Cart Created)
  
  active --> active: Add / Modify / Remove Items
  
  active --> expired: Lazy Expiry (24 hours of inactivity)
  active --> abandoned: User clears cart (DELETE /api/cart)
  active --> completed: Confirm Checkout (Success)
  
  expired --> [*]: Hard Purge (MongoDB TTL Index - 30 days)
  abandoned --> [*]: Hard Purge (MongoDB TTL Index - 30 days)
  completed --> [*]: Hard Purge (MongoDB TTL Index - 30 days)
```

* **Transition Rules**:
  * **Lazy Expiration (TTL)**: On every user access (GET/POST/PUT/DELETE), the controller evaluates `cart.isExpired()`. If the active cart has exceeded the inactivity threshold (configured via `CART_TTL_SECONDS`), its state changes to `expired`. The DB record is saved, and a clean empty cart structure is returned to the user, mimicking a fresh session.
  * **Soft Delete**: When a user clears their cart, the status is set to `abandoned`.
  * **Hard Purge**: MongoDB's native TTL index cleans up old documents automatically to manage storage. To prevent active carts from disappearing, a pre-save hook removes the `expiresAt` field from inactive carts and sets a `ttlExpiresAt` timestamp scheduled 30 days in the future. The TTL index is configured on `ttlExpiresAt` with an expiration parameter of 0:
    ```javascript
    cartSchema.index({ ttlExpiresAt: 1 }, { expireAfterSeconds: 0 });
    ```

### B. Concurrency Control & Stock Rollback (LLD/Database Layer)
When multiple customers checkout simultaneously, race conditions can cause double-selling (over-allocation of inventory). To prevent this without the heavy overhead of multi-document database locks, we implement **Optimistic Concurrency Control (OCC)** at the document update boundary:

1. During checkout confirmation, the system loops through all items in the cart.
2. For each item, it executes an atomic update query on MongoDB:
   ```javascript
   Product.updateOne(
     { _id: item.productId, stock: { $gte: item.quantity }, isActive: true },
     { $inc: { stock: -item.quantity } }
   );
   ```
3. If `modifiedCount` returns `0`, it indicates that another thread depleted the stock between the initial reading and the update.
4. **Immediate Rollback**: The checkout aborts, throwing a `400 Bad Request`. To keep the catalog correct, the system increments the stock back up for all products successfully deducted before the failure:
   ```javascript
   for (const rolledBackItem of successfullyDeducted) {
     await Product.updateOne({ _id: rolledBackItem.productId }, { $inc: { stock: rolledBackItem.quantity } });
   }
   ```

### C. Tiered Promotional Pricing Engine
The engine splits promotions into **Value-Based** (subtotal size) and **Diversity-Based** (unique category count) campaigns.
* **Stacking Logic (Option A - Sequential)**:
  $$\text{Subtotal} = \sum (\text{item.priceAtAddition} \times \text{item.quantity})$$
  $$\text{Running Total}_1 = \text{Subtotal} - \text{MaxEligibleValueDiscount}(\text{Subtotal})$$
  $$\text{Final Total} = \text{Running Total}_1 - \text{MaxEligibleDiversityDiscount}(\text{Running Total}_1)$$
* This ensures that value-based percentage discounts are applied first, and flat diversity rewards are deducted from the remaining subtotal, which matches standard industry billing procedures.
* **Price Locking**: At ingestion time, the product's current price is saved to the cart item (`priceAtAddition`). This locks the price, preventing subsequent changes to the database catalog from altering the cart subtotal without the customer's interaction. Price locks are refreshed only when the customer updates item quantities or adds new products.

---

## 3. Data Integrity & Validation Strategy

We implement **defensive input validation** to intercept corrupt payloads before they reach controllers or Mongoose schemas:

* **Layered Validation**:
  * **Application Layer**: Handled using **Joi** schemas. Validates request variables (e.g. quantities must be positive integers, ObjectIds must be structurally valid 24-character hex strings). It strips out unrecognized request keys (`stripUnknown: true`) to prevent parameter pollution or malicious fields.
  * **Schema Constraint Layer**: Handled by Mongoose validation rules (e.g. `min: 0` constraints on price and stock).
  * **Database Constraint Layer**: Handled by unique indices (e.g. SKU uniqueness for products, Campaign name uniqueness, and user active-cart uniqueness).

---

## 4. Edge Cases Handled

| Edge Case | Solution / Mitigation |
| :--- | :--- |
| **Out-of-Stock during Cart Addition** | Checked on POST `addItem`. If requested quantity exceeds catalog stock, request returns `400 Bad Request`. |
| **Out-of-Stock during Checkout** | Re-checked atomically on POST `/confirm` using `$gte: item.quantity` criteria. If a conflict occurs, any successful stock updates are rolled back immediately. |
| **Negative / Float Quantities** | Blocked at the application layer by Joi validation (quantity must be an integer, min value 1). |
| **Discount Exceeds Subtotal** | The pricing engine caps discounts: `discountAmount = Math.min(discountAmount, currentSubtotal)`, ensuring the final total is never negative. |
| **Concurrent Active Carts** | A partial unique index on `{ userId: 1, status: 1 }` (where `status: 'active'`) prevents a user from creating multiple active carts concurrently. |
| **Replay Checkout Attacks** | Confirming checkout transitions the cart status to `'completed'`. Subsequent checkout queries or confirmations fail immediately, as the cart is no longer `'active'`. |

---

## 5. Architectural Trade-offs

### Lazy Expiration vs. Background Cron Jobs
* **Background Cron**: Running a database poller every minute to find and expire old carts consumes resources (CPU and DB connections) even when the system is idle.
* **Lazy Expiration (Selected)**: The cart's expiration is checked only when a request is made for that specific cart. This scales to millions of users, as CPU cycles are spent only on active traffic.
* **Archival Purging**: The MongoDB TTL index on the `ttlExpiresAt` field handles permanent deletion. This keeps the database size under control without impacting real-time API performance.

### Logical vs. Physical Session Isolation
* Carts are isolated logically using a indexed `userId` filter rather than spinning up physical databases per tenant. This is standard for microservices, keeping architecture cost-effective while meeting performance SLA expectations.
