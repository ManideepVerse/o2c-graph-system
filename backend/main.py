from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import sqlite3
import os

from .graph import get_initial_graph, get_node_neighbors
from .llm import chat_with_data

app = FastAPI(title="SAP O2C Graph API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_PATH = os.path.join(os.path.dirname(__file__), 'o2c.db')

class ChatRequest(BaseModel):
    message: str
    history: list = []

@app.get("/")
def health_check():
    return {"status": "healthy", "service": "SAP O2C Graph API"}

@app.get("/api/graph")
def api_graph():
    return get_initial_graph()

@app.get("/api/node/{node_type}/{node_id}")
def api_node(node_type: str, node_id: str):
    full_node_id = node_id if node_id.startswith(node_type + "_") else f"{node_type}_{node_id}"
    data = get_node_neighbors(node_type, full_node_id)
    if not data["nodes"]:
        raise HTTPException(status_code=404, detail="Node not found")
    return data

@app.get("/api/schema")
def api_schema():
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
    return {"schema": "\\n".join(schema_lines)}



@app.post("/api/chat")
def api_chat(req: ChatRequest):
    return chat_with_data(req.message, req.history)


