# Booth Sales: setup guide

A tap-to-sell tracker for Mom's craft booth. It runs entirely on her iPhone and works with no signal. It does not use Claude, has no accounts, and sends no data anywhere. GitHub only serves the blank app the first time she installs it.

## 1. Fill in her items (5 minutes)

Open `config.js` in any text editor (or edit it on GitHub after uploading).

- Set each `price` (3 means $3.00).
- Check the `have` counts. Her note said 615 pens, but the counts add up to 611.
- Add lines for keychains, wristlets, car charms and badge reels when you have counts.
- Change `setupPin` from `1234` to a 4-digit PIN she'll remember.

Anything you miss can be fixed later in the app's Setup screen, so it doesn't have to be perfect.

## 2. Put it on GitHub Pages (10 minutes)

1. On github.com, click **+** (top right), then **New repository**. Name it something like `booth`. Leave it **Public** (free GitHub Pages needs a public repo; only the blank app is public, never her sales). Click **Create repository**.
2. Click **uploading an existing file**, drag in all 10 files from this folder, then click **Commit changes**.
3. Go to **Settings**, then **Pages** in the left menu. Under **Branch**, pick `main` and `/ (root)`, then click **Save**.
4. Wait 1 to 2 minutes and refresh. GitHub shows your link, which looks like `https://YOURNAME.github.io/booth/`.

## 3. Test it yourself first

On your own iPhone, open the link in Safari. You should see the "put this on your home screen" steps. Follow them, then:

- [ ] Open the new **Booth Sales** icon while on Wi-Fi. The top right should say **✓ Works offline**.
- [ ] Tap **Setup** and enter the PIN. Change a price, use **Made 10 more**, and save.
- [ ] Tap a tile. The total goes up, the count goes down, and a **Sold** bar with **Undo** appears. Tap **Undo**.
- [ ] Turn on **Airplane Mode**, swipe the app closed, and reopen it. Your numbers should still be there.
- [ ] Open **Today's totals**, tap **Send backup**, and text it to yourself.
- [ ] When done, press and hold the icon and choose **Delete Bookmark** (or Remove App). That deletes your test data, so hers starts clean.

## 4. Send Mom the link

Text her something like this:

> Hi Mom! Here's your sales app: https://YOURNAME.github.io/booth/
> Open it on Wi-Fi. It'll show you 5 easy steps to put it on your home screen. After that, open it from the icon and it works anywhere, even with no signal. Tap a square each time you sell one. Your Setup PIN is ____.

If the link opens inside Messages instead of Safari, she can tap the compass button to switch to Safari. The app's instructions say this too.

## How she uses it

The main screen has where she's selling, the tiles, and four buttons along the bottom: **+ New event**, **Totals**, **Past events** and **Setup**.

- **Start an event:** tap **+ New event**, type the place (like "Christmas Bazaar"), tap **Start selling here**. The old event is saved under Past events. If she forgets, the first sale of the day starts one named by the date, and she can rename it in Totals. For a 2-day market, tap **+ New event** and pick it under **Or keep going at an earlier event**.
- **End an event:** tap **End event** at the top (tap it twice, so it can't happen by accident). "Selling at" goes back to "No event yet", and the event stays saved under Past events. There's also an **End this event** button on the Totals screen.
- **Past events:** every event with its date, items sold and total. Tap one to see its full details.
- **Sell:** tap the item's square. That's it.
- **Mistake or return:** tap **Undo** on the bar that pops up. Later: **Totals**, then **Remove** next to the sale.
- **Totals:** shows this event's total, a by-category table (switch between this event and all time), what sold, and every sale. A fold-out section has the event name, cash box check, booth fee and profit, and notes.
- **Prices, counts, names:** **Setup**, then the PIN. Every item has its price and count on one screen with **−**, **+** and **+10** buttons, and changes save by themselves. **Rename / delete** changes the name. **Same price for all ___** sets a whole category at once.
- **Backup:** **Totals**, then **Send backup to Joseph**. It sends three files: the backup for restoring, plus two spreadsheet files (every sale, and current inventory). The app reminds her if a week goes by without one.

**Hidden until you want them** (Setup, then **Extra options**): Cash / Card / Venmo buttons, a Deal button for things like 3 for $10, sales tax set-aside, and changing the PIN.

## Opening the spreadsheets

When a backup comes in, open the `booth-sales-....csv` file. In Google Sheets: **File**, **Import**, **Upload**, then choose **Replace current sheet** to keep one always-current sheet. Numbers and Excel open the file directly. `booth-inventory-....csv` works the same way for stock.

**Sales tax:** Setup has an optional sales tax %. It only shows how much of her sales to set aside; it doesn't change prices. Check with the Texas Comptroller on whether and how she needs to collect it.

## Good to know

- **Her data lives only on her phone.** Deleting the home screen icon deletes her sales. Backups are the safety net.
- **Restoring a backup:** save the backup file to Files, then **Setup**, then **Restore from a backup file**.
- **Changing the app later:** edit the files on GitHub and change `booth-v1` to `booth-v2` (and so on) in `sw.js`. Her phone picks up the new version the next time she opens it with signal. Editing `config.js` after she's installed it does not change her items.
- **Security:** the app loads nothing from other websites (it's locked down so it can't), asks for no permissions, and has no login. The one thing worth protecting is your GitHub account, since whoever controls it controls the app's code. Turn on two-factor authentication if it isn't already.
