"""Reset all tables to 'empty' and cancel any active sessions."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from database.connection import DatabaseConnection

db = DatabaseConnection.get_instance().db

r = db.tables.update_many({}, {'$set': {'status': 'empty'}})
print(f'Updated {r.modified_count} tables to "empty"')

a = db.sessions.update_many({'status': 'active'}, {'$set': {'status': 'cancelled'}})
print(f'Cancelled {a.modified_count} active sessions')
