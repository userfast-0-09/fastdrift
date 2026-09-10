# Drift Hunters -vertailuun perustuva uudistus

## Tavoite ja vertailun rajaus

Vertailuosoite on [drifthunter.org](https://drifthunter.org/). Sivun upottama
alkuperäinen peli avautuu osoitteesta
[htmlxm.github.io/h/drift-hunters](https://htmlxm.github.io/h/drift-hunters/).
Tavoitteena on autotallista alkava, driftin hallintaan ja auton kehittämiseen
keskittyvä peli: selkeä käyttöliittymä, matala seurantakamera ja katuautot.

Vertailupeliä yritettiin avata 10.9.2026. Selain ilmoitti
“Your browser does not support WebGL”, joten peliä ei voitu ajaa.
Sivun tekstiä ei pidetä todisteena tarkasta ajofysiikasta tai valikkojen
vastaavuudesta. Automallit, talli, radat, käyttöliittymä ja äänet ovat
FastDriftin omia; vertailupelin ohjelmaa tai assetteja ei ole siirretty projektiin.

## Mitä toteutus muuttaa

| Osa | Toteutettu muutos |
| --- | --- |
| Ulkoasu | Teräksenharmaa talli, punaiset toimintopainikkeet, auton päällä näkyvät tiedot ja alareunan AUTOT / OSAT / SÄÄDÖT / MAALAAMO / AJA -valikko. |
| Talli | 3D-korjaamo, rullaovi, kattovalot, työkalupiste, kaapit ja renkaat. Auton maali heijastaa tallista muodostettua ympäristökarttaa. Auton voi kääntää vetämällä. |
| Autot | Ilmainen Hachi XR -aloitusauto ja ostettava Kaze S. Aiemmat viisi autoa säilyvät. Korien yksityiskohtia ja pyöränaukkoja korjattu, kolme varsinaisella puolageometrialla tehtyä vannetta. |
| Ajotuntuma | Nopeampi näppäimistön vastaohjaus, vauhdin mukaan tarkentuva ohjaus ja luiston aikana palautuva ohjauskulma. Ennakoiva, säädettävä vastaohjausapu. Fysiikan aliaskeleet enintään 4 ms myös hitaalla ruudunpäivityksellä. |
| Kamera | Tasaisesti nopeuden mukana muuttuva seurantakamera, rajoitettu katsesuunnan ennakointi, maltillisempi kuvakulma ja tärinä. Peruutus ei käännä kameraa auton eteen. |
| Viritys | Erillinen camber, korkeus ja levitys etu- ja taka-akselille. Camber vaikuttaa pitoon; korkeus myös painopisteeseen. Levitys muuttaa näkyvää pyörän asentoa. Osaostot ja voimansiirron säädöt vaikuttavat ajoneuvon speksiin. |
| Eteneminen | Vahvistetun sarjan krediitit tallentuvat heti. Kerroin on `floor(pisteet × 0,35 × radan palkkiokerroin)`. Ajon lopussa maksetaan vain loppuosa. Seuraavan auton säästöt näkyvät päävalikossa. |
| Ajotilat | Oletuksena rajaton vapaa ajo kaikilla alueilla. Ratahaasteen ajastus ja maali säilyvät erillisenä valintana. Ennätysten avaimet ovat erilliset. |
| Pisteytys | Yli 118 asteen spinni tunnistetaan täydestä kulkusuunnan ja keulan välisestä kulmasta. Törmäys ratkaistaan ennen saman ruudun sarjan vahvistamista. Peruutus ei tuota driftipisteitä. |
| Tallennus | Vanha tallennusavain säilyy. Autot, rahat, värit, osat ja vanha yhteinen alustasäätö siirtyvät uusiin kenttiin. Välitön tallennus peruu viivästetyn kirjoituksen. |
| Käytettävyys | Ajon tauko-, kamera- ja palautuspainikkeet, näppäimistökohdistus, kapeiden näyttöjen asettelu ja päivitetyt ohjeet. Fokuskatkos tyhjentää ohjauksen ja keskeyttää ajon. Lähtölaskenta jäädyttää myös liikenteen ja säilyttää tauolla olevan luiston. |

`/` ja `/drift/` käyttävät samoja lähdetiedostoja. Synkronointiskripti kopioi
muutokset peiliin, ja tarkistus estää niiden eriytymisen. Arkistoa ei muuteta.

## Automaattinen todentaminen

Tarkistukset toimivat ilman selainta, WebGL:ää tai verkosta asennettavia paketteja:

```sh
node scripts/check.mjs
node --test
```

Staattinen tarkistus kattaa 22 JavaScript-moduulin syntaksin, paikalliset
importit, HTML:n tiedostopolut, yksilölliset tunnisteet, käyttöliittymän
kiinteät kohteet ja molempien sisääntulojen yhtenäisyyden.

16 testitapausta tarkistaa:

- Näppäimistön vastaohjaus ylittää keskiasennon alle 120 millisekunnissa.
- Hachi ja Kaze pysyvät yli 12 sekuntia hallitussa luistossa 20 sekunnin
  simulaatiossa ilman spinniä. Ohjaus on skriptattu palautesäädin tasaisella
  alustalla, joten tulos ei todista ihmisen kokemaa helppoutta.
- Jokainen seitsemästä autosta liikkuu ja säilyttää äärelliset fysiikan arvot
  10, 30 ja 120 FPS:n simulaatioissa; aliaskeleen pituus ei ylitä 4 ms.
- Spinni, peruutus ja sarjan vahvistushetken törmäys eivät tuota virheellisiä pisteitä.
- Krediittien maksaminen on idempotenttia. Pelin oikea `endRun`-polku maksaa
  vain loppuosan, tallentaa oikeaan ennätysluokkaan ja käsittelee lopetuksen kerran.
- Lähtölaskenta ei muuta auton liikettä, vaihdetta, matkaa, sarjaa tai liikennettä.
- Kameran kohde on jatkuva ryömintänopeudessa ja pysyy peruutettaessa keulan
  takana. Eksponentiaalinen vaimennus antaa saman tuloksen eri ruutunopeuksilla.
- Osat ja säädöt muuttavat ajoneuvon speksiä; aiempi tallennus säilyttää edistymisen.
- Kaikkien seitsemän auton ja kolmen vannemallin todellinen Three.js-geometria
  muodostuu äärellisistä koordinaateista. Alustasäätö siirtää mallia ja pyöriä.
- Tallin geometria ja tekstuuri muodostuvat ja sen resurssit vapautuvat.
  Canvasin piirto-API on tässä testissä korvattu testikaksoisella.

Testit eivät renderöi peliä eivätkä aja oikean selaimen tapahtumia.
CI suorittaa saman tarkistuksen ja testit, eikä julkaise sivustoa.

## Todentamatta jäävät vastaavuudet

| Alue | Rajoitus ja tarvittava tarkistus |
| --- | --- |
| Visuaalinen vastaavuus | Uudistetusta pelistä ei ole selaimessa renderöityä vertailukuvaa. Talli, autot, valot, varjot, materiaalit, mittaristo ja valikkojen mittasuhteet tarvitsevat rinnakkaisen kuvavertailun. Pikselitason vastaavuutta ei väitetä. |
| Ajotuntuma | Vertailupelin rengasvoimat, pidon irtoaminen, vastaohjauksen ajoitus, käsijarru ja palautuminen ovat mittaamatta. Tarvitaan samoilla syötteillä ajettu vertailu ja ihmisen koeajo. |
| Kamera | Tarkka etäisyys, korkeus, kuvakulma ja viive alkuperäisessä pelissä ovat mittaamatta. Automaattiset testit varmistavat vain tämän toteutuksen ominaisuuksia. |
| Eteneminen | Autojen hinnat, viritystasot, palkkiokertoimet ja avaamisen tahti eivät ole alkuperäisestä mitattuja. Uusi krediittikerroin tarvitsee pidemmän pelisession tasapainotuksen. |
| Sisältö ja ääni | Valikoima on seitsemän omaa autoa ja viisi olemassa olevaa aluetta. Alkuperäisen kaikki autot, radat, äänet ja viritysvaihtoehdot eivät sisälly toteutukseen. |
| Selain ja laitteet | Käynnistymistä, Shader-/WebGL-yhteensopivuutta, valikoiden klikkailua, ostamista, sliderien käyttöä, ruudunpäivitystä ja ääntä ei ole todennettu oikeassa selaimessa. Kosketusnäyttö ja fyysinen peliohjain ovat testaamatta. |

## Luonnos-PR:n käsintarkistus

1. Avaa juuri ja `/drift/` WebGL:ää tukevassa selaimessa. Tarkista ensimmäinen
   lataus, konsoli ja tallin sekä auton näkyminen.
2. Kokeile tallin kaikkia välilehtiä, auton kääntämistä, auton ja osan ostamista,
   etu- ja takapään säätöjä, vannemalleja ja maalausta. Lataa sivu uudelleen.
3. Aja Hachilla Satamassa näppäimistöllä. Vertaa kiihdytystä, käsijarrualoitusta,
   vastaohjausta ja kameran liikettä alkuperäiseen. Toista avustuksen eri arvoilla.
4. Vahvista pistesarja, jatka ajoa, törmää, lopeta ja käynnistä uusi ajo.
   Tarkista maksetut rahat. Kokeile myös taukoa kesken luiston.
5. Kokeile vapaa ajo ja ratahaaste kaikilla alueilla sekä kapea ja leveä näyttö,
   kosketusohjaus, peliohjain ja grafiikan laatutasot.

Näitä käsintarkistuksia ei ole merkitty tehdyiksi. Muutos toimitetaan
arvioitavaksi omalla haaralla luonnos-PR:nä, ilman yhdistämistä tai julkaisua.
