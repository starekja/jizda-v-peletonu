# Zadání pro Claude Code: Signály ve skupině (prototyp)

## Kontext

Jsem Jan, studuju Design informačních služeb (KISK MUNI). V předmětu Learning design stavím prototyp vzdělávacího objektu **„Bezpečná jízda ve skupině na silničním kole"**. Termín odevzdání je 8. 12., prototyp chci mít hotový **dnes**.

Cíl prototypu: **funkční webová aplikace v prohlížeči**, kde si uživatel sedne na židli před webkameru notebooku a nacvičuje šest signálů, které cyklisté používají ve skupině. Aplikace gesta rozpoznává kamerou, dává okamžitou zpětnou vazbu a měří reakční čas. Trenažér ani kolo **nejsou potřeba** (v plné verzi budou, teď ne).

Podklady (pokud jsou ve složce projektu):

* `reference/learning-design.pdf`: můj návrh (cíle, storyboard, metody, hodnocení)
* `reference/aesthetic.png`: vizuální reference
* `assets/signals/\\\*.png`: ilustrace šesti signálů

## Vzdělávací cíle (musí být v aplikaci vidět)

1. **Poznat** signál, který patří k situaci.
2. **Provést** gesto srozumitelně.
3. **Reagovat včas**, dokud je situace ještě daleko.

Principy z mého návrhu, které aplikace musí dodržet:

* **Demonstrace → napodobení** (Gagné): signál se nejdřív ukáže a vysvětlí, pak ho uživatel zkouší.
* **Okamžitá zpětná vazba** po každém pokusu: ✓ nebo ✗ **a slovní vysvětlení** (co aplikace viděla, co se čekalo).
* **Variabilita praxe** (Schmidt): situace v jízdě jsou v **náhodném pořadí**.
* **Časový tlak**: limit na reakci 3 s (konfigurovatelný, budu ho ověřovat testováním).
* **Konstruktivní provázanost** (Biggs): Poznat = výběr správného signálu k situaci, Provést = kamera vyhodnotí gesto, Včas = měřený čas od objevení situace do **začátku** gesta.
* **Přístupnost**: každý signál má obrázek, text a zvuk/hlas. Správnost se nikdy neukazuje jen barvou. Celá aplikace jde ovládat i klávesnicí.
* **Plynulost**: v jízdě se hra kvůli chybě nezastavuje. Zpětná vazba je krátká, podrobnosti jsou až ve shrnutí.

## Šest signálů vsedě před kamerou

**Klidová poloha** = ruce před tělem ve výšce hrudníku, jako by držely řídítka. Každé gesto začíná a končí v klidové poloze. Gesta je možné dělat levou i pravou rukou (kromě jízdy ze sedla, kde se ruce nehýbou).

|#|Signál|Situace|Pohyb vsedě|
|-|-|-|-|
|1|**Zastavení**|červená, auto před skupinou zastavuje|ruka nahoru, zápěstí nad hlavou, chvíli drží (dokud se neobjeví potvrzení)|
|2|**Zpomalení**|zúžení silnice, kruhový objezd, skupina zpomaluje|paže natažená dolů u boku, dlaň dolů, **kmitá nahoru a dolů** (dokud se neobjeví potvrzení)|
|3|**Díra**|výmol na silnici|paže natažená dolů a do strany, ukazuje na místo, **zůstane na místě** - bez kmitání(dokud se neobjeví potvrzení)|
|4|**Koleje / podélná překážka**|železniční přejezd, tramvajové koleje|Paže dolů a do strany jako u díry, ale **kmitá do strany** - od těla, k tělu (dokud se neobjeví potvrzení)|
|5|**Jízda ze sedla**|začátek stoupání, jezdec vstává ze sedla|Ruce natažené před sebou, pohyb obou dlaní v zápěstí -jako křídla motýla, pohyb několikrát (dokud se neobjeví potvrzení)|
|6|**Překážka na vozovce**|zaparkované auto, zábrana, chodec na krajnici|ruka se pohybuje **v úrovni pasu dozadu**, podél boku až za tělo - mávnutí „za sedlo" (dokud se neobjeví potvrzení)|

Nejtěžší je odlišit **díru** a **koleje**: rozdíl je jen v kmitání do strany.

## Fáze 1: Nahrávací režim (udělej jako první, pak se ZASTAV)

Gesta nechci popisovat jen slovy. Předvedu je do kamery a ty z nahrávek odvodíš klasifikátor.

Postav stránku `record.html`:

* Kamera + MediaPipe **Pose Landmarker** (`@mediapipe/tasks-vision` z jsdelivr CDN, model `pose\\\_landmarker\\\_full`, režim VIDEO, GPU delegate s fallbackem na CPU).
* Zrcadlený náhled s vykreslenou kostrou (ramena, lokty, zápěstí, kyčle, hlava).
* Výběr gesta: 6 signálů + **„klid"** (sedím v klidové poloze) + **„rušivý pohyb"** (podrbu se na nose, napiju se, upravím si brýle, otočím hlavu) jako negativní příklady.
* Tlačítko / mezerník → odpočet 3-2-1 → nahrávání **3 s** → uloží sekvenci snímků: `timestamp` + všech 33 landmarků (`x, y, z, visibility`) + `worldLandmarks`.
* U každého gesta počítadlo nahrávek, cíl **8 opakování** (střídat levou a pravou ruku, různá rychlost).
* Tlačítko **Export** → stáhne jeden soubor `recordings.json`.
* Vše běží lokálně, nic se nikam neposílá (napiš to na stránku).

Po dokončení fáze 1 mi napiš, jak ji spustit (lokální server, kamera potřebuje `localhost` nebo HTTPS), a **počkej**, než ti nahraju `recordings.json` do `data/`.

## Fáze 2: Analýza a klasifikátor

1. Napiš skript `tools/analyze.mjs` (Node), který z `data/recordings.json` spočítá příznaky a vypíše jejich rozložení po gestech. Příznaky normalizuj **šířkou ramen** (nezávislost na vzdálenosti od kamery), například:

   * výška zápěstí vůči ramenům a kyčlím,
   * vodorovná vzdálenost zápěstí od trupu,
   * natažení paže (úhel v lokti),
   * **kmitání** zápěstí ve svislé a vodorovné ose (počet průchodů, amplituda, frekvence za posledních \~1,2 s),
   * svislý pohyb ramen (poskoky) při klidných zápěstích,
   * posun zápěstí dozadu za úroveň boku (z-souřadnice, pokles visibility, poloha vůči kyčli).
2. Na základě dat navrhni **pravidlový klasifikátor** (žádné trénování neuronky). Prahy odvoď z nahrávek a ulož je do `src/gesture-config.js`, abych je mohl ladit.
3. Klasifikátor jako **stavový automat**: klid → **začátek gesta** (zápěstí opustí klidovou zónu, nebo ramena poskočí; tenhle okamžik je čas reakce) → rozpoznání do 1,5 s → návrat do klidu. Výsledek má i míru jistoty.
4. Ověř klasifikátor na nahrávkách (leave-one-out) a vypiš **matici záměn**. Zvlášť napiš, jak dopadla dvojice díra × koleje a kolik falešných poplachů daly „klid" a „rušivý pohyb".
5. Ladicí stránka `debug.html`: živá kamera, kostra, hodnoty příznaků, rozpoznané gesto a jistota.

Pokud nějaké gesto nepůjde spolehlivě rozpoznat, řekni mi to na rovinu a navrhni úpravu gesta nebo prahu, nic neschovávej.

## Fáze 3: Lekce (hlavní aplikace `index.html`)

Průchod lekcí (jedna lekce = 5 -10 minut):

1. **Úvod**: co se naučím (3 cíle), jak sedět (kamera vidí trup, ruce a hlavu), že video neopouští počítač. Sebehodnocení: „Jak jistě znáš signály ve skupině?" 1–5.
2. **Kalibrace**: posaď se, dej ruce do klidové polohy (aplikace si zapamatuje klidovou zónu a šířku ramen), pak zvedni ruku. Jasná zpráva, když tě kamera nevidí celého nebo je málo světla.
3. **Knihovna signálů (Poznat, demonstrace)**: 6 karet. Každá má ilustraci, název, situaci, popis pohybu, krátkou animaci pohybu (stačí CSS/SVG panáček nebo animovaná kostra) a hlasové přečtení (`speechSynthesis`, `cs-CZ`).
4. **Nácvik (Provést)**: signály postupně. Aplikace řekne a ukáže signál, uživatel ho předvede. Zpětná vazba:

   * ✓ **Správně** + co bylo dobře.
   * ✗ **Nerozpoznáno** + co aplikace viděla a co se čekalo. Příklad: „Viděl jsem kmitání paže do strany, to je signál koleje. U díry ruka zůstane na místě. Zkus to znovu."
   * Nejvýš 3 pokusy, pak pokračovat dál (bez trestání).
5. **Jízda (Poznat + Provést + Včas)**: 10 situací v náhodném pořadí (každý signál aspoň jednou). Situace se „přibližuje" (obrázek/ikona situace roste, nebo waypoint jede po trase) a dole běží **časový pruh 3 s**. Uživatel musí sám poznat, který signál patří k situaci, a provést ho. Měří se čas od objevení situace do začátku gesta. Krátká zpětná vazba (1–1,5 s) a jede se dál. Situace k jednotlivým signálům:

   * Zastavení: semafor naskočí na červenou / auto před skupinou brzdí
   * Zpomalení: zúžení silnice / kruhový objezd
   * Díra: výmol vpravo / výmol vlevo
   * Koleje: železniční přejezd / tramvajové koleje
   * Jízda ze sedla: začíná prudké stoupání
   * Překážka: zaparkované auto na krajnici / pracovní zábrana
6. **Shrnutí**: skóre x/10, průměrný reakční čas, nejrychlejší a nejpomalejší signál, signál k procvičení, sebehodnocení 1–5 znovu. Tlačítka „Procvičit slabé signály" a „Jet znovu".

**Ovládání klávesnicí (povinné)**: klávesy 1–6 = signály. Slouží:

* jako přístupná alternativa, když kamera nejde nebo ji uživatel nechce,
* pro testování metodou Wizard of Oz (zadává pozorovatel),
* v jízdě se pak hodnotí jen Poznat + Včas a ve shrnutí je to označené.

**Data pro evaluaci**: každý pokus ulož (čas, situace, očekávaný signál, rozpoznaný signál, jistota, reakční čas, vstup kamera/klávesnice, sebehodnocení před/po) do `localStorage` (obalit try/catch) a umožni **export do CSV** ze shrnutí. Budu to potřebovat v dalším modulu (evaluace).

## Vizuální styl (podle `reference/aesthetic.png`)

Estetika plakátu „Iceland Divide FKT": mlha, tma, jedna neonová barva.

* **Pozadí**: tmavá mlhavá modrošedá, jemný gradient (zhruba `#1c2430` → `#5d6878` → mlhavý `#9aa4b2` nahoře). Kamera na celou obrazovku, **odbarvená a tónovaná do modrošeda** (CSS filter), aby splynula s atmosférou.
* **Akcent**: neonová limetková/žlutozelená, zhruba `#D9F500`. Jen pro to podstatné: trasa, body, aktivní stav, ✓.
* **Chyba**: tlumená oranžová (např. `#FF8A3D`), vždy se symbolem ✗ a textem.
* **Typografie**: úzké bezpatkové verzálky. Nadpisy `Barlow Condensed` (Google Fonts, 600–700), popisky a statistiky s prostrkáním (`letter-spacing: .08em`), hodnoty tučně: `PRŮM. REAKCE 1,8 S`, `SKÓRE 7/10`.
* **Motiv trasy**: postup lekcí a jízdy je **trasa** (tenká neonová křivka) s **body jako zaměřovací terčíky** (kroužek s křížkem) a malými popisky verzálkami. Každá situace v jízdě = bod na trase. Ve shrnutí se trasa ukáže celá, body obarvené podle výsledku (+ ✓/✗).
* **HUD**: statistiky vlevo nahoře jako na plakátu, velké a čitelné z 1,5–2 m (uživatel sedí dál od notebooku). Žádné karty s pozadím, text přímo na obrazu s jemným stínem.
* Respektuj `prefers-reduced-motion`. Kontrast textu aspoň WCAG AA.

## Technické požadavky

* **Statický web bez buildu**: HTML + CSS + vanilla JS (ES moduly). Žádný framework, žádný backend.
* Struktura: `index.html`, `record.html`, `debug.html`, `src/` (camera.js, pose.js, features.js, classifier.js, gesture-config.js, lesson.js, situations.js, feedback.js, storage.js, ui/), `assets/`, `data/`, `tools/`.
* Situace a texty signálů v jednom datovém souboru (`src/situations.js`), abych je mohl upravovat bez zásahu do logiky.
* Zvuky přes WebAudio (krátké tóny pro start / ✓ / ✗), žádné zvukové soubory.
* Funguje v Chrome a Edge na notebooku. Firefox, pokud to jde bez práce navíc.
* Nasazení: **GitHub Pages**. Připrav README s postupem (lokální spuštění, nasazení, jak dát kameře oprávnění).
* Mimo rozsah: trenažér, Bluetooth, 3D, účty, server.

## Jak pracovat

* Postupuj po fázích 1 → 2 → 3. Po fázi 1 se zastav a počkej na moje nahrávky.
* Na konci každé fáze napiš, co funguje, co ne a co mám vyzkoušet.
* Raději jednoduše a funkčně než efektně a rozbitě. Grafika nemusí být dokonalá, prototyp musí jít **vyzkoušet celý od úvodu po shrnutí**.
* Texty v aplikaci česky, krátce, tykání, aktivní slovesa („Zvedni ruku", „Ukaž na díru").

