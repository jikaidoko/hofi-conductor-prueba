# Conductor page — rung P1 (ADR 0014)

A static page with no network access. It generates the conductor's Ed25519 key with WebCrypto,
with a non-extractable private half, and keeps it in IndexedDB. It shows the public key and its
`kid`, signs a test liveness verdict, and builds a device report. It signs only a nonce it has just
generated and has no field to enter one, so it cannot be used to sign a real alta. It is not the alta yet: the
conductor flow (session, QR, code, closing) is rung P4.

| File | What it is |
|---|---|
| `verdict.mjs` | The verdict format of `offchain/hofi_passport/liveness_verdict.py`, browser-safe (no `Buffer`) |
| `keylife.mjs` | Creates the key once per device: never over an existing one, and only reported once stored |
| `keystore.mjs` | The key in IndexedDB, and the request for persistent storage |
| `app.mjs`, `index.html`, `style.css` | The page. CSP `connect-src 'none'`: it cannot call any service |
| `manifest.webmanifest` | Lets the page be installed to the home screen. On iOS this is what protects the key from the 7-day eviction (ADR 0012) |

## Checks

```bash
npm test                                       # here: golden vector produced by the Python verifier
python ../../offchain/conductor_veredicto_itest.py   # fresh keys, verified by the SERVER's code
```

Neither one runs in CI: the reusable CI's Node job points at `sellado-js` only.

Local run (`localhost` is a secure context, so WebCrypto works):

```bash
python -m http.server 8765 --bind 127.0.0.1    # then open http://127.0.0.1:8765/index.html
```

## Device test (the rung's gate, run by the owner)

A phone needs HTTPS, and `localhost` only counts on the same machine. Which host to use is
decision D-D of ADR 0014. The page holds no pilot secret and talks to no service, and a test key
is never registered, so a provisional HTTPS host is enough for this test. The owner approved one on
15-dic-2026: <https://jikaidoko.github.io/hofi-conductor-prueba/> (public repo
`jikaidoko/hofi-conductor-prueba`, branch `gh-pages`, static files only). The key belongs to that
origin: changing the URL loses it.

**Never register a key created on that host.** An origin is the scheme, host and port, without the
path, so every GitHub Pages site of the account shares `jikaidoko.github.io`, and code on any of
them could sign with the stored key. The definitive page needs an origin of its own (ADR 0014, D-D).

On a real Android and a real iPhone:

1. Open the page and install it to the home screen.
2. Open it **from the home screen icon**, not from the browser tab: on iOS the installed app keeps
   its own storage, so a key made in the tab may not be there. Generate the key, sign, and use "Copiar reporte". Save the report as `reporte.json`.
3. Run `python offchain/conductor_veredicto_itest.py --reporte reporte.json`. It must print `OK`.
4. Close the app completely, reopen it, and sign again. The report must say `key_reloaded: true`
   with the same `kid`.
5. On the iPhone only, leave it unused for more than 7 days, then repeat step 4.

Write down the device, browser, OS version and each result in `odd/tasks/app-alta-v2.md`.
