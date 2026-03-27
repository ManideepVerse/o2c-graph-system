# SAP Order-to-Cash Graph System

## Project Overview

A context graph system with an LLM-powered query interface for SAP Order-to-Cash data.
Visualizes business entities as an interactive force-directed graph and answers natural
language questions using a two-step Text-to-SQL pipeline powered by Groq LLaMA 3.3.

The system ingests 19 JSONL entity folders from a real SAP dataset containing sales orders,
deliveries, billing documents, journal entries, payments, customers, products and plants.
All entities are unified into a SQLite database and a NetworkX in-memory graph. Users can
explore the graph visually by clicking nodes to expand neighbors, and query the data using
natural language which gets converted to SQL dynamically by LLaMA 3.3.

---

## Architecture

```
Data Ingestion:
  JSONL Files (19 entity folders)
       ↓ ingest.py
  SQLite Database (o2c.db)
       ↓ FastAPI Backend (graph.py + llm.py)
  React Frontend (GraphPanel + ChatPanel)

Query Pipeline:
  User Question
       ↓ Step A: Groq LLaMA 3.3 → SQL query (with schema + JOIN hints injected)
  SQLite → Raw rows
       ↓ Step B: Groq LLaMA 3.3 → Natural Language Answer
  Chat response returned to UI
```

---

## Graph Model

### Node Types (12 types)

| Node Type | Color | Source Table | Primary Key |
|---|---|---|---|
| Customer | Light Blue | business_partners | businessPartner |
| SalesOrder | Light Blue | sales_order_headers | salesOrder |
| SalesOrderItem | Light Pink | sales_order_items | salesOrder + salesOrderItem |
| DeliveryHeader | Light Blue | outbound_delivery_headers | deliveryDocument |
| DeliveryItem | Light Pink | outbound_delivery_items | deliveryDocument + deliveryDocumentItem |
| BillingDocument | Light Blue | billing_document_headers | billingDocument |
| JournalEntry | Light Blue | journal_entry_items_accounts_receivable | accountingDocument + accountingDocumentItem |
| Payment | Light Blue | payments_accounts_receivable | clearingAccountingDocument |
| Product | Light Pink | products | product |
| Plant | Light Pink | plants | plant |
| Address | Light Pink | business_partner_addresses | businessPartner |
| ProductDescription | Light Pink | product_descriptions | product |

### Edge Relationships (11 edges)

| From | To | Join Key |
|---|---|---|
| Customer | SalesOrder | businessPartner = soldToParty |
| SalesOrder | SalesOrderItem | salesOrder = salesOrder |
| SalesOrderItem | DeliveryItem | salesOrder+salesOrderItem = referenceSdDocument+referenceSdDocumentItem |
| DeliveryItem | DeliveryHeader | deliveryDocument = deliveryDocument |
| DeliveryHeader | BillingDocument | deliveryDocument = deliveryDocument (via billing_document_items) |
| BillingDocument | JournalEntry | billingDocument = referenceDocument |
| JournalEntry | Payment | accountingDocument+Item = accountingDocument+Item |
| SalesOrderItem | Product | material = product |
| DeliveryItem | Plant | plant = plant |
| Customer | Address | businessPartner = businessPartner |
| Product | ProductDescription | product = product |

---

## Dataset

The dataset is a real SAP Order-to-Cash snapshot with 19 entity types loaded into SQLite:

| Table | Row Count | Description |
|---|---|---|
| sales_order_headers | 100 | Sales order master records |
| sales_order_items | 167 | Line items per sales order |
| sales_order_schedule_lines | 179 | Delivery schedule per item |
| outbound_delivery_headers | 86 | Delivery documents |
| outbound_delivery_items | 137 | Items per delivery |
| billing_document_headers | 163 | Invoice headers |
| billing_document_items | 245 | Invoice line items |
| billing_document_cancellations | 80 | Cancelled invoices |
| journal_entry_items_accounts_receivable | 123 | Accounting entries |
| payments_accounts_receivable | 120 | Payment records |
| business_partners | 8 | Customer master |
| business_partner_addresses | 8 | Customer addresses |
| customer_company_assignments | 8 | Customer to company mapping |
| customer_sales_area_assignments | 28 | Customer sales area config |
| products | 69 | Product master |
| product_descriptions | 69 | Product names |
| plants | 44 | Warehouse/plant master |
| product_plants | 3,036 | Product to plant mapping |
| product_storage_locations | 16,723 | Storage location inventory |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Python + FastAPI |
| Database | SQLite (loaded from 19 JSONL entity folders via ingest.py) |
| Graph Layer | NetworkX (in-memory DiGraph built from SQLite joins at startup) |
| LLM | Groq LLaMA 3.3 Versatile (free tier) |
| Frontend | React + Vite + TailwindCSS |
| Graph Visualization | react-force-graph-2d |
| Deployment | Vercel (frontend) + Render (backend) |

---

## Why SQLite over Neo4j or PostgreSQL

The dataset is **static and read-only** — it represents a snapshot of SAP O2C transactions with no concurrent writes or updates. SQLite is ideal because:

- **Zero infrastructure overhead** — single `.db` file, no server process, no connection pooling required
- **LLMs generate better SQL than Cypher** — every major LLM has extensive SQL training data; Cypher/GQL is niche and error-prone for LLM generation
- **Single-file deployment** — the entire database ships as one committed file, no migration scripts or seed jobs required on Render
- **Sufficient performance** — at ~1,000 rows per table, query latency is under 5ms even without indexes

The graph (NetworkX DiGraph) sits in memory as a lightweight layer on top of SQLite purely for visualization — nodes and edges are derived from SQL joins at server startup.

---

## LLM Prompting Strategy

### Step A — Natural Language → SQL

The system prompt injects:
1. **Full schema** (`PRAGMA table_info` for every table) so the LLM knows all column names and types
2. **JOIN key reference** — a curated map of how tables link (e.g. `sales_order_headers.soldToParty = business_partners.businessPartner`)
3. **Conversation memory** — the last 5 messages from the chat history for context continuity
4. **Guardrail instruction** — if the question is off-topic, return the literal string `OFF_TOPIC`

The model is instructed to return **only** a plain SQL string (no markdown fences). A post-processing regex strips any accidental backtick fences before execution.

### Step B — SQL Results → Natural Language Answer

A second Groq call receives:
- The original user question
- The executed SQL query
- Up to 20 rows of results

The model is instructed to explain the data in plain English without mentioning SQLite internals.

---

## Guardrails

Off-topic detection is implemented in **Step A** of the pipeline:

- The system prompt explicitly instructs the LLM: *"If the user's message is unrelated to the dataset, return EXACTLY the string: OFF_TOPIC"*
- The backend checks `if "OFF_TOPIC" in sql.upper() and len(sql) < 20` before executing
- Rejected queries return: *"This system is designed to answer questions related to the provided dataset only."*
- The frontend renders guardrail responses in an amber warning card with a `GUARDRAIL ALERT` badge

**Test cases that trigger the guardrail:**
- "What is the capital of France?"
- "Write me a poem"
- "Who is Elon Musk?"
- "2 + 2"

---

## Features

### Graph Visualization

- Force-directed graph with ~500 nodes and all relationship edges
- Two-tone color scheme — light blue (`#93C5FD`) for primary flow nodes, light pink (`#FCA5A5`) for supporting nodes
- Click any node to expand its full metadata and 1-hop neighbors in a side panel
- Progressive graph expansion — clicking neighbors in the panel adds them to the canvas
- Color-coded legend showing all 12 node types
- Node highlighting — document IDs mentioned in chat responses pulse white on the graph

### LLM Chat Interface

- Natural language to SQL translation using Groq LLaMA 3.3 Versatile
- Two-step pipeline — Step A generates SQL, Step B translates results to plain English
- Conversation memory — last 5 messages passed as context on every request
- Collapsible SQL query display below each answer for transparency
- Starter query chips for the three most common questions
- Full error handling — friendly message shown if backend is unreachable

### Guardrails

- Off-topic queries detected in Step A and rejected before SQL is executed
- Exact rejection message: *"This system is designed to answer questions related to the provided dataset only."*
- Amber warning card styling with `GUARDRAIL ALERT` badge in the UI
- Tested against: general knowledge, creative writing, math, celebrity questions

### Example Queries That Work

- Which products have the most billing documents?
- Trace billing document 90504248
- Show me broken O2C flows (delivered but not billed, billed without delivery)
- How many sales orders are there?
- What is the total revenue by customer?
- Find sales orders delivered but not billed

---

## Local Setup

1. **Clone the repo**
   ```bash
   git clone <repo-url>
   cd O2C_System
   ```

2. **Add your Groq API key**
   ```bash
   echo "GROQ_API_KEY=your_key_here" > backend/.env
   ```
   Get a free key at https://console.groq.com

3. **Install Python dependencies**
   ```bash
   python -m venv .venv
   .venv\Scripts\activate   # Windows
   pip install -r backend/requirements.txt
   ```

4. **Ingest data into SQLite** *(skip if o2c.db is already committed)*
   ```bash
   python -m backend.ingest
   ```

5. **Start the backend**
   ```bash
   python -m uvicorn backend.main:app --reload --port 8000
   ```

6. **Start the frontend** (new terminal)
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

   Open http://localhost:5173

---

## Deployment

### Backend — Render.com

1. Push repo to GitHub
2. Create a new **Web Service** on Render, connect the GitHub repo
3. Set **Build Command**: `pip install -r backend/requirements.txt`
4. Set **Start Command**: `python -m uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
5. Add environment variable: `GROQ_API_KEY` = your key
6. Deploy — the `o2c.db` file is committed so no ingest step is needed

### Frontend — Vercel

1. Import the GitHub repo in Vercel
2. Set **Root Directory**: `frontend`
3. Add environment variable: `VITE_API_URL` = `https://your-render-service.onrender.com`
4. Deploy
