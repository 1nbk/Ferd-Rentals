# Build the Ferds Rentals website

> This is the owner's full prompt with their agreed changes applied. The changes are listed under "Agreed changes" at the end. Reread this file at the start of every phase and every new session.

Build a mobile-first car rental website for one business that rents out its own cars. Customers request a booking online, staff call them to confirm it, then they sign documents and pay in person when they collect the car. No money is taken on the site.

## Business details

- Business name: Ferds Rentals
- Country and time zone: Ghana, Africa/Accra
- Currency: Ghana cedi (GHS), shown as GH₵
- Phone numbers: accept Ghana numbers typed as 0XX XXX XXXX or +233, and save them in +233 format. Accept other countries' numbers in international format.
- Pickup place: no fixed list. Staff agree it with the customer on the contact call
- Phone and WhatsApp number: to come later. Make it a superadmin setting, and hide the call and WhatsApp buttons on customer pages while it is empty
- Email address of the first superadmin: to come later. The setup script reads it from an environment variable, so I can add it myself. Never write it in the code

### Our cars

These are the first cars. Prices are per day. More cars will follow. I will send the details marked TO CONFIRM later. Until then, use values and photos clearly marked as samples, and never present invented details as real.

| Make and model | Year | Type | Automatic or manual | Seats | Daily price (GH₵) | How many |
|---|---|---|---|---|---|---|
| Ford F-150 | TO CONFIRM | TO CONFIRM | TO CONFIRM | TO CONFIRM | 2,500 | TO CONFIRM |
| Mercedes-Benz C300 | TO CONFIRM | TO CONFIRM | TO CONFIRM | TO CONFIRM | 2,000 | TO CONFIRM |
| Hyundai Elantra | TO CONFIRM | TO CONFIRM | TO CONFIRM | TO CONFIRM | 1,000 | TO CONFIRM |
| Toyota Corolla | TO CONFIRM | TO CONFIRM | TO CONFIRM | TO CONFIRM | 1,000 | TO CONFIRM |

Create one car record for each real car, so "How many: 3" means three records. Staff add the number plate in the admin area, and customers never see it.

Don't wait for the details marked "to come later" or TO CONFIRM. Build without them, and list what is still missing at the end of each phase. For testing, use a made-up superadmin account on the online development project only.

## How to work

1. Read this whole prompt, then show me a short plan and any questions. Wait for my go-ahead.
2. Build one phase at a time, in the order at the end. After each phase, run the checks, tell me how to try it on my phone, and stop until I say continue.
3. Follow the rules here exactly. If two rules conflict or something is missing, ask me instead of guessing.
4. Check the current official docs for Next.js and Supabase before you use their APIs, because both change often.
5. Keep the rules in this prompt in `project-rules.md`, and reread that file at the start of every phase and every new session. Do not create a `CLAUDE.md` or `AGENTS.md` file. If a setup tool creates one, remove it.
6. No Git. Do not run any git or GitHub command, create a repository, commit or push. If a setup tool creates a `.git` folder in this project, remove that folder.

## Tech stack

- Next.js 16 (16.5.2 or a later patched release) with React, the App Router and TypeScript in strict mode
- Tailwind CSS
- Supabase for the Postgres database, sign-in and file storage, with every database change saved as a migration file
- Run the website on this computer only for now. Do not deploy. Keep it ready for Vercel later.
- Use the owner's free online Supabase project for development, not local Supabase. Do not run anything that needs Docker.
- Keep every database change as a migration file and apply it to the online project.

### Online development project

- It is for development only. Use sample data and made-up test accounts.
- Run the database tests against it, including the two-people-at-once test, and clean up the test data afterwards.
- Before deleting or resetting anything in the database, ask the owner. Cleaning up test data that the tests themselves created is already agreed.
- Keys and passwords live in `.env.local`, which the owner fills in. Never ask the owner to paste a password or secret key into the chat, never print one, and never send one to the browser.

## Out of scope

Do not build online payments, deposits, a driver or chauffeur option, a list of pickup branches, listings from other car owners, a native app, reviews, discount codes or live car tracking. Automatic WhatsApp messages are also out for now, but keep the messaging code easy to extend so they can be added later.

## User roles

There are three signed-in roles. Visitors who are not signed in can browse cars and check availability.

| Action | Customer | Admin | Superadmin |
|---|---|---|---|
| Browse cars and check availability | Yes | Yes | Yes |
| Make a booking | For themselves | For walk-in and phone customers | For themselves or anyone |
| See bookings | Their own | All | All |
| Cancel a booking | Their own, before pickup time | Any, before handover, with a reason | Any, before handover, with a reason |
| Log contact calls, and confirm or decline bookings | No | Yes | Yes |
| Do handovers and returns | No | Yes | Yes |
| Record payments | No | Yes | Yes |
| Correct or void a recorded payment | No | No | Yes |
| Record or void a refund | No | No | Yes |
| Add cars, edit details and photos, hide cars | No | Yes | Yes |
| Set daily prices | No | No | Yes |
| Block a car's dates for servicing | No | Yes | Yes |
| See customer contact details | Their own | Yes | Yes |
| Block a customer from booking | No | Yes | Yes |
| Archive cars | No | No | Yes |
| Add or remove admins and change roles | No | No | Yes |
| Edit terms and business settings | No | No | Yes |
| See income reports and the activity log | No | No | Yes |

Role rules:

- Everyone who signs up becomes a customer. Nobody can choose or change their own role.
- Create the first superadmin with a one-time setup script, never through the sign-up page.
- Only a superadmin can make someone an admin or superadmin. The last superadmin can't be removed or downgraded.
- A car an admin adds stays hidden until a superadmin sets its price.
- Enforce every permission in the database with Row Level Security and again on the server. Hiding a button is not enough.
- Never send the Supabase secret key to the browser.

## Customer journey

1. **Search:** choose the pickup date and time, and the return date and time. Don't ask for a pickup place. Pickup times are allowed only between 7:00 AM and 8:00 PM Ghana time, with at least 4 hours' notice. The 4-hour notice applies only to online requests. The pickup hours apply to everyone, including bookings and changes made by staff. Planned returns are also only between 7:00 AM and 8:00 PM, for everyone. The pickup hours, return hours and notice period are settings.
2. **Available cars:** show only cars free for that whole period, with photo, name, daily price and total price. Filter by type, automatic or manual, seats and price. Show identical cars once saying how many are available, and let the system assign a car.
3. **Car details:** photos, features, daily price, and the note "No online payment. Pay in full when you receive the car" on every car page.
4. **Sign in or sign up:** ask only when they tap "Book this car", and keep their chosen car and dates. See "Sign-up" below.
5. **Review and accept:** show the car, times and full cost. Say clearly: "You pay nothing now. When you collect the car, you will show your driver's licence, sign the rental documents, and then pay." Also say: "We will call you to check your details and agree a pickup place before we confirm your booking. We will send updates by [their chosen contact method]." They must confirm that they hold a driver's licence that is valid until the return date. They must also tick an unticked box to accept the terms and conditions, which open from a link beside it.
6. **Request sent:** show the booking reference, the status "Waiting for our call", a note that the team will call them to agree the pickup place, the amount to pay at pickup, what to bring, and call and WhatsApp buttons.
7. **My bookings:** show current and past bookings with their status, and let the customer cancel before pickup time. Show the pickup place once the booking is confirmed.

## Sign-up

1. Collect full name, date of birth, email, phone number for calls, WhatsApp number (with a "same as my phone number" option), password, and how they prefer to be contacted: email, SMS or WhatsApp. They can change this choice later in their profile.
2. Refuse anyone under 18, and check this on the server too.
3. Send a 6-digit code to their email. The account becomes usable only after they enter the right code. Until then, they can't sign in or book.
4. Each email address can have only one account. If the address is already registered, don't reveal that on screen.
5. Let them request a new code, with a waiting time between requests and a limit on wrong attempts.
6. Offer a password reset by email.

Use Supabase Auth with email confirmation turned on and the code, not a link, in the email. Supabase stores an unverified user as soon as the form is sent, so create the customer profile only after the code is verified. Supabase's built-in email sender is only for testing with the project's own team, so a separate email service is needed before real customers sign up.

## Contact call and confirmation

1. When a customer sends a request, hold the car, and tell them by their chosen contact method that the team will call.
2. Staff see the request in the admin area with buttons to call, or to open WhatsApp with a ready-written message.
3. Staff log each call: who called, when, whether the customer was reached, and any notes.
4. The call is always made, whatever contact method they chose, because staff use it to check the customer's details. Staff can confirm the booking only after logging a phone or WhatsApp call where the customer was reached. They can decline at any time, with a reason.
5. To confirm, staff fill in a confirmation form. It shows the car, times and price, and needs the pickup place agreed on the call. A landmark, a map link, a different return place and notes are optional. The return place is the pickup place unless staff enter another.
6. If the customer asks for different times on the call, staff can change them in the form. Check the car is still free and work out the price again, using the daily price saved with the booking.
7. A booking can't become Confirmed without a pickup place. If staff change the place or times later, tell the customer and record the change in the activity log.
8. Confirming sends the customer a message with the pickup place, date, time, amount to pay and what to bring.

## Messages to customers

The sign-up code and password reset always go by email. All other messages follow the customer's chosen contact method:

| Choice | What happens |
|---|---|
| Email | Automatic email |
| SMS | Automatic SMS. If it can't be delivered, send an email instead |
| WhatsApp | Automatic email, and a task for staff to send the WhatsApp message with a button that opens the chat with the text already written |

Send a message when a request is received, a booking is confirmed, changed, declined, cancelled or expired, on the day before pickup, before the return time, and when the rental is completed.

- Show staff each customer's chosen contact method on the booking.
- List unsent WhatsApp messages on the Today screen, and let staff mark each one as sent.
- Keep each SMS short, with the booking reference.
- For bookings staff make for someone without an account, ask for their contact method and any details it needs. If they choose SMS, email is optional. If the SMS then fails and there is no email, alert staff.
- Put each service behind one small module, so I can change provider without touching the booking code.
- Queue messages and retry failures. A failed message must never cancel or block a booking. Show failures to staff.
- Never send the same message twice for the same event.
- Until I give you the service keys, run in test mode: save messages where I can read them and send nothing to real people.

## Booking statuses

| Status | Meaning | Can change to |
|---|---|---|
| Pending | Customer sent a request, the car is held, and staff need to call | Confirmed, Declined, Cancelled, Expired |
| Confirmed | Staff reached the customer and accepted it | Active, Cancelled, No-show |
| Active | Documents signed, payment made, customer has the car | Completed |
| Completed | Car returned and checked | None |
| Declined, Cancelled, Expired, No-show | Closed, and the dates are free again | None |

- Refuse any other status change in the database.
- A pending request expires after 24 hours or at pickup time, whichever is sooner. The 24 hours is a setting.
- Staff can mark a no-show only after the pickup time has passed.
- Bookings that staff make start as Confirmed and also need a pickup place. Record the customer's name and phone, even if they have no account. The customer accepts the terms at handover. A booking a superadmin makes for themselves is treated the same way.

## Availability rules

- Each car record is one real car. A car can never have two overlapping reservations, even if two people tap "Book" at the same moment.
- Keep one reservations table that holds both bookings and servicing blocks. Protect it with a Postgres exclusion constraint on car and time range, so the database itself refuses overlaps.
- Pending, confirmed and active bookings hold the car. Closed bookings release it. Completing a booking releases any unused time.
- Add a preparation gap after each rental before the car can go out again. Use 2 hours as the default setting.
- If a car comes back so late that the gap would run into its next booking, keep the next booking, shorten the gap and warn staff.
- Clear expired requests for that car inside the same transaction that creates a new booking, so an old request never blocks a new one.
- If a car is late coming back, flag it as overdue, take no new bookings for it until it is returned, and warn staff if its next booking is affected.
- Staff can extend an active rental only if the car is free for the extra time. Charge the extra days at the saved daily price.
- If someone else takes the car first, show "This car was just booked" and suggest other available cars.
- Store times in UTC and show them in the business's time zone.

## Price rules

- Rental cost is the daily price times the number of 24-hour periods, rounded up, with a minimum of one day. For example, 2 days and 3 hours is charged as 3 days.
- There are no deposits. The full rental cost is paid in person when the car is handed over.
- Extensions, damage and late charges come after handover. Record them as separate payments, and show staff any unpaid balance without blocking the return.
- There is no automatic refund for an early return. The car just becomes free sooner.
- If a change before handover raises the price after the customer has paid, the difference must be paid before the keys are handed over. If it lowers the price, show staff the amount to refund.
- Only a superadmin can record a refund. Save the amount, method, date, reason and who recorded it. The refunds on a booking can never add up to more than the customer paid.
- The superadmin must choose the refund type. **Goodwill** is written off: it never shows as unpaid and never blocks the handover. **Money due back** can't be more than the amount due back.
- If a paid booking is cancelled before handover, or marked as a no-show, show staff the full amount paid, less any refunds, as due back.
- Only a superadmin can void a refund, with a reason. Keep the original record, and log who voided it and when. Never delete a refund.
- Calculate prices on the server. Save the daily price, days and total with the booking, so later price changes don't affect it.
- Store money as whole numbers in pesewas (100 pesewas = GH₵1).

## Handover, in this exact order

Staff open a confirmed booking and complete these steps. The database must refuse a step if the one before it isn't done.

1. Check the customer's ID and driver's licence. They must be at least 18, and the licence must be active and stay valid until the return date. Record the licence expiry date and tick that both were checked. Don't store copies.
2. The customer signs the paper rental documents. Staff record that they are signed and can upload a photo.
3. The customer pays the full rental cost. Staff record the amount, the method (cash, mobile money, bank transfer or card) and a reference if there is one.
4. Record the mileage, fuel level and condition photos, then hand over the keys. The booking becomes Active.

At return, staff record the real time, even outside the return hours, mileage, fuel level, any damage and any extra charges. The booking then becomes Completed.

The late return charge is not decided yet. Make it a superadmin setting that starts empty. While it is empty, flag late cars, let staff add a charge by hand, and don't show customers any late fee.

## Terms and conditions

- A superadmin edits the terms in the admin area. Every published change creates a new version, and old versions are kept.
- Save which version the customer accepted, and when, with each booking.
- Do not write legal terms yourself. Use clearly marked placeholder text until I supply the real terms.

## Protection against misuse

- A customer can have at most 2 pending requests at once. Make this a setting.
- Blocked customers can sign in and see their bookings but can't make new ones.
- Keep signed documents and condition photos in private storage that only staff can open. Car listing photos are public.
- Record who did what and when for role changes, price changes, booking status changes, payments and settings. Nobody can edit this log.
- Archive cars instead of deleting them, so past bookings stay complete.

## Admin area

- **Today:** requests waiting for a call (oldest first), WhatsApp messages to send, pickups, returns and overdue cars.
- **Bookings:** search and filter by status, date, car or customer, and open a booking to act on it.
- **Cars:** list, add, edit and hide cars.
- **Calendar:** bookings and servicing blocks for each car.
- **Customers:** contact details, booking history and a block option.
- **Superadmin only:** staff, prices, refunds, terms, settings, income reports and the activity log.

## Design

- Design for a 360-pixel-wide phone first, then adapt to larger screens. The admin area must also work on a phone.
- Use large tap targets of at least 44 pixels, and keep the main button fixed at the bottom of customer screens.
- Keep pages fast on slow mobile connections, with resized images and little JavaScript.
- Handle loading, empty and error states in plain language.
- Meet WCAG 2.2 AA for contrast, labels and keyboard use.
- Look: liquid glass, following the owner's design file "Ferds Rentals site look (1).html". A blurred, dark blue copy of the home photo behind every page except the top of the home page, and rounded, see-through glass panels with a bright edge.
- The home page has the owner's photo of a car at sunset that fills the screen (`object-fit: cover`, `object-position` 50% 62% on laptops; on phones it is moved up so the car shows above the dates), a dark blue shade over the top so white text is easy to read, the words "Book online. Pay when you collect the car.", and a glass bar for choosing pickup and return dates and times. Below it are the cars, then "You pay nothing online" in three steps. After a few seconds the second photo (`home-2`) fills the screen in the same way, and the two take turns.
- Cars look like the home screen: each car fills the screen, with its name, daily price in cedis and a "See this car" button over a dark blue shade. This is the same on the home page and the cars page, where the dates and filter sit on top. Customers swipe or use the arrows, and the cars also change by themselves every few seconds. Don't use separate cards, a list of rows, or smaller photos in a row: the owner turned these down. The car page has one large photo with 24px rounded corners in a glass card, with the name and price above it.
- Anything that changes by itself has a pause button, stops when the customer swipes or taps, and stays still if the phone asks for less movement.
- On phones, pages other than the home page have a round back button. The main button on a car page floats in a glass bar at the bottom of the screen.
- Colours, defined in one place (`src/app/globals.css`): background #10233d, glass #122c4e (see-through), text #ffffff, softer text #dbe7f3. Main buttons are white and pill-shaped with #10233d text.
- The glass is a little darker than in the design file, so the text stays readable. Only glass over pictures or scrolling text uses blur, because blur is slow on cheap phones.
- Font: Familjen Grotesk. The cedi sign must display in it.
- Pictures: the owner's photos go in `pictures/` (`home`, `home-2`, `ford-f-150`, `mercedes-benz-c300`, `hyundai-elantra` and `toyota-corolla`, as .webp or .jpg). The owner chose them. `npm run pictures` puts them on the website. It also makes the small, blurred, dark blue copy of the home photo, so nothing is blurred live. Photos must stay sharp on full screens: use originals at least 2000 pixels wide, keep the prepared copies near the original, and show them at quality 85. The drawings in `public/images` only stand in for a missing photo. Never use photos from the internet.
- Picture descriptions: blue Ford F-150, dark grey Mercedes-Benz (it looks like a CLA, so replace it with a real C300 photo), red Hyundai Elantra, black Toyota Corolla.
- **The car photos are samples**, not photos of the real cars. They are saved with `is_sample` on, and the site labels them. The admin area must show which photos are samples and let staff replace them with real ones.

## Build phases

1. **Foundation:** project setup, database tables, permissions, booking rules, the refund rule and its tests, the superadmin setup script and sample cars.
2. **Browsing:** search, available cars and car details.
3. **Booking:** sign-up with the email code, sign-in, terms, booking requests, messages in test mode and My bookings.
4. **Admin:** Today, contact calls, bookings, handover, returns, cars, calendar and customers.
5. **Superadmin:** staff, prices, the refund screen, terms, settings, reports and the activity log.
6. **Finish:** connect the real email and SMS services, full testing on phone screens, and a README. Ask me which services to use before this phase.

## Tests that must pass

- Two simultaneous requests for the same car and dates: exactly one succeeds.
- A booking that starts inside another rental's preparation gap is refused.
- An expired, declined or cancelled request frees the dates.
- A customer can't read or change another customer's booking, even by calling the database directly.
- A customer can't change their own role, and an admin can't change prices, roles or settings.
- Payment can't be recorded before the documents are signed, and a booking can't become Active before full payment.
- Only a superadmin can record a refund, and refunds can't add up to more than the customer paid.
- Goodwill never shows as unpaid or blocks the handover, a cancelled paid booking shows the money due back, and only a superadmin can void a refund, which stays on record.
- Search shows only cars free for the whole period, including the preparation gap, and shows identical cars once with a count.
- Staff can book with less than 4 hours' notice but not outside pickup hours. Online requests need both.
- Nobody can plan a return outside the return hours, but staff can record a real return at any time.
- A paid no-show shows the full amount, less any refunds, as due back.
- Changing a car's price doesn't change existing bookings.
- A booking can't be made without accepting the current terms, except one made by staff.
- The last superadmin can't be removed.
- Someone who hasn't entered the email code can't sign in or book, and someone under 18 can't sign up.
- A booking requested online can't be confirmed until staff have logged reaching the customer.
- A failed SMS or email doesn't affect the booking, and no message is sent twice.
- Each message goes out by the customer's chosen contact method, and choosing WhatsApp creates both an email and a staff task.
- A booking can't be confirmed without a pickup place, and changing its times is refused if the car isn't free.

## How accounts and messages work (built in Phase 3)

- **Codes:** Supabase makes and checks the codes, and our own email module sends them (`src/lib/codes.ts`). Codes are 8 digits until the owner sets "Email OTP Length" to 6 in the Supabase dashboard. The pages accept 6 to 10 digits, so nothing else changes.
- **Limits:** one code a minute and five an hour for each address, five tries for each code, and ten sign-in tries in 15 minutes.
- **Privacy:** sign-up and password reset show the same screens whether or not the address has an account. Only the email itself says so.
- **A sign-up belongs to the browser that started it.** Otherwise a stranger could sign up with someone's address and have the owner approve the stranger's password. Keep the `sign_up_id` check.
- **Messages:** the database queues them (`public.messages`), and `src/lib/messages/run.ts` sends them right after an action and every minute while the website runs. To add a real service, change only `src/lib/messages/send.ts`.
- **Test mode:** every message, including codes, is saved as a file in `test-messages/`. `npm run messages` shows the newest five. Nothing is sent. There is no web page for them, because anyone on the same Wi-Fi could read the codes.
- **Interrupted sending:** if the website stops while sending a message, it is marked as failed and not sent again, so nobody gets it twice.
- **For Phase 4:** reasons for declining or cancelling are shown to the customer, so the staff form must say that. Staff also need the list of WhatsApp messages to send, a way to mark them as sent, and an alert when a message fails.
- **For Phase 6:** choose the email and SMS services, and turn on Supabase's IP forwarding so its limits apply to each visitor and not to the whole website.

## Agreed changes

The owner agreed these after the first plan. They are already applied in the sections above.

1. **Extensions and extra charges:** recorded as separate payments. Staff see any unpaid balance, and it doesn't block the return.
2. **Early returns:** no automatic refund. The car just becomes free sooner.
3. **Price changes after payment, before handover:** a rise must be paid before the keys are handed over. For a fall, staff see the amount to refund.
4. **Late return close to the next booking:** keep the next booking, shorten the gap and warn staff.
5. **Pickup hours and notice:** pickups only between 7:00 AM and 8:00 PM Ghana time, with at least 4 hours' notice. The hours and the notice period are settings.
6. **Identical cars:** one row in the list saying how many are available, with the system assigning a car.
7. **SMS customers without an account:** email is optional. Alert staff if the SMS fails and there is no email.
8. **Superadmin booking for themselves:** treated like any staff booking, so it starts as Confirmed.
9. **No Git:** no git or GitHub commands, repository, commits or pushes. Remove any `.git` folder a setup tool creates in this project.
10. **Rules file:** `project-rules.md` replaces `CLAUDE.md` and `AGENTS.md`. Don't create either of those, and remove them if a setup tool does.
11. **Online Supabase, no Docker:** development uses the owner's free online Supabase project. See "Online development project" under "Tech stack".
12. **Notice period:** the 4-hour notice applies only to online requests. The 7:00 AM to 8:00 PM pickup hours apply to everyone.
13. **Refunds:** only superadmins can record a refund, with the amount, method, date, reason and who recorded it, and never more than the customer paid. The database rule and its tests are in Phase 1, and the screen is in Phase 5.
14. **Cancelled after paying:** if a paid booking is cancelled before handover, the full amount paid, less any refunds, shows as due back.
15. **Refund types:** superadmins choose goodwill or money due back. Goodwill is written off, so it never shows as unpaid or blocks the handover.
16. **Voiding refunds:** only superadmins, with a reason. The original stays on record, who and when is logged, and nothing is deleted.
17. **Look:** liquid glass, as set out under "Design".
18. **Migrations:** never edit a migration that has been applied. Put every change in a new one.
19. **Return hours:** planned returns are only between 7:00 AM and 8:00 PM Ghana time, like pickups. The return hours are a setting. Staff can still record the real return time outside those hours.
20. **Paid no-shows:** the full amount paid, less any refunds, shows as due back.
21. **Photos:** the owner's photos replace the drawings, as set out under "Design". The car photos are samples until the admin area replaces them.
