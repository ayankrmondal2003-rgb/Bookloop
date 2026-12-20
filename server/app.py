"""Shared BookLoop API and API Gateway HTTP API v2 Lambda adapter."""
import base64
import binascii
import gzip
import hashlib
import time
import io
import json
import os
import re
import secrets
import unicodedata
from datetime import datetime, timedelta, timezone
from functools import lru_cache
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
REASONS = ("Fake or misleading", "Wrong or copied photos", "Offensive or personal content",
           "Not a textbook", "Did not turn up", "Unsafe behaviour")
HIDE_AFTER = 3  # Separate accounts that must report a listing before it is hidden for review.
GONE = "deleted"  # Replaces the identifier of someone who deleted their account.
COLLEGE_DOMAIN = re.compile(r"(?:^|\.)(?:edu|(?:ac|edu)\.[a-z]{2})$")
CONTACT = re.compile(
    r"@|(?:https?://|www\.|wa\.me/|t\.me/|mailto:|tel:)|(?:\d[\s.()+-]*){9,}", re.I
)
# Social handles are screened in free text only. A book title may name an app.
HANDLE = re.compile(
    r"\b(?:insta(?:gram)?|telegram|whats\s?app|snapchat|discord)\b\s*"
    r"(?:id|handle|username|number)?\s*(?:[:=]|\bis\b)\s*\S", re.I
)
ISBN = re.compile(
    r"(?<![\d+])(isbn(?:-1[03])?[\s:]*)?((?:97[89][\s-]?)?(?:\d[\s-]?){9}[\dX])(?!\d)", re.I
)
COMPRESS = {".txt", ".html", ".css", ".js", ".mjs", ".svg", ".json", ".ttf"}
MIME = {
    ".txt": "text/plain; charset=utf-8",
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml", ".ttf": "font/ttf", ".woff2": "font/woff2",
    ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp",
    ".ico": "image/x-icon", ".json": "application/json",
    ".webmanifest": "application/manifest+json",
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


@lru_cache(maxsize=64)
def load_static(file, modified):
    raw = file.read_bytes()
    packed = gzip.compress(raw, 9, mtime=0) if file.suffix in COMPRESS else None
    return raw, packed, 'W/"' + hashlib.sha256(raw).hexdigest()[:32] + '"'


def static_file(path, request):
    relative = path[1:] if path != "/" else "index.html"
    parts = relative.split("/")
    if not path.startswith("/") or any(not re.fullmatch(r"[\w-][\w.-]*", p) for p in parts):
        raise Problem(404, "File not found.")
    file = WEB.joinpath(*parts).resolve()
    if not file.is_relative_to(WEB) or file.suffix not in MIME or not file.is_file():
        raise Problem(404, "File not found.")
    raw, packed, tag = load_static(file, file.stat().st_mtime_ns)
    # Browsers keep a copy of the code but confirm it is current on each visit,
    # so a deployment never mixes old and new files. Fonts and art rarely change.
    lasting = parts[0] in ("fonts", "art")
    extra = {"ETag": tag, "Vary": "Accept-Encoding",
             "Cache-Control": "public, max-age=86400" if lasting else "public, no-cache"}
    if tag in request.get("if-none-match", ""):
        status, headers, body = response(304, b"", MIME[file.suffix])
    elif packed and re.search(r"\bgzip\b(?!\s*;\s*q=0(?:\.0*)?\s*(?:,|$))", request.get("accept-encoding", "")):
        status, headers, body = response(200, packed, MIME[file.suffix])
        extra["Content-Encoding"] = "gzip"
    else:
        status, headers, body = response(200, raw, MIME[file.suffix])
    return status, {**headers, **extra}, body


def account(claims):
    # Only API Gateway's verified authorizer context, never caller-supplied headers.
    if (not claims or claims.get("iss") != os.environ["ISSUER"]
            or claims.get("aud") != os.environ["CLIENT_ID"]
            or claims.get("token_use") != "id"
            or str(claims.get("email_verified")).lower() != "true"
            or not claims.get("sub") or int(claims.get("exp", 0)) <= time.time()):
        raise Problem(401, "Sign in with a verified email.")
    return hashlib.sha256((claims["iss"] + ":" + claims["sub"]).encode()).hexdigest()


def claimed_email(claims):
    return str((claims or {}).get("email", "")).strip().lower()


def college_email(claims):
    # Shows that an institution issued the address, not that the person is enrolled now.
    return bool(COLLEGE_DOMAIN.search(claimed_email(claims).rpartition("@")[2]))


def moderator(store, claims):
    # API Gateway passes the Cognito groups claim as text such as "[moderators]".
    return store.mode == "local" or "moderators" in re.findall(
        r"[\w-]+", str((claims or {}).get("cognito:groups", "")))


def preferences(store, user):
    record, version = store.get("wishes:" + user)
    return record or {"id": "wishes:" + user, "alerts": []}, version


def require_active(store, user):
    if preferences(store, user)[0].get("blocked"):
        raise Problem(403, "This account is blocked after a review. You can still cancel pickups or delete the account.")


def notify(store, user, subject, message):
    """Send an opt-in email. A mail problem must never undo the action that caused it."""
    if not store.email or user == GONE:
        return
    try:
        address = preferences(store, user)[0].get("email")
        if not address or (store.mode == "aws" and not store.allow(user, "mail", 20)):
            return
        store.mail(address, "BookLoop: " + subject, "\n\n".join([
            message, *([f"Open BookLoop: {store.site}/"] if store.site else []),
            "Never share your pickup code before you have the book.",
            "You asked for these emails. Turn them off in your BookLoop account settings."]))
    except Exception as error:
        print("Email failed:", type(error).__name__)


def words(value):
    plain = "".join(c for c in unicodedata.normalize("NFKD", str(value)).casefold()
                    if not unicodedata.combining(c))
    return re.findall(r"[\w+#]+", plain)


def alert_matches(rule, book):
    if (rule["campus"] and rule["campus"].casefold() != book["college"].casefold()
            or rule["kind"] and rule["kind"] != book["listingType"]
            or rule["maximum"] and book["price"] > rule["maximum"]):
        return False
    have = words(" ".join([book["title"], book["author"], book["edition"], book["college"],
                           book.get("course", ""), f"semester {book.get('semester') or ''}", *book.get("items", [])]))
    initials = ["".join(w[0] for w in words(book[key]) if w not in ("of", "the", "and", "to", "in", "for"))
                for key in ("title", "author")]
    wanted = words(rule["query"])
    return bool(wanted) and all(any(term in word for word in have) or (len(term) > 1 and term in initials)
                                for term in wanted)


def notify_matches(store, book):
    if not store.email:
        return
    try:
        people = [r["id"].removeprefix("wishes:") for r in store.preferences()
                  if r.get("email") and r["id"] != "wishes:" + book["owner"]
                  and any(alert_matches(rule, book) for rule in r["alerts"])]
    except Exception as error:
        print("Email failed:", type(error).__name__)
        return
    for person in people[:25]:
        notify(store, person, "a book you want is listed",
               f"{book['title']} matches one of your wishlist alerts. College: {book['college']}.")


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


def without_isbns(text):
    """Drop valid ISBNs so their digits are not mistaken for a phone number."""
    def drop(match):
        n = re.sub(r"[\s-]", "", match[2]).upper()
        if len(n) == 13:
            valid = n[:3] in ("978", "979") and n.isdigit() and sum(
                int(d) * (3 if i % 2 else 1) for i, d in enumerate(n)) % 10 == 0
        else:
            # Ten digits also fit a phone number, so require the ISBN label.
            valid = bool(match[1]) and len(n) == 10 and sum(
                (10 if d == "X" else int(d)) * (10 - i) for i, d in enumerate(n)) % 11 == 0
        return " x " if valid else match[0]
    return ISBN.sub(drop, text)


def text_field(data, field, limit, optional=False):
    value = data.get(field, "")
    if isinstance(value, str):
        value = value.strip()
    if not isinstance(value, str) or (not optional and not value) or len(value) > limit:
        raise Problem(400, f"Check {field}. Use up to {limit} characters.")
    if any(unicodedata.category(c) in ("Cc", "Cs") and c not in "\n\r\t" for c in value):
        raise Problem(400, f"Invalid characters in {field}.")
    plain = without_isbns(unicodedata.normalize("NFKC", value))
    if CONTACT.search(plain) or (field not in ("title", "author", "query") and HANDLE.search(plain)):
        raise Problem(400, "Keep phone numbers, email addresses, handles and links out of BookLoop.")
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


def set_items(book, data):
    items = data.get("items")
    if not isinstance(items, list) or not 2 <= len(items) <= 10:
        raise Problem(400, "List 2 to 10 books in this set, one on each line.")
    book["items"] = [text_field({"title": item}, "title", 100) for item in items]


def set_terms(book, data):
    """Fields a seller can also correct later."""
    for field, limit in (("edition", 40), ("notes", 300), ("course", 40)):
        book[field] = text_field(data, field, limit, optional=field != "edition")
    semester = data.get("semester", 0)
    if type(semester) is not int or not 0 <= semester <= 10:
        raise Problem(400, "Choose a semester from 1 to 10.")
    book["semester"] = semester
    if data.get("condition") not in CONDITIONS:
        raise Problem(400, "Select the book's actual condition.")
    book["condition"] = data["condition"]
    kind = book["listingType"]
    if kind == "exchange":
        book["wanted"] = text_field(data, "wanted", 120)
    price = data.get("price") if kind == "sale" else 0
    if kind != "sale" and (data.get("price") not in (None, 0) or data.get("newPrice") is not None):
        raise Problem(400, "Only sales can have prices.")
    if kind == "sale" and (type(price) is not int or not 1 <= price <= 99999):
        raise Problem(400, "Enter a whole rupee amount from 1 to 99,999.")
    book["price"] = price
    book.pop("newPrice", None)
    if data.get("newPrice") is not None:
        new_price = data["newPrice"]
        if type(new_price) is not int or not 1 <= new_price <= 99999:
            raise Problem(400, "Check the new-copy price.")
        book["newPrice"] = new_price


def publish(store, user, data, verified=False):
    if data.get("demo") or str(data.get("id", "")).startswith("demo-"):
        raise Problem(400, "Demo books cannot be published as listings.")
    book = {field: text_field(data, field, 100) for field in ("title", "author", "college")}
    book["listingType"] = data.get("listingType", "sale")
    if book["listingType"] not in ("sale", "exchange", "donation"):
        raise Problem(400, "Choose sale, exchange or donation.")
    if data.get("items"):
        set_items(book, data)
    set_terms(book, data)
    if verified:
        book["collegeEmail"] = True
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
        status="available", requests=[],
        photos=[f"photos/{book_id}/{i}.jpg" for i in range(4)],
    )
    if store.mode == "aws":
        if not store.allow("catalog", "capacity", 200, permanent=True):
            raise Problem(429, "Catalog capacity reached. Contact the operator.")
        book["public"] = True
    store.publish(book, images)
    notify_matches(store, book)
    return response(201, {"id": book_id})


def edit(store, user, book, version, data):
    if user != book["owner"]:
        raise Problem(403, "Only the seller can edit this listing.")
    if book["status"] != "available":
        raise Problem(409, "Only an available listing can be edited.")
    book.setdefault("listingType", "sale")
    if book.get("items"):
        set_items(book, data)
    set_terms(book, data)
    store.update(book, version)
    return response(200, {"ok": True})


def participant(book, request_id, user):
    req = next((r for r in book["requests"] if r["id"] == request_id), None)
    if not req or user not in (book["owner"], req["buyer"]):
        raise Problem(403, "Only the pickup participants can do this.")
    return req, "seller" if user == book["owner"] else "buyer"


def slot_text(req):
    return f"{req['place']}, {req['date']} at {req['time']} India time"


def reschedule(store, user, book, version, request_id, data):
    """One person suggests a slot. Nothing changes until the other agrees."""
    req, role = participant(book, request_id, user)
    if req["status"] != "accepted" and not chat_open(req):
        raise Problem(409, "This pickup can no longer be changed.")
    other = req["buyer"] if role == "seller" else book["owner"]
    action, proposal = data.get("action"), req.get("proposal")
    if action == "propose":
        check_pickup(data)
        change = {k: data[k] for k in ("place", "date", "time")}
        if all(req[k] == v for k, v in change.items()):
            raise Problem(400, "Choose a different place, date or time.")
        req["proposal"] = {"by": role, **change}
        subject = "new pickup time suggested"
        message = f"A new time was suggested for {book['title']}: {slot_text(change)}."
    elif action in ("accept", "decline") and proposal:
        if action == "accept":
            if proposal["by"] == role:
                raise Problem(403, "Wait for the other person to agree.")
            if any(data.get(k) != proposal[k] for k in ("place", "date", "time")):
                raise Problem(409, "The suggested time changed. Refresh and check it again.")
            check_pickup(proposal)
            req.update({k: proposal[k] for k in ("place", "date", "time")})
        del req["proposal"]
        subject = "new pickup time agreed" if action == "accept" else "pickup time not changed"
        message = f"{book['title']}: {slot_text(req)}."
    else:
        raise Problem(409, "There is no suggested time to answer.")
    store.update(book, version)
    notify(store, other, subject, message)
    return response(200, {"ok": True})


def report(store, user, book, version, data):
    about, req = "listing", None
    if data.get("request"):
        req, role = participant(book, data["request"], user)
        about = "buyer" if role == "seller" else "seller"
    elif user == book["owner"]:
        raise Problem(403, "You cannot report your own listing.")
    if data.get("reason") not in REASONS:
        raise Problem(400, "Choose a reason.")
    note = text_field(data, "note", 200, optional=True)
    reports = book.setdefault("reports", [])
    if any(r["by"] == user and r["about"] == about and r["open"]
           and (not req or r.get("request") == req["id"]) for r in reports):
        raise Problem(409, "You already reported this. A moderator will review it.")
    if len(reports) >= 50:
        raise Problem(409, "This listing is already waiting for review.")
    reports.append({"id": secrets.token_hex(8), "by": user, "about": about, "open": True,
                    "reason": data["reason"], "note": note,
                    "at": datetime.now(timezone.utc).isoformat(),
                    **({"request": req["id"]} if req else {})})
    if len({r["by"] for r in reports if r["open"] and r["about"] == "listing"}) >= HIDE_AFTER:
        book["hidden"] = True
    store.update(book, version)
    return response(201, {"ok": True})


def report_target(book, item):
    if item["about"] != "buyer":
        return book["owner"]
    return next((r["buyer"] for r in book["requests"] if r["id"] == item.get("request")), GONE)


def moderate(store, data):
    action = data.get("action")
    if action == "list":
        blocked = {r["id"].removeprefix("wishes:") for r in store.preferences() if r.get("blocked")}
        result = []
        for book in store.all():
            if book.get("owner", GONE) == GONE:
                continue
            waiting = [r for r in book.get("reports", []) if r["open"]]
            if not waiting and not book.get("hidden"):
                continue
            # Reporter identities and private chats are not shown to moderators.
            result.append({
                **{k: book[k] for k in ("id", "title", "author", "college", "notes", "status")},
                "hidden": bool(book.get("hidden")), "sellerBlocked": book["owner"] in blocked,
                "reports": [{**{k: r[k] for k in ("id", "about", "reason", "note", "at")},
                             "blocked": report_target(book, r) in blocked} for r in waiting]})
        return response(200, {"items": result})
    book_id = data.get("book")
    if not isinstance(book_id, str) or not re.fullmatch("[0-9a-f]{32}", book_id):
        raise Problem(400, "Choose a listing.")
    book, version = store.get(book_id)
    if not book or book.get("owner", GONE) == GONE:
        raise Problem(404, "Book not found.")
    if action == "photo":
        index = data.get("index")
        if type(index) is not int or not 0 <= index < len(book["photos"]):
            raise Problem(404, "Photo not found.")
        image = store.photo(book["photos"][index])
        if image is None:
            raise Problem(404, "Photo not found.")
        return response(200, image, "image/jpeg")
    item = next((r for r in book.get("reports", []) if r["id"] == data.get("report")), None)
    if action in ("hide", "restore"):
        book["hidden"] = action == "hide"
        for each in book.get("reports", []):
            if each["about"] == "listing":
                each["open"] = False
    elif action == "unblock":
        person = report_target(book, item) if item else book["owner"]
        record, seen = preferences(store, person)
        record.pop("blocked", None)
        store.update(record, seen)
        return response(200, {"ok": True})
    elif action in ("block", "dismiss") and item:
        person = report_target(book, item)
        if action == "block":
            if person == GONE:
                raise Problem(409, "This account was already deleted.")
            record, seen = preferences(store, person)
            record["blocked"] = True
            store.update(record, seen)
            for other in store.all():
                if other.get("owner") == person and other["status"] == "available" and other["id"] != book_id:
                    change_record(store, other["id"], lambda b: b.update(hidden=True))
            if person == book["owner"] and book["status"] == "available":
                book["hidden"] = True
        item["open"] = False
    else:
        raise Problem(404, "Report not found.")
    store.update(book, version)
    return response(200, {"ok": True})


def change_record(store, record_id, change):
    """Retry a background change when someone else updates the same record."""
    for _ in range(5):
        record, version = store.get(record_id)
        if not record:
            return
        change(record)
        try:
            return store.update(record, version)
        except Conflict:
            continue
    raise Conflict


def forget(book, user):
    """Remove one person from a record and keep only what the other person needs."""
    private = ("messages", "read", "handover", "proposal", "offered")
    if book.get("owner") == user:
        for req in book["requests"]:
            if req["status"] in ("pending", "accepted"):
                req.update(status="cancelled", cancelledBy="seller")
            for key in private:
                req.pop(key, None)
            req.get("ratings", {}).pop("seller", None)
        book.update(owner=GONE, public=False, notes="", photos=[], reports=[])
        book.pop("wanted", None)
    for req in book["requests"]:
        if req["buyer"] != user:
            continue
        if req["status"] == "accepted" and book.get("status") == "reserved":
            book["status"] = "available"
        if req["status"] in ("pending", "accepted"):
            req.update(status="cancelled", cancelledBy="buyer")
        for key in private:
            req.pop(key, None)
        req.get("ratings", {}).pop("buyer", None)
        req["buyer"] = GONE
    for item in book.get("reports", []):
        if item["by"] == user:
            item.update(by=GONE, note="")


def delete_account(store, user):
    """Safe to repeat if a connection drops halfway."""
    for book in store.all():
        mine = book.get("owner") == user
        own = [r for r in book["requests"] if r["buyer"] == user]
        if not (mine or own or any(r["by"] == user for r in book.get("reports", []))):
            continue
        photos = book.get("photos", []) if mine else []
        if mine and all(r["buyer"] == GONE for r in book["requests"]):
            store.delete(book["id"], photos)
            continue
        change_record(store, book["id"], lambda record: forget(record, user))
        for name in photos:
            store.delete_photo(name)
        if mine:
            for req in book["requests"]:
                if req["status"] in ("pending", "accepted"):
                    notify(store, req["buyer"], "pickup cancelled",
                           f"The seller of {book['title']} closed their account. Your pickup is cancelled.")
        elif book.get("owner") and any(r["status"] == "accepted" for r in own):
            notify(store, book["owner"], "pickup cancelled",
                   f"The buyer cancelled. {book['title']} is available again.")
    record, version = preferences(store, user)
    if record.get("blocked"):
        # Keep only the block, so deleting an account cannot undo a review.
        store.update({"id": record["id"], "alerts": [], "blocked": True}, version)
    elif version is not None:
        store.delete(record["id"])


def update_account(store, user, data, claims):
    action = data.get("action")
    if action == "email":
        address = claimed_email(claims)
        if type(data.get("on")) is not bool:
            raise Problem(400, "Choose on or off.")
        if data["on"] and (not store.email or not address):
            raise Problem(409, "Email alerts are not available here yet.")
        record, version = preferences(store, user)
        record.pop("email", None)
        if data["on"]:
            record["email"] = address
        store.update(record, version)
        return response(200, {"email": data["on"]})
    if action == "delete":
        if data.get("confirm") != "DELETE":
            raise Problem(400, "Type DELETE to confirm.")
        delete_account(store, user)
        return response(200, {"ok": True})
    raise Problem(400, "Unknown account action.")


def alert_views(record):
    """Only the signed-in owner receives the temporary, non-catalogue match."""
    now = time.time()
    result = []
    for rule in record["alerts"]:
        item = {k: v for k, v in rule.items() if k != "trial"}
        trial = rule.get("trial")
        if trial and now < trial["ready"] + 300:
            if now < trial["ready"]:
                item["testing"] = True
            else:
                item["preview"] = {
                    "id": "test-" + trial["id"], "title": rule["query"] + " (demo)",
                    "college": rule["campus"] or "Demo campus",
                    "listingType": rule["kind"] or "sale",
                    "price": 0 if rule["kind"] in ("exchange", "donation") else min(rule["maximum"] or 250, 250),
                    "status": "available", "testOnly": True,
                }
        result.append(item)
    return result


def update_wishlist(store, user, data):
    key = "wishes:" + user
    record, version = store.get(key)
    record = record or {"id": key, "alerts": []}
    alerts = record["alerts"]
    action = data.get("action")
    if action == "add":
        if len(alerts) >= 12:
            raise Problem(409, "Remove an alert before adding another.")
        query = text_field(data, "query", 100)
        if not any(c.isalnum() for c in query):
            raise Problem(400, "Enter a title, subject or author.")
        campus = text_field(data, "campus", 100, optional=True)
        kind = data.get("kind", "")
        maximum = data.get("maximum", 0)
        if kind not in ("", "sale", "donation", "exchange") or type(maximum) is not int or not 0 <= maximum <= 99999:
            raise Problem(400, "Check the offer type and maximum price.")
        fields = dict(query=query, campus=campus, kind=kind, maximum=maximum)
        if any(all(str(a[k]).casefold() == str(v).casefold() for k, v in fields.items()) for a in alerts):
            raise Problem(409, "This alert already exists.")
        alerts.append(dict(fields, id=secrets.token_hex(16), seen=[]))
    elif action in ("remove", "seen", "test", "end-test"):
        alert = next((a for a in alerts if a["id"] == data.get("id")), None)
        if not alert:
            raise Problem(404, "Alert no longer exists.")
        if action == "remove":
            alerts.remove(alert)
        elif action == "test":
            alert["trial"] = {"id": secrets.token_hex(12), "ready": time.time() + 8}
        elif action == "end-test":
            alert.pop("trial", None)
        else:
            ids = data.get("books")
            if not isinstance(ids, list) or len(ids) > 200 or any(
                    not isinstance(i, str) or not re.fullmatch("[0-9a-f]{32}", i) for i in ids):
                raise Problem(400, "Invalid match list.")
            alert["seen"] = list(dict.fromkeys(alert["seen"] + ids))[-200:]
    else:
        raise Problem(400, "Unknown wishlist action.")
    store.update(record, version)
    return response(200, {"alerts": alert_views(record)})


def chat_open(req):
    if req["status"] == "accepted":
        return True
    if req["status"] != "pending":
        return False
    slot = datetime.fromisoformat(req["date"] + "T" + req["time"]).replace(tzinfo=IST)
    return slot > datetime.now(IST)


def chat(store, user, book, version, request_id, data):
    req = next((r for r in book["requests"] if r["id"] == request_id), None)
    if not req or user not in (book["owner"], req["buyer"]):
        raise Problem(403, "Only the pickup participants can open this conversation.")
    role = "seller" if book["owner"] == user else "buyer"
    messages = req.setdefault("messages", [])
    action = data.get("action")
    if action == "send":
        if not chat_open(req):
            raise Problem(409, "This conversation is now read-only.")
        if len(messages) >= 30:
            raise Problem(409, "This pickup has reached its message limit.")
        message = text_field(data, "message", 240)
        messages.append({"role": role, "text": message, "at": datetime.now(timezone.utc).isoformat()})
        # Leave room for subsequent requests, ratings and handover codes.
        if len(json.dumps(book)) > 300000:
            raise Problem(409, "Message storage is full for this listing.")
    elif action != "read":
        raise Problem(400, "Choose read or send.")
    reads = req.setdefault("read", {})
    if action == "send" or reads.get(role, 0) != len(messages):
        reads[role] = len(messages)
        store.update(book, version)
    return response(200, {"messages": messages, "open": chat_open(req) and len(messages) < 30})


def rating_summaries(books):
    totals = {}
    for book in books:
        if book["status"] != "completed":
            continue
        for req in book["requests"]:
            if req["status"] != "completed":
                continue
            for role, person in (("seller", book["owner"]), ("buyer", req["buyer"])):
                if person != GONE and role in req.get("ratings", {}):
                    values = totals.setdefault((role, person), [])
                    values.append(req["ratings"][role])
    return {key: {"count": len(v), "average": round(sum(v) / len(v), 1)}
            for key, v in totals.items()}


def rate(store, user, book, version, request_id, data):
    req = next((r for r in book["requests"] if r["id"] == request_id), None)
    if not req or user not in (book["owner"], req["buyer"]) or book["owner"] == req["buyer"]:
        raise Problem(403, "Only the pickup participants can rate each other.")
    if book["status"] != "completed" or req["status"] != "completed":
        raise Problem(409, "Complete the handover before rating.")
    stars = data.get("stars")
    if type(stars) is not int or not 1 <= stars <= 5:
        raise Problem(400, "Choose one to five stars.")
    target = "buyer" if user == book["owner"] else "seller"
    ratings = req.setdefault("ratings", {})
    if target in ratings:
        raise Problem(409, "You already rated this pickup.")
    ratings[target] = stars
    store.update(book, version)
    return response(200, {"ok": True})


def view(book, user, scores):
    mine = book["owner"] == user
    # An explicit allowlist avoids exposing identifiers or private pickup details.
    result = {k: book[k] for k in (
        "id", "title", "author", "edition", "condition", "price", "college", "notes", "status"
    )}
    if "newPrice" in book:
        result["newPrice"] = book["newPrice"]
    result["listingType"] = book.get("listingType", "sale")
    if "wanted" in book:
        result["wanted"] = book["wanted"]
    for key in ("items", "course", "semester", "collegeEmail", "hidden"):
        if book.get(key):
            result[key] = book[key]
    result["sellerRating"] = scores.get(("seller", book["owner"]))
    result["mine"] = mine
    result["photos"] = [f"/api/books/{book['id']}/photos/{i}" for i in range(4)]
    result["requests"] = []
    for request in book["requests"]:
        if not mine and request["buyer"] != user:
            continue
        item = {k: request[k] for k in (
            "id", "place", "date", "time", "status", "offered", "cancelledBy", "proposal",
            "price", "collegeEmail") if k in request}
        item["buyerRating"] = scores.get(("buyer", request["buyer"]))
        item["myRating"] = request.get("ratings", {}).get("buyer" if mine else "seller")
        role = "seller" if mine else "buyer"
        messages = request.get("messages", [])
        offset = request.get("read", {}).get(role, 0)
        item["messageCount"] = len(messages)
        item["unread"] = sum(m["role"] != role for m in messages[offset:])
        result["requests"].append(item)
    return result


def withdrawn_view(book, user):
    """Tell a requester what happened without exposing the photos or notes."""
    result = {k: book[k] for k in (
        "id", "title", "author", "edition", "condition", "price", "college")}
    result.update(listingType=book.get("listingType", "sale"), status="withdrawn",
                  notes="", mine=False, photos=[], requests=[])
    for request in book["requests"]:
        if request["buyer"] != user:
            continue
        item = {k: request[k] for k in (
            "id", "place", "date", "time", "status", "cancelledBy") if k in request}
        if item["status"] in ("pending", "accepted"):
            item.update(status="cancelled", cancelledBy="seller")
        result["requests"].append(item)
    return result


def cancel(store, user, book, version, request_id):
    req = next((r for r in book["requests"] if r["id"] == request_id), None)
    if not req or user not in (book["owner"], req["buyer"]):
        raise Problem(403, "Only the pickup participants can cancel.")
    role = "seller" if book["owner"] == user else "buyer"
    accepted = req["status"] == "accepted" and book["status"] == "reserved"
    if accepted:
        book["status"] = "available"
    elif req["status"] != "pending" or role != "buyer":
        raise Problem(409, "This pickup can no longer be cancelled.")
    req.pop("handover", None)
    req.pop("proposal", None)
    req.update(status="cancelled", cancelledBy=role)
    store.update(book, version)
    if accepted:
        notify(store, req["buyer"] if role == "seller" else book["owner"], "pickup cancelled",
               f"The {role} cancelled the pickup for {book['title']}.")
    return response(200, {"ok": True})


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


def change_request(store, user, book, version, request_id, data, verified=False):
    if book["status"] != "available":
        raise Problem(409, "This book has already been reserved.")
    if book.get("hidden"):
        raise Problem(409, "This listing is hidden while a moderator reviews it.")
    mail = []
    requests = book["requests"]
    if request_id:
        if book["owner"] != user:
            raise Problem(403, "Only the seller can accept a pickup.")
        chosen = next((r for r in requests if r["id"] == request_id), None)
        if not chosen:
            raise Problem(404, "Pickup request not found.")
        if chosen["status"] != "pending":
            raise Problem(409, "This request is no longer open.")
        if any(k in data and data[k] != chosen[k] for k in ("place", "date", "time")):
            raise Problem(409, "The pickup time changed. Refresh and check it again.")
        check_pickup(chosen)
        for request in requests:
            if request["status"] == "pending":
                request["status"] = "accepted" if request is chosen else "declined"
                request.pop("proposal", None)
                mail.append(
                    (request["buyer"], "pickup confirmed", f"Meet for {book['title']}: {slot_text(chosen)}.")
                    if request is chosen else
                    (request["buyer"], "book reserved for someone else",
                     f"The seller accepted another request for {book['title']}."))
        book["status"] = "reserved"
        result = response(200, {"ok": True})
    else:
        if book["owner"] == user:
            raise Problem(403, "You cannot request your own book.")
        previous = next((r for r in requests if r["buyer"] == user), None)
        if previous and chat_open(previous):
            raise Problem(409, "You have already requested this book.")
        # An expired, declined or cancelled request gives way to a new one.
        closed = previous or next((r for r in requests if not chat_open(r)), None)
        if len(requests) >= 20 and not closed:
            raise Problem(409, "No more requests can be added to this listing.")
        check_pickup(data)
        if previous or len(requests) >= 20:
            requests.remove(closed)
        new_id = secrets.token_hex(16)
        requests.append({
            "id": new_id, "buyer": user, "status": "pending", "place": data["place"],
            "date": data["date"], "time": data["time"], "price": book["price"],
        })
        if verified:
            requests[-1]["collegeEmail"] = True
        mail.append((book["owner"], "new pickup request",
                     f"A student asked for {book['title']}: {slot_text(requests[-1])}. Reply under My activity."))
        if book.get("listingType") == "exchange":
            requests[-1]["offered"] = text_field(data, "offered", 120)
        if previous and previous.get("messages"):
            # Keep the recent conversation and leave room for new messages.
            dropped = max(0, len(previous["messages"]) - 15)
            requests[-1]["messages"] = previous["messages"][dropped:]
            requests[-1]["read"] = {
                role: max(0, count - dropped) for role, count in previous.get("read", {}).items()}
        result = response(201, {"id": new_id})
    store.update(book, version)
    for message in mail:
        notify(store, *message)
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
        req.pop("proposal", None)
        req["status"] = "completed"
        if not demo:
            book["status"] = "completed"
        result = {"ok": True}
    store.update(book, version)
    return response(200, result)


def action_limit(path, headers, body):
    """Reading a chat or finishing a pickup must not use up the general allowance."""
    if path.startswith("/api/handover/"):
        return "handover", 40
    if path == "/api/moderate":
        return "moderate", 240
    if path == "/api/account":
        return "account", 20
    if path.endswith("/report"):
        return "report", 10
    if path.endswith("/chat") and len(body) < 200:
        try:
            if read_json(headers, body).get("action") == "read":
                return "read", 240
        except Problem:
            pass
    return "write", 40


def listed(store, book):
    # Cloud records must opt in. Local ones stay listed until their owner is deleted.
    return book.get("public") is True or (store.mode == "local" and book.get("public") is not False)


def dispatch(store, method, path, headers, body, claims=None):
    if method == "GET" and path == "/api/config":
        config = {"mode": store.mode, "demoCatalog": (WEB / "catalog.json").is_file(),
                  "email": store.email}
        if store.mode == "aws":
            config["demoInbox"] = bool(DEMO_ANCHOR)
            config["clientId"] = os.environ["CLIENT_ID"]
        return response(200, config)
    if not path.startswith("/api/"):
        if method == "GET":
            return static_file(path, headers)
        raise Problem(405, "Only GET is supported here.")
    cloud = store.mode == "aws"
    if not cloud:
        user = identify(headers)
        # Local students have no email account. Each gets an address in a reserved example domain.
        claims = {"email": f"student-{user[:6]}@example.ac.in"}
    elif method == "GET" and path != "/api/me":
        user = None
    else:
        user = account(claims)
        if method == "POST" and not store.allow(user, *action_limit(path, headers, body)):
            raise Problem(429, "Hourly action limit reached.")
    if cloud and path == "/api/me" and method == "GET":
        path = "/api/books"
    if len(body) > MAX_BODY:
        raise Problem(413, "Request too large.")
    if method == "POST":
        if path == "/api/account":
            return update_account(store, user, read_json(headers, body), claims)
        if path == "/api/moderate":
            if not moderator(store, claims):
                raise Problem(403, "Moderators only.")
            return moderate(store, read_json(headers, body))
        if path == "/api/wishlist":
            return update_wishlist(store, user, read_json(headers, body))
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
            books = sorted((b for b in records if listed(store, b)), key=lambda b: b["created"], reverse=True)
            scores = rating_summaries(books)
            result = {"books": [
                view(b, user, scores) for b in books if not b.get("hidden")
                or user and user in (b["owner"], *(r["buyer"] for r in b["requests"]))]}
            if user:
                result["books"] += [
                    withdrawn_view(b, user) for b in records
                    if b.get("owner") and not listed(store, b)
                    and any(r["buyer"] == user for r in b["requests"])]
            if user:
                own, _ = preferences(store, user)
                result["alerts"] = alert_views(own)
                result["account"] = {
                    "email": bool(own.get("email")), "address": claimed_email(claims),
                    "collegeEmail": college_email(claims), "blocked": bool(own.get("blocked"))}
                if moderator(store, claims):
                    result["account"]["reports"] = sum(
                        r["open"] for b in records for r in b.get("reports", []))
            if cloud and user and DEMO_ANCHOR:
                owner = demo_owner(store)
                if owner:
                    result["demoInbox"] = demo_inbox(records, user, owner)
            return response(200, result)
        if method == "POST":
            require_active(store, user)
            return publish(store, user, read_json(headers, body), college_email(claims))
    match = re.fullmatch(
        r"/api/books/([0-9a-f]{32})/(?:withdraw|edit|report|photos/([0-3])|requests(?:/([0-9a-f]{32})/(?:accept|rate|chat|cancel|reschedule))?)",
        path,
    )
    if not match:
        raise Problem(404, "Route not found.")
    book_id, index, request_id = match.groups()
    book, version = store.get(book_id)
    if not book or not listed(store, book):
        raise Problem(404, "Book not found.")
    if path.endswith("/withdraw"):
        if not cloud or method != "POST" or user != book["owner"]:
            raise Problem(403, "Seller only.")
        if book["status"] == "reserved":
            raise Problem(409, "Cancel the confirmed pickup before withdrawing this listing.")
        for request in book["requests"]:
            if request["status"] == "pending":
                request.update(status="cancelled", cancelledBy="seller")
        book["public"] = False
        store.update(book, version)
        return response(200, {"ok": True})
    if index is not None and method == "GET":
        if book.get("hidden"):
            raise Problem(404, "Photo hidden for review.")
        image = store.photo(book["photos"][int(index)])
        if image is None:
            raise Problem(404, "Photo not found.")
        return response(200, image, "image/jpeg")
    if index is None and method == "POST":
        data = read_json(headers, body)
        if path.endswith("/cancel"):
            return cancel(store, user, book, version, request_id)
        if path.endswith("/chat") and data.get("action") == "read":
            return chat(store, user, book, version, request_id, data)
        require_active(store, user)
        if path.endswith("/chat"):
            return chat(store, user, book, version, request_id, data)
        if path.endswith("/edit"):
            return edit(store, user, book, version, data)
        if path.endswith("/report"):
            return report(store, user, book, version, data)
        if path.endswith("/reschedule"):
            return reschedule(store, user, book, version, request_id, data)
        if path.endswith("/rate"):
            return rate(store, user, book, version, request_id, data)
        return change_request(store, user, book, version, request_id, data, college_email(claims))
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
        if event["requestContext"].get("domainName"):
            _aws.site = "https://" + event["requestContext"]["domainName"]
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
    binary = "Content-Encoding" in headers or not headers["Content-Type"].startswith(("text/", "application/json"))
    return {
        "statusCode": status, "headers": headers, "isBase64Encoded": binary,
        "body": base64.b64encode(payload).decode("ascii") if binary else payload.decode("utf-8"),
    }
