// Käyttöliittymän tekstit (suomi ja englanti), valmiit osastot ja
// avainsanat, joilla uuden ostoksen osasto arvataan.
(function () {
  'use strict';

  var STRINGS = {
    fi: {
      appTitle: 'Kauppalista',
      addPlaceholder: 'Lisää ostos, esim. maito',
      add: 'Lisää',
      store: 'Kauppa',
      noStore: 'Oletusjärjestys',
      editStores: 'Kaupat ja järjestys…',
      menu: 'Valikko',
      oldLists: 'Vanhat listat',
      departments: 'Omat osastot',
      share: 'Jaa lista',
      language: 'In English',
      tabList: 'Lista',
      tabHistory: 'Aiemmin ostetut',
      emptyList: 'Lista on tyhjä. Lisää ostos yllä tai valitse aiemmin ostetuista.',
      inCart: 'Korissa',
      finishTrip: 'Kauppareissu valmis',
      finishHint: 'Korissa olevat tallentuvat vanhoihin listoihin.',
      clearDone: 'Poista korista tallentamatta',
      history: 'Aiemmin ostetut',
      historyHint: 'Lisää listalle napauttamalla.',
      historySearch: 'Hae aiemmin ostetuista',
      historyEmpty: 'Täällä näkyvät tuotteet, kun ensimmäinen kauppareissu on merkitty valmiiksi.',
      times: function (n) { return n === 1 ? '1 kerta' : n + ' kertaa'; },
      onList: 'listalla',
      remove: 'Poista',
      close: 'Sulje',
      save: 'Tallenna',
      cancel: 'Peruuta',
      changeDept: 'Vaihda osasto',
      deptFor: function (name) { return 'Osasto: ' + name; },
      storesTitle: 'Kaupat',
      storesHint: 'Tallenna kullekin kaupalle oma osastojärjestys. Lista näytetään valitun kaupan järjestyksessä.',
      newStore: 'Uusi kauppa',
      storeName: 'Kaupan nimi',
      storeNamePh: 'esim. K-Citymarket Kannelmäki',
      orderTitle: 'Osastojen järjestys',
      moveUp: 'Siirrä ylös',
      moveDown: 'Siirrä alas',
      deleteStore: 'Poista kauppa',
      confirmDeleteStore: function (n) { return 'Poistetaanko kauppa "' + n + '"?'; },
      deptsTitle: 'Omat osastot',
      deptsHint: 'Luo osastoja, joita valmiista ei löydy. Ne näkyvät kaikissa kaupoissa.',
      newDeptPh: 'Uuden osaston nimi',
      noCustomDepts: 'Ei vielä omia osastoja.',
      confirmDeleteDept: function (n) { return 'Poistetaanko osasto "' + n + '"? Sen ostokset siirtyvät osastoon Muut.'; },
      oldListsTitle: 'Vanhat listat',
      oldListsEmpty: 'Ei vielä vanhoja listoja. Merkitse kauppareissu valmiiksi, niin lista tallentuu tänne.',
      items: function (n) { return n === 1 ? '1 tuote' : n + ' tuotetta'; },
      reuse: 'Lisää listalle uudelleen',
      reused: function (n) { return n === 0 ? 'Kaikki ovat jo listalla.' : 'Lisättiin ' + n + ' ostosta listalle.'; },
      confirmDeleteOld: 'Poistetaanko tämä vanha lista?',
      shareTitle: 'Jaa lista perheelle',
      shareHint: 'Kaikki, joilla on tämä linkki, näkevät ja muokkaavat samaa listaa. Älä jaa linkkiä muille.',
      copy: 'Kopioi linkki',
      copied: 'Linkki kopioitu',
      shareText: 'Yhteinen kauppalistamme',
      tripSaved: 'Kauppareissu tallennettu vanhoihin listoihin.',
      nothingInCart: 'Korissa ei ole mitään.',
      offline: 'Ei yhteyttä – muutokset tallennetaan, kun yhteys palaa',
      saving: 'Tallennetaan…',
      error: 'Tallennus epäonnistui. Yritä uudelleen.',
      loadError: 'Listan lataus epäonnistui.',
      undo: 'Kumoa',
      removedItem: function (n) { return 'Poistettiin ' + n; },
      alreadyOnList: function (n) { return n + ' on jo listalla.'; },
      confirmClearDone: 'Poistetaanko korissa olevat tallentamatta niitä vanhoihin listoihin?',
      dateFmt: 'fi-FI'
    },
    en: {
      appTitle: 'Shopping list',
      addPlaceholder: 'Add an item, e.g. milk',
      add: 'Add',
      store: 'Store',
      noStore: 'Default order',
      editStores: 'Stores and order…',
      menu: 'Menu',
      oldLists: 'Old lists',
      departments: 'My departments',
      share: 'Share list',
      language: 'Suomeksi',
      tabList: 'List',
      tabHistory: 'Bought before',
      emptyList: 'The list is empty. Add an item above or pick one you bought before.',
      inCart: 'In the cart',
      finishTrip: 'Shopping trip done',
      finishHint: 'Items in the cart are saved to old lists.',
      clearDone: 'Remove from cart without saving',
      history: 'Bought before',
      historyHint: 'Tap to add to the list.',
      historySearch: 'Search items bought before',
      historyEmpty: 'Items appear here once the first shopping trip is marked done.',
      times: function (n) { return n === 1 ? 'once' : n + ' times'; },
      onList: 'on list',
      remove: 'Remove',
      close: 'Close',
      save: 'Save',
      cancel: 'Cancel',
      changeDept: 'Change department',
      deptFor: function (name) { return 'Department: ' + name; },
      storesTitle: 'Stores',
      storesHint: 'Save a department order for each store. The list is shown in the order of the selected store.',
      newStore: 'New store',
      storeName: 'Store name',
      storeNamePh: 'e.g. Corner market',
      orderTitle: 'Department order',
      moveUp: 'Move up',
      moveDown: 'Move down',
      deleteStore: 'Delete store',
      confirmDeleteStore: function (n) { return 'Delete the store "' + n + '"?'; },
      deptsTitle: 'My departments',
      deptsHint: 'Create departments that are missing from the built-in ones. They are available in every store.',
      newDeptPh: 'New department name',
      noCustomDepts: 'No departments of your own yet.',
      confirmDeleteDept: function (n) { return 'Delete the department "' + n + '"? Its items move to Other.'; },
      oldListsTitle: 'Old lists',
      oldListsEmpty: 'No old lists yet. Mark a shopping trip done and the list is saved here.',
      items: function (n) { return n === 1 ? '1 item' : n + ' items'; },
      reuse: 'Add to the list again',
      reused: function (n) { return n === 0 ? 'Everything is already on the list.' : 'Added ' + n + ' items to the list.'; },
      confirmDeleteOld: 'Delete this old list?',
      shareTitle: 'Share the list with your family',
      shareHint: 'Everyone with this link sees and edits the same list. Do not share it with others.',
      copy: 'Copy link',
      copied: 'Link copied',
      shareText: 'Our shared shopping list',
      tripSaved: 'Shopping trip saved to old lists.',
      nothingInCart: 'There is nothing in the cart.',
      offline: 'Offline – changes are saved when the connection returns',
      saving: 'Saving…',
      error: 'Saving failed. Please try again.',
      loadError: 'Loading the list failed.',
      undo: 'Undo',
      removedItem: function (n) { return 'Removed ' + n; },
      alreadyOnList: function (n) { return n + ' is already on the list.'; },
      confirmClearDone: 'Remove the items in the cart without saving them to old lists?',
      dateFmt: 'en-GB'
    }
  };

  // Valmiit osastot oletusjärjestyksessä (tyypillinen kierto kaupassa).
  var DEPARTMENTS = [
    { id: 'produce', fi: 'Hedelmät ja vihannekset', en: 'Fruit & vegetables', icon: '🥕' },
    { id: 'bakery', fi: 'Leipä ja leivonnaiset', en: 'Bread & bakery', icon: '🍞' },
    { id: 'meat', fi: 'Liha ja kala', en: 'Meat & fish', icon: '🥩' },
    { id: 'deli', fi: 'Leikkeleet ja valmisruoat', en: 'Deli & ready meals', icon: '🥪' },
    { id: 'dairy', fi: 'Maito, juusto ja munat', en: 'Dairy, cheese & eggs', icon: '🧀' },
    { id: 'dry', fi: 'Kuivatuotteet ja säilykkeet', en: 'Pantry & canned', icon: '🥫' },
    { id: 'frozen', fi: 'Pakasteet', en: 'Frozen', icon: '🧊' },
    { id: 'drinks', fi: 'Juomat', en: 'Drinks', icon: '🧃' },
    { id: 'snacks', fi: 'Makeiset ja naposteltavat', en: 'Sweets & snacks', icon: '🍫' },
    { id: 'household', fi: 'Koti ja siivous', en: 'Household & cleaning', icon: '🧽' },
    { id: 'personal', fi: 'Hygienia ja terveys', en: 'Personal care & health', icon: '🧴' },
    { id: 'baby', fi: 'Vauvat ja lemmikit', en: 'Baby & pets', icon: '🍼' },
    { id: 'other', fi: 'Muut', en: 'Other', icon: '🛒' }
  ];

  // Avainsanat (sanan alkuja tai osia). Pidempi osuma voittaa.
  var KEYWORDS = {
    produce: 'omena peruna porkkana sipuli tomaatti kurkku salaatti banaani appelsiini sitruuna lime päärynä viinirypä rypäle mansikka mustikka vadelma puolukka marja avokado paprika kesäkurpitsa kaali parsakaali kukkakaali pinaatti valkosipuli inkivääri chili sieni herkkusieni kantarelli persilja tilli basilika korianteri yrtti retiisi lanttu nauris punajuuri selleri purjo kiivi mango ananas meloni vesimeloni luumu persikka nektariini taateli rucola lehtikaali parsa herne maissintähkä hedelm vihannes ' +
      'apple potato carrot onion tomato cucumber lettuce salad banana orange lemon pear grape strawberr blueberr raspberr berry berries avocado pepper zucchini cabbage broccoli cauliflower spinach garlic ginger mushroom parsley dill basil coriander cilantro herb radish turnip beetroot celery leek kiwi pineapple melon plum peach nectarine fruit vegetable',
    bakery: 'leipä ruisleipä paahtoleipä patonki sämpylä pulla korvapuusti croissant näkkileipä hapankorppu korppu tortilla pita lavash rieska karjalanpiir piirakka munkki wiener kakku leivos keksi ' +
      'bread baguette bun roll croissant bagel tortilla pita crispbread cake pastry muffin donut doughnut cookie biscuit',
    meat: 'liha jauheliha kana broileri kalkkuna possu sika nauta härkä lammas pihvi fileepihvi file kinkkupaisti paisti kylkiluu ribs makkara nakki grillimakkara pekoni kala lohi kirjolohi silakka muikku tonnikalafilee turska seiti kuha ahven katkarapu äyriäi simpuk ' +
      'meat mince beef chicken turkey pork lamb steak fillet sausage bacon fish salmon trout cod tuna fillet shrimp prawn mussel',
    deli: 'leikkele kinkku salami meetvursti kalkkunaleike broilerileike hummus valmisruoka laatikko lasagne pizza sushi salaattiateria pasteija patee oliivi ' +
      'ham salami cold cuts deli ready meal lasagna pizza sushi pate olive',
    dairy: 'maito kevytmaito rasvaton täysmaito piimä kerma kuohukerma ruokakerma kermaviili smetana rahka jogurtti viili juusto emmental edam gouda mozzarella feta parmesan halloumi tuorejuusto raejuusto voi margariini levite muna kananmuna kaurajuoma soijajuoma kaurajogurtti vanukas ' +
      'milk cream yogurt yoghurt quark cheese cheddar mozzarella feta parmesan halloumi butter margarine spread egg eggs oat drink oat milk soy milk pudding',
    dry: 'pasta spagetti makaroni nuudeli riisi puuro kaurahiutale hiutale mysli myslit granola muro jauho vehnäjauho sokeri suola pippuri mauste kaneli öljy oliiviöljy rypsiöljy etikka ketsuppi sinappi majoneesi kastike pastakastike soija liemikuutio fondi säilyke tomaattimurska tonnikala papu pavut kikherne linssi hunaja hillo maapähkinävoi leivinjauhe hiiva kaakao kahvi tee pähkinä manteli rusina siemen ' +
      'pasta spaghetti macaroni noodle rice porridge oats oatmeal cereal muesli granola flour sugar salt spice cinnamon oil vinegar ketchup mustard mayo mayonnaise sauce stock soy canned tinned beans chickpea lentil honey jam peanut butter baking powder yeast cocoa coffee tea nuts almond raisin seeds',
    frozen: 'pakaste pakastevihannes jäätelö mehujää pakastepizza pakastemarja ranskalai pinaattiletu kalapuikko jää ' +
      'frozen ice cream ice lolly popsicle fries fish fingers fish sticks ice',
    drinks: 'mehu täysmehu limsa limonadi kivennäisvesi vesi kokis cola olut siideri lonkero viini kuohuviini energiajuoma smoothie ' +
      'juice soda lemonade sparkling water water cola coke beer cider wine energy drink smoothie',
    snacks: 'suklaa karkki karkit makeinen irtokarkki sipsi perunalastu popcorn pähkinäsekoitus keksit pipari lakritsi salmiakki purukumi ' +
      'chocolate candy sweets crisps chips popcorn snack licorice liquorice gum',
    household: 'wc-paperi vessapaperi talouspaperi pyyhe lautasliina pesuaine astianpesu tiskiaine pyykinpesu huuhteluaine roskapussi jätesäkki pakastepussi folio leivinpaperi kertakäyttö kynttilä paristo patteri lamppu tiskiharja sieni siivous ' +
      'toilet paper kitchen roll paper towel napkin detergent dish soap dishwasher laundry softener bin bag trash bag garbage bag foil baking paper candle battery batteries bulb sponge cleaning',
    personal: 'shampoo hoitoaine saippua suihkusaippua käsisaippua hammastahna hammasharja hammaslanka deodorantti deo partahöylä partavaahto aurinkorasva voide rasva meikki laastari särkylääke buranna panadol vitamiini terveyssiteet tamponi vanupuikko ' +
      'shampoo conditioner soap shower gel toothpaste toothbrush floss deodorant razor shaving sunscreen lotion cream makeup plaster band-aid painkiller paracetamol ibuprofen vitamin pads tampon cotton buds',
    baby: 'vaippa vaipat vauvanruoka äidinmaito korvike soseet sose kissanruoka koiranruoka kissanhiekka lemmikki ' +
      'nappy nappies diaper diapers baby food formula cat food dog food cat litter pet'
  };

  // Rakennetaan avainsanalista: [{ word, dept }]
  var KEYWORD_LIST = [];
  Object.keys(KEYWORDS).forEach(function (dept) {
    KEYWORDS[dept].split(/\s+/).forEach(function (w) {
      w = w.trim().toLowerCase();
      if (w) KEYWORD_LIST.push({ word: w, dept: dept });
    });
  });

  // Arvaa osaston tuotteen nimestä. Palauttaa osaston id:n tai 'other'.
  function guessDepartment(name) {
    var text = String(name || '').toLowerCase().trim();
    if (!text) return 'other';
    var words = text.split(/[\s,.;:\-\/]+/).filter(Boolean);
    var best = null;
    var bestScore = 0;
    KEYWORD_LIST.forEach(function (k) {
      words.forEach(function (w, idx) {
        var pos = w.indexOf(k.word);
        if (pos === -1) return;
        var score = k.word.length;
        if (w === k.word) score += 20;              // täsmälleen sama sana
        else if (w.length - (pos + k.word.length) <= 2) score += 10; // yhdyssanan loppu (esim. kauramaito)
        if (idx === words.length - 1) score += 3;   // viimeinen sana ratkaisee usein
        if (score > bestScore) { bestScore = score; best = k.dept; }
      });
    });
    return best || 'other';
  }

  window.KL_I18N = {
    STRINGS: STRINGS,
    DEPARTMENTS: DEPARTMENTS,
    guessDepartment: guessDepartment
  };
})();
