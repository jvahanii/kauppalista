// Kaupan osastot ja tuotesanasto: tuotteen nimestä arvataan osasto ja emoji.
(function () {
  'use strict';

  // Oletusosastojen nimet käännetään käyttöliittymän kielelle.
  var T = window.I18N ? window.I18N.t : function (text) { return text; };

  // Oletusjärjestys: tavallinen kulkujärjestys suomalaisessa ruokakaupassa.
  var DEPARTMENTS = [
    { id: 'hevi', name: 'Hedelmät ja vihannekset', emoji: '🥦' },
    { id: 'leipa', name: 'Leivät ja leivonnaiset', emoji: '🍞' },
    { id: 'liha', name: 'Liha ja kala', emoji: '🥩' },
    { id: 'maito', name: 'Maitotuotteet', emoji: '🥛' },
    { id: 'juusto', name: 'Juustot', emoji: '🧀' },
    { id: 'munat', name: 'Munat', emoji: '🥚' },
    { id: 'pakaste', name: 'Pakasteet', emoji: '🧊' },
    { id: 'kuiva', name: 'Kuivatuotteet ja säilykkeet', emoji: '🥫' },
    { id: 'herkku', name: 'Makeiset ja naposteltavat', emoji: '🍫' },
    { id: 'juoma', name: 'Juomat', emoji: '🥤' },
    { id: 'koti', name: 'Koti ja siivous', emoji: '🧽' },
    { id: 'hygienia', name: 'Hygienia ja terveys', emoji: '🧴' },
    { id: 'lemmikki', name: 'Lemmikit', emoji: '🐾' },
    { id: 'muut', name: 'Muut', emoji: '🛒' },
  ];

  // Sanat ovat sanan alkuja tai osia ("omen" osuu sanoihin omena, omenoita, omenamehu).
  // "=" alussa tarkoittaa, että koko sanan pitää olla täsmälleen tämä.
  var WORDS = [];
  function add(dept, emoji, stems) {
    stems.split(' ').forEach(function (stem) {
      var exact = stem.charAt(0) === '=';
      WORDS.push({ stem: exact ? stem.slice(1) : stem, exact: exact, dept: dept, emoji: emoji });
    });
  }

  add('hevi', '🍎', 'omen hedelm');
  add('hevi', '🍌', 'banaan');
  add('hevi', '🍊', 'appelsiin mandariin klementiin');
  add('hevi', '🍋', 'sitruun lime');
  add('hevi', '🍐', 'pääryn');
  add('hevi', '🍇', 'rypäle rypälei viinirypäl');
  add('hevi', '🍓', 'mansik vadelm');
  add('hevi', '🫐', 'mustik marja marjo puolukk');
  add('hevi', '🥝', 'kiivi');
  add('hevi', '🍍', 'ananas');
  add('hevi', '🍈', 'melon');
  add('hevi', '🍉', 'vesimelon');
  add('hevi', '🍑', 'persik nektariin');
  add('hevi', '🍒', 'kirsik');
  add('hevi', '🥭', 'mango');
  add('hevi', '🥥', 'kookos');
  add('hevi', '🥑', 'avokad');
  add('hevi', '🍅', 'tomaat');
  add('hevi', '🥒', 'kurkku kurkk kesäkurpits');
  add('hevi', '🫑', 'paprik');
  add('hevi', '🥬', 'salaat rucola pinaat kaali purjo seller');
  add('hevi', '🥦', 'parsakaal vihann');
  add('hevi', '🥕', 'porkkan lanttu nauri punajuur');
  add('hevi', '🥔', 'peruna peruno');
  add('hevi', '🍠', 'bataat');
  add('hevi', '🧅', 'sipul');
  add('hevi', '🧄', 'valkosipul');
  add('hevi', '🍄', 'sien herkkusien');
  add('hevi', '🌶️', 'chili jalapen');
  add('hevi', '🌿', 'persilj tilli basilik korianter yrtti yrtit inkivää ruohosipul');
  add('hevi', '🌽', 'maissintähk');
  add('hevi', '🍆', 'munakois');

  add('leipa', '🍞', 'leip leiv ruisleip paahtoleip näkkileip');
  add('leipa', '🥖', 'patong sämpyl');
  add('leipa', '🥐', 'croissant =pulla =pullat =pullia korvapuust');
  add('leipa', '🫓', 'tortill =pita rieska');
  add('leipa', '🥯', 'bagel');
  add('leipa', '🍔', 'hampurilaissämpyl');
  add('leipa', '🧁', 'muffin');
  add('leipa', '🍩', 'donitsi munkki munkke');
  add('leipa', '🍰', 'kakku kakkuj leivos');
  add('leipa', '🥧', 'piirak piiras');

  add('liha', '🥩', 'liha jauheliha pihvi naut häränlih lammas =paisti fileepihv');
  add('liha', '🍖', 'possu sianlih porsa kassler kinkk kinku leikkele salami meetvurst');
  add('liha', '🍗', '=kana kanaa kanafil kanan kanoja broiler kalkkun');
  add('liha', '🥓', 'pekon');
  add('liha', '🌭', 'makkar nakki nakke =nakit grillimakkar');
  add('liha', '🥙', 'kebab');
  add('liha', '🐟', 'kala lohi =lohta lohifile turska seiti siika muikku muiku silak ahven kirjoloh');
  add('liha', '🦐', 'katkarap rapu ravu');

  add('maito', '🥛', 'maito maidot piimä kefiir kaurajuom soijajuom mantelijuom');
  add('maito', '🥛', 'kerma smetana creme fraiche ranskankerm');
  add('maito', '🥣', 'jogurt viili rahka skyr');
  add('maito', '🍮', 'vanuk');
  add('maito', '🧈', '=voi =voita levite margariin oivariin');
  add('juusto', '🧀', 'juusto mozzarell =feta fetaa parmesa halloum emmental cheddar');
  add('munat', '🥚', 'kananmun =muna =munat =munia =munaa');

  add('pakaste', '🧊', 'pakaste pakast');
  add('pakaste', '🍦', 'jäätelö jäätel =jäätis');
  add('pakaste', '🍧', 'mehujää');
  add('pakaste', '🍕', 'pizza');
  add('pakaste', '🍟', 'ranskalai');
  add('pakaste', '🐟', 'kalapuik');

  add('kuiva', '🍝', 'pasta spaget makaron lasagne');
  add('kuiva', '🍜', 'nuudel');
  add('kuiva', '🍚', 'riisi =riisiä');
  add('kuiva', '🌾', 'jauho leivinjauh hiiva');
  add('kuiva', '🍬', 'sokeri');
  add('kuiva', '🧂', 'suola =suolaa pippur maust kanel vanilj');
  add('kuiva', '🥣', 'hiutal mysli granola muro puuro =kaura');
  add('kuiva', '☕', 'kahvi');
  add('kuiva', '🍵', '=tee =teetä teepus');
  add('kuiva', '🫖', 'kaakao');
  add('kuiva', '🥫', 'säilyk murska =pavut papu pavu linssi kikhern tonnikal =maissi =maissia');
  add('kuiva', '🫒', 'öljy oliiv');
  add('kuiva', '🥫', 'ketsup sinap majonee kastike =soija soijakastik liemikuut liemi etikka');
  add('kuiva', '🍯', 'hunaj hillo');
  add('kuiva', '🥜', 'maapähkinävoi');
  add('kuiva', '🌰', 'siemen rusin');
  add('kuiva', '🍞', 'korppu');

  add('herkku', '🍫', 'suklaa');
  add('herkku', '🍬', 'karkki karkke makeis pastill tikkari marmelad lakrits salmiak purukum herkku');
  add('herkku', '🍪', 'keksi keksej pikkuleip');
  add('herkku', '🥜', 'pähkin manteli =cashew');
  add('herkku', '🍿', 'popcorn');
  add('herkku', '🥔', 'sipsi =sipsit sipsej perunalastu');
  add('herkku', '🌮', 'nacho');

  add('juoma', '🧃', 'mehu =mehua tuoremehu');
  add('juoma', '🥤', 'limu limsa =kola coca pepsi energiajuom juoma =juomat smoothie');
  add('juoma', '💧', 'vesi =vettä kivennäisvesi =vichy');
  add('juoma', '🍺', 'olut =oluet =olutta kalja kotikalja lonkero siideri');
  add('juoma', '🍷', 'viini =viinit');
  add('juoma', '🍾', 'kuohuviin');

  add('koti', '🧻', 'paperi wc-paper vessapaper talouspaper servieti lautasliin');
  add('koti', '🧽', 'pesuaine tiskiaine astianpesu pyykinpesu pesujauh huuhteluain tiskiharj tiskisien siivous puhdistus');
  add('koti', '🗑️', 'roskapus jätepus');
  add('koti', '🛍️', 'pussi =pussit pakastepus');
  add('koti', '📦', 'folio leivinpaper kelmu tuorekelm');
  add('koti', '🕯️', 'kynttil');
  add('koti', '🔋', 'paristo');
  add('koti', '💡', 'lamppu polttim');

  add('hygienia', '🧴', 'shampoo hoitoain voide rasva suihkugeel deodor =deo aurinkorasv huulirasv kosteusvoid');
  add('hygienia', '🧼', 'saippu');
  add('hygienia', '🦷', 'hammastahn hammasharj hammaslank');
  add('hygienia', '🪒', 'partahöyl partavaah');
  add('hygienia', '🩹', 'laastar');
  add('hygienia', '💊', 'lääke särkylääk burana panadol vitamiin');
  add('hygienia', '👶', 'vaippa vaipat vaippoj kosteuspyyhk');
  add('hygienia', '🤧', 'nenäliin');
  add('hygienia', '🌸', 'tampon =side =siteet kuukautis');

  add('lemmikki', '🐱', 'kissanruok kissanhiekk =kissa');
  add('lemmikki', '🐶', 'koiranruok =koira =koiran');
  add('lemmikki', '🐾', 'lemmik');

  // Englanninkieliset tuotenimet (koko sana; monikko mukana).
  function en(dept, emoji, words) {
    add(dept, emoji, words.split(' ').map(function (w) { return '=' + w; }).join(' '));
  }
  en('hevi', '🍎', 'apple apples fruit fruits');
  en('hevi', '🍌', 'banana bananas');
  en('hevi', '🍊', 'orange oranges mandarin mandarins clementine clementines');
  en('hevi', '🍋', 'lemon lemons lime limes');
  en('hevi', '🍐', 'pear pears');
  en('hevi', '🍇', 'grape grapes');
  en('hevi', '🍓', 'strawberry strawberries raspberry raspberries');
  en('hevi', '🫐', 'blueberry blueberries berries lingonberries');
  en('hevi', '🥝', 'kiwi kiwis');
  en('hevi', '🍍', 'pineapple');
  en('hevi', '🍈', 'melon');
  en('hevi', '🍉', 'watermelon');
  en('hevi', '🍑', 'peach peaches nectarine nectarines');
  en('hevi', '🥭', 'mango mangoes');
  en('hevi', '🥑', 'avocado avocados');
  en('hevi', '🍅', 'tomato tomatoes');
  en('hevi', '🥒', 'cucumber cucumbers zucchini courgette');
  en('hevi', '🫑', 'pepper peppers capsicum');
  en('hevi', '🥬', 'lettuce salad spinach cabbage leek celery kale');
  en('hevi', '🥦', 'broccoli cauliflower vegetables veggies');
  en('hevi', '🥕', 'carrot carrots beetroot beetroots turnip swede');
  en('hevi', '🥔', 'potato potatoes');
  en('hevi', '🧅', 'onion onions');
  en('hevi', '🧄', 'garlic');
  en('hevi', '🍄', 'mushroom mushrooms');
  en('hevi', '🫛', 'peas');
  en('hevi', '🌿', 'parsley dill basil coriander herbs ginger chives');

  en('leipa', '🍞', 'bread loaf toast');
  en('leipa', '🥖', 'baguette rolls roll buns bun');
  en('leipa', '🥐', 'croissant croissants pastry pastries');
  en('leipa', '🫓', 'tortilla tortillas wraps pita');
  en('leipa', '🥯', 'bagel bagels');
  en('leipa', '🧁', 'muffin muffins');
  en('leipa', '🍩', 'doughnut doughnuts donut donuts');
  en('leipa', '🍰', 'cake cakes');
  en('leipa', '🥧', 'pie pies');

  en('liha', '🥩', 'meat beef steak mince lamb');
  en('liha', '🍖', 'pork ham salami');
  en('liha', '🍗', 'chicken turkey');
  en('liha', '🥓', 'bacon');
  en('liha', '🌭', 'sausage sausages hotdogs frankfurters');
  en('liha', '🐟', 'fish salmon cod tuna');
  en('liha', '🦐', 'shrimp shrimps prawns prawn');

  en('maito', '🥛', 'milk cream');
  en('maito', '🥣', 'yogurt yoghurt yogurts quark');
  en('maito', '🧈', 'butter margarine');
  en('juusto', '🧀', 'cheese cheeses');
  en('munat', '🥚', 'egg eggs');

  en('pakaste', '🧊', 'frozen ice');
  en('pakaste', '🍦', 'icecream');
  en('pakaste', '🍕', 'pizza pizzas');
  en('pakaste', '🍟', 'fries chips');

  en('kuiva', '🍝', 'pasta spaghetti macaroni noodles');
  en('kuiva', '🍚', 'rice');
  en('kuiva', '🌾', 'flour yeast');
  en('kuiva', '🍬', 'sugar');
  en('kuiva', '🧂', 'salt spices cinnamon vanilla');
  en('kuiva', '🥣', 'oats oatmeal cereal muesli granola porridge');
  en('kuiva', '☕', 'coffee');
  en('kuiva', '🍵', 'tea');
  en('kuiva', '🫖', 'cocoa');
  en('kuiva', '🥫', 'beans lentils chickpeas corn soup');
  en('kuiva', '🫒', 'oil olives olive');
  en('kuiva', '🥫', 'ketchup mustard mayonnaise mayo sauce vinegar stock');
  en('kuiva', '🍯', 'honey jam');

  en('herkku', '🍫', 'chocolate');
  en('herkku', '🍬', 'candy sweets licorice liquorice gum');
  en('herkku', '🍪', 'biscuits biscuit cookies cookie crackers');
  en('herkku', '🥜', 'nuts peanuts almonds');
  en('herkku', '🍿', 'popcorn');
  en('herkku', '🥔', 'crisps');

  en('juoma', '🧃', 'juice');
  en('juoma', '🥤', 'soda cola lemonade drinks');
  en('juoma', '💧', 'water');
  en('juoma', '🍺', 'beer beers cider');
  en('juoma', '🍷', 'wine');

  en('koti', '🧻', 'paper napkins tissues');
  en('koti', '🧽', 'detergent dishwasher sponge cleaner');
  en('koti', '🗑️', 'binbags');
  en('koti', '🕯️', 'candle candles');
  en('koti', '🔋', 'batteries battery');
  en('koti', '💡', 'bulb bulbs');

  en('hygienia', '🧴', 'shampoo conditioner lotion deodorant sunscreen');
  en('hygienia', '🧼', 'soap');
  en('hygienia', '🦷', 'toothpaste toothbrush floss');
  en('hygienia', '🪒', 'razor razors');
  en('hygienia', '🩹', 'plasters plaster bandaids');
  en('hygienia', '💊', 'medicine painkillers ibuprofen paracetamol vitamins');
  en('hygienia', '👶', 'nappies diapers wipes');
  en('hygienia', '🌸', 'tampons pads');

  en('lemmikki', '🐱', 'catfood');
  en('lemmikki', '🐶', 'dogfood');

  function normalize(text) {
    return String(text || '').toLowerCase().replace(/[^a-zåäöéü0-9-]+/g, ' ').trim();
  }

  // Paras osuma: pidempi sana voittaa, ja sanan loppuosa painaa enemmän,
  // koska suomen yhdyssanassa viimeinen osa kertoo mikä tuote on (kahvimaito = maito).
  // Kaksisanaiset englanninkieliset nimet yhdeksi sanaksi.
  var PHRASES = [[/\bice cream\b/g, 'icecream'], [/\bdog food\b/g, 'dogfood'], [/\bcat food\b/g, 'catfood'],
    [/\bbin bags\b/g, 'binbags'], [/\bhot dogs?\b/g, 'hotdogs']];

  function guess(name) {
    var text = normalize(name);
    PHRASES.forEach(function (pair) { text = text.replace(pair[0], pair[1]); });
    var words = text.split(' ').filter(Boolean);
    var best = null;
    var bestScore = 0;
    for (var i = 0; i < WORDS.length; i++) {
      var entry = WORDS[i];
      for (var j = 0; j < words.length; j++) {
        var word = words[j];
        var score = 0;
        if (entry.exact) {
          if (word === entry.stem) score = entry.stem.length + 60 + (j === words.length - 1 ? 10 : 0);
        } else {
          var at = word.lastIndexOf(entry.stem);
          if (at >= 0) {
            score = entry.stem.length + (at + entry.stem.length >= word.length - 3 ? 50 : 0);
          }
        }
        if (score > bestScore) {
          bestScore = score;
          best = entry;
        }
      }
    }
    // "Pakastemustikat" kuuluu pakasteisiin, mutta emoji tulee mustikasta.
    var frozen = words.some(function (word) { return word.indexOf('pakaste') === 0 || word.indexOf('pakast') === 0 || word === 'frozen'; });
    if (frozen && best && best.dept !== 'koti' && best.dept !== 'pakaste') {
      return { dept: 'pakaste', emoji: best.emoji };
    }
    return best;
  }

  // Käytössä olevat osastot: oletusosastot, joihin on yhdistetty listan omat muutokset
  // (uudet osastot, nimet, emojit, järjestys ja poistetut). Muut-osasto on aina olemassa.
  // Osasto voi kuulua vain yhteen kauppaan (storeId); se näkyy vain, kun kauppa on valittu.
  var defaultsById = {};
  DEPARTMENTS.forEach(function (dept, index) { defaultsById[dept.id] = { dept: dept, index: index }; });
  var all = DEPARTMENTS.map(function (dept) {
    return { id: dept.id, name: T(dept.name), emoji: dept.emoji, custom: false, storeId: null };
  });
  var byId = {};

  function index() {
    byId = {};
    all.forEach(function (dept) { byId[dept.id] = dept; });
  }

  function setOverrides(rows) {
    var custom = {};
    (rows || []).forEach(function (row) { custom[row.dept_id] = row; });
    var list = [];
    DEPARTMENTS.forEach(function (dept, i) {
      var row = custom[dept.id] || {};
      if (row.hidden && dept.id !== 'muut') return;
      list.push({ id: dept.id, name: T(row.name || dept.name), emoji: row.emoji || dept.emoji, custom: false, storeId: null,
        sortKey: row.sort != null ? row.sort : 10000 + i });
    });
    (rows || []).forEach(function (row, i) {
      if (defaultsById[row.dept_id] || row.hidden || !row.name) return;
      list.push({ id: row.dept_id, name: row.name, emoji: row.emoji || '🛒', custom: true, storeId: row.store_id || null,
        sortKey: row.sort != null ? row.sort : 20000 + i });
    });
    list.sort(function (a, b) { return a.sortKey - b.sortKey; });
    all = list;
    index();
  }

  index();

  window.KAUPPALISTA_CATALOG = {
    // Kaikkien kauppojen yhteiset osastot oletusjärjestyksessä.
    get departments() { return all.filter(function (d) { return !d.storeId; }); },
    // Kauppojen omat osastot.
    get storeDepartments() { return all.filter(function (d) { return d.storeId; }); },
    // Valitussa kaupassa näkyvät osastot: yhteiset ja kaupan omat.
    forStore: function (storeId) {
      return all.filter(function (d) { return !d.storeId || (storeId && d.storeId === storeId); });
    },
    department: function (id) { return byId[id] || byId.muut; },
    has: function (id) { return !!byId[id]; },
    isDefault: function (id) { return !!defaultsById[id]; },
    setOverrides: setOverrides,
    guess: guess,
  };
})();
