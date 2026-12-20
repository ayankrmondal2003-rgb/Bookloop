"""One versioned document per book. Photos stay outside the document."""

import json
import time
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path


class Conflict(Exception):
    """A second writer changed this listing after it was loaded."""


class LocalStore:
    mode = "local"

    def __init__(self, directory):
        path = Path(directory)
        path.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.file = path / "books.sqlite3"
        with self.connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS books (
                    id TEXT PRIMARY KEY, version INTEGER NOT NULL, doc TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS photos (
                    name TEXT PRIMARY KEY, body BLOB NOT NULL
                );
            """)

    @contextmanager
    def connect(self):
        # Each HTTP thread receives an independent, short-lived transaction.
        db = sqlite3.connect(self.file, timeout=5)
        try:
            with db:
                yield db
        finally:
            db.close()

    def publish(self, book, photos):
        with self.connect() as db:
            db.execute("INSERT INTO books VALUES (?, ?, ?)", (book["id"], 1, json.dumps(book)))
            db.executemany("INSERT INTO photos VALUES (?, ?)", zip(book["photos"], photos))

    def all(self):
        with self.connect() as db:
            # Keep newest inserts first when the stable timestamp sort encounters ties.
            return [json.loads(row[0]) for row in db.execute("SELECT doc FROM books WHERE id NOT LIKE 'wishes:%' ORDER BY rowid DESC")]

    def get(self, book_id):
        with self.connect() as db:
            row = db.execute("SELECT doc, version FROM books WHERE id = ?", (book_id,)).fetchone()
            return (json.loads(row[0]), row[1]) if row else (None, None)

    def update(self, book, version):
        with self.connect() as db:
            if version is None and book["id"].startswith("wishes:"):
                try:
                    db.execute("INSERT INTO books VALUES (?, ?, ?)", (book["id"], 1, json.dumps(book)))
                except sqlite3.IntegrityError as error:
                    raise Conflict from error
                return
            changed = db.execute(
                "UPDATE books SET doc = ?, version = version + 1 WHERE id = ? AND version = ?",
                (json.dumps(book), book["id"], version),
            )
            if not changed.rowcount:
                raise Conflict

    def photo(self, name):
        with self.connect() as db:
            row = db.execute("SELECT body FROM photos WHERE name = ?", (name,)).fetchone()
            return row[0] if row else None


class AwsStore:
    """All operations use the Lambda execution role. No SDK is needed locally."""
    mode = "aws"

    def __init__(self):
        import boto3

        self.table = boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])
        self.limits = boto3.resource("dynamodb").Table(os.environ["LIMITS_TABLE"])
        self.bucket = os.environ["BUCKET_NAME"]
        self.s3 = boto3.client("s3")

    def allow(self, subject, action, maximum, permanent=False):
        hour = int(time.time()) // 3600
        key = f"{subject}:{action}:" + ("all" if permanent else str(hour))
        values = {":one": 1, ":cap": maximum}
        expr = "ADD hits :one"
        if not permanent:
            values[":ttl"] = (hour + 2) * 3600
            expr = "SET expires = :ttl " + expr
        try:
            self.limits.update_item(Key={"id": key}, UpdateExpression=expr,
                ConditionExpression="attribute_not_exists(hits) OR hits < :cap",
                ExpressionAttributeValues=values)
            return True
        except self.limits.meta.client.exceptions.ConditionalCheckFailedException:
            return False

    def publish(self, book, photos):
        # No listing becomes visible until *all* four uploads succeeded.
        uploaded = []
        try:
            for name, photo in zip(book["photos"], photos):
                self.s3.put_object(
                    Bucket=self.bucket, Key=name, Body=photo, ContentType="image/jpeg",
                    CacheControl="private, no-store", ServerSideEncryption="AES256",
                    IfNoneMatch="*",
                )
                uploaded.append(name)
        except Exception:
            # Only roll back objects that this publish successfully created.
            for name in uploaded:
                try:
                    self.s3.delete_object(Bucket=self.bucket, Key=name)
                except Exception:
                    print("Could not clean up a partial upload.")
            raise
        # Do not erase images after an ambiguous DynamoDB timeout. The write
        # may have committed. Reconcile orphan objects during maintenance.
        self.table.put_item(
            Item={"id": book["id"], "version": 1, "doc": json.dumps(book)},
            ConditionExpression="attribute_not_exists(id)",
        )

    def all(self):
        # For a bounded catalog. Follow DynamoDB's 1 MB response boundaries.
        options = {"ConsistentRead": True, "ProjectionExpression": "doc",
                   "FilterExpression": "NOT begins_with(id, :wishlist)",
                   "ExpressionAttributeValues": {":wishlist": "wishes:"}}
        books = []
        while True:
            page = self.table.scan(**options)
            books.extend(json.loads(item["doc"]) for item in page["Items"])
            if "LastEvaluatedKey" not in page:
                return books
            options["ExclusiveStartKey"] = page["LastEvaluatedKey"]

    def get(self, book_id):
        item = self.table.get_item(Key={"id": book_id}, ConsistentRead=True).get("Item")
        return (json.loads(item["doc"]), int(item["version"])) if item else (None, None)

    def update(self, book, version):
        # Only private demo and wishlist rows can be created on first use.
        if version is None:
            if not book["id"].startswith(("practice:", "wishes:")):
                raise Conflict
            try:
                self.table.put_item(
                    Item={"id": book["id"], "version": 1, "doc": json.dumps(book)},
                    ConditionExpression="attribute_not_exists(id)",
                )
            except self.table.meta.client.exceptions.ConditionalCheckFailedException as error:
                raise Conflict from error
            return
        # Request changes and reservation are one compare-and-swap. Two
        # simultaneous acceptances cannot commit against the same version.
        try:
            self.table.put_item(
                Item={"id": book["id"], "version": version + 1, "doc": json.dumps(book)},
                ConditionExpression="#v = :previous",
                ExpressionAttributeNames={"#v": "version"},
                ExpressionAttributeValues={":previous": version},
            )
        except self.table.meta.client.exceptions.ConditionalCheckFailedException as error:
            raise Conflict from error

    def photo(self, name):
        try:
            body = self.s3.get_object(Bucket=self.bucket, Key=name)["Body"]
        except self.s3.exceptions.NoSuchKey:
            return None
        try:
            return body.read()
        finally:
            body.close()
