# My Island: picture list for ChatGPT

Goes with [my-island-plan.md](my-island-plan.md). Make the batches in order. **Batch 0 first**: check the style before making the rest.

## Rules for every picture

| Rule | Value |
|---|---|
| Size | 1254 x 1254 PNG, the same as the first art pack. I shrink them for the site. |
| Background | Fully transparent. No sky, no water, no white box, no shadow outside the object's own base. |
| View | From above at an angle, like the existing pictures. A ground tile is a wide diamond: its height is about 65% of its width. |
| Light | From the upper left. Warm, cheerful, soft outlines, red roofs, cream stone. |
| Footprint | How many ground tiles it stands on. 1x1 = small, 2x2 = a building. |
| Anchor | The front (lowest) corner of its base is centered left to right, 3% up from the bottom edge. |
| Fill | The base fills almost the full width of the picture. Tall things grow upward. |
| Same object, several pictures | Same size, place and angle in every one. Only the named part changes. |
| Names | Small letters with dashes, exactly as listed: `type-name-level-or-state.png` |
| Words | None, unless the list says so. |
| People | Friendly, tznius and frum: kippah, tzitzis, long pants. No real people. |
| Not allowed | 770, crosses, non-kosher animals as food, weapons, scary faces, brand names. |

**Movement:** the computer does the bobbing, swaying, smoke, sparkles, glowing windows and splashes. ChatGPT only draws the separate states listed.

**Boats and cars** need 5 directions each: `n`, `ne`, `e`, `se`, `s`. The computer flips them for the other 3. So they carry no words.

### Prompt to paste (attach `house-level-1.png` and `grass-tile.png` from the first art pack)

> Make one game picture in exactly the same style, camera angle, light and colors as the attached pictures. Object: **[what to draw]**.
> It stands on a **[1x1 or 2x2]** tile base. 1254 x 1254 PNG, fully transparent background. The front corner of the base is centered and just above
> the bottom edge. The base fills almost the full width. No text, no people, no water, no extra objects, no shadow outside the base.

For a second state, attach the first picture and say: "Same picture, same size, place and angle. Change only **[the change]**."

## Pictures we already have

| Reuse | For |
|---|---|
| `house-1`, `-2`, `-3` | His house in chapter 1 and its upgrades |
| `bakery-1`, `-2`, `-3` | Bakery in chapter 1, bigger bakery in chapter 3 |
| `beis-chabad-1`, `-2`, `-3` | The class Beis Chabad, as it grows |
| `tree-small`, `tree-big` | Tu BiShvat tree |
| `flower-bed`, `grass-tile` | Decoration and ground |
| `swings`, `trampoline`, `jump-block` | Playground in chapter 2 |
| 14 avatar layers | The boy, seen from the front |
| 6 unused house and 3 unused bakery pictures (first art pack, `alternatives`) | Rental homes, so islands look different |

## Batch 0: style test (3 pictures)

These three are also counted in batch 1. If they match the old art, go on.

`bld-well-1.png`, `crop-wheat-3.png`, `boat-sail-se.png`

## Batch 1: needed to play chapter 1

| Files | Count | Tiles | What to draw |
|---|---:|---|---|
| `bld-well-1` | 1 | 1x1 | Stone well, wooden roof, bucket on a rope |
| `bld-tent-1` | 1 | 1x1 | Cream camping tent, open front, lantern |
| `farm-soil-dry`, `farm-soil-wet` | 2 | 1x1 | Garden plot with a low wooden edge: light dry earth, then dark wet earth |
| `crop-wheat-1`, `-2`, `-3` | 3 | 1x1 | Plants only, no soil: sprouts, tall green, ripe gold |
| `crop-carrot-1`, `-2`, `-3` | 3 | 1x1 | Plants only: sprouts, leafy, orange tops showing |
| `bld-dock-1` | 1 | 1 wide, 2 long | Wooden fishing dock on posts, bucket and rod. No water. |
| `clear-logs`, `clear-stones` | 2 | 1x1 | Fallen logs; a small pile of grey stones |
| `boat-sail-n`, `-ne`, `-e`, `-se`, `-s` | 5 | 1x1 | Small wooden boat with a plain white sail, empty. The computer colors the sail. |
| `sea-rock`, `sea-buoy`, `sea-crate` | 3 | 1x1 | Rock; red and white buoy; floating wooden crate |
| `room-house-1` | 1 | full scene, 1536 x 1024 | Inside a cozy home: table, bookshelf with seforim, window, Shabbos candlesticks. Empty floor in front. Not transparent. |
| `room-bakery-1` | 1 | full scene, 1536 x 1024 | Inside a bakery: work table in front, brick oven, shelves. Not transparent. |

## Batch 2: makes chapter 1 feel finished

The game can start with simple stand-ins for these.

| Files | Count | Tiles | What to draw |
|---|---:|---|---|
| `good-wheat`, `-carrot`, `-fish`, `-bread`, `-wood`, `-stone`, `-water`, `-seeds` | 8 | icon | One object each, centered. Must be clear when tiny. The fish has fins and scales. |
| `path-stone` | 1 | 1x1 | Flat stone path tile |
| `sea-finish` | 1 | 1x1 | Two poles with a checkered banner, for the end of the course |
| `bake-dough`, `bake-loaf-raw`, `bake-loaf-done` | 3 | icon | Ball of dough; shaped loaf; the same loaf baked golden |
| `person-father-1`, `person-boy-1`, `person-boy-2` | 3 | person, 1024 x 1536 | Standing, facing front, whole body. Same proportions as the existing avatar. |
| `banner-ch1`, `badge-ch1` | 2 | icon | Hanging banner with a house and wheat; a round gold badge with the same picture |

## Batch 3: the boy walking away

Today the boy has only a front view. A back view lets him turn around when he walks. **Ask for whole figures, not separate parts.** I cut the
layers myself, because the separate parts did not line up last time.

| Files | Count | What to draw |
|---|---:|---|
| `avatar-back-hair-short`, `-curly`, `-wavy`, `-buzz` | 4 | Whole boy from behind, white shirt, one for each hair style |
| `avatar-back-kippah-velvet`, `-gold` | 2 | The same boy with each of the other kippahs |
| `avatar-back-shirt-polo`, `-sweater`, `-vest`, `-jacket` | 4 | The same boy with each of the other tops |

## Batch 4: chapter 2, Build a village

| Files | Count | Tiles | What to draw |
|---|---:|---|---|
| `road-straight`, `-corner`, `-tee`, `-cross` | 4 | 1x1 | Cobblestone road pieces that meet at the tile edges |
| `bld-barn-1` | 1 | 2x2 | Red barn with hay |
| `tree-fruit-1`, `-2`, `-3` | 3 | 1x1 | Fruit tree: young, in blossom, with red apples |
| `bld-store-1`, `-2` | 2 | 2x2 | General store, green awning, crates outside; a bigger one |
| `room-store-1` | 1 | full scene | Inside the store: counter and shelves |
| `person-shopkeeper`, `person-father-2`, `person-boy-3` | 3 | person | Shopkeeper with an apron; a second family |
| `good-apple`, `good-egg`, `good-milk` | 3 | icon | One object each |
| `banner-ch2`, `badge-ch2` | 2 | icon | Village street |

## Batch 5: chapter 3, The Purim market

| Files | Count | Tiles | What to draw |
|---|---:|---|---|
| `bld-mill-1` | 1 | 2x2 | Windmill **without** its sails |
| `part-mill-sails` | 1 | part | The four sails alone, facing front. The computer turns them. |
| `bld-fruitstand-1` | 1 | 1x1 | Striped fruit stand |
| `bld-seforim-1` | 1 | 2x2 | Seforim shop with books in the window |
| `bld-square-1` | 1 | 2x2 | Market square with a small stage and flags |
| `good-flour`, `-hamantash`, `-basket` | 3 | icon | Flour sack; hamantash; mishloach manos basket |
| `boat-race-n`, `-ne`, `-e`, `-se`, `-s` | 5 | 1x1 | Small motorboat, plain white. The computer colors it. |
| `banner-ch3`, `badge-ch3` | 2 | icon | Hamantash and grogger |

## Batch 6: chapter 4, Matzah for everyone

| Files | Count | Tiles | What to draw |
|---|---:|---|---|
| `farm-guarded-fence` | 1 | 1x1 | Garden plot edge with a neat white fence |
| `bld-waterhouse-1` | 1 | 1x1 | Small stone water house with clay jugs |
| `bld-matzah-1` | 1 | 2x2 | Matzah bakery, brick chimney, different from the bread bakery |
| `room-matzah-1` | 1 | full scene | Inside: long table, rolling pins, oven, big clock |
| `bld-guesthouse-1` | 1 | 2x2 | Guest house with a porch |
| `good-matzah`, `good-matzahbox` | 2 | icon | Round hand matzah; a plain box |
| `person-zeide-1`, `person-baker-1` | 2 | person | Zeide with a white beard; baker with an apron |
| `banner-ch4`, `badge-ch4` | 2 | icon | Matzah and cup |

## Batch 7: chapter 5, The second island

| Files | Count | Tiles | What to draw |
|---|---:|---|---|
| `bld-bridge-1` | 1 | 1 wide, 3 long | Wooden bridge on stone posts. No water. |
| `bld-garage-1`, `bld-workshop-1` | 2 | 2x2 | Garage with an open door; wood workshop |
| `car-small-n`, `-ne`, `-e`, `-se`, `-s` | 5 | 1x1 | Friendly small open car, plain white, empty |
| `car-float-n`, `-ne`, `-e`, `-se`, `-s` | 5 | 1x1 | Lag BaOmer parade float with flags |
| `fun-campfire`, `fun-picnic` | 2 | 1x1 | Campfire with log seats; picnic table |
| `banner-ch5`, `badge-ch5` | 2 | icon | Bridge and car |

## Batch 8: chapter 6, Our class Beis Chabad

| Files | Count | Tiles | What to draw |
|---|---:|---|---|
| `bld-bc-site`, `bld-bc-walls`, `bld-bc-roof` | 3 | 2x2 | The same place as `beis-chabad-2`: cleared land with a foundation; walls up; roof on |
| `room-bc-empty` | 1 | full scene | Inside the Beis Chabad with bare floor and walls |
| `item-aron`, `-bimah`, `-bookcase`, `-table`, `-bench`, `-lamp` | 6 | part | One piece of furniture each, same angle as the room |
| `bld-namewall` | 1 | 1x1 | Stone wall with blank plaques. The computer writes the names. |
| `banner-ch6`, `badge-ch6` | 2 | icon | The Beis Chabad with a gold star |

## Total

| Batch | Pictures |
|---|---:|
| 1. Playable chapter 1 | 23 |
| 2. Finished chapter 1 | 18 |
| 3. Walking away | 10 |
| 4. Chapter 2 | 19 |
| 5. Chapter 3 | 15 |
| 6. Chapter 4 | 11 |
| 7. Chapter 5 | 17 |
| 8. Chapter 6 | 13 |
| **All** | **126** |
