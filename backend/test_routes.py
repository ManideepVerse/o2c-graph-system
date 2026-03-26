from fastapi.testclient import TestClient
from backend.main import app
import json

client = TestClient(app)

def run_tests():
    print("Testing /api/graph...")
    res = client.get("/api/graph")
    assert res.status_code == 200
    data = res.json()
    print("Graph test OK. Nodes:", len(data["nodes"]), "Edges:", len(data["edges"]))
    
    print("Testing /api/node/{node_type}/{node_id}...")
    if len(data["nodes"]) > 0:
        sample_node = data["nodes"][0]
        ni = sample_node["id"]
        nt = sample_node["type"]
        res = client.get(f"/api/node/{nt}/{ni}")
        assert res.status_code == 200
        n_data = res.json()
        print("Node test OK. Neighbors fetched.")
    
    print("Testing /api/schema...")
    res = client.get("/api/schema")
    assert res.status_code == 200
    print("Schema test OK. Length of schema:", len(res.json()["schema"]))
    
    print("Testing /api/chat...")
    res = client.post("/api/chat", json={"message": "hello", "history": []})
    assert res.status_code == 200
    print("Chat test OK. Answer:", res.json()["answer"])

if __name__ == "__main__":
    run_tests()


