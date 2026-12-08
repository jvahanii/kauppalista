// Tunnistaa ostoksen osaston ja emojin sen nimestä (suomi ja englanti).
//
// Avainsanat ovat sanojen alkuja, jotta taivutusmuodot osuvat (banaani, banaanit).
// Suomen yhdyssanoissa viimeinen osa ratkaisee: "maitosuklaa" on makeinen,
// "kauramaito" maitotuote. Siksi sanan lopussa oleva osuma voittaa, ja tasatilanteessa
// pidempi avainsana voittaa.
(() => {
  'use strict';

  const WORDS = {
    produce: [
      'hedelm', 'vihannes', 'vihannekset', 'marja', 'omena', 'omppu', 'banaan', 'appelsiin', 'mandariin', 'klementiin',
      'sitruun', 'lime', 'greippi', 'päärynä', 'rypäle', 'viinirypäle', 'kiivi', 'ananas', 'mango', 'meloni', 'vesimeloni',
      'persikka', 'nektariini', 'luumu', 'mansikka', 'mansikat', 'mustikka', 'mustikat', 'vadelma', 'puolukka', 'karpalo',
      'avokado', 'tomaat', 'kurkku', 'kurkut', 'paprika', 'salaatti', 'rucola', 'pinaatti', 'lehtikaali', 'kaali',
      'kukkakaali', 'parsakaali', 'porkkana', 'peruna', 'uusiperuna', 'sipuli', 'valkosipuli', 'kevätsipuli', 'purjo',
      'selleri', 'lanttu', 'nauris', 'punajuuri', 'bataatti', 'kesäkurpitsa', 'kurpitsa', 'munakoiso', 'sieni',
      'herkkusieni', 'sienet', 'herkkusienet', 'tatti', 'kantarelli', 'inkivääri', 'chili', 'yrtti', 'yrtit', 'basilika', 'persilja', 'tilli',
      'korianteri', 'ruohosipuli', 'minttu', 'retiisi', 'parsa', 'maissintähkä', 'raparperi', 'kirsikka',
      'fruit', 'vegetable', 'veggie', 'apple', 'banana', 'orange', 'lemon', 'grape', 'pear', 'kiwi', 'pineapple',
      'melon', 'watermelon', 'peach', 'plum', 'strawberr', 'blueberr', 'raspberr', 'berries', 'avocado', 'tomato',
      'cucumber', 'bell pepper', 'lettuce', 'salad', 'spinach', 'kale', 'cabbage', 'cauliflower', 'broccoli', 'carrot',
      'potato', 'onion', 'garlic', 'leek', 'celery', 'beetroot', 'sweet potato', 'zucchini', 'courgette', 'mushroom',
      'ginger', 'herbs', 'basil', 'parsley', 'dill', 'coriander', 'cilantro', 'cherr',
    ],
    bread: [
      'leipä', 'leivät', 'ruisleipä', 'paahtoleipä', 'näkkileipä', 'hapankorppu', 'sämpylä', 'patonki', 'ciabatta',
      'croissant', 'pulla', 'pullat', 'korvapuusti', 'munkki', 'munkit', 'kakku', 'kakut', 'piirakka', 'piirakat',
      'karjalanpiirakka', 'karjalanpiirakat', 'rieska', 'bagel', 'focaccia', 'leivos', 'wiener', 'hodarisämpylä',
      'bread', 'loaf', 'baguette', 'bun', 'buns', 'muffin', 'pastry', 'pastries', 'cake', 'toast',
    ],
    meat: [
      'liha', 'jauheliha', 'nauta', 'naudan', 'sika', 'porsas', 'possu', 'kana', 'broileri', 'kalkkuna', 'pihvi',
      'filee', 'makkara', 'nakki', 'nakit', 'grillimakkara', 'lenkki', 'kinkku', 'leikkele', 'salami', 'pekoni',
      'kassler', 'lihapulla', 'kebab', 'kala', 'lohi', 'kirjolohi', 'savulohi', 'graavilohi', 'silakka', 'muikku',
      'katkarapu', 'katkaravut', 'seiti', 'turska', 'siika', 'ahven', 'kuha', 'maksa', 'lammas', 'riista', 'jauhis',
      'meat', 'beef', 'pork', 'chicken', 'turkey', 'mince', 'steak', 'sausage', 'ham', 'bacon', 'salami', 'fish',
      'salmon', 'cod', 'shrimp', 'prawn', 'lamb', 'meatball',
    ],
    dairy: [
      'maito', 'kevytmaito', 'rasvaton', 'täysmaito', 'piimä', 'kerma', 'ruokakerma', 'vispikerma', 'kahvikerma',
      'kermaviili', 'smetana', 'rahka', 'maitorahka', 'jogurt', 'viili', 'voi', 'levite', 'margariini', 'juusto',
      'raejuusto', 'tuorejuusto', 'mozzarella', 'feta', 'halloumi', 'parmesaani', 'emmental', 'edam', 'oltermanni',
      'muna', 'kananmuna', 'kaurajuoma', 'kauramaito', 'soijajuoma', 'mantelijuoma', 'vanukas', 'kefiiri', 'skyr',
      'hiiva', 'tuorehiiva', 'turkkilainen jogurtti',
      'milk', 'cream', 'sour cream', 'yogurt', 'yoghurt', 'butter', 'cheese', 'egg', 'cottage', 'quark', 'margarine',
      'kefir', 'oat milk', 'yeast',
    ],
    frozen: [
      'pakaste', 'pakastepizza', 'pakastemarja', 'pakastevihannes', 'jäätelö', 'jäätelöt', 'mehujää', 'pizza', 'kalapuikko',
      'kalapuikot', 'ranskalaiset', 'ranskikset', 'herne', 'herneet', 'wokkivihannes', 'keittojuurekset', 'jäämurska',
      'frozen', 'ice cream', 'fries', 'fish fingers', 'fish sticks', 'peas',
    ],
    dry: [
      'jauho', 'jauhot', 'vehnäjauho', 'sokeri', 'suola', 'pippuri', 'mauste', 'riisi', 'pasta', 'spagetti', 'makaroni',
      'nuudeli', 'kaurahiutale', 'hiutale', 'puuro', 'mysli', 'murot', 'granola', 'leivinjauhe', 'ruokasooda',
      'kuivahiiva', 'kahvi', 'tee', 'teepuss', 'kaakao', 'öljy', 'oliiviöljy', 'rypsiöljy', 'etikka', 'ketsuppi',
      'sinappi', 'majoneesi', 'kastike', 'pesto', 'säilyke', 'tomaattimurska', 'tomaattipyree', 'tomaattisose',
      'kookosmaito', 'papu', 'pavut', 'kikherne', 'kikherneet', 'linssi', 'linssit', 'tonnikala', 'hunaja', 'hillo',
      'maapähkinävoi', 'siemen', 'siemenet', 'rusina', 'rusinat', 'liemikuutio', 'fondi', 'curry', 'siirappi', 'kurkuma', 'kumina', 'oregano', 'timjami', 'soijakastike', 'tortilla', 'taco', 'salsa',
      'soija', 'vanilja', 'kaneli', 'kardemumma', 'maissi', 'oliivi', 'oliivit', 'keitto', 'nuudelit', 'kuskus',
      'bulgur', 'kvinoa', 'leseet',
      'flour', 'sugar', 'salt', 'spice', 'rice', 'pasta', 'spaghetti', 'noodle', 'oats', 'oatmeal', 'cereal', 'muesli',
      'coffee', 'tea', 'cocoa', 'oil', 'olive oil', 'vinegar', 'ketchup', 'mustard', 'mayo', 'sauce', 'canned',
      'beans', 'lentil', 'chickpea', 'tuna', 'honey', 'jam', 'peanut butter', 'stock cube', 'soup',
    ],
    drinks: [
      'juoma', 'juomat', 'mehu', 'mehut', 'limu', 'limsa', 'virvoitusjuoma', 'kivennäisvesi', 'vesi', 'olut', 'oluet',
      'siideri', 'lonkero', 'viini', 'energiajuoma', 'kola', 'cola', 'pepsi', 'coca', 'fanta', 'sprite', 'smoothie',
      'pillimehu', 'tuoremehu',
      'juice', 'soda', 'water', 'beer', 'cider', 'wine', 'lemonade', 'drink', 'drinks',
    ],
    snacks: [
      'karkki', 'karkit', 'irtokarkki', 'makeinen', 'makeiset', 'suklaa', 'maitosuklaa', 'sipsi', 'sipsit',
      'perunalastu', 'popcorn', 'pähkinä', 'pähkinät', 'keksi', 'keksit', 'pastilli', 'purukumi', 'lakritsi',
      'salmiakki', 'patukka', 'naksu', 'naksut', 'nachos', 'tortillalastu', 'herkku', 'herkut', 'välipala',
      'candy', 'sweets', 'chocolate', 'chips', 'crisps', 'nuts', 'cookie', 'biscuit', 'gum', 'licorice', 'liquorice',
      'snack',
    ],
    household: [
      'wc-paperi', 'vessapaperi', 'talouspaperi', 'paperi', 'pesuaine', 'astianpesuaine', 'pyykinpesuaine', 'pesujauhe',
      'huuhteluaine', 'tiskiaine', 'konetiskiaine', 'roskapussi', 'jätesäkki', 'pakastepussi', 'folio',
      'alumiinifolio', 'leivinpaperi', 'kelmu', 'tuorekelmu', 'tiskiharja', 'tiskirätti', 'tiskisieni', 'siivous',
      'puhdistus', 'kynttilä', 'paristo', 'paristot', 'lamppu', 'polttimo', 'tulitikut', 'servetti', 'lautasliina',
      'kahvinsuodatin', 'suodatinpussi', 'imurinpussi', 'mikrokuituliina', 'kloriitti',
      'toilet paper', 'toilet roll', 'paper towel', 'kitchen roll', 'detergent', 'dish soap', 'dishwasher',
      'softener', 'trash bag', 'bin bag', 'foil', 'cling film', 'sponge', 'batter', 'light bulb', 'candle',
      'napkin', 'cleaner', 'bleach',
    ],
    hygiene: [
      'shampoo', 'hoitoaine', 'saippua', 'käsisaippua', 'suihkusaippua', 'suihkugeeli', 'hammastahna', 'hammasharja',
      'hammaslanka', 'deodorantti', 'deo', 'partahöylä', 'partavaahto', 'partaterä', 'vaippa', 'vaipat',
      'kosteuspyyh', 'side', 'siteet', 'tamponi', 'tamponit', 'voide', 'perusvoide', 'aurinkorasva', 'huulirasva',
      'laastari', 'särkylääke', 'burana', 'panadol', 'ibuprofeeni', 'parasetamoli', 'vanulappu', 'pumpuli',
      'meikki', 'ripsiväri', 'nenäliina', 'hiuslakka', 'hiusgeeli', 'vanupuikko', 'suuvesi',
      'conditioner', 'soap', 'toothpaste', 'toothbrush', 'floss', 'deodorant', 'razor', 'diaper', 'nappy', 'nappies',
      'wipes', 'tampon', 'sanitary pad', 'lotion', 'sunscreen', 'plaster', 'painkiller', 'tissues', 'mouthwash',
    ],
  };

  // Tuotteiden omat emojit. Sama tunnistus kuin osastoille; jos tuotteelle ei ole
  // omaa emojia, käytetään osaston emojia.
  const EMOJI = {
    '🍌': ['banaan', 'banana'],
    '🍎': ['omena', 'omppu', 'apple'],
    '🍊': ['appelsiin', 'mandariin', 'klementiin', 'orange'],
    '🍋': ['sitruun', 'lime', 'lemon'],
    '🍇': ['rypäle', 'viinirypäle', 'grape'],
    '🍐': ['päärynä', 'pear'],
    '🥝': ['kiivi', 'kiwi'],
    '🍍': ['ananas', 'pineapple'],
    '🥭': ['mango'],
    '🍈': ['meloni', 'melon'],
    '🍉': ['vesimeloni', 'watermelon'],
    '🍑': ['persikka', 'nektariini', 'peach'],
    '🍓': ['mansikka', 'mansikat', 'vadelma', 'strawberr', 'raspberr'],
    '🫐': ['mustikka', 'mustikat', 'blueberr'],
    '🍒': ['kirsikka', 'cherr'],
    '🥑': ['avokado', 'avocado'],
    '🍅': ['tomaat', 'tomato'],
    '🥒': ['kurkku', 'kurkut', 'cucumber'],
    '🫑': ['paprika', 'bell pepper'],
    '🥬': ['salaatti', 'rucola', 'pinaatti', 'lehtikaali', 'kaali', 'lettuce', 'salad', 'spinach', 'kale', 'cabbage'],
    '🥦': ['parsakaali', 'kukkakaali', 'broccoli', 'cauliflower'],
    '🥕': ['porkkana', 'carrot'],
    '🥔': ['peruna', 'uusiperuna', 'potato'],
    '🧅': ['sipuli', 'purjo', 'onion', 'leek'],
    '🧄': ['valkosipuli', 'garlic'],
    '🍄': ['sieni', 'sienet', 'herkkusieni', 'herkkusienet', 'tatti', 'kantarelli', 'mushroom'],
    '🌶️': ['chili'],
    '🌿': ['yrtti', 'yrtit', 'basilika', 'persilja', 'tilli', 'korianteri', 'minttu', 'herbs', 'basil', 'parsley', 'dill'],
    '🌽': ['maissi', 'maissintähkä', 'corn'],
    '🍆': ['munakoiso', 'eggplant', 'aubergine'],
    '🍠': ['bataatti', 'sweet potato'],
    '🍞': ['leipä', 'leivät', 'ruisleipä', 'paahtoleipä', 'bread', 'loaf', 'toast'],
    '🥖': ['patonki', 'ciabatta', 'baguette'],
    '🥐': ['croissant', 'pulla', 'pullat', 'korvapuusti'],
    '🥯': ['bagel'],
    '🧁': ['muffin'],
    '🍰': ['kakku', 'kakut', 'leivos', 'cake'],
    '🥧': ['piirakka', 'piirakat', 'karjalanpiirakka', 'karjalanpiirakat', 'pie'],
    '🍩': ['munkki', 'munkit', 'donitsi', 'donut'],
    '🥩': ['liha', 'pihvi', 'nauta', 'naudan', 'lammas', 'meat', 'beef', 'steak', 'lamb'],
    '🍖': ['jauheliha', 'jauhis', 'porsas', 'possu', 'sika', 'kassler', 'mince', 'pork'],
    '🍗': ['kana', 'broileri', 'kalkkuna', 'chicken', 'turkey'],
    '🌭': ['makkara', 'nakki', 'nakit', 'grillimakkara', 'lenkki', 'sausage', 'hot dog'],
    '🥓': ['pekoni', 'kinkku', 'leikkele', 'salami', 'bacon', 'ham'],
    '🐟': ['kala', 'lohi', 'kirjolohi', 'savulohi', 'graavilohi', 'silakka', 'muikku', 'seiti', 'turska', 'siika',
      'ahven', 'kuha', 'fish', 'salmon', 'cod'],
    '🍤': ['katkarapu', 'katkaravut', 'shrimp', 'prawn'],
    '🧆': ['lihapulla', 'meatball', 'falafel'],
    '🥛': ['maito', 'kevytmaito', 'rasvaton', 'täysmaito', 'piimä', 'kaurajuoma', 'kauramaito', 'soijajuoma',
      'mantelijuoma', 'kerma', 'ruokakerma', 'vispikerma', 'kahvikerma', 'kefiiri', 'milk', 'oat milk', 'cream', 'kefir'],
    '🧈': ['voi', 'levite', 'margariini', 'butter', 'margarine'],
    '🧀': ['juusto', 'raejuusto', 'tuorejuusto', 'mozzarella', 'feta', 'halloumi', 'parmesaani', 'emmental', 'edam',
      'oltermanni', 'cheese', 'cottage'],
    '🥚': ['muna', 'kananmuna', 'egg'],
    '🥣': ['jogurt', 'rahka', 'maitorahka', 'viili', 'kermaviili', 'smetana', 'skyr', 'vanukas', 'puuro', 'mysli',
      'murot', 'granola', 'kaurahiutale', 'yogurt', 'yoghurt', 'quark', 'sour cream', 'cereal', 'muesli', 'oatmeal',
      'porridge'],
    '🍦': ['jäätelö', 'jäätelöt', 'mehujää', 'ice cream'],
    '🍕': ['pizza', 'pakastepizza'],
    '🍟': ['ranskalaiset', 'ranskikset', 'fries'],
    '🧊': ['jäämurska', 'jääpala', 'ice cubes'],
    '🍚': ['riisi', 'rice'],
    '🍝': ['pasta', 'spagetti', 'makaroni', 'spaghetti'],
    '🍜': ['nuudeli', 'nuudelit', 'noodle'],
    '🌾': ['jauho', 'jauhot', 'vehnäjauho', 'flour', 'oats', 'leseet'],
    '🧂': ['suola', 'pippuri', 'mauste', 'salt', 'spice'],
    '☕': ['kahvi', 'coffee'],
    '🍵': ['tee', 'teepuss', 'tea'],
    '🍫': ['kaakao', 'suklaa', 'maitosuklaa', 'patukka', 'cocoa', 'chocolate'],
    '🫒': ['öljy', 'oliiviöljy', 'rypsiöljy', 'oliivi', 'oliivit', 'oil', 'olive oil', 'olive'],
    '🥫': ['säilyke', 'tomaattimurska', 'tomaattipyree', 'tomaattisose', 'kastike', 'ketsuppi', 'tonnikala', 'keitto',
      'kookosmaito', 'canned', 'sauce', 'ketchup', 'tuna', 'soup'],
    '🫘': ['papu', 'pavut', 'linssi', 'linssit', 'kikherne', 'kikherneet', 'herne', 'herneet', 'beans', 'lentil',
      'chickpea', 'peas'],
    '🍯': ['hunaja', 'honey'],
    '🫙': ['hillo', 'maapähkinävoi', 'majoneesi', 'sinappi', 'pesto', 'jam', 'peanut butter', 'mustard', 'mayo'],
    '🌮': ['taco', 'tortilla', 'salsa'],
    '🧃': ['mehu', 'mehut', 'pillimehu', 'tuoremehu', 'juice'],
    '🥤': ['limu', 'limsa', 'kola', 'cola', 'pepsi', 'coca', 'fanta', 'sprite', 'energiajuoma', 'virvoitusjuoma',
      'smoothie', 'soda', 'lemonade'],
    '💧': ['vesi', 'kivennäisvesi', 'water'],
    '🍺': ['olut', 'oluet', 'siideri', 'lonkero', 'beer', 'cider'],
    '🍷': ['viini', 'wine'],
    '🍬': ['karkki', 'karkit', 'irtokarkki', 'makeinen', 'makeiset', 'pastilli', 'lakritsi', 'salmiakki', 'sokeri',
      'candy', 'sweets', 'licorice', 'liquorice', 'sugar'],
    '🍿': ['popcorn'],
    '🥜': ['pähkinä', 'pähkinät', 'maapähkinä', 'nuts', 'peanut'],
    '🍪': ['keksi', 'keksit', 'cookie', 'biscuit'],
    '🥨': ['sipsi', 'sipsit', 'perunalastu', 'naksu', 'naksut', 'nachos', 'tortillalastu', 'chips', 'crisps', 'pretzel'],
    '🧻': ['wc-paperi', 'vessapaperi', 'talouspaperi', 'paperi', 'servetti', 'lautasliina', 'nenäliina',
      'toilet paper', 'toilet roll', 'paper towel', 'kitchen roll', 'napkin', 'tissues'],
    '🧼': ['saippua', 'käsisaippua', 'pesuaine', 'astianpesuaine', 'tiskiaine', 'konetiskiaine', 'soap', 'dish soap',
      'detergent', 'dishwasher'],
    '🧺': ['pyykinpesuaine', 'pesujauhe', 'huuhteluaine', 'softener', 'laundry'],
    '🫧': ['shampoo', 'hoitoaine', 'suihkusaippua', 'suihkugeeli', 'conditioner', 'shower gel'],
    '🗑️': ['roskapussi', 'jätesäkki', 'trash bag', 'bin bag'],
    '🧽': ['tiskisieni', 'tiskiharja', 'tiskirätti', 'mikrokuituliina', 'sponge'],
    '🕯️': ['kynttilä', 'candle'],
    '🔋': ['paristo', 'paristot', 'batter'],
    '💡': ['lamppu', 'polttimo', 'light bulb'],
    '🪥': ['hammastahna', 'hammasharja', 'hammaslanka', 'suuvesi', 'toothpaste', 'toothbrush', 'floss', 'mouthwash'],
    '🪒': ['partahöylä', 'partaterä', 'partavaahto', 'razor'],
    '👶': ['vaippa', 'vaipat', 'diaper', 'nappy', 'nappies'],
    '🧴': ['voide', 'perusvoide', 'aurinkorasva', 'huulirasva', 'deodorantti', 'deo', 'lotion', 'sunscreen', 'deodorant'],
    '🩹': ['laastari', 'plaster'],
    '💊': ['särkylääke', 'burana', 'panadol', 'ibuprofeeni', 'parasetamoli', 'painkiller', 'vitamiini', 'vitamin'],
    '🐱': ['kissanruoka', 'kissanhiekka', 'cat food'],
    '🐶': ['koiranruoka', 'koiranherkku', 'dog food'],
    '🐾': ['lemmik', 'pet'],
  };

  // Osastojen emojit: valmiit osastot, Muut ja itse tehdyt osastot.
  const DEPT_EMOJI = {
    produce: '🥦', bread: '🍞', meat: '🥩', dairy: '🧀', frozen: '🧊', dry: '🥫',
    drinks: '🧃', snacks: '🍬', household: '🧻', hygiene: '🧴',
  };
  const OTHER_EMOJI = '🛒';
  const CUSTOM_EMOJI = '🏷️';

  // Up to this many letters after a keyword still count as an inflection (banaani|t, tomaat|eja).
  const MAX_ENDING = 3;

  function entriesOf(table) {
    const out = [];
    for (const [value, words] of Object.entries(table)) {
      for (const word of words) out.push({ value, word });
    }
    return out;
  }

  const DEPT_ENTRIES = entriesOf(WORDS);
  const EMOJI_ENTRIES = entriesOf(EMOJI);

  function normalize(text) {
    return ` ${String(text).toLowerCase().replace(/[^a-zåäöüéè0-9-]+/g, ' ').trim()} `;
  }

  // The best matching keyword's value: a keyword at the end of a word beats one in the middle,
  // then the longer keyword wins, then the one further right (the head of "valio kevytmaito").
  function bestMatch(name, entries) {
    const text = normalize(name);
    if (text.trim() === '') return null;
    let best = null;
    for (const { value, word } of entries) {
      let from = 0;
      for (;;) {
        const at = text.indexOf(word, from);
        if (at < 0) break;
        from = at + 1;
        const wordStart = text[at - 1] === ' ' || text[at - 1] === '-';
        const wordEnd = text.indexOf(' ', at + word.length);
        const ending = wordEnd - (at + word.length);
        const atEnd = ending <= MAX_ENDING;
        // Short keywords (tee, voi, oil, ham) must be a word of their own, not part of a longer word.
        if (word.length < 4 && !(wordStart && ending <= 1)) continue;
        const score = (atEnd ? 1000 : 0) + word.length * 10 + at / 1000;
        if (!best || score > best.score) best = { value, score };
      }
    }
    return best ? best.value : null;
  }

  window.Products = {
    guessPreset: (name) => bestMatch(name, DEPT_ENTRIES),
    emojiFor: (name) => bestMatch(name, EMOJI_ENTRIES),
    // Whether a word ends in a known food, give or take a short ending ("porkkana", "sipuli",
    // "kookoshiutale"). Used to tell basic forms apart when reading a recipe.
    knows(word) {
      const w = String(word).toLowerCase();
      return DEPT_ENTRIES.some(({ word: k }) => {
        if (k.length < 4 || k.includes(' ')) return false;
        const at = w.lastIndexOf(k);
        return at >= 0 && w.length - (at + k.length) <= 2;
      });
    },
    departmentEmoji(department) {
      if (!department) return OTHER_EMOJI;
      if (department.preset && DEPT_EMOJI[department.preset]) return DEPT_EMOJI[department.preset];
      return bestMatch(department.name || '', EMOJI_ENTRIES) || CUSTOM_EMOJI;
    },
  };
})();
