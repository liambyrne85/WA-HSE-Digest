# People Development on SharePoint: setup pack

Prepared for the BCS site (byrnecontracting.sharepoint.com/sites/BCS). The app side is ready to go live. The SharePoint steps below have to be done by hand in SharePoint.

## How the two fit together

- **SharePoint (Leadership page)** is the front door. It holds The BCS Pathway, Development opportunities, the two procedures and the **Training requests** list.
- **The app** is where leadership courses are done and tracked: assigning, enrolling, sending proof of completion and supervisor sign-off.
- **Training requests stay in SharePoint**, and the supervisor fills them in, not the worker. In the app:
  - Workers see "Need a licence, VOC or ticket? Talk to your supervisor."
  - Supervisors and managers see a **Request training** button. It opens the SharePoint form. The Director of Corporate Services approves it, as now.
- The app's tier names now match The BCS Pathway: Leading Hand, Site Supervisor, Superintendent.

## Before you start (one time)

1. **Allow the app in iframes.** If this is already done for the Safety tool, skip it. Otherwise, go to Site settings for **BCS**, then **HTML Field Security**, and add `liambyrne85.github.io`.

## 1. My development on the Leadership page

Edit **Leadership.aspx**.

1. Add a new one-column section under "The BCS Pathway". Use the heading image style the page already has, or a Text web part titled **My development**.
2. Add an **Embed** web part and paste:

```html
<iframe src="https://liambyrne85.github.io/WA-HSE-Digest/fieldops/development-tool" title="BCS My development: courses and pathway" width="100%" height="1600" style="border:0"></iframe>
```

What people see there:

- **My Development:** their pathway, progress, courses and proof of completion.
- **Browse courses.**
- The **Grow with BCS** links.

Links to SharePoint pages open in the whole window, not inside the frame. Supervisors can open the full app from the menu for My Team sign-offs.

## 2. Quick links on the Leadership page

Add two items to the existing Quick links (Button layout) on Leadership.aspx:

| Title | Link | Icon |
|---|---|---|
| My development | `https://liambyrne85.github.io/WA-HSE-Digest/fieldops/development` | Education |
| Browse courses | `https://liambyrne85.github.io/WA-HSE-Digest/fieldops/development/browse` | Library |

These open the full app in a new tab, which suits supervisors who sign off courses.

## 3. Leadership menu (Edit navigation)

Under **Leadership > Grow with BCS**, add:

- **My development**, linked to `https://byrnecontracting.sharepoint.com/sites/BCS/SitePages/Leadership.aspx`. This lands on the page with the embed from step 1.

Point "Request training" at the list form for supervisors. Optional: if crews should only see their own requests under "My training requests", use a list view filtered to **Requested for = [Me]**. This needs "Requested for" to be a Person column.

## 4. Optional: only supervisors add requests

To stop workers adding requests themselves, change the **Training requests** list permissions:

1. List settings, then Permissions for this list, then Stop inheriting.
2. Give **Members** Read access.
3. Give a **Supervisors** group (or the people concerned) Contribute access.

Supervisors and the Director of Corporate Services can then add and update requests, and everyone else can only read.

## Known limits

- Sign-in inside the SharePoint frame is the same as for the Safety tool. On iPhone, the SharePoint app can block it. If someone has to sign in every time, open the Leadership page in Safari or Chrome.
- The app does not read or write the Training requests list. A request does not show in the app, and an approved request does not add a ticket or course. Approved licences are recorded in the app under Tickets & licences as now.

## Putting the app on a phone

Scan `docs/app-qr-code.png` (it opens https://liambyrne85.github.io/WA-HSE-Digest/fieldops/), then:

- **iPhone:** in Safari, tap Share, then Add to Home Screen.
- **Android:** in Chrome, tap the ⋮ menu, then Install app.
