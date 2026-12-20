# BookLoop · Winter Book Swap

**AWS Winter Hacks** · A campus marketplace for used textbooks

[Open BookLoop on AWS](https://1ivlqtpu90.execute-api.ap-southeast-2.amazonaws.com/) | [Run locally](#try-both-sides-locally) | [Credits](CREDITS.md)

BookLoop helps students sell, swap or donate textbooks on campus. Four photos show the actual copy, including notes or damage. Students arrange a daytime meeting in a private pickup chat, inspect the book and confirm the handover with a QR code. Any payment happens in person.

## Added features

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

### Settings the operator must make on AWS

- **Moderators:** add a trusted account to the `moderators` group in the Cognito user pool, then sign in again.
- **Email:** verify a sender in Amazon SES, request production access and deploy with the `MailFrom` parameter. With no sender, the email option stays hidden.
- These features need the updated `template.yaml`, which adds permission to delete records and, only with a sender, to send email.

## Try a wishlist alert

On the live site, sign in and open **Saved > New alert**. Enter a subject such as Engineering and select **Create alert**. Choose **Test alert** next to that rule and leave the page open. Within about 30 seconds, look for the new-match count and a notification. Open the match to clear the private example. Your alert stays active and no book is published.

The AWS site runs in Sydney. A fresh local checkout starts with an empty catalogue and two local student profiles. The optional engineering catalogue, seller configuration and standalone offline preview are excluded from this repository.

## Features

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
- **Updates** use the existing 15-second checks while a signed-in tab is visible. An open chat checks for replies without replacing your draft. Other dialogs pause updates. Alerts and chat require the server. No background push or email is sent. On AWS, sending messages, wishlist changes and other updates share a limit of 40 actions per account per hour. Opening or refreshing a chat has its own limit of 240, and pickup codes and handovers have their own limit of 40.
- **ISBN lookup** is optional in the Details step. Scan the back photo, use a close-up or type an ISBN. Choose **Look up** to query [Open Library](https://openlibrary.org/dev/docs/api/books) with the ISBN. BookLoop checks the author credit and [Open Library Search](https://openlibrary.org/dev/docs/api/search) for missing names. If metadata is incomplete, it checks [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) for a matching book ISBN. Manual edits are retained. Images stay on the device during scanning. Verify suggestions before publishing.
- **Handover** starts after acceptance. In **Buying**, the buyer opens **Show pickup QR** at the meeting. In **Selling**, the seller selects **Verify pickup** and scans a photo of the QR or enters its code. Confirm only after handing over the book. Each code expires after ten minutes. Generating another replaces it. This does not process payment.
- **Cancellations** are under **My activity**. A buyer can cancel a pending request, and either person can cancel a confirmed pickup, which makes the book available again. To reschedule, cancel and send a new request. Buyers can also request again after a slot expires or a request is declined. The last 15 chat messages carry over.
- **Withdrawing** a listing on AWS requires cancelling any confirmed pickup first. Buyers who requested the book still see its title and **Withdrawn by seller** under **Buying**, without photos.
- **Books back in use** counts completed handovers from visible listings across colleges, including a personal total. Estimated savings add positive differences between the optional seller-reported new-copy price and asking price. Withdrawing a listing removes it from these figures. Demo transactions never count.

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
| [DynamoDB and S3](server/storage.py) | DynamoDB stores listings, requests, messages, ratings and account wishlist alerts. Conditional writes prevent conflicting reservations. Lambda checks listing visibility before serving photos from a private S3 bucket. |

[AWS SAM template](template.yaml) · [Build inputs](Makefile) · [Credits](CREDITS.md)

For a local package build on Linux or WSL with Python 3.12, GNU Make and SAM CLI, run `sam build --no-cached`. The browser and content security policy target Sydney (`ap-southeast-2`). Generated packages stay outside version control.

## Privacy and limits

Sellers approve public sharing before publishing on AWS. Anyone can save visible photos. Keep faces, contact details and private notes out of frame. Withdrawal hides a listing and its photos from new requests. Deleting an account removes its stored listings, photos and messages. Copies that other people downloaded may remain.

Email verification, including the college email badge, does not prove current enrolment. Photo warnings can miss defects. The catalog uses scans and is designed for a small rollout. Broader use would require an active moderation team, a data retention schedule and paginated search.
