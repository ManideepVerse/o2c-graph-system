import os
import sqlite3
from groq import Groq
from dotenv import load_dotenv
import re
import time

env_path = os.path.join(os.path.dirname(__file__), '.env')
load_dotenv(env_path)

# Lazily initialized — avoids crash at import if GROQ_API_KEY is missing
_groq_client = None

def get_groq_client() -> Groq:
    global _groq_client
    if _groq_client is None:
        api_key = os.environ.get("GROQ_API_KEY")
        if not api_key:
            raise RuntimeError("GROQ_API_KEY is not set in the environment.")
        _groq_client = Groq(api_key=api_key)
    return _groq_client

DB_PATH = os.path.join(os.path.dirname(__file__), 'o2c.db')

def get_schema_summary():
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("SELECT name FROM sqlite_master WHERE type='table'")
    tables = cursor.fetchall()
    
    schema_lines = []
    for (table_name,) in tables:
        schema_lines.append(f"Table: {table_name}")
        cursor.execute(f"PRAGMA table_info(\"{table_name}\")")
        columns = cursor.fetchall()
        cols_str = ", ".join([f"{col[1]} ({col[2]})" for col in columns])
        schema_lines.append(f"  Columns: {cols_str}")
    
    conn.close()
    return "\n".join(schema_lines)

JOIN_KEYS = """
Customer (business_partners) -> SalesOrder (sales_order_headers) ON businessPartner = soldToParty
SalesOrder -> SalesOrderItem (sales_order_items) ON salesOrder = salesOrder
SalesOrderItem -> DeliveryItem (outbound_delivery_items) ON salesOrder = referenceSdDocument
DeliveryItem -> DeliveryHeader (outbound_delivery_headers) ON deliveryDocument = deliveryDocument
DeliveryItem -> BillingItem (billing_document_items) ON deliveryDocument = referenceSdDocument OR (outbound_delivery_items.deliveryDocument = billing_document_items.referenceSdDocument AND outbound_delivery_items.deliveryDocumentItem = billing_document_items.referenceSdDocumentItem) -> Note: typically joined via referenceSdDocument. Wait, better to join on referenceSdDocument.
BillingItem -> BillingHeader (billing_document_headers) ON billingDocument = billingDocument
BillingHeader -> JournalEntry (journal_entry_items_accounts_receivable) ON accountingDocument = accountingDocument (Note: billing_document_headers.accountingDocument = journal_entry_items_accounts_receivable.accountingDocument) OR billingDocument = referenceDocument
JournalEntry -> Payment (payments_accounts_receivable) ON clearingAccountingDocument = clearingAccountingDocument
SalesOrderItem -> Product (products) ON material = product
Product -> BillingItem (billing_document_items) ON product = material
Product -> ProductDescription (product_descriptions) ON product = product
Customer -> Address (business_partner_addresses) ON businessPartner = businessPartner

To trace a billing document, join: billing_document_items -> outbound_delivery_items via referenceSdDocument -> sales_order_headers via referenceSdDocument -> journal_entry_items_accounts_receivable via accountingDocument -> payments_accounts_receivable via clearingAccountingDocument
"""

def generate_sql(message: str, history: list) -> str:
    schema = get_schema_summary()
    system_prompt = f"""You are an expert SQL assistant for a SQLite database describing an SAP Order-to-Cash system.
Your job is to read the user's natural language question and output EXACTLY ONLY a valid SQLite query to answer it.
Do NOT output markdown backticks (like ```sql). Output the plain query text.

CRITICAL GUARDRAIL:
If the user's message is unrelated to the dataset (e.g. general knowledge, capitals, math, poetry, Elon Musk), you MUST return EXACTLY the string: OFF_TOPIC
Do not return anything else.

SCHEMA:
{schema}

IMPORTANT JOINS:
{JOIN_KEYS}
"""
    
    chat_history = ""
    for msg in history[-5:]:
        chat_history += f"{msg.get('role', 'user')}: {msg.get('content', '')}\n"
    
    prompt = f"{system_prompt}\n\nChat history:\n{chat_history}\n\nCurrent Question: {message}\n\nReturn ONLY the SQL query, or OFF_TOPIC:"
    
    response = get_groq_client().chat.completions.create(
        model="llama-3.3-70b-versatile",
        messages=[{"role": "user", "content": prompt}],
        temperature=0.0
    )
    
    text = response.choices[0].message.content.strip()
    
    if not text:
       return "OFF_TOPIC"
    
    text = re.sub(r"^```sql\s*", "", text, flags=re.IGNORECASE)
    text = re.sub(r"^```\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    text = text.strip()
    return text

def chat_with_data(message: str, history: list) -> dict:
    sql = generate_sql(message, history)
    
    if "OFF_TOPIC" in sql.upper() and len(sql) < 20: 
        return {
            "answer": "This system is designed to answer questions related to the provided dataset only.",
            "sql": None,
            "rows": []
        }
        
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        cursor.execute(sql)
        rows = cursor.fetchall()
        rows_data = [dict(row) for row in rows]
        conn.close()
    except Exception as e:
        return {
            "answer": f"I tried to query the database but encountered an error: {str(e)}",
            "sql": sql,
            "rows": []
        }
    
    prompt = f"""You are a helpful data analyst. Answer the user's question concisely based on the data provided.

User Question: {message}
SQL Query Executed: {sql}
Database Results: {rows_data[:20]}

Format your answer nicely for the user. Do not mention SQLite or inner database mechanisms, just explain the real-world answer."""
    
    resp = get_groq_client().chat.completions.create(
        model="llama-3.3-70b-versatile",
        messages=[{"role": "user", "content": prompt}],
        temperature=0.3
    )
    
    answer = resp.choices[0].message.content.strip() if resp.choices else "No answer generated."
        
    return {
        "answer": answer,
        "sql": sql,
        "rows": rows_data
    }
