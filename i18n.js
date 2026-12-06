// Käyttöliittymän kieli: suomi tai englanti.
// Suomenkielinen teksti on avain; englanninkielinen käännös haetaan sanastosta.
// Kieli valitaan napista ja muistetaan; muuten se päätellään selaimen kielestä.
(function () {
  'use strict';

  const STORAGE_KEY = 'kauppalista.kieli';

  const EN = {
    // Yläpalkki ja välilehdet
    'Kauppalista': 'Shopping list',
    '🛒 Kauppalista': '🛒 Shopping list',
    'Perheen yhteinen kauppalista': 'A shared shopping list for the family',
    'Jaa lista': 'Share list',
    'Näkymät': 'Views',
    'Lista': 'List',
    'Historia': 'History',
    'Osastot': 'Departments',
    'Kaupat': 'Stores',

    // Lista
    'Uusi tuote': 'New item',
    'Lisää tuote, esim. maito': 'Add an item, e.g. milk',
    'Lisää': 'Add',
    '🏪 Kauppa': '🏪 Store',
    '🏪 Järjestä osastot oman kauppasi mukaan': '🏪 Order the departments to match your store',
    'Aiemmin ostetut': 'Bought before',
    'Napauta, niin tuote lisätään listalle.': 'Tap an item to add it to the list.',
    'Hae aiemmin ostetuista': 'Search items bought before',
    'Hae aiemmin ostetuista…': 'Search items bought before…',
    'Ei osumia.': 'No matches.',
    'Ostettavat': 'To buy',
    'Lista on tyhjä. Lisää tuote yllä tai napauta aiemmin ostettua.': 'The list is empty. Add an item above or tap one you bought before.',
    'Korissa': 'In the basket',
    '✅ Kauppareissu valmis': '✅ Shopping trip done',
    'Ostetut tallentuvat historiaan, ja sovellus muistaa ne ensi kerralla.': 'Bought items are saved to the history, and the app remembers them next time.',
    'Oletusjärjestys': 'Default order',
    'Poista {name}': 'Remove {name}',
    'Vaihda osasto: {name} (nyt {dept})': 'Change department: {name} (now {dept})',
    '{emoji} {name} on jo listalla.': '{emoji} {name} is already on the list.',
    '{name} on jo listalla': '{name} is already on the list',
    'Lisää {name} listalle (ostettu {n} kertaa)': 'Add {name} to the list (bought {n} times)',
    'Tallennetaanko {n} ostettua tuotetta historiaan ja poistetaan ne listalta?': 'Save {n} bought items to the history and remove them from the list?',
    '🎉 Kauppareissu tallennettu historiaan.': '🎉 Shopping trip saved to the history.',

    // Osaston vaihto
    'Vaihda osasto': 'Change department',
    'Valitse osasto. Sovellus muistaa valinnan ensi kerralla.': 'Choose a department. The app remembers your choice next time.',
    '➕ Uusi osasto…': '➕ New department…',

    // Historia
    'Kauppareissut': 'Shopping trips',
    'Ei vielä kauppareissuja. Kun merkitset tuotteet ostetuiksi ja painat "Kauppareissu valmis", reissu tallentuu tänne.':
      'No shopping trips yet. When you tick items as bought and press "Shopping trip done", the trip is saved here.',
    'Muistetut tuotteet': 'Remembered items',
    'Sovellus ehdottaa näitä kirjoittaessasi ja muistaa niiden osastot. Poista tuote, jos et halua sitä ehdotuksiin.':
      'The app suggests these as you type and remembers their departments. Remove an item if you don\'t want it suggested.',
    '1 tuote': '1 item',
    '{n} tuotetta': '{n} items',
    '📝 Lisää listalle uudelleen': '📝 Add to the list again',
    'Poista reissu': 'Remove trip',
    '📝 Lisättiin {n} tuotetta listalle.': '📝 Added {n} items to the list.',
    'Tuotteet olivat jo listalla.': 'The items were already on the list.',
    'Poistetaanko tämä kauppareissu historiasta?': 'Remove this shopping trip from the history?',
    '{n}× ostettu': 'bought {n}×',
    'ei vielä ostettu': 'not bought yet',
    'Poista {name} muistista': 'Forget {name}',

    // Osastot
    'Lisää, nimeä ja poista osastoja. Vedä riviä asettaaksesi oletusjärjestyksen (puhelimessa paina hetki ja vedä). Kaupoille voit tallentaa oman järjestyksen Kaupat-välilehdellä.':
      'Add, rename and remove departments. Drag a row to set the default order (on a phone, press and hold, then drag). You can save an order for each store on the Stores tab.',
    '➕ Uusi osasto': '➕ New department',
    'Uusi osasto': 'New department',
    'Muokkaa osastoa': 'Edit department',
    'Osaston nimi': 'Department name',
    'esim. Kasvisproteiinit': 'e.g. Plant proteins',
    'Emoji': 'Emoji',
    'Valitse emoji': 'Choose an emoji',
    'Valitse {emoji}': 'Choose {emoji}',
    'Peruuta': 'Cancel',
    'Tallenna': 'Save',
    'Siirrä ylemmäs: {name}': 'Move up: {name}',
    'Siirrä alemmas: {name}': 'Move down: {name}',
    'Muokkaa osastoa {name}': 'Edit department {name}',
    'Poista osasto {name}': 'Remove department {name}',
    'Poistetaanko osasto {emoji} {name}?': 'Remove the department {emoji} {name}?',
    'Sen {n} tuotetta siirtyvät Muut-osastoon.': 'Its {n} items move to Other.',
    '{emoji} {name} tallennettu.': '{emoji} {name} saved.',

    // Kaupat
    'Osastot ovat eri kaupoissa eri järjestyksessä. Tallenna kaupoille oma osastojärjestys, niin lista näkyy siinä järjestyksessä kuin kuljet kaupassa.':
      'Each store has its departments in a different order. Save an order for each store, and the list follows your route through the store.',
    '➕ Uusi kauppa': '➕ New store',
    'Uusi kauppa': 'New store',
    'Muokkaa kauppaa': 'Edit store',
    'Kaupan nimi': 'Store name',
    'esim. Prisma Kaleva': 'e.g. Prisma Kaleva',
    'Vedä osastot siihen järjestykseen, jossa kuljet kaupassa (puhelimessa paina hetki ja vedä).':
      'Drag the departments into the order you walk through the store (on a phone, press and hold, then drag).',
    'Muokkaa': 'Edit',
    'Muokkaa kauppaa {name}': 'Edit store {name}',
    'Poista kauppa {name}': 'Remove store {name}',
    'Poistetaanko kauppa {name}?': 'Remove the store {name}?',
    '🏪 {name} tallennettu.': '🏪 {name} saved.',

    // Jakaminen
    'Jaa lista perheelle': 'Share the list with your family',
    'Kaikki, joilla on tämä linkki, näkevät ja muokkaavat samaa listaa, historiaa ja kauppoja. Jaa se vain perheelle.':
      'Everyone with this link sees and edits the same list, history and stores. Share it only with your family.',
    'Listan linkki': 'List link',
    'Jaa…': 'Share…',
    'Kopioi linkki': 'Copy link',
    'Kopioitu ✓': 'Copied ✓',
    'Avaa toinen lista': 'Open another list',
    'Liitä toisen listan linkki tai koodi': 'Paste the link or code of another list',
    'Avaa lista': 'Open list',
    'Sulje': 'Close',
    'Meidän yhteinen kauppalista': 'Our shared shopping list',
    'Linkistä ei löytynyt listan koodia.': 'No list code was found in the link.',

    // Virheet
    '📡 Ei verkkoyhteyttä.': '📡 No network connection.',
    'Palvelin vastasi {status}': 'The server responded {status}',
    'Näytetään viimeksi haettu lista.': 'Showing the list as it was last loaded.',
    'Listan haku epäonnistui.': 'Loading the list failed.',
    'Tuotteen lisäys epäonnistui.': 'Adding the item failed.',
    'Muutoksen tallennus epäonnistui.': 'Saving the change failed.',
    'Tuotteen poisto epäonnistui.': 'Removing the item failed.',
    'Osaston vaihto epäonnistui.': 'Changing the department failed.',
    'Kauppareissun tallennus epäonnistui.': 'Saving the shopping trip failed.',
    'Tuotteiden lisäys listalle epäonnistui.': 'Adding the items to the list failed.',
    'Reissun poisto epäonnistui.': 'Removing the trip failed.',
    'Tuotteen poisto muistista epäonnistui.': 'Forgetting the item failed.',
    'Osastojärjestyksen tallennus epäonnistui.': 'Saving the department order failed.',
    'Osaston tallennus epäonnistui.': 'Saving the department failed.',
    'Osaston poisto epäonnistui.': 'Removing the department failed.',
    'Kaupan tallennus epäonnistui.': 'Saving the store failed.',
    'Kaupan poisto epäonnistui.': 'Removing the store failed.',
    'Tietokannan asetukset puuttuvat (config.js).': 'The database settings are missing (config.js).',

    // Oletusosastot
    'Hedelmät ja vihannekset': 'Fruit and vegetables',
    'Leivät ja leivonnaiset': 'Bread and bakery',
    'Liha ja kala': 'Meat and fish',
    'Maitotuotteet': 'Dairy',
    'Juustot': 'Cheese',
    'Munat': 'Eggs',
    'Pakasteet': 'Frozen food',
    'Kuivatuotteet ja säilykkeet': 'Dry and canned goods',
    'Makeiset ja naposteltavat': 'Sweets and snacks',
    'Juomat': 'Drinks',
    'Koti ja siivous': 'Home and cleaning',
    'Hygienia ja terveys': 'Hygiene and health',
    'Lemmikit': 'Pets',
    'Muut': 'Other',
  };

  const has = (key) => Object.prototype.hasOwnProperty.call(EN, key);

  function detectLang() {
    let saved = null;
    try { saved = window.localStorage.getItem(STORAGE_KEY); } catch (e) { saved = null; }
    if (saved === 'fi' || saved === 'en') return saved;
    const langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'fi'];
    return /^fi\b/i.test(langs[0] || '') ? 'fi' : 'en';
  }

  const lang = detectLang();

  // Kääntää tekstin ja täyttää paikat {nimi}.
  function t(key, vars) {
    const text = lang === 'en' && has(key) ? EN[key] : key;
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match);
  }

  // "1 tuote" / "3 tuotetta"
  const count = (n, one, many) => t(n === 1 ? one : many, { n });

  // Kääntää sivun kiinteät tekstit ja attribuutit (index.html).
  function apply() {
    document.documentElement.lang = lang;
    document.title = t('Kauppalista');
    if (lang === 'fi') return;
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', t(meta.getAttribute('content')));
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const key = node.nodeValue.trim();
      if (key && has(key)) node.nodeValue = node.nodeValue.replace(key, EN[key]);
    }
    document.querySelectorAll('[placeholder], [aria-label], [title]').forEach((element) => {
      ['placeholder', 'aria-label', 'title'].forEach((attr) => {
        const value = element.getAttribute(attr);
        if (value && has(value)) element.setAttribute(attr, EN[value]);
      });
    });
  }

  function setLang(next) {
    try { window.localStorage.setItem(STORAGE_KEY, next); } catch (e) { /* ei tallennusta */ }
    window.location.reload();
  }

  window.I18N = { lang, locale: lang === 'en' ? 'en-GB' : 'fi-FI', t, count, apply, setLang, keys: EN };
})();
