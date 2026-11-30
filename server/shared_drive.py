"""Password check for Yomi's shared drive. Standard library only, works with any web framework.

Route to add:  POST /api/shared-drive/credentials   body: {"password": "..."}

Flask:

    @app.post("/api/shared-drive/credentials")
    def credentials():
        body = request.get_json(silent=True) or {}
        status, payload = shared_drive_credentials(body.get("password"), request.remote_addr)
        return jsonify(payload), status, {"Cache-Control": "no-store"}

aiohttp:

    async def credentials(request):
        try:
            body = await request.json()
        except ValueError:
            body = {}
        status, payload = shared_drive_credentials(body.get("password"), request.remote)
        return web.json_response(payload, status=status, headers={"Cache-Control": "no-store"})

    app.router.add_post("/api/shared-drive/credentials", credentials)

Do not log request bodies or responses: they hold the password and the keys.

R2_APP_ACCESS_KEY_ID and R2_APP_SECRET_ACCESS_KEY must belong to an "Object Read only"
token for this one bucket. They are separate from the bot's own R2 keys on purpose:
whatever is returned here reaches the phone.
"""

import hmac
import os
import time

WINDOW_SECONDS = 15 * 60
LIMIT_PER_CLIENT = 5
# Behind a proxy many people can share one address, and addresses can be faked, so
# wrong guesses are also limited in total.
LIMIT_TOTAL = 50

_failures = []  # (time, client)


def shared_drive_credentials(password, client):
    """Returns (HTTP status, JSON body)."""
    expected = os.environ.get("R2PASS", "").strip()
    found = {
        "accountId": os.environ.get("R2_ACCOUNT_ID", "").strip(),
        "bucket": (os.environ.get("R2_BUCKET_NAME") or os.environ.get("R2_BUCKET") or "").strip(),
        "accessKeyId": os.environ.get("R2_APP_ACCESS_KEY_ID", "").strip(),
        "secretAccessKey": os.environ.get("R2_APP_SECRET_ACCESS_KEY", "").strip(),
    }
    if not expected or not all(found.values()):
        return 503, {"error": "Shared storage is not set up on the server."}

    now = time.monotonic()
    _failures[:] = [item for item in _failures if now - item[0] < WINDOW_SECONDS]
    if len(_failures) >= LIMIT_TOTAL or sum(1 for _, who in _failures if who == client) >= LIMIT_PER_CLIENT:
        return 429, {"error": "Too many wrong passwords. Try again in 15 minutes."}

    given = password.strip() if isinstance(password, str) else ""
    if not hmac.compare_digest(given.encode(), expected.encode()):
        _failures.append((now, client))
        return 401, {"error": "Wrong password."}

    return 200, {**found, "expiresIn": 12 * 60 * 60}
