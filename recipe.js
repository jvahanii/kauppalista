// Turns a pasted recipe or list into shopping list items: one item per line, with the amount
// taken apart from the name ("400 g (5 kpl) porkkanaa" → Porkkana, 5 kpl).
//
// A Finnish recipe writes the food in the partitive after an amount ("400 g porkkanaa",
// "2 sipulia"), so after an amount the name is turned back into its basic form when the
// ending is a clear one. A name that cannot be turned with certainty is left as written.
(() => {
  'use strict';

  // Units of weight and volume, and spoon measures that are not bought as such.
  const MEASURES = ['kg', 'g', 'mg', 'l', 'dl', 'cl', 'ml', 'cm', 'oz', 'lb', 'lbs', 'cup', 'cups'];
  const SPOONS = ['tl', 'rkl', 'mm', 'ripaus', 'ripausta', 'hyppysellinen', 'tsp', 'tbsp', 'pinch'];
  // Packages and pieces: what is bought in the store.
  const PACKAGES = ['kpl', 'ps', 'pss', 'pkt', 'tlk', 'prk', 'rs', 'pll', 'pullo', 'pulloa', 'purkki', 'purkkia',
    'pussi', 'pussia', 'paketti', 'pakettia', 'tölkki', 'tölkkiä', 'rasia', 'rasiaa', 'ruukku', 'ruukkua',
    'nippu', 'nippua', 'kynsi', 'kynttä', 'viipale', 'viipaletta', 'siivu', 'siivua', 'pala', 'palaa',
    'levy', 'levyä', 'annos', 'annosta', 'pcs', 'pc', 'can', 'cans', 'pack', 'packs', 'bag', 'bags',
    'bottle', 'bottles', 'jar', 'jars', 'pot', 'pots', 'bunch', 'clove', 'cloves', 'slice', 'slices'];
  const UNITS = new Set([...MEASURES, ...SPOONS, ...PACKAGES]);

  const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
  const NUMBER = String.raw`(?:\d+\s*[½¼¾⅓⅔⅛]|[½¼¾⅓⅔⅛]|\d+\/\d+|\d+(?:[.,]\d+)?)`;
  const AMOUNT = new RegExp(String.raw`^(${NUMBER}(?:\s*[-–]\s*${NUMBER})?)\s*([a-zåäö]+\.?)?(?=[\s(,]|$)`, 'i');
  const TRAILING = new RegExp(String.raw`^(.*?)[\s,]+(${NUMBER}(?:\s*[-–]\s*${NUMBER})?)\s*([a-zåäö]+\.?)?$`, 'i');

  const WATER = /^(?:kylmää |kiehuvaa |lämmintä |kuumaa |haaleaa |kädenlämpöistä )?(?:vettä|vesi|vesijohtovettä)$|^(?:cold |warm |hot |boiling )?water$/i;
  const HEADING = /^(?:ainekset|ainesosat|tarvikkeet|ostoslista|ingredients|shopping list)\b/i;

  // Words whose partitive does not follow the rules below.
  const IRREGULAR = { vettä: 'vesi', voita: 'voi', teetä: 'tee', lientä: 'liemi', kanalientä: 'kanaliemi',
    kasvislientä: 'kasvisliemi', lihalientä: 'lihaliemi', kalalientä: 'kalaliemi', suolaa: 'suola' };

  function number(text) {
    const t = text.replace(/\s+/g, '');
    const mixed = t.match(/^(\d+)([½¼¾⅓⅔⅛])$/);
    if (mixed) return Number(mixed[1]) + FRACTIONS[mixed[2]];
    if (FRACTIONS[t] !== undefined) return FRACTIONS[t];
    const ratio = t.match(/^(\d+)\/(\d+)$/);
    if (ratio) return Number(ratio[1]) / Number(ratio[2]);
    return parseFloat(t.replace(',', '.'));
  }

  // An amount as text: a range counts as its upper end, as that is what to buy.
  function amountText(text, comma) {
    const parts = text.split(/[-–]/);
    const n = Math.round(number(parts[parts.length - 1]) * 100) / 100;
    if (!Number.isFinite(n)) return text.trim();
    return comma ? String(n).replace('.', ',') : String(n);
  }

  // The possible basic forms of a word in the partitive, the likeliest first; none when the
  // ending is not a clear one. Plurals end in t ("kookoshiutaleet").
  function candidates(word) {
    const w = word.toLowerCase();
    for (const [from, to] of Object.entries(IRREGULAR)) {
      if (w.endsWith(from)) return [word.slice(0, word.length - from.length) + to];
    }
    if (w.length < 5) return [];
    const cut = (n, add = '') => word.slice(0, word.length - n) + add;
    if (/i[aä]$/.test(w)) return [cut(1), cut(2, w.endsWith('ä') ? 'ä' : 'a')]; // sipulia → sipuli, omenia → omena
    if (/[aeiouyäö][aä]$/.test(w)) return [cut(1)]; // porkkanaa, kookosmaitoa, currya
    if (/[uy]st[aä]$/.test(w)) return [cut(2)]; // siemensekoitusta
    if (/ett[aä]$/.test(w)) return [cut(3)]; // kastiketta
    if (/ist[aä]$/.test(w) && w.length >= 7) return [cut(3, 'nen')]; // punaista
    if (/eit[aä]$/.test(w)) return [cut(3, 'et')]; // kookoshiutaleita → kookoshiutaleet
    if (/oit[aä]$/.test(w)) return [cut(3), cut(4, 'a')]; // karpaloita → karpalo, porkkanoita → porkkana
    if (/öitä$/.test(w)) return [cut(3), cut(4, 'ä')];
    if (/ej[aä]$/.test(w)) return [cut(3, 'i'), cut(3, 'e')]; // tomaatteja → tomaatti
    if (/[oö]j[aä]$/.test(w)) return [cut(2, 't')]; // jauhoja
    return [];
  }

  // One word in its basic form: the first candidate that ends in a known food, else the likeliest.
  function basicWord(word, knows) {
    const options = candidates(word);
    const singular = (c) => (/t$/i.test(c) ? c.slice(0, -1) : c);
    return options.find((c) => knows(c) || knows(singular(c))) || options[0] || null;
  }

  // The words of a name in their basic form, or the name as written if any word cannot be turned.
  function basicForm(name, knows) {
    const turned = name.split(' ').map((w) => basicWord(w, knows));
    return turned.every(Boolean) ? turned.join(' ') : name;
  }

  const capitalize = (s) => s.charAt(0).toLocaleUpperCase('fi') + s.slice(1);

  // Splits one line into a name and an amount.
  function parseLine(raw, options) {
    let text = raw.replace(/^[\s\-–•*·▢☐□✓✔]+/, '').replace(/\s+/g, ' ').trim();
    if (!text) return null;
    if (HEADING.test(text) || text.endsWith(':')) return { name: text.replace(/:$/, ''), qty: '', include: false };

    let amount = null;
    let unit = '';
    let lead = text.match(AMOUNT);
    if (lead && lead[2] && !UNITS.has(lead[2].toLowerCase().replace(/\.$/, ''))) lead = { 0: lead[1], 1: lead[1], 2: '' };
    if (lead) {
      amount = lead[1];
      unit = (lead[2] || '').replace(/\.$/, '');
      text = text.slice(lead[0].length).trim();
    } else {
      const tail = text.match(TRAILING);
      if (tail && tail[1] && (!tail[3] || UNITS.has(tail[3].toLowerCase().replace(/\.$/, '')))) {
        text = tail[1].trim();
        amount = tail[2];
        unit = (tail[3] || '').replace(/\.$/, '');
      }
    }

    // A package in brackets is what to buy: "400 ml (1 tlk) kookosmaitoa" → 1 tlk.
    let pack = null;
    const bracket = text.match(/^\(([^)]*)\)\s*/);
    if (bracket) {
      const inner = bracket[1].trim().match(AMOUNT);
      if (inner && inner[2] && PACKAGES.includes(inner[2].toLowerCase().replace(/\.$/, ''))) {
        pack = { amount: inner[1], unit: inner[2].replace(/\.$/, '') };
      }
      text = text.slice(bracket[0].length).trim();
    }
    // A package word before the name: "1 kpl ruukku korianteria" → 1 ruukku.
    const word = text.match(/^([a-zåäö]+)\s+(.+)$/i);
    if (amount && word && PACKAGES.includes(word[1].toLowerCase()) && (!unit || unit.toLowerCase() === 'kpl')) {
      unit = word[1];
      text = word[2];
    }
    // What follows the food is how to prepare it: "sipuli, hienonnettuna", "(2 rkl raastettuna)".
    text = text.replace(/\([^)]*\)/g, ' ').split(/,| – | - /)[0].replace(/\s+/g, ' ').trim();
    if (!text) return null;

    const comma = options.comma;
    const unitLower = unit.toLowerCase();
    const n = amount ? number(amount.split(/[-–]/).pop()) : null;
    let qty = '';
    if (pack) qty = `${amountText(pack.amount, comma)} ${pack.unit}`;
    else if (amount && !SPOONS.includes(unitLower)) qty = `${amountText(amount, comma)}${unit ? ` ${unit}` : ''}`;
    if (qty === '1' || qty === '1 kpl') qty = '';

    // After an amount with a unit, or more than one piece, the name is in the partitive.
    const partitive = options.finnish && amount && ((unit && unitLower !== 'kpl') || n > 1);
    const known = options.known.get(text.toLowerCase());
    let name = known || (partitive ? basicForm(text, options.knows) : text);
    if (!known && options.known.has(name.toLowerCase())) name = options.known.get(name.toLowerCase());
    name = capitalize(name);

    const water = WATER.test(text.toLowerCase());
    const first = name.split(' ')[0];
    const food = options.isFood(name) || options.isFood(basicWord(first, options.knows) || first);
    return { name, qty, include: !water, amount: Boolean(amount), food };
  }

  // Parses pasted text into items: { name, qty, include }. A single line is read as a list
  // separated by commas ("maito, leipä, juusto"). known: names the household has used before.
  // knows(word): whether a word is a known food; isFood(name): whether a name looks like food.
  function parse(text, { known = [], finnish = true, comma = true, knows = () => false, isFood = () => true } = {}) {
    const knownMap = new Map(known.map((k) => [k.toLowerCase(), k]));
    let lines = String(text || '').split(/\r?\n/);
    if (lines.filter((l) => l.trim()).length === 1) lines = lines.join(' ').split(/[,;]/);
    const options = { known: knownMap, finnish, comma, knows, isFood };
    const items = lines.map((l) => parseLine(l, options)).filter(Boolean).filter((i) => i.name.length <= 100);
    // In a recipe, where most lines have an amount, a line with neither an amount nor a food in
    // it is a heading ("Kookosripote"). A plain list keeps every line.
    const recipe = items.filter((i) => i.amount).length * 2 >= items.length;
    return items.map(({ name, qty, include, amount, food }) => ({ name, qty, include: include && !(recipe && !amount && !food) }));
  }

  window.Recipe = { parse };
})();
