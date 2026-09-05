from bson import ObjectId
from database.connection import DatabaseConnection


class ComboModel:
    COLLECTION = 'combos'

    def __init__(self):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]

    def get_all(self, shop_id=None):
        q = {'shop_id': shop_id} if shop_id else {}
        return list(self.col.find(q).sort('price', 1))

    def get_by_id(self, id):
        return self.col.find_one({'_id': ObjectId(id)})

    def create(self, name, duration, price, description='', shop_id=None):
        doc = {
            'name': name,
            'duration': int(duration),
            'price': int(price),
            'description': description,
            'shop_id': shop_id,
        }
        result = self.col.insert_one(doc)
        return str(result.inserted_id)

    def update(self, id, data):
        if 'duration' in data:
            data['duration'] = int(data['duration'])
        if 'price' in data:
            data['price'] = int(data['price'])
        self.col.update_one({'_id': ObjectId(id)}, {'$set': data})

    def delete(self, id):
        self.col.delete_one({'_id': ObjectId(id)})
