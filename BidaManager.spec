# -*- mode: python ; coding: utf-8 -*-

block_cipher = None

a = Analysis(
    ['run.py'],
    pathex=[],
    binaries=[],
    datas=[
        ('web/templates', 'web/templates'),
        ('web/static',    'web/static'),
        ('logo.ico',      '.'),
        ('logo.png',      '.'),
        ('.env',          '.'),
    ],
    hiddenimports=[
        # pywebview Windows backend
        'webview.platforms.edgechromium',
        'webview.platforms.winforms',
        # MongoDB driver
        'pymongo',
        'bson',
        # DNS support for MongoDB SRV URIs (mongodb+srv://...)
        'dns',
        'dns.resolver',
        'dns.rdtypes',
        'dns.rdtypes.IN',
        'dns.rdtypes.IN.A',
        'dns.rdtypes.IN.AAAA',
        'dns.rdtypes.IN.SRV',
        'dns.rdtypes.ANY',
        'dns.rdtypes.ANY.NS',
        'dns.rdtypes.ANY.SOA',
        # Project modules loaded lazily (inside functions)
        'models.settings_model',
        'models.shift',
        'models.session',
        'models.retail_sale',
        'models.debt',
        'models.menu_item',
        'models.combo',
        'models.staff',
        'models.table',
        'models.inventory',
        'models.pay_period',
        'services.auth',
        'database.connection',
        'version',
        'updater',
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)
pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.zipfiles,
    a.datas,
    [],
    name='BidaManager',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon='logo.ico',
)
