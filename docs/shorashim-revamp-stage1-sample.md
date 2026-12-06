# Shorashim revamp, Stage 1: sample of the word bank, forms and groups

For the owner to read before Stage 2. Made by `scripts/shorashim-revamp/make-sample.cjs` from `shorashim/revamp/bank.json`. Nothing here is shown to boys.

## The numbers

- **764 base words** in **77 levels** of 10 (the last level has 4). Vocab 1, 2, 3 = 688 words (the one repeated word אַף is counted once), plus **34** new from the Booklet and **42** new from Perek 18/19 (146 Booklet roots and 191 Perek words were already in Vocab and were merged in, keeping their old ids).
- **510** of 764 words have at least 2 prefix/suffix forms that really occur in the Chumash text (the rest are rare words or names with only the word itself).
- **211** look-alike pairs and **76** same-meaning groups, found automatically and used as found.

## 1. Forms with prefixes and suffixes (real Chumash shapes only)

Each word, then the shapes it takes in the Chumash with how many times each occurs (× number). The first line of each is the word itself.

- **אָב (Father)**, level 4, noun or other: אָב  ·  אָבִיו‎ ×66  ·  אָבִי‎ ×49  ·  אָבִיהָ‎ ×18  ·  אָבוֹת‎ ×9  ·  אָבִינוּ‎ ×8  ·  לְאָבִיו‎ ×8  ·  לְאָבִי‎ ×4
- **בֵּן (Son)**, level 1, noun or other: בֵּן  ·  בְּנֵי‎ ×600  ·  לִבְנֵי‎ ×72  ·  בָּנָיו‎ ×66  ·  בְּנוֹ‎ ×45  ·  מִבֶּן‎ ×33  ·  וּבָנָיו‎ ×30  ·  וּבְנֵי‎ ×18
- **אָמַר (Said)**, level 1, verb: אָמַר  ·  וַיֹּאמֶר‎ ×219  ·  לֵאמֹר‎ ×177  ·  וַיֹּאמְרוּ‎ ×47  ·  וְאָמַרְתָּ‎ ×32  ·  וַתֹּאמֶר‎ ×30  ·  הָאֱמֹרִי‎ ×29  ·  וְאָמַר‎ ×26
- **בַּיִת (House)**, level 24, noun or other: בַּיִת  ·  לְבֵית‎ ×41  ·  מִבֵּית‎ ×29  ·  בֵּיתוֹ‎ ×28  ·  הַבַּיִת‎ ×27  ·  בְּבֵית‎ ×20  ·  בֵּיתָה‎ ×8  ·  הַבַּיְתָה‎ ×7
- **עָלָה (Went up)**, level 4, verb: עָלָה  ·  וָמַעְלָה‎ ×40  ·  הָעֹלָה‎ ×37  ·  לְעֹלָה‎ ×13  ·  וַיַּעֲלוּ‎ ×9  ·  יַעֲלֶה‎ ×8  ·  אֶעֱלֶה‎ ×7  ·  מַעֲלֵה‎ ×6
- **שָׁלַח (Sent)**, level 6, verb: שָׁלַח  ·  מִשְׁלַח‎ ×11  ·  שְׁלָחַנִי‎ ×9  ·  וַיִּשְׁלַח‎ ×9  ·  וְשִׁלַּח‎ ×8  ·  יְשַׁלַּח‎ ×7  ·  לְשַׁלֵּחַ‎ ×6  ·  שְׁלֻחָה‎ ×5
- **אֶרֶץ (Land)**, level 1, noun or other: אֶרֶץ  ·  הָאָרֶץ‎ ×304  ·  בְּאֶרֶץ‎ ×148  ·  מֵאֶרֶץ‎ ×58  ·  אַרְצָה‎ ×23  ·  אַרְצוֹ‎ ×10  ·  וְהָאָרֶץ‎ ×6  ·  לָאָרֶץ‎ ×5
- **יָד (Hand)**, level 3, noun or other: יָד  ·  יָדוֹ‎ ×60  ·  בְּיַד‎ ×45  ·  מִיַּד‎ ×20  ·  יָדִי‎ ×18  ·  בְּיָדוֹ‎ ×14  ·  יָדָיו‎ ×9  ·  וּבְיָד‎ ×7
- **מַיִם (Water)**, level 5, noun or other: מַיִם  ·  הַמַּיִם‎ ×45  ·  בַּמַּיִם‎ ×44  ·  וּמַיִם‎ ×6  ·  וּבַמַּיִם‎ ×3  ·  מֵימֵי‎ ×2  ·  כַּמַּיִם‎ ×2  ·  הַמַּיְמָה‎ ×2
- **לָקַח (Took)**, level 10, verb: לָקַח  ·  וְלָקַחְתָּ‎ ×13  ·  לָקַחַת‎ ×9  ·  וְלָקַח‎ ×8  ·  לָקַחְתִּי‎ ×8  ·  לָקְחוּ‎ ×4  ·  לְקָחָהּ‎ ×4  ·  לִקְחִי‎ ×2
- **רָאָה (Saw)**, level 5, verb: רָאָה  ·  לִרְאוֹת‎ ×16  ·  יִרְאֶה‎ ×15  ·  וְרָאָה‎ ×14  ·  רָאוּ‎ ×11  ·  תִרְאֶה‎ ×10  ·  נִרְאָה‎ ×9  ·  אֶרְאֶה‎ ×7
- **בַּת (Daughter)**, level 8, noun or other: בַּת  ·  בִתּוֹ‎ ×11  ·  בָּתֵּי‎ ×6  ·  הֲבַת‎ ×2  ·  לְבַת‎ ×2  ·  וּבִתּוֹ‎ ×2  ·  וּבָתֵּי‎ ×2  ·  בָּתֵּינוּ‎ ×2
- **ברך (bless)**, level 70, verb: ברך  ·  וַיְבָרֶךְ‎ ×14  ·  בִּרְכֹת‎ ×9  ·  וּבֵרַךְ‎ ×4  ·  בִּרְכָתִי‎ ×4  ·  לְבָרֵךְ‎ ×3  ·  יְבָרֵךְ‎ ×3  ·  וּלְבָרֵךְ‎ ×3
- **לִּי (to me)**, level 73, verb: לִּי  ·  (no extra form in the Chumash)
- **אֶלֶף (Thousand)**, level 26, noun or other: אֶלֶף  ·  אַלְפֵי‎ ×5  ·  וְאֶלֶף‎ ×3  ·  לְאַלְפֵי‎ ×2  ·  הָאֶלֶף‎ ×1  ·  לְאֶלֶף‎ ×1  ·  מֵאַלְפֵי‎ ×1
- **שָׂבָע (Full (from eating))**, level 55, noun or other: שָׂבָע  ·  שִׁבְעַת‎ ×57  ·  וּשְׁבַע‎ ×17  ·  הַשָּׂבָע‎ ×7  ·  לָשֹׂבַע‎ ×5  ·  לְשִׁבְעַת‎ ×5  ·  וְשָׂבָעְתָּ‎ ×3  ·  בְּשֶׁבַע‎ ×2

## 2. Look-alike pairs (a boy may mix these up)

Same number of letters, one letter from the same sound family (ח/כ, ק/כ, ט/ת, א/ע, ב/פ, ד/ת, ג/ק, ס/ש...) or two letters swapped. The most common words first.

- עָלָה (Went up)  ≠  אֵלֶה (These)  _(sound-alike letter)_
- אֹהֶל (Tent)  ≠  אֵלֶה (These)  _(letters swapped)_
- אִשָׁה (Woman)  ≠  עָשָׂה (Made)  _(sound-alike letter)_
- אָדָם (Man)  ≠  אַתֶּם (You (many))  _(sound-alike letter)_
- שֶׁמֶן (Oil)  ≠  שְׁנַיִם (two)  _(letters swapped)_
- אֵין (Not)  ≠  עַיִן (Eye)  _(sound-alike letter)_
- אֵין (Not)  ≠  אֲנִי (I)  _(letters swapped)_
- אוֹת (Sign)  ≠  אִתּוֹ (With him)  _(letters swapped)_
- אַשֶׁר (That)  ≠  עֶשֶׂר (ten)  _(sound-alike letter)_
- עָמַד (Stood)  ≠  מוֹעֵד (appointed time, place)  _(letters swapped)_
- הֵנָה (Here)  ≠  חָנָה (Camped)  _(sound-alike letter)_
- שתה (drink)  ≠  שָׂדֶה (field)  _(sound-alike letter)_
- עֶרֶב (Evening)  ≠  עָבַר (Went through)  _(letters swapped)_
- מְאֹד (Very)  ≠  מֵאֵת (From)  _(sound-alike letter)_
- מְאֹד (Very)  ≠  מוֹעֵד (appointed time, place)  _(sound-alike letter)_
- בֹּקֶר (Morning)  ≠  בְּכוֹר (First born)  _(sound-alike letter)_
- מִנְחָה (Present)  ≠  מַחֲנֶה (Camp)  _(letters swapped)_
- בְּכוֹר (First born)  ≠  ברך (bless)  _(letters swapped)_
- רָאָה (Saw)  ≠  רָעָה (Bad)  _(sound-alike letter)_
- חָנָה (Camped)  ≠  הִנֵה (Behold)  _(sound-alike letter)_
- אַתָּה (You)  ≠  עַתָּה (Now)  _(sound-alike letter)_
- עַתָּה (Now)  ≠  עֵדָה (Congregation)  _(sound-alike letter)_
- בְּכוֹר (First born)  ≠  בָּחַר (Chose)  _(sound-alike letter)_
- כֶּבֶשׂ (Sheep)  ≠  כִּבֵּס (Washed clothing)  _(sound-alike letter)_
- בְּאֵר (Well)  ≠  בָּעַר (Burned)  _(sound-alike letter)_
- בָּשָׂר (Meat)  ≠  שָׁבַר (Broke)  _(letters swapped)_
- עָבַר (Went through)  ≠  בָּעַר (Burned)  _(letters swapped)_
- אֹהֶל (Tent)  ≠  אָלָה (Oath/curse)  _(letters swapped)_
- מֵאָה (Hundred)  ≠  אַמָה (Cubit)  _(letters swapped)_
- עָלָה (Went up)  ≠  אָלָה (Oath/curse)  _(sound-alike letter)_
- בָּקָר (Cattle)  ≠  בְּכוֹר (First born)  _(sound-alike letter)_
- שַׁעַר (Gate)  ≠  עֶשֶׂר (ten)  _(letters swapped)_
- מָכַר (Sold)  ≠  מָחָר (Tomorrow)  _(sound-alike letter)_
- הָיָה (Was)  ≠  חַיָה (Wild animal)  _(sound-alike letter)_
- חֶרֶב (Sword)  ≠  רֹחַב (Width)  _(letters swapped)_
- בָּחַר (Chose)  ≠  רֹחַב (Width)  _(letters swapped)_
- בֹּקֶר (Morning)  ≠  קֶבֶר (Grave)  _(letters swapped)_
- בָּקָר (Cattle)  ≠  קֶבֶר (Grave)  _(letters swapped)_
- קֶבֶר (Grave)  ≠  קֶרֶב (middle, bowels)  _(letters swapped)_
- אַשֶׁר (That)  ≠  אָסַר (Tied up)  _(sound-alike letter)_

## 3. Same-meaning groups (one answer can look right for the other)

Words with the same English meaning but different spellings.

- **poor**: עָנִי / אֶבְיוֹן / דַל / רָשׁ
- **strong**: גִבּוֹר / חָזָק / אֲדִיר / עָצוּם
- **before**: לִפְנֵי / טֶרֶם / קֶדֶם
- **end**: כַּלֵה / סוֹף / קֵץ
- **held back**: חָשַׂךְ / מָנַע / עָצַר
- **like this**: כֹּה / כֵּן / כָּכָה
- **man**: אָדָם / אִישׁ / אֶנוֹשׁ
- **nation**: גוֹי / עַם / אֻמָה
- **put**: שִׂים / שִׁית / לְהָנִיחַ
- **rest**: שבת / שַׁבָּת / נׂחַ
- **river**: נַחַל / נָהָר / יְאוֹר
- **sin**: חַטָאת / עָוֹן / חֵטְא
- **threw**: זָרַק / יָרָה / הִשְׁלִיךְ
- **time**: עֵת / פַּעַם / זְמַן
- **two**: שְׁנַיִם / שְׁנֵי / שְׁתַּיִם
- **wanted**: אָבָה / חָפֵץ / רָצָה
- **ark**: אָרוֹן / תֵּבָה
- **asked**: שָׁאַל / בִּקֵשׁ
- **bad**: רָעָה / רע
- **basket**: סַל / טֶנֶא
- **because of**: בַּעַבוּר / מִפְּנֵי
- **bird**: עוֹף / צִפּוֹר
- **burned**: שָרַף / בָּעַר
- **captured**: לָכַד / שָׁבָה
- **children**: זֶרַע / תּוֹלְדָה
- **close**: סָגַר / קָרׂוב
- **congregation**: עֵדָה / קָהָל
- **created**: בָּרָא / יָצַר
- **curse**: אָלָה / קְלָלָה
- **destroyed**: חָרַב / שָׁחַת
- **drink**: שתה / מַשְׁקֶה
- **dust**: עָפָר / אָבָק
- **early rising**: הַשְׁכָּמָה / הַשְׁכֶּם
- **edge**: קָצֶה / שָׂפָה
- **four**: אַרְבָּעָה / אַרְבַּע
- **free**: חִנָם / חָפְשִׁי
- **friend**: רֵעַ / חָבֵר
- **full**: מָלֵא / שָׂבָע
- **grass**: דֶשֶׁא / עֵשֶׂב
- **high**: גָבוֹהַ / רָם

## 4. Things the script cannot judge (please look)

- **Same-spelling words** (אֶל to / אַל not / אֵל God) share their Chumash counts and their prefix/suffix forms, so the forms are given to the first of them only and the others show just themselves.
- A form is "real" because the same letters occur in the Chumash, not because a teacher checked the meaning. A short word can pick up a form of a different word that happens to be spelled the same (בן + ו, בנו, can also be "built").
- Some look-alike pairs are weak (very different words that only share letters). They are used as found. A pair only matters in a question when a boy is learning both at once.
- Same-meaning groups include different senses of one English word (for example "light" for אוֹר and קַל).

## 5. The first 3 levels, in the order boys would meet them

- **Level 1**: אַשֶׁר  כָּל  עַל  בֵּן  לֹא  אֶל  כִּי  אָמַר  אֶרֶץ  אַל
- **Level 2**: עָשָׂה  הוּא  הָיָה  עִם  אִישׁ  מִן  הֵם  לִפְנֵי  זֶה  שֵׁם
- **Level 3**: אַתֶּם  אָכַל  אֶחָד  יוֹם  אַתָּה  דַבֵּר  שָׁנָה  יָד  שְׁנֵי  עַד
