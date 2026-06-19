# Adaptive E-Commerce Cart Engine

A production-ready Shopping Cart microservice built with **Node.js, Express, and MongoDB (Mongoose)**. This engine implements multi-tenant session isolation, input validation, dynamic campaign pricing with stacking rules, and automated cart lifecycle management.

---

## Features

1. **Multi-Tenant Session & Schema Isolation**: Uses custom stateless headers (`x-user-id`) to isolate active carts. Enforces database constraints via a Mongoose partial unique index.
2. **Item Ingestion & Inventory Check**: Validates and updates item quantities in the cart, preventing clients from reserving or ordering more items than are in stock.
3. **Dynamic Campaign Pricing Engine**: Calculates checkout summaries by stacking value-based percentage discounts and category-diversity flat discounts.
4. **Feature X (Production-Ready Lifecycle & Soft Deletes)**:
   - **Lazy Expiration (TTL)**: Cart TTL defaults to 24 hours of inactivity. When checked lazily upon access, expired carts transition to an `expired` state.
   - **Soft Delete**: Clearing a cart transitions its status to `abandoned`.
   - **Hard Purge Scheduler**: Expired, completed, or abandoned carts are assigned a `ttlExpiresAt` timestamp, triggering MongoDB's TTL index to permanently delete the document after 30 days.
   - **Atomic Stock Deductions & Rollback**: Confirming checkout updates product stock atomically. If a concurrent inventory check fails mid-transaction, it triggers an immediate rollback to restore original stock levels.

---

## Directory Structure

```
├── src
│   ├── config
│   │   └── db.js            # MongoDB connection manager with retry mechanics
│   ├── controllers
│   │   ├── cartController.js     # Cart operations, checkout logic & transactions
│   │   ├── productController.js  # Catalog product views & seed controls
│   │   └── campaignController.js # Promotional campaign creation & retrieval
│   ├── middlewares
│   │   ├── auth.js          # Tenant isolation middleware (x-user-id header check)
│   │   ├── errorHandler.js  # Global centralized JSON error output
│   │   ├── rateLimiter.js   # API request protection (express-rate-limit)
│   │   └── validation.js    # Payload schema validator (Joi validation)
│   ├── models
│   │   ├── Cart.js          # Cart model with pre-save triggers & indexes
│   │   ├── Product.js       # Product model with SKU unique key and category index
│   │   └── Campaign.js      # Campaign rules storage (value & diversity criteria)
│   ├── routes
│   │   ├── cartRoutes.js    # Cart action mappings
│   │   ├── productRoutes.js # Product catalog action mappings
│   │   └── campaignRoutes.js# Campaign action mappings
│   └── app.js               # Express application middleware mounting
│   └── server.js            # HTTP Server bootstrapper & process-rejection handlers
├── tests
│   └── cart.test.js         # Integration tests (Supertest + Jest)
├── .env.example             # Configuration file template
├── seed.js                  # Database seeder script
└── package.json
```

---

## Schema Layouts

### 1. Product Schema
Defines the product catalog, pricing, and stock levels.
```javascript
{
  sku: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true },
  category: { type: String, required: true, index: true },
  price: { type: Number, required: true, min: 0 },
  stock: { type: Number, required: true, min: 0 },
  description: { type: String },
  isActive: { type: Boolean, default: true, index: true }
}
```

### 2. Campaign Schema
Configures the rules for both value-based percentage discounts and diversity-based flat rewards.
```javascript
{
  name: { type: String, required: true, unique: true },
  description: { type: String },
  type: { type: String, enum: ['value_based', 'diversity_based'], index: true },
  rules: {
    minSubtotal: { type: Number },
    minCategories: { type: Number },
    discountType: { type: String, enum: ['percentage', 'flat'] },
    discountValue: { type: Number }
  },
  isActive: { type: Boolean, default: true, index: true },
  priority: { type: Number, default: 0 }
}
```

### 3. Cart Schema
Represents the user session cart. It features locked product prices to safeguard against spontaneous mid-session adjustments and automatic purge indexes.
```javascript
{
  userId: { type: String, required: true, index: true },
  status: { type: String, enum: ['active', 'completed', 'abandoned', 'expired'], default: 'active', index: true },
  items: [
    {
      productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
      sku: { type: String, required: true },
      name: { type: String, required: true },
      category: { type: String, required: true, index: true },
      quantity: { type: Number, required: true, min: 1 },
      priceAtAddition: { type: Number, required: true, min: 0 }
    }
  ],
  expiresAt: { type: Date, index: true },
  ttlExpiresAt: { type: Date, index: { expireAfterSeconds: 0 } }
}
```

---

## API Route Specifications

All endpoints below (except Health, Product, and Campaign endpoints) require the `x-user-id` header to isolate user sessions.

### Cart API

| Method | Endpoint | Description | Headers | Request Body |
| :--- | :--- | :--- | :--- | :--- |
| **GET** | `/api/cart` | Retrieve current user's active cart | `x-user-id` | None |
| **POST** | `/api/cart/items` | Add item or increment quantity | `x-user-id` | `{ "productId": "...", "quantity": 1 }` |
| **PUT** | `/api/cart/items/:productId` | Override quantity (set to `0` to remove) | `x-user-id` | `{ "quantity": 2 }` |
| **DELETE** | `/api/cart/items/:productId` | Remove product item from active cart | `x-user-id` | None |
| **DELETE** | `/api/cart` | Abandon active cart (soft delete) | `x-user-id` | None |
| **GET** | `/api/cart/checkout` | Get subtotals and stacked campaigns breakdown | `x-user-id` | None |
| **POST** | `/api/cart/checkout/confirm` | Confirm checkout, decrease inventory | `x-user-id` | None |

### Product & Campaign API (Admin/Seeding Utilities)

| Method | Endpoint | Description | Request Body |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/products` | Get list of active catalog products | None |
| **POST** | `/api/products` | Create a catalog product (Validates SKU uniqueness) | `{ "sku": "SKU-1", "name": "Name", "category": "Electronics", "price": 99.99, "stock": 10 }` |
| **GET** | `/api/campaigns` | Get active promotional campaigns | None |
| **POST** | `/api/campaigns` | Create a campaign rule (value or diversity rules) | `{ "name": "Promo", "type": "value_based", "rules": { "minSubtotal": 100, "discountType": "percentage", "discountValue": 10 } }` |

---

## System Design Rationale

### 1. Session Strategy & Multi-Tenant Isolation
Since this is designed as a scalable microservice, it delegates authentication state to a standard header `x-user-id`. In a complete environment, this header is attached by an API Gateway or Auth Proxy that decodes the user token (JWT). 
To enforce isolation at the database level, a **partial unique index** is created on the `Cart` collection:
```javascript
cartSchema.index(
  { userId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } }
);
```
This guarantees that a user can never have more than one `active` cart document at a time, blocking race conditions during rapid concurrent requests.

### 2. Tiered Promotion Math & Stacking Policy
We implement **Option A (Stacked sequentially)**.
1. **Value-Based Tiers**: The system identifies the single value-based campaign matching the subtotal threshold that yields the *largest* discount value. This discount is subtracted from the subtotal first.
2. **Diversity-Based Tiers**: The unique category count is evaluated. The highest matching diversity campaign is applied on the *remaining running total*.
3. **Capping**: All deductions are capped at the current running total, preventing prices from dropping below $0.

---

## Setup & Running Locally

### Prerequisites
* **Node.js** (v16+)
* **MongoDB** (Running locally on `127.0.0.1:27017` or via connection string)

### 1. Installation
Clone the repository and install the dependencies:
```bash
npm install
```

### 2. Configure Environment
Create a `.env` file from the template:
```bash
cp .env.example .env
```
Ensure your `MONGODB_URI` points to a running instance.

### 3. Seed Database
Pre-populate the database with test products and campaign tiers:
```bash
npm run seed
```

### 4. Run the Server
Start the local server in development mode (using nodemon):
```bash
npm run dev
```
The server will bind to `http://localhost:3000`.

### 5. Running the Test Suite
The integration test suite runs on an isolated test database (`shopping-cart-test`):
```bash
npm test
```
All 14 tests verify schema validation, tenant isolation, price stacking, concurrency safety, and TTL states.
