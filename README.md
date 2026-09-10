# FastDrift — Street & Track

Selaimessa toimiva Three.js-driftipeli. Aja sarjoja, kerää krediittejä,
osta autoja ja säädä niitä omassa tallissa. Three.js toimitetaan mukana;
grafiikka ja äänet muodostetaan paikallisesti. Peli tarvitsee WebGL:n.

Tämä uudistus käyttää [Drift Huntersia](https://drifthunter.org/)
suunnittelun vertailukohtana. Se ei ole todennettu 1:1-toteutus.
[Muutokset, testit ja vastaavuuden rajat](docs/redesign.md) on kirjattu erikseen.

## Pelattava sisältö

- Seitsemän omaa automallia: Hachi XR, Kaze S, Aurum S550, Sturmwind GT,
  Falke 900 RS, Apex F-01 ja Chimera W16. Uusi pelaaja aloittaa Hachilla
  ja 6 000 krediitillä. Aiemmin ostetut autot säilyvät.
- Teollisuustalli, pyöriteltävä auto, kolme vannemallia sekä korin ja
  vanteiden värit. Etu- ja takapään korkeus, camber ja levitys näkyvät mallissa.
- Kahdeksan osaluokkaa: moottori, ahdin, renkaat, alusta, kulmasarja,
  kevennys, jarrut ja tasauspyörästö. Voimansiirtoa ja ajonapuja voi säätää.
- Satamalaituri, Teollisuusrata, Vuoristolasku, Talviratapiha ja Los Angeles
  lentokenttineen. Vapaa ajo toimii kaikilla alueilla; ratahaaste säilyttää
  aikarajat ja vuoristolaskun maalilinjan. Tilojen ennätykset ovat erilliset.
- Sarjan oikaisu vahvistaa pisteet ja maksaa krediitit heti. Osuma tai spinni
  vie keskeneräisen sarjan. Ajon lopetus vahvistaa jäljellä olevan sarjan;
  jo maksettuja pisteitä ei makseta uudelleen.

## Käynnistys ja kehitys

Tarjoile hakemisto tavallisella staattisella HTTP-palvelimella ja avaa
`index.html` tai `/drift/`. Esimerkiksi Pythonilla:

```sh
python3 -m http.server 8000
```

Muokkaa juuren `index.html`, `style.css`, `hunters.css` ja `js/`-tiedostoja.
Pidä `/drift/` samana alla olevalla komennolla. `fastidriftv4/` on arkisto,
eikä juuren vanhoja irrallisia JavaScript-tiedostoja käytetä nykyisessä pelissä.

```sh
node scripts/sync-mirror.mjs
node scripts/check.mjs
node --test
```

Tarkistukset tarvitsevat Node.js 22:n tai uudemman. Riippuvuuksien asennusta
ei tarvita. CI suorittaa tarkistukset ja testit; siinä ei ole julkaisuvaihetta.

## Ohjaus

| Näppäin | Toiminto |
| --- | --- |
| W / ↑ | Kaasu |
| S / ↓ | Jarru, pysähdyttyä peruutus |
| A / D tai ← / → | Ohjaus |
| Välilyönti | Käsijarru |
| Shift | Kytkin |
| Q / E | Vaihteet manuaalilla |
| T | Driftirenkaat / kisarenkaat |
| C | Seuraava kamera / konepelti / kauko |
| R | Palauta radalle |
| Esc | Tauko |

Kosketusnäytölle on ratti ja polkimet. Peliohjaimella RT/R2 on kaasu,
LT/L2 jarru, B/○ tai X/□ käsijarru ja olkanapit vaihtavat vaihteita.
A/× toimii myös kaasuna. Fyysisiä ohjaimia ei ole testattu tässä uudistuksessa.

Edistyminen tallentuu selaimen localStorageen avaimella
`fastidrift.save.v4`. Uudistus täydentää vanhan tallennuksen uusia kenttiä
poistamatta autoja, rahoja tai ennätyksiä. Tallennusta ei siirretä palvelimelle.
