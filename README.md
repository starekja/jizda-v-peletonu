# Signály pro jízdu v balíku: Bezpečná jízda nejen na silničním kole (prototyp)

Webový trenažér signálů pro jízdu ve skupině na silničním kole. Gesta rozpoznává webkamera (MediaPipe Pose Landmarker), vše běží lokálně v prohlížeči.

## Stav

- **Fáze 1 – nahrávací režim** (`record.html`): hotovo.
- **Fáze 2 – analýza a klasifikátor** (`tools/analyze.mjs`, `src/classifier.js`, `debug.html`): hotovo.
- **Fáze 3 – lekce** (`index.html`): hotovo.

## Lokální spuštění

Kamera v prohlížeči funguje jen přes `http://localhost` nebo HTTPS, ne z `file://`.

```powershell
node tools/serve.mjs
```

Pak otevři v Chrome nebo Edge <http://localhost:8080/record.html> a povol kameru (ikona kamery v adresním řádku). Při prvním spuštění se z CDN stáhne knihovna MediaPipe a model (~10 MB), potřebuješ internet.

## Nahrávání (fáze 1)

1. Seď tak, aby kamera viděla hlavu, ramena, lokty, zápěstí a boky.
2. Vyber gesto (`1`–`8`), ruku (`L` / `P` / `O`) a stiskni mezerník.
3. Odpočet 3-2-1, pak 3 s nahrávání. Začni v klidové poloze, předveď gesto, vrať se do klidu.
4. Každé gesto 8×: střídej ruce (přepínají se samy), měň rychlost. U „rušivého pohybu“ pokaždé jiný pohyb.
5. Špatný pokus smaž `Backspace`. `Esc` zruší probíhající nahrávání.
6. `E` / tlačítko Export stáhne `recordings.json`. Ulož ho do `data/`.

Nahrávky se průběžně ukládají do IndexedDB prohlížeče, takže obnovení stránky je nesmaže.

## Klasifikátor (fáze 2)

Pravidlový stavový automat (`src/classifier.js`) nad příznaky z `src/features.js`. Všechny délky jsou v **šířkách ramen**, takže nezáleží na vzdálenosti od kamery.

| Signál | Pravidlo |
|-|-|
| Zastavení | zápěstí nad rameny, ruka šla nahoru bokem (nebo je vysoko nad hlavou), drží 150 ms |
| Zpomalení | paže do strany, kmitá svisle (≥ 2 obraty), svislý rozkmit převažuje |
| Díra | paže do strany a **v klidu** 350 ms |
| Koleje | paže do strany, kmitá vodorovně (≥ 2 obraty), vodorovný rozkmit převažuje |
| Jízda ze sedla | „křidélka“: **oba** lokty současně kmitají do stran (≥ 2 obraty každý), ruce zůstávají před tělem |
| Překážka | paže do strany a pak za tělo (hloubka z) nebo zmizí z obrazu |

Začátek gesta (= čas reakce) je první snímek, kdy zápěstí nebo loket opustí klidovou zónu (nebo poskočí ramena). Rozpoznání musí přijít do 1,5 s.

```powershell
node tools/analyze.mjs
```

vypíše rozložení příznaků, prahy odvozené z dat, leave-one-out a matici záměn. `--write` zapíše prahy do `src/gesture-config.js`, `--fps30` simuluje pomalejší kameru.

**Ladění naživo:** <http://localhost:8080/debug.html> (kamera, kostra, hodnoty příznaků, pravidla ✓, výsledek a jistota). Bez kamery jde přehrát nahrávky: `debug.html?replay=all`, `?replay=hole` apod.

## Lekce (fáze 3)

Otevři <http://localhost:8080/> (`index.html`). Lekce má 6 kroků. Trasa vpravo nahoře ukazuje, kde jsi, a na už prošlé kroky se dá kliknout.

1. **Úvod**: zelený nadpis *Signály pro jízdu v balíku*, titulek *Bezpečná jízda nejen na silničním kole*, fotka vlevo (`Media/Uvodni_fotka_2.jpeg`), cíle (Poznat, Zareagovat, Provést), start s kamerou nebo bez ní.
   - **Měření 1 ze 3** (v obou režimech, vlastní obrazovka s fotkou `Media/Uvodni_fotka_1.jpeg`): „Jak jsi si jistý signály při skupinové jízdě?“ (1–5). Pokračovat jde až po výběru.
2. **Kalibrace** (jen s kamerou, asi 10 s, příště asi 7 s):
   - **Záběr:** kontrola, že tě kamera vidí (hlava, ramena, ruce). Boky nejsou nutné, takže jde sedět i na trenažéru. Jakmile tě kamera 1 s vidí, začne odpočet 3-2-1 sám.
   - **Klid:** 4 s měří klidovou polohu (ruce na řídítkách) a zároveň chvění, například při šlapání (zápěstí, lokty, houpání ramen). Podle něj se zvětší klidová zóna. Nikdy ne pod výchozí hodnoty a se stropem, aby šlo gesta pořád rozpoznat. Když se hodně hýbeš, měření se zopakuje.
   - **Ruce do stran:** v předklonu jako na kole obě ruce do stran (jako zpomalení) a zpátky. Z dosahu do strany se přizpůsobí prahy rozpoznávání (70–115 %, referenční dosah 1,3 šířky ramen). Ruce nahoru se neměří, narovnal by ses z předklonu.
   - Dosah se uloží v prohlížeči (`localStorage`, klíč `signaly.calib`, verze 2). Příště se měří jen klid. `C` spustí celou kalibraci znovu.
   - Když zápěstí zdvižené ruky vyjede ze záběru nahoře (notebook blízko), dopočítá se z lokte a zastavení se rozpozná dál (ověřeno na nahrávkách s uměle oříznutým zápěstím: 8/8).
3. **Knihovna**: 6 dlaždic s fotkou, animací, situacemi a popisem pohybu podle `popis-signalu.md`. Klik na fotku (ikona lupy) ji zvětší i s popisem, šipky ←/→ listují, `Esc` zavře. Bez kamery dlaždice ukazují i klávesu signálu.
4. **Nácvik**: signál po signálu, max. 3 pokusy, zpětná vazba, co bylo dobře / co jsem viděl.
5. **Jízda** (pevně 4 min, bez nastavení; odpočet velkými číslicemi vlevo nahoře, jízda skončí přesně ve 0:00):
   - **Měření 2 ze 3** na úvodní obrazovce jízdy (jen před první jízdou): „Jak jistě se teď po nácviku cítíš v signálech?“ Vyjet jde až po výběru.
   - Běží silnice a situace na tebe najíždějí jedna za druhou, první hned po odpočtu. Signál musíš ukázat dřív, než situace projede kolem; další přijede, jakmile předchozí projede (0,4 s). Začíná se vždy pomalu (7 s na signál), po 3 správných v řadě se tempo zrychlí, po 2 chybách v řadě zpomalí (6 stupňů od 7 s do 2,5 s, `RIDE` v `src/situations.js`).
   - Díra a překážka jsou náhodně vlevo nebo vpravo (text i ikona na silnici); frézovaná rýha se kreslí přímo na silnici napříč od kraje ke kraji; s kamerou se kontroluje, že signál ukazuješ rukou na té straně, jinak „✗ Druhou rukou“. Každý signál přijde aspoň jednou za šest úkolů. `Esc` jízdu ukončí.
   - **Měření 3 ze 3** hned po jízdě, ještě před výsledky: „Jak jsi si jistý signály při skupinové jízdě nyní?“
6. **Shrnutí** (bez hlasu): skóre, průměrná reakce, nejrychlejší a nejpomalejší signál, co procvičit, graf reakčních dob, tabulka podle signálů, **Tvůj progres** (jistota na začátku → po nácviku → po jízdě a průběh tempa jízdy), rozbalovací seznam všech bodů trasy, export CSV (`E`). Graf reakcí má body v pořadí jízdy, výška = reakční doba (osa od 0 s nahoru, pomalejší výš, bez reakce úplně nahoře), čárkovaně limit podle tempa. Najetí myší (nebo Tab) ukáže signál, čas a situaci, klik (Enter) otevře seznam bodů trasy a daný bod zvýrazní.

**Bez kamery** se kamera vůbec nespouští (a když na klávesnici přepneš z kalibrace, vypne se). V jízdě vybíráš signál myší ze šesti obrázků gest bez názvu (nebo klávesami `1`–`6`), takže ho musíš poznat podle pohybu. U těchto odpovědí se hodnotí jen *Poznat* a *Zareagovat*, shrnutí to označí. `H` zapíná a vypíná hlas.

Pokusy se ukládají do `localStorage` (klíč `signaly.v1`). CSV má sloupce `self_pre`, `self_mid`, `self_post` (tři měření jistoty) a navíc `level` (tempo 1–6), `limit_ms`, `side` (strana situace L/R) a `hand` (ruka, kterou kamera viděla). Video nikam neodchází.

Rozvržení je laděné na notebook 15,6" (1536 × 730 i 1280 × 620 px v okně prohlížeče): každá obrazovka se vejde bez posouvání.

**Parametry v adrese (testování):**

- `?replay`: test bez kamery. Místo kamery běží klidová nahrávka z `data/recordings.json`, `Shift`+`1`–`6` přehraje skutečnou nahrávku daného gesta přes klasifikátor (u situace vlevo/vpravo nahrávku správnou rukou).

## Nasazení na GitHub Pages

Aplikace je statický web (HTML + ES moduly, bez buildu), takže stačí nahrát složku tak, jak je.

1. Na GitHubu vytvoř repozitář (tady `jizda-v-peletonu`) a nahraj do něj obsah této složky (`index.html` musí být v kořeni):

   ```powershell
   git init
   git add .
   git commit -m "Signály ve skupině"
   git branch -M main
   git remote add origin https://github.com/starekja/jizda-v-peletonu.git
   git push -u origin main
   ```

2. V repozitáři **Settings → Pages → Build and deployment**: Source *Deploy from a branch*, větev `main`, složka `/ (root)`, **Save**.
3. Za 1–2 minuty běží na `https://starekja.github.io/jizda-v-peletonu/`. GitHub Pages jede přes HTTPS, takže kamera funguje.

Poznámky:

- Všechny cesty jsou relativní, takže web funguje i v podsložce `/jizda-v-peletonu/`.
- `data/recordings.json` je potřeba jen pro `?replay` a `debug.html`. Obsahuje jen souřadnice kostry (žádné video), ale pokud nechceš data zveřejnit, smaž ho z repozitáře. Lekce s kamerou ho nepotřebuje.
- `tools/` a `record.html` na webu nevadí, nikde nejsou odkázané.
- Při prvním otevření se z CDN (jsDelivr, Google Storage) stáhne MediaPipe a model, potřebuješ internet.
- Pokud prohlížeč kameru zablokoval, povol ji ikonou kamery v adresním řádku a obnov stránku.

