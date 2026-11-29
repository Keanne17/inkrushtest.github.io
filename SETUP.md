# InkRush website: setup guide

What's in this folder:

| File | What it is |
|---|---|
| `index.html` | Your website (shop page, size chart, order page). This goes on Netlify or GitHub. |
| `Code.gs` | The order receiver. It goes into a Google Sheet. It saves each order as a row and emails you. |
| `SETUP.md` | This guide. |

Setup takes about 15 minutes. You need a Google (Gmail) account.

---

## Part 1: Make the orders spreadsheet

1. Go to **sheets.google.com** and create a **Blank spreadsheet**. Name it, for example, `InkRush Orders`.
2. In the menu, click **Extensions → Apps Script**. A code editor opens in a new tab.
3. Delete everything in the editor. Open `Code.gs` from this folder with Notepad, copy all of it and paste it into the editor.
4. At the top, in the **SETTINGS** section, change these if you want:
   - `OWNER_EMAILS`: the email that gets new orders, e.g. `"myshop@gmail.com"`. For two people: `"me@gmail.com, partner@gmail.com"`. If you leave it as `""`, emails go to the Gmail you're using now.
   - `SHOP_NAME`: your shop name.
   - `ATTACH_SPREADSHEET`: `true` attaches the full spreadsheet (Excel file) to every order email. `false` sends only the order details and a link.
   - `SEND_CUSTOMER_COPY`: `true` emails the customer a confirmation if they typed their email address.
5. Click the **Save** icon (💾).

## Part 2: Give permission (one time)

1. In the toolbar, use the function dropdown to choose **`authorize`**, then click **Run**.
2. A window asks for permission. Click **Review permissions** and choose your Google account.
3. Google shows **"Google hasn't verified this app."** This is normal, because you made the app yourself. Click **Advanced → Go to (your project name) (unsafe)**, then **Allow**.
4. Optional test: choose **`sendTestOrder`** and click **Run**. A test row appears in your sheet's **Orders** tab, and you get an email. You can delete that row afterwards.

## Part 3: Turn it into a web link

1. At the top right, click **Deploy → New deployment**.
2. Click the gear icon ⚙ next to "Select type" and choose **Web app**.
3. Set:
   - **Execute as:** *Me*
   - **Who has access:** *Anyone*. This is needed so customers can send orders. They can only add orders. They can't see your sheet.
4. Click **Deploy** and copy the **Web app URL**. It looks like `https://script.google.com/macros/s/AKfy..../exec`.

## Part 4: Connect the website

1. Open `index.html` with Notepad (Windows) or TextEdit (Mac).
2. Press **Ctrl+F** (or **Cmd+F**) and search for `PASTE_YOUR_WEB_APP_URL_HERE`.
3. Replace that text with your Web app URL and keep the quotes:
   ```js
   const ORDER_ENDPOINT="https://script.google.com/macros/s/AKfy..../exec";
   ```
4. On the next lines, change `SHOP_PHONE`, `SHOP_NAME` and `SHOP_FACEBOOK` to your real details. They're printed on the customer's PDF copy.
5. Save the file.

## Part 5: Put the website online (choose one)

### Option A: Netlify (easiest)
1. Go to **app.netlify.com/drop** and sign up for free.
2. Drag the **folder** that contains `index.html` onto the page.
3. You get a link like `https://something.netlify.app`. You can rename it under **Site settings → Change site name**.

### Option B: GitHub Pages
1. Sign in at **github.com** and click **New repository**. Name it, for example, `inkrush`, set it to **Public**, and create it.
2. Click **uploading an existing file**, drag in `index.html`, then click **Commit changes**.
3. Go to **Settings → Pages**. Under "Branch," choose **main** and **/(root)**, then click **Save**.
4. After about a minute, your site is live at `https://YOUR-USERNAME.github.io/inkrush/`.

You only need to upload `index.html`. `Code.gs` and `SETUP.md` don't have to go online.

## Part 6: Test it

1. Open your live site, click **Order now**, fill in your name and mobile number, and click **Place order**.
2. You should see **"Order received"**, and a **PDF copy of the order downloads** on your device. Customers get the same PDF. On iPhone it opens in a viewer where they can tap Share → Save to Files. A new row appears in your spreadsheet, and the order email arrives in a few seconds. Check Spam the first time and mark it "Not spam."

---

## Design images customers upload

- On the order page, customers can upload up to **3 images** (logo, sketch or sample photo). The site shrinks them automatically so orders send quickly.
- Each image is saved to a Google Drive folder called **InkRush Order Designs**. It's created the first time someone uploads an image, and each file is named after its order, e.g. `IR-261130-A7KD-design-1.jpg`.
- In your spreadsheet, the **Design images (links)** column opens the full-size files, and **Design preview** shows a small picture of the first image.
- Your order email shows the images and has them attached. The customer's PDF copy and confirmation email include them too.
- The images are set to "anyone with the link can view" so the preview can show in the sheet. Only people you give a link to can see them.

**Already set up the earlier version?** Paste the new `Code.gs` into Apps Script, click Save, run `authorize` once more, then go to **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. Your web app link stays the same. Then upload the new `index.html` and paste your link into it again.

## Managing orders

- Each order arrives with **Status = New** and **Payment = Unpaid**. Click those cells in the spreadsheet and pick from the dropdown to update them, e.g. *Printing*, *50% paid*.
- The Google Sheets app on your phone works for this too.
- Emails show the customer's name, mobile number, product, every piece (name, number, size and quantity), and the estimated total and downpayment.

## If something isn't working

| Problem | Fix |
|---|---|
| Customer sees **"Almost done… couldn't send your order"** | The URL in `index.html` is missing or wrong. It must start with `https://script.google.com/` and end with `/exec`. Upload the file again after fixing it. |
| No email arrives | Check Spam. In Apps Script, open **Executions** on the left to see errors. Run `authorize` again. |
| You changed `Code.gs` after deploying | Go to **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. The URL stays the same. |
| Email limit | Free Gmail accounts can send about 100 emails a day through scripts. That's plenty for most shops. |

The price customers see is an **estimate**. You confirm the final price after they approve the layout.
