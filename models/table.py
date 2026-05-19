from bson import ObjectId
from database.connection import DatabaseConnection


class TableModel:
    COLLECTION = 'tables'

    def __init__(self):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]

    def get_all(self):
        return list(self.col.find().sort('name', 1))

    def get_by_id(self, id):
        return self.col.find_one({'_id': ObjectId(id)})

    def create(self, name, type='standard', hourly_rate=0, special_hours=None):
        doc = {
            'name': name,
            'type': type,
            'status': 'empty',
            'hourly_rate': int(hourly_rate or 0),
            'special_hours': special_hours or [],
        }
        result = self.col.insert_one(doc)
        return str(result.inserted_id)

    def update(self, id, data):
        self.col.update_one({'_id': ObjectId(id)}, {'$set': data})

    def delete(self, id):
        self.col.delete_one({'_id': ObjectId(id)})

    def set_status(self, id, status):
        self.col.update_one({'_id': ObjectId(id)}, {'$set': {'status': status}})
