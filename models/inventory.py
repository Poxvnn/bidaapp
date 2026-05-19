from bson import ObjectId
from datetime import datetime, timezone
from database.connection import DatabaseConnection


class InventoryModel:
    COLLECTION = 'inventory_logs'

    def __init__(self):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]

    def get_logs(self, item_id=None, limit=50):
        q = {}
        if item_id:
            q['item_id'] = ObjectId(item_id)
        return list(self.col.find(q).sort('created_at', -1).limit(limit))

    def log(self, item_id, item_name, action, qty, note='', staff_id=None):
        doc = {
            'item_id': ObjectId(item_id),
            'item_name': item_name,
            'action': action,
            'qty': int(qty),
            'note': note,
            'staff_id': staff_id,
            'created_at': datetime.now(timezone.utc),
        }
        self.col.insert_one(doc)
