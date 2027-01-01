# Designová rozhodnutí (fáze 1)

Zvolená varianta: **A — terénní deník** (`prototypes/a-denik/`).
Varianta B (kabinet kuriozit) byla zamítnuta a při úklidu smazána (je v historii gitu, commit fcb2284).

## Schválené úpravy po výběru A

- **Délky se jen zobrazují.** Žádné měřítko ani nic, co vypadá jako posuvník.
  Délka je text (`max_length_label`, při `null` „neznámá“).
- **Za domem (Backyard): stav „mám za domem“** (`bred`). Jde zakliknout jen u ryb,
  které mají v `areas` hodnotu `backyard` (83 ryb). Je nezávislý na `caught`/`caughtGlowing`.
  - Karta: ikonka domku pod ikonkou záře, po zakliknutí poznámka „✓ mám za domem“.
  - Detail: třetí přepínač „Mám za domem“.
  - Filtr „Za domem: Vše / Mám / Nemám“ se ukáže jen při vybrané oblasti Backyard.
  - Obsah deníku u Backyard ukazuje navíc „mám za domem X/83“.
- **Výběr návnad:** tlačítko s panelem (na mobilu bottom sheet), multi-výběr,
  logika NEBO, řazeno podle počtu ryb s počtem u každé návnady. Vybrané návnady
  jsou i jako odebíratelné chipy vedle tlačítka.
- **Obsah deníku začíná položkou „Všechny oblasti“** (výchozí, celkový progres X/615),
  pod ní oblasti, turnaje a Backyard. Na mobilu je to první volba selectu oblastí.
- **Podtitul** „Rybářský deník Fishao“ je ve fontu názvů ryb (ne ručně psaný).
- **Fonty (schváleno):** Alegreya na nadpisy, jména ryb a poznámky (poznámky,
  popisky filtrů a „Zápis“ kurzívou), Schibsted Grotesk na data. Žádné ručně psané
  písmo. Hlavní nadpis zůstává „Fishdex“.

## Rozhodnutí, která uživatel nezadal (k potvrzení)

- Klik na kartu = ulovení, takže detail otevírá zvláštní tlačítko „Zápis“.
- Nechycená ryba = vybledlá kresba v čárkovaném rámečku. Chycená = vlepený lístek
  s páskou a fialovým razítkem ULOVENO. Zářivá = rámeček „noční snímek“ (tmavá voda)
  a ryba svítí. Platí i pro „jen zářivá“ bez normální.
- Pelican Lure, Star Lure, Monster Pond a Furniture Factory nemají český zdroj,
  takže jsou anglicky kurzívou. Překlad se doplní ve fázi 3 (zeptat se).
- Obrázky max. 2× přirozené velikosti (strop se počítá z `naturalWidth`).

## Známé problémy dat pro fázi 3

- 17 obrázků má **bílé neprůhledné pozadí**, i když předávka tvrdí průhlednost:
  allis-shad, asp, bridled-leatherjacket, broad-barred-goby, guapote,
  gulf-signal-blenny, indonesian-speckled-carpetshark, jack-dempsey,
  jaguar-guapote, painted-electric-ray, parrot-cichlid, red-irish-lord,
  redhead-cichlid, sawback-angelshark, southern-bluefin-tuna, stone-loach, sunbleak.
  Na papíře v light mode to schová `mix-blend-mode: multiply`, v dark mode a v zářivém
  rámečku je vidět bílý obdélník. Návrh: v build skriptu odstranit bílou od rohů
  (flood fill). **Zeptat se.**

# Fáze 1b: rozhodnutí, která nebyla v zadání

Rozcestník: `prototypes/index.html`. Každá obrazovka je URL prototypu A,
seznam je v `prototypes/screens.js`, screenshoty v `prototypes/screens/1b/`.

1. **Obrazovka = URL, ne samostatný soubor.** Jeden prototyp s parametry
   (`?view=`, `?dialog=`, `?lang=`, `?progress=all`, `?storage=off`…), ať se 15 kopií
   markupu nerozjede. Stejně se bude chovat i aplikace (stav v URL).
2. **Filtry v URL** (`q`, `area`, `rarity`, `bait`, `status`, `bred`) se zapisují průběžně,
   odkaz jde sdílet.
3. **Desktop: filtry trvale viditelné**, panel se otevírá jen u návnad.
   **Mobil: filtry v jednom bottom sheetu** (tlačítko „Filtry (n)“), návnady jsou
   v sheetu rovnou jako seznam, dole „Zobrazit N ryb“.
4. **Pruh aktivních filtrů** pod filtry: každý filtr jako chip s ×, „Zrušit vše“ od 2 chipů.
   Počet výsledků vpravo („7 z 40“).
5. **Detail:** desktop panel zprava (modal `<dialog>`), mobil přes celou obrazovku,
   ne bottom sheet (detail je dlouhý a sheet by se scrolloval ve dvou vrstvách).
6. **Přehled oblastí** je samostatný pohled (`?view=progress`), otevírá se kliknutím na
   progres v hlavičce („Přehled oblastí“). Tabulka: ulovené, zářivé, za domem (jen Backyard).
   Klik na oblast = filtr. Na desktopu v přehledu schovávám postranní obsah deníku (duplikoval by ho).
   Na mobilu se tabulka láme do bloků.
7. **Záloha** je jeden dialog („Záloha“ v hlavičce, „Exportovat“ v hintu, odkaz v hlášce o úložišti):
   nahoře stažení, dole nahrání. Po výběru souboru náhled (počet ryb, ulovené / zářivé / za domem,
   datum uložení) a dvě velké volby **Sloučit** (výchozí, nic neodškrtne) a **Nahradit** (červeně).
   Sloučení = logické NEBO po polích. Ryby, které v datech nejsou, se uloží a hlásí se počtem.
   Import i export jsou v prototypu funkční nad skutečným souborem.
8. **100 % chyceno:** razítko „Deník kompletní“ v hlavičce + věta, kolik zářivých zbývá,
   fajfky u kompletních oblastí. Žádná animace ani konfety.
9. **Nedostupný localStorage:** čárkovaný pruh pod hlavičkou s „!“ a odkazem na stažení zálohy.
   Hint o záloze se v tom stavu neukazuje (pruh ho nahrazuje).
10. **CZ / EN:** přepínač v hlavičce. Hlavní jméno v zvoleném jazyce, druhé jméno pod ním
    v druhém jazyce (pomáhá hráčům, kteří znají jen jeden název). Návnady a místa v EN jsou
    tokeny z dat, v CZ ze slovníků; bez českého zdroje kurzívou anglicky.
    Názvy oblastí jsou v obou jazycích stejné (vlastní jména z dat).
11. **Hledání:** slova dotazu se hledají v CZ i EN jménu bez diakritiky, prefix/podřetězec,
    u slov od 4 písmen tolerance 1 překlepu („velryba“ najde „Žralok velrybář“).
    Původní „podposloupnost znaků“ byla moc benevolentní.
12. **Placeholder hledání** zkrácen na „Jméno ryby, česky i anglicky“ (na 375 px se nevešel).
13. **Česká typografie:** jednopísmenné předložky v místech mají nezlomitelnou mezeru („z mola“).
14. **Toast** je dole uprostřed, na mobilu přes celou šířku nad spodním okrajem.
15. **Sticker sheet** (`?view=stickers`) ukazuje i chybu dat: bílé pozadí obrázku v zářivém
    rámečku (allis-shad) jako bílý obdélník. Řeší se ve fázi 3.

# Fáze 4–5: změny po schválení

- **Pozadí stránky** (přání uživatele): místo milimetrového papíru jednotná barva papíru
  s jemným svislým přechodem (token `--page-bg`). Přechod jde jen do světlejšího odstínu
  nahoře, dole je přesně `--color-paper`, takže kontrast textu (ladený na papír) platí všude.
  Mřížka zůstala jen v rámečku ryby v detailu (měřítko). Mockupy v `prototypes/a-denik/`
  mají ještě starou mřížku.
- **Fonty hostované lokálně** (`@fontsource-variable/alegreya`, `…/schibsted-grotesk`) místo
  Google Fonts: odstraní blokující požadavek na cizí server (Lighthouse výkon 79 → 95).
- **Mřížka se vykreslí ve dvou krocích**: prvních 40 karet hned, zbytek po prvním snímku
  (`startTransition`). Prvních 8 obrázků se načítá hned, první dva s `fetchpriority=high` (LCP).
- **Odkaz „Přeskočit na seznam ryb“** na začátku stránky (po prvním Tabu), jinak by se
  klávesnicí ke kartám šlo přes 27 zastávek v obsahu deníku.
- **Barva pozadí** (přání uživatele): papír posunut ze šedozelené do světle modré
  (`--color-paper` oklch 0.935 0.045 240, nahoře azurová `--color-paper-top`), lístky a
  mřížka v detailu do studeného tónu; `--color-ink-faint` ztmaven na 0.50 kvůli AA (4.95).
- **Místa jako plnohodnotné filtry** (přání uživatele): v obsahu deníku, ve výběru Oblast
  i v přehledu je pod oblastí odsazené její místo s vlastním progresem (Laketown › farma).
  Výběr místa nastaví i oblast; v pruhu jsou pak dva chipy (oblast, oblast › místo).
- **Počty u filtrů podle ostatních filtrů** (facety): oblasti, místa, rarity, stavy a návnady
  ukazují, kolik ryb by daly s ostatními aktivními filtry (vlastní skupina se nepočítá).
  Prázdné volby jsou zešedlé, ale jdou vybrat. Hlavička a přehled oblastí zůstávají globální.

# UX refresh (větev `ux-refresh`)

Audit podle pravidel mobile-design a ui-ux-pro-max (dotykové cíle, priorita obsahu, plovoucí
prvky). Data, klíče a schéma v localStorage, URL parametry ani model ovládání karty se nemění.

- **Dotykové cíle 44 px** (`--tap-min`, `--tap-gap` v tokens.css), jen pro `pointer: coarse`:
  myš si nechává hustotu deníku. Kulatá tlačítka na kartě zůstávají vizuálně 32 px, plochu
  zvětšuje `::after`; domek/zámek se na dotyku posouvá níž, aby mezi plochami bylo 8 px.
  „Zápis“ je na dotyku celý roh karty 44 px. Textové odkazy rostou pseudoprvkem, ne řádkem.
- **Přehled oblastí znovu z hlavičky**: celé počítadlo (ulovené / zářivé) je tlačítko
  s „Po oblastech →“. Na mobilu se obsah deníku nevykresluje (byl až pod 615 kartami),
  progres po oblastech nese přehled. Na mobilu přehled ukazuje i záložky.
- **Mobil: Nastavení v jednom menu** (jazyk, časové pásmo, režim, záloha); podtitul a
  procenta v hlavičce se na mobilu skrývají (stav nese pruh).
- **Mobil: rychlé filtry nad kartami**: Stav (2 × 2 segmenty) a Oblast jsou mimo panel,
  v panelu zbytek. Tlačítko „Filtry (n)“ počítá jen filtry v panelu.
- **Tlačítko Záloha už není vždy vidět** (dřív „vždy viditelný export“): nad mřížkou karet
  vždy zakrylo roh některé karty. Ukáže se při scrollu nahoru a na konci stránky; nahoře je
  „Záloha“ v hlavičce / Nastavení. Fokus z klávesnice ho vždy zobrazí.
- **Toast ukazuje stav deníku**: „Dánio duhové: zapsána jako ulovená · 5/615“.
- **Čitelnost**: texty na kartě na mobilu 13 px (bylo 12), sezónní data bez `tabular-nums`
  (tečky a pomlčky měly pevnou šířku), pevné px velikosti nahrazeny tokeny, kde existují.

# Zpětná vazba hráčů

- **Nábytek na mobilu** (chyba): obsah kolekcí měl `grid-area: index`, kterou mobilní mřížka nemá, takže
  prohlížeč přidal sloupec a na karty zbylo 99 px z 375. Na mobilu se obsah kolekcí nevykresluje (jako u ryb),
  Stav (3 segmenty) a Kolekce jsou nad kartami, zbytek v panelu. „Filtry (n)“ počítá jen filtry v panelu.
- **Porovnání s jiným hráčem**: `prototypes/d-porovnani/` (schváleno). Záložka Chovatelé → Hráči, odkaz
  „Porovnat →“ u hráče (ne celý řádek, přání uživatele) otevře porovnání, pruh ryb za domem pod řádkem zůstal. Úlovky se zveřejňují jen se zvláštním zaškrtnutím.
  Oproti mockupu: skóre všech oblastí i s jejich místy, na mobilu rozbalovací seznam místo výběru.
- **Záložka Guides** (schváleno 2026-12-25): `prototypes/f-guides/`. Rozsah podle uživatele: jen ovocné kombinace,
  fosilie (odškrtávání A–E) a ryby za sety z továrny; ostatní nápady z wiki (kalkulačka prutu, domácí body, odznaky,
  mise, výbava) zamítnuty. Funwiki smí doplnit, co fishao.net nemá (5 kombinací bez ryby, kousky A–E), se štítkem zdroje.
  Rejstřík vlevo jako v Trhu, na mobilu přepínač nad obsahem; fosilie na mobilu po jedné kartě (A–E po 44 px).
  Oproti mockupu: obrázky ovoce z funwiki místo barevných teček; „Jen co můžu chytit“ (Aktuální, Trh) nově skrývá ryby
  za fosilie bez všech pěti kusů a ryby z továrny bez celého setu (přání uživatele). Na mobilu se pruh 7 záložek posouvá do strany.
- **Můj inventář a okno nad hrou** (schváleno 2026-12-25): `prototypes/g-inventar/` (data v mockupu jsou ukázková).
  „Kbelík“ přejmenován na „inventář“ (uživatel). Barva ceny jako v Trhu (zelená = aspoň obchodní cena), k tomu text
  „dnes X % · draze / běžně / levně“ proti normální hodnotě ryby (doporučení, uživatel souhlasil). Oproti mockupu:
  tabulka je opravdová `<table>` (záhlaví pro čtečky), počet kusů zůstává i na mobilu, overlay má tlačítko i pro zavření.
- **Nejlepší návnada** (schváleno 2026-12-25, bez mockupu): ikonka na kartě ryby a tabulka šancí v detailu. Oficiální wiki šance neuvádí,
  uživatel schválil odhad vzorcem fishao-tracker.cz se štítkem. Ikony z funwiki (na fishao.net scraper dostane 403, neobcházíme).
- **Synchronizace jedním tlačítkem** (schváleno 2027-01-01, náhled v textu, bez mockupu): celý deník a timery soukromě na serveru,
  tlačítko v hlavičce i v Můj zápis místo dvojic „Převzít / Poslat“. Nastavení zůstává pro každé zařízení zvlášť. Ovládání hlavičky je
  kvůli tomu i na širokém monitoru nahoře vedle názvu, ne v řádku záložek.
- **Šance jen z mých ryb** (rozhodnutí uživatele 2027-01-01): nejlepší návnada a tabulka šancí počítají jen ryby bez zámku, odemčené
  a chované. Dřív všechny ryby místa jako wiki.
- **Ruční načtení logu hry** (rozhodnutí uživatele 2027-01-01, bez mockupu): místo mostu vybere hráč `packets.log` sám. Most se na webu
  nenabízí, dokud ho neschválí provozovatel. Počty ryb z logu, ceny průběžně z Fish Marketu.
