# Huishoudboekje

Een huishoudboekje voor het gezin, als app op je Android-telefoon of tablet. Gezin en zaak (vennootschap) blijven apart.

**Wat kan het nu (stap 2)?**

- Uitgaven en inkomsten toevoegen met een groot cijferklavier en categorieën met icoontjes
- Twee boekjes: *Gezin* (iedereen) en *Zaak* (alleen de eigenaar)
- Maandoverzicht: wat er nog te besteden is, grafiek van de laatste 6 maanden, waar het geld naartoe ging
- Budget per categorie, met een waarschuwing als je er bijna door bent
- Samen in hetzelfde boekje: gezinsleden uitnodigen met een code, alles ververst live
- Exporteren als CSV (opent in Excel, handig voor de boekhouder)
- **Spraak**: tik op de oranje microfoon en zeg bv. *"25 euro tanken"*, *"gisteren 64,30 bij Delhaize"* of *"houtskool 45 euro op de zaak"*. De app toont eerst wat hij begreep; jij bevestigt. Meerdere in één keer kan ook: *"12 euro bakker en 8 euro apotheek"*. Gratis: de herkenning gebeurt met Chrome op Android en de zinnen worden op het toestel zelf begrepen.
- Installeerbaar op je startscherm, werkt op telefoon (onderbalk) en tablet (zijbalk)

Zonder Supabase-gegevens start de app in **proefmodus**: alles blijft dan op het toestel zelf.

Komt later: boodschappenlijst, weekmenu, recepten, voorraad en agenda (stap 4).

## Eenmalig instellen

### 1. Database in Supabase
1. Open je project op [supabase.com](https://supabase.com/dashboard) en ga naar **SQL Editor** › **New query**.
2. Plak de volledige inhoud van [`supabase/schema.sql`](supabase/schema.sql) en klik op **Run**.
3. Ga naar **Authentication** › **URL Configuration** en zet de **Site URL** op het adres van de app:
   `https://bertmeirhaeghe-eng.github.io/Huishoudboekje/`

### 2. De sleutel in de app zetten
In Supabase: **Project Settings** › **API Keys**, kopieer de **publishable** (of *anon*) sleutel en zet die in `src/lib/config.js` bij `SUPABASE_KEY`. Die sleutel is bedoeld om publiek te zijn; de beveiliging zit in de regels van de database. Gebruik nooit de *secret* of *service_role* sleutel.

### 3. Online zetten
Elke wijziging op `main` wordt automatisch gebouwd en op de branch `gh-pages` gezet. Staat de app niet online op `https://bertmeirhaeghe-eng.github.io/Huishoudboekje/`, kies dan één keer in GitHub **Settings** › **Pages** bij **Source** voor *Deploy from a branch*, branch `gh-pages`, map `/ (root)`.

### 4. Op de telefoon zetten
Open het adres in **Chrome** op Android, tik op de drie puntjes › **App installeren** (of *Toevoegen aan startscherm*). Maak een account, kies **Nieuw boekje**, en nodig je gezin uit via **Meer** › **Iemand uitnodigen**.

## Thuis: boodschappen, voorraad, recepten, weekmenu en agenda

- **Boodschappen**: per winkelrayon gesorteerd, afvinken in de winkel. Wat je afvinkt, staat daarna weer op "genoeg" in de voorraad.
- **Voorraadkast**: tik op een product om "bijna op" of "op" aan te duiden. Het komt dan vanzelf op de boodschappenlijst.
- **Recepten**: neem een foto van een recept. De telefoon leest de tekst zelf (gratis, zonder account). Bij elk recept zie je wat je in huis hebt en wat je moet kopen.
- **Weekmenu**: kies per dag een recept of typ een maaltijd. Eén knop zet alles wat ontbreekt voor de week op de lijst.
- **Agenda**: werkt met je Google Agenda.
- **Klusjes** (onder Lijst): zie je iets dat moet gebeuren, typ het of neem er een foto van. Later geef je het een datum; dan komt het vanzelf in jullie Google Agenda, en verschuift het daar mee als je de datum wijzigt. Datum weg of klusje verwijderd? Dan verdwijnt het ook uit de agenda. Afgevinkt? Dan krijgt het in de agenda een ✓. Bij **Voor wie?** geef je een klusje aan iemand: iemand van het gezin, of een andere naam (bv. een kind zonder eigen account). De naam staat dan bij het klusje in de lijst en in de agenda, en met de knopjes bovenaan zie je alleen de klusjes van één persoon.
- **Wenslijst** (onder Lijst > Wensen): noteer doorheen het jaar per persoon wat die leuk vindt als cadeau, met een prijs, een link of uitleg (bv. maat of kleur) als je wil. Vink af wat gekocht is; dat wordt verborgen zodat niemand per ongeluk zijn verrassing ziet.
- **Privé of zaak?**: vuistregels voor aankopen via de vennootschap (onder Meer). Indicatief, geen fiscaal advies.

Met de microfoon kan je zeggen: "melk en eieren op de lijst", "de koffie is op", "vrijdag eten we lasagne", "zaterdag om 10 uur zwemles" of "klusje: lamp vervangen in de gang" of "klusje voor Lotte: kamer opruimen" (met "zaterdag" erbij is het meteen ingepland).

### Vragen stellen met de stem

Tik op de microfoon en vraag het gewoon. De app antwoordt op het scherm én leest het antwoord voor. Alles wordt op het toestel zelf berekend: geen AI, geen kosten.

- **Uitgaven**: "Hoeveel gaf ik deze maand uit aan eten?", "Hoeveel ging er vorige maand naar de auto?", "Wat heb ik bij Colruyt uitgegeven?", "Hoeveel gaf ik dit jaar uit aan kleren?" (ook: vandaag, gisteren, deze week, vorige week, in oktober). Je krijgt er meteen het bedrag van vorige maand bij.
- **Budget**: "Hoeveel budget heb ik nog voor boodschappen?", "Hoeveel mag ik nog uitgeven?"
- **Rekening**: "Hoeveel staat er op de rekening?", "Wat moet er nog betaald worden?"
- **Overzicht**: "Waar ging het meeste geld naartoe?", "Hoeveel kwam er binnen deze maand?"
- **Thuis**: "Wat staat er op de lijst?", "Wat is er op?", "Wat eten we morgen?", "Welke klusjes moeten nog gebeuren?"
- **Op de zaak**: zeg "op de zaak" erbij, bv. "Hoeveel gaf ik op de zaak uit aan IT?"
- **Een scherm openen**: "Open de budgetten", "Toon de grafiek", "Ga naar de klusjes", "Open de recepten", "Ga naar de zaak".

### Echte rekeningstand

Op het overzicht staat onder het saldo de knop **Echte rekeningstand ingeven**. Geef in wat er op een bepaalde avond op de rekening stond (ook een dag in het verleden mag). De app toont dan *Nu op de rekening*: die stand plus alles wat je daarna boekt. Importeer je een bankbestand van Crelan, dan neemt de app de stand vanzelf over uit de kolom "saldo na verrichting".

Zolang `supabase/schema.sql` niet opnieuw is uitgevoerd, bewaart de app die stand alleen op het toestel.

### Vaste betalingen die nog komen

Gaat er elke maand een vaste betaling van de rekening (bv. de afbetaling van het woningkrediet op het einde van de maand), dan toont het overzicht die al vóór de bank ze boekt: in de groene kaart staan **Komt nog** en het **saldo einde maand** (het saldo van deze maand min wat nog komt), en bij de uitgaven staat een stippellijn-blok **Komt nog deze maand**. De app herkent zo'n betaling vanzelf: dezelfde omschrijving, ongeveer om de maand, met (bijna) hetzelfde bedrag. Voor een krediet, lening, huur, verzekering of domiciliëring volstaat één keer. Zodra de bank de betaling boekt, verdwijnt ze uit "Komt nog" en telt ze maar één keer. Tik op een verwachte betaling en kies **Niet meer verwachten** als iets niet meer terugkomt.

### Spaardoelen

Op het overzicht staat het blok **Spaardoelen**. Maak een doel (bv. *Vakantie*, € 1.500, tegen juli) en kies een prentje. Zet je geld opzij, tik dan op het doel en kies een bedrag (€ 10, € 25, € 50, € 100 of zelf typen) en **Erbij**. De balk loopt vol, en met een datum rekent de app uit hoeveel je per maand nog opzij moet zetten. Is het doel bereikt, dan krijg je een feestje en wordt de balk oranje.
Het spaargeld is een eigen teller: het telt niet mee als uitgave. Het gezinsboekje en het zaakboekje hebben elk hun eigen spaardoelen.

Zolang `supabase/schema.sql` niet opnieuw is uitgevoerd, bewaart de app de spaardoelen alleen op het toestel.

### Na deze update: database bijwerken

Plak `supabase/schema.sql` opnieuw volledig in Supabase > SQL Editor en klik op Run. Bestaande gegevens blijven staan.

### Google Agenda koppelen

De eenvoudigste manier is het geheime iCal-adres:

1. Open Google Agenda op de computer. Ga naar Instellingen, kies je agenda en dan "Agenda integreren".
2. Kopieer het "Geheime adres in iCal-indeling".
3. Plak het in de app onder Meer > Google Agenda.

Het adres wordt bewaard in de database. Niemand kan het daar uitlezen, ook gezinsleden niet: de app krijgt enkel de afspraken. Zet het adres nooit in de code, want de site en de repo zijn openbaar.

Zo kan de app je afspraken alleen lezen. Nieuwe afspraken opent de app in Google Agenda, met alles al ingevuld.

Wil je dat de app ook zelf afspraken toevoegt? Vul dan een OAuth Client ID in bij `GOOGLE_CLIENT_ID` in `src/lib/config.js`. Het type is Web application, met als origin `https://bertmeirhaeghe-eng.github.io`.

### Voorraad van een foto (AI) aanzetten

In de voorraad kan je een foto van de kast nemen. Zonder extra instelling leest de app alleen de etiketten.
Wil je dat de AI echt kijkt wat er staat (ook fruit, potten zonder etiket…), dan gebruikt de functie standaard **Google Gemini** (gratis), met dezelfde sleutel `GEMINI_API_KEY` als *Privé of zaak?* (zie hieronder hoe je die maakt).

1. In Supabase: **Edge Functions › Secrets**: zorg dat `GEMINI_API_KEY` er staat.
2. In Supabase: **Edge Functions**, open de functie `swift-responder` (zo heet de voorraadfunctie bij ons), tab **Code**, vervang alles door de inhoud van `supabase/functions/voorraad-foto/index.ts` en klik op Deploy. (Nog geen functie? **Deploy a new function › Via editor**, en zet de naam dan ook in `PANTRY_FUNCTION` in `src/lib/config.js`.)

Staat er ook een `ANTHROPIC_API_KEY`, dan kijkt Claude als Gemini het niet haalt (bv. de gratis limiet is op). Lukt geen van beide, dan leest de app weer zelf de etiketten.

### Categorieën en tips met AI (Gemini)

Met dezelfde Gemini-sleutel kan de app ook:

- **Bij het importeren van de bank** een categorie kiezen voor verrichtingen die de vaste regels niet herkennen (die in "Andere" zouden vallen). Ze krijgen een ✨, je kijkt ze na voor je importeert.
- **Bij de inzichten** een korte samenvatting en tips op maat schrijven. Dat gebeurt pas als je op *Vraag tips aan Gemini* tikt.
- **Bij een nieuw recept** de foto van het recept inlezen: titel, aantal personen, ingrediënten en bereiding. Lukt dat niet, dan leest de telefoon de tekst zelf, zoals voordien.

Eenmalig: in Supabase **Edge Functions › Deploy a new function › Via editor**, naam precies `ai-hulp` (bestaat ze al: open ze, tab *Code*, alles vervangen), plak de inhoud van `supabase/functions/ai-hulp/index.ts` en klik op Deploy.

Wat naar Google gaat: voor categorieën enkel de omschrijving, het soort verrichting en het bedrag (geen rekeningnummers); voor de inzichten enkel totalen per categorie en de grootste uitgaven; voor recepten de foto van het recept. Let op: bij de gratis versie mag Google wat je stuurt gebruiken om zijn AI te verbeteren.
Lukt de AI niet (niet ingesteld, gratis limiet op, geen internet), dan werkt alles gewoon zoals voordien.

### Privé of zaak? met AI (Gemini) aanzetten

Het scherm *Privé of zaak?* gebruikt zonder extra instelling vaste vuistregels. Voor iets dat niet in die regels staat (bv. "buitenkeuken") krijg je dan alleen "Hangt ervan af".
Met een AI-sleutel denkt Google Gemini mee en krijg je een antwoord op maat. Lukt de AI niet (niet ingesteld, even te druk, geen internet), dan toont de app gewoon weer de vaste vuistregels.

Eenmalig instellen (± 5 minuten):

1. Ga naar [aistudio.google.com/apikey](https://aistudio.google.com/apikey), meld je aan met je Google-account en klik op *Create API key*. Kopieer de sleutel.
2. In Supabase: **Edge Functions › Secrets** › nieuw geheim `GEMINI_API_KEY` met die sleutel.
3. In Supabase: **Edge Functions › Deploy a new function › Via editor**, naam precies `prive-of-zaak`, plak de inhoud van `supabase/functions/prive-of-zaak/index.ts` en klik op Deploy.

Optioneel: wil je een bepaald Gemini-model, zet dan een geheim `GEMINI_MODEL` (bv. `gemini-flash-lite-latest`). Standaard gebruikt de functie de nieuwste Gemini Flash.
Heb je geen Gemini-sleutel maar wel `ANTHROPIC_API_KEY` (van de voorraadfoto), dan gebruikt de functie Claude.

Alleen wie aangemeld is in het huishoudboekje kan de functie gebruiken; de sleutel staat nooit in de app zelf. Het blijft een inschatting, geen fiscaal advies.

### Prijzen en promo's bij de boodschappen (Prijsprofeet)

Op de boodschappenlijst zie je bij elk product wat het vandaag kost in de winkels die je volgt, waar het het voordeligst is en welke promo's er lopen (met tot wanneer). Bovenaan staat in welke winkel de meeste producten het goedkoopst zijn, en je kan de lijst ook "per goedkoopste winkel" sorteren. De app zoekt er vanzelf een foto bij, ook als er in je winkels geen promo is: dan neemt ze een foto uit een andere winkel (of een oudere promo), en anders van [Open Food Facts](https://world.openfoodfacts.org).
Tik op **€** naast een product om alle winkels te zien en een merk te kiezen: *om het even*, *huismerk* (het goedkoopste huismerk over de winkels heen) of een A-merk. Zet je één product op de lijst, dan vraagt de app meteen of je een bepaald merk wil.
Welke winkels je volgt, kies je op de lijst zelf of onder **Meer › Winkels voor prijzen**. Dat geldt voor het hele gezin.

De prijzen komen van [Prijsprofeet.be](https://www.prijsprofeet.be/api) (Albert Heijn, Aldi, Bio-Planet, Carrefour, Colruyt, Delhaize, Intermarché, Jumbo, Lidl, Spar). Met de gratis sleutel zie je de **promo's**. De **gewone prijs** in elke winkel komt er vanzelf bij met een Pro-sleutel (€49/maand, 14 dagen gratis te proberen). Prijzen zijn indicatief; de app toont daarom altijd "via Prijsprofeet.be", zoals hun voorwaarden vragen.

Eenmalig instellen (± 5 minuten):

1. Vraag een gratis sleutel aan op [prijsprofeet.be/api](https://www.prijsprofeet.be/api#gratis-key) (enkel je e-mailadres). Je krijgt een sleutel die begint met `pp_live_`.
2. In Supabase: **Edge Functions › Secrets** › nieuw geheim `PRIJSPROFEET_API_KEY` met die sleutel.
3. In Supabase: **Edge Functions › Deploy a new function › Via editor**, naam precies `prijzen`, plak de inhoud van `supabase/functions/prijzen/index.ts` en klik op Deploy.
4. Plak `supabase/schema.sql` opnieuw in **SQL Editor** en klik op Run (voor het merk, de foto en de gevolgde winkels).

Zonder sleutel werkt de functie ook, maar dan met een lagere limiet. Later Pro? Vervang gewoon de sleutel in Supabase; de app merkt het zelf.
Wat naar Prijsprofeet gaat: enkel de naam (en het merk) van wat op de lijst staat en welke winkels je volgt. Vindt de app nergens een foto, dan gaat enkel die naam ook naar Open Food Facts.
Na deze aanpassing: plak `supabase/functions/prijzen/index.ts` opnieuw in de functie `prijzen` en klik op Deploy. De app onthoudt de prijzen één dag op het toestel.

### Bank automatisch koppelen (elke Belgische bank, gratis via Enable Banking)

Dan hoef je geen CSV-bestanden meer te downloaden: de app haalt je verrichtingen met één tik bij je bank op (KBC, Belfius, BNP Paribas Fortis, ING, Argenta, Crelan, ...). De app kan alleen **lezen**, nooit geld overschrijven. Wat al in het boekje staat (ook van een vroegere CSV-import of wat je zelf insprak) slaat de app over, net zoals bij een bestand. De echte rekeningstand wordt meteen mee bijgewerkt.

Enable Banking is gratis zolang je alleen je eigen rekeningen koppelt. Eenmalig instellen (± 15 minuten):

1. **Account maken.** Ga naar [enablebanking.com](https://enablebanking.com), klik op *Get started* en maak een account. Bevestig de mail en open het *Control Panel*.
2. **App aanmaken.** In het Control Panel: *API applications* › *Add a new application*.
   - Environment: **Production** (niet Sandbox).
   - Application name: `Huishoudboekje`.
   - Allowed redirect URLs: `https://bertmeirhaeghe-eng.github.io/Huishoudboekje/` (precies zo, met de schuine streep op het einde).
   - Private key: laat *Generate in the browser* staan. Bij het bewaren downloadt je computer een `.pem`-bestand. Bewaar het goed en deel het met niemand.
   - Vul bij e-mail, privacy en voorwaarden gerust het adres van de app in, dat wordt niet nagekeken.
   - Noteer het **Application ID** dat je daarna ziet.
3. **Je Crelan-rekening toelaten.** Klik in het Control Panel bij je app op *Link accounts*, kies Crelan en bevestig in de Crelan-app. Daarna staat de app op *Restricted* en *Active*: zo is het gratis, alleen voor jouw eigen rekeningen.
4. **De twee geheimen in Supabase zetten.** In Supabase: **Edge Functions › Secrets**:
   - `ENABLE_BANKING_APP_ID` met het Application ID
   - `ENABLE_BANKING_PRIVATE_KEY` met de **volledige inhoud** van het `.pem`-bestand (open het met Kladblok, alles kopiëren, ook de lijnen met BEGIN en END)
5. **Database bijwerken.** Plak `supabase/schema.sql` opnieuw volledig in Supabase › SQL Editor en klik op Run.
6. **De functie plaatsen.** In Supabase: **Edge Functions › Deploy a new function › Via editor**, naam precies `bank-koppeling`, plak de inhoud van `supabase/functions/bank-koppeling/index.ts` en klik op Deploy.
7. **Koppelen in de app.** Open de app › **Meer** › **Bankafschrift importeren**. Een wizard in drie stappen helpt je verder: **1.** kies je bank, **2.** tik op *Ga naar je bank* en geef daar toestemming (itsme of de app van je bank), **3.** je komt vanzelf terug in de app, met je verrichtingen klaar om te importeren.

Daarna is het telkens: **Meer › Bankafschrift importeren › Nieuwe verrichtingen ophalen**.

Ongeveer **elke 6 maanden** vraagt de bank om de toestemming te vernieuwen (een Europese regel). De app zegt het twee weken op voorhand; één tik op *Toestemming vernieuwen* en bevestigen in de app van je bank volstaat.

Alleen de eigenaar van het gezin kan de bank koppelen. Het `.pem`-bestand en de toestemming van de bank staan nooit in de app of in de code, alleen in Supabase.

#### Automatisch importeren (7u, 12u en 19u)

Is de bank gekoppeld, dan haalt de app de nieuwe verrichtingen drie keer per dag zelf op en zet ze in het boekje, ook als niemand de app open heeft: om **7u, 12u en 19u** (Belgische tijd, ook in de zomer). Dezelfde regels als bij het importeren met de hand: wat er al staat (een vorige import, een CSV-bestand of iets wat je zelf insprak) slaat de app over, de categorie wordt op dezelfde manier gekozen en de echte rekeningstand wordt bijgewerkt. Verrichtingen die de bank nog niet geboekt heeft, komen de keer erna mee.

Eenmalig instellen (± 2 minuten):

1. **Database bijwerken.** Plak `supabase/schema.sql` opnieuw volledig in Supabase › SQL Editor en klik op Run. Dat maakt ook de geplande taak (`bank-automatisch-importeren`, te zien onder **Integrations › Cron**).
2. **De functie opnieuw plaatsen.** Edge Functions › `bank-koppeling` › tab *Code*: alles vervangen door `supabase/functions/bank-koppeling/index.ts` en Deploy.
3. **JWT-controle uitzetten voor deze functie.** Edge Functions › `bank-koppeling` › *Details* (of *Settings*): zet **Enforce JWT verification** (*Verify JWT*) uit en bewaar. De geplande taak is niemand die aangemeld is; de functie controleert zelf wie er vraagt (aangemelde eigenaar, of de geheime sleutel van de geplande taak).

Aan of uit zetten: **Meer › Bankafschrift importeren**, vinkje *Automatisch importeren*. Daar staat ook wanneer het de laatste keer gebeurde en hoeveel er binnenkwam. Een rekening van de zaak? Importeer één keer met de hand in het boekje *Zaak*: de app onthoudt dat voor het automatisch importeren.

Zonder dat je erbij bent, laat een bank maar 4 keer per dag ophalen toe. Drie keer automatisch blijft daaronder; met de hand ophalen telt niet mee, want dan ben je er zelf bij.

Voor wie aan de code werkt: de functie gebruikt de regels uit `src/lib/bankauto.js` en `src/lib/bankimport.js`. Na een wijziging daar: `npm run bank-delen` (een test faalt als je het vergeet).

#### Iemand anders laten koppelen

Wie een eigen boekje heeft in jouw app, ziet nooit sleutels of codes: die stappen hierboven doe alleen jij, één keer. In de gratis modus (*Restricted*) moet jij elke nieuwe rekening wel één keer toelaten:

1. Spreek af met de persoon (samen of aan de telefoon), met de gsm met de app van zijn of haar bank bij de hand.
2. Open je Enable Banking Control Panel (via [enablebanking.com](https://enablebanking.com)), klik bij je app *Huishoudboekje* op **Link accounts** en kies de bank van die persoon.
3. Die persoon meldt zich aan bij de eigen bank en bevestigt. Klaar, dat duurt ongeveer 5 minuten.
4. Daarna doet die persoon alles zelf in de app: **Meer › Bankafschrift importeren**, bank kiezen, *Ga naar je bank*.

Is de rekening nog niet toegelaten, dan zegt de app dat in gewone woorden en kan de persoon intussen een bankbestand opladen. Gaan er later veel mensen de app gebruiken, dan kan je bij Enable Banking een betalend contract vragen: dan valt het toelaten weg en hoeft er aan de app niets te veranderen.

### Klusjes in Google Agenda (gratis)

Zonder deze stappen werkt de klusjeslijst ook, alleen komen de klusjes dan niet in de agenda. Eenmalig instellen (± 15 minuten, op de computer):

1. **Project maken.** Ga naar [console.cloud.google.com](https://console.cloud.google.com) en meld je aan met het Google-account van jullie agenda. Klik bovenaan op de projectkiezer › *New project*, naam `Huishoudboekje`, *Create*. Kies daarna dat project bovenaan.
2. **Agenda aanzetten.** Typ in de zoekbalk bovenaan `Google Calendar API`, open het en klik op *Enable*.
3. **Toestemmingsscherm.** Zoek `Google Auth Platform` (vroeger *OAuth consent screen*) en klik op *Get started*:
   - App name: `Huishoudboekje`, User support email: je eigen adres › *Next*
   - Audience: **External** › *Next*
   - Contact information: je eigen adres › *Next*, vink de voorwaarden aan › *Create*
4. **Publiceren.** Ga links naar *Audience* en klik op **Publish app** › *Confirm*. De status wordt *In production*. Doe je dit niet, dan vervalt de koppeling na 7 dagen.
5. **Client maken.** Ga links naar *Clients* › *Create client*:
   - Application type: **Web application**, naam `Huishoudboekje`
   - Bij *Authorized redirect URIs* › *Add URI*: `https://bertmeirhaeghe-eng.github.io/Huishoudboekje/` (precies zo, met de schuine streep op het einde)
   - *Create*. Je ziet nu de **Client ID** en het **Client secret**. Kopieer ze allebei meteen (of klik op *Download JSON*): het secret toont Google maar één keer.
6. **De twee geheimen in Supabase zetten.** In Supabase: **Edge Functions › Secrets**:
   - `GOOGLE_CLIENT_ID` met de Client ID
   - `GOOGLE_CLIENT_SECRET` met het Client secret
7. **Database bijwerken.** Plak `supabase/schema.sql` opnieuw volledig in Supabase › SQL Editor en klik op Run.
8. **De functie plaatsen.** In Supabase: **Edge Functions › Deploy a new function › Via editor**, naam precies `klusjes-agenda`, plak de inhoud van `supabase/functions/klusjes-agenda/index.ts` en klik op Deploy.
9. **Koppelen in de app.** Open de app › **Lijst** › **Klusjes** › **Google Agenda koppelen**. Google zegt *"Google heeft deze app niet geverifieerd"*: dat klopt, het is jullie eigen app. Klik op *Geavanceerd* › *Ga naar Huishoudboekje*, vink de vakjes voor Google Agenda aan en klik op *Doorgaan*. Kies daarna in welke agenda de klusjes komen (bv. jullie gedeelde gezinsagenda).

Alleen de eigenaar van het gezin koppelt Google. Daarna kan iedereen van het gezin klusjes inplannen: ze komen in de gekozen agenda. Het Client secret en de toestemming van Google staan nooit in de app of in de code, alleen in Supabase.

## Voor ontwikkelaars

```bash
npm install
cp .env.example .env.local   # vul de Supabase-gegevens in, of laat leeg voor proefmodus
npm run dev
npm test
```

Opbouw: React + Vite, geen server nodig. Bedragen worden als centen bewaard. Toegang wordt geregeld met Row Level Security in `supabase/schema.sql`: gezinsleden zien het gezinsboekje, enkel de eigenaar ziet het zaakboekje.
