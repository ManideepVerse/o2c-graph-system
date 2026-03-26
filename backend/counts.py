import sqlite3
import os

db_path = os.path.join(os.path.dirname(__file__), 'o2c.db')
conn = sqlite3.connect(db_path)
cursor = conn.cursor()
cursor.execute("SELECT name FROM sqlite_master WHERE type='table'")
tables = cursor.fetchall()

print("Row counts for all tables:")
for table in sorted(tables):
    table_name = table[0]
    cursor.execute(f"SELECT COUNT(1) FROM {table_name}")
    count = cursor.fetchone()[0]
    print(f"- {table_name}: {count} records")
