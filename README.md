# BookLoop · Winter Book Swap

**AWS Winter Hacks** · A campus marketplace for used textbooks

Before leaving for winter break, a seller can show the exact copy they want to sell, including a torn page or handwritten notes. A buyer can check the edition, compare prices in rupees and reserve a daytime pickup on campus. Students inspect the book and pay in person.

**Project status** — Live on AWS in Sydney. The team verified the flow from creating a listing through confirming a pickup. This source edition starts empty and omits the standalone preview and fictional listings.

## Local feature preview

Use Node.js with npm to build the barcode reader and QR generator before running the Python server or SAM build. The generated browser bundle stays outside Git.

```sh
npm ci
npm run build
```

- **Pickup alerts** check for changes every 15 seconds in a visible signed-in tab and on return to the page. While a dialog is open, finish or close it to resume checks. This uses the existing catalog read endpoint and adds read traffic. It does not send background push notifications.
- **ISBN lookup** is optional in the Details step. Scan the back photo, use a close-up or type an ISBN. Choose **Look up** to query [Open Library](https://openlibrary.org/dev/docs/api/books) with the ISBN. BookLoop checks the author credit and [Open Library Search](https://openlibrary.org/dev/docs/api/search) for missing names. If metadata is incomplete, it checks [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) for a matching book ISBN. Manual edits are retained. Images stay on the device during scanning. Verify suggestions before publishing.
- **Handover** starts after acceptance. In **Buying**, the buyer opens **Show pickup QR** at the meeting. In **Selling**, the seller selects **Verify pickup** and scans a photo of the QR or enters its code. Confirm only after handing over the book. Each code expires after ten minutes. Generating another replaces it. This does not process payment.
- **Books back in use** counts completed handovers from visible listings across colleges, including a personal total. Estimated savings add positive differences between the optional seller-reported new-copy price and asking price. Withdrawing a listing removes it from these figures. Demo transactions never count.

## Try both sides locally

From the repository root, use Python 3.12. On Windows PowerShell run

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r server/requirements.txt
.\.venv\Scripts\python.exe server/local.py
```

On Linux or macOS run

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r server/requirements.txt
.venv/bin/python server/local.py
```

Open [BookLoop on localhost](http://127.0.0.1:8000/) with browser storage enabled. No AWS account or environment file is needed.

1. As **Student 1**, select **Sell**. Take or choose four photos of your own book showing the front, back, spine and a page or damage. Review any brightness or blur warnings.
2. Enter the book details, college, condition and asking price. Review the listing and select **Create listing**.
3. Use the profile menu to switch to **Student 2**. Search for the title, filter by college and enlarge a photo. Select **Request campus pickup**, choose a meeting point and a future slot within 30 days in India time, then **Send request**.
4. Switch back to **Student 1**. Under **My activity → Selling**, select **Accept pickup** and **Confirm pickup**. Check **Buying** as Student 2. The accepted request reserves the copy and closes competing requests.

The local server binds to loopback and stores data in `.local/books.sqlite3`. Local profiles use browser keys and simulate two students. Keep the same browser and origin during the walkthrough. Stop the server with Ctrl+C.

## Optional engineering demo

The source checkout omits sample inventory. To enable the optional shelf, place a reviewed `web/catalog.json` in the project before starting the server or building the package. Omit it to disable the shelf. The file is public when enabled. Keep private information out of it.

Use a JSON array of records with a unique `id` (the prefix `demo-` followed by 12 lowercase hexadecimal digits), `title`, `author`, `branch`, simulated integer `price` in rupees, `credits`, textbook `source` and `cover`. Links must point to the Open Textbook Library. The browser loads covers from open.umn.edu without sending BookLoop credentials.

Choose **Demo books only** or **Real listings only** from the listing filter. Demo books have a **DEMO** badge and use **Demo campus**. Search by title, author or engineering field. On AWS, sign in to practice a pickup. By default practice stays on the page until cleared, reloaded or signed out.

For a shared AWS demo, place the ID of an existing listing owned by the designated demo seller in `.local/demo-anchor.txt` before packaging. Keep this deployment setting outside source control. The server looks up the original owner and never accepts a seller ID from a buyer. With this setting enabled, use separate accounts for the two roles.

1. As the buyer, select **Try demo pickup**, choose a future slot and select **Send demo request**.
2. As the seller, open **My activity → Selling → Refresh**. Select **Accept demo request** and confirm.
3. As the buyer, refresh **My activity → Buying** to see **DEMO · Pickup confirmed**.

The shared demo stores proposed slots in private DynamoDB records separate from genuine listings. Each buyer sees their own requests. The designated seller sees all demo requests. No physical inventory is reserved. Each title supports up to 20 active requests, one per buyer. Expired requests are pruned when a new request is stored for that title.

## How the AWS version works

| Component | Role |
| --- | --- |
| [Browser app](web/) | Vanilla JavaScript guides photo capture, checks brightness and sharpness, and compresses JPEGs. Buyers judge condition. |
| Amazon Cognito and API Gateway | Visitors can browse. Email verification and sign-in unlock selling, pickup requests and private activity. The gateway validates tokens on protected routes. |
| [AWS Lambda](server/app.py) | Serves the site and API, checks ownership and re-encodes uploads to remove metadata. |
| [DynamoDB and S3](server/storage.py) | DynamoDB stores listings and requests. Conditional writes prevent conflicting reservations. Lambda checks listing visibility before serving photos from a private S3 bucket. |

[AWS SAM template](template.yaml) · [Build inputs](Makefile) · [Credits](CREDITS.md)

For a local package build on Linux or WSL with Python 3.12, GNU Make and SAM CLI, run `sam build --no-cached`. The browser and content security policy target Sydney (`ap-southeast-2`). Generated packages stay outside version control.

## Privacy and limits

Sellers approve public sharing before publishing on AWS. Anyone can save visible photos. Keep faces, contact details and private notes out of frame. Withdrawal hides a listing and its photos from new requests. Stored data and downloaded copies may remain.

Email verification does not establish campus affiliation. Photo warnings can miss defects. The catalog uses scans and is designed for a small rollout. Broader use would require moderation, reporting, data removal procedures and paginated search.
