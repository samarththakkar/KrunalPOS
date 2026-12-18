# Krunal Sales Agency

A single-shop billing app for testing at the counter. The owner can switch between English and Gujarati. Cashiers see a Gujarati-only workspace after sign-in.

## Open on this Mac

1. Double-click **Start Krunal POS.command**. It starts the server and opens [the local counter](http://127.0.0.1:4387). Leave its Terminal window open. To stop, press Control-C. If the server is already running, just open the link.
2. On the Mac, create your owner account. There is no preset password. Use 2–40 English letters, digits or the characters . _ - for the username. Save your password in a password manager.
3. For a trial, select **Include 12 sample products**. Prices, codes and weights are examples. For a clean catalogue, leave this off. Trial sales remain in this database. Use a separate database before live use.
4. Open **Team → Add cashier**, choose a unique username and password, and sign out. Sign in as the cashier to test Gujarati billing. For concurrent owner and cashier sessions use separate devices, browser profiles or a private window.
5. **Products** lets the owner edit or deactivate an item, change rates in bulk and see history. Bag weight is recorded in kg. The loose rate is independent of the bag price.
6. Open **Printer**. Start with **System print / PDF** and **Print test receipt**. See [Printer setup and acceptance tests](PRINTER.md).

On a fresh system, install Node.js 22.14 or newer, then run `npm ci`, `npm run build` and `npm start` in this directory. The included Mac launcher installs missing dependencies if needed. For the first run, keep the default local-only address. The original planning folder in Downloads is untouched.

## At the counter

- Search in English or Gujarati, or type a product code. Quick picks use the first four active product codes. Choose થેલી or કિલો, edit quantity and rate, then add. Selecting a line already in the bill edits its quantity. The original rate and cashier are retained.
- Choose ચુકવણી કરો, then રોકડ, ઓનલાઇન or મિશ્ર. Mixed payment calculates the remainder. Cash needs no name. Type an online payer name in English and leave the field to convert it to Gujarati. Check spelling in that same field before saving. The local phonetic converter uses a small name dictionary and rules. Uncommon spellings may need manual Gujarati edits. Only the final Gujarati name is recorded.
- Use બિલ સાચવો once. The server checks current prices and payment amounts. Changed products need review. After a lost save response use ફરી પ્રયાસ કરો on the same device and login. Do not clear browser data or recreate the bill elsewhere. A pending request with payer details is temporarily stored locally to support retry. Unsaved carts are in memory.
- Print from the saved receipt. Cashiers can reopen only their own latest bill. Owners can open any bill from Reports. Reprints keep the original number, rates and payments.
- Reports use India time. Search by bill, cashier, item, code or Gujarati payer name. The online tab shows just the online portion. Overrides show the two unit rates. Exports cover all sales in the selected date range regardless of search text. CSV contains sales headers. XLSX separates sales, items and payments. If the phone lacks file sharing, use a browser to download.
- The app records online payments manually. Confirm actual receipts in your bank or UPI app.

## Connect phones

The default link opens only on this Mac. A phone needs a reachable HTTPS shop address. A shared server must stay online. The cashier does not need a computer at the billing counter when that server is elsewhere.

1. Complete owner setup locally. Copy `.env.example` to `.env` and keep credentials and TLS keys private. For a local network listener, configure HOST with the server's LAN address, TLS_CERT and TLS_KEY with a certificate chain and key trusted by both phones for the chosen hostname. Restrict access to trusted devices. Alternatively, keep the listener on loopback behind an authenticated network boundary and HTTPS reverse proxy with SECURE_COOKIE=true. Preserve the original Host header. Do not expose port 9100 publicly.
2. Restart the server. Open the matching HTTPS address in each phone browser and add it to the home screen. System printing and the shop server printer can be tested this way. No web Bluetooth is needed. The app requires an active connection for sales.
3. For native apps, set VITE_API_ORIGIN to the same HTTPS origin without a path, then run `npm run native`. This builds the web UI and syncs the included Capacitor projects. It does not compile or sign mobile packages. Open Android in Android Studio with SDK 35 and JDK 21, or open ios/App/App.xcodeproj in full Xcode, select the appropriate signing team, and run on a device. Use current devices with modern WebView and WebKit. Native sessions use an in-memory bearer token. Browser sessions use an HTTP-only cookie. Sessions expire after 12 hours.

## Data and limits

- The React and TypeScript app uses a Node/Express API with parameterized SQL. PGlite stores local PostgreSQL data in **data/**. Only one process may open it. Stop the server before copying that entire folder to a protected backup. Restore into a separate DATA_DIR first and compare sales counts and totals. For hosted use, set DATABASE_URL for a separate managed PostgreSQL database and configure backups. Switching databases does not transfer records. One deployment and database serve one shop.
- Do not share this working folder once it contains business data. Never put secrets in frontend VITE_ settings. Only the API origin is public.
- Rates use paise, whole bags and up to three decimals of kg. The trial calculation rounds each item to the nearest paise with half up. Confirm rounding with your accountant. Bill numbers are internal serial references starting at 1 and can have gaps. Receipts are marked as sales records. GST handling, regulated invoice numbering, cancellation policies and a verified Miracle import need the accountant's instructions and a sample import file. No automated tax or import claim is made.
- No offline sales, customer credit, supplier purchases, profit calculations or inventory balances. Confirm the permitted reprint scope, price limits and whether multiple online payers are needed before going live. This version supports one named online portion per bill and any positive cashier rate within data limits.
- No production deployment, restore certification or physical printer test has been performed. Before a live rollout, complete hardware acceptance, review access controls and account recovery, test backups and get shop approval.

## Development checks

Run `npm test` for database, API, money and printer tests. With Playwright Chromium and WebKit installed, run `npm run build`, `npm run e2e` and `npm run e2e -- --browser webkit`. Browser tests start a separate in-memory store on loopback port 4497. The previews directory contains test output with illustrative records. The native wrapper source is in android/ and ios/.
