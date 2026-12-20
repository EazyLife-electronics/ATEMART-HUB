# ÀTẸMART HUB

Wholesale groceries and household goods in Ibadan. Free-tier stack: GitHub Pages (hosting), Firestore (products and orders), Firebase Auth (Google and email sign-in).

## Files

| File | Purpose |
|---|---|
| `index.html` | Storefront: products, price breaks, cart, checkout, order tracking, optional customer account |
| `admin.html` | Admin: products, orders, order status |
| `auth.js` | Shared sign-in dialog (Google and email), Firebase and App Check setup |
| `firebase-config.js` | Your Firebase keys, WhatsApp number, App Check key |
| `firestore.rules` | Database security rules (paste into Firebase console) |
| `logo.svg`, `manifest.webmanifest`, `robots.txt` | Branding, installable app info, search rules |
| `.github/workflows/pages.yml` | Deploys `main` as the live site and `staging` as a preview at `/staging/` |

## One-time setup

1. Create the repo on GitHub and upload these files to the `main` branch.
2. **Settings → Pages → Source: GitHub Actions.**
3. **Settings → Environments → github-pages → Deployment branches:** add `staging` as well as `main`.
4. Create a branch named `staging` from `main`.
5. Firebase console: create a project, add a Web app, create a Firestore database, enable Google and Email/Password under Authentication, add your Pages domain under Authorized domains.
6. Fill in `firebase-config.js`, then paste `firestore.rules` into Firestore → Rules → Publish.
7. Sign in on `admin.html`, copy the account ID it shows, and create `adminAccess/<that ID>` in Firestore with text fields `role` = `admin` and `status` = `approved`.
8. Add your first products in the admin page.

## How updates go live

```
feature/short-name  →  staging  →  main
   (your work)        (preview)    (live)
```

- `main` is the live site. Never edit it directly except for urgent fixes.
- `staging` is the test copy at `your-site/staging/`. Merge here first and check it on your phone.
- Each improvement gets its own branch from `staging`, for example `feature/product-details`. Open a pull request into `staging`, check the preview, then open a pull request from `staging` into `main`.
- Urgent fix on the live site: branch from `main`, fix, pull request into `main`, then merge `main` back into `staging`.
- Everything works from the GitHub website. Use the branch menu to switch or create branches, edit files, and "Contribute → Open pull request".
- Each time you merge into `main`, tag a release (for example `v1.1.0`) so you can find a known good version.
- **Rolling back:** open the merged pull request on `main` and press **Revert**. That creates a new pull request that undoes it.

Optional: create a second free Firebase project for testing and put its keys in `stagingConfig` inside `firebase-config.js`. Then test orders on `/staging/` never touch your real orders.

## What this setup cannot do (no paid backend)

- Prices are checked in the browser. You confirm every order on WhatsApp before taking payment, which covers this for now.
- No automatic payment confirmation, no automatic emails or SMS.
- Product pages are drawn in the browser, so Google sees your pages less well than a server-rendered shop.

## Suggested roadmap, one branch each

1. `feature/product-details`: product page with description and photos
2. `feature/delivery-fees`: delivery zones and minimum order
3. `feature/payment-details`: bank transfer details and payment status on orders
4. `feature/stock-counts`: stock numbers that drop as orders are confirmed
5. `feature/paystack`: card payments. This needs Firebase Cloud Functions, which require the pay-as-you-go plan (the free monthly allowance is usually enough for a small shop)

## Staff (salesmen and delivery)

- Staff open `staff.html`, sign in, and ask for access. They are stored in `staff/{uid}` with status `pending`.
- An admin approves them in **admin.html → Staff** and chooses the role (`salesman` or `delivery`). Suspending removes access at once.
- Salesmen add and edit their own customers (`clients/{phone}`). The phone number is the document ID, so a number can only be registered once. Salesmen cannot change the phone, verification status or owner, and cannot delete.
- Admins verify, block, reassign and edit customers in **admin.html → Customers**, and can see possible duplicates.
- After changing `firestore.rules`, paste them into Firestore → Rules → Publish **before** using the new pages.
