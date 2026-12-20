"""Shared BookLoop API and API Gateway HTTP API v2 Lambda adapter."""
import base64
import binascii
import hashlib
import time
import io
import json
import os
import re
import secrets
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path

from PIL import Image, ImageOps

from storage import AwsStore, Conflict

HERE = Path(__file__).resolve().parent
WEB = HERE / "web" if (HERE / "web").is_dir() else HERE.parent / "web"
IST = timezone(timedelta(hours=5, minutes=30))
MAX_BODY = 4 * 1024 * 1024
MAX_PHOTO = 700 * 1024
MAX_PIXELS = 12_000_000
PLACES = ("Library entrance", "Student centre", "Main gate")
TIMES = ("10:00", "13:00", "16:00")
CONDITIONS = ("Like new", "Good", "Fair", "Well worn")
CONTACT = re.compile(
    r"@|(?:https?://|www\.|wa\.me/|t\.me/|mailto:|tel:)|(?:\d[\s.()+-]*){9,}", re.I
)
MIME = {
    ".txt": "text/plain; charset=utf-8",
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml", ".ttf": "font/ttf", ".woff2": "font/woff2",
    ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp",
    ".ico": "image/x-icon", ".json": "application/json",
}
HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "private, no-store",
    "Permissions-Policy": "geolocation=(), microphone=(), camera=(self)",
    "Content-Security-Policy": (
        "default-src 'self'; connect-src 'self' https://openlibrary.org https://api.crossref.org https://cognito-idp.ap-southeast-2.amazonaws.com; script-src 'self'; style-src 'self'; "
        "img-src 'self' blob: data: https://open.umn.edu; object-src 'none'; base-uri 'none'; "
        "frame-ancestors 'none'; form-action 'self'"
    ),
}


class Problem(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def response(status, body, mime=None):
    if not mime:
        body = json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode()
        mime = "application/json; charset=utf-8"
    return status, {**HEADERS, "Content-Type": mime}, body


def static_file(path):
    relative = path[1:] if path != "/" else "index.html"
    parts = relative.split("/")
    if not path.startswith("/") or any(not re.fullmatch(r"[\w-][\w.-]*", p) for p in parts):
        raise Problem(404, "File not found.")
    file = WEB.joinpath(*parts).resolve()
    if not file.is_relative_to(WEB) or file.suffix not in MIME or not file.is_file():
        raise Problem(404, "File not found.")
    return response(200, file.read_bytes(), MIME[file.suffix])


def account(claims):
    # Only API Gateway's verified authorizer context, never caller-supplied headers.
    if (not claims or claims.get("iss") != os.environ["ISSUER"]
            or claims.get("aud") != os.environ["CLIENT_ID"]
            or claims.get("token_use") != "id"
            or str(claims.get("email_verified")).lower() != "true"
            or not claims.get("sub") or int(claims.get("exp", 0)) <= time.time()):
        raise Problem(401, "Sign in with a verified email.")
    return hashlib.sha256((claims["iss"] + ":" + claims["sub"]).encode()).hexdigest()


def identify(headers):
    key = headers.get("x-bookloop-key", "")
    if not re.fullmatch("[0-9a-f]{64}", key):
        raise Problem(403, "A valid device key is required.")
    return hashlib.sha256(key.encode()).hexdigest()


def read_json(headers, body):
    if headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        raise Problem(415, "Use JSON for this request.")
    try:
        data = json.loads(body.decode("utf-8"))
    except (ValueError, RecursionError):
        raise Problem(400, "Invalid JSON.") from None
    if not isinstance(data, dict):
        raise Problem(400, "Expected an object.")
    return data


def text_field(data, field, limit, optional=False):
    value = data.get(field, "")
    if isinstance(value, str):
        value = value.strip()
    if not isinstance(value, str) or (not optional and not value) or len(value) > limit:
        raise Problem(400, f"Check {field}. Use up to {limit} characters.")
    if any(unicodedata.category(c) in ("Cc", "Cs") and c not in "\n\r\t" for c in value):
        raise Problem(400, f"Invalid characters in {field}.")
    if CONTACT.search(unicodedata.normalize("NFKC", value)):
        raise Problem(400, "Keep phone numbers, email addresses and links out of listings.")
    return value


def clean_photo(data):
    prefix = "data:image/jpeg;base64,"
    if not isinstance(data, str) or not data.startswith(prefix):
        raise Problem(400, "Upload JPEG photos of the book.")
    try:
        raw = base64.b64decode(data[len(prefix):], validate=True)
        if len(raw) > MAX_PHOTO:
            raise Problem(413, "Each photo must be at most 700 KiB.")
        with Image.open(io.BytesIO(raw), formats=("JPEG",)) as photo:
            if photo.width * photo.height > MAX_PIXELS:
                raise Problem(413, "Resize the photo to 12 megapixels or less.")
            # Decode to pixels and save a fresh JPEG without EXIF, GPS,
            # embedded thumbnails or trailing payloads. No retouching.
            pixels = ImageOps.exif_transpose(photo).convert("RGB")
            pixels.info.clear()  # Pillow can otherwise retain a JPEG COM marker.
            out = io.BytesIO()
            pixels.save(out, "JPEG", quality=95, subsampling=0)
            if out.tell() > 3_500_000:
                raise Problem(413, "Resize the photo and try again.")
            return out.getvalue()
    except (binascii.Error, OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise Problem(400, "This photo could not be read. Try another JPEG.") from None


def publish(store, user, data):
    if data.get("demo") or str(data.get("id", "")).startswith("demo-"):
        raise Problem(400, "Demo books cannot be published as listings.")
    book = {
        field: text_field(data, field, limit, optional=(field == "notes"))
        for field, limit in (("title", 100), ("author", 100), ("edition", 40),
                             ("college", 100), ("notes", 300))
    }
    if data.get("condition") not in CONDITIONS:
        raise Problem(400, "Select the book's actual condition.")
    price = data.get("price")
    if type(price) is not int or not 1 <= price <= 99999:
        raise Problem(400, "Enter a whole rupee amount from 1 to 99,999.")
    if data.get("newPrice") is not None:
        new_price = data["newPrice"]
        if type(new_price) is not int or not 1 <= new_price <= 99999:
            raise Problem(400, "Check the new-copy price.")
        book["newPrice"] = new_price
    photos = data.get("photos")
    if not isinstance(photos, list) or len(photos) != 4:
        raise Problem(400, "Provide all four photos.")
    if store.mode == "aws":
        if data.get("public") is not True:
            raise Problem(400, "Approve public sharing of the listing and all four photos.")
        if not store.allow(user, "listing", 5):
            raise Problem(429, "Hourly listing limit reached.")
    images = [clean_photo(photo) for photo in photos]
    book_id = secrets.token_hex(16)
    book.update(
        id=book_id, owner=user, created=datetime.now(timezone.utc).isoformat(),
        price=price, condition=data["condition"], status="available", requests=[],
        photos=[f"photos/{book_id}/{i}.jpg" for i in range(4)],
    )
    if store.mode == "aws":
        if not store.allow("catalog", "capacity", 200, permanent=True):
            raise Problem(429, "Catalog capacity reached. Contact the operator.")
        book["public"] = True
    store.publish(book, images)
    return response(201, {"id": book_id})


def view(book, user):
    mine = book["owner"] == user
    # An explicit allowlist avoids exposing identifiers or private pickup details.
    result = {k: book[k] for k in (
        "id", "title", "author", "edition", "condition", "price", "college", "notes", "status"
    )}
    if "newPrice" in book:
        result["newPrice"] = book["newPrice"]
    result["mine"] = mine
    result["photos"] = [f"/api/books/{book['id']}/photos/{i}" for i in range(4)]
    result["requests"] = [
        {k: request[k] for k in ("id", "place", "date", "time", "status")}
        for request in book["requests"] if mine or request["buyer"] == user
    ]
    return result


def check_pickup(data):
    date, time = data.get("date"), data.get("time")
    if data.get("place") not in PLACES or time not in TIMES:
        raise Problem(400, "Choose a campus pickup place and time.")
    try:
        if not isinstance(date, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", date):
            raise ValueError
        slot = datetime.fromisoformat(f"{date}T{time}").replace(tzinfo=IST)
    except ValueError:
        raise Problem(400, "Choose a valid date.") from None
    now = datetime.now(IST)
    if slot <= now or (slot.date() - now.date()).days > 30:
        raise Problem(409, "Select a future slot within 30 days, in India time.")


def change_request(store, user, book, version, request_id, data):
    if book["status"] != "available":
        raise Problem(409, "This book has already been reserved.")
    requests = book["requests"]
    if request_id:
        if book["owner"] != user:
            raise Problem(403, "Only the seller can accept a pickup.")
        chosen = next((r for r in requests if r["id"] == request_id), None)
        if not chosen:
            raise Problem(404, "Pickup request not found.")
        check_pickup(chosen)
        for request in requests:
            request["status"] = "accepted" if request is chosen else "declined"
        book["status"] = "reserved"
        result = response(200, {"ok": True})
    else:
        if book["owner"] == user:
            raise Problem(403, "You cannot request your own book.")
        if any(r["buyer"] == user for r in requests):
            raise Problem(409, "You have already requested this book.")
        if len(requests) >= 20:
            raise Problem(409, "No more requests can be added to this listing.")
        check_pickup(data)
        new_id = secrets.token_hex(16)
        requests.append({
            "id": new_id, "buyer": user, "status": "pending", "place": data["place"],
            "date": data["date"], "time": data["time"],
        })
        result = response(201, {"id": new_id})
    store.update(book, version)
    return result


# A deployment can pin one existing listing, never a user-supplied seller ID.
# The file lives outside WEB. Withdrawal of the reference listing does not
# transfer the demo inbox to another account.
_anchor_file = HERE / "demo-anchor.txt"
DEMO_ANCHOR = _anchor_file.read_text("ascii").strip() if _anchor_file.is_file() else ""


def demo_owner(store):
    if store.mode != "aws" or not re.fullmatch(r"[0-9a-f]{32}", DEMO_ANCHOR):
        return None
    reference, _ = store.get(DEMO_ANCHOR)
    return reference["owner"] if reference else None


def demo_inbox(records, user, owner):
    inbox = {}
    for record in records:
        if record.get("demoAnchor") != DEMO_ANCHOR:
            continue
        visible = [
            {key: r[key] for key in ("id", "place", "date", "time", "status")}
            for r in record["requests"] if user == owner or r["buyer"] == user
        ]
        if visible:
            inbox[record["demoId"]] = visible
    return {"mine": user == owner, "requests": inbox}


def demo_request(store, user, demo_id, request_id, data):
    owner = demo_owner(store)
    catalog = WEB / "catalog.json"
    if not owner or not catalog.is_file() or not any(
        item["id"] == demo_id for item in json.loads(catalog.read_text("utf-8"))
    ):
        raise Problem(404, "Demo title unavailable.")
    key = f"practice:{DEMO_ANCHOR}:{demo_id}"
    record, version = store.get(key)
    if record is None:
        record = {"id": key, "public": False, "demoAnchor": DEMO_ANCHOR,
                  "demoId": demo_id, "requests": []}
    requests = record["requests"]
    if request_id:
        if user != owner:
            raise Problem(403, "Only the demo seller can accept.")
        chosen = next((r for r in requests if r["id"] == request_id), None)
        if not chosen:
            raise Problem(404, "Demo request not found.")
        if chosen["status"] != "pending":
            raise Problem(409, "This request was already processed.")
        check_pickup(chosen)
        chosen["status"] = "accepted"
        # Independent simulations never reserve inventory or decline other buyers.
        store.update(record, version)
        return response(200, {"ok": True})
    if user == owner:
        raise Problem(403, "Use a separate buyer account for demo requests.")
    check_pickup(data)
    now = datetime.now(IST).strftime("%Y-%m-%dT%H:%M")
    requests[:] = [r for r in requests if r["date"] + "T" + r["time"] > now]
    if any(r["buyer"] == user for r in requests):
        raise Problem(409, "You already have a demo request. Refresh Buying.")
    if len(requests) >= 20:
        raise Problem(409, "This demo title has reached its request limit.")
    new_id = secrets.token_hex(16)
    requests.append({"id": new_id, "buyer": user, "status": "pending",
                     "place": data["place"], "date": data["date"], "time": data["time"]})
    store.update(record, version)
    return response(201, {"id": new_id})


def handover(store, user, book_id, request_id, action, data):
    # The buyer shows a short-lived code. Only the seller can redeem it.
    demo = book_id.startswith("demo-")
    if demo and (store.mode != "aws" or not DEMO_ANCHOR):
        raise Problem(404, "Unknown demo.")
    key = f"practice:{DEMO_ANCHOR}:{book_id}" if demo else book_id
    book, version = store.get(key)
    if not book or (not demo and store.mode == "aws" and not book.get("public")):
        raise Problem(404, "Unknown book.")
    owner = demo_owner(store) if demo else book["owner"]
    req = next((r for r in book["requests"] if r["id"] == request_id), None)
    if not owner or not req or user not in (owner, req["buyer"]):
        raise Problem(403, "This pickup is private.")
    if req["status"] != "accepted" or (not demo and book["status"] != "reserved"):
        raise Problem(409, "Only an accepted pickup can be completed.")
    if action == "code":
        if user != req["buyer"]:
            raise Problem(403, "Only the buyer can show a code.")
        code = secrets.token_hex(8)
        req["handover"] = {"code": code, "expires": int(time.time()) + 600}
        result = {"code": code, "expires": req["handover"]["expires"]}
    else:
        if user != owner:
            raise Problem(403, "Only the seller can confirm handover.")
        issued = req.get("handover", {})
        code = data.get("code")
        if (issued.get("expires", 0) <= time.time() or not isinstance(code, str)
                or not re.fullmatch("[0-9a-f]{16}", code)
                or not secrets.compare_digest(code, issued["code"])):
            raise Problem(400, "Invalid or expired code. Ask the buyer for a fresh code.")
        del req["handover"]
        req["status"] = "completed"
        if not demo:
            book["status"] = "completed"
        result = {"ok": True}
    store.update(book, version)
    return response(200, result)


def dispatch(store, method, path, headers, body, claims=None):
    if method == "GET" and path == "/api/config":
        config = {"mode": store.mode, "demoCatalog": (WEB / "catalog.json").is_file()}
        if store.mode == "aws":
            config["demoInbox"] = bool(DEMO_ANCHOR)
            config["clientId"] = os.environ["CLIENT_ID"]
        return response(200, config)
    if not path.startswith("/api/"):
        if method == "GET":
            return static_file(path)
        raise Problem(405, "Only GET is supported here.")
    cloud = store.mode == "aws"
    if not cloud:
        user = identify(headers)
    elif method == "GET" and path != "/api/me":
        user = None
    else:
        user = account(claims)
        if method == "POST" and not store.allow(user, "write", 40):
            raise Problem(429, "Hourly action limit reached.")
    if cloud and path == "/api/me" and method == "GET":
        path = "/api/books"
    if len(body) > MAX_BODY:
        raise Problem(413, "Request too large.")
    if method == "POST":
        transfer = re.fullmatch(
            r"/api/handover/([0-9a-f]{32}|demo-[0-9a-f]{12})/([0-9a-f]{32})/(code|complete)", path)
        if transfer:
            return handover(store, user, *transfer.groups(), read_json(headers, body))
    if cloud and method == "POST":
        demo = re.fullmatch(r"/api/demo/(demo-[0-9a-f]{12})/requests(?:/([0-9a-f]{32})/accept)?", path)
        if demo:
            return demo_request(store, user, *demo.groups(), read_json(headers, body))
    if path == "/api/books":
        if method == "GET":
            records = store.all()
            books = sorted((b for b in records if not cloud or b.get("public") is True), key=lambda b: b["created"], reverse=True)
            result = {"books": [view(b, user) for b in books]}
            if cloud and user and DEMO_ANCHOR:
                owner = demo_owner(store)
                if owner:
                    result["demoInbox"] = demo_inbox(records, user, owner)
            return response(200, result)
        if method == "POST":
            return publish(store, user, read_json(headers, body))
    match = re.fullmatch(
        r"/api/books/([0-9a-f]{32})/(?:withdraw|photos/([0-3])|requests(?:/([0-9a-f]{32})/accept)?)",
        path,
    )
    if not match:
        raise Problem(404, "Route not found.")
    book_id, index, request_id = match.groups()
    book, version = store.get(book_id)
    if not book or (cloud and book.get("public") is not True):
        raise Problem(404, "Book not found.")
    if path.endswith("/withdraw"):
        if not cloud or method != "POST" or user != book["owner"]:
            raise Problem(403, "Seller only.")
        book["public"] = False
        store.update(book, version)
        return response(200, {"ok": True})
    if index is not None and method == "GET":
        image = store.photo(book["photos"][int(index)])
        if image is None:
            raise Problem(404, "Photo not found.")
        return response(200, image, "image/jpeg")
    if index is None and method == "POST":
        return change_request(store, user, book, version, request_id, read_json(headers, body))
    raise Problem(405, "Method not allowed.")


def handle(store, method, path, headers, body, claims=None):
    try:
        return dispatch(store, method, path, {k.lower(): v for k, v in headers.items()}, body, claims)
    except Problem as error:
        return response(error.status, {"error": str(error)})
    except Conflict:
        return response(409, {"error": "This listing changed. Refresh and try again."})
    except Exception as error:
        # Credential, body, and user content must never appear in logs.
        print("Request failed:", type(error).__name__)
        return response(500, {"error": "Could not complete the request. Try again."})


_aws = None


def handler(event, context):
    global _aws
    try:
        if _aws is None:
            _aws = AwsStore()
        method = event["requestContext"]["http"]["method"]
        path = event["rawPath"]
        body = (event.get("body") or "").encode("utf-8")
        if event.get("isBase64Encoded"):
            body = base64.b64decode(body, validate=True)
        status, headers, payload = handle(_aws, method, path, event.get("headers") or {}, body,
                                        event["requestContext"].get("authorizer", {}).get("jwt", {}).get("claims"))
    except (ValueError, KeyError):
        status, headers, payload = response(400, {"error": "Invalid request."})
    except Exception as error:
        print("Gateway failure:", type(error).__name__)
        status, headers, payload = response(500, {"error": "Service unavailable."})
    binary = not headers["Content-Type"].startswith(("text/", "application/json"))
    return {
        "statusCode": status, "headers": headers, "isBase64Encoded": binary,
        "body": base64.b64encode(payload).decode("ascii") if binary else payload.decode("utf-8"),
    }
