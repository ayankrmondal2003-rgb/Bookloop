# BookLoop · Winter Book Swap

**A campus marketplace that gives used textbooks a second semester.** Built for AWS Winter Hacks.

[Open the live app](https://1ivlqtpu90.execute-api.ap-southeast-2.amazonaws.com/) · [Desktop screenshots](#desktop-walkthrough) · [Mobile screenshots](#mobile-walkthrough) · [Architecture](#architecture) · [System flow](#system-flow) · [Run locally](#try-both-sides-locally) · [Credits](CREDITS.md)

![BookLoop front page with a library scene, campus figures and a featured book](docs/home.webp)

## Contents

1. [The problem](#the-problem)
2. [What BookLoop does](#what-bookloop-does)
   - [Desktop walkthrough](#desktop-walkthrough)
   - [Mobile walkthrough](#mobile-walkthrough)
3. [Architecture](#architecture)
4. [System flow](#system-flow)
5. [Data model](#data-model)
6. [API](#api)
7. [Security](#security)
8. [Project structure](#project-structure)
9. [Try both sides locally](#try-both-sides-locally)
10. [Deploy to AWS](#deploy-to-aws)
11. [Feature details](#feature-details)
12. [Privacy and limits](#privacy-and-limits)

## The problem

When students leave campus for winter break, textbooks sit unused for months. A buyer planning next semester has two questions. Is this the right edition in usable condition? Can I collect it before the seller leaves?

BookLoop answers both. Four photos show the actual copy, including notes or damage. Buyer and seller agree on a daytime meeting on campus, inspect the book together and confirm the handover with a QR code. Any payment happens in person.

## What BookLoop does

The front page changes with the person using it.

| Who | What they see | What they can do |
| --- | --- | --- |
| **Visitor** | Campus figures, how the swap works | Browse, search, open listings, share links |
| **Buyer** | Requests, pickups, saved books, alert matches | Request a pickup, chat, show the pickup QR, rate the seller |
| **Seller** | Requests to answer, next handover, own listings | List a book or a set, accept a request, verify the QR, rate the buyer |
| **Moderator** | Reported listings and people | Review reports, hide or restore listings |

Every signed-in student can buy and sell, and can switch between the **Buying** and **Selling** views.

### Desktop walkthrough

On the [live site](https://1ivlqtpu90.execute-api.ap-southeast-2.amazonaws.com/), choose **Demo campus** to explore the engineering catalogue. These practice books have sample prices and simulated pickups. Select a screenshot to see it at full size.

| Campus overview in light mode | Engineering catalogue in dark mode |
| --- | --- |
| [![Campus dashboard with a subject breakdown, asking-price chart and guides for buyers and sellers](docs/campus-overview.jpg)](docs/campus-overview.jpg) | [![Demo campus showing engineering textbook covers, authors, subjects and sample prices](docs/engineering-catalogue.jpg)](docs/engineering-catalogue.jpg) |
| **Filter by course, semester or budget** | **Inspect a book before requesting pickup** |
| [![Book filters with a maximum price of ₹300 and options for condition, offer type, course and semester](docs/book-filters.jpg)](docs/book-filters.jpg) | [![Aerospace Structures with a ₹150 sample price, practice notice and Open Textbook Library credit](docs/book-details.jpg)](docs/book-details.jpg) |

### Mobile walkthrough

Follow one copy of *Engineering Signals* through the local demo. Select any screenshot to see it at full size.

| 1. Set a price | 2. Request a pickup | 3. Agree on a meeting point |
| :--- | :--- | :--- |
| [![Seller form suggesting ₹440 for a book in good condition that costs ₹800 new](docs/price-guide.png)](docs/price-guide.png) | [![Buyer requesting Engineering Signals at the library entrance at 1 pm](docs/pickup-request.png)](docs/pickup-request.png) | [![Buyer and seller agreeing in the pickup chat to meet by the front steps](docs/pickup-chat.png)](docs/pickup-chat.png) |
| The seller notes the highlighting and accepts the ₹440 suggestion. | The buyer chooses a public place and a daytime slot. | The two students confirm the exact spot without exchanging phone numbers. |

## Architecture

BookLoop is serverless and runs in AWS Sydney (`ap-southeast-2`). One Lambda function serves both the website and the API.

```mermaid
flowchart LR
    subgraph Device["Student's device"]
        UI["Browser app<br/>Vanilla JavaScript"]
        SW["Service worker<br/>caches the app shell only"]
        SCAN["ISBN and QR scanner<br/>runs on the device"]
    end

    subgraph AWS["AWS Sydney · ap-southeast-2"]
        COG["Amazon Cognito<br/>accounts and tokens"]
        GW["Amazon API Gateway<br/>HTTP API, JWT check, throttling"]
        FN["AWS Lambda<br/>Python 3.12, site and API"]
        DB[("Amazon DynamoDB<br/>Catalog table")]
        LIM[("Amazon DynamoDB<br/>Limits table, expiring counters")]
        S3[("Amazon S3<br/>private photo bucket")]
        LOG["CloudWatch Logs<br/>kept for 7 days"]
        SES["Amazon SES<br/>optional email alerts"]
    end

    BOOKS["Open Library and Crossref<br/>optional ISBN lookup"]

    UI --- SW
    UI --- SCAN
    UI -->|"sign up, sign in"| COG
    UI -->|"HTTPS"| GW
    GW -->|"verify token"| COG
    GW --> FN
    FN -->|"listings, requests, chats"| DB
    FN -->|"hourly action limits"| LIM
    FN -->|"read and write photos"| S3
    FN --> LOG
    FN -.->|"only if a sender is set"| SES
    UI -.->|"ISBN only"| BOOKS
```

| Component | Role | Why it was chosen |
| --- | --- | --- |
| [Browser app](web/) | Guides photo capture, checks brightness and sharpness, compresses JPEGs and shows every screen | No framework, so the download stays small |
| Amazon Cognito | Sign-up, email verification and sign-in. Tokens last 30 minutes | No passwords are stored or seen by the app's own server |
| Amazon API Gateway | Public reads, token check on private reads and every write, throttling | Rejects unsigned requests before any code runs |
| [AWS Lambda](server/app.py) | Serves the site and API, checks ownership, cleans uploaded photos | Scales to zero when campus is quiet |
| [Amazon DynamoDB](server/storage.py) | Listings with their requests, chats and ratings. A second table counts actions per hour | Conditional writes stop double bookings. Pay per request |
| [Amazon S3](server/storage.py) | Listing photos, with all public access blocked | Lambda checks that a listing is visible before it returns a photo |
| [AWS SAM template](template.yaml) | Defines every resource and a narrow IAM role | The whole stack can be reviewed in one file |

## System flow

### From shelf to next student

```mermaid
flowchart TD
    A["Seller takes four photos"] --> B["Scan ISBN, add details, check suggested price"]
    B --> C["Listing goes live"]
    C --> D["Buyer searches or gets a wishlist match"]
    D --> E["Buyer checks photos and requests a place, date and time"]
    E --> F["Private chat opens"]
    F --> G{"Seller accepts?"}
    G -->|"No, or the slot passes"| D
    G -->|"Yes"| H["Copy reserved, other requests declined"]
    H --> I{"Either person cancels?"}
    I -->|"Yes"| C
    I -->|"No"| J["They meet on campus and inspect the book"]
    J --> K["Buyer shows the QR, seller verifies it"]
    K --> L["Book handed over"]
    L --> M["Both people can rate each other"]
```

### Listing a book

```mermaid
sequenceDiagram
    actor S as Seller
    participant B as Browser
    participant G as API Gateway
    participant L as Lambda
    participant P as S3 photos
    participant D as DynamoDB

    S->>B: Four photos and book details
    B->>B: Check blur and brightness, compress
    B->>G: POST /api/books with token
    G->>G: Verify the Cognito token
    G->>L: Forward the request
    L->>D: Count this action against the hourly limit
    L->>L: Validate fields, re-encode photos without EXIF or GPS
    L->>P: Store four private photos
    L->>D: Save the listing
    L-->>B: Listing created
    Note over L,P: If an upload fails, photos already stored are removed and nothing is listed
```

### Two buyers, one copy

Each record has a version number. A write succeeds only if the version has not changed since it was read.

```mermaid
sequenceDiagram
    participant A as Change A
    participant L as Lambda
    participant D as DynamoDB
    participant B as Change B

    A->>L: Accept request 1
    B->>L: Accept request 2
    L->>D: Read the listing, version 7, for A
    L->>D: Read the listing, version 7, for B
    L->>D: Save A as version 8 if version is still 7
    D-->>L: Saved
    L-->>A: Pickup confirmed
    L->>D: Save B as version 8 if version is still 7
    D-->>L: Condition failed
    L-->>B: 409, refresh and try again
```

### Handover with a QR code

```mermaid
sequenceDiagram
    actor Y as Buyer
    participant L as Lambda
    participant D as DynamoDB
    actor S as Seller

    Y->>L: Show pickup QR
    L->>D: Save a random code that lasts 10 minutes
    L-->>Y: Code, drawn as a QR on the phone
    Y->>S: Shows the QR after inspecting the book
    S->>L: Scan or type the code
    L->>L: Check the seller, the code and the expiry
    L->>D: Mark the request and the book completed
    L-->>S: Book handed over
    Note over Y,S: Both can now leave one rating from 1 to 5
```

### Request states

```mermaid
stateDiagram-v2
    [*] --> pending: buyer sends a request
    pending --> accepted: seller accepts
    pending --> declined: seller accepts someone else
    pending --> cancelled: buyer cancels or seller withdraws
    accepted --> cancelled: either person cancels
    accepted --> completed: seller verifies the code
    declined --> [*]
    cancelled --> [*]
    completed --> [*]
```

A pending request whose slot has passed counts as expired, so the buyer can send a new one.

## Data model

Each listing is one JSON document in the Catalog table, stored with its `id` and `version`. Requests, chats and ratings live inside it, so one conditional write can update them together.

```mermaid
erDiagram
    LISTING ||--|{ PHOTO : "has four"
    LISTING ||--o{ REQUEST : "receives up to 20"
    LISTING ||--o{ REPORT : "may have"
    REQUEST ||--o{ MESSAGE : "holds up to 30"
    ACCOUNT ||--o{ LISTING : "owns"
    ACCOUNT ||--o{ REQUEST : "sends"
    ACCOUNT ||--o{ WISHLIST_ALERT : "saves up to 12"

    LISTING {
        string id
        string owner
        string title
        string listingType
        int price
        string status
        bool public
        bool hidden
    }
    REQUEST {
        string id
        string buyer
        string status
        string place
        string date
        string time
    }
    PHOTO {
        string key
    }
    MESSAGE {
        string text
    }
    REPORT {
        string reason
        bool open
    }
```

| Where | What it holds |
| --- | --- |
| Catalog table, listing records | Listing, requests, chats, ratings and reports |
| Catalog table, `wishes:` records | One account's wishlist alerts and preferences |
| Limits table | Action counters that expire by themselves, plus lasting counters where needed |
| S3, `photos/` | Re-encoded JPEG photos |
| Browser storage | Saved books, language and appearance. The sign-in token lasts for the tab session |

Accounts live in Cognito. Listing and request records use an account identifier, not an email address.

## API

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /` and static files | Public | Website |
| `GET /api/config` | Public | Mode and sign-in client |
| `GET /api/books` | Public | Visible listings |
| `GET /api/books/{id}/photos/{0-3}` | Public | One photo of a visible listing |
| `GET /api/me` | Signed in | Listings plus own requests, alerts and account |
| `POST /api/books` | Signed in | Create a listing |
| `POST /api/books/{id}/edit` | Owner | Edit before a pickup is confirmed |
| `POST /api/books/{id}/withdraw` | Owner | Withdraw a listing (AWS only) |
| `POST /api/books/{id}/report` | Signed in | Report a listing or person |
| `POST /api/books/{id}/requests` | Signed in | Request a pickup |
| `POST /api/books/{id}/requests/{rid}/accept` | Owner | Reserve the copy for one buyer |
| `POST /api/books/{id}/requests/{rid}/chat` | Both participants | Read or send messages |
| `POST /api/books/{id}/requests/{rid}/reschedule` | Both participants | Suggest or answer a new time |
| `POST /api/books/{id}/requests/{rid}/cancel` | Both participants | Cancel |
| `POST /api/books/{id}/requests/{rid}/rate` | Both participants | Rate after handover |
| `POST /api/handover/{id}/{rid}/code` | Buyer | Create the pickup code |
| `POST /api/handover/{id}/{rid}/complete` | Owner | Verify the code |
| `POST /api/wishlist` | Signed in | Manage alerts |
| `POST /api/account` | Signed in | Email choice, account deletion |
| `POST /api/moderate` | Moderators | Review reports |

An optional shared demo adds `POST /api/demo/{id}/requests`.

## Security

- **Sign-in:** API Gateway verifies Cognito tokens on private reads and all writes. Lambda then checks who owns the listing or takes part in the request.
- **Photos:** uploads are decoded and saved as new JPEGs, which removes EXIF, GPS and hidden data. The bucket blocks all public access and refuses unencrypted connections.
- **Double bookings:** DynamoDB conditional writes reject changes based on old data.
- **Abuse:** hourly limits per account, API throttling, filters for contact details, and reports that hide a listing after three different accounts.
- **Handover codes:** random, valid for ten minutes and compared in constant time. Only the seller of that book can redeem one.
- **Browser:** a strict Content Security Policy, no framing and no referrer.
- **Least privilege:** the Lambda role can reach only its own tables, photo folder and log group.

## Project structure

```text
.
├── server/
│   ├── app.py            Routes, rules and validation
│   ├── storage.py        DynamoDB and S3 store, plus the local SQLite store
│   ├── local.py          Local development server
│   └── requirements.txt
├── web/
│   ├── index.html        Page shell
│   ├── styles.css        Design, light and dark
│   ├── app.js            Screens and navigation
│   ├── home.js           Visitor, buyer and seller front pages
│   ├── store.js          API calls and sign-in
│   ├── sell.js           Listing form and camera
│   ├── photos.js         Photo checks and compression
│   ├── features.js       ISBN, price guide, alerts, chat, QR and ratings
│   ├── extras.js         Sharing, reports, edits and account settings
│   ├── prefs.js          English, Bengali, Hindi and appearance
│   ├── sw.js             Offline app shell
│   ├── art/              Illustrations and icons
│   └── fonts/
├── docs/                 Images for this page
├── scanner.js            Source for the ISBN and QR bundle
├── template.yaml         AWS SAM stack
└── Makefile              Lambda package contents
```

## Try both sides locally

Build the barcode reader and QR generator with Node.js and npm before starting the server or running a SAM build. The generated bundle stays outside Git.

```sh
npm ci
npm run build
```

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

1. As **Student 1**, select **List a book**. Take or choose four photos of your own book showing the front, back, spine and a page or damage. Review any brightness or blur warnings.
2. Enter the book details, college, condition and asking price. Review the listing and select **Create listing**.
3. Use the profile menu to switch to **Student 2**. Search for the title, filter by college and enlarge a photo. Select **Request campus pickup**, choose a meeting point and a future slot within 30 days in India time, then **Send request**.
4. Switch back to **Student 1**. Under **My activity → Selling**, select **Accept pickup** and **Confirm pickup**. Check **Buying** as Student 2. The accepted request reserves the copy and closes competing requests.
5. Open the chat from the request, send a short message and switch profiles to read it. For a local handover, select **Show pickup QR** as Student 2. Note the temporary code, then choose **Verify pickup** as Student 1 and enter the code. Confirm the handover and try the rating controls on both profiles.

The local server binds to loopback and stores data in `.local/books.sqlite3`. Local profiles use browser keys and simulate two students. Keep the same browser and origin during the walkthrough. Stop the server with Ctrl+C.

## Deploy to AWS

You need an AWS account, the AWS SAM CLI, Python 3.12, GNU Make and Node.js. Build on Linux or WSL.

```sh
npm ci
npm run build
sam build --no-cached
sam deploy --guided --region ap-southeast-2 --capabilities CAPABILITY_IAM
```

`AppUrl` in the output is the address of your site. The browser code and security policy target Sydney, so another region needs changes in `web/app.js` and `server/app.py`. AWS usage may cost money. To remove the stack, empty the photo bucket first.

### Settings for the operator

- **Moderators:** add a trusted account to the `moderators` group in the Cognito user pool, then sign in again.
- **Email:** verify a sender in Amazon SES, request production access and deploy with the `MailFrom` parameter. With no sender, the email option stays hidden.
- These features need the updated `template.yaml`, which adds permission to delete records and, only with a sender, to send email.

## Feature details

<details>
<summary><b>Where to find each feature</b></summary>

| Feature | Where to find it |
| --- | --- |
| Sell a set of 2 to 10 books | List a book → What are you listing? |
| Course and semester | Listing form, Filters and search |
| Edit a listing | Book details → Edit listing (only before a pickup is confirmed) |
| Share a book | Book details → Share. Signed-out visitors can open the link |
| Suggest another pickup time | My activity. The time changes only when both people agree |
| Report a listing or person | Book details or a pickup request |
| College email badge | Shown when a verified address ends in `.edu`, `.ac.xx` or `.edu.xx`. It does not prove current enrolment |
| Email alerts | Account menu. Off until each person turns them on |
| Delete my account | Account menu. Removes listings, photos, messages and alerts, and cancels open pickups |
| English, Bengali and Hindi | Account menu or footer. Main labels are translated; longer help text stays in English |
| Light and dark appearance | Account menu or footer |
| Install on a phone | Browser menu → Add to Home screen |

A listing reported by three different accounts is hidden until a moderator reviews it. Reporters stay anonymous to the other person and to moderators. In the local demo, both students can open the review screen. Local emails are saved in the local database and never sent.

</details>

<details>
<summary><b>How each feature behaves</b></summary>

- **List a book** offers **For sale**, **Book exchange** and **Free donation**. Earlier listings remain sales. Use **Filters > Offer type** to find each kind. Only sales use prices, the price guide and savings estimates.
- **Exchanges** show the book wanted in return. The requester describes the book they can bring, visible only to the two participants. Accepting reserves the listed copy. Inspect both books before completing one QR handover. The offered book is described in text, so it does not reserve a second listing.
- **Donations** use the same pickup steps without payment or a return book.
- **Ratings** become available under **My activity** after a verified handover. Each participant can submit one score from 1 to 5. Seller averages appear on book details and buyer averages appear on incoming requests. Scores are averaged separately by role across visible completed listings. Withdrawing a listing removes its ratings from the averages. Practice handovers and the standalone offline preview do not earn ratings.
- **Seller dashboard** under **My activity > Selling** filters listings by availability, reservation and handover. **Needs reply** counts books with at least one unexpired pending request. The handover total adds asking prices for completed sales. Practice listings are separate and payments are untracked.
- **Search** combines words in any order across title, author, subject, edition and college. Try a course abbreviation such as DSA for Data Structures and Algorithms.
- **Price guide** runs in the browser. A nearest-neighbour model uses three to five completed sale listings from other accounts with the same normalized title and author. It favours similar edition, condition and college, adjusts asking prices for wear and, where available, new-copy prices, then takes the median. It excludes practice records. With fewer than three comparable listings, the guide uses 70% of new price for Like new, 55% for Good, 40% for Fair or 25% for Well worn. Final payments are unknown. Sellers choose whether to apply the suggestion.
- **Wishlist alerts** live under **Saved > New alert**. Search by title, author or subject and optionally set a college, offer type or maximum price. Up to 12 alerts sync per account. Opening matches marks them seen. Only available listings from other people qualify. Demos and samples are excluded. A dot on Saved indicates unseen matches. An empty search result also offers a shortcut to create an alert.
- **Test an alert** under Saved by selecting **Test alert** on a wishlist rule. Leave the page open. After eight seconds the server includes a private example in your next account check. Look for a new match and a notification within about 30 seconds. The test permits polling for up to 45 seconds in a background tab, subject to browser throttling. Open the match or select **End test** to clear it. The example expires after five minutes, cannot be reserved and never enters the public catalogue.
- **Pickup chat** opens from a real request in **My activity**. Each request has a separate conversation between its requester and the book owner. Pending requests with future slots and accepted pickups allow messages. Other conversations become read-only. Each thread holds up to 30 messages of 240 characters each. Avoid sharing contact details, payment information or pickup codes. Messages are stored as text with the request and remain in storage after withdrawal. They are not end-to-end encrypted.
- **Updates** use the existing 15-second checks while a signed-in tab is visible. An open chat checks for replies without replacing your draft. Other dialogs pause updates. Alerts and chat require the server. There are no background push notifications. Email is sent only if the operator sets a sender and the person turns it on. On AWS, sending messages, wishlist changes and other updates share a limit of 40 actions per account per hour. Opening or refreshing a chat has its own limit of 240, and pickup codes and handovers have their own limit of 40.
- **ISBN lookup** is optional in the Details step. Scan the back photo, use a close-up or type an ISBN. Choose **Look up** to query [Open Library](https://openlibrary.org/dev/docs/api/books) with the ISBN. BookLoop checks the author credit and [Open Library Search](https://openlibrary.org/dev/docs/api/search) for missing names. If metadata is incomplete, it checks [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) for a matching book ISBN. Manual edits are retained. Images stay on the device during scanning. Verify suggestions before publishing.
- **Handover** starts after acceptance. In **Buying**, the buyer opens **Show pickup QR** at the meeting. In **Selling**, the seller selects **Verify pickup** and scans a photo of the QR or enters its code. Confirm only after handing over the book. Each code expires after ten minutes. Generating another replaces it. This does not process payment.
- **Cancellations** are under **My activity**. A buyer can cancel a pending request, and either person can cancel a confirmed pickup, which makes the book available again. To change the time, use **Suggest another time**. Buyers can also request again after a slot expires or a request is declined. The last 15 chat messages carry over.
- **Withdrawing** a listing on AWS requires cancelling any confirmed pickup first. Buyers who requested the book still see its title and **Withdrawn by seller** under **Buying**, without photos.
- **Books back in use** counts completed handovers from visible listings across colleges, including a personal total. Estimated savings add positive differences between the optional seller-reported new-copy price and asking price. Withdrawing a listing removes it from these figures. Demo transactions never count.

</details>

<details>
<summary><b>Try a wishlist alert</b></summary>

On the live site, sign in and open **Saved > New alert**. Enter a subject such as Engineering and select **Create alert**. Choose **Test alert** next to that rule and leave the page open. Within about 30 seconds, look for the new-match count and a notification. Open the match to clear the private example. Your alert stays active and no book is published.

The AWS site runs in Sydney. A fresh local checkout starts with an empty catalogue and two local student profiles. The optional engineering catalogue, seller configuration and standalone offline preview are excluded from this repository.

</details>

<details>
<summary><b>Optional engineering demo shelf</b></summary>

The source checkout omits sample inventory. To enable the optional shelf, place a reviewed `web/catalog.json` in the project before starting the server or building the package. Omit it to disable the shelf. The file is public when enabled. Keep private information out of it.

Use a JSON array of records with a unique `id` (the prefix `demo-` followed by 12 lowercase hexadecimal digits), `title`, `author`, `branch`, simulated integer `price` in rupees, `credits`, textbook `source` and `cover`. Links must point to the Open Textbook Library. The browser loads covers from open.umn.edu without sending BookLoop credentials.

Choose **Demo books only** or **Real listings only** from the listing filter. Demo books have a **DEMO** badge and use **Demo campus**. Search by title, author or engineering field. On AWS, sign in to practice a pickup. By default practice stays on the page until cleared, reloaded or signed out.

For a shared AWS demo, place the ID of an existing listing owned by the designated demo seller in `.local/demo-anchor.txt` before packaging. Keep this deployment setting outside source control. The server looks up the original owner and never accepts a seller ID from a buyer. With this setting enabled, use separate accounts for the two roles.

1. As the buyer, select **Try demo pickup**, choose a future slot and select **Send demo request**.
2. As the seller, open **My activity → Selling → Refresh**. Select **Accept demo request** and confirm.
3. As the buyer, refresh **My activity → Buying** to see **DEMO · Pickup confirmed**.

The shared demo stores proposed slots in private DynamoDB records separate from genuine listings. Each buyer sees their own requests. The designated seller sees all demo requests. No physical inventory is reserved. Each title supports up to 20 active requests, one per buyer. Expired requests are pruned when a new request is stored for that title.

</details>

## Privacy and limits

Sellers approve public sharing before publishing on AWS. Anyone can save visible photos. Keep faces, contact details and private notes out of frame. Withdrawal hides a listing and its photos from new requests. Deleting an account removes its stored listings, photos and messages. Copies that other people downloaded may remain.

Email verification, including the college email badge, does not prove current enrolment. Photo warnings can miss defects. The catalog uses scans and is designed for a small rollout. Broader use would require an active moderation team, a data retention schedule and paginated search.

Automated tests are kept outside this repository.

Built with coding assistance from OpenAI Codex and Claude Code. See [credits and licences](CREDITS.md).
