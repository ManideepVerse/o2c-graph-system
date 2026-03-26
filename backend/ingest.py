import os
import json
import sqlite3
import glob

DB_PATH = os.path.join(os.path.dirname(__file__), 'o2c.db')
DATA_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'sap-o2c-data'))

def flatten_dict(d, parent_key='', sep='_'):
    items = []
    for k, v in d.items():
        new_key = f"{parent_key}{sep}{k}" if parent_key else k
        if isinstance(v, dict):
            items.extend(flatten_dict(v, new_key, sep=sep).items())
        else:
            items.append((new_key, v))
    return dict(items)

def init_db():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    conn = sqlite3.connect(DB_PATH)
    
    for folder in os.listdir(DATA_DIR):
        folder_path = os.path.join(DATA_DIR, folder)
        if not os.path.isdir(folder_path):
            continue
            
        jsonl_files = glob.glob(os.path.join(folder_path, '*.jsonl'))
        if not jsonl_files:
            continue
            
        table_name = folder
        records = []
        for file in jsonl_files:
            with open(file, 'r', encoding='utf-8') as f:
                for line in f:
                    if not line.strip(): continue
                    record = json.loads(line)
                    records.append(flatten_dict(record))
                    
        if not records:
            continue
            
        all_keys = set()
        for r in records:
            all_keys.update(r.keys())
        all_keys = sorted(list(all_keys))
        
        columns = [f'"{k}" TEXT' for k in all_keys] 
        create_stmt = f"CREATE TABLE {table_name} ({', '.join(columns)})"
        conn.execute(create_stmt)
        
        placeholders = ', '.join(['?' for _ in all_keys])
        insert_stmt = f"INSERT INTO {table_name} ({', '.join([f'\"{k}\"' for k in all_keys])}) VALUES ({placeholders})"
        
        insert_data = []
        for r in records:
            row = [r.get(k, None) for k in all_keys]
            row = [str(x) if isinstance(x, (list, dict)) else x for x in row]
            insert_data.append(row)
            
        conn.executemany(insert_stmt, insert_data)
        conn.commit()
        print(f"Ingested {len(records)} records into {table_name}")
        
    conn.close()

if __name__ == "__main__":
    init_db()
    print("Ingestion complete. DB saved to", DB_PATH)
