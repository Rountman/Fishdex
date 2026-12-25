# Fishdex most do hry · Fishdex game bridge

**[Česky](#česky)** · **[English](#english)**

---

## Česky

Fishdex most je malý program pro Windows, který propojí hru **Fishao** s rybářským deníkem
**[Fishdex](https://rountman.github.io/Fishdex/)**.

### Co umí

- **Úlovky se zapíšou samy.** Chytíš rybu ve hře a v deníku se zaškrtne jako ulovená. Zářivá ryba se zapíše
  zvlášť jako zářivá. Nic se nikdy samo neodškrtne a každý zápis jde v deníku vrátit.
- **Album ze hry.** Po přihlášení do hry se do deníku doplní všechny ryby, které máš ve hře v albu, ulovené
  i zářivé, i ty, co jsi chytil dřív, než jsi most měl.
- **Ryby za domem.** Když ve hře vejdeš za dům, ryby z tvého rybníka se v deníku označí „mám za domem“.
- **Lucky Raft.** Když ve hře vstoupíš na Lucky Raft, ryby, které tam máš odemčené, se v deníku označí „odemčeno“.
- **Můj inventář s cenami.** V záložce Trh uvidíš ryby, které máš u sebe, a přesně za kolik je hra dnes vykoupí.
  Zelená cena = prodej na trhu se vyplatí, červená = víc dostaneš od hráče.
- **Okno nad hrou.** Malé okno, které zůstane nad Fishaem: poslední úlovek s cenou a celý inventář.
  Umí to jen Chrome a Edge.

### Co potřebuješ

- Windows a Fishao jako aplikaci pro počítač.
- Prohlížeč. Na okno nad hrou Chrome nebo Edge, zbytek funguje v jakémkoli.

### Jak na to

1. Stáhni **`fishdex-bridge.exe`** dole v sekci *Assets* a spusť ho. Instalace není potřeba.
2. Soubor není podepsaný, Windows proto napíše **„Systém Windows ochránil váš počítač“**.
   Klikni na **Další informace → Přesto spustit**.
3. Nech okno mostu otevřené, klidně za hrou nebo minimalizované.
4. Otevři [Fishdex](https://rountman.github.io/Fishdex/) a v hlavičce klikni na **Propojit s hrou**.
5. Chrome se jednou zeptá na **přístup k zařízením v místní síti**. Povol to, jinak se web k mostu nedostane.

Hotovo. V hlavičce Fishdexu svítí **Hra: propojeno** a v okně mostu se u každého úlovku objeví řádek s ✓.
Okno nad hrou otevřeš v **Trh › Můj inventář › Otevřít nad hrou**.

### Je to bezpečné? Není to cheat?

Most **jen čte soubor, který si hra sama ukládá** na tvůj disk
(`%APPDATA%\net.fishao.game\Local Store\packets.log`). Z něj si vezme jen úlovky, inventář, album, rybník za domem, odemčené ryby na Lucky Raftu a lokaci.

- Do hry nesahá a nic jí neposílá.
- Nečte heslo ani přihlášení.
- Nic neautomatizuje: nenahazuje, nechytá, neprodává.
- Nic neposílá na internet. Data jdou jen do Fishdexu otevřeného v prohlížeči na tomtéž počítači.

### Dobré vědět

- Při úplně prvním spuštění začne most číst úlovky od teď. Starší ryby doplní album, jakmile se přihlásíš do hry.
- Když nějakou rybu z alba v deníku odškrtneš nebo zápis vrátíš, most ji znovu nezaškrtne (jen ryby, které ve hře přibudou).
- Ryby z klubu a Jahniho ryby na Palm Islandu se odemčené samy nezapíšou: hra v logu neříká, které máš odemčené.
- Když je Fishdex zavřený, úlovky na most počkají a zapíšou se, až deník zase otevřeš.
- Když most neběží, po dalším spuštění dočte log od místa, kde skončil.
- Inventář se ukáže, jakmile ve hře vstoupíš do světa nebo do jiné lokace.
- Propojená je vždy jen jedna karta Fishdexu. Ostatní ukážou „Hra: v jiné kartě“.

### Když něco nejde

- **„Port 47613 je obsazený“**: most už běží v jiném okně. Stačí jeden.
- **Na webu svítí „Hra: most neběží“**: zkontroluj, že je okno mostu otevřené. Pak v Chromu klikni na ikonu vlevo
  od adresy, otevři nastavení webu a povol přístup k místní síti.
- **Antivirus exe zablokoval**: nepodepsané programy občas hlásí, i když jsou v pořádku. Jestli si chceš být jistý,
  porovnej SHA-256 staženého souboru s tím pod návodem.
- **Inventář je prázdný**: ve hře přejdi do jiné lokace.

### Ukončení a odinstalace

Most ukončíš zavřením jeho okna. Odinstalace: smaž `fishdex-bridge.exe` a složku `%APPDATA%\fishdex-bridge`
(je v ní jen to, kde most v logu skončil, a poslední inventář).

---

## English

The Fishdex bridge is a small Windows program that links the game **Fishao** with the fishing journal
**[Fishdex](https://rountman.github.io/Fishdex/)**.

### What it does

- **Catches log themselves.** Catch a fish in the game and the journal ticks it as caught. A shiny fish is logged
  separately as shiny. Nothing is ever unticked by itself, and every entry can be undone in the journal.
- **Your album from the game.** When you log in to the game, the journal fills in every fish in your in-game album,
  normal and shiny, including the ones you caught before you had the bridge.
- **Your backyard fish.** When you enter your backyard in the game, the fish in your pond are marked as bred
  ("I have it behind the house").
- **Lucky Raft.** When you step onto Lucky Raft in the game, the raft fish you have unlocked are marked as unlocked.
- **My inventory with prices.** The Market tab shows the fish you hold and exactly what the game pays for them today.
  A green price means selling on the market pays; red means a player pays more.
- **A window over the game.** A small window that stays above Fishao: your last catch with its price, and your
  whole inventory. Chrome and Edge only.

### What you need

- Windows and Fishao as the desktop app.
- A browser. Chrome or Edge for the window over the game; everything else works in any browser.

### How to set it up

1. Download **`fishdex-bridge.exe`** from *Assets* below and run it. Nothing to install.
2. The file is not signed, so Windows says **"Windows protected your PC"**. Click **More info → Run anyway**.
3. Keep the bridge window open. It can sit behind the game or be minimised.
4. Open [Fishdex](https://rountman.github.io/Fishdex/) and click **Link the game** in the header.
5. Chrome asks once for **access to devices on your local network**. Allow it, or the page cannot reach the bridge.

Done. The Fishdex header shows **Game: linked**, and the bridge window prints a line with ✓ for every catch.
Open the window over the game from **Market › My inventory › Open over the game**.

### Is it safe? Is it a cheat?

The bridge **only reads a file the game itself saves** on your disk
(`%APPDATA%\net.fishao.game\Local Store\packets.log`). It takes only catches, the inventory, the album, your backyard pond, your Lucky Raft unlocks and your location from it.

- It does not touch the game and sends it nothing.
- It never reads your password or login.
- It automates nothing: no casting, catching or selling.
- It sends nothing to the internet. Data go only to the Fishdex page open in a browser on the same computer.

### Good to know

- On the very first run the bridge reads catches from now on. Older fish come in with the album once you log in to the game.
- If you untick an album fish in the journal or undo the entry, the bridge does not tick it again (only fish the game adds later).
- Club fish and Jahni's fish on Palm Island are not marked unlocked by themselves: the game's log does not say which you have.
- While Fishdex is closed, catches wait in the bridge and are logged when you open the journal again.
- If the bridge was not running, it reads on from where it stopped the next time you start it.
- The inventory shows up as soon as you enter the world or another location in the game.
- Only one Fishdex tab is linked at a time. Others show "Game: other tab".

### If something does not work

- **"Port 47613 je obsazený"** (port taken): the bridge is already running in another window. One is enough.
- **The page says "Game: bridge off"**: check that the bridge window is open. Then click the icon left of the address
  in Chrome, open the site settings and allow local network access.
- **Your antivirus blocked the exe**: unsigned programs sometimes get flagged although they are fine. To be sure,
  compare the SHA-256 of your download with the one below these notes.
- **The inventory is empty**: move to another location in the game.

### Quitting and uninstalling

Close the bridge window to quit. To uninstall, delete `fishdex-bridge.exe` and the folder `%APPDATA%\fishdex-bridge`
(it only holds where the bridge stopped in the log and your last inventory).

The bridge window talks Czech for now; the Fishdex page has a CZ / EN switch.

---

<sub>Pro vývojáře / For developers: `node fishdex-bridge.mjs` (Node 24), testy `npm test`,
exe `npm install && npm run build:exe`. Podrobnosti v [CLAUDE.md](https://github.com/Rountman/Fishdex/blob/main/CLAUDE.md#most-do-hry-bridge).</sub>
