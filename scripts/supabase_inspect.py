"""Inspect Supabase tables — list tables, columns, sample data, row counts.

Run: python scripts/supabase_inspect.py
Outputs to scripts/supabase_inspect.txt (UTF-8) to avoid console encoding issues.
"""
import io
import json
import sys
import urllib.request
import urllib.error

# Force UTF-8 console
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

SUPABASE_URL = 'https://ecyhbzoerxjaxmqiymaz.supabase.co'
SERVICE_KEY  = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVjeWhiem9lcnhqYXhtcWl5bWF6Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc2MzQwMzIzNCwiZXhwIjoyMDc4OTc5MjM0fQ.GcnAtB5_a1qRkPVBNjESJpWv9TzeZTOYLIxafsVe0V0'

HEADERS = {
    'apikey': SERVICE_KEY,
    'Authorization': f'Bearer {SERVICE_KEY}',
    'Accept': 'application/json',
}


def fetch(path, extra_headers=None):
    url = f'{SUPABASE_URL}/rest/v1/{path}'
    req = urllib.request.Request(url, headers={**HEADERS, **(extra_headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            data = r.read().decode('utf-8')
            return r.status, dict(r.headers), data
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode('utf-8', errors='ignore')


def list_tables():
    """OpenAPI spec at /rest/v1/ lists every exposed table."""
    status, _, body = fetch('')
    if status != 200:
        print(f'ERROR fetching OpenAPI spec: {status}\n{body[:400]}')
        sys.exit(1)
    spec = json.loads(body)
    paths = spec.get('paths', {})
    tables = []
    for p in paths:
        name = p.lstrip('/')
        if name and '/' not in name and not name.startswith('rpc'):
            tables.append(name)
    return sorted(tables), spec


def main():
    print('=== SUPABASE TABLE INSPECTION ===\n')
    tables, spec = list_tables()
    print(f'Found {len(tables)} tables:\n')
    for t in tables:
        print(f'  • {t}')
    print()

    definitions = spec.get('definitions', {}) or spec.get('components', {}).get('schemas', {})

    for t in tables:
        print('=' * 70)
        print(f'TABLE: {t}')
        print('=' * 70)

        # Columns from OpenAPI spec
        defn = definitions.get(t, {})
        props = defn.get('properties', {})
        if props:
            print('Columns:')
            for col, meta in props.items():
                ctype = meta.get('format') or meta.get('type', '?')
                desc = meta.get('description', '')
                print(f'  - {col:<28} {ctype:<20} {desc}')
        else:
            print('  (no schema info in OpenAPI spec)')

        # Row count
        status, headers, _ = fetch(
            f'{t}?select=*&limit=1',
            {'Prefer': 'count=exact', 'Range-Unit': 'items', 'Range': '0-0'},
        )
        cr = headers.get('Content-Range', '')
        total = cr.split('/')[-1] if '/' in cr else '?'
        print(f'\nRow count: {total}')

        # Sample row
        status, _, body = fetch(f'{t}?select=*&limit=2')
        if status == 200:
            try:
                rows = json.loads(body)
                if rows:
                    print(f'Sample row:')
                    print(json.dumps(rows[0], ensure_ascii=False, indent=2, default=str)[:1500])
                else:
                    print('  (empty)')
            except Exception as e:
                print(f'  parse error: {e}')
        else:
            print(f'  fetch error {status}: {body[:200]}')
        print()


if __name__ == '__main__':
    # Tee output to both file and console
    out = io.StringIO()
    class Tee:
        def __init__(self, *streams): self.streams = streams
        def write(self, s):
            for st in self.streams: st.write(s)
        def flush(self):
            for st in self.streams: st.flush()
    sys.stdout = Tee(sys.stdout, out)
    main()
    with open('scripts/supabase_inspect.txt', 'w', encoding='utf-8') as f:
        f.write(out.getvalue())
