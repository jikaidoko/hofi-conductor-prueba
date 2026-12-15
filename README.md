# Conductor page: device test

Provisional host for testing a static page on real phones. It checks that a browser can generate a
non-extractable Ed25519 key with WebCrypto, keep it in IndexedDB between visits, and sign with it.

The page calls no service (`connect-src 'none'`) and holds no secrets. Keys generated here are test
keys and are never registered anywhere. This is not a production service.
