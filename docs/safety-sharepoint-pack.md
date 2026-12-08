# Safety tools on SharePoint: setup pack

Prepared for the BCS site (byrnecontracting.sharepoint.com/sites/BCS). **Nothing here is published yet.** Do these steps only after the go-ahead.

## Before you start (one time, SharePoint admin)

1. Apply the two database changes (safety references and links, then the new form versions). The app must not go live before this.
2. SharePoint admin centre: Site settings for **BCS** > **HTML Field Security**. Add `liambyrne85.github.io` to the list of domains allowed in iframes. Without it, SharePoint says embedding from that site is not allowed.

## 1. Safety tool on the Safety page

Edit **Safety.aspx**, add an **Embed** web part above the Forms quick links, and paste:

```html
<iframe src="https://liambyrne85.github.io/WA-HSE-Digest/fieldops/safety-tool" title="BCS Safety: Take 5, report a hazard, report an incident" width="100%" height="1500" style="border:0"></iframe>
```

- Full-width section, one column. Workers stay inside SharePoint the whole time.
- Height 1500 fits the home screen and a whole form on a phone; the page inside scrolls if needed.

## 2. "Safety" link in Health, Safety and Wellbeing

On **Health-and-Wellbeing.aspx** (and the Safety page Forms quick links), add a Quick Links item:

- Title: **Safety: Take 5, hazard, incident**
- Link: `https://byrnecontracting.sharepoint.com/sites/BCS/SitePages/Safety.aspx`
- Description: Take 5 before every task. Report hazards and incidents from your phone.
- Icon: the BCS-CR tile set already in SiteAssets, or the built-in "Shield" icon.

Linking to the SharePoint Safety page (not straight to the app) keeps people inside SharePoint.

## 3. Keep the existing forms

Leave the BCS-HS-FRM-002 (Take 5 Card) and BCS-HS-FRM-005 (Hazard and Incident Report) quick links in place until the crews are used to the new tool. They are the paper or backup option. Nothing is deleted or renamed.

## What to tell crews

- Sign in with your **password** inside SharePoint. An emailed sign-in link opens a separate browser tab.
- Enter your shift details once at the start of the day.
- No coverage? Submit anyway. It stays on your phone and sends by itself; the reference number comes when it sends.

## Known limits

- iPhone (Safari) and the SharePoint mobile app can block sign-in storage inside an embedded page. If a worker gets asked to sign in every time, they should open the Safety page in Safari or Chrome instead of the SharePoint app, or use the full app link from the Safety menu.
- Offline only works once the page has loaded with coverage at least once on that phone.
- A record saved offline is numbered on the day it sends, not the day it was filled in. The date and time inside the record are the ones the worker entered.
