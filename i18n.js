// Kauppalistan tekstit suomeksi ja englanniksi, valmiit osastot sekä
// osaston arvaus tuotteen nimestä.
(function () {
  'use strict';

  var texts = {
    fi: {
      appName: 'Kauppalista',
      otherLang: 'In English',
      otherLangLabel: 'Switch to English',
      menu: 'Valikko',
      oldLists: 'Vanhat listat',
      storesMenu: 'Kaupat ja osastojärjestys',
      ownDepts: 'Omat osastot',
      share: 'Jaa lista perheelle',
      store: 'Kauppa',
      defaultOrder: 'Oletusjärjestys',
      manageStores: 'Muokkaa kauppoja…',
      tabList: 'Lista',
      tabHistory: 'Aiemmin ostetut',
      addPh: 'Lisää ostos, esim. maito',
      add: 'Lisää',
      listEmpty: 'Lista on tyhjä. Lisää ostos yllä tai valitse aiemmin ostetuista.',
      allBought: 'Kaikki on korissa! Merkitse kauppareissu valmiiksi alta.',
      cart: 'Korissa',
      finish: 'Kauppareissu valmis',
      finishNote: 'Korissa olevat tallentuvat vanhoihin listoihin ja aiemmin ostettuihin.',
      clearCart: 'Tyhjennä kori tallentamatta',
      history: 'Aiemmin ostetut',
      historyNote: 'Lisää listalle napauttamalla.',
      historyFilter: 'Hae aiemmin ostetuista',
      historyEmpty: 'Tähän tulevat ostetut tuotteet, kun ensimmäinen kauppareissu on merkitty valmiiksi.',
      times: function (n) { return n === 1 ? '1 kerta' : n + ' kertaa'; },
      onList: 'listalla',
      addNamed: function (name) { return 'Lisää listalle: ' + name; },
      changeDept: 'Vaihda osasto',
      remove: 'Poista',
      undo: 'Kumoa',
      removed: function (name) { return 'Poistettiin: ' + name; },
      alreadyOnList: function (name) { return name + ' on jo listalla.'; },
      pickDeptFor: function (name) { return 'Osasto: ' + name; },
      cancel: 'Peruuta',
      save: 'Tallenna',
      close: 'Sulje',
      storesTitle: 'Kaupat ja osastojärjestys',
      storesNote: 'Järjestä osastot siihen järjestykseen, jossa kuljet kaupassa. Lista näytetään valitun kaupan järjestyksessä.',
      newStore: 'Uusi kauppa',
      storeName: 'Kaupan nimi',
      storeNamePh: 'esim. Prisma Itäkeskus',
      orderTitle: 'Osastojen järjestys',
      moveUp: 'Siirrä ylemmäs',
      moveDown: 'Siirrä alemmas',
      deleteStore: 'Poista kauppa',
      confirmDeleteStore: function (name) { return 'Poistetaanko kauppa "' + name + '"?'; },
      storeSaved: function (name) { return 'Kauppa tallennettu: ' + name; },
      ownDeptsTitle: 'Omat osastot',
      ownDeptsNote: 'Lisää osastoja, joita valmiista ei löydy. Ne näkyvät kaikissa kaupoissa.',
      deptPh: 'Uuden osaston nimi',
      ownEmpty: 'Ei vielä omia osastoja.',
      deptExists: function (name) { return 'Osasto ' + name + ' on jo olemassa.'; },
      confirmDeleteDept: function (name) { return 'Poistetaanko osasto "' + name + '"? Sen ostokset siirtyvät osastoon Muut.'; },
      oldTitle: 'Vanhat listat',
      oldEmpty: 'Ei vielä vanhoja listoja. Kun merkitset kauppareissun valmiiksi, lista tallentuu tänne.',
      loading: 'Ladataan…',
      itemCount: function (n) { return n === 1 ? '1 ostos' : n + ' ostosta'; },
      reuse: 'Lisää listalle uudelleen',
      reused: function (n) { return n === 0 ? 'Kaikki ovat jo listalla.' : (n === 1 ? 'Lisättiin 1 ostos listalle.' : 'Lisättiin ' + n + ' ostosta listalle.'); },
      confirmDeleteOld: 'Poistetaanko tämä vanha lista?',
      shareTitle: 'Jaa lista perheelle',
      shareNote: 'Kaikki, joilla on tämä linkki, näkevät ja muokkaavat samaa listaa. Jaa se vain perheelle.',
      copy: 'Kopioi linkki',
      copied: 'Linkki kopioitu.',
      shareNative: 'Jaa…',
      shareText: 'Yhteinen kauppalistamme',
      tripSaved: 'Kauppareissu tallennettu vanhoihin listoihin.',
      cartEmpty: 'Korissa ei ole vielä mitään.',
      confirmClear: 'Tyhjennetäänkö kori tallentamatta ostoksia vanhoihin listoihin?',
      offline: 'Ei yhteyttä – tallennetaan, kun yhteys palaa',
      saving: 'Tallennetaan…',
      saveError: 'Tallennus epäonnistui. Yritä uudelleen.',
      loadError: 'Listan haku epäonnistui',
      locale: 'fi-FI'
    },
    en: {
      appName: 'Shopping list',
      otherLang: 'Suomeksi',
      otherLangLabel: 'Vaihda suomeksi',
      menu: 'Menu',
      oldLists: 'Old lists',
      storesMenu: 'Stores and department order',
      ownDepts: 'My departments',
      share: 'Share with family',
      store: 'Store',
      defaultOrder: 'Default order',
      manageStores: 'Edit stores…',
      tabList: 'List',
      tabHistory: 'Bought before',
      addPh: 'Add an item, e.g. milk',
      add: 'Add',
      listEmpty: 'The list is empty. Add an item above or pick one you bought before.',
      allBought: 'Everything is in the cart! Mark the shopping trip done below.',
      cart: 'In the cart',
      finish: 'Shopping trip done',
      finishNote: 'Items in the cart are saved to old lists and to items bought before.',
      clearCart: 'Empty the cart without saving',
      history: 'Bought before',
      historyNote: 'Tap to add to the list.',
      historyFilter: 'Search items bought before',
      historyEmpty: 'Items you buy appear here once the first shopping trip is marked done.',
      times: function (n) { return n === 1 ? 'once' : n + ' times'; },
      onList: 'on list',
      addNamed: function (name) { return 'Add to list: ' + name; },
      changeDept: 'Change department',
      remove: 'Remove',
      undo: 'Undo',
      removed: function (name) { return 'Removed: ' + name; },
      alreadyOnList: function (name) { return name + ' is already on the list.'; },
      pickDeptFor: function (name) { return 'Department: ' + name; },
      cancel: 'Cancel',
      save: 'Save',
      close: 'Close',
      storesTitle: 'Stores and department order',
      storesNote: 'Put the departments in the order you walk through the store. The list follows the order of the selected store.',
      newStore: 'New store',
      storeName: 'Store name',
      storeNamePh: 'e.g. Corner market',
      orderTitle: 'Department order',
      moveUp: 'Move up',
      moveDown: 'Move down',
      deleteStore: 'Delete store',
      confirmDeleteStore: function (name) { return 'Delete the store "' + name + '"?'; },
      storeSaved: function (name) { return 'Store saved: ' + name; },
      ownDeptsTitle: 'My departments',
      ownDeptsNote: 'Add departments that the built-in ones are missing. They are available in every store.',
      deptPh: 'New department name',
      ownEmpty: 'No departments of your own yet.',
      deptExists: function (name) { return 'The department ' + name + ' already exists.'; },
      confirmDeleteDept: function (name) { return 'Delete the department "' + name + '"? Its items move to Other.'; },
      oldTitle: 'Old lists',
      oldEmpty: 'No old lists yet. When you mark a shopping trip done, the list is saved here.',
      loading: 'Loading…',
      itemCount: function (n) { return n === 1 ? '1 item' : n + ' items'; },
      reuse: 'Add to the list again',
      reused: function (n) { return n === 0 ? 'Everything is already on the list.' : (n === 1 ? 'Added 1 item to the list.' : 'Added ' + n + ' items to the list.'); },
      confirmDeleteOld: 'Delete this old list?',
      shareTitle: 'Share the list with your family',
      shareNote: 'Everyone with this link sees and edits the same list. Share it only with your family.',
      copy: 'Copy link',
      copied: 'Link copied.',
      shareNative: 'Share…',
      shareText: 'Our shared shopping list',
      tripSaved: 'Shopping trip saved to old lists.',
      cartEmpty: 'There is nothing in the cart yet.',
      confirmClear: 'Empty the cart without saving the items to old lists?',
      offline: 'Offline – changes are saved when the connection returns',
      saving: 'Saving…',
      saveError: 'Saving failed. Please try again.',
      loadError: 'Could not load the list',
      locale: 'en-GB'
    }
  };

  // Valmiit osastot tyypillisessä kulkujärjestyksessä. Muut on aina viimeisenä.
  var departments = [
    { id: 'produce', icon: '🥕', fi: 'Hedelmät ja vihannekset', en: 'Fruit & vegetables' },
    { id: 'bakery', icon: '🍞', fi: 'Leipä ja leivonnaiset', en: 'Bread & bakery' },
    { id: 'meat', icon: '🥩', fi: 'Liha ja kala', en: 'Meat & fish' },
    { id: 'deli', icon: '🥪', fi: 'Leikkeleet ja valmisruoat', en: 'Deli & ready meals' },
    { id: 'dairy', icon: '🧀', fi: 'Maito, juusto ja munat', en: 'Dairy, cheese & eggs' },
    { id: 'dry', icon: '🥫', fi: 'Kuivatuotteet ja säilykkeet', en: 'Pantry & canned' },
    { id: 'frozen', icon: '🧊', fi: 'Pakasteet', en: 'Frozen' },
    { id: 'drinks', icon: '🧃', fi: 'Juomat', en: 'Drinks' },
    { id: 'snacks', icon: '🍫', fi: 'Makeiset ja naposteltavat', en: 'Sweets & snacks' },
    { id: 'household', icon: '🧻', fi: 'Koti ja siivous', en: 'Household & cleaning' },
    { id: 'personal', icon: '🧴', fi: 'Hygienia ja terveys', en: 'Personal care & health' },
    { id: 'kidspets', icon: '🐾', fi: 'Vauvat ja lemmikit', en: 'Baby & pets' },
    { id: 'other', icon: '🛒', fi: 'Muut', en: 'Other' }
  ];

  // Avainsanat pilkuin eroteltuina. Sana voi olla sanan alku tai osa
  // (yhdyssanat, taivutus), fraasi on usean sanan kokonaisuus.
  var keywords = {
    produce:
      'hedelmä, vihannes, omena, omeno, päärynä, banaani, appelsiini, mandariini, klementiini, sitruuna, lime, ' +
      'greippi, kiivi, mango, ananas, meloni, vesimeloni, viinirypäle, rypäle, mansik, mustik, vadelma, puoluk, ' +
      'karpalo, herukka, kirsik, marja, avokado, tomaat, kurkk, kurkut, salaat, rucola, pinaatti, lehtikaali, ' +
      'kaali, parsakaali, kukkakaali, porkkana, peruna, bataatti, sipuli, valkosipuli, purjo, paprika, chili, ' +
      'kesäkurpitsa, munakoiso, kurpitsa, sieni, siene, herkkusieni, kantarelli, inkivääri, persilja, tilli, ' +
      'basilika, korianteri, ruohosipuli, yrtti, retiisi, lanttu, nauris, punajuuri, selleri, parsa, taateli, ' +
      'luumu, persik, nektariini, ' +
      'fruit, vegetable, veggie, apple, pear, banana, orange, mandarin, clementine, lemon, grapefruit, kiwi, ' +
      'pineapple, melon, watermelon, grape, strawberr, blueberr, raspberr, cranberr, cherr, berry, berries, ' +
      'avocado, tomato, cucumber, lettuce, salad, rocket, arugula, spinach, kale, cabbage, broccoli, ' +
      'cauliflower, carrot, potato, sweet potato, onion, spring onion, garlic, leek, bell pepper, chilli, ' +
      'zucchini, courgette, eggplant, aubergine, pumpkin, squash, mushroom, ginger, parsley, dill, basil, ' +
      'coriander, cilantro, chives, herbs, radish, turnip, beetroot, celery, asparagus, plum, peach, nectarine',
    bakery:
      'leipä, leivät, ruisleipä, kauraleipä, paahtoleipä, patonki, patong, sämpylä, pulla, korvapuusti, ' +
      'munkki, wiener, croissant, näkkileipä, hapankorppu, korppu, rieska, tortilla, pita, piirakka, ' +
      'karjalanpiirakka, kakku, täytekakku, leivos, muffinssi, ' +
      'bread, loaf, baguette, bun, buns, roll, rolls, bagel, crispbread, tortilla, wrap, wraps, pitta, ' +
      'cake, pastry, muffin, donut, doughnut, pie',
    meat:
      'liha, jauheliha, naudanliha, nauta, härkä, possu, porsas, kana, broileri, kalkkuna, lammas, pihvi, ' +
      'file, filee, paisti, kylkiluu, lihapulla, makkara, nakki, nakit, grillimakkara, lenkki, pekoni, kala, ' +
      'lohi, kirjolohi, silakka, muikku, turska, seiti, kuha, ahven, katkarapu, äyriäi, simpuk, ' +
      'meat, mince, minced meat, beef, steak, pork, chicken, turkey, lamb, sausage, bacon, ribs, meatball, ' +
      'fish, salmon, trout, cod, shrimp, prawn, mussel',
    deli:
      'leikkele, kinkku, keittokinkku, salami, meetvursti, kalkkunaleike, broilerileike, maksamakkara, ' +
      'pasteija, patee, hummus, oliivi, valmisruoka, mikroateria, laatikko, lasagne, pizza, sushi, kebab, ' +
      'ham, cold cuts, deli, ready meal, lasagna, pizza, sushi, pate, olive',
    dairy:
      'maito, kevytmaito, täysmaito, laktoositon, piimä, kerma, kuohukerma, ruokakerma, vispikerma, ' +
      'kahvikerma, kermaviili, smetana, ranskankerma, rahka, jogurt, viili, juusto, emmental, edam, gouda, ' +
      'cheddar, mozzarella, feta, parmesaani, halloumi, tuorejuusto, raejuusto, sulatejuusto, leipäjuusto, ' +
      'voi, margariini, levite, kananmuna, muna, munat, kaurajuoma, kauramaito, soijajuoma, mantelijuoma, ' +
      'vanukas, ' +
      'milk, cream, sour cream, cream cheese, yogurt, yoghurt, quark, cheese, mozzarella, parmesan, butter, ' +
      'margarine, egg, eggs, oat milk, oat drink, soy milk, almond milk, pudding',
    dry:
      'pasta, spagetti, makaroni, nuudeli, lasagnelevy, riisi, couscous, bulgur, kvinoa, puuro, hiutale, ' +
      'mysli, granola, muro, jauho, sokeri, siirappi, suola, pippuri, mauste, kaneli, kardemumma, curry, ' +
      'öljy, oliiviöljy, rypsiöljy, etikka, ketsuppi, sinappi, majoneesi, kastike, pastakastike, ' +
      'soijakastike, liemikuutio, fondi, säilyk, tomaattimurska, murska, sose, tonnikala, papu, pavut, ' +
      'kikherne, linssi, hunaja, hillo, marmeladi, maapähkinävoi, leivinjauhe, ruokasooda, hiiva, kaakao, ' +
      'kahvi, tee, pähkinä, manteli, rusina, siemen, maustekurkku, ' +
      'pasta, spaghetti, macaroni, noodle, rice, couscous, quinoa, porridge, oats, oatmeal, cereal, muesli, ' +
      'flour, sugar, syrup, salt, black pepper, spice, cinnamon, curry, olive oil, oil, vinegar, ketchup, ' +
      'mustard, mayo, mayonnaise, sauce, soy sauce, stock, stock cube, canned, tinned, tomato paste, ' +
      'chopped tomatoes, tuna, beans, chickpea, lentil, honey, jam, peanut butter, baking powder, ' +
      'baking soda, yeast, cocoa, coffee, tea, nuts, almond, raisin, seeds',
    frozen:
      'jäätelö, mehujää, jääpala, ranskalai, kalapuik, ' +
      'ice cream, ice cubes, ice lolly, popsicle, fries, french fries, fish fingers, fish sticks',
    drinks:
      'juoma, mehu, täysmehu, limsa, limonadi, virvoitusjuoma, kivennäisvesi, vesi, kokis, cola, olut, olue, ' +
      'kalja, siideri, lonkero, viini, punaviini, valkoviini, kuohuviini, energiajuoma, smoothie, ' +
      'drink, juice, soda, lemonade, water, sparkling water, coke, beer, cider, wine, energy drink, smoothie',
    snacks:
      'suklaa, suklaamuna, karkki, karkit, makeinen, irtokarkki, lakritsi, salmiakki, purukumi, sipsi, ' +
      'perunalastu, lastu, naksu, popcorn, poppari, pähkinäsekoitus, keksi, pipari, piparkakku, ' +
      'riisikakku, ' +
      'chocolate, candy, sweets, crisps, chips, snack, licorice, liquorice, chewing gum, gum, cookie, ' +
      'biscuit, lollipop',
    household:
      'wc-paperi, vessapaperi, talouspaperi, paperi, nenäliina, lautasliina, pesuaine, astianpesuaine, ' +
      'tiskiaine, konetiskiaine, pyykinpesuaine, huuhteluaine, puhdistusaine, roskapussi, jätesäkki, ' +
      'pakastepussi, folio, leivinpaperi, kelmu, kertakäyttö, kynttilä, paristo, patteri, lamppu, lamput, ' +
      'tiskiharja, pesusieni, tiskisieni, rätti, siivous, suodatin, tulitik, ' +
      'toilet paper, toilet roll, toilet, kitchen roll, paper towel, tissues, napkin, detergent, ' +
      'washing up liquid, dish soap, dishwasher tablets, laundry, fabric softener, cleaner, bin bags, ' +
      'bin bag, trash bag, garbage bag, freezer bag, foil, cling film, plastic wrap, baking paper, candle, ' +
      'battery, batteries, light bulb, sponge, cloth, coffee filter, matches',
    personal:
      'shampoo, hoitoaine, saippua, suihkusaippua, suihkugeeli, hammastahna, hammasharja, hammaslanka, ' +
      'deodorantti, deo, partahöylä, partaterä, partavaahto, aurinkorasva, aurinkovoide, voide, käsirasva, ' +
      'huulirasva, meikki, ripsiväri, laastari, lääke, särkylääke, burana, panadol, vitamiini, ' +
      'terveysside, tamponi, pikkuhousunsuoja, vanupuikko, vanulappu, ' +
      'shampoo, conditioner, soap, shower gel, body wash, toothpaste, toothbrush, floss, deodorant, razor, ' +
      'shaving foam, shaving cream, sunscreen, sun cream, lotion, moisturiser, moisturizer, hand cream, ' +
      'lip balm, makeup, mascara, plaster, band-aid, painkiller, paracetamol, ibuprofen, medicine, vitamin, ' +
      'tampon, cotton buds, cotton pads',
    kidspets:
      'vaippa, vaipat, vauva, vauvanruoka, lastenruoka, korvike, tuttipullo, tutti, kosteuspyyh, ' +
      'kissan, koiran, kissanruoka, koiranruoka, kissanhiekka, lemmikki, ' +
      'nappy, nappies, diaper, diapers, baby food, baby wipes, formula, wipes, cat food, dog food, ' +
      'cat litter, pet food'
  };

  // Ehdottomat säännöt ennen avainsanoja: pakasteet tunnistaa etuliitteestä.
  var rules = [
    { re: /(^|\s)frozen(\s|$)/, dept: 'frozen' },
    { re: /pakaste(?!pussi|rasia)/, dept: 'frozen' }
  ];

  var SPLIT = /[\s,.;:!?()\[\]\/\\+&"'*_-]+/;

  function tokens(text) {
    return String(text || '').toLowerCase().split(SPLIT).filter(Boolean);
  }

  // Avainsanat valmiiksi pilkottuina: { text, dept, phrase }
  var entries = [];
  Object.keys(keywords).forEach(function (dept) {
    keywords[dept].split(',').forEach(function (raw) {
      var t = tokens(raw).join(' ');
      if (t) entries.push({ text: t, dept: dept, phrase: t.indexOf(' ') !== -1 });
    });
  });

  // Palauttaa osaston tunnisteen tai 'other'.
  function guessDepartment(name) {
    var words = tokens(name);
    if (!words.length) return 'other';
    var joined = words.join(' ');
    for (var r = 0; r < rules.length; r++) {
      if (rules[r].re.test(joined)) return rules[r].dept;
    }
    var padded = ' ' + joined + ' ';
    var best = 'other';
    var bestScore = 0;
    entries.forEach(function (e) {
      var score = 0;
      if (e.phrase) {
        var at = padded.indexOf(' ' + e.text + ' ');
        if (at !== -1) {
          score = e.text.length + 25;
          if (at + e.text.length + 2 === padded.length) score += 12; // fraasi lopussa
        }
      } else {
        words.forEach(function (w, i) {
          var pos = w.indexOf(e.text);
          if (pos === -1) return;
          var s = e.text.length;
          if (w === e.text) s += 20;                                  // koko sana
          else if (w.length - pos - e.text.length <= 2) s += 10;      // yhdyssanan loppuosa
          if (i === words.length - 1) s += 12;                        // viimeinen sana ratkaisee
          if (s > score) score = s;
        });
      }
      if (score > bestScore) {
        bestScore = score;
        best = e.dept;
      }
    });
    return best;
  }

  window.KL = {
    texts: texts,
    departments: departments,
    guessDepartment: guessDepartment
  };
})();
