# CodexDemo

A local authentication API with browser and command-line clients. Follow one session from registration to logout using only Node.js 24.2+ built-ins.

## Run it

From the repository directory, start the API in one terminal.

```sh
node server.mjs
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) in your browser on the same computer. No package installation or build is needed.

1. Select **Try a generated account** to register, sign in and load a profile automatically. Alternatively, register with a disposable password if you want to sign back in later.
2. Watch **API activity** for the latest 50 calls, newest first. The log shows the method, route, response status and elapsed time. **Clear** only clears the display.
3. Use **Check profile** to make another authenticated request. The countdown estimates time remaining from the login response. The server enforces expiry.
4. Choose **Sign out** to revoke this token. Use **Sign in** with an account you registered manually to start another session.

The [browser client](web/app.js) holds the bearer token in page memory. Reloading clears the client state and request history. A reload does not revoke the server session, so sign out first to end it immediately. Restarting the server clears all users and sessions.

## Optional command-line demo

In a second terminal in the same directory, run the client.

```sh
node demo.mjs
```

The [client](demo.mjs) creates a disposable username and password each run. It keeps the token in memory and prints only the method, path, status and username or error. The final **401 is expected**. It proves the server rejects the same token after logout. Stop the server with Ctrl+C to clear all users and sessions.

## Follow the requests

[server.mjs](server.mjs) contains the HTTP router, credential checks and two private maps inside `makeServer`.

| Request | What the server does | Result |
| --- | --- | --- |
| POST /register | Validates a JSON username and password, then saves a salt and password hash in `users` | 201 with username, or 409 for duplicates |
| POST /login | Derives a candidate hash and compares it with the stored hash | 200 with token and lifetime in seconds, or 401 for invalid credentials |
| GET /me | Checks the bearer token and session deadline | 200 with the username from the session |
| POST /logout | Deletes only the presented session | 204 with no body |
| GET /me again | Finds no matching session | 401 |

### Credentials

Send `Content-Type: application/json` with string fields `username` and `password`. Usernames are case-sensitive and allow 3–32 ASCII letters, digits or underscores. Passwords must be 15–128 UTF-16 code units. Invalid input returns 400.

Registration uses a random 16-byte salt per account and scrypt (N = 131072, r = 8, p = 1) to derive a 64-byte hash. The server discards the plaintext after processing. Login uses the original salt and `timingSafeEqual`. An unknown username still triggers scrypt with a dummy record and gets the same error as a wrong password.

### Sessions

Each login generates a fresh 32-byte random token encoded as base64url. Anyone holding it can use the session. Keep it out of logs, URLs and source control. The client sends it in a header on protected requests.

```http
Authorization: Bearer <token>
```

The server hashes the token with SHA-256 and uses that digest as the key in `sessions`. The value holds the username and an absolute expiry time. Every protected request checks the deadline, even if timer cleanup is delayed. Missing, invalid, expired and revoked tokens return 401. Sessions last 30 minutes with no refresh. Sign in again to obtain a new token. Other sessions survive a single logout.

## Verify behavior

Run `node --test` without starting the API. [The integration test](auth.test.mjs) starts an isolated server on a free port and advances a test clock to check the exact expiry boundary. It also checks invalid input, duplicate registration, failed login, profile access and independent session revocation.

## Local use only

The server binds to 127.0.0.1:3000 over plain HTTP. Use disposable credentials. There is no persistent database, rate limiting or concurrency limit on expensive password hashing. Before exposing a service to other users, use HTTPS, add abuse controls and bounded resource usage, and plan durable account storage and shared session management.
