# My Island: plan for a year-long game

Written 24 December 2026. **Plan only.** Nothing here is built, merged, deployed or changed in live data. It waits for the owner's OK.
The picture list is in [my-island-art-list.md](my-island-art-list.md).

## The idea

Each boy settles his own island. Every month a new chapter opens with one mission of five goals. Real learning (stars) opens and pays for the
goals. His farm and shops earn island coins, which pay for the extras. When he finishes a chapter a family moves in, a banner goes up on his
island and a badge goes on the class board. In June the whole class builds one Beis Chabad together.

## 1. What is there today

| Area | Today | In the new game |
|---|---|---|
| Island | 10 x 7 tiles that he buys in 6 steps. Tap to walk. | Keep the size, so the whole island fits one screen. New land becomes a second island. |
| Goals | Houses, then 20 people, then a Beis Chabad, then two upgrades. Most of it is buying. | Replaced by chapters. |
| Buildings | House, bakery and Beis Chabad (3 levels each). They earn by themselves. Nobody can go inside. | Same pictures. Buildings need goods and have an inside. |
| Trading | Wood, stone, fish, wheat, wool. He buys from a classmate at a fixed price. | Keep the safe server code. Add swaps and gifts. |
| Visiting | He sees a still copy of a classmate's island. | Add live avatars, helping and races. |
| Money | Points are traded for coins, plus 500 free coins. | Stars and coins become two separate things (section 3). |
| Safety | Only the server can change an island or take points. A crash is repaired on the next visit. | Keep all of it. |
| Locks | Closed by default. The class lock, the schedule, "Allow now" and the owner's switch all apply. | Keep all of it, unchanged. |
| Pictures | 13 building and nature pictures, 3 fun items, 14 avatar layers. 9 more building pictures are unused in the art pack. | Reuse all of them. |

The boys have already asked for this. In class on 23 December they asked to go inside houses, to start again blank with their points back,
to have a bank, and to be able to donate.

### Other work this touches

| Work | Why it matters | Order |
|---|---|---|
| **#1525 Effort stars** (open, off) | It pays for everything here. It waits for #1488. It also changes My Island so that 1 coin = 1 star and buildings give materials. Separate capped coins, as asked for now, replace that part. | Must be live, and on for the class, before the new island opens |
| **The reset and refund** | I found no session, branch or PR for it yet. See section 7. | Before the new island opens |
| #1550 (gallery button) and #1553 (Back and Home buttons) | Both edit the current My Island page | Let them merge first |
| #1398 (recess schedule) | Edits the My Island server file | Whoever is second merges `main` and keeps both |

To avoid clashes, the new game goes in new files beside the old page. The old page is swapped out only at the end.

## 2. Chapters for the year

Dates are targets that follow the Jewish calendar. The teacher can open a chapter earlier or later for his class. **A chapter never expires**:
a boy who was away carries on where he stopped.

| # | Chapter | Opens about | Five goals, in order | What it needs | Fun | How it ends |
|---|---|---|---|---|---|---|
| 1 | **Settle the island** | Mon, Jan 18 (Yud Shevat) | Well → Garden → House → Fishing dock → Bakery | The garden needs water from the well. The bakery needs wheat from the garden. Fish need the dock. | Sailing | He serves the first Shabbos meal (bread, fish, carrots). **The first family moves in.** |
| 2 | **Build a village** | Mon, Feb 8 (Rosh Chodesh Adar I) | Stone road → Barn → Orchard → General store → Rental home | The store needs the road and a stocked barn. Renters come only where there is a store. | Swings and trampoline | A second family and a shopkeeper arrive |
| 3 | **The Purim market** | Wed, Mar 10 (Rosh Chodesh Adar II). Purim is Mar 23. | Flour mill → Bigger bakery → Fruit stand → Seforim shop → Market square | Hamantaschen need flour from the mill and fruit from the orchard. The square needs all three shops. | Boat races, and mishloach manos by boat | Market day on his island |
| 4 | **Matzah for everyone** | Thu, Apr 8 (Rosh Chodesh Nissan). Pesach is Apr 22–29. | Guarded wheat field → Water house → Matzah bakery → Guest house → Matzah boxes for the class | Matzah needs guarded wheat and water that stood overnight. Guests need the guest house. | Beat-the-clock matzah baking | Pesach guests arrive. The bread bakery is closed for Pesach. |
| 5 | **The second island** | Mon, May 3. Lag BaOmer is May 25. | Bridge → Garage and car → Ring road → Workshop → Lag BaOmer park | The bridge needs wood and stone. The car needs the garage and the road. The floats need the workshop. | Driving and car races | A Lag BaOmer parade across both islands |
| 6 | **Our class Beis Chabad** | Tue, Jun 1. Shavuos is Jun 11–12. | Clear the land → Walls → Roof → Furnish it → Grand opening | Each stage needs stars, and goods from every boy's island | Everyone on one shared island | One Beis Chabad with every boy's name on the wall |

- **Free tree for Tu BiShvat** (Jan 23): every boy gets a sapling to plant. The two tree pictures already exist.
- **If chapter 1 opens late,** shorten chapter 2 first. Chapters 3 to 6 are tied to Yomim Tovim or to the end of the year.
- **Finished early?** He can help classmates, fish, sail and decorate until the next chapter opens. He cannot run a chapter ahead.
- **Everyone takes part in chapter 6,** even a boy who is still in chapter 2.
- **Next year** starts in September with four more: Elul and Tishrei (sukkah village), Cheshvan (rain and river), Kislev (lighthouse menorah), Teves (snow season).

## 3. Economy rules

### Two kinds of money

| | ⭐ Learning stars | 🪙 Island coins |
|---|---|---|
| How he gets them | Real practice: 5 a minute, the same for every boy (#1525) | Selling what he grows, catches and bakes. Later, rent. |
| What they are for | **Every chapter goal**, and real prizes as today | Seeds, decorations, boat colors, fun items, swaps |
| Limit | None | A daily limit: 40 in chapter 1, rising to 100 |
| Can one become the other? | No | No. Coins never become stars, points or prizes. |

**Coins alone never finish a goal, so school effort always decides progress.**

### Chapter 1 prices

| Goal | Stars | Learning key | Goods |
|---|---:|---:|---|
| Well | Free | – | – |
| Garden (4 plots) | 200 | 30 min | 2 water |
| House | 300 | 75 min | 4 wood |
| Fishing dock | 300 | 120 min | 4 wood |
| Bakery | 400 | 180 min | 6 wheat, 2 stone |
| **Total** | **1,200** | | |

1,200 stars is 240 minutes of practice: about 12 minutes on each of 20 school days.

**The learning key.** A goal also needs some minutes of learning since the chapter opened. A boy who earns his stars during the chapter
passes it without noticing, because the key is always less than the practice that the price takes. It is there for the refund: a boy who gets
hundreds of old points back could otherwise buy the whole chapter in one minute. His old stars still count toward the prices.

### Farm, shop and choices

| Thing | Takes | Gives |
|---|---|---|
| Wheat, 1 plot | Until the next day | 2 wheat. Sells for 2 coins each (4 a plot). |
| Carrot, 1 plot | Until the next day, and a 1-coin seed | 1 carrot. Sells for 5 coins. |
| Bread | 3 wheat and a minute of baking | 1 loaf. Sells for 12 coins, against 6 for the wheat. |
| Fishing | 3 casts a day | 1 fish each. Sells for 4 coins. |

The best chapter 1 day: 8 wheat becomes 2 loaves (24) plus 2 wheat (4), and 3 fish (12). That is **40 coins, exactly the daily limit**.

The choices are small enough for an eight-year-old:
- **Sell now or bake?** Quick coins today, or more after baking.
- **Wheat or carrots?** Carrots earn more raw. Wheat earns more if he bakes.
- **Spend or save?** A flower bed today (80), or a trampoline next week (300).
- **Shop or rental home** (chapter 2)? Rent is small and steady. A shop earns more, but only when he stocks it.

### Fair-play rules

- **No grinding.** After the daily limit the shop says "Sold out for today!" and he keeps his goods. Staying on longer earns nothing.
- **Nothing is ever lost.** Crops wait for him and never die. Coins never go below zero.
- **He is never stuck.** Wheat seeds are free, and fallen wood and stones wash up every day.
- **Closed on Shabbos and Yom Tov.** The island shows a greeting, and nothing earns or spoils.
- **The bank is a savings jar with no interest,** so the game does not teach ribbis. It holds coins for something he picked.
- **Tzedakah is his choice.** A pushka sends coins to the class project. Amounts are never shown to other boys.

These prices are a first guess. After two weeks of effort stars I would check how many minutes the boys really practice, and adjust before opening.

## 4. His first 10 minutes

This works for a boy who has no stars at all.

| Minute | What he does | What he learns |
|---|---|---|
| 0–1 | His boat lands on an empty island. He picks his look. A tent is waiting. | This is mine |
| 1–2 | He taps to walk, and clears three fallen logs and two stones. He keeps the wood and stone. | Walking and collecting |
| 2–3 | He builds the **well** for free and pumps water. Goal 1 of 5 gets its tick. | Goals and building |
| 3–5 | He plants three free wheat seeds and waters them. "Ready tomorrow!" | Farming, and a reason to come back |
| 5–8 | He **sails** around the bay, dodges rocks and picks up floating crates of wood. | The fun part |
| 8–9 | He opens the mission board: five goals, with the bakery at the end and a family waiting on a boat. | The whole plan |
| 9–10 | The next goal says: "Garden: 200 ⭐. You have 0. 40 minutes of learning to go." One button opens his practice tools. | Learning builds my island |

**Next day:** his wheat is ripe. He harvests it and chooses whether to sell it or save it for the bakery.

## 5. Playing together

| Feature | How it works |
|---|---|
| Live visits | Up to 6 boys on one island see each other walk. Waves and ready-made messages only, no typing. |
| Boat races (chapter 3) and car races (chapter 5) | 2 to 4 boys, about a minute. Everyone who finishes gets the same small prize. No "last place" is shown. |
| Swaps | "My 2 wheat for your 2 fish." Both boys must say yes. Up to 5 a day. |
| Help harvest | A visitor helps pick ripe crops. The owner gets his full crop and the helper gets one extra. 3 a day. |
| Gifts | Up to 2 goods a day, with a ready-made note. |
| Class board | Badges only. No ranking, and no list of who is behind. |
| Class project | Every boy has the same size share. It shows the class total and who helped, never how much. The teacher can lower the total. |

**Never in the game:** stealing, breaking, losing an island, or changing another boy's island.

**Teacher controls:** open or close the island as today, plus three switches (visiting, races, swaps and gifts), when each chapter opens, and
a private list of where each boy is up to.

**Locks stay as they are.** If a lock comes on during a race or visit, the live part stops, he goes back to the locked screen, and nothing is
lost. The server also refuses every action while the island is locked.

**Families.** I suggest showing fathers, boys and zeides, with a family name sign on each house. The owner decides (section 9).

## 6. Cost

Database downloads are nearly all of the Firebase bill, so the design keeps them small.

- **Walking:** send only where he tapped and when. Every screen draws the walk itself. That is one small message a tap, not a stream.
- **Races:** 4 updates a second, with smooth drawing in between. (The Tag game sends about 11 to 16 a second.)
- **Only when needed:** a boy listens only to the island he is on. Listening stops when the tab is hidden, the island is locked, or he is alone.
- **Pictures** are stored by the browser after the first visit, about 4 to 6 MB.

| Per class of 20, each playing 20 minutes a school day | A month |
|---|---:|
| Walking together, 4 boys on an island | 0.10 GB |
| Three races a day each | 0.24 GB |
| Saving and loading islands | 0.26 GB |
| **Total** | **about 0.6 GB, or about $0.60** |

This is my estimate, at $1 a GB and about 250 bytes a message. It is not a measurement. Before opening I would measure it on staging, and not open
if a boy uses more than 3 MB a day (the estimate is about 1.4 MB).

**How it connects:** the arcade's existing live rooms should carry this without new database rules (from reading the rules; to be proven on staging). The catch is that live visits and races would
stop whenever the Multiplayer Center is closed for the class. The boy's own island would still work.

## 7. The reset: notes for that session

I could not find that work yet. These points come from reading the code. Whoever does it should check them.

1. **Work out refunds from the point history** (`studentRewards/myIslandSpendsByStudent`), not from the island's own log, which keeps only the last 40 entries.
2. **Refund = points traded for coins, minus points already returned.** Free coins and coins his buildings earned were never points.
3. **Clear his bought coins and unfinished trades too.** Otherwise the "return unused coins" button, or #1525, could pay the same points twice.
4. **Give each refund a fixed ID,** so running it again pays nothing more.
5. **The 500 free coins come back** if the whole record is wiped. The new game does not need them.
6. **Save a full backup first,** and keep My Island closed from the reset until the new game opens. Otherwise boys will build on the old island again.
7. **Avatar clothes** were bought with coins. If every point goes back, the clothes should go too.

The new game saves to its own new place in the database, so the reset and the new game cannot overwrite each other.

## 8. The first playable slice

**Chapter 1, played alone, plus sailing.** On staging only, with made-up boys.

| In the slice | Not yet |
|---|---|
| Arriving, the tent, clearing and walking | Live avatars and races |
| All five goals, in order, with stars, keys and goods | Swaps, gifts and helping |
| Planting, watering, harvesting, fishing and selling | Chapters 2 to 6 |
| Going inside the house and the bakery, with a baking game | Rental homes, the bank and the pushka |
| Sailing with rocks and crates | The class board (he gets the badge on his island) |
| The Shabbos meal, the family moving in and the banner | The teacher's new switches |
| Today's locks, avatar choices and crash-safe payments | |

It can start before the new pictures are ready, with the existing art and simple stand-ins.

**It is ready when** staging browser tests show all of this:
- A boy with no stars can do the first 10 minutes.
- Goals cannot be done out of order, bought with coins, or paid for twice.
- The daily limit holds.
- A lock in the middle of baking or sailing loses nothing.
- Nothing overlaps or scrolls at the three window sizes.

**Steps after that,** each with its own OK:
1. One class tries chapter 1.
2. Live visits, swaps, helping and gifts.
3. Chapter 2 and the teacher switches.
4. Races and chapter 3.
5. Chapters 4, 5 and 6, each finished before its date.

**HIGH RISK parts:** the server function that takes stars, and the class project. Database rules do not change if the arcade's rooms are used.

## 9. Decisions for the owner

1. **Start building** the chapter 1 slice on staging?
2. **The reset:** which session has it? Should bought avatar clothes also be cleared?
3. **Families:** fathers, boys and zeides only (my suggestion), or mothers and girls too, dressed tzniusdik?
4. **Shabbos and Yom Tov:** close the whole island (my suggestion), or only stop the shops?
5. **Live visits stop when the Multiplayer Center is closed:** is that fine? If not, it needs a database rules change (HIGH RISK).
