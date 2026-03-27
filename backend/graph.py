import sqlite3
import networkx as nx
import os
import random
from typing import Dict, Any, List

DB_PATH = os.path.join(os.path.dirname(__file__), 'o2c.db')
GRAPH = nx.DiGraph() 
GRAPH_BUILT = False

def get_db_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def build_graph() -> None:
    global GRAPH, GRAPH_BUILT
    GRAPH.clear()
    if not os.path.exists(DB_PATH):
        print("Database not found. Please run ingest.py first.")
        return
        
    conn = get_db_connection()
    
    tables: List[tuple] = [
        ("business_partners", "businessPartner", "Customer", "#3B82F6"),
        ("sales_order_headers", "salesOrder", "SalesOrder", "#22C55E"),
        ("sales_order_items", ["salesOrder", "salesOrderItem"], "SalesOrderItem", "#86EFAC"),
        ("outbound_delivery_headers", "deliveryDocument", "DeliveryHeader", "#F97316"),
        ("outbound_delivery_items", ["deliveryDocument", "deliveryDocumentItem"], "DeliveryItem", "#FED7AA"),
        ("billing_document_headers", "billingDocument", "BillingDocument", "#EF4444"),
        ("journal_entry_items_accounts_receivable", ["accountingDocument", "accountingDocumentItem"], "JournalEntry", "#A855F7"),
        ("payments_accounts_receivable", "clearingAccountingDocument", "Payment", "#EAB308"),
        ("products", "product", "Product", "#14B8A6"),
        ("plants", "plant", "Plant", "#6B7280"),
        ("business_partner_addresses", "businessPartner", "Address", "#EC4899"),
        ("product_descriptions", "product", "ProductDescription", "#06B6D4"),
    ]
    
    for t in tables:
        table_name = str(t[0])
        pk_cols = t[1] if isinstance(t[1], list) else [t[1]]
        node_type = str(t[2])
        color = str(t[3])
        try:
            rows = conn.execute(f"SELECT * FROM {table_name}").fetchall()
            for row in rows:
                row_dict = {k: str(v) for k, v in dict(row).items() if v is not None}
                pk_val = "-".join([str(row_dict[str(c)]) for c in pk_cols if str(c) in row_dict])
                node_id = f"{node_type}_{pk_val}"
                GRAPH.add_node(node_id, id=node_id, type=node_type, label=pk_val, color=color, metadata=row_dict)
        except sqlite3.OperationalError:
            pass
            
    def fetch_edges(query: str, from_type: str, to_type: str, from_cols: List[str], to_cols: List[str]) -> None:
        try:
            for r in conn.execute(query).fetchall():
                from_id = f"{from_type}_" + "-".join([str(r[c]) for c in from_cols])
                to_id = f"{to_type}_" + "-".join([str(r[c]) for c in to_cols])
                if GRAPH.has_node(from_id) and GRAPH.has_node(to_id):
                    GRAPH.add_edge(from_id, to_id)
        except Exception:
            pass

    fetch_edges("SELECT soldToParty, salesOrder FROM sales_order_headers", "Customer", "SalesOrder", ["soldToParty"], ["salesOrder"])
    fetch_edges("SELECT salesOrder, salesOrderItem FROM sales_order_items", "SalesOrder", "SalesOrderItem", ["salesOrder"], ["salesOrder", "salesOrderItem"])
    fetch_edges("SELECT referenceSdDocument, referenceSdDocumentItem, deliveryDocument, deliveryDocumentItem FROM outbound_delivery_items", "SalesOrderItem", "DeliveryItem", ["referenceSdDocument", "referenceSdDocumentItem"], ["deliveryDocument", "deliveryDocumentItem"])
    fetch_edges("SELECT deliveryDocument, deliveryDocumentItem FROM outbound_delivery_items", "DeliveryItem", "DeliveryHeader", ["deliveryDocument", "deliveryDocumentItem"], ["deliveryDocument"])
    fetch_edges("SELECT deliveryDocument, billingDocument FROM billing_document_items", "DeliveryHeader", "BillingDocument", ["deliveryDocument"], ["billingDocument"])
    fetch_edges("SELECT referenceDocument, accountingDocument, accountingDocumentItem FROM journal_entry_items_accounts_receivable WHERE referenceDocument IS NOT NULL", "BillingDocument", "JournalEntry", ["referenceDocument"], ["accountingDocument", "accountingDocumentItem"])
    fetch_edges("SELECT accountingDocument, accountingDocumentItem, clearingAccountingDocument FROM payments_accounts_receivable", "JournalEntry", "Payment", ["accountingDocument", "accountingDocumentItem"], ["clearingAccountingDocument"])
    fetch_edges("SELECT salesOrder, salesOrderItem, material FROM sales_order_items", "SalesOrderItem", "Product", ["salesOrder", "salesOrderItem"], ["material"])
    fetch_edges("SELECT deliveryDocument, deliveryDocumentItem, plant FROM outbound_delivery_items", "DeliveryItem", "Plant", ["deliveryDocument", "deliveryDocumentItem"], ["plant"])
    fetch_edges("SELECT businessPartner FROM business_partner_addresses", "Customer", "Address", ["businessPartner"], ["businessPartner"])
    fetch_edges("SELECT product FROM product_descriptions", "Product", "ProductDescription", ["product"], ["product"])

    print(f"InMemory Graph Summary: {GRAPH.number_of_nodes()} nodes, {GRAPH.number_of_edges()} edges")
    GRAPH_BUILT = True
    conn.close()

def get_initial_graph(limit_per_type: int = 40) -> Dict[str, Any]:
    global GRAPH, GRAPH_BUILT
    if not GRAPH_BUILT:
        build_graph()

    # Group nodes by type first, then sample up to limit from each group
    from collections import defaultdict
    groups: Dict[str, List] = defaultdict(list)
    for n, data in GRAPH.nodes(data=True):
        groups[data.get('type', 'Unknown')].append((n, data))

    # Shuffle within each group and sample evenly
    selected_nodes = []
    selected_node_ids = set()
    for node_type, group in groups.items():
        random.shuffle(group)
        for n, data in group[:limit_per_type]:
            selected_nodes.append(data)
            selected_node_ids.add(n)
            
    edges = []
    for u, v, data in GRAPH.edges(data=True):
        if u in selected_node_ids and v in selected_node_ids:
            edges.append({"source": u, "target": v, **data})
            
    return {"nodes": selected_nodes, "edges": edges}

def get_node_neighbors(node_type: str, node_id: str) -> Dict[str, Any]:
    global GRAPH, GRAPH_BUILT
    if not GRAPH_BUILT:
        build_graph()

    if not GRAPH.has_node(node_id):
        return {"nodes": [], "edges": []}

    nodes = [GRAPH.nodes[node_id]]
    node_ids = {node_id}
    edges = []
    
    for n_obj in GRAPH.predecessors(node_id):
        n = str(n_obj)
        if n not in node_ids:
            nodes.append(GRAPH.nodes[n])
            node_ids.add(n)
        edges.append({"source": n, "target": node_id})
        
    for n_obj in GRAPH.successors(node_id):
        n = str(n_obj)
        if n not in node_ids:
            nodes.append(GRAPH.nodes[n])
            node_ids.add(n)
        edges.append({"source": node_id, "target": n})
        
    return {"nodes": nodes, "edges": edges}

if __name__ == "__main__":
    build_graph()



