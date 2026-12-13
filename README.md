just easy to look into website

https://casebook-access-demo.onrender.com

# Casebook — consent-based access management demo

Casebook is a local academic prototype for account registration and **user-initiated 1:1 facial verification**. A person claims one specific account; the app compares the camera capture to that account’s previously enrolled descriptor. It does not search across users.

## Requirements

- Windows 10/11 and the project’s Python 3.14 virtual environment.
- A webcam and a modern browser with camera permission.
- Internet access on the registration/verification pages so the pinned face-api.js library and model weights can load from jsDelivr.
- The server must run under the same Windows user account that enrolled the templates. Windows DPAPI protects templates for that user.

No Python packages or Node.js packages are required. Face detection, landmarks and descriptor extraction run in the browser. The Python standard-library server stores account information and DPAPI-encrypted descriptors in `access.db`.

## Run in PowerShell

```powershell
cd "C:\Users\HP\Desktop\cs\project cr\landing"
.venv\Scripts\python.exe --version
$env:CASEBOOK_PORT = "8002"
$env:CASEBOOK_ADMIN_USER = "admin"
$env:CASEBOOK_ADMIN_PASSWORD = "admin123"
.venv\Scripts\python.exe -u server.py
```

Replace the example password with one you choose. Open [http://127.0.0.1:8002](http://127.0.0.1:8002) in Chrome on the same computer and sign in with that local operator account. Keep PowerShell open; stop the server with **Ctrl+C**. The server binds only to `127.0.0.1`.

If port 8002 is in use, choose another port in `CASEBOOK_PORT` and use the same port in the browser URL. For a randomly generated one-time password, leave `CASEBOOK_ADMIN_PASSWORD` unset; the server prints it at startup.

## Use the application

1. In **Register user**, enter a unique user ID and profile details.
2. Choose **Camera capture** or **Upload image**. Use a clear image containing exactly one consenting user. Review the preview and capture again if needed.
3. Confirm the consent checkbox and register. The source image stays in the browser and is not uploaded. A 128-value face descriptor is sent to the local server and encrypted with Windows DPAPI before it is written to SQLite.
4. In **Verify identity**, select the account the person claims, start the camera, capture one face, and click **Verify selected account**. The comparison is limited to the selected account. A successful result reveals the account’s profile; a failed result does not.
5. Use **Registered users** to search, edit, renew enrollment, revoke consent, or delete an account. Revoking consent immediately clears its biometric template. **Verification history** contains claimed ID, result, reason and UTC time; it does not store probe images or descriptors.

## Privacy and verification limits

- Source camera/upload images are analyzed in the browser and are not sent to the server or retained by it. Browser previews exist only in the current page session.
- Enrolled descriptors are biometric data. This Windows-only local demo encrypts them with DPAPI for the Windows user running the server. Back up the database only if you understand that its encrypted templates are tied to that Windows account.
- The comparison uses face-api.js’s fixed default face-matcher distance threshold. It is not calibrated for your environment. The app deliberately does not show a confidence percentage or claim an accuracy rate.
- This prototype does not include liveness or anti-spoofing checks. A photograph or screen may fool a camera. Do not use it as the sole factor for important accounts or physical access, or expose the server to the Internet.
- The existing `criminals.db` file is left untouched and is not used by the new access-management interface. The new app uses `access.db` so old demo rows are not treated as user accounts.

## Tests

Run the backend, DPAPI, database and frontend-source checks:

```powershell
.venv\Scripts\python.exe -m unittest discover -s tests -v
node --check app.js
```

The automated tests cover protected login, static pages, consent-required registration, unique IDs, encrypted template storage, matching and non-matching descriptor paths, invalid requests, profile editing, consent revocation/renewal, deletion, verification history and the registration/verification controls. A physical webcam and live CDN model load still require a browser on a computer with a webcam and internet connection.

## Files

- `server.py` — local server, login, account and consent APIs, DPAPI protection and 1:1 comparison.
- `app.js` — browser camera controls, local face model, registration, verification and account interface.
- `access.db` — new local access-management database, created at startup.
- `criminals.db` — preserved legacy demo database; not connected to this app.
- `tests/test_api.py` — local backend and frontend-source tests.
