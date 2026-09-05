from bson import ObjectId
from database.connection import DatabaseConnection


class MenuItemModel:
    COLLECTION = 'menu_items'

    def __init__(self):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]

    def get_all(self, shop_id=None):
        q = {'shop_id': shop_id} if shop_id else {}
        return list(self.col.find(q).sort('category', 1))

    def get_by_id(self, id):
        return self.col.find_one({'_id': ObjectId(id)})

    def get_by_category(self, category):
        return list(self.col.find({'category': category}))

    def get_categories(self):
        return self.col.distinct('category')

    def create(self, name, price, category, stock=0, image_url='', sku='', shop_id=None):
        doc = {
            'name': name,
            'price': int(price),
            'category': category,
            'stock': int(stock),
            'image_url': image_url,
            'sku': sku,
            'shop_id': shop_id,
        }
        result = self.col.insert_one(doc)
        return str(result.inserted_id)

    def update(self, id, data):
        if 'price' in data:
            data['price'] = int(data['price'])
        if 'stock' in data:
            data['stock'] = int(data['stock'])
        self.col.update_one({'_id': ObjectId(id)}, {'$set': data})

    def delete(self, id):
        self.col.delete_one({'_id': ObjectId(id)})

    def adjust_stock(self, id, delta):
        self.col.update_one({'_id': ObjectId(id)}, {'$inc': {'stock': delta}})
