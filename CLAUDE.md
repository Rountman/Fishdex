# Fishdex — CLAUDE.md

Fanouškovská pomůcka do hry Fishao: album všech ryb s možností odškrtávat
chycené ryby. Rekonstrukce zaniklého fishaowiki.com/fishdex z dat
vytažených z Wayback Machine.

## Struktura projektu

```
data/          # výstup scrapu — fish.json, areas.json, fishao_net.json, furniture*.json, fruit_combos.json, reporty (NEUPRAVOVAT RUČNĚ)
images/        # obrázky ryb, nábytku, ovoce a návnad ze scrapu (images/fish, images/furniture, images/fruits, images/baits)
scraper/       # Python scraper archivu (requests + BeautifulSoup), cache/ v .gitignore; nábytek = furniture.py;
               # oficiální wiki = fishao_net.mjs (Node, běží bez Pythonu); ovoce z funwiki = funwiki_fruits.mjs, ikony návnad = funwiki_baits.mjs (Node)
web/           # samotná webovka (Vite + React + TS)
  scripts/build-data.ts   # data/ + images/ -> src/data/*.json, public/fish/*.webp (generované, v .gitignore)
  src/styles/tokens.css   # design tokeny (viz prototypes/styleguide.html)
  src/progress/           # progres v localStorage + testy
  src/market/             # odhad ceny (estimate.ts), logika záložky Trh, snímek trhu z fishao.net (fixtures/)
  src/bait/               # šance na nához podle návnady (odds.ts), nejlepší návnada na kartě
  src/guides/             # logika záložky Guides (ovoce, fosilie, sety z továrny) + testy
  src/online/             # výpočty záložky Hráči online (jen admin) + testy
  src/sync/               # „Synchronizovat“: slučování deníku se serverem (doc.ts, engine.ts) + testy, useSync.ts
worker/        # Cloudflare Worker + D1: soukromý deník (save.ts), registr hráčů, ceny Trhu (market.ts) a hodinový počet hráčů online (online.ts)
bridge/        # most do hry: čte packets.log klienta Fishaa a posílá úlovky Fishdexu (Node, bez závislostí); parse.mjs používá i web
prototypes/    # schválené mockupy a styleguide (fáze 1–2), DECISIONS.md
```

## Pravidla pro data

- `data/` je jediný zdroj pravdy. Nikdy si nevymýšlej ryby, časy, návnady
  ani rarity. Co v datech chybí, UI zobrazí jako „neznámé", ne odhad.
- Pokud web potřebuje data v jiném tvaru, napiš transformační skript
  (`web/scripts/build-data.ts`, spouští se `npm run data` i před dev/build),
  neměň JSON ručně. Bílé pozadí u 17 obrázků z fishao.cz odstraňuje tentýž skript.
- Před prací s daty si přečti `data/report.md` a `data/fishao-net-report.md` — jsou tam známé díry.
- **Hlavní zdroj je oficiální wiki fishao.net** (`data/fishao_net.json`, `node scraper/fishao_net.mjs`):
  oblasti, místa, zóny Palm Islandu, rarita, „× vzácnější“, návnady, čas, sezóna, délky, chov, odemknutí.
  Databáze je JS literál v bundlu wiki — čte se jako text, NIKDY se nespouští. Archivní scrape
  (`data/fish.json`) dává už jen id, české názvy, světové rekordy a obrázky.
- České názvy: z archivu; kde archiv má jen kopii anglického, doplní se z fishao.net (`name_cs`, stránka
  ryby `/wiki/fish/<id>` s `Accept-Language: cs`), pak z fishao-tracker.cz. Doplnění vypíše `npm run data`.
- **Ovocné kombinace** (`data/fruit_combos.json`, `node scraper/funwiki_fruits.mjs`, report `data/fruit-combos-report.md`):
  funwiki (fishaofunwiki.com, teď přesměrovaná na fishaowiki.com), chunk `fruit-combos-*.js` se čte jako JSON text.
  Kombinace **ryb** bere web z fishao.net (`fruitCombos`); z funwiki jen 5 kombinací s jinou odměnou (energie, nástraha,
  prut, FB → `src/data/fruitRewards.json`) a obrázky ovoce (`public/fruits/`), na webu se štítkem zdroje
  (rozhodnutí uživatele 2026-12-25). Report hlásí rozdíly u ryb (2026-12-25: žádné). Názvy ovoce zůstávají anglicky.
- **Ikony návnad** (`data/bait_icons.json`, `images/baits/`, `node scraper/funwiki_baits.mjs`): 16 kategorií z funwiki, protože
  stejné obrázky na fishao.net scraper nedostane (403). Web je bere z `public/baits/` (64 px, `baitImage`).
- **fishao.net od 2026-12-25 vrací 403** i scraperu (`fishao_net.mjs`); `data/fishao_net.json` je z listopadové cache.
  Blokaci neobcházet (stejné pravidlo jako u Trhu). Týká se wiki: `GET https://www.fishao.net/online` 2026-12-26 odpověděl 200.
- **fishao-tracker.cz** (`data/fishao_tracker.json`, `node scraper/fishao_tracker.mjs`, report
  `data/fishao-tracker-report.md`): jediný zdroj **zón Moray turnaje** (fishao.net je nemá). Stejné zóny
  A–H jako Palm Island (`EFPT_PALM_ISLAND_ZONE_*`; „Vnější oblast“ = A … „Malé ostrovy“ = H), zóny
  Palm Islandu z něj sedí s fishao.net. Bundle se čte jako text, nespouští se.
  Jeho odhad ceny (`estimated_prices`) web **nepoužívá** (vynechává „× vzácnější“). Ceny od hráčů z jejich
  Firestore nebereme. Jeho váhy šancí podle hvězd se od 2026-12-25 nepoužívají, web má váhy z oficiální wiki.
- **Ceny ryb** (vzorec ověřen 2026-12-03, rozpětí trhu 2026-12-14, viz `web/src/market/estimate.ts` a test proti všem 615 cenám z fishao.net):
  základ = `{1★: 3, 2★: 9, 3★: 24, 4★: 72, 5★: 240}[hvězdy] × násobek oblasti / factor`, násobek = `1 + L / 40`,
  L = úroveň odemčení lokace (bez zámku úrovní = 0, **Lucky Raft = 0**, i když se odemyká na 100), u ryby z víc lokací
  nejnižší násobek. **Výjimky od 2026-12-21** (oznámení hry, `AREA_MULTIPLIER`): Thombani Town 3,0× → **2,7×**,
  Marshville 4,0× → **3,7×**. Snímky trhu z 2026-12-03 a 12-14 jsou ještě ze starých násobků (testy je tak kontrolují,
  Worker test hlásí tři ryby z Marshville jako `BEFORE_CUT`). `factor` z fishao.net
  (0,02 = 50× vzácnější). Normální hodnota ryby = 1,5× základ, trh hýbe denní cenou mezi **0,8× a 1,3× normální hodnoty = 1,2× a 1,95× základu**
  (od prosince 2026; dřív 0,6–1,5× = 0,9–2,25× základu, průměr stejný), zářivá = 3× cena. `Fish.price` = tohle
  rozpětí (náš odhad, „~min–max FB“). Dnešní ceny jsou jen z API (`GET /market`), do `data/` se neukládají.
  Archivní „Max Price“ z fishaowiki je ze staré ekonomiky a nesedí, nepoužívá se.
- **Známé díry ve vzorci ceny** (evidované, neopravené; `KNOWN_OFF` v `estimate.test.ts` a `worker/test/market-fixture.ts`,
  kontrola cen je hlásí jako „mimo odhad“): Flying Fish (wiki: prodává se za běžnou cenu 2★, my počítáme úroveň
  lokace 60) a tři ryby lokace 112 (Greenland Shark, Smalltooth Sawfish, Common Sawfish: počítáme úroveň 0, prodávají
  se zhruba za dvojnásobek).
- Ruční opravy dat ani „?“ u sporných časů se už nepoužívají — co říká fishao.net, platí.
- Scraper: max 1 request/s na web.archive.org, vše cachovat, používat `id_`
  URL varianty pro čisté HTML.

## Stack

- Vite + React + TypeScript (strict). Žádný Next.js — je to statický web.
- Styling: CSS Modules nebo vanilla CSS s custom properties. Tailwind jen
  pokud ho výslovně schválím.
- Animace: Motion (framer-motion) pro UI, GSAP jen pro scroll efekty.
- Bez backendu. Stav chycených ryb v `localStorage` (vše v try/catch),
  plus export/import do JSON souboru, ať uživatel nepřijde o progres.
  **Jediné výjimky:** synchronizace deníku (jen po kliknutí), registr hráčů v záložce Hráči a dnešní ceny v záložce Trh
  (vše Cloudflare Worker + D1 ve `worker/`, viz sekce níže). Vše ostatní funguje bez přihlášení i bez dostupného serveru; Trh bez API
  ukáže náš odhad rozpětí.
- Hosting: **GitHub Pages** (viz sekce níže).

## Bezpečnost

- **CSP** se do `index.html` vkládá při buildu (`csp` ve `web/vite.config.ts`, v dev ne): jen vlastní skripty, spojení jen
  na API a most. Nový cizí zdroj (obrázky, API, fonty) se musí přidat tam, jinak ho prohlížeč zablokuje.
- Actions: každý job má jen práva, která potřebuje. Cloudflare token jen v krocích s `wrangler` (instalace
  s `--ignore-scripts`), zápis do repa jen v jobu `release`, který nespouští žádné npm balíčky.
- Origin `rountman.github.io` je společný všem project pages: skript z kteréhokoli z nich přečte i přihlašovací token.

## GitHub Pages — povinná pravidla

- Deploy přes GitHub Actions (`.github/workflows/deploy.yml`, oficiální
  `actions/deploy-pages`), build při pushi do `main`. Žádná větev gh-pages
  ručně.
- `vite.config.ts`: `base` nastav na `/<nazev-repa>/` (z env proměnné,
  lokálně `/`). Všechny cesty k assetům přes `import.meta.env.BASE_URL`,
  nikdy absolutní `/images/...`.
- Pages neumí SPA fallback → **žádný BrowserRouter s cestami**. Použij
  HashRouter (`#/fish/xyz`) nebo jen query parametry (`?fish=xyz`).
  Detail ryby jako modal/panel nad mřížkou, ne samostatná stránka.
- Origin `<ucet>.github.io` sdílí localStorage se všemi mými project pages
  → všechny klíče s prefixem `fishdex:` (např. `fishdex:caught:v1`)
  a verzí schématu kvůli budoucím migracím.
- Obrázky ryb zkomprimuj do webp už v build skriptu; žádný soubor nad
  ~1 MB, celé repo drž výrazně pod 1 GB.
- Do repa necommituj `scraper/cache/` (raw HTML) — jen výsledné `data/`
  a `images/`.
- Přidej `public/.nojekyll`.
- Po deployi ověř přes Playwright i produkční URL (base path, obrázky,
  favicon, export/import).

## Doménová logika — chytání

- Každá ryba má 2 nezávislé stavy: `caught` a `caughtGlowing`.
  Zářivá varianta se počítá zvlášť (ryba jde chytit 2×).
- Ryby bez zářivé varianty (podle dat) druhý stav nemají a UI ho neukazuje.
- Ryby z Backyard (`areas` obsahuje `backyard`) mají navíc třetí nezávislý stav
  `bred` = „mám za domem“ (ikonka domku na kartě, přepínač v detailu).
  Ostatní ryby ho nemají.
- Ryby z Clubu a z Lucky Raft a na Palm Islandu jen 18 ryb, které odemyká Jahni za ovoce (`unlock` kind `fruits`)
  (`UNLOCK_AREAS` + `locksIn` v `data/types.ts`), mají obdobně nezávislý stav `unlocked` = „odemčeno“
  (v klubu za klubové body / fishcoiny; u Lucky Raft rozhodnutí uživatele, wiki zamyká jen celý raft na úrovni 100)
  (ikonka otevřeného zámku na kartě, přepínač v detailu, filtr „Odemčeno: mám / nemám“ při vybraném Clubu, Lucky Raft
  nebo Palm Islandu, URL `unl=`). Filtr: „mám“ = můžu chytit (odemčená nebo bez zámku, tj. ostatní ryby Palm Islandu),
  „nemám“ = ještě zamčená. Rejstřík u oblasti ukazuje odemčené / zamykané.
- Ryby za fosilie (45 ryb Lost Valley 2, `unlock` kind `fossils`) mají místo toho kousky **fosilií A–E**
  (`fossils` v progresu, odškrtávají se v záložce Guides); všech pět = odemčená ryba. Ryby z továrny na nábytek
  (`unlock` kind `set`, 5 ryb) žádný stav nemají: odemčené jsou, když je celý jejich set v Nábytku vlastněný.
- Filtry „Za domem“ a „Odemčeno: mám / nemám“ se **pamatují** (`fishdex:prefs:v1` → `have: { bred, unlocked }`)
  a při změně oblasti se nenulují; platí jen v oblasti, kam patří. Odkaz s `bred=` / `unl=` má přednost. „Zrušit vše“ je vynuluje.
- Ovládání karty ryby:
  - klik → přepne `caught`
  - Shift+klik nebo klik na ikonku záře → přepne `caughtGlowing`
  - mobil: tap = caught, dlouhý stisk (500 ms) = glowing
- Progres: celkem / per oblast, normální a zářivé zvlášť; u Backyard i „mám za domem“.
- Filtry: oblast a pod ní její místa jako plnohodnotné položky (Laketown › farma). Podle fishao.net
  je místo vždy oddělené: ryba s místem v oblasti bere JEN tam, ve volné vodě oblasti ne (žádné „i odsud“).
  Místa: Laketown (farma), Mystic Desert (pyramida, továrna), Cool Mountain (vor), Pinheira Beach (molo),
  Thombani Town (za plotem), Seagull Harbor (člun), Club (slaná / sladká nádrž; Monster Pond neexistuje),
  Palm Island a Moray turnaj (`ZONED_AREAS`: zóny A–H jako místa `Zone A`…; `zones` u ryby, ryba bez zóny
  ve zdroji = všechny zóny). Palm Island, Moray turnaj a Club nemají volnou vodu (`open: false`): jejich výběr
  ukáže všechny ryby všech jejich míst, každou jednou. **Vybraná je vždy jen jedna zóna** (`zone=B`, filtr `zone`,
  ne `spot`; rozhodnutí uživatele 2026-12-25, výběr víc zón a jejich průnik zrušen): klik na jinou zónu na ni přepne, opětovný
  klik na mapě nebo v rejstříku ji zruší. Přepínač „Všechny ryby zóny / Jen odsud“ (`zoneOnly`, `zmode=only`, `ZoneOnlyChips`
  u mapy i ve filtrech, s počty) nechá jen ryby, které jinou zónu nemají. Staré odkazy `spot=palm-island:Zone E&only=1`
  dál fungují, odkaz s víc zónami (`zone=B,C`) otevře celou oblast.
- Mapa se zónami (`ZoneMap`, prop `area`) nad mřížkou po výběru Palm Islandu, Moray turnaje nebo jejich zóny:
  oficiální obrázek Palm Islandu (`images/maps/palm-island.webp` ze scraperu → `public/maps/`), turnaj se
  chytá na téže mapě. Přes něj naše vrstva zón z mřížky 13 × 13 (`palmZones.json`, viewBox 0 0 12.5 12.5
  jako na fishao.net). Klik na zónu = přepne na ni, znovu = celá oblast. Ovládání klávesnicí přes legendu
  vedle mapy (SVG je `aria-hidden`).
  V detailu ryby žádná mapka, jen text „zóny B, C, G“ / „všechny zóny“.
  Řazení podle rarity: hvězdy, pak „× vzácnější“, pak jméno. U každé volby filtru počet ryb podle ostatních aktivních filtrů,
  rarita, návnada (multi-výběr, NEBO), čas, velikost (od–do cm, ryba
  se ukáže, když se její rozsah úlovku překrývá se zadaným), chyceno / nechyceno /
  chybí zářivá; při vybrané oblasti Backyard i „za domem: mám / nemám“ a „Chovatel“ (hráč z registru).
- **Nejlepší návnada** (`web/src/bait/odds.ts`, schváleno 2026-12-25): šance jako **„Catch chance“ na stránce ryby
  fishao.net/wiki** (v listopadové kopii ještě nebyla). Scraper na wiki nemůže (403), proto je web **dopočítává stejným vzorcem** (`chances`):
  6 ryb všech hvězd podle snímků uživatele z 2026-12-25 (18 čísel) sedí na zobrazené číslice, hlídá to `odds.test.ts`. Neověřeno: ryby
  z víc míst, Club a zóny. Váhy hvězd `STAR_WEIGHT` (`market/profit.ts`): 58 / 24 / 6,7 / 1,68 / 0,096 %. Karta v Rybách: **vždy všechny návnady** s ikonkou a názvem
  (priorita uživatele, neschovávat za „+1“), nejlepší první, tučně a podtržená (při shodě všechny nejlepší), podle vybrané oblasti / místa / zóny, jinak tam, kde je šance největší. Detail: ikonky u všech návnad a tabulka místo × návnada („Šance na nához podle návnady“,
  nejlepší v řádku tučně a podtržená, zóny se stejnými šancemi v jednom řádku) s poznámkou, jak se počítá.
  Na kartě i v detailu se počítají **jen ryby, které tam můžu chytit** (bez zámku, odemčené, chované; `canCatchIn` a `lockedFish` v
  `state/catchable.ts`, rozhodnutí uživatele 2027-01-01; dřív všechny jako na wiki). Zamčená ryba ukazuje šanci, jakou by měla po odemčení
  („až ji odemkneš / budeš chovat“), a místa, kde ji ještě nechytím, jsou poslední. Ve vodách se zámky (Palm Island, Backyard, Club,
  Lucky Raft, Lost Valley 2, továrna) tak čísla s wiki nesedí; že hra zamčené ryby opravdu nepočítá, je **neověřený předpoklad**.
  Ryby mimo sezónu se počítají po celý rok jako na wiki (Trh dál jen ryby v sezóně). Hodina, prut ani lektvary ne.
- Délky ryb se zobrazují jako text a filtrují rozmezím, žádné měřítko ani zadávání ulovené délky.
- Vyhledávání podle jména (fuzzy, bez diakritiky).
- Undo posledního kliknutí (toast s „Vrátit", 5 s).
- **Modal** (`components/Modal.tsx`, nativní `<dialog>` přes `useModal`): pro dlouhé seznamy místo rozbalování na místě
  (Trh › Zobrazit všechny, Hráči › ryby hráče). Zavře ho ×, Esc nebo klik mimo. `size="narrow"` = tabulka, `wide` = karty.
- **Najetí myší** na kartu (ryby, nábytek, Trh, dlaždice Kam dnes na ryby, porovnání, náhledy ryb u hráče, obrázek v řádku
  Aktuální): zvedne se a lehce zvětší (tokeny `--lift-y`, `--lift-scale`, `--dur-lift`), jen `@media (hover: hover)`,
  s `prefers-reduced-motion` nic.

## Záložka Nábytek

- Data: `data/furniture.json` + `furniture_sets.json` ze `scraper/furniture.py` (hlavní zdroj fishaofunwiki,
  české názvy z fishao.cz, kontrola proti archivu fishaowiki). Report: `data/furniture-report.md`.
- Kolekce: 14 setů + mimo sety Rostliny / Obrazy / Ostatní. Každý kus patří do právě jedné.
- Jeden stav `owned` (razítko VLASTNĚNO), klik přepne, undo toast jako u ryb. Kompletní set = razítko.
- Filtry v URL s prefixem `f` (`tab=furniture&fset=&ftype=&frarity=&fstatus=&fq=`).

## Záložka Guides

- Čtyři části (`gsec=fruits|fossils|sets|tournaments`), vlevo rejstřík jako v Trhu (`GuidesIndex`, hotovo / celkem), na mobilu přepínač
  nad obsahem. Logika `web/src/guides/guides.ts`, vzhled `GuidesView`. Mockup: `prototypes/f-guides/`.
- **Ovocné kombinace**: řádek „ovoce + ovoce + ovoce → ryba“ (pořadí ovoce platí), razítko ULOVENO, zámek = týž stav
  `unlocked` jako v detailu ryby. Filtr „Obsahuje“ (jedno ovoce, `gfruit=`) s počty, „Skrýt odemčené“ (`ghide=1`).
  Pod tím „Ostatní odměny“ z funwiki se štítkem zdroje.
- **Fosilie**: 45 karet s tlačítky A–E (`aria-pressed`), stav Všechny / Nezačaté / Rozpracované / Kompletní (`gfos=`).
  Kompletní sada = razítko ODEMČENO, jinak šedý obrázek. Kde se fosilie hledají, neuvádí žádná wiki: UI to tak řekne.
  Klik na kousek = toast s undo. Na mobilu jedna karta na řádek, A–E po 44 px.
- **Sety z továrny**: 5 řádků set → ryba, kusy z `progress.furniture` (nic se tu neodškrtává), odkaz otevře set v Nábytku.
- **Turnaje** (`guides/tournaments.ts`, od 2026-12-26): tabulka turnaj × délka, návnada, lektvary, síla, odhad za celý turnaj; pod ní kroky pro Moray,
  vysvětlení a „Odkud čísla jsou“ (wiki / změřeno ve hře / náš odhad, nemíchat). Podmínky výhry z funwiki (`v2-collections-*.js`): Boat on Sea nejvíc EXP,
  Lake Run nejvíc cm dohromady, Race prvních 15 ryb, Moray nejvíc druhů. Šance = `chances` jako u Nejlepší návnady, odhady se počítají z dat,
  `tournaments.test.ts` hlídá, že doporučené návnady i lektvary jsou opravdu nejlepší, a opakuje simulaci Boat on Sea a Moray.
  **Doporučení:** Boat on Sea nástraha / ryba + 1× Luck Potion II (volitelně Shiny potion x4), Lake Run ryba + 2× Luck Potion I (druhou hned po první),
  Race hmyz (volitelně 1× Luck Potion I, ušetří ~8 s; hlavní odhad je bez ní), Moray 7 kroků + 2× Luck Potion I (první před 2. krokem; hledání našlo postup lepší nejvýš o 0,02 druhu).
  Sloupec Lektvary ukazuje jen názvy, bez počtů kusů a bez poznámky o druhé Luck Potion (rozhodnutí uživatele 2026-12-26); že jsou dvě, říká text pod tabulkou a kroky Moray.
  **Lektvary podle oficiální wiki** (19 odečtů uživatele z 2026-12-26, v testu): Luck Potion I 3★ 2×, Luck Potion II 4★ 2× a **5★ 6×**. Wiki zaokrouhluje dvakrát
  (šance na 2 číslice v %, pak „1 in N“ na 2 číslice), proto její čísla vypadají jako 1,94× nebo 5,95×; s tím sedí všechny odečty přesně. 4★ s jedničkou wiki
  neukazuje, 2× je jen podle popisu ve hře.
  **Z `packets.log` uživatele** (2026-12-25 a 26, 1 319 náhozů): délky hlásí herní server (`tournaments.getRelevant` → `duration_minutes`: Boat on Sea 10, Lake Run 10,
  Moray 15, Race nejvýš 15; 15 turnajů, všechny Expert). EXP = průměr úlovku bez zářivých 11,4 / 23,8 / 48,6 / 194 za 1–4★ (629 ryb, 4★ jen 10); 5★ 1 080 je **dopočet**
  z rozmezí na wiki (690–1350 proti 124–243), žádnou jsme nechytili. Zářivá se do skóre Boat on Sea počítá 2× (2 ryby), Experience booster vůbec (44 ryb).
  Náhozy v turnaji nestojí energii (93 náhozů). Se Shiny potion x4 (v logu typ 16, jiná tam není) bylo zářivých 10 z 95 záběrů, bez ní 21 z 647: přínos asi
  7–9 % EXP je odhad z malého vzorku, proto je jen volitelná a v odhadu není (rozhodnutí uživatele). Vytažení 3★ a 4★ trvá stejně jako 1★ a 2★ (6,4 proti 6,5 s,
  102 a 636 ryb, 4★ jen 16), takže Luck Potion I na Race čas opravdu ušetří; zmizelo by to až při 6,7 s navíc na rybu.
  Délka úlovku 1,2× průměr (738 ryb dalo 1,17×). Síla = (prut + vlasec) ÷ 2 (funwiki), podle `size.max` ryb postupu.
  S Luck Potion II by v noci (21–6 UTC) u Boat on Sea vyhrála žraločí návnada, kdyby 5★ dávala nad ~1 190 EXP; ti žraloci mají ale 5–20 m.
  Turnaj v `packets.log` nemá `EnterLocation` (zůstane předchozí lokace), druh turnaje je v `getRelevant`.
  **Otevřené:** zvedá Luck Potion II 4★ víc než 2×? V logu vzalo 7 ryb 4★ ze 75 turnajových náhozů, podle wiki by měly 2–3. To je 5,6×, ale 95% interval
  je 2,2–11,4×. Na Lake Run by porazila 2× Luck Potion I asi od **5,1×** (test). Do té doby platí wiki a doporučení se nemění; chce to víc
  náhozů s dvojkou.
  **Neznáme:** skutečné EXP za 5★, délky u jiných obtížností než Expert, přechod mezi zónami Moray (počítáme 25 s, výměna návnady 4 s).
- Řazení jako v Rybách (hvězdy, „× vzácnější“, jméno). URL `tab=guides`.
- Na mobilu se 7 záložek hlavičky nevejde: pruh záložek se posouvá do strany, aktivní se posune doprostřed, okraje se rozmazávají.

## Záložka Timery

- Herní odpočty v `web/src/timers/`: maso od Sida (Aquayama) 7 dní (od 2026-12-21 podle hráče; dřív 10 dní podle archivu fishao.cz),
  Bob (Rio Tropical) 7 dní (neoficiální přepisy wiki),
  továrna na nábytek 2 dny (ověřeno uživatelem, bez popisku). Odpočet běží od kliknutí na „Vybráno“, čas jde ručně upravit.
- Všechny timery počítají přesně od kliknutí (Sid 7 × 24 h, Bob 7 × 24 h, ověřeno uživatelem), žádné
  zaokrouhlování na herní dny / půlnoc UTC.
- Uloženo v `fishdex:timers:v1` → `{ version, collectedAt: { [id]: epochMs } }`, mimo export progresu, ale se synchronizací deníku.
- URL `tab=timers`.

## Záložka Aktuální

- Inspirace přehledem fishao.net/wiki: Teď berou (zbývá), Brzy začnou (do 24 h), Sezóna končí
  (dní včetně dneška + poslední den), Sezóna začne (za kolik dní + od kdy). Počítá se jen z dat
  (`web/src/current/current.ts`, testy proti přehledu fishao.net), nic se nestahuje za běhu.
- Filtry: Skrýt chycené (`chide=1`), **Jen co můžu chytit** (výchozí zapnuto, `cown=0` = vypnuto) a Oblasti
  jako multi-výběr (`carea=laketown,club`, NEBO; starý odkaz s jednou oblastí platí dál); URL `tab=current`.
  Klik na řádek otevře detail.
- „Jen co můžu chytit“ (`state/catchable.ts`, stejné v Trhu i v Kam dnes na ryby): ryba z Backyardu jen s `bred`, z Clubu, Lucky Raft a Jahniho ryby z Palm Islandu jen s `unlocked`
  (Barracuda bere i jinde, takže zůstane), ryba za fosilie jen se všemi pěti fosiliemi a ryba z továrny jen s kompletním setem
  nábytku (`collectionDone`, přání uživatele 2026-12-25).
  Jinde se tyhle ryby nechytají, takže bez toho stavu je skryje celé.
- Mockup: `prototypes/b-aktualni/`.

## Záložka Trh

- Dnešní ceny ve Fish Marketu z fishao.net/wiki/market. **fishao.net blokuje automatické požadavky** (Cloudflare,
  HTTP 403 i z Workeru), proto je **nahrává správce uživatelským skriptem** `web/public/fishdex-market.user.js`
  (Tampermonkey, instalace z `<Pages>/fishdex-market.user.js`): když správce sám otevře stránku trhu, skript vezme
  `/wiki/market/__data.json`, který prohlížeč stejně načte, a pošle ho na `POST /market/submit` s klíčem
  `MARKET_SUBMIT_KEY` (`wrangler secret`, nikdy v repu; v skriptu se zadá při prvním spuštění). **Ceny se mohou měnit
  i během dne** (zjištění uživatele, 2026-12-14), proto skript pošle ceny při otevření a pak **každou hodinu**, dokud je
  stránka otevřená (po zavření nic neběží); znovuotevření do 55 min od odeslání neposílá, menu „poslat ceny teď“ pošle vždy.
  Stačí nechat kartu trhu otevřenou (normální prohlížeč, žádný headless).
  Blokaci NIKDY neobcházet (podvržený User-Agent, headless prohlížeč, proxy, jiné IP); ceny z Firestore
  fishao-tracker.cz (App Check) taky ne.
- Worker (`worker/src/market.ts`: SvelteKit devalue, čte se jako JSON, nic se nespouští) drží ceny v D1 (`market`,
  řádek na každou změnu cen, 90 dní). Odpověď na odeslání hlásí ceny mimo 1,2–1,95× našeho základu
  (`worker/src/market-base.json` z `build-data.ts`) a neznámá id: kontrola vzorce na všech rybách. Web: `GET /market`
  → `{ seenAt, checkedAt, prices: { <fishao.net id>: [cena, zářivá, % od včera] } }`, párování přes `Fish.netId`.
  Hodinový cron cen (`refreshMarket`, ručně `POST /admin/market/refresh`) je v kódu, ale **vypnutý** (`MARKET_CRON` není ve `wrangler.toml`):
  2026-12-14 znovu zkoušen, Worker dostal od fishao.net **HTTP 403** (obyčejný požadavek z PC přitom 200), takže
  blokují Cloudflare Workery. Hodinové ceny nosí jen userscript. Nezměněné ceny jen posunou `checked_at`. Bez cen Trh řekne „zatím nemáme“. Lístek ukazuje jen **den** cen („Ceny ze dne …“,
  podle `checkedAt`), žádný čas; když nejsou z dneška, upozorní na to.
- Vzhled jako záložka Ryby: vlevo rejstřík **Lokace** (`AreaIndex` s `countOnly`: jen počet ryb, jedna oblast nebo
  místo, `marea=laketown` / `marea=laketown:Trout Farm`; na mobilu výběr nad kartami). Rejstřík **drží při scrollu**
  vedle karet (`sticky`, vlastní posuvník, vybraný řádek se v něm odroluje do záběru, končí s kartami, ne přes patičku)
  a zóny A–H ukazuje jen pod vybraným Palm Islandem / Moray turnajem (`foldZones`; rejstřík v Rybách beze změny).
  Mockup: `prototypes/e-trh/` (varianta A). Nahoře lístek s datem cen
  a přepínač obchodní ceny, pod ním hledání podle jména (`mq=`, stejné jako v Rybách), Jen co můžu chytit (výchozí
  zapnuto, `mown=0`), Jen co teď bere (`mnow=1`). Pořadí pevné jako v Rybách (hvězdy, „× vzácnější“, jméno), bez volby řazení a bez
  cenového filtru (rozhodnutí uživatele). Pak **velké karty** (`market/market.ts`, `MarketView`): obrázek, jméno,
  hvězdy, oblast, dnešní cena velkým písmem, zářivá, obchod. Změnu „od včera“ ani odhad rozpětí Trh neukazuje.
  URL `tab=market`.
- **Obchodní cena** = podíl z **horní hranice našeho odhadu** `Fish.price.max` (u zářivé z 3× max), ne z dnešní
  ceny (rozhodnutí uživatele), pro obchod mezi hráči; `tradeOf` v `market/trade.ts`. Výchozí zapnuto na 90 %,
  jde vypnout a změnit (1–200 %). Uloženo v `fishdex:prefs:v1` (`trade: { on, pct }`), ne v URL.
  Na kartě pravý sloupec vedle dnešní a zářivé ceny (štítek „90 %“ na dělicí čáře), i u karet „Dnes bez ceny“;
  v detailu u řádku odhadu ceny. Dnešní cena (i zářivá) na kartě je **zelená**, když je aspoň obchodní cena
  (prodej na trhu se vyplatí), **červená**, když je pod ní (`--color-rise` / `--color-danger`). Jen barva, bez šipek
  (rozhodnutí uživatele); čtečka dostane text „prodej se vyplatí / nevyplatí“.
  Přepínač „Jen co můžu chytit“ v Trhu řeší jen zámky (Backyard, Club, Lucky Raft). Hodinu a sezónu řeší zvlášť
  **Jen co teď bere** (`mnow=1`, výchozí vypnuto, `bitesNow` z `current/current.ts`, herní čas UTC, minutové
  tikání `hooks/useNow.ts` jen když je zapnutý); platí i pro počty v rejstříku. Dlaždice počítají celý den.
  Filtr **Jen v plusu** (`mplus=1`, `inPlus` v `market/market.ts`): jen ryby, jejichž dnešní (obyčejná) cena je aspoň
  obchodní cena; ukáže se a platí jen se zapnutou obchodní cenou.
- **Kam dnes na ryby** (`market/profit.ts`, `BestSpots`), úplně nahoře v Trhu jako **sbalitelná lišta** (výchozí sbalená:
  jeden řádek s nejlepším tipem; rozbalení si pamatuje `fishdex:prefs:v1` → `bestOpen`, ne URL). Rozbalená: 4 dlaždice s nejlepšími kombinacemi
  lokace (i místa a zóny) × návnada (těsto, rostlinná, nástraha, hmyz) podle **výnosnosti** (na webu nikdy „ROI“),
  pod nimi čistý zisk na nához. Klik na dlaždici = filtr dlaždice (`marea=` + `mbait=Vegetal`): karty i počty v
  rejstříku Lokace jen z ryb, ze kterých se počítá (ta návnada, dnes v sezóně, u mola/člunu/voru/za plotem i volná
  voda oblasti); řádek nad kartami s „Zrušit výběr dlaždice“, znovu klik na dlaždici taky zruší. „Zobrazit všechny“ otevře modal (`Modal`) s tabulkou
  jen s lokací, návnadou a výnosností. Model uživatelovy tabulky (ověřeno 2026-12-03, test proti `fixtures/profit-table-2026-12-03.json`):
  šance ryby = váha hvězd (oficiální wiki, viz Nejlepší návnada; tabulka měla váhy fishao-tracker.cz) × faktor / max(1, Σ faktorů ryb se stejnými hvězdami v té vodě na tu
  návnadu), hodnota náhozu = 0,85 × Σ šance × dnešní cena, náklad = návnada za kus (rostlinná 79/40, nástraha 150/25,
  hmyz 150/20, těsto 0; od uživatele) + 5,25 FB (pevná částka z tabulky), výnosnost = (hodnota − náklad) / náklad.
  Molo, člun, vor a za plotem = volná voda oblasti + ryby místa (jako tracker i tabulka, jinak než filtry Ryb);
  farma, pyramida, továrna, nádrže a zóny jen svoje ryby. Jen ryby **v sezóně** dnešního dne UTC (rozhodnutí
  uživatele; tabulka počítá celý rok), denní doba ani pruty se nepočítají, „Jen co můžu chytit“ po oblastech
  (Backyard `bred`, Club a Lucky Raft `unlocked`). Čísla tabulky se nereprodukují: bere jiné „průměrné“ ceny
  (komunitní ceník trackeru?), ne dnešní z fishao.net. Shody, které na cenách nezávisí, sedí všechny.
- Ryba bez dnešní ceny zůstane jako čárkovaná karta „Dnes bez ceny“ na svém místě v pořadí.
  Detail ryby: řádek „Dnes na trhu“ (cena, zářivá, obchod) vedle odhadu `Fish.price`.
- Poslední odpověď API v `fishdex:market:v1` (mimo export), nové ceny se stahují nejdřív po 15 min a jen když je
  otevřený Trh nebo detail ryby.

## Synchronizace deníku (rozhodnutí uživatele 2027-01-01)

- **Jedno tlačítko „Synchronizovat“** v hlavičce (na mobilu v Nastavení) a v Hráči › Můj zápis (`SyncPanel`), místo dřívějších dvojic
  „Převzít / Poslat“. Ukládá **celý deník** (ulovené, zářivé, za domem, odemčené vč. ovoce, fosilie, nábytek, data úlovků) a **timery**,
  soukromě: nikdo jiný ho nevidí a s veřejným zápisem nesouvisí. Nastavení (jazyk, vzhled, pásmo, obchodní cena) se nesynchronizuje.
- Nic neodejde před prvním kliknutím (nepřihlášený: dialog › „Přihlásit přes Discord a synchronizovat“, po návratu pokračuje samo,
  `sync` v `fishdex:login:v1`). První klik oba deníky **sečte, nic neodškrtne**. Pak jde vše samo, i odškrtnutí: odeslání 3 s po změně,
  novinky z jiných zařízení při otevření, návratu na stránku (nejdřív po 60 s) a po kliknutí.
- **Nikdy se na nic neptá**: `merge3` porovná obě strany s poslední společnou verzí (`base`); každý stav je ano/ne, takže kdo se od ní liší,
  ten změnil. Datum úlovku = dřívější, timer = pozdější.
- `base` platí jen s deníkem, se kterým byla uložená (`local` = `updatedAt` deníku). Když nesedí (smazané úložiště, jiná karta), zahodí se
  a jen se sčítá. **Bez téhle pojistky by prázdný deník smazal i ten na serveru.**
- Server (`worker/src/save.ts`, tabulka `saves`): `GET /me/save?known=`, `PUT /me/save { base, doc }`, `DELETE /me/save`. Zápis musí říct, nad kterou
  verzí vznikl, jinak 409 a prohlížeč nejdřív sloučí. Nejvýš 1 zápis za 3 s. Ukládá jen známá pole. Zablokovaný účet sync má dál.
- **Při změně schématu progresu** zvednout i `SAVE_VERSION` ve Workeru (hlídá `sync.test.ts`) a přidat nové pole do `cleanSave`, `merge3` i `sameDoc`.
  Starý web novější deník nepřepíše, řekne „načti stránku znovu“.
- „Smazat deník ze serveru“ vypne sync i na ostatních zařízeních (neposílají ho zpátky), deníky v prohlížečích zůstanou.
- Se zapnutým syncem se neukazuje připomínka zálohy. localStorage: `fishdex:sync:v1` (`{ version, owner, at, local, base }`, mimo export).

## Záložka Hráči (dřív Chovatelé)

- Veřejný registr toho, co hráči chovají za domem (`bred`), a **jen se zvláštním zaškrtnutím** v Můj zápis
  (výchozí vypnuto) i ulovených a zářivých ryb. Nic jiného se nezveřejňuje. Vypnutí úlovky na serveru smaže.
  URL `tab=breeders`. Záložka je jen seznam hráčů (nejvíc ulovených nahoře, bez zveřejněných úlovků až za nimi podle
  chovu) + lístek Můj zápis, žádné filtry ani hlavička. Odkaz „Porovnat →“ u přezdívky (jen on, ne celý řádek) otevře porovnání (viz níže).
  Pruh ryb u hráče je jedno tlačítko: otevře modal (`Modal`) s jeho rybami jako kartami z mřížky (FishGrid, větší,
  tvoje stavy, detail nad modalem); žádné přesměrování. Filtr Chovatel v Ryby › Backyard (`area=backyard&breeder=<č. zápisu>`) zůstává.
- **Porovnání** (`vs=<č. zápisu>&vwhat=caught|glow|bred&varea=<oblast nebo oblast:Místo>`, `CompareView`,
  logika `breeders/compare.ts`): můj deník (vždy z localStorage, i bez přihlášení) proti zveřejněnému. Přepínač
  Ulovené / Zářivé / Za domem, pruh jen ty / oba / jen on / nikdo, dvojstránka, od nejvzácnějších. **Po oblastech:**
  skóre všech oblastí, turnajů i jejich míst stejnými pravidly jako obsah deníku (`facets`), klik filtruje; na mobilu
  rozbalovací. Hráč bez zveřejněných úlovků: jen Za domem. Odkaz na vlastní zápis jen řekne, ať ho pošleš kámošovi.
  Mockup: `prototypes/d-porovnani/`.
- Přihlášení přes Discord OAuth, scope jen `identify`. Zobrazuje se **avatar z Discordu a Fishao přezdívka**,
  nikdy Discord jméno ani **Discord id** (dá se přes něj dohledat jméno). Adresa avataru na CDN Discordu id obsahuje,
  proto ho veřejně posílá Worker jako `GET /breeders/<č. zápisu>/avatar?v=…`; adresu z CDN dostane jen hráč sám
  a admin u skrytého zápisu. Přezdívka 3–20 znaků, unikátní bez ohledu na velikost písmen, nepředvyplňuje se.
- Návrat z přihlášení (`#session=…`) web přijme, jen když odpovídá přihlášení začatému v tomto prohlížeči
  (jednorázový kód v `fishdex:login:v1` = `login=` v návratové adrese, 10 min, `authAnswer`). Jinak by odkaz od cizího
  člověka přihlásil hráče pod cizím účtem.
- Zveřejnění je opt-in (tlačítko). Po zveřejnění se změny `bred` (detail, import) synchronizují samy
  (debounce ~2 s, při chybě čekají ve frontě a odešlou se později). Smazání zápisu i odhlášení jedním klikem.
- Filtr **Chovatel** jen u Backyardu (vedle Za domem: mám / nemám): mřížka jen s rybami toho hráče, kombinuje se
  s ostatními filtry („on má, já ne“ = Chovatel + Za domem: nemám). Dokud se registr nenačte, nezužuje nic.
- Detail ryby z Backyardu: řádek Chovatelé se jmény hráčů (max. 6 + „a N dalších“), jméno = filtr Chovatel.
- Backend `worker/` (Cloudflare Worker + D1): `GET /breeders`, `/auth/login|callback`, `GET|PUT|DELETE /me`,
  `GET /breeders/:id/catches`, `POST /breeders/:id/report`, `/admin/*`, a pro Trh `GET /market` + `POST /market/submit` (viz Záložka Trh).
  Seznam nese jen počty úlovků (`counts`), samotné
  ryby se stahují po jednom hráči. Server přijme jen ID ryb z Backyardu (`worker/src/backyard.json`) a u úlovků jen známé
  ryby (`worker/src/fish.json`; oba generuje `build-data.ts` z `data/`), CORS a návrat z přihlášení jen Pages (localhost v produkci ne), rate limit zápisů a nahlášení.
- Moderace: nahlášení, po 3 nahlášeních od různých účtů se zápis sám skryje; admin (`ADMIN_IDS` ve Workeru)
  skryje / obnoví / smaže / zabanuje přímo v záložce.
- Uložené na serveru: Discord id, hash avataru, přezdívka, ID ryb za domem, časy, (opt-in) ID ulovených a zářivých a po Synchronizovat
  soukromý deník s timery. Popsané v patičce („Co ukládáme“).
- localStorage: `fishdex:session:v1` (token, mimo export), `fishdex:breeders:v1` (zveřejněno, fronta změn).
  `fishdex:progress:v3` se kvůli tomu nemění. Bez dostupného API nefunguje tahle záložka (Trh jen ukáže odhad).
- Client Secret Discordu jen ve `wrangler secret`, nikdy v repu ani v kódu webu. API URL přes `VITE_API_URL`.
- Zveřejněné seznamy (`planSync`, `planCatches`): se zapnutou synchronizací deníku ho následují (až je deník srovnaný se serverem,
  `RegisterMode`). Bez ní se posílá, jen když server drží to, co tento prohlížeč naposledy poslal; jinak se neodešle nic a lístek
  odkáže na Synchronizovat. Když na serveru ještě deník není, první synchronizace přidá i to, co je v registru.
- Lokálně bez Cloudflare: `worker/test/dev-server.ts --seed` (stejná aplikace nad node:sqlite, falešný Discord),
  web s `VITE_API_URL=http://localhost:8787`. Bez `VITE_API_URL` záložka jen řekne, že registr není zapnutý.
- Mockup: `prototypes/c-chovatele/`.

## Záložka Hráči online (jen pro admina)

- Kdy je na serveru nejmíň lidí: Worker (`worker/src/online.ts`) každou celou hodinu (cron `0 * * * *`) jedním požadavkem přečte
  `https://www.fishao.net/online` → `{"online": 560}`, ze kterého bere číslo úvodní stránka hry. `robots.txt` nic nezakazuje a z PC vrací 200
  (2026-12-26). **Z Cloudflare Workeru zatím neověřeno**; když odpoví 403, blokaci neobcházet (jiná IP, falešný User-Agent, headless).
- Záložka `tab=online` (poslední, osmá) je vidět jen s `me.admin` (`PUBLIC_TABS` × `TABS`); ostatní odkaz pošle na Ryby. Skrytí v UI není
  ochrana, data hlídá Worker. Ovládání hlavičky je nahoře vedle názvu (vedle záložek se nevejde).
- Stránka (`OnlineView`, výpočty `web/src/online/online.ts` + testy): období `odays=7|90|0` (výchozí 30 dní, 0 = vše), tři nejklidnější a nejrušnější
  měření za sebou (až když je změřená každá hodina dne), nejklidnější den v týdnu (až po celém týdnu), sloupce podle hodiny, mapa den × hodina
  („Ukázat čísla“), průběh (do 31 dní po hodinách, pak denní průměr), tabulky pod grafy. Hodiny v pásmu z hlavičky, posun podle data měření
  (letní čas). **Nuly se nepočítají** (server neběžel), mezera v měření přeruší křivku. Barvy grafů `--chart-*` v `tokens.css`.
- Lokálně: `worker/test/dev-server.ts --seed` přidá vymyšlené počty (`ONLINE_DAYS=45`), admin přes `/dev/as?id=<ADMIN_IDS>`.
- D1 `online`: řádek na hodinu (`at`, `players`, nebo `error` u nepovedené hodiny), nemaže se.
- `GET /admin/online?days=90` jen pro `ADMIN_IDS` (jinak 401 / 403): `{ samples: [[hodina, počet]], failed, last }`. Podle hodin dne je
  seskupí až web, v pásmu z hlavičky. Do `data/` ani do veřejné části webu tohle číslo nepatří.

## Načíst ze hry (ruční import logu, rozhodnutí uživatele 2027-01-01)

- Hráč po hraní sám vybere `packets.log` (i `packets.old.log`) v dialogu „Načíst ze hry“ (hlavička, lišta Můj inventář; `GameImport`,
  logika a testy `web/src/game/log.ts`). Vedle hry nic neběží, soubor se čte jen v prohlížeči. Parser je společný s mostem
  (`bridge/parse.mjs`, typy `parse.d.mts`): login ani `protect_key` se nikdy neparsují. Provozovatel se ke čtení logu zatím nevyjádřil, dialog to říká.
- Nejdřív náhled (nové ulovené / zářivé / za domem / Lucky Raft se jmény, inventář), zapíše se až po kliknutí; jen zaškrtává, toast s Vrátit.
  Opakované načtení nic nezdvojí. Nabízí vše, co v deníku chybí, tedy i rybu ručně odškrtnutou. Starší log nepřepíše novější inventář.
  Změny před prvním celým výpisem inventáře se nepočítají.
- **Počty z logu, ceny vždy z novějšího zdroje** (`inventoryRows`): Fish Market (`GET /market`), když je `checkedAt` novější než inventář,
  jinak `worth` z logu. Na logu z 27. 12. sedělo 1. 1. jen 11 cen ze 72. Otevřená stránka si ceny obnovuje (nejdřív po 15 min, `useMarket`).
  Lišta ukazuje čas inventáře i den cen; „dnes X %“ jen u ceny z dnešního dne (UTC). Po prodeji ve hře je potřeba log načíst znovu.
- „Jen co mám v inventáři“ vypíná „Jen co můžu chytit“: prodat jde i ryba, kterou teď chytit nemůžu. Log u ryb žádný příznak „neprodejné“ nemá.
- Inventář zůstává v `fishdex:inventory:v1`, ukazuje se i bez mostu, „Zapomenout inventář“ ho smaže. Okno nad hrou je jen s mostem.
- **Most se na webu nenabízí** (`BRIDGE_OFFERED = false` v `game/bridge.ts`): žádný odkaz ke stažení ani „Propojit s hrou“, dokud ho provozovatel
  neschválí. Kdo ho má zapnutý, může pokračovat nebo ho vypnout. Detekci hry nikdy neobcházet ani most nemaskovat.

## Most do hry (`bridge/`)

- Fishao běží jako desktopová appka Adobe AIR (ne v prohlížeči). Klient sám zapisuje protokol jako JSON řádky do
  `%APPDATA%\net.fishao.game\Local Store\packets.log` (při ~16 MB přesune do `packets.old.log`).
  Chrome výběr souboru z AppData blokuje („contains system files“, ověřeno 2026-12-25), proto Node most.
- **macOS** (2026-12-25, na skutečném Macu **neověřeno**): oficiální klient Fishaa pro Mac (dmg z fishao.net) jen pro
  Apple Silicon, nepodepsaný. Kde na Macu leží `packets.log` a jestli ho Mac klient vůbec píše, nevíme. Most zkouší
  (`bridge/paths.mjs`, testy `paths.test.mjs`) `~/Library/Application Support/net.fishao.game/Local Store` (AIR 3.3+),
  `~/Library/Preferences/…` (starší AIR), kontejner sandboxu a každou složku s „fishao“ v názvu; dokud log nenajde,
  hledá znovu a vypíše, kde hledal (`--dir` přebije). Stav v `~/Library/Application Support/fishdex-bridge/`.
  Až hráč s Macem potvrdí cestu, zapsat sem.
- `node bridge/fishdex-bridge.mjs` (nebo `start-bridge.cmd`), testy `cd bridge && npm test`.
- **`fishdex-bridge.exe` bez instalace**: `cd bridge && npm install && npm run build:exe` → `bridge/dist/` (v .gitignore,
  ~94 MB, Node SEA: esbuild bundle do CJS + jména ryb z `data/` → blob → postject do kopie `node.exe`). Bez podpisu
  (varování „signature corrupted“ při buildu je očekávané). Most proto nesmí mít top-level `await`.
  Na Macu týž build udělá `bridge/dist/fishdex-bridge` (codesign --remove-signature → postject s `machoSegmentName`
  → ad hoc `codesign --sign -`, bez Apple ID a notarizace) a `fishdex-bridge-macos.zip` (ditto, drží spustitelnost).
  Build musí běžet na systému a CPU, pro který je (kopíruje vlastní node).
  Build staví v `dist/.build` a starý exe přepíše až na konci (běžící most Windows zamyká, build to pak řekne).
- **Pro hráče: GitHub Release** (`.github/workflows/bridge-release.yml`: build na `windows-latest` a `macos-latest` (arm64,
  na Macu i kontrola podpisu a že se spustí), pak jeden release s oběma soubory, návodem a dvěma SHA-256). Spouští ho tag `bridge-v1.2.3` (nebo ručně z Actions s verzí). Web odkazuje na
  `releases/latest/download/fishdex-bridge.exe` / `fishdex-bridge-macos.zip` (`bridgeDownload(os)` v `src/game/bridge.ts`,
  systém odhadne `bridgeOsOf` z prohlížeče, Mac → Mac, jinak Windows): hláška „Most do hry neběží“ pod hlavičkou (jen se
  zapnutým propojením, odkaz a „Jak na to“ pro odhadnutý systém, přepnutí na druhý, „Vypnout propojení“, `BridgeNotice`)
  a v patičce „Most do hry: Windows · macOS“.
  Exe není podepsané (SmartScreen „Přesto spustit“, návod to říká), Mac verze není notarizovaná (Soukromí a zabezpečení
  → „Přesto otevřít“, jako u hry). Chyba v exe
  (obsazený port = most už běží) nechá okno otevřené do Enteru. Log se začne číst až po získání portu.
- **Úlovek** = záběr `protocol.sr.FishingResp` (`fishId` = fishao.net id = `Fish.netId`, `fishLength`, `isShiny`,
  `timestamp`) a hned potom ta ryba v inventáři (`UpdateResp` → `inventory`, `resourceType` 5 = ryba, 22 = zářivá,
  `worth` = prodejní cena). Utečená ryba do inventáře nepřijde, další nához (`StartFishingReq`) záběr zruší.
  Lokace: `EnterLocation.locationId` (fishao.net id lokace), `EnterSublocationReq.id`.
- **Inventář** (dřív „kbelík“, přejmenováno uživatelem; co hráč má a za kolik to hra dnes vykoupí): `UpdateResp` s `inventory` A `charView` (vstup do světa)
  nebo `usersAtLoc` (vstup do lokace) = celý inventář (snímek); ostatní `inventory` = změny s novým počtem
  (`qualityLeft`, 0 = prodáno). Ryby = `resourceType` 5 / 22, `worth` = cena za kus ze hry. `inventory` může být
  `"null"`. Čas řádku logu je UTC. Most drží inventář ve stavu (`inventory: { at, items }`), při prvním spuštění ho
  i s lokací dohledá v obou logech, posílá SSE `inventory` (i v `hello`), API verze 2.
- **Album a chov** (API verze 3): `protocol.api.collections.init.ResponseCollectionsInit` (při přihlášení, `d.list` =
  JSON text všech sbírek) a `…collections.update.ResponseCollectionsUpdate` (jedna sbírka, která narostla, `d.data`).
  Typ 1 = sbírka za každou lokaci, `collected_items_ids` = ulovené ryby (fishao.net id), typ 4 = pět sbírek podle hvězd
  přes všech 615 ryb = **zářivé**. Ověřeno na logu uživatele (2026-12-25): každý úlovek před snímkem je v typu 1, každý
  zářivý v typu 4. Ostatní typy (2 klubové monstra, 3, 6, 7, 8) nejsou alba ryb a přeskakují se. Typ 1 nemá 12 ryb
  (Pirate Cave 7, Mystic Desert 5), ty album nedoplní. **Za domem** = `pondFishes` v `UpdateResp` při vstupu za dům
  (30 z 30 jsou ryby z Backyardu). Most drží `album` a `pond` ve stavu a posílá SSE `album` / `pond` (i v `hello`).
  **Club** odemyká klub, ne hráč (`club_fishes_unlocked` je počet celého klubu) a **Palm Island** v logu nic nemá:
  nesynchronizuje se. **Lucky Raft** (API verze 4): `fishes_available` v `UpdateResp` při vstupu na raft = odemčené
  ryby raftu (u uživatele [75, 804] z 21, potvrdil 2026-12-25, že má odemčené právě ty dvě). SSE `raft` (i v `hello`),
  web zaškrtne `unlocked` jen u ryb, jejichž `unlockArea` je `lucky-raft`.
- Přes `http://127.0.0.1:47613`: `GET /events` (SSE: `hello`, `catch` s `seq`, `location`, `inventory`, `album`, `pond`, `raft`), `POST /ack {upTo}`,
  `GET /status`. Jen Origin Pages + `localhost`/`127.0.0.1`, kontrola Host (DNS rebinding). Nepotvrzené úlovky
  a pozice v logu v `%APPDATA%\fishdex-bridge\state.json`; první spuštění začne od konce logu (`--from-start` od začátku).
  Soubor logu stav pozná podle SHA-256 prvních 64 bajtů (první řádek může být login, surový text se neukládá).
  Vadný nebo přerušený požadavek most nesmí shodit (`server.test.mjs` spouští skutečný most nad falešným logem).
- **Pravidla (aby to nebyl cheat):** jen čtení souboru, který hra sama píše. Parsují se JEN povolené typy zpráv;
  login (`sid`) ani `FishingRsltReq` (`protect_key`) se nikdy nečtou ani neposílají. Nikdy neodchytávat síťový
  provoz, neupravovat SWF, nečíst paměť hry, nic neautomatizovat, nic neposílat hře ani jejímu serveru.
- **Riziko pro hráče** (2026-12-25): hra má vlastní detekci cizích programů a provozovatel most neschválil. Proto je varování
  u odkazu ke stažení (`game.risk`, `game.footRisk`) a v `bridge/README.md` (= text releasu); bez jeho souhlasu ho neodstraňovat.
  Most před hrou nikdy neschovávat (přejmenování procesu apod.).
- **Web** (`src/game/`): přepínač „Propojit s hrou“ v hlavičce vedle Zálohy (`fishdex:prefs:v1` → `game`, výchozí
  vypnuto; stav textem: propojeno / most neběží / v jiné kartě, tečka jen opakuje). `useGameBridge` = EventSource
  na most, úlovky po dávkách (250 ms) → `addGameCatches` (jen zaškrtává `caught`, u zářivé jen `caughtGlowing`,
  nikdy neodškrtne, `caughtAt` = čas úlovku ve hře) → `POST /ack`. Toast „Ze hry · …“ s Vrátit, víc najednou
  „Ze hry: N nových zápisů“. Připojená je vždy jen jedna karta (Web Locks `fishdex:game-bridge`). Ryba, kterou
  už mám, nic nezmění a toast neukáže. Z Pages (https) na `127.0.0.1` se Chrome jednou zeptá na přístup k zařízení.
  Album a rybník (`GameSync`, `addGameSync`): jen zaškrtávají `caught` / `caughtGlowing` / `bred` (bred jen u ryb
  z Backyardu), nic neodškrtnou, `caughtAt` se nevyplní (čas neznáme). Zapíše se jen to, co hra přidala od minula:
  už zapsaná fishao.net id drží `fishdex:inventory:v1` → `applied` (`{ caught, glowing, pond, raft }`), takže Vrátit nebo ruční
  odškrtnutí platí, dokud hra nepřidá další. Album a rybník, které přijdou spolu, mají jeden toast „Ze hry: N nových
  zápisů“ s Vrátit (dávka 250 ms) a ten má přednost před toastem „Propojeno s hrou“. Změny `bred` jdou dál do registru
  hráčů jako každá jiná.
  `VITE_BRIDGE_URL` jen pro lokální testy (most s `--port`), produkce vždy `127.0.0.1:47613`.
- **Můj inventář v Trhu** (mockup `prototypes/g-inventar/`, schváleno 2026-12-25; z mostu i z ručního importu): sbalitelná lišta
  pod Kam dnes na ryby (`fishdex:prefs:v1` → `invOpen`), sbalená = počet ryb, součet FB, „prodej se vyplatí u X z Y“
  a stav mostu; rozbalená = tabulka od největší sumy (`market/inventory.ts`, `InventoryTable`). Cena = `worth` ze hry
  přesně, nebo novější cena z trhu (viz Načíst ze hry). **Barva jako v Trhu**: zelená = aspoň obchodní cena (u zářivé 3×), červená = pod ní, bez obchodní ceny bez
  barvy. **Text** „dnes X % · draze / běžně / levně“ = `worth` proti normální hodnotě ryby (1,5× základ =
  `price.max` / 1,95 × 1,5; ≥ 110 % draze, ≤ 90 % levně). Filtr **Jen co mám v inventáři** (`minv=1`, jen když
  inventář známe, platí i pro rejstřík). Karta ryby, kterou mám: štítek ×počet (✦×n zářivé), „ZE HRY“ (cena z logu) nebo
  „MÁŠ U SEBE“ (cena z trhu) na tečkované čáře, „dnes X %“ a „celkem“. Detail ryby: řádek „V inventáři“.
  Poslední inventář a úlovek v `fishdex:inventory:v1` (`{ version, inventory, last }`, mimo export), ostatní karty
  ho dostanou přes `storage`; most neběží → „most neběží · stav z HH:MM“ (čas zařízení).
- **Okno nad hrou** (`useOverlay`, `GameOverlay`): Document Picture-in-Picture, jen Chrome / Edge na počítači (bez
  podpory se tlačítko „Otevřít nad hrou“ neukáže). Poslední úlovek s cenou a verdiktem, souhrn, zhuštěná tabulka.
  Styly se zkopírují ze stránky (+ `<base>`, ať sedí relativní URL), `data-theme` a `lang` se přenášejí průběžně.
  Vypnutí propojení okno zavře.

## Časové pásmo

- Časy ryb v datech jsou herní čas = **UTC** (ověřeno proti fishao.net). V hlavičce jde vybrat
  Podle zařízení nebo pevné pásmo UTC−12 … UTC+14 včetně půlhodinových (bez letního času), v závorce
  max. 3 města, která v tu chvíli mají daný posun (`time/cities.ts`, letní čas je přesune).
  Volba „Česko“ v seznamu není: dokud uživatel nic nevybere, platí český čas (`Europe/Prague`)
  a ve výběru je označené jeho aktuální pásmo (UTC+1 / v létě UTC+2). Uloženo v `fishdex:prefs:v1`
  (`zone`: `Europe/Prague`, `device` nebo `UTC+05:30`; starší uložené IANA id dál platí).
- Test v `current.test.ts` ověřuje převod pro každou rybu, každé nabízené pásmo a každou minutu dne.
- Převod je na jednom místě (`localizeFish` v `App.tsx`): karty, detail („(Praha)“) i filtr hodiny
  pracují v zvoleném pásmu. Sezóny se počítají podle data v UTC. Timery zůstávají v čase zařízení.

## Progres uživatele (localStorage)

- Progres je per prohlížeč a zařízení, dokud hráč neklikne na Synchronizovat (viz Synchronizace deníku).
  Každý návštěvník vidí jen svůj.
- Schéma: `fishdex:progress:v3` → `{ version, updatedAt, fish: { [id]: { caught, caughtGlowing, bred?, unlocked?, fossils?, caughtAt? } }, furniture: { [id]: { owned, ownedAt? } } }`.
  v1 (bez `furniture`) a v2 (bez `fossils`) se migrují, starý klíč zůstává jako záloha.
  `bred` jen u ryb z Backyard, `unlocked` jen u ryb z Clubu, Lucky Raft a Jahniho ryb, `fossils` (kousky A–E, seřazené,
  nikdy prázdné) jen u ryb za fosilie. Sloučení importu kousky sjednotí.
  Ukládej jen ryby s aspoň jedním `true`.
- Při změně schématu přidej migraci z předchozí verze, nikdy data tiše nezahazuj.
- Pokud localStorage není dostupný (anonymní režim, blokace), web musí
  fungovat dál a zobrazit nenápadnou hlášku, že progres se neuloží.
- Export: stáhne `fishdex-progress-YYYY-MM-DD.json`. Import: validuj
  strukturu, ukaž náhled (kolik ryb) a nabídni Sloučit / Nahradit.
- Nenápadná připomínka zálohy: po prvních ~20 chycených rybách a pak
  jednou za čas ukaž hint „Zápisy z deníku jsou jen v tomto prohlížeči — stáhni si zálohu".
  Musí jít trvale skrýt.
- ID ryb v progresu = `id` z `data/fish.json`. Ryba, která v datech už není,
  zůstane v progresu uložená, jen se nezobrazí.
- Stav filtrů v URL query, ať jde odkaz sdílet.

## Designový směr

Koncept: **terénní deník rybáře / muzejní katalog** — ne SaaS dashboard.
Pozadí je jednotný světle modrý papír s jemným přechodem (bez textury), tmavý
režim = noční deník. Ryby jako vlepené exponáty s razítkem ULOVENO. Zářivé varianty = bioluminiscence (jemná záře, ne neon).

Tokeny (výchozí návrh, doladit podle obrázků ryb):
- Fonty (schváleno): **Alegreya** (nadpisy, jména ryb, poznámky kurzívou)
  + **Schibsted Grotesk** (data). Žádné ručně psané písmo. NIKDY Inter, Roboto, Arial.
- Barvy definuj jako CSS custom properties v OKLCH na `:root`, s dark mode.
- Rarity mají vlastní barvy, ale nespoléhej jen na barvu — i ikona/text.
- Spacing škála: 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64 / 96.

### Zakázané vzory (generický AI look)

- fialovo-modré gradienty, glassmorphism všude, neonové glow na všem
- vycentrovaný hero s „badge" pillem nad nadpisem
- mřížka 3 stejných karet s emoji/lucide ikonou nahoře
- shadcn komponenty v defaultním vzhledu
- `rounded-2xl` + `shadow-lg` na každém prvku
- generické texty typu „Discover", „Unlock", „Seamless"
- dekorativní animace bez funkce

Místo toho: asymetrie, výrazná typografická hierarchie, hustá ale čitelná
data (je to nástroj — uživatel chce rychle najít rybu), detaily z herního
světa (měřítko, štítky, razítko „ULOVENO").

## Workflow

- Před větší UI změnou nejdřív navrhni plán a počkej na schválení.
- Po každé UI změně udělej screenshot přes Playwright MCP na 1440 px
  a 375 px a sám zkontroluj: přetékání, kontrast, zarovnání, prázdné stavy.
- Testuj prázdné a extrémní stavy: ryba bez obrázku, dlouhé jméno,
  0 výsledků filtru, 100 % chyceno.
- Přístupnost: ovládání klávesnicí, viditelný focus, `aria-pressed`
  na togglech chycení, kontrast min. WCAG AA.
- Výkon: obrázky lazy-load, ve webp, mřížka plynulá i s 300+ rybami.
- Commituj po malých funkčních krocích s popisnou zprávou.

## Komunikace

- Odpovídej česky, kód a názvy v angličtině.
- Když si nejsi jistý daty nebo zadáním, zeptej se — nehádej.