"""Migrate tables / menu_items / combos from Supabase → MongoDB.

Run: python scripts/supabase_migrate.py
Will WIPE the 3 target collections and re-import.
"""
import io
import json
import sys
import os
import urllib.request

# UTF-8 console
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# Allow `from database...` imports
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from database.connection import DatabaseConnection

SUPABASE_URL = 'https://ecyhbzoerxjaxmqiymaz.supabase.co'
KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVjeWhiem9lcnhqYXhtcWl5bWF6Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc2MzQwMzIzNCwiZXhwIjoyMDc4OTc5MjM0fQ.GcnAtB5_a1qRkPVBNjESJpWv9TzeZTOYLIxafsVe0V0'

HEADERS = {'apikey': KEY, 'Authorization': f'Bearer {KEY}', 'Accept': 'application/json'}


def sb_fetch(table):
    """Fetch all rows from a Supabase table (auto-paginates)."""
    all_rows = []
    offset = 0
    PAGE = 1000
    while True:
        req = urllib.request.Request(
            f'{SUPABASE_URL}/rest/v1/{table}?select=*&limit={PAGE}&offset={offset}',
            headers=HEADERS,
        )
        with urllib.request.urlopen(req, timeout=30) as r:
            rows = json.loads(r.read())
        all_rows.extend(rows)
        if len(rows) < PAGE:
            break
        offset += PAGE
    return all_rows


def migrate_tables(db):
    print('\n── Migrating: tables ──')
    src = sb_fetch('tables')
    print(f'  fetched {len(src)} rows from Supabase')

    db.tables.delete_many({})
    docs = []
    for r in src:
        status = r.get('status') or 'available'
        mongo_status = 'empty' if status == 'available' else status
        docs.append({
            'name': r['name'],
            'type': 'standard',
            'status': mongo_status,
            'hourly_rate': int(r.get('hourly_rate') or 0),
            'special_hours': r.get('special_hours') or [],
        })
    if docs:
        db.tables.insert_many(docs)
    print(f'  ✓ inserted {len(docs)} into MongoDB')


def migrate_menu_items(db):
    print('\n── Migrating: menu_items ──')
    src = sb_fetch('menu_items')
    print(f'  fetched {len(src)} rows from Supabase')

    db.menu_items.delete_many({})
    docs = []
    for r in src:
        docs.append({
            'name': r['name'],
            'price': int(r.get('price') or 0),
            'category': r.get('category') or 'Khác',
            'stock': int(r.get('quantity') or 0),
            'image_url': r.get('image') or '',
            'sku': r.get('sku') or '',
        })
    if docs:
        db.menu_items.insert_many(docs)
    print(f'  ✓ inserted {len(docs)} into MongoDB')


def migrate_combos(db):
    print('\n── Migrating: combos ──')
    src = sb_fetch('combos')
    print(f'  fetched {len(src)} rows from Supabase')

    db.combos.delete_many({})
    docs = []
    for r in src:
        docs.append({
            'name': r['name'],
            'price': int(r.get('price') or 0),
            'duration': int(r.get('duration_minutes') or 0),
            'description': '',
        })
    if docs:
        db.combos.insert_many(docs)
    print(f'  ✓ inserted {len(docs)} into MongoDB')


def main():
    print('=== SUPABASE → MONGODB MIGRATION ===')
    print('Target collections: tables, menu_items, combos')
    print('WARNING: target collections will be WIPED and re-imported.')

    db = DatabaseConnection.get_instance().db
    print(f'\nMongoDB: {db.name}')

    # Show current counts before wipe
    print('\nCurrent counts in MongoDB:')
    for c in ('tables', 'menu_items', 'combos'):
        print(f'  {c}: {db[c].count_documents({})}')

    migrate_tables(db)
    migrate_menu_items(db)
    migrate_combos(db)

    print('\n=== DONE ===')
    print('New counts in MongoDB:')
    for c in ('tables', 'menu_items', 'combos'):
        print(f'  {c}: {db[c].count_documents({})}')


if __name__ == '__main__':
    main()
