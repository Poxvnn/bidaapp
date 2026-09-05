from bson import ObjectId
from database.connection import DatabaseConnection


class ShopModel:
    COLLECTION = 'shops'

    def __init__(self):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]

    def get_all(self):
        return list(self.col.find({}).sort('name', 1))

    def get_by_id(self, id):
        return self.col.find_one({'_id': ObjectId(id)})

    def get_default(self):
        return self.col.find_one({'is_default': True})
