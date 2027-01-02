/* Lumen voice and quick text logging: "two eggs and toast, a coffee and a glass of water" becomes
   entries you check before they save. Works on the words alone, on the phone: the phone's own
   speech input (or the keyboard's mic) turns speech into words, and this file never sends them
   anywhere. Foods are matched to the ones you have saved, then to the built-in list (foods.js). A dish whose
   recipe varies, or one that is only close to what was said, comes back marked est, so the page can say
   "about" and offer smaller or larger. Anything else is left for a search. Plain JS, no DOM. */
(function (root) {
  'use strict';
  var LS = root.LumenStore || (typeof require === 'function' ? require('./store.js') : null);
  var BP = root.LumenBP || (typeof require === 'function' ? require('./bp.js') : null);
  var SD = root.LumenSaid || (typeof require === 'function' ? require('./said.js') : null);
  var FD = root.LumenFoods || (typeof require === 'function' ? require('./foods.js') : null);

  var NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90,
    half: 0.5, couple: 2, dozen: 12 };
  // Phrases with "and" or "with" inside that are one food, not two.
  var KEEP = ['mac and cheese', 'macaroni and cheese', 'peanut butter and jelly', 'fish and chips', 'biscuits and gravy', 'chips and salsa',
    'rice and beans', 'beans and rice', 'chicken and rice', 'bread and butter', 'salt and pepper', 'pb and j', 'eggs and bacon', 'cookies and cream',
    'surf and turf', 'franks and beans', 'half and half', 'gin and tonic', 'vodka and tonic', 'rum and coke', 'jack and coke', 'captain and coke', 'crown and coke', 'jack and ginger', '7 and 7', 'whiskey and ginger', 'whiskey and coke', 'vodka and soda',
    'toast with butter', 'toast and butter', 'bread with butter', 'bagel with cream cheese', 'bagel and cream cheese', 'bagel with butter', 'toast with peanut butter', 'toast with jam', 'toast and jam', 'toast with jelly', 'toast with avocado',
    'cereal with milk', 'cereal and milk', 'bowl of cereal with milk', 'pasta with meat sauce', 'spaghetti with meat sauce', 'spaghetti and meatballs', 'spaghetti with meatballs', 'pasta with marinara', 'pasta with tomato sauce', 'pasta with red sauce', 'pasta with pesto', 'apple with peanut butter', 'apple and peanut butter', 'apple slices with peanut butter',
    'celery with peanut butter', 'celery and peanut butter', 'cheese and crackers', 'crackers and cheese', 'crackers with cheese', 'meat and cheese', 'chips and guac', 'chips and guacamole', 'chips with guac', 'chips with salsa', 'chips and queso', 'chips and dip', 'ham and cheese', 'ham and swiss', 'steak and cheese', 'sausage egg and cheese', 'sausage, egg and cheese', 'sausage, egg, and cheese', 'bacon egg and cheese', 'bacon, egg and cheese', 'bacon, egg, and cheese', 'ham egg and cheese', 'egg and cheese', 'bean and cheese',
    'turkey and cheese', 'turkey and swiss', 'turkey and provolone', 'roast beef and cheddar', 'roast beef and provolone', 'mashed potatoes and gravy', 'mashed potatoes with gravy', 'yogurt with granola', 'yogurt and granola', 'granola and yogurt', 'oatmeal with fruit', 'pie with ice cream', 'pancakes with syrup', 'pancakes and syrup', 'waffles with syrup', 'waffles and syrup', 'french toast with syrup', 'french toast and syrup',
    'rice bowl with chicken', 'rice bowl with beef', 'steak n shake', 'steak and shake', 'dave and busters', 'noodles and company', 'noodles and co', 'pizza with everything', 'beef and broccoli', 'beef with broccoli', 'chicken and broccoli', 'chicken with broccoli', 'curry with rice', 'curry and rice', 'stir fry with rice', 'stir fry and rice', 'tikka masala with rice', 'tikka masala and rice', 'teriyaki with rice', 'pot roast with vegetables', 'hook and ladder', 'quarter pounder with cheese', 'whopper with cheese', 'nachos with cheese', 'fries with cheese', 'steak and potatoes', 'steak and potato', 'sweet and sour', 'hot and sour',
    'sour cream and onion', 'salt and vinegar', 'chicken and dumplings', 'pork and beans', 'lettuce and tomato', 'bacon lettuce and tomato', 'bacon, lettuce and tomato', 'pbj', 'peanut butter and jam', 'pretzel bites with cheese', 'hot and ready', 'rice and chicken', 'coffee with cream and sugar', 'red beans and rice', 'bread and olive oil', 'eggs and toast plate', 'cream and sugar'];
  // Said after "with", these are part of a dish that already counts them.
  var TOP = '(?:extra |some |light |no |a little )?(?:cheese|mayo|mayonnaise|lettuce|tomato(?:es)?|mustard|ketchup|pickles?|onions?|sauce|gravy|salsa|sour cream|cilantro|veggies|everything|all the fixings|the works|dressing|syrup|butter|croutons|toppings|soy sauce|wasabi|ginger|cream cheese|pepperoni|sausage)';
  var PEOPLE = /\b(?:with|and) (?:(?:my|the|our|a|some) )?(?:(?:best|old) )?(?:wife|husband|kids?|friends?|family|mom|dad|mother|father|girlfriend|boyfriend|partner|co-?workers?|team|parents|in-?laws|brother|sister|son|daughter|everyone|people|folks|buddy|boss)\b(?: (?:and|&) (?:my |the )?(?:wife|husband|kids?|friends?|family|mom|dad|partner))?/g;
  var BUT = /(\w),? (?:but )?(?:without|no|hold the|minus|minus the) (?:the |any |a )?(?:sourcream|foam|whip|milk|crackers|sides?|buns?|mayo|cheese|bread|sauce|dressing|onions?|pickles?|cream|ice|rice|beans|butter|syrup|croutons|lettuce|tomato(?:es)?|ketchup|mustard|toppings|crust|fries|salt|meat)\b/g;
  var OFFS = '(sourcream|foam|whip|milk|crackers|sides?|bun|buns|mayo|cheese|bread|sauce|dressing|onions?|pickles?|cream|ice|rice|beans|butter|syrup|croutons|lettuce|tomato(?:es)?|ketchup|mustard|toppings|crust|fries|salt|meat)';
  // Said to be left off: "burger no bun". [what it takes away (kcal, protein, carbs, fat), the foods that count it]
  var OFF = { bun: [130, 4, 24, 2, /burger|sandwich|hot dog|big mac|whopper|quarter pounder/i], bread: [140, 5, 26, 2, /sandwich|sub\b|toast|burger/i], cheese: [90, 5, 1, 7, /chees|big mac|pizza|quesadilla|burrito|enchilada|nacho|philly/i], mayo: [90, 0, 0, 10, /mayo|sub\b|sandwich|burger|whopper|wrap/i],
    dressing: [70, 0, 3, 7, /salad/i], butter: [70, 0, 0, 8, /butter|toast|pancake|waffle|bagel/i], syrup: [100, 0, 26, 0, /syrup|pancake|waffle|french toast/i], rice: [210, 4, 40, 4, /bowl|burrito|curry|teriyaki|stir fry|with rice/i], beans: [130, 8, 22, 2, /bowl|burrito|rice and beans/i], fries: [320, 4, 42, 15, /with fries|and fries/i],
    sourcream: [60, 1, 2, 6, /taco|burrito|nacho|quesadilla|bowl|chili|fajita|enchilada/i], milk: [120, 8, 12, 5, /with milk/i], crackers: [60, 1, 11, 1, /with crackers/i],
    croutons: [60, 1, 9, 2, /caesar|salad/i], cream: [40, 1, 1, 4, /with cream|latte|mocha|frappuccino/i] };
  var WHOSE = /\b(?:my |the |our )?(?:wife|husband|kid|friend|mom|dad|son|daughter|partner|girlfriend|boyfriend)s (?!special|meal)/g;
  var PLACES = /\b(?:at|from|in) (?:my |the |a |an |our |some )?(?:(?:local|new|nice|chinese|mexican|italian|thai|indian|sushi|corner|old) )?(?:restaurants?|work|the office|office|home|house|party|movies|movie theater|game|airport|place|diner|bar|pub|gas station|grocery store|store|gym|car|hotel|potluck|cookout|bbq|barbecue|wedding|food truck|buffet|cafeteria|cafe|bakery|deli|(?:mom|dad|friend|grandma)s?(?: house| place)?)\b(?! (?:sauce|chicken|ribs|sandwich|sub|food|meat|pork))/g;
  /* Restaurants without foods of their own in the list, by the plate they are known for. The name says where, not what: it is taken
     off to find the food ("Texas Roadhouse 6 oz sirloin"), and put back on the entry. On its own it is that usual plate. */
  var SHOPS = [['Breakfast plate, eggs bacon and toast', 'ihop|dennys|waffle house|cracker barrel|first watch|village inn|bob evans|perkins|snooze|huddle house'],
    ['Burger meal, with fries and a drink', 'whataburger|freddys|shake shack|five guys|culvers|sonic|jack in the box|carls jr|hardees|smashburger|white castle|steak n shake|steak and shake|arbys|dairy queen|red robin|fuddruckers|wendys|burger king|mcdonalds|good times|in n out'],
    ['Sub sandwich, Italian cold cut', 'jimmy johns?|quiznos|potbellys?|schlotzskys|penn station|jasons deli|which wich|blimpie|capriottis|mcalisters|cheba hut|heidis|silver mine'],
    ['Burrito, chicken', 'qdoba|moes|cafe rio|torchys|del taco|illegal petes|chuys|on the border|baja fresh|rubios'],
    ['Chicken tender meal, with fries and sauce', 'zaxbys|bojangles|churchs|raising canes|canes|popeyes|kfc|el pollo loco|daves hot chicken|slim chickens'],
    ['Chicken wings, fried with sauce', 'buffalo wild wings|bdubs|bww|hooters|wingstop'],
    ['Fish and chips', 'long john silvers|captain ds|red lobster'],
    ['Pizza, any kind', 'papa murphys|blaze pizza|mod pizza|marcos|round table|california pizza kitchen|chuck e cheese|beau jos'],
    ['Latte, 2% milk', 'dutch bros|starbucks|caribou|peets|human bean|black rock'], ['Donut, glazed', 'dunkin donuts|dunkin|krispy kreme|tim hortons'], ['Smoothie, fruit', 'jamba juice|jamba|smoothie king|tropical smoothie(?: cafe)?|robeks'],
    ['Restaurant meal, any kind', 'chilis|applebees|olive garden|outback(?: steakhouse)?|texas roadhouse|longhorn(?: steakhouse)?|cheesecake factory|tgi fridays|fridays|ruby tuesdays?|pf changs|benihana|carrabbas|bonefish(?: grill)?|logans(?: roadhouse)?|cheddars|bjs|yard house|dave and busters|maggianos|noodles and company|noodles and co|sweetgreen|cava|panera(?: bread)?|trader joes|whole foods|costco|sams club|boston market|golden corral|chinese buffet']];
  var SHOP = new RegExp('(?:^|\\b(?:from|at) )(' + SHOPS.map(function (x) { return x[1]; }).join('|') + ')\\b');
  function shopOf(p) {
    var m = SHOP.exec(p); if (!m) return null;
    var k = SHOPS.filter(function (x) { return new RegExp('^(?:' + x[1] + ')$').test(m[1]); })[0];
    return { name: m[1].replace(/\b(?:ihop|bww|pf|tgi|bjs|kfc)\b/g, function (w) { return w.toUpperCase(); }).replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }), usual: k[0],
      rest: (p.slice(0, m.index) + ' ' + p.slice(m.index + m[0].length)).replace(/\s+/g, ' ').replace(/^ ?(?:some|the|a|an|combo|meal|food)? ?$/, '').trim() };
  }
  /* A shared plate is only partly yours. "Split a pizza with my wife" is half, "with three friends" a quarter, "three ways" a third.
     The share is marked around that part of the sentence; a count of your own ("3 slices of a pizza we split") stands as said. */
  var FOLK = '(?:wife|husband|partner|girlfriend|boyfriend|mom|dad|mother|father|son|daughter|brother|sister|kid|friend|buddy|co-?worker|boss|someone|him|her|it)', FOLKS = '(?:people|friends|kids|coworkers|co-workers|others|guys|buddies|family members)';
  function sharedPlates(s) {
    if (/\b(?:split|splitting|shar(?:e|ed|ing))\b/.test(s)) s = s.replace(/\bsplit pea\b/g, 'splitpea')
      // Only the plate in the same breath is shared: "a burger and split fries", "split a burrito and had a coke".
      .replace(/ and (?=(?:i |we )?(?:had|drank|ate|got|split|splitting|shared|sharing)\b)/g, ', ')
      .replace(new RegExp('(\\bwith (?:(?:my|the|a|an|our) )?' + FOLK + ') and (?=(?:a|an|one|two|\\d+) )', 'g'), '$1, ')
      // "Half of a pizza we split" is half a pizza; the share is already in the words.
      .replace(new RegExp('((?:^|[,;.])\\s*(?:i |we )?(?:had |ate )?(?:about |maybe )?(?:(?:half|a third|a quarter|1/\\d|my half)\\b|(?:[\\d.]+|a|an|one|two|three|four|five|six|a few|a couple|a couple of) (?:slices?|pieces?|bites?)\\b)[^,;.]*?) (?:that )?(?:we|i) (?:split|shared)(?: with (?:(?:my|the|a|an|our) )?' + FOLK + ')?', 'g'), '$1');
    return s.replace(/[^,;.]+/g, function (c) {
      if (!/\b(?:split|splitting|shar(?:e|ed|ing))\b/.test(c) || /\bbanana split\b/.test(c) || /\b(?:slices?|pieces?|bites?) (?:of|from) .*\b(?:split|shared)\b/.test(c) || /^\s*(?:i |we )?(?:had |ate )?(?:about |maybe )?(?:half|a third|a quarter|1\/\d|my half) /.test(c)) return c.replace(/\b(?:shared|split) (?=plate|order|basket)/, '');
      var n = 2, m, W = '(two|three|four|five|six|seven|eight|\\d)';
      if ((m = new RegExp('\\b(?:between|among|by) (?:the )?' + W + '(?: of us)?|\\b' + W + ' ways\\b').exec(c))) n = num(m[1] || m[2]);
      else if ((m = new RegExp('\\bwith (?:my |the |our )?' + W + ' (?:other |of my )?' + FOLKS).exec(c))) n = num(m[1]) + 1;
      else if ((m = new RegExp('\\bwith (?:my |the |our |some |a few )?(?:family|everyone|the table|' + FOLKS + ')\\b').exec(c))) n = 3;
      else m = new RegExp('\\bwith (?:my |the |our |a |an )?' + FOLK + '\\b').exec(c);
      if (m) c = c.replace(m[0], ' ');
      return ' sharedby' + n + ' ' + c.replace(/\b(?:to share|(?:that )?(?:we|i) (?:split|shared)|split|splitting|shar(?:e|ed|ing))\b/g, ' ').replace(/\b(?:we|i)\b/, ' ') + ' sharedend ';
    });
  }
  // Eaten in the evening far more often than at breakfast: "pizza and a beer at 6", typed in the morning, was last night.
  var FIRST = /\b(oatmeal|cereal|pancakes?|waffles?|french toast|breakfast|bagel|omelet(?:te)?|eggs?)\b/;
  var LATE = /\b(pizza|burgers?|cheeseburgers?|sushi|steak|pasta|spaghetti|lasagna|tacos?|burrito(?! bowl breakfast)|enchiladas?|fajitas?|nachos|wings|curry|ramen|pho|noodles|chinese|thai|mexican|indian|bbq|ribs|brisket|salad|soup|chili|subs?|fries|fried|beers?|wine|cocktails?|margaritas?|whiskey|ipas?|drinks?|ice cream|roast|meatloaf|casserole|stir fry|pad thai|salmon|shrimp|lobster|quesadillas?|hot dogs?)\b/, EARLY = /\b(breakfast|eggs?|bagel|cereal|oatmeal|coffee|toast)\b/;
  // Name, mg in one ordinary drink, and how many fl oz that drink is, so "16 oz coffee" is one bigger coffee and not sixteen.
  var CAFF = [[/\bhalf[- ]?caf(?:e|eine)?\b/, 'Half-caf coffee', 48, 8], [/\bmushroom coffee|\bryze\b/, 'Mushroom coffee', 50, 8], [/\bwhite tea/, 'White tea', 28, 8], [/\boolong/, 'Oolong tea', 38, 8], [/\b(?:tea latte|london fog)/, 'Tea', 47, 12], [/\bespresso|\bshots? of espresso/, 'Espresso', 63, 1], [/\bcold brew/, 'Cold brew', 200, 16], [/\blatte|\bcappuccino|\bflat white|\bmocha|\bamericano|\bmacchiato|\bcortado/, 'Espresso drink', 126, 12],
    [/\bcoffees?\b/, 'Coffee', 95, 8], [/\bgreen tea/, 'Green tea', 28, 8], [/\bmatcha/, 'Matcha', 70, 8], [/\b(black )?teas?\b|\bearl gr[ea]y\b|\benglish breakfast$|\bdarjeeling\b/, 'Tea', 47, 8], [/\bpour[- ]?overs?\b|\bfrench press\b|\bnescafe\b/, 'Coffee', 95, 8], [/\brockstar\b|\bzoa\b|\byerbae\b/, 'Energy drink', 160, 16], [/\bguayaki\b/, 'Yerba mate', 150, 16],
    [/\bbang(?: energy)?$|\breign\b/, 'Energy drink', 300, 16], [/\b(?:ghost|prime|alani(?: nu)?|c4|rockstar zero|bubblr) energy\b|\balani(?: nu)?\b|\bc4\b/, 'Energy drink', 200, 16], [/\b(?:5|five)[- ]hour energy/, '5-hour Energy', 200, 2], [/\b(?:yerba )mate\b/, 'Yerba mate', 80, 8],
    [/\bred bull/, 'Red Bull', 80, 8.4], [/\bcelsius/, 'Celsius', 200, 12], [/\bmonster|\benergy drinks?/, 'Energy drink', 160, 16], [/\bpre.?workout/, 'Pre-workout', 200, 0],
    [/\bdiet (coke|cola)|\bcoke zero/, 'Diet cola', 46, 12], [/\b(coke|cola|pepsi|dr\.? pepper|mountain dew)\b/, 'Cola', 34, 12]];
  // "Large coffee" is a 16 oz one: how many ordinary 8 oz cups a size holds.
  var CUPS = { small: 1.25, medium: 1.5, tall: 1.5, large: 2, big: 2, grande: 2, venti: 2.5, xl: 2.5 };
  // The drinks above that hold calories, by the food they are in the list.
  var SWEET = [[/\bfrapp/, 'Frappuccino'], [/\bchai latte|\bchai tea latte/, 'Chai latte'], [/\bmocha/, 'Mocha'], [/\bcappuccino|\bflat white|\bcortado/, 'Cappuccino, 2% milk'], [/\bcaramel macchiato/, 'Caramel macchiato'], [/\blatte|\bmacchiato|\blondon fog/, 'Latte, 2% milk'], [/\b(?:boba|bubble|milk) tea/, 'Boba tea'], [/\bsweet(?:ened)? (?:iced )?tea|\barnold palmer/, 'Sweet tea'],
    [/\bcoffee with cream and sugar/, 'Coffee with cream and sugar'], [/\bred bull/, 'Energy drink, small can'], [/\bmonster|\benergy drinks?/, 'Energy drink'], [/\b(?:coke|cola|pepsi|dr\.? pepper|mountain dew)\b/, 'Cola']];
  var DRINK = [[/\b(?:hard|alcoholic|spiked) (?:lemonades?|(?:iced )?teas?|ginger (?:beers?|ales?)|sodas?)|\btwisted teas?|\bsmirnoff ices?/, 'Hard cider'], [/\b(?:hard|spiked) kombuchas?/, 'Hard seltzer'], [/\bspiked (?!seltzer|cider)|\bspritz|\brussians?\b|\bpaloma|\bmichelada|\branch water|\bcosmo|\bdaiquiri|\bcolada|\bmai tai|\bcaipirinha|\btom collins|\bboulevardier|\bsazerac|\bgimlet|\bhighball|\bsex on/, 'Cocktail'], [/\bstella|\bblue moon|\bsam adams|\bstout|\bpilsner|\bales?\b|\bheineken|\bbudweiser|\bdos equis|\bpacifico|\byuengling|\bhefeweizen|\bkolsch|\bfat tire|\bsierra nevada|\blagunitas|\bvoodoo|\bpbr|\bpabst|\bhigh life/, 'Beer'], [/\bsoju/, 'Soju'], [/\bbaileys|\bkahlua/, 'Cream liqueur'], [/\blimoncello|\bjager|\bfireball|\bvermouth|\bgrappa|\bouzo|\babsinthe|\bschnapps|\bsmirnoff/, 'Liquor'], [/\bpinots? gri|\bsauv|\bbubbly/, 'Wine, white'], [/\bpinot|\bmalbec|\bcab\b|\bzinfandel|\bsyrah|\bshiraz|\bchianti|\brioja|\btempranillo|\bsangiovese|\bmontepulciano|\bsherry/, 'Wine, red'], [/\blong islands?\b/, 'Long Island iced tea'], [/\birish coffee/, 'Irish coffee'], [/\btodd/, 'Cocktail'], [/\b(?:bud|coors|miller|michelob|light) ?(?:ultra|lights?|lite)?\b.*|\blite\b/, 'Light beer'], [/\bipas?\b|\bstrong beer|\bcraft beer/, 'IPA or strong beer'], [/\bciders?\b/, 'Hard cider'], [/\bseltzers?|white claw|truly/, 'Hard seltzer'],
    [/\b(?:white wine|chardonnay|pinot grigio|sauvignon|riesling|moscato|champagne|prosecco|rose wine)/, 'Wine, white'], [/\b(?:wines?|merlot|cabernet|pinot|sake|sangrias?)\b/, 'Wine, red'], [/\b(?:tonic|and coke|and soda|and ginger|7 and 7|sour|cocktails?|margaritas?|mimosas?|martinis?|mojitos?|manhattans?|negronis?|bloody|mules?|old fashioneds?|daiquiri|paloma)/, 'Cocktail'],
    [/\b(?:beers?|lagers?|guinness|modelos?|coronas?)\b/, 'Beer'], [/\b(?:shots?|whiske?ys?|whiskies|bourbons?|vodkas?|tequilas?|rums?|gins?|scotch(?:es)?|mezcals?|brandy|cognacs?)\b/, 'Liquor'], [/./, 'Drink, any alcohol']];
  var BOOZE = /\b(long islands?(?= *$| iced teas?)|irish coffees?|hot todd(?:y|ies)|(?:jack|captain|crown) and (?:coke|ginger)|7 and 7|beers?|ipas?|lagers?|wines?|ciders?|seltzers?|shots?|whiske?ys?|whiskies|bourbons?|vodkas?|tequilas?|rums?|gins?|scotch(?:es)?(?! egg| tape|-)|mezcals?|brandy|cognacs?|cocktails?|margaritas?|mimosas?|martinis?|mojitos?|manhattans?|negronis?|sangrias?|bloody marys?|moscow mules?|white claws?|trulys?|champagne|prosecco|chardonnay|sake|guinness|modelos?|coronas?|bud lights?|coors lights?|old fashioneds?(?= *$)|drinks?|pinots?(?: noirs?| grigios?| gris)?|merlots?|malbecs?|cabernets?(?: sauvignons?)?|cab savs?|sauv(?:ignon)? blancs?|rieslings?|moscatos?|zinfandels?|syrahs?|shiraz|chiantis?|riojas?|tempranillos?|sangioveses?|montepulcianos?|bubbly|sherry(?! vinegar)|miller (?:lites?|high lifes?)|pbrs?|pabst|stella artois|stellas?(?= *$)|blue moons?|sam adams|stouts?|pilsners?|pale ales?|(?:brown|amber|red|blonde|cream|wheat|scotch) ales?|heinekens?|budweisers?|dos equis|pacificos?|yuenglings?|hefeweizens?|kolsch(?:es)?|fat tires?|sierra nevadas?|lagunitas|voodoo rangers?|soju|limoncellos?|jager(?:meister)?s?|fireballs?|baileys|kahluas?(?! pork| pig)|vermouth|grappa|ouzo|absinthe|schnapps|(?:aperol |campari |hugo )?spritz(?:es)?(?= *$)|(?:white|black) russians?|palomas?|micheladas?|ranch waters?|cosmos?(?= *$)|cosmopolitans?|daiquiris?|pina coladas?|mai tais?|caipirinhas?|tom collins|boulevardiers?|sazeracs?|gimlets?|highballs?|(?:amaretto|pisco|midori) sours?|sex on the beach|(?:hard|spiked|alcoholic) (?:kombuchas?|lemonades?|(?:iced )?teas?|ginger (?:beers?|ales?)|sodas?|punch|eggnogs?|ciders?|coffees?|hot chocolates?|cocoas?)|twisted teas?|smirnoff(?: ices?)?)\b/;
  // Something to eat that is named after a drink: rum cake, coffee ice cream, beer bread.
  var EATEN = /\b(cakes?|ice cream|gelato|cookies?|bread|batter|battered|gums?|gummies|gummy|muffins?|brownies?|yogurt|sauce|chicken|brats?|cheese|extract|creamer|tiramisu|pudding|candy|glazed?|beans|cocktail sauce|(?:shrimp|crab|fruit) cocktail|frappuccinos?|frappes?|milkshakes?|smoothies?|donuts?|doughnuts?|vinaigrette|popsicles?|alla vodka|a la vodka|pastas?|penne|rigatoni|braised|marinated|marinade|ribs|roast|stew|risotto|mussels|sausages?|mustard|fondue|jelly|soup)\b/;
  // Said not to have happened. Never logged as if it had.
  var NOT = /\b(forgot|missed|didnt|did not|havent|have not|hasnt|wasnt|was not|isnt|wont|will not|never|no|without|skipped|skip|quit|gave up|instead of|zero|stopped)\b/;
  // Words that sound like a drink and hold no alcohol: a flu shot, a root beer, a soft drink, vinegar.
  var DRY = /\b(?:some|any)thing (?:cold |warm |hot )?to drink\b|\bkids? drinks?\b|\b(flu|allergy|b-? ?12|vitamin|vaccine|covid|booster|tetanus|shingles|pneumonia|hepatitis|cortisone|steroid|insulin|testosterone|semaglutide|ozempic|wegovy|zepbound|mounjaro|ginger|wheatgrass|juice|beet|lemon|garlic|greens|celery|turmeric|wellness|immunity|energy|protein|espresso|coffee) shots?\b|\bshots? of (espresso|coffee|ginger|wheatgrass|juice|beet|lemon juice|pickle juice|turmeric|insulin|b-? ?12|vitamin)|\b(energy|protein|sports?|soft|electrolyte|recovery|hydration|collagen|coffee|chocolate|yogurt|probiotic|fruit|juice|malt|greens?|hot|warm|vitamin|health|herbal|meal) drinks?\b|\bdrinks? of (water|milk|juice)\b|\b(root|birch|(?<!alcoholic |hard |spiked )ginger) beers?\b|\b(?:heineken|budweiser|bud|stella|corona|guinness|modelo|peroni|sam adams|blue moon) (?:0\.0%?|zero|0|na)(?= *$)|^(?:0\.0%?|zero|na) |\b(non|zero|no)[- ]?alcohol(ic)?\b|\b(?:virgin|mock|mocktails?|na|n\/a|0\.0%?|near|af|heineken 0) (?:\w+ )?(?:beers?|ipas?|wines?|margaritas?|mojitos?|daiquiri|mary|colada|cocktails?|seltzers?|lager)\b|^(?!.*\b(?:hard|angry|spiked|alcoholic|strongbow)\b).*\b(?:apple|hot|warm|mulled|spiced|sparkling|martinellis|cup|mug|cups|mugs) (?:of )?(?:\w+ )?ciders?\b|\b(?:beers?|wines?) (?:0\.0|na)\b|\balcohol[- ]free\b|\b(cider|wine|sherry) vinegar\b|\bcooking (?:wine|sherry)\b/;
  // Never food, whatever number follows: supplements, medicines and lifts have pages of their own in Log.
  // Said of a day, and close to the name of a food only by its letters: an eye exam is no ribeye, a movie no popcorn.
  var PLACE = /^(?:(?:went to|saw|watched|had|got|did|wore|used|cut|broke|hurt|burned|a|an|the|my) )*(?:eye (?:mask|exam|doctor|appointment|test)s?|sleep mask|(?:flu |covid |booster |allergy |b ?12 )?(?:shots?|vaccines?|boosters?)(?! of)|finger|thumb|toe|movies?|theater|concert|show|church|class|meeting|(?:nasal|nose) strips?|(?:board|video|card) games?|sick (?:kid|kids|child|baby|dog|cat)|airport|ac broke|volunteer(?:ed|ing)?|deadline|dark mode)$/;
  var NOTFOOD = /\b(?:caffeine gum|neti pot|heat(?:ing)? pad|(?:saline|breath|nasal) (?:spray|rinse)|ice pack|vapor rub|(?:multi ?)?vitamins?(?! ?water)|multivitamins?|magnesium|zinc|melatonin|ashwagandha|creatine|biotin|probiotics?|omega ?3|fish oil|turmeric (?:pill|capsule)|b-? ?12|folate|folic acid|potassium|calcium|electrolytes|glucosamine|coq10|l-?theanine|ibuprofen|advil|motrin|tylenol|acetaminophen|aspirin|aleve|naproxen|benadryl|zyrtec|claritin|allegra|metformin|amoxicillin|azithromycin|prednisone|flonase|nasacort|omeprazole|famotidine|loratadine|cetirizine|diphenhydramine|pseudoephedrine|guaifenesin|unisom|emergen ?-?c|(?:bench|leg|chest|shoulder|overhead) ?press(?:es|ed)?|bench(?:ed)?|squats?|squatted|dead ?lifts?|push ?-?ups?|pull ?-?ups?|chin ?-?ups?|sit ?-?ups?|crunches|lunges|planks?|burpees|kettlebells?|(?:bicep|hammer|leg) curls?|steps)\b|^(?:iron(?: (?:pills?|tablets?|supplements?|\d+.*))?$|d3\b|vit [a-e]\d?\b)/;
  // No caffeine to speak of: decaf and herbal teas are logged as what they are, not as a coffee or a black tea.
  var NOCAF = /\bdecaf|\bcaffeine[- ]free\b|\b(herbal|chamomile|camomile|peppermint|spearmint|mint|rooibos|hibiscus|ginger|turmeric|lemon balm|valerian|sleepytime) (herbal )?teas?\b/;
  var CARDIO = [[/\b(ran|run|running|jog|jogged|jogging)\b/, 'Run'], [/\b(walk|walked|walking)\b/, 'Walk'], [/\b(bike|biked|biking|cycling|cycled|bike ride|spin)\b/, 'Bike'],
    [/\b(swim|swam|swimming)\b/, 'Swim'], [/\b(hike|hiked|hiking)\b/, 'Hike'], [/\b(row|rowed|rowing|rower)\b/, 'Row'], [/\belliptical\b/, 'Elliptical'], [/\bruck(?:ed|ing)?\b/, 'Rucking'],
    [/\btreadmill\b/, 'Treadmill'], [/\b(stairs|stair ?master|stair climber)\b/, 'Stairs']];
  var FEEL = { awful: 1, terrible: 1, rough: 2, bad: 2, low: 2, meh: 3, okay: 3, ok: 3, fine: 3, alright: 3, good: 4, great: 5, amazing: 5, fantastic: 5, excellent: 5 };
  // A feeling in one word, and where it goes on the check-in.
  var STATE = { stressed: ['stress', 4], overwhelmed: ['stress', 5], tired: ['energy', 2], exhausted: ['energy', 1], drained: ['energy', 1], energized: ['energy', 4], energetic: ['energy', 4], sleepy: ['energy', 2], sluggish: ['energy', 2], wired: ['stress', 4], anxious: ['stress', 4], nervous: ['stress', 4], tense: ['stress', 4], calm: ['stress', 1], relaxed: ['stress', 1], peaceful: ['stress', 1], happy: ['score', 4], cheerful: ['score', 4], content: ['score', 4], sad: ['score', 2], down: ['score', 2], depressed: ['score', 1], miserable: ['score', 1] };
  var MEALS = { breakfast: 'breakfast', brunch: 'breakfast', lunch: 'lunch', dinner: 'dinner', supper: 'dinner', snack: 'snack' };

  function num(w) {
    if (w === undefined || w === null) return null;
    if (/^\d+(\.\d+)?$/.test(w)) return +w;
    if (/^\d+\/\d+$/.test(w)) { var p = w.split('/'); return +p[0] / +p[1]; }
    return NUM.hasOwnProperty(w) ? NUM[w] : null;
  }
  // "two and a half", "1.5", "a couple of", "half a"
  function leadQty(s) {
    var m = s.match(/^(\d+(?:\.\d+)?|\d+\/\d+|[a-z]+)(?:\s+and\s+a\s+half)?(?:\s+of)?\s+/);
    if (!m) return { q: null, rest: s };
    var q = num(m[1]);
    if (q === null) return { q: null, rest: s };
    if (/and a half/.test(m[0])) q += 0.5;
    var rest = s.slice(m[0].length);
    if (m[1] === 'half') rest = rest.replace(/^(a|an)\s+/, '');
    if (m[1] === 'couple' || m[1] === 'a' && /^couple\b/.test(rest)) { q = 2; rest = rest.replace(/^couple\s+(of\s+)?/, ''); }
    return { q: q, rest: rest };
  }
  function anyNum(s, re) { var m = s.match(re); return m ? num(m[1]) : null; }
  function stem(w) { return w.length > 3 ? w.replace(/(ies)$/, 'y').replace(/(ches|shes|sses|xes|oes)$/, function (x) { return x.slice(0, -2); }).replace(/([^s])s$/, '$1') : w; }
  // Vitamin D and D3 are the same bottle, and so are B 12 and B12.
  function toks(s) { return String(s).toLowerCase().replace(/\bvitamin (d|k) ?-?[23]\b/g, 'vitamin $1').replace(/\bb ?-?12\b/g, 'b12').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(function (w) { return w && ['a', 'an', 'the', 'of', 'my', 'some', 'with'].indexOf(w) < 0; }).map(stem); }

  function drinkOf(n) { var F = root.LumenFoodDay || (typeof require === 'function' ? require('./foodday.js') : null); return F && /\bhuel/i.test(n) && F.huelDrink(F.words(n)); }
  function shortWords(n) { var F = root.LumenFoodName || (typeof require === 'function' ? require('./foodname.js') : null); return F ? toks(F.short(n)) : []; }
  function matchItem(list, phrase) {
    var pt = toks(phrase).filter(function (w) { return w !== 'and'; }), best = null, bs = 0;
    if (!pt.length) return null;
    list.forEach(function (it) { [it.name].concat(Array.isArray(it.was) ? it.was : []).forEach(function (called) {
      var nt = toks(called).filter(function (w) { return w !== 'and'; }), joined = nt.join(' '), pj = pt.join(' '), sc = 0;
      if (!nt.length) return;
      if (joined === pj) sc = 1;
      else if ((' ' + pj + ' ').indexOf(' ' + joined + ' ') >= 0) sc = 0.92;
      // Part of its name. One word deep in a long name is more likely something else: a banana is no "Huel ... Strawberry Banana".
      else if (pj.length >= 4 && (' ' + joined + ' ').indexOf(' ' + pj + ' ') >= 0 && (pt.length > 1 || nt.length < 4 || nt[0] === pt[0] || shortWords(called).indexOf(pj) >= 0)) sc = 0.85;
      // "Huel strawberry": its first word and others of it, in any order.
      else if (pt.length > 1 && pt.indexOf(nt[0]) >= 0 && pt.every(function (w) { return nt.indexOf(w) >= 0; })) sc = 0.84;
      else {
        var hit = pt.filter(function (w) { return nt.indexOf(w) >= 0; }).length;
        sc = hit / Math.max(pt.length, nt.length) * 0.9;
        // "Chicken rice broccoli" is not the salmon, rice and broccoli he saved: another food stands in its place.
        if (sc >= .6 && pt.some(function (w) { var o = nt.indexOf(w) < 0 && FD && FD.find(w); return o && !o.near; }) && nt.some(function (w) { return pt.indexOf(w) < 0; })) sc = .5;
        // Another flavor of a Huel he has is still that Huel, not the flavor as a food.
        if (sc < .6 && drinkOf(phrase) && drinkOf(called)) sc = .6 + hit / 100;
      }
      if (it.fav) sc += 0.01;
      if (called !== it.name) sc -= .005; // a name it had before still finds it
      if (sc > bs) { bs = sc; best = it; }
    }); });
    return bs >= 0.6 ? best : null;
  }

  function unitName(u) {
    u = u.replace(/glasses$/, 'glass').replace(/(ounces|ounce)$/, 'oz');
    if (u !== 'glass') u = u.replace(/s$/, '');
    return u.replace(/^(milliliter|millilitre)$/, 'ml').replace(/^(liter|litre)$/, 'l');
  }
  function waterMl(q, unit, units) {
    var per = { ml: 1, milliliter: 1, millilitre: 1, l: 1000, liter: 1000, litre: 1000, oz: 29.57, ounce: 29.57, cup: 240, glass: 250, bottle: 500, can: 355, mug: 300, jug: 1000, pint: 473, quart: 946, gallon: 3785 }[unit];
    if (per) return Math.round((q || 1) * per);
    if (q === null) return 250;
    if (units === 'us' && q <= 100) return Math.round(q * 29.57);
    return q >= 50 ? Math.round(q) : Math.round(q * 250);
  }

  // A size in the words: "16 oz", "500 ml", "a 20-ounce". Returns { ml, rest } with the size taken out, or null.
  var SIZE = /\b(\d+(?:\.\d+)?)\s*-?\s*(fl\.? oz|fluid ounces?|oz|ounces?|ml|milliliters?|millilitres?)\b/;
  function sized(p) {
    var m = SIZE.exec(p); if (!m) return null;
    return { ml: +m[1] * (/^m/.test(m[2]) ? 1 : 29.57), rest: (p.slice(0, m.index) + ' ' + p.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim() };
  }
  // The same amount in another unit of its kind (g and oz, cups and ml), or null when one does not turn into the other.
  var MASS = { g: 1, gram: 1, kg: 1000, oz: 28.35, ounce: 28.35, lb: 453.6, pound: 453.6 }, VOL = { ml: 1, l: 1000, liter: 1000, cup: 240, tbsp: 15, tablespoon: 15, tsp: 5, teaspoon: 5 };
  function convert(q, from, to) {
    from = from.replace(/s$/, ''); to = to.replace(/s$/, '');
    if (from === to) return q;
    var T = MASS[from] && MASS[to] ? MASS : VOL[from] && VOL[to] ? VOL : null;
    return T ? q * T[from] / T[to] : null;
  }

  /* ---------- when it happened ----------
     "at 7am", "yesterday evening", "2 hours ago", "last night at 11". Lumen's day runs from its start (3 AM unless changed),
     so 1 AM belongs to the evening before. o: { now: 'YYYY-MM-DDTHH:MM', day: the day being logged }.
     Returns { rest, at, about }: at is null when the words give no time; about marks one worked out from "this morning". */
  var DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], PART = { morning: 480, afternoon: 840, evening: 1140, night: 1200 };
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function shiftDay(d, n) { return new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function stampMs(a) { return Date.parse(a + ':00Z'); }
  function when(p, S, o) {
    var s = ' ' + p + ' ', m, day = null, part = '', mins = null, ap = '', now = o.now, isNow = o.day === LS.dayOf(S, now);
    // "Yesterday", "monday", "2 days ago" are said from today, also on the page of another day.
    var off = Math.round((Date.parse(LS.dayOf(S, now) + 'T00:00:00Z') - Date.parse(o.day + 'T00:00:00Z')) / 864e5);
    function take(re) { var x = re.exec(s); if (x) s = s.slice(0, x.index) + ' ' + s.slice(x.index + x[0].length); return x; }
    function done(at, about) { return { rest: s.replace(/\s+/g, ' ').trim(), at: at, about: !!about }; }
    if ((m = take(/\s(?:about |around )?(\d+(?:\.\d+)?|half an?|an?|one|two|three|four|five|six|couple(?: of)?|a couple(?: of)?)\s*(hours?|hrs?|minutes?|mins?)\s+ago(?=\s)/))) {
      var n = /^half/.test(m[1]) ? .5 : /couple/.test(m[1]) ? 2 : num(m[1]), back = n * (/^h/.test(m[2]) ? 60 : 1);
      return done(isNow && back <= 2880 ? new Date(stampMs(now) - Math.round(back) * 6e4).toISOString().slice(0, 16) : null, true);
    }
    if ((m = take(/\s(?:about )?(\d{1,3}|an?|one|two|three|four|five|six|seven|couple(?: of)?|a couple(?: of)?)\s+(days?|weeks?|nights?)\s+ago(?: in the (morning|afternoon|evening)| at (night))?(?=\s)/))) {
      day = -(/couple/.test(m[1]) ? 2 : num(m[1])) * (/^w/.test(m[2]) ? 7 : 1) + off; part = m[3] || m[4] || (/^n/.test(m[2]) ? 'night' : '');
    }
    // "Huel 12/5": a date, where months come first. A half, a rating and a pressure are none.
    else if (S && S.units === 'us' && !/\b(?:energy|mood|stress|pain|bp|pressure|sleep|type|sets?|reps?)\b/.test(s) && (m = /^ (?=.*[a-z]{3}).*\s(on )?(1[0-2]|0?[1-9])\/(3[01]|[12]\d|0?[1-9])\s*$/.exec(s)) && (m[1] || !/^(?:1\/[2-8]|2\/3|3\/4|\d\/10|10\/10|[1-5]\/5)$/.test(m[2] + '/' + m[3]))) {
      var my = +now.slice(0, 4), md = function (y) { return Date.UTC(y, +m[2] - 1, +m[3]); }; if (md(my) > stampMs(now)) my--; s = s.replace(/\s(?:on )?\d{1,2}\/\d{1,2}\s*$/, ' ');
      day = Math.round((md(my) - Date.parse(o.day + 'T00:00:00Z')) / 864e5);
    }
    // "On January 20", "Jan 20th": the last time that date came round.
    else if ((m = take(/\s(?:on |from )?(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)(?:uary|ruary|ch|il|ust|tember|ober|ember)?\.? (\d{1,2})(?:st|nd|rd|th)?(?: in the (morning|afternoon|evening)| at (night))?(?=\s)(?! ?(?:mg|mcg|g|oz|ml|min|minutes?|cups?)\b)/))) {
      var mon = MONTHS.indexOf(m[1].slice(0, 3)), yr = +now.slice(0, 4), on = function (y) { return Date.UTC(y, mon, +m[2]); }, d0 = Date.parse(o.day + 'T00:00:00Z'); if (on(yr) > stampMs(now)) yr--;
      if (new Date(on(yr)).getUTCMonth() === mon) { day = Math.round((on(yr) - d0) / 864e5); part = m[3] || m[4] || ''; }
    }
    else if ((m = take(/\s(?:from |on )?(?:the )?day before yesterday(?: (?:in the )?(morning|afternoon|evening|night))?(?=\s)/))) { day = -2 + off; part = m[1] || ''; }
    // "On the 6th": the last time that day of the month came round.
    else if ((m = take(/\son the (\d{1,2})(?:st|nd|rd|th)(?=\s)/))) { for (var dn = 0; dn < 62 && day === null; dn++) if (+shiftDay(o.day, -dn).slice(8) === +m[1]) day = -dn; }
    else if ((m = take(/\s(?:from )?last night(?=\s)/))) { day = -1; part = 'night'; var lastN = true; }
    else if ((m = take(/\s(?:from )?yesterday(?: (morning|afternoon|evening|night))?(?=\s)/))) { day = -1 + off; part = m[1] || ''; }
    else if ((m = take(/\s(?:in )?th(?:is|e) (morning|afternoon|evening)(?=\s)/))) part = m[1];
    else if ((m = take(/\stonight(?=\s)/))) part = 'tonight';
    else if ((m = take(/\s(?:on |last )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?: (morning|afternoon|evening|night))?(?=\s)/))) {
      day = -((new Date(LS.dayOf(S, now) + 'T12:00:00Z').getUTCDay() - DAYS.indexOf(m[1]) + 7) % 7 || 7) + off; part = m[2] || '';
    }
    if ((m = take(/\s(?:at |around |about |@ ?)?(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])m(?=\s)/))) { mins = (+m[1] % 12) * 60 + (+m[2] || 0); ap = m[3]; if (ap === 'p') mins += 720; }
    else if ((m = take(/\s(?:at |around |about )?(noon|midday|midnight)(?=\s)/))) { mins = m[1] === 'midnight' ? 0 : 720; ap = 'x'; }
    else if ((m = take(/\s(?:at |around |about |@ ?)([01]?\d|2[0-3]):([0-5]\d)(?=\s)/))) { mins = +m[1] * 60 + +m[2]; if (+m[1] > 12 || m[1] === '0' || m[1].length === 2 && m[1].charAt(0) === '0') ap = 'x'; }
    else if ((m = take(/\s(?:at |@ ?)(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?=\s*$|\s+for (?:my |a )?(?:breakfast|brunch|lunch|dinner|supper|snack)\b|\s+(?:for )?\d+ ?-?(?:min|hour|hr))/)) && num(m[1]) <= 23) { mins = num(m[1]) * 60; if (num(m[1]) > 12 || m[1] === '0') ap = 'x'; }
    if (mins === null && day === null && !part) return { rest: p, at: null, about: false };
    if (lastN && mins !== null && isNow && now.slice(0, 10) > o.day && mins % 720 >= 300) day = 0; // "11 last night", typed at 12:40 AM, was an hour and a half ago
    var base = day === null ? o.day : shiftDay(o.day, day), today = isNow && day === null, about = mins === null;
    function st(d, t) { return LS.stampFor(S, d, two(Math.floor(t / 60) % 24) + ':' + two(t % 60)); }
    if (about) {
      if (part === 'tonight') return done(null);
      var guess = st(base, part ? PART[part] : 720);
      var T = done(guess > now ? null : guess, true); T.bare = !part; T.part = part; return T;
    }
    // No am or pm said: a part of the day decides; else, today, whichever was last; else ordinary waking hours.
    var opts = ap ? [mins] : [mins % 720, mins % 720 + 720], meant = null;
    // "At 6" with dinner, or with pizza and a beer, is the evening, even when it is typed the next morning.
    if (!ap && !part && o.meal) meant = o.meal === 'breakfast' ? opts[0] : o.meal === 'dinner' ? (mins % 720 < 180 ? opts[0] : opts[1]) : o.meal === 'lunch' ? (mins % 720 >= 600 ? opts[0] : mins % 720 < 300 ? opts[1] : null) : null;
    if (meant === null && !ap && !part && o.late && mins % 720 >= 240 && mins % 720 < 660) meant = opts[1];
    if (meant === null && !ap && !part && FIRST.test(s) && mins % 720 >= 300 && mins % 720 < 660) meant = opts[0];
    if (meant !== null) { var a = st(base, meant); if (a > now && today) a = st(shiftDay(base, -1), meant); return done(a <= now ? a : null); }
    if (!ap && part) opts = [part === 'morning' ? opts[0] : part === 'afternoon' ? opts[1] : mins % 720 < 240 && part !== 'evening' ? opts[0] : opts[1]];
    else if (!ap && !today) opts = [mins % 720 >= 420 ? opts[0] : opts[1]];
    var L = [];
    opts.forEach(function (t) { L.push(st(base, t)); if (today) L.push(st(shiftDay(base, -1), t)); });
    L = L.filter(function (a) { return a <= now && (!today || a.slice(0, 10) === now.slice(0, 10) || stampMs(now) - stampMs(a) <= (ap || part ? 21 : 12) * 36e5); }).sort(); // "at noon" typed after midnight was noon, not now; an hour still to come within three is no time at all
    var R = done(L.length ? L[L.length - 1] : null); R.open = !ap && !part; return R;
  }

  // "an hour and a half" is one length of time and "two and a half eggs" one amount: put in figures before "and" splits the words.
  function figures(s) {
    var N = '(\\d+(?:\\.\\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten)';
    return s.replace(/\b([ap])\.\s?m\b\.?/g, '$1m')
      .replace(new RegExp('\\b' + N + '\\s*(?:hours?|hrs?)\\s+and\\s+(?:a\\s+)?half\\b', 'g'), function (m, a) { return Math.round((num(a) + .5) * 60) + ' minutes'; })
      .replace(new RegExp('\\b' + N + '\\s*(?:hours?|hrs?)\\s+and\\s+(\\d+|five|ten|fifteen|twenty|thirty|forty|fifty)\\s*(?:minutes?|mins?)\\b', 'g'), function (m, a, b) { return Math.round(num(a) * 60 + num(b)) + ' minutes'; })
      // "a california roll and a half": the half counts the whole name
      .replace(new RegExp('\\b' + N + '\\s+((?:(?!(?:of|and|about|with|at|for|had|ate|the|a|an|half)\\b)[a-z-]+\\s+){1,2})(' + FD.UNITRE + '|subs?|sandwich(?:es)?|burgers?|burritos?|tacos?|donuts?|cookies?|bagels?|eggs?|bananas?|pizzas?|muffins?)\\s+and\\s+(?:a|one)[ -]half\\b', 'g'), function (m, a, w, u) { return num(a) + .5 + ' ' + w + u; })
      .replace(new RegExp('\\b(?:' + N + '\\s+)?(' + FD.UNITRE + '|subs?|sandwich(?:es)?|burgers?|burritos?|tacos?|donuts?|cookies?|bagels?|eggs?|bananas?|pizzas?|muffins?)\\s+and\\s+(?:a|one)[ -]half\\b', 'g'), function (m, a, u) { return (a ? num(a) : 1) + .5 + ' ' + u; })
      .replace(new RegExp('\\b' + N + '\\s+and\\s+(?:a|one)[ -]half\\b', 'g'), function (m, a) { return String(num(a) + .5); })
      .replace(/\b(\d+) and (\d)\/(\d)\b/g, function (m, a, b, c) { return String(+a + b / c); });
  }

  // Split the words into pieces, one thing each.
  function pieces(text, keep) {
    var s = ' ' + figures(String(text || '').toLowerCase()).replace(/[’']/g, '').replace(/&/g, ' and ').replace(/\b[1-9]\d{0,2}(?:,\d{3})+\b/g, function (n) { return n.replace(/,/g, ''); }).replace(/\s+/g, ' ') + ' ', saved = [];
    keep.slice().sort(function (a, b) { return b.length - a.length; }).forEach(function (k) {
      if (!/ (and|with|n) /.test(' ' + k + ' ')) return;
      var re = new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'g');
      s = s.replace(re, function (m) { saved.push(m); return ' §' + (saved.length - 1) + '§ '; });
    });
    return s.split(/\s*(?:[,;!?]|\.(?!\d)|\band then\b|\bthen\b|\balso\b|\bplus\b|\bwith\b|\band\b)\s*/).map(function (p) {
      return p.replace(/§(\d+)§/g, function (m, i) { return saved[+i]; }).replace(/\s+/g, ' ').trim();
    }).filter(Boolean);
  }
  function tidy(p) {
    return p.replace(/^(so |um |uh |okay |ok |well |today |this morning |tonight |earlier |but |maybe |probably |i think )+/, '')
      .replace(/^(?:for |my )?(?:breakfast|brunch|lunch|dinner|supper|a snack|snack)(?: tonight| today| earlier)?(?:\s*[:-]\s*| was | is | i | we )/, function (m) { return / (i|we) $/.test(m) ? 'i ' : ''; })
      .replace(/^(i |i've |ive |i have |i just |just |we |we just )?(went out |went over )?(and |to )?(also )?(had|have|ate|eaten|drank|drunk|drink|took|take|taken|did|done|went for|went on|went|got|grabbed|finished|log|logged|ordered|picked up|snacked on|munched on|made|cooked|split|shared|tried|add|added)\s+/, '')
      .replace(/^(?:some |the )?(?:rest|remainder) of (?:the |my )?/, '').replace(/\b(?:i think|or so|i guess|probably|ish|total|in total|or something|i had|i ate|to go|for takeout|takeout|instead)$/, '').trim()
      .replace(/\b(for|at) (breakfast|brunch|lunch|dinner|supper|snack)\b/, '').replace(/\b(today|this morning|tonight|earlier|just now)\b/, '').replace(/\s+/g, ' ').trim();
  }

  // "huel at 7, 9 and 11" is three of them. Only plain clock times count, so "pizza at 6 and 2 beers" stays as said.
  function timeLists(s) {
    // Said without a pause: "huel at 7 9 and 11", "coffee at 8 huel at 9".
    var C = '(?:1[0-2]|0?[1-9])(?::[0-5]\\d)?';
    s = s.replace(new RegExp('\\bat ((?:' + C + ' )+' + C + ') and (?=' + C + '\\b)', 'g'), function (m, l) { return 'at ' + l.replace(/ /g, ', ') + ' and '; })
      .replace(new RegExp('([a-z]{3,} at ' + C + '(?: ?[ap]m)?) (?=[a-z]{2,})(?!(?:am|pm|and|at|for|this|last|yesterday|today|tonight|in|on|with|then|after|before|or|oclock|ish|each|per|mg|ml|oz|ounces?|grams?|lbs?|pounds?|kgs?|kilos?|min|mins|minutes?|hours?|hrs?|reps?|sets?|percent|degrees?|mph|miles?|steps?|k?cals?|calories|incline|rpe|plus|also|but|while|during|from|until|till|to|when|because|of|is|was|so|ago|again|instead|too)\\b)', 'g'), '$1, ');
    var T = '(?:1[0-2]|0?[1-9])(?::[0-5]\\d)?(?:\\s*[ap]m)?', END = '(?=\\s*(?:$|[;.]|,\\s*(?:and )?[a-z]|and [a-z]|then\\b|yesterday|today|this |last |for ))';
    function each(m, lead, food, list) {
      var ts = list.match(new RegExp(T, 'g')), h = ts.map(function (t) { return +t.split(':')[0].replace(/\D.*$/, '') % 12; }), ap = (/([ap]m)$/.exec(ts[ts.length - 1]) || [])[1];
      var a = FD.amount(food), f = food.trim();
      if (ts.length < 2 || !f) return m;
      if (a.q === ts.length) f = f.replace(/^\S+\s+(?:x\s+)?/, '1 ');
      return lead + ts.map(function (t, i) {
        // "7 and 9 pm" are both evening; "9, 11 and 1 pm" are not.
        if (ap && !/[ap]m/.test(t) && h.slice(i).every(function (x, j, l) { return !j || x > l[j - 1]; })) t += ap;
        return f + ' at ' + t;
      }).join(', ') + ' ';
    }
    return s.replace(new RegExp('(^|[,;.]\\s*|\\band\\s+)([^,;.]*?)\\s+(?:at|@)\\s+(' + T + '(?:\\s*,\\s*and\\s+|\\s*,\\s*|\\s+and\\s+(?:at\\s+)?|\\s*&\\s*)(?:' + T + '(?:\\s*,\\s*and\\s+|\\s*,\\s*|\\s+and\\s+(?:at\\s+)?|\\s*&\\s*))*' + T + ')' + END, 'g'), each)
      .replace(new RegExp('^()([a-z][a-z ]*?)\\s+(' + T + '(?:\\s*,?\\s+' + T + ')+)$'), each)
      .replace(/^([a-z][a-z ]*?) ((?:1[0-2]|[1-9]):[0-5]\d)$/, function (m, f, t) { return / at$/.test(f) ? m : f + ' at ' + t; });
  }

  function many(u) { return /^(oz|g|kg|lb|ml|tbsp|tsp|fl oz|l)$/.test(u) || /[^s]s$/.test(u) ? u : /(ch|sh|x|ss)$/.test(u) ? u + 'es' : /[^aeiou]y$/.test(u) ? u.slice(0, -1) + 'ies' : /^(small|medium|large|regular|grande|tall|venti)$/.test(u) ? u : u === 'loaf' ? 'loaves' : u + 's'; }
  // "2 slices · about 620 kcal"
  function foodLine(f, about) {
    var a = (root.LumenFoodName || require('./foodname.js')).amount(f.qty, f.unit || 'serving'), u = a[1].replace(/ \(.*\)$/, '');
    return a[0] + ' ' + (a[0] > 1 ? many(u) : u) + (f.kcal !== undefined ? ' · ' + (about ? 'about ' : '') + String(f.kcal).replace(/\B(?=(\d{3})+$)/g, ',') + ' kcal' : '');
  }

  /* Returns { items: [{ type, fields, label, detail, itemId?, guess?, est?, like? }], unknown: [phrase], meal }.
     est marks a food whose numbers are a guess at an ordinary helping; like names the built-in food they came from when the words said something else.
     opts.hour picks the meal when the words don't name one. opts.now and opts.day (LS stamps) let it read times: an entry
     then carries at, and about when the time is a guess. left: words said not to have happened, or that it can't log. */
  // The same thing said another way, put in words the rest of the reading knows.
  function plainer(s) {
    return s.replace(/\bnothing but (?=water|coffee|tea|a )/g, '')
      // "Advil at 8 and 2 at noon": two of the same.
      .replace(/^( ?(?:\d+ )?)([a-z]+(?: [a-z]+)?)( at (?:noon|\d{1,2}(?::\d\d)?(?: ?[ap]m)?))(,? and |, )([1-9]|one|two|three)( more)?(?= at )/, '$1$2$3$4$5 $2')
      // "At noon and 4", "at 8 and noon": two hours.
      .replace(/\bat (?:noon|midday)(?=(?:,| and|, and) (?:at )?\d{1,2}(?::\d\d)?(?: ?[ap]m)?(?: ?$| ?,| and \d))/g, 'at 12pm').replace(/(\bat (?:\d{1,2}(?::\d\d)?(?: ?[ap]m)?(?:, | and |, and ))+(?:at )?)(?:noon|midday)\b/g, '$112pm')
      // "A huel at 7 and another at 9", "a beer and then another one".
      .replace(/(^ ?|[,;.] ?| and )((?:(?!(?:another|and)\b)[a-z0-9.-]+ ){1,6}?)((?:at|around) \d{1,2}(?::\d\d)?(?: ?[ap]m)?)((?:,? and(?: then)? | then |, )another(?: one)? (?:at|around) \d{1,2}(?::\d\d)?(?: ?[ap]m)?)/g, function (m, a, food, at, more) { var f = food.replace(/^ ?(?:i )?(?:just )?(?:had|have|ate|drank|took|got) /, ''); return a + food + at + more.replace(/another(?: one)?/, /\b(?:min|mins|minutes?|hours?)\b/.test(f) ? 'another' : f.trim()); })
      // "We got Chipotle, I had a chicken burrito": the place, then what it was.
      .replace(new RegExp('\\b(?:(?:i|we) )?(?:just )?(?:went to|stopped at|ate at|ordered from|ordered|got|did) (' + SHOPS.map(function (x) { return x[1]; }).join('|') + '|chipotle|panda express|subway|chick-? ?fil-? ?a|taco bell|kfc|popeyes|five guys|in-? ?n-? ?out|raising canes|canes|wingstop|costco|firehouse(?: subs)?|jersey mikes),? (?:and )?(?:i |we )?(?:had|got|ate|ordered) (?:a |an |the )?(?=[a-z])', 'g'), '$1 ')
      .replace(/\b(?:mountain dew |mtn dew |mt dew )?baja blast\b/g, 'mountain dew').replace(/\bsour cream\b/g, function (m, i) { return /\b(?:no|without|hold the|or|minus) $/.test(s.slice(0, i)) ? 'sourcream' : m; })
      .replace(new RegExp('\\bwith no (?=' + OFFS + '\\b)', 'g'), 'no ').replace(/,? protein style\b/g, ' no bun')
      .replace(/ (no (?:idea|clue)|not sure|dont know|who knows)\b/g, ', $1')
      .replace(/\b(sprite|fanta|7 ?up|root beer|ginger ale|orange soda|lemonade) zero(?: sugar)?\b|\b(?:diet|zero sugar|sugar ?free) (sprite|fanta|7 ?up|root beer|ginger ale|orange soda)\b/g, 'caffeinefree diet soda')
      .replace(/\b(coke|cola|pepsi|dr\.? pepper) zero(?: sugar)?\b/g, 'diet $1').replace(/\b(?:white monster|monster (?:energy )?(?:zero )?ultra(?: zero)?|monster zero|ultra (?:white|zero) monster)\b/g, 'sugar free monster').replace(/\b(red bull|celsius|monster) zero(?: sugar)?\b/g, 'sugar free $1')
      .replace(/\b(?:(a|an|one|two|three|\d) )?pitchers? of (?=(?:[a-z]+ )?(?:beers?|ipas?|lager|margaritas?|sangria|cider))/g, function (m, n) { return 60 * (num(n) || 1) + ' oz '; })
      .replace(/\b(?:(a|an|one|two|half a|\d) )?(growlers?|cases?) of (?=(?:[a-z]+ ){0,2}(?:beers?|ipas?|lagers?|stout|ciders?|seltzers?|white claws?)\b)/g, function (m, n, w) { var k = n === 'half a' ? .5 : num(n) || 1; return /^g/.test(w) ? 64 * k + ' oz ' : 24 * k + ' '; })
      .replace(/\b(?:penne|rigatoni|pasta|ziti) (?:alla|a la|with) vodka(?: sauce)?\b/g, 'vodka sauce pasta')
      .replace(/\b(1[0-2]|0?[1-9])([0-5]\d) ?([ap])\.?m\b/g, '$1:$2$3m')
      .replace(/\b((?:iced |hot |vanilla |caramel |chai )*(?:lattes?|mochas?|cappuccinos?|macchiatos?)) with ((?:oat|almond|soy|skim|whole|coconut) milk)\b/g, '$2 $1')
      .replace(/\b(?:a |one )?(4|6|12|18|24|30|four|six|twelve)[ -]?packs? of (?=(?:[a-z]+ ){0,2}(?:beers?|ipas?|lagers?|seltzers?|ciders?|white claws?|cokes?|sodas?)\b)/g, '$1 ')
      .replace(/\byesterdays (breakfast|lunch|dinner)\b/g, 'yesterday $1').replace(/\blast nights dinner\b/g, 'last night')
      .replace(/\bsame (breakfast|lunch|dinner|meal|thing) as (yesterday|last night)\b/g, function (m, a, d) { return 'same as ' + d + (/meal|thing/.test(a) ? '' : ' ' + a); })
      .replace(/\b(?:n\/a|0\.0%?) (?=beer|ipa|wine|lager)/g, 'na ').replace(/\b(?:heineken|corona|budweiser|guinness|beer) 0(?:\.0%?)?(?= *$|[,;]| and )/g, 'na beer');
  }
  /* Spelling, before anything is read: "hule", "magnesuim", "headahce". A word one letter off (one missing, extra, wrong, or two
     swapped) from exactly one of these becomes it. SOUND are the real words that lie that close, left as typed, and so is
     every word the food list, your own foods, supplements and tags already know. Made from an English word list, see docs/TRENDS.md. */
  var SPELL = 'huel coffee water eggs banana chicken sandwich yogurt protein shake smoothie burrito pizza steak salad oatmeal almonds cheese bread toast bagel cereal spaghetti broccoli avocado espresso latte sparkling whiskey cocktail margarita breakfast lunch dinner snack brunch leftovers magnesium vitamin vitamins creatine melatonin ibuprofen tylenol advil aspirin benadryl claritin zyrtec multivitamin probiotic electrolytes supplements medicine medication prescription antibiotic collagen psyllium ashwagandha potassium calcium walked walking running jogged biked biking cycling swimming hiked hiking treadmill elliptical stretched stretching workout exercise yoga pilates tennis basketball pickleball strength lifting bench squat squats deadlift deadlifts curls press pushups pullups planks lunges pulldown sauna meditated meditation headache migraine nausea nauseous nauseated diarrhea constipated constipation heartburn congestion congested cough coughing fever dizzy fatigue anxious anxiety stressed stress tired exhausted energy energized happy overwhelmed sluggish sleepy rested relaxed cramps bloated soreness throat shoulder stomach allergies weight weighed blood pressure glucose cholesterol pulse sleep slept journal earplugs massage alcohol caffeine calories minutes hours miles ounces glasses yesterday morning afternoon evening tonight tomorrow today rice greek knee knees beer beers wine last night this with milk pain back neck ankle soup pasta after before half hour minute'.split(' '),
    SOUND = 'aback afternoons afters aired alcohols almond alter anele anergy angle anile ankles anklet anole antibiotics anvil apter asleep aspiring aspirins aster avocados babel bach backs bael bagels baked baking balk balked balking bananas bandana bank bark bask basketballs bast beach bead bear bears beck beech beef beefs been beep beeps beery bees beet beets belch bested bice biding bier biers bight bike biker bikes bikini bilk bilked bilking bine biped biting black blanks blast bleated bleep blench bloater blond bloods bloody bloom bloop blotted boast boated bock bogged bough bounces bour brad branch breads break breakfasts bream bred breed broad brood buck bunch burls burritos cain calf calked calking calorie camps cast cater cereals champs chappy cheesed cheeses cheesy chickens chis chough churls cine clamps clanks classes clough coast cocktails coffees coffer coffle collage collagens collages constipate constipates contested corning couch couching coughings coughs coup couth cramp crams craps creatin creatines creating creative creek creese cress crested crimps crumps crunch culls cunning curbs curds cures curl curly curs cyclings dafter dater deck dedication deer diarrheal diarrhoea dice dight diked diking dilates dine diner dinned dinners dogged dough dour dread dress duel dulse dunces dunner dunning earplug east eater egos eight electrolyte energised energize energizer energizes epilates ergs espressos evenings eventing ever exercised exerciser exercises exorcise fain fast fatigued fatigues fauna feck feer fevers fewer fight files fine fired fiver fizzy flanks floated flood fogged four fours fuel furls gain gappy gater geek gifting glassed gloated glosses gramps grasses gree greed green greet gunning haaf hack hake hale hall halm halo halt haply harpy hast hater headaches headachy heck heel height hided hiding hied hieing hight hike hiker hikes hippy hired hiring hived hiving hoar hoars hoer hoers hogged hoked hoking hough houri houris hued hues hull hunch hurl hurls inkle inner jack jagged jeer jeers jested jigged jogger joggled jounces journals jugged kain keck kine kith knack kneed kneel kneels knew knight lack lain lase lash lass lasses lasts late later lathe latke lats latten latter lattes launch least leer leers leftover lest lever lice light liked liking lilting line list listing lofting logged lost lough lounges loup lour lours luges lunge lunged lunger lungers lungis lungs lurch lust lynch main males margaritae margaritas margarite massaged massages mast mater matte mediated mediation medicated medications medicines meditate meditates meditations melatonins message mice mick might migraines miked mikes miking mild mile miler milers milks milky mill mills milo milos mils milt milts mimes mine mines mink minuet minuets minuses minuted minuter minutest mired mires mirk mites mixes moaning moles mooning mornings mourning mules multivitamins munch nappy nauseate nauseates necks neighed nested never nice nick nigh nights nine nock oast oread ounce ours pack paid pail pains paint pair palates pappy pasha passage past pastas paste pasts pasty patin pawn peck peer peers pennis phis piazza pice piked piking piles pine pirates pith pizzas plain planes plank plans plants plates plonks plunges plunks pounces pour pours pranks preps presa prescriptions prese pressured pressures preys price proscription protean proteins pule pules puls pulsed pulses punch punning purls purse race rack rafter rain ramps rankle rater read reck reek related relaxer relaxes relayed rented reseed rester retted riced ricer rices rich rick ride rife rifting right rile riles rime ripe rise rite rive roast rough roughing roup ruining rusted sack sain sake salade salads sappy saunas scup seep seer seers sept sever shack shade shaken shaker shakes shako shaky shale shame shape share shave sheep shimming shoulders sifting sight silk sine sinner sired skimming slack slake sleek sleeps sleet sleety slimming smack smiles smoothies smoulder snacks snake sneak sneck snick soap sough soughing souk soul soups soupy sour sours sous spake sparking sparling speak squab squabs squad squads squaw squaws stack stake stead steaks steal steam steep stomachs stoup streak strengths stresses stretcher stretches strews sunning supplement sureness sweep swept swine tack tain talked talking tared tater teak tench tennos tenuis tested thicken thin thins threat throats throaty thus tided tied tiered tight tiled tiles timed tine tined tinner tire tires tizzy toady toasts toasty toddy tody toffee toga togged tokay tomorrows tough toughing tour tours tramps tread treadmills tress tressure trice tried troat twine vain vast veer veers vested vice viking vine wack wader wafer wager wain waiter waked waking waled waling walker walled walling wane wast waster waters watery waver weer weigh weighs weighted weights weighty wench whine whisked whisker whiskery whiskeys whisky wide width wife wight wile wiles wince wind wined wines wing wink winner wino wins winy winze wipe wire wired wise wish witch wite withe withy wits wive workouts wrested wright yappy yeggs yesterdays yogh yoghurt yogi yogourt yogurts your yours zack zappy zine'.split(' ');
  function oneOff(a, b) {
    var x = a.length, y = b.length, i = 0; if (a === b || Math.abs(x - y) > 1) return false;
    while (i < x && i < y && a[i] === b[i]) i++;
    if (x === y) return a.slice(i + 1) === b.slice(i + 1) || a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
    return x > y ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  }
  var KNOWN = null;
  function spell(text, S) {
    text = String(text || ''); if (/^\s*(?:journal|note|dear diary)\b/i.test(text) || !/[a-z]{3}/i.test(text)) return text;
    if (!KNOWN) { KNOWN = Object.create(null); SPELL.concat(SOUND).forEach(function (w) { KNOWN[w] = 1; }); FD.allWords().forEach(function (w) { KNOWN[w] = 1; }); }
    var mine = null, near = null;
    return text.replace(/[a-z]+(?![a-z]*[’'\d])/gi, function (w0, at) {
      var w = w0.toLowerCase(); if (w.length < 3 || KNOWN[w] || KNOWN[w.replace(/e?s$/, '')] || /[\d’']$/.test(text.slice(0, at))) return w0;
      if (!mine) {
        mine = Object.create(null); near = [];
        ['food', 'supplement'].forEach(function (k) { (S && S.items && S.items[k] || []).forEach(function (x) { if (!x.del) toks2(x.name).forEach(function (n) { mine[n] = 1; if (n.length > 6) near.push(n); }); }); });
        (S && LS.allTags ? LS.allTags(S) : []).forEach(function (x) { toks2(x.name).forEach(function (n) { mine[n] = 1; }); });
      }
      if (mine[w] || mine[w.replace(/s$/, '')]) return w0;
      if (w.length === 3) return /^(?:hul|hel|uel)$/.test(w) ? 'huel' : w0;
      var hit = SPELL.concat(near.filter(function (n) { return n[0] === w[0] && SPELL.indexOf(n) < 0; })).filter(function (c, i, a) { return a.indexOf(c) === i && oneOff(w, c); });
      if (hit.length > 1) { var sw = hit.filter(function (c) { return c.split('').sort().join('') === w.split('').sort().join(''); }); if (sw.length) hit = sw; } // two letters swapped is the likelier slip
      hit.sort(function (a, b) { return a.length - b.length; });
      return hit.length && hit.every(function (c) { return c.indexOf(hit[0]) === 0; }) ? hit[0] : w0; // vitamin over vitamins
    });
  }
  function toks2(n) { return String(n).toLowerCase().split(/[^a-z]+/).filter(Boolean); }
  /* A bare number after a medicine on your list is in that medicine's own unit: "levothyroxine 100" is 100 mcg, "semaglutide 0.5" is 0.5 mg
     and never half of a dose. "Magnesium 2" stays two of them. Spoons of a liquid are milliliters. */
  function ownDose(t, sups) {
    t = t.replace(/\b5[ -]?htp\b/gi, '5-HTP');
    sups.forEach(function (x) {
      var u = String(x.unit || '').toLowerCase(), d = +x.dose, full = String(x.name || '').toLowerCase().replace(/[^a-z0-9 -]/g, '').trim(), first = full.split(/[ -]/)[0];
      if (!(d > 0) || !/^(?:mg|mcg|g|iu|ml)$/.test(u) || first.length < 3 || /\b\d+ ?(?:mg|mcg|g|iu|ml)\b/.test(full)) return;
      var esc = function (w) { return w.replace(/[-]/g, '[- ]?'); }, names = [full].concat(/^(?:vitamin|fish|omega|cough|baby|st|co|alpha|milk|green|red|black|magnesium)$/.test(first) && first !== 'magnesium' ? [] : [first]).map(esc).join('|');
      if (!new RegExp('\\b(?:' + names + ')\\b', 'i').test(t)) return;
      if (u === 'ml') t = t.replace(/\b(\d+(?:\.\d+)?|an?|one|two|three|half an?) (tbsps?|tablespoons?|tsps?|teaspoons?)\b/gi, function (m, n, w) { var k = { a: 1, an: 1, one: 1, two: 2, three: 3, 'half a': .5, 'half an': .5 }[n.toLowerCase()] || +n; return k * (/^ta|^tb/i.test(w) ? 15 : 5) + ' ml'; });
      t = t.replace(new RegExp('\\b(\\d[\\d.]*) ?(mg|mcg|g|iu|ml) (?:of )?(' + names + ')(?= *$| *[,;]| (?:and|at|this|yesterday|today|tonight|last|with|before|after|now)\\b)', 'gi'), '$3 $1 $2');
      t = t.replace(new RegExp('\\b(' + names + ')( \\d*\\.?\\d+)(?= *$| *[,;]|\\. |\\.$| (?:and|at|this|yesterday|today|tonight|last|with|before|after|now)\\b)', 'gi'), function (m, n, v) {
        v = +v; var r = v / d; if (v % 1 === 0 && v > 0 && v <= 4 && r < .3) return v + ' ' + n; if (!(r >= .2 && r <= 10)) return m; return n + ' ' + v + ' ' + u; });
    });
    return t;
  }
  function parse(text, S, opts) {
    opts = opts || {}; text = spell(text, S);
    var jr = SD.journal(text); if (jr) return { items: [jr], unknown: [], left: [], other: false, either: null, meal: '', named: '' };
    var lab = SD.panel(text, S, opts.now || opts.day); if (lab) return { items: lab, unknown: [], left: [], other: false, either: null, meal: '', named: '' };
    // A speech app that has never met the name writes "fuel" or "heel" for a Huel that is among your foods.
    if (/\b(?:fuels?|hewel|heels?|hughes|hugh|hulu|you[’']?ll)\b/i.test(text) && (S && S.items && S.items.food || []).some(function (x) { return !x.del && /\bhuel\b/i.test(x.name); })) text = text.replace(/\b(?:fuels?(?! up| tank| pump)|hewel|hughes|hugh|hulu)\b/gi, 'huel').replace(/^((?:i )?(?:had |drank |another |an? |\d |two )*)(?:heels?|you[’']?ll)(?=$| (?:for|at|and|this|last|yesterday)\b)/i, '$1huel');
    // However two things are joined, they are two things: "advil washed down with orange juice".
    text = String(text || '').replace(/,? (?:as well as|followed (?:up )?(?:by|with)|(?:all )?(?:washed|chased) (?:it |them |that )?(?:down )?(?:with|by)|(?:along|together) with|and also|and then(?= (?:had|drank|took|ate)\b)) (?=[a-z0-9])/gi, ', ').replace(/([a-z0-9)]) \+ (?=[a-z0-9])/gi, '$1, ').replace(/ w\/ ?(?=[a-z0-9])/gi, ' with ').replace(/\b(at (?:1[0-2]|[1-9])(?::[0-5]\d)?(?: ?[ap]m)?) (?=\d{1,2} (?!am|pm|a\.m|p\.m|min|hour|hr|sec|lb|kg|pound|set|rep|mg|mcg|percent|degree|for|of|and|or|to|in|on|at|the|today|this|last|yester|tonight)[a-z]{3,})/gi, '$1, ').replace(/,? so (?:i|we) (?=(?:took|had|ate|drank|went|did|ran|walked|napped) )/gi, ', ').replace(/\bpopcorn (?:at|during) the movies?\b/gi, 'movie popcorn')
      // "After lunch I had a cookie" is "a cookie after lunch"; "coffee before and after lunch" is two.
      .replace(/(^|, ?| and | then |\. )((?:right |just )?(?:after|before|during)) ((?:my |the |a )?(?:breakfast|brunch|lunch|dinner|supper|bed|bedtime|work|school|movie|gym|game|show|concert|party|meeting|church|class|run|walk|workout|ride|swim|nap|shower|coffee)),? (?:i |we )?((?:had|ate|drank|took|weighed|walked|ran|biked|napped|lifted|stretched|did|went|felt) (?:(?!,| and then | then )[^.])+|(?:an? |\d|some |half )(?:(?!,| and | then )[^.])+)(?=$|,|\.| and then | then | and )/gi, function (x, p, w, m, d) { return p + d.replace(/ and (?=(?:an? |\d|some )?[a-z])/g, ' ' + w.replace(/^(?:right|just) /i, '') + ' ' + m + ' and ') + ' ' + w.replace(/^(?:right|just) /i, '') + ' ' + m; })
      .replace(/^(.{3,40}?) before and after ((?:my |the )?[a-z]+)$/i, '$1 before $2, $1 after $2');
    // "Ran 30 min after coffee" is the run; the coffee only says when. "After 2 eggs" tells of the eggs too.
    var aft = !opts.inner && /^([^,]{3,60}?) (?:after|before) (?:my |having |eating |drinking |taking |doing )?([^,]{3,40})$/i.exec(text.trim());
    if (aft && !/\b(?:after|before|and|then|plus)\b|&/i.test(aft[2])) {
      var inn = Object.assign({}, opts, { inner: true }), at1 = parse(aft[1], S, inn), at2 = parse(aft[2], S, inn), all = function (r, re) { return r.items.length > 0 && !r.unknown.length && !r.left.length && r.items.every(function (x) { return re.test(x.type); }); };
      if (all(at1, /^(?:cardio|strength|workout|weight|bp|metric|measure|dailyTag)$/) && all(at2, /^(?:food|caffeine|water|alcohol|supplement)$/)) text = aft[1] + (/^(?:\d|an? |half|one|two|three|some )/i.test(aft[2]) ? ', ' + aft[2] : '');
      else if (/\d|\bhour\b/.test(aft[2]) && all(at2, /^(?:cardio|strength|workout)$/) && all(at1, /^(?:food|caffeine|water|alcohol|supplement)$/)) text = aft[1] + ', ' + aft[2];
      else if (all(at1, /^(?:food|caffeine|water|alcohol|supplement)$/) && all(at2, /^(?:food|caffeine|water|alcohol|supplement)$/) && !/^(?:breakfast|brunch|lunch|dinner|supper|food|work|bed|eating|dessert|snack)/i.test(aft[2])) text = aft[1] + ', ' + aft[2];
    }
    text = ownDose(String(text || ''), (S && S.items && S.items.supplement || []).filter(function (x) { return !x.del; }));
    text = SD.plain(text, S && S.units === 'us');
    var grams = 0; // "40g protein shake": what is in it, not how much of it there was
    // "Burrito 900 cal 45g protein", "500 kcal 40p 50c 10f": the macros of the one food named.
    var macro = {}, MA = '(\\d{1,3}) ?(?:(?:g|grams?)(?: of)? (protein|carbs?|fat|fiber)|([pcf]))\\b(?! (?:shake|bar|drink|smoothie|cookie|powder|free|pancakes?|waffles?|oats))', mt = String(text || '').replace(/^\s+/, ''),
      mg9 = new RegExp('(?:,? ?(?:with |and )?' + MA.replace(/\((?!\?)/g, '(?:') + ')+(?=$| at \\d| for (?:breakfast|lunch|dinner))', 'i').exec(mt);
    if (mg9 && mg9.index > 2 && /protein|\dp\b/i.test(mg9[0]) && /[a-z]{3}/i.test(mt.slice(0, mg9.index).replace(/^(?:i )?(?:just )?(?:had|ate|got)\b/i, ''))) {
      mg9[0].replace(new RegExp(MA, 'gi'), function (x, n, a, b) { macro[{ p: 'protein', c: 'carbs', f: 'fat' }[(b || a).charAt(0).toLowerCase()] && !/^fib/i.test(a || '') ? { p: 'protein', c: 'carbs', f: 'fat' }[(b || a).charAt(0).toLowerCase()] : 'fiber'] = +n; return x; });
      text = mt.slice(0, mg9.index) + mt.slice(mg9.index + mg9[0].length);
    }
    text = String(text || '').replace(/\s*\n\s*/g, ', ').replace(/\b(\d{1,3}) ?g(?:rams?)?(?: of)? (?=protein (?:shake|bar|drink|smoothie|cookie)\b)/i, function (m, n) { grams = +n; return ''; });
    // "Magnesium and melatonin before bed": tonight's when it is evening, else last night's.
    text = text.replace(/^(?:i )?(?:just )?(?:took |had |take )?(.+?) (?:right |just )?(?:before|at) bed(?:time)?( last night| tonight)?$/i, function (x, w, n) {
      if (!opts.now || !w.split(/\s*,\s*|\s+and\s+/).every(function (p) { p = p.replace(/^(?:my|some|the) /i, ''); return p && (SD.pill(p.toLowerCase()) || matchItem((S && S.items && S.items.supplement || []).filter(function (s) { return !s.del; }), p)); })) return x;
      var h = +opts.now.slice(11, 13); return 'took ' + w + (/last/.test(n || '') || h >= 4 && h < 19 ? ' last night' : '');
    });
    var raw = SD.rows(BP.mark(text.toLowerCase().replace(/[’']/g, ''))), units = S && S.units === 'us' ? 'us' : 'metric';
    var foods = (S && S.items && S.items.food || []).filter(function (x) { return !x.del; }),
      sups = (S && S.items && S.items.supplement || []).filter(function (x) { return !x.del; });
    // "Took my meds except melatonin": the list, less the ones named. Never the named one alone.
    var ex = opts.doses && /^(.+?),? (?:except(?: for)?|all but|but (?:not|no|skipped|forgot|missed|without)|minus|without|apart from|other than|not) (.+?)$/.exec(raw.trim().replace(/[.!]+$/, '')), exw = ex && opts.now ? when(ex[1], S, { now: opts.now, day: opts.day || LS.dayOf(S, opts.now), meal: '', late: false }) : ex && { rest: ex[1] }, exq = ex && SD.doses(exw.rest);
    if (exq) {
      var exn = ex[2].split(/\s*(?:,|\band\b|\bor\b)\s*/).filter(Boolean).map(function (w) { return matchItem(sups, w.replace(/^(?:my|the|any) /, '')); });
      var exl = exn.every(Boolean) ? (opts.doses(exq) || []).filter(function (x) { return !exn.some(function (y) { return y.name.toLowerCase() === String(x.fields.name).toLowerCase(); }); }) : [];
      if (exw.at) exl.forEach(function (x) { x.at = exw.at; if (exw.about) x.about = true; });
      return { items: exl, unknown: [], left: exl.length ? [] : [raw.trim()], other: !exl.length, either: null, meal: '', named: '' };
    }
    raw = timeLists(' '.concat(raw).replace(/[’']/g, '').replace(/\bm ?& ?ms?\b/g, 'mms').replace(/^.*$/, plainer).replace(new RegExp('\\b(?:no|without) ' + OFFS + '(?: or ' + OFFS + ')? (?=(?:[a-z]+ ){0,3}(?:sandwich|burger|cheeseburger|salad|sub|burrito|bowl|wrap|toast|tacos?|nachos|pizza)\\b)([^,;.]*)', 'g'), function (m, a, b, r) { return r + ' sans' + a + (b ? ' sans' + b : ''); }).replace(/\b(?:no|without|hold the) ([a-z]+) (?:or|and|no) (?:no )?([a-z]+)/g, function (m, a, b) { var O = new RegExp('^' + OFFS + '$'); return O.test(a) && O.test(b) ? 'no ' + a + ' no ' + b : m; }).replace(BUT, function (m, a) { return a + ' sans' + (new RegExp(OFFS + '$').exec(m) || [])[1]; }).replace(BUT, function (m, a) { return a + ' sans' + (new RegExp(OFFS + '$').exec(m) || [])[1]; }).replace(/\b(coffee|tea|espresso|americano|cold brew) with (?:a (?:little|splash of|bit of) |some )?((?:oat|almond|soy|skim|whole|2%|coconut) )?milk\b/g, '$1, 2 tbsp $2milk').replace(/\b(2 tbsp (?:[a-z]+ )?milk) and sugar\b/g, '$1, 1 tsp sugar').replace(/\bnever ending\b/g, '').replace(/\bcup (?:o |of )?noodles?\b/g, 'instant ramen').replace(/\b(?:way )?(?:too much|a lot of|lots of|a ton of) pizza\b/g, '4 slices of pizza').replace(/\b(?:two|2|three|3) rolls?,? (?=(?:a |an |one |1 )?(?:california|spicy|tuna|salmon|eel|rainbow|dragon|shrimp|philly|philadelphia))/g, '').replace(/\b(bacon|sausage|ham),? egg,? and cheese on (?:a |an )?(?:[a-z]+ )?(?:bagel|muffin|biscuit|croissant|roll|toast|bread)\b/g, '$1 egg and cheese sandwich').replace(/^.*$/, sharedPlates).replace(/\b(?:picked at|nibbled(?: on| at)?|tasted|sampled) (?:some |a few |the |a |my )?/g, 'a few bites of ').replace(/\b(?:way )?(?:too much|too many|a ton of|tons of|a lot of|lots of) (?=[a-z])(?!at\b|for\b|last\b|today\b|food\b)/g, 'large ').replace(/ on (?:christmas|thanksgiving|easter|new years?)(?: (?:eve|day|morning|night))?\b/g, ' ').replace(PEOPLE, ' ').replace(WHOSE, ' ').replace(PLACES, ' ').replace(/\s+/g, ' ').trim());
    raw = counts(SD.mark(raw)).replace(/\bat at (?=\d)/g, 'at ');
    raw = raw.replace(new RegExp('([^,;.]*?) with (' + TOP + '(?:(?:,? and |, | )' + TOP + ')*)(?=$|[,;.]| and | at | for | last | yesterday| this | today| tonight)', 'g'), function (m, host) {
      if (KEEP.some(function (k) { return m.indexOf(k) >= 0; })) return m;
      var h = FD.find(FD.amount(tidy(host.replace(/sharedby\d/, '').trim())).rest); return h && h.x.est ? host : m;
    });
    var mw = raw.replace(/\bbreakfast (?:burrito|sandwich|sausage|potato|taco|bar|plate|bowl)\w*|\bdinner rolls?\b|\bsnack (?:mix|bar|pack|size)\w*|\b(?:thanksgiving|christmas|turkey|steak|holiday|tv|frozen|salmon|chicken|fish) dinner\b|\blunch ?meat\b|\b(?:skip(?:ped|ping)?|no|missed|without|nothing for|fasted through|didnt (?:have|eat)|did not (?:have|eat)) (?:breakfast|brunch|lunch|dinner|supper)\b/g, ' ');
    var mm = mw.match(/\b(breakfast|brunch|lunch|dinner|supper|snack)\b/), meal = mm ? MEALS[mm[1]] : LS.mealFor(opts.hour !== undefined ? opts.hour : new Date().getHours());
    var keep = KEEP.concat(FD.JOINED, foods.map(function (f) { return String(f.name).toLowerCase(); }));
    var mealAt = {}, out = [], unknown = [], left = [], cur = null, seenAt = [], relAt = [], other = false, taken = false, either = null;
    var clock = opts.now ? { now: opts.now, day: opts.day || LS.dayOf(S, opts.now) } : null;
    // When each meal is usually eaten, for a meal said without an hour.
    // The middle of the clock times this was last logged at, once it has been there three times.
    function usualHour(x) {
      var key = x.fields.activity || x.fields.name || '', l = /^(food|caffeine|supplement|alcohol|weight|cardio|workout)$/.test(x.type) ? LS.ofType(S, x.type).filter(function (e) { return (e.activity || e.name || '') === key; }).slice(-15).map(function (e) { return e.at.slice(11, 16); }).sort() : [];
      return l.length > 2 ? l[l.length >> 1] : '';
    }
    var usual = Object.assign({ breakfast: '08:00', lunch: '12:30', dinner: '18:30', snack: '15:00' }, opts.mealTimes || {});
    if (clock) { clock.meal = mm ? meal : ''; clock.late = !mm && LATE.test(raw) && !EARLY.test(raw); }
    function put(x) { x.piece = cur; out.push(x); }
    function known(w) { var b = w && FD.find(w); return !!w && (!!matchItem(foods, w) || !!b && !b.near); }
    // "Huel 9 and 1130", "huel at 1130": clock times said without a colon.
    function counts(s) { // the same for each thing in a list, with or without its own hour: "eggs 2 at 8, toast"
      var r = clocks(s); if (r !== s) return r;
      var each = function (re) { return s.split(re).map(function (t) { var m = /^( *)(.*?)((?: (?:at|around|@) (?:\d|noon|midday).*)?\s*)$/.exec(t); if (!m || !/[a-z] \d{1,2}$/.test(m[2])) return t; var c = clocks(m[2]); return m[3].trim() && / at \d/.test(c) ? t : m[1] + c + m[3]; }).join(''); };
      r = each(/(,)/); return r !== s ? r : each(/(,| and | with )/);
    }
    function clocks(s) {
      var H = '(1[0-2]|0?[1-9])([0-5][05])';
      s = s.replace(new RegExp('\\b(at|around|@) ' + H + '(?=$|[ ,;.])(?! ?(?:k?cal|mg|ml|g|oz|steps))', 'g'), '$1 $2:$3');
      // "Oatmeal 7": breakfast, or a food of your own, at that hour; "tacos 3" stays a count.
      var h1 = /^([a-z][a-z ]*?) ([5-9]|1[0-2])$/.exec(s); if (h1 && !new RegExp('\\b(?:' + MONTHS.join('|') + '|june|july|sept)[a-z]*$').test(h1[1]) && (matchItem(foods, h1[1]) && !/[^s]s$/.test(h1[1]) || /^(?:oatmeal|cereal|yogurt|smoothie)$/.test(h1[1]))) return h1[1] + ' at ' + h1[2];
      var c0 = /^( ?)([a-z][a-z0-9 ]* (?:gummies|pills|capsules|caps|tablets|tabs|softgels)) (?:x ?)?([1-9])( ?)$/.exec(s); if (c0) return c0[1] + c0[3] + ' ' + c0[2] + c0[4];
      var c1 = /^([a-z][a-z ]*[^s]s) (\d{1,2})$/.exec(s.trim() === s ? s : ''); if (c1 && !/ (?:is|was)$/.test(c1[1]) && known(c1[1])) return c1[2] + ' ' + c1[1];
      // "Crab rangoon 4", "garlic bread 2": a count after a name in the singular, for a food the list has by that very name and you don't.
      var c2 = !new RegExp('\\b(?:' + MONTHS.join('|') + '|june|july|sept)[a-z]* \\d+ ?$').test(s) && /^ ?([a-z][a-z ]*[a-rt-z]) ([1-9]|1[0-2]) ?$/.exec(s), own2 = c2 && matchItem(foods, c2[1]), b2 = c2 && !/\b(?:at|for|number|level|grade|type|pain|energy|mood|stress|lunch|dinner|breakfast|snack|is|was)$/.test(c2[1]) && (own2 ? { x: own2 } : FD.find(c2[1]));
      if (c2 && +c2[2] < 5 && matchItem(sups, c2[1]) && !/ and |\b(?:energy|stress|mood|pain|level)(?: is| was)?$/.test(c2[1]) && !/\b[a-z]$|omega$/.test(c2[1])) return c2[2] + ' ' + c2[1];
      if (b2 && b2.near && +c2[2] > 4 && +c2[2] < 12 && b2.x.kcal > 250 && c2[1].indexOf(' ') < 0) return c2[1] + ' at ' + c2[2];
      if (b2 && !b2.near) {
        // Five or more of something big, and a cup of coffee, are an hour: nobody ate nine burritos.
        if (+c2[2] > 4) { if (+c2[2] < 12 && (b2.x.kcal / (+b2.x.qty || 1) > 250 || /\b(?:coffee|tea|steak|salmon|chicken|fish|brisket|turkey|soup|salad|rice|pasta)$/.test(c2[1]))) return c2[1] + ' at ' + c2[2]; if (own2) return s; }
        if (/\bpizza$/.test(c2[1])) return c2[2] + ' slices of ' + c2[1];
        if (own2 || !/^(?:oz|cup|g|tbsp)/.test(b2.x.unit) || /\bcoffee$/.test(c2[1])) return c2[2] + ' ' + c2[1];
        if (b2.x.unit === 'cup') return c2[2] + ' cups of ' + c2[1];
      }
      if (b2 && +c2[2] < 5) return c2[2] + ' ' + c2[1];
      var m = /^([a-z][a-z ]*?)(?: at)? ((?:\d{1,4}(?::\d\d)?(?: ?[ap]m)?(?:,? and |, ?| ))+\d{1,4}(?::\d\d)?(?: ?[ap]m)?)$/.exec(s); if (!m || !known(m[1])) return s;
      var ts = m[2].replace(/ (?=[ap]m)/g, '').split(/,? and |, ?| /), ok = ts.some(function (t) { return t.length > 2; }) && ts.every(function (t) { return /^(?:1[0-2]|0?[1-9])(?::?[0-5]\d)?(?:[ap]m)?$/.test(t); });
      return ok ? ts.map(function (t) { return m[1] + ' at ' + t.replace(/^(\d{1,2})(\d\d)(?=$|[ap]m)/, '$1:$2'); }).join(', ') : s;
    }

    // Whole-sentence things first: weight and how you feel.
    var w = raw.match(/\b(?:weigh|weighed|weight(?: is| was)?)\s*(?:in at\s*)?(\d{2,3}(?:\.\d+)?)(?![\d.]*\d)\s*(lbs?|pounds?|kgs?|kilos?|kilograms?)?/);
    if (w) {
      var wv = +w[1], kg = /^k/.test(w[2] || '') ? wv : /^(lb|pound)/.test(w[2] || '') || units === 'us' ? wv / 2.20462 : wv;
      // Kept as finely as the weight form keeps it: rounded to 0.1 kg, 184.6 lb came back as 184.5.
      if (kg >= 20 && kg <= 400) {
        var bf = /\b(?:body ?fat|bf)(?: (?:is|was|at|of))?:? (\d{1,2}(?:\.\d+)?)|\b(\d{1,2}(?:\.\d+)?) ?(?:%|percent) body ?fat/.exec(raw), fat = bf && +(bf[1] || bf[2]);
        out.push({ type: 'weight', fields: Object.assign({ kg: Math.round(kg * 1000) / 1000 }, fat >= 2 && fat <= 75 ? { fatPct: fat } : {}), label: 'Weight', detail: w[1] + ' ' + (w[2] || (units === 'us' ? 'lb' : 'kg')) + (fat >= 2 && fat <= 75 ? ', body fat ' + fat + '%' : '') });
      }
      else left.push(w[0]);
    } else if (/\bweigh(?:t|ed)?\b/.test(raw) && /\d{4}/.test(raw)) left.push(raw.trim());
    var fm = raw.match(/\b(?:feel|feeling|felt|mood(?: is| was)?)\s+(?:like\s+(?:a\s+)?)?(?:(?:a bit|a little|kind of|kinda|pretty|really|so|very|super)\s+)?(?:(10|\d)(?:\s*(?:\/|out of)\s*(?:5|five|10|ten))?|([a-z]+))/);
    if (fm && /\b(not|n'?t|n’t|never|hardly|dont|didnt|isnt)\s+(?:\w+\s+)?$/.test(raw.slice(0, fm.index)) || fm && /^not?$/.test(fm[2] || '')) { left.push(fm[2] === 'not' || fm[2] === 'no' ? raw.slice(fm.index).split(/[,.;]| and /)[0].trim() : ('not ' + fm[0])); fm = null; }
    if (fm) {
      var sc = fm[1] ? +fm[1] > 5 || /(?:\/|of)\s*(?:10|ten)$/.test(fm[0]) ? Math.max(1, Math.round(fm[1] / 2)) : +fm[1] : FEEL[fm[2]];
      var fb = !fm[1] && STATE.hasOwnProperty(fm[2]) ? STATE[fm[2]] : null;
      if (fb) { var sf = {}; sf[fb[0]] = fb[1]; out.push({ type: 'mood', fields: sf, label: 'Check-in', detail: (fb[0] === 'score' ? 'mood' : fb[0]) + ' ' + fb[1] + ' of 5' }); }
      else if (sc >= 1 && sc <= 5) out.push({ type: 'mood', fields: { score: sc }, label: 'Check-in', detail: 'mood ' + sc + ' of 5' });
      else if (!(SD.read(fm[0], S, units === 'us') || []).length) { left.push(fm[0]); other = true; }
    }

    var div = 1, vagueMeal = '';
    /* "One huel one banana", "eggs bacon toast coffee": things one after another without a pause. They are taken apart only when every
       part is a food, drink or supplement by its whole name, and the words together are not one. */
    function exact(w) {
      var t = toks(w).join(' '); if (!t) return '';
      if (/^(?:coffee|tea|water|diet coke|coke|headache|migraine|(?:red |white )?wine|beer|latte)s?$/.test(w.trim()) || SD.pill(w.trim()) && !FD.find(w)) return 'drink';
      if (sups.some(function (x) { return toks(x.name).join(' ') === t; })) return 'drink';
      if (foods.some(function (x) { return toks(x.name).join(' ') === t || shortWords(x.name).join(' ') === t; })) return 'mine';
      var b = FD.find(w); return b && !b.near && (toks(b.x.name.split(',')[0]).map(stem).join(' ') === toks(w).map(stem).join(' ') || /^(?:fries|burgers?|cheeseburgers?|wings|nuggets|chips|steak|chicken|rice|oj|milk|cookies?|salad|sausages?|hash browns?|(?:[a-z]{3,} ){1,2}(?:sandwich|wrap|burrito|salad|sub|pizza|soup|tacos?))$/.test(w.trim())) ? 'food' : '';
    }
    function apart(p) {
      var lead = /^ ?(?:(?:i |we )?(?:just )?(?:had|ate|have) )?/.exec(p)[0], ws = p.slice(lead.length).trim().split(' ');
      if (ws.length < 2 || ws.length > 10 || !/^[a-z0-9 ]+$/.test(p) || /\b(?:with|of|from|at|for|in|on|to|or|no|not|without|x|last|this|yesterday|today|tonight|sans|min|mins|minutes?|hours?|miles?|cal|calories|kcal|g|oz|mg|ml|took|drank|sharedby|sharedend)\b|\bsans|\d{2}|\bmilk (?:tea|coffee)|\b(?:tea|coffee) milk|\b(?:matcha|chai|tea|milk|espresso|coffee) (?:latte|lemonade|frappe|martini|smoothie|float)/.test(p)) return [p];
      var N = /^(?:an?|one|two|three|four|five|six|half|\d)$/, whole = ws.slice(N.test(ws[0]) ? 1 : 0).join(' ');
      if (exact(whole) || foods.some(function (x) { var n = toks(x.name); return toks(whole).every(function (w) { return n.indexOf(w) >= 0; }); })) return [p];
      // "Bacon cheese burger" is one dish; "turkey sandwich coffee burrito" is three.
      var DISH = /\b(?:sandwich|wrap|salad|bowl|soup|burrito|tacos?|omelet(?:te)?|sub|burger|pasta|quesadilla|melt|casserole|stir ?fry|smoothie|shake|cake|cookies?|ice cream|yogurt|creamer|pizza|plate|bagel|biscuit|muffin|bar|sauce|roll)$/, dish = DISH.test(whole) && !N.test(ws[0]);
      var out1 = [], kinds = [], counted = 0, i = 0;
      while (i < ws.length) {
        var q = N.test(ws[i]) ? 1 : 0, j, k = ''; if (q && ws[i] === 'half' && ws[i + 1] === 'a') q = 2;
        for (j = ws.length; j > i + q; j--) if ((k = exact(ws.slice(i + q, j).join(' ')))) break;
        if (!k) return [p];
        if (q && i) counted++; out1.push(ws.slice(i, j).join(' ')); kinds.push(k); i = j;
      }
      if (dish && !(out1.length > 2 && (kinds.slice(0, -1).some(function (x) { return x !== 'food'; }) || out1.slice(0, -1).some(function (x) { return / /.test(x) && DISH.test(x); })))) return [p];
      return out1.length > 1 && (out1.length > 2 || counted || kinds.indexOf('drink') >= 0 || /(?:sandwich|burger|wrap|sub)$/.test(out1[0])) ? out1 : [p];
    }
    var whole = pieces(raw, keep).reduce(function (l, p) { return l.concat(apart(p)); }, []);
    whole.forEach(function (p0, pi) {
      cur = pi;
      // An evening food makes only its own hour an evening one: "oatmeal at 7:30, wine at 9".
      if (clock && !mm && whole.length > 1) { var k0 = pi; while (k0 > 0 && !seenAt[k0 - 1]) k0--; var own = whole.slice(k0, pi + 1).join(' '); clock.late = LATE.test(own) && !EARLY.test(own); }
      // A weight or a feeling was read from the whole sentence; its own part says when.
      out.forEach(function (x) { if (x.piece === undefined && (x.type === 'weight' && w && p0.indexOf(w[0].trim()) >= 0 || x.type === 'mood' && fm && p0.indexOf(fm[0].trim()) >= 0)) x.piece = pi; });
      var dm = /\bsharedby(\d)\b/.exec(p0), over = /\bsharedend\b/.test(p0); if (dm) div = +dm[1];
      if (dm || over) p0 = p0.replace(/\bshared(?:by\d|end)\b/g, ' ').replace(/\s+/g, ' ').trim();
      try { piece(p0, pi, div); } finally { if (over) div = 1; }
    });
    // "Ate out", "big work lunch", "too much at dinner": a meal, with nothing said about what it was.
    if (vagueMeal !== '' && !unknown.length && !out.some(function (x) { return x.type === 'food'; })) {
      var gm = /^(?:large|big|huge|heavy)\b|too much/.test(vagueMeal) ? 'large ' : /^(?:small|light|quick|little)\b/.test(vagueMeal) ? 'small ' : '';
      cur = 0; food({ x: FD.find('restaurant meal').x, near: true }, FD.amount(gm + 'meal'), 0, 1, vagueMeal.replace(/^(?:a |the |large |big |huge |heavy |small |light |quick |little )+/, '') || 'meal');
      left = left.filter(function (l) { return !/\bno (?:idea|clue)\b|not sure|dont know/.test(l); });
      // "Ate out around 1200 calories": the number said is the number.
      var gk = /\b(\d{2,4}) ?(?:k?cals?|calories|kcals?)\b/.exec(raw), gx = out[out.length - 1]; if (gk && gx && gx.type === 'food') { ['protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'].forEach(function (k) { delete gx.fields[k]; }); gx.fields.kcal = +gk[1]; delete gx.fields.db; delete gx.est; gx.detail = gk[1].replace(/(\d)(\d{3})$/, '$1,$2') + ' kcal'; }
    }
    /* "Big Mac 560", "500 calorie burrito", "300 calories": the number is the calories, whatever the list says. And "burger no bun"
       is the burger less its bun. Both are taken off the words, then put on the food the rest of them named. */
    function piece(p0, pi, div) {
      var ds = /^(.{3,50}) (?:for|as) (?:my |a |an )?(?:little )?(?:dessert|(?:evening |late night |midnight |afternoon |morning )?snack|treat)$/.exec(p0.trim()), dr9 = ds && !opts.inner && parse(ds[1], S, Object.assign({}, opts, { inner: true })); if (dr9 && dr9.items.length && !dr9.unknown.length && !dr9.left.length) p0 = ds[1]; // "a cookie for dessert" is a cookie
      // "Yoga after lunch", "30 pushups before bed": the meal only says when, and is never a plate of food.
      var mb = !opts.inner && /^(.{3,60}?) (after|before|at|during) (?:my |the |a )?(breakfast|brunch|lunch|dinner|supper|bed|bedtime|work|school|movies?|game|show|concert|party|meeting|church|class|practice|gym|flight)$/.exec(p0.trim()), mr = mb && parse(mb[1], S, Object.assign({}, opts, { inner: true }));
      if (mr && !mr.items.length && mr.unknown.length === 1 && !/^(?:snack|dessert|food|treat|something|drinks?)s?$/.test(mr.unknown[0].phrase)) { unknown.push({ phrase: mr.unknown[0].phrase, qty: null }); return; }
      if (mr && !mr.items.length && !mr.unknown.length && mr.left.length && !/\d/.test(mb[1]) && /^(?:after|before)$/.test(mb[2])) { left.push(p0); other = true; return; }
      if (mr && mr.items.length && !mr.unknown.length && !mr.left.length && mr.items.every(function (x) { return /^(?:cardio|strength|workout|metric|dailyTag|bp|weight|measure|mood|symptom)$/.test(x.type) || (mb[2] !== 'at' || !MEALS[mb[3]]) && /^(?:food|water|caffeine|alcohol|supplement)$/.test(x.type); })) {
        p0 = mb[1]; var mk = MEALS[mb[3]] || mb[3];
        if (clock && !seenAt[pi] && usual[mk]) { var mt9 = new Date(LS.stampFor(S, clock.day, usual[mk]) + ':00Z'); mt9.setUTCMinutes(mt9.getUTCMinutes() + { after: 45, before: -45, at: 0, during: 0 }[mb[2]]); mt9 = mt9.toISOString().slice(0, 16); if (mt9 <= clock.now) seenAt[pi] = relAt[pi] = { at: mt9, about: true }; }
      }
      var mp = /\b(breakfast|brunch|lunch|dinner|supper)\b/.exec(p0); if (mp) mealAt[pi] = MEALS[mp[1]];
      if (other1(p0, pi)) return;
      // "Walked 20 min this morning and 15 min after lunch": the second length is the same exercise again. A length alone is never food.
      var ln = /^(?:(?:and |then |for |another |about )*)(\d+(?:\.\d+)?|half an?|an?) ?(minutes?|mins?|hours?|hrs?)(?: more)?(?: (?:(before|after) (breakfast|lunch|dinner)|(?:in the |this )?(morning|afternoon|evening)|(tonight)|at .+))?$/.exec(figures(p0).trim());
      if (ln) {
        var was = out.filter(function (x) { return x.fields && x.fields.min > 0 && /^(?:cardio|workout)$/.test(x.type); }).pop(), lm = Math.round((/^half/.test(ln[1]) ? .5 : /^an?$/.test(ln[1]) ? 1 : +ln[1]) * (/^h/.test(ln[2]) ? 60 : 1));
        if (!was || !(lm >= 1 && lm <= 900)) { left.push(p0); other = true; return; }
        var lf = { min: lm }; if (was.type === 'cardio') lf.activity = was.fields.activity; else lf.name = was.fields.name;
        if (clock && ln[3]) {
          var lt = LS.stampFor(S, clock.day, usual[ln[4]]), ld = new Date(lt + ':00Z'); ld.setUTCMinutes(ld.getUTCMinutes() + (ln[3] === 'after' ? 45 : -45)); lt = ld.toISOString().slice(0, 16);
          if (lt <= clock.now) seenAt[pi] = { at: lt, about: true };
        } else if (clock) { var lw = when(p0, S, clock); if (lw.at) seenAt[pi] = { at: lw.at, about: lw.about, bare: lw.bare, part: lw.part, open: lw.open }; }
        put({ type: was.type, fields: lf, label: was.label, detail: was.type === 'cardio' ? lf.activity + ', ' + lm + ' min' : lm + ' min' });
        return;
      }
      var off = [], n0 = out.length, u0 = unknown.length, kc = null, bareNo = false, each = 1, whole = raw.trim() === p0, m;
      // "Steak no sides", "latte without cinnamon": left off, whatever it is, when a food comes first.
      if ((m = /^(.*?[a-z]{3}.*?) (?:no|without|minus|hold the) ([a-z]+(?: [a-z]+)?)$/.exec(p0)) && !/^(?:sugar|added|fat|salt|pulp|cal|calorie|calories|carb|ice|alcohol|caffeine|idea|clue|thanks|problem|reason|one|more|beers?|drinks?|wine|dinner|lunch|breakfast|food|snacks?)\b/.test(m[2]) && !NOT.test(m[1]) && known(FD.amount(tidy(m[1].replace(/\bsans[a-z]+\b/g, ' '))).rest)) { p0 = m[1]; off.push(m[2]); }
      p0 = p0.replace(/\bsans([a-z]+)\b/g, function (x, w) { off.push(w); return ' '; }).replace(/\s+/g, ' ').trim();
      if (!/\b(?:burn(?:ed|t)?|workout|zero|run|ran|walk(?:ed)?|treadmill|bike|biked)\b/.test(p0)) {
        if ((m = /\b(?:about |around |roughly |like |maybe )?(\d{2,4}) ?-?(?:k?cals?|(?:kilo)?calories?)\b(?: of| worth of)?/.exec(p0))) {
          kc = +m[1];
          // "3 cookies 150 calories each", "2 100 calorie packs": that many for one.
          var ea = /\b(?:each|apiece|a piece|per (?:one|piece|slice|serving|can|bottle))\b/.exec(p0), nb = FD.amount(tidy(p0.slice(0, m.index).replace(/^(?:i |we )?(?:had|ate) /, '') + ' x')), nq = ea ? FD.amount(tidy(p0.replace(m[0], ' ').replace(ea[0], ' ').replace(/\s+/g, ' ').trim())).q : nb.rest === 'x' && !nb.unit && /-?calorie|k?cal\b/.test(m[0]) ? nb.q : null;
          if (nq > 0 && nq !== 1 && nq <= 40) { each = nq; kc = Math.round(kc * nq); }
          if (ea) { p0 = p0.replace(ea[0], ' ').replace(/\s+/g, ' ').trim(); m = [m[0].trim()]; }
        }
        else if ((m = /^(?=.*[a-z]{3}).*?[a-z)]( (\d{3,4}))$/.exec(p0)) && +m[2] >= 100 && +m[2] <= 3000 && +m[2] % 5 === 0 && !/\b(?:water|steps|bp|pressure|at|x|by|number|no|caffeine|weigh\w*)$/.test(p0.slice(0, -m[1].length)) && !CAFF.some(function (c) { return c[0].test(p0) && /\bmg\b/.test(p0); })) {
          /* A bare number after a food. It is the calories when they could be that food's; a clock time when they couldn't ("huel 930",
             "huel 1130") and the number is one; and nothing at all after words that aren't food ("vitamin d 2000", "bench 225"). */
          var w0 = p0.slice(0, -m[1].length), n9 = +m[2], cl = /^(1[0-2]|[1-9])([0-5]\d)$/.exec(m[2]), am9 = FD.amount(tidy(w0)), it9 = matchItem(foods, am9.rest), mealw = /^(?:(?:i |we )?(?:had |ate )?(?:a |my )?)?(?:food|something|snack|meal|breakfast|brunch|lunch|dinner|supper)$/.test(w0.trim());
          var b9 = it9 ? { x: it9 } : FD.find(am9.rest), sh9 = b9 && FD.share(b9.x, Object.assign({}, am9, { k: am9.k * (am9.q === null && b9.q || 1) }), am9.rest), k9 = sh9 && b9.x.kcal > 0 ? b9.x.kcal * sh9.f : 0,
            pk = out.reduce(function (a, o) { return a + (o.type === 'food' && !o.typed && o.fields.kcal || 0); }, 0), hi9 = it9 ? 1.6 : 2.5; // your own food's calories are known; a listed one's vary
          bareNo = !mealw && (NOTFOOD.test(w0) && !it9 || /\bcaffeine\b/.test(w0) || !b9 && !shopOf(tidy(w0)));
          if (whole && !mealw && cl && clock && k9 >= 40 && (n9 > k9 * 1.6 || n9 < k9 * .5)) either = [w0 + ' ' + n9 + ' calories', w0 + ' at ' + cl[1] + ':' + cl[2]];
          if (bareNo) { m = null; if (!NOTFOOD.test(w0) && !/\bcaffeine\b|\b(?:slept|sleep|min|page|room)\b/.test(w0)) p0 = w0; }
          else if (!mealw && cl && clock && k9 >= 40 && (n9 > (k9 + pk) * hi9 || n9 < k9 * .5)) { p0 = w0 + ' at ' + cl[1] + ':' + cl[2]; m = null; if (either) either.pop(); }
          else { kc = n9; m = [m[1]]; if (either) either.shift(); }
        }
        if (kc !== null) p0 = (kc && p0.slice(0, p0.lastIndexOf(m[0])) + ' ' + p0.slice(p0.lastIndexOf(m[0]) + m[0].length)).replace(/\s+/g, ' ').replace(/^ ?(?:a|an|the|had|ate|i had|i ate) $/, '').trim();
      }
      if (kc !== null && p0 && clock) { var wk = when(p0, S, clock); if (wk.at && /^(?:(?:i |we )?(?:had |ate )?(?:a |my )?)?(?:food|something|snack|meal|breakfast|brunch|lunch|dinner|supper)$/.test(wk.rest.trim())) { seenAt[pi] = { at: wk.at, about: wk.about, bare: wk.bare, part: wk.part, open: wk.open }; p0 = wk.rest.trim().replace(/^.* /, ''); } }
      if (kc !== null && (!p0 || /^(?:(?:i |we )?(?:had|ate)|a|an|of|food|something|snack|meal|for|(?:for )?(?:breakfast|lunch|dinner))$/.test(p0))) {
        var nm = mm ? cap1(mm[1]) : 'Food'; put({ type: 'food', fields: { name: nm, meal: meal, qty: 1, unit: 'serving', kcal: kc }, label: nm, detail: foodLine({ qty: 1, unit: 'serving', kcal: kc }) }); return;
      }
      if (kc !== null && !p0) return;
      piece1(p0, pi, div);
      if (!off.length && kc === null) return;
      var x = out.slice(n0).filter(function (o) { return o.type === 'food'; })[0], left1 = kc !== null && !x && unknown.length === u0 + 1 && unknown.pop();
      if (left1) { x = { type: 'food', fields: { name: cap1(left1.phrase), meal: meal, qty: left1.qty || 1, unit: 'serving' }, label: cap1(left1.phrase) }; put(x); }
      if (!x) return;
      var f = x.fields;
      off.forEach(function (w) {
        var o = OFF[w === 'buns' ? 'bun' : w], h = Math.min(f.qty > 0 && !/^(?:g|oz|cup|bowl|plate)$/.test(f.unit) ? f.qty : 1, 4);
        f.name = f.name.replace(new RegExp(' with ' + w + '$'), '') + ', no ' + (w === 'sourcream' ? 'sour cream' : w); x.label = f.name;
        if (o && f.kcal > 0 && x.src && (o[4].test(x.src.name) || o[4].test(f.name.replace(/, no .*$/, '')))) {
          var was = f.kcal; f.kcal = Math.max(Math.round((was - o[0] * h) / 10) * 10, Math.round(was * .4));
          var sh = (was - f.kcal) / (o[0] * h); ['protein', 'carbs', 'fat'].forEach(function (k, i) { if (f[k] !== undefined) f[k] = Math.max(0, Math.round((f[k] - o[i + 1] * h * sh) * 10) / 10); });
        }
        f.db = 'Lumen estimate'; x.est = true;
      });
      // "Burger and fries 1100 calories": closer to the two together than to the fries alone, so it is shared out.
      var with1 = kc !== null && each === 1 && f.kcal > 0 && !/[,;]/.test(raw) ? out.slice(0, n0).filter(function (o) { return o.type === 'food' && o.fields.kcal > 0 && !o.typed; }) : [];
      if (with1.length && with1.length === out.slice(0, n0).filter(function (o) { return o.type === 'food'; }).length) {
        var all1 = with1.reduce(function (a, o) { return a + o.fields.kcal; }, f.kcal), off1 = function (a) { return Math.abs(Math.log(kc / a)); };
        if (off1(all1) < off1(f.kcal)) {
          var left2 = kc; with1.forEach(function (o) { var k = Math.round(o.fields.kcal * kc / all1 / 10) * 10; timed(o.fields, k); left2 -= k; o.est = true; o.fields.db = 'Lumen estimate'; o.detail = foodLine(o.fields, true) + (o.more || ''); });
          timed(f, left2); x.est = true; f.db = 'Lumen estimate'; x.detail = foodLine(f, true) + (x.more || ''); return;
        }
      }
      if (kc !== null) {
        x.typed = true;
        var r = f.kcal > 0 ? kc / f.kcal : 0;
        ['protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'].forEach(function (k) { if (f[k] !== undefined) { if (r) f[k] = Math.round(f[k] * r * 10) / 10; else delete f[k]; } });
        // A saved food that only shares a word, at very different calories, is another food: "burrito 900" is a burrito.
        if (x.itemId && r && (r > 1.25 || r < .75)) { var st = tidy(p0).replace(/^(?:(?:i |we )?(?:had|ate) )?(?:a |an |the |my |some |\d+ )?/, ''), it = foods.filter(function (o) { return o.id === x.itemId; })[0]; if (/^[a-z][a-z ]{2,}$/.test(st) && it && !drinkOf(it.name) && toks(it.name).join(' ') !== toks(st).join(' ')) { f.name = x.label = cap1(st); delete x.itemId; delete f.barcode; ['protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'].forEach(function (k) { delete f[k]; }); f.unit = 'serving'; } }
        f.kcal = kc; delete f.db; delete x.est; delete x.like;
      }
      x.detail = foodLine(f, x.est) + (x.more || '');
    }
    // The same food at another number of calories, the rest in step.
    function timed(f, k) { var r = k / f.kcal; ['protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'].forEach(function (n) { if (f[n] !== undefined) f[n] = Math.round(f[n] * r * 10) / 10; }); f.kcal = k; }
    function cap1(w) { return w.charAt(0).toUpperCase() + w.slice(1); }
    // Anything that isn't food: a health number, a size, a symptom, teeth, lifts. True when it was one of those.
    function other1(p0, pi) {
      var said = p0.trim(), wh = clock ? when(said, S, clock) : { rest: said }, list = opts.doses && (SD.doses(said) || SD.doses(wh.rest)), got = list && opts.doses(list);
      if (!got || !got.length) {
        if (matchItem(foods, wh.rest) && toks(matchItem(foods, wh.rest).name).join(' ') === toks(wh.rest).join(' ')) return false; // a food you saved by that name
        got = SD.read(wh.rest, S, units === 'us');
        // One of your tags, unless the words already say something fuller: "sauna" is the tag, "sauna 20 min" the minutes.
        var tag = (!got || !got.length || got[0].needs) && SD.tag(wh.rest, opts.tags);
        if (tag) got = tag;
        // "Super tired today", "stressed": a feeling without "feeling".
        var fe = (!got || !got.length) && /^(?:(?:i |im |i am |ive |been |was |so |super |really |very |pretty |kind of |a bit |extra )*)([a-z]+)(?: (?:today|all day|tonight|this morning))?$/.exec(wh.rest.trim());
        if (fe && STATE.hasOwnProperty(fe[1]) && !/^(?:down|content|calm|wired|tense)$/.test(fe[1])) { var fs1 = {}; fs1[STATE[fe[1]][0]] = STATE[fe[1]][1]; got = [{ type: 'mood', fields: fs1, label: 'Check-in', detail: (STATE[fe[1]][0] === 'score' ? 'mood' : STATE[fe[1]][0]) + ' ' + STATE[fe[1]][1] + ' of 5' }]; }
      }
      if (!got && list) { left.push(said); other = taken = true; return true; } // every dose of that list is taken
      if (!got) return false;
      if (wh.at) seenAt[pi] = { at: wh.at, about: wh.about, bare: wh.bare, part: wh.part, open: wh.open };
      if (!got.length) { left.push(said); other = true; return true; }
      got.forEach(function (x) {
        var wt = x.type === 'weight' && out.filter(function (o) { return o.type === 'weight'; })[0];
        if (wt) { Object.keys(x.fields).forEach(function (k) { if (wt.fields[k] === undefined) { wt.fields[k] = x.fields[k]; wt.detail += ', ' + x.label.toLowerCase() + ' ' + x.detail; } }); return; }
        var was = x.type === 'oral' && out.filter(function (o) { return o.type === 'oral'; })[0], mood = x.type === 'mood' && out.filter(function (o) { return o.type === 'mood'; }).pop();
        if (was) { x.fields.steps.forEach(function (s) { if (was.fields.steps.indexOf(s) < 0) was.fields.steps.push(s); }); was.detail += ', ' + x.detail; }
        // Calm at nine and stressed at three are two check-ins.
        else if (mood && !(seenAt[pi] && seenAt[mood.piece] && seenAt[pi].at !== seenAt[mood.piece].at)) { Object.keys(x.fields).forEach(function (k) { if (mood.fields[k] === undefined) { mood.fields[k] = x.fields[k]; mood.detail += ', ' + x.detail; } }); }
        else put(x);
      });
      return true;
    }
    function piece1(p0, pi, div) {
      if (clock) { var wh = when(p0, S, clock); p0 = wh.rest; seenAt[pi] = wh.at ? { at: wh.at, about: wh.about, bare: wh.bare, part: wh.part, open: wh.open } : relAt[pi] || null; }
      var p = tidy(p0);
      if (PLACE.test(p)) { left.push(p); other = true; return; }
      if (/^(?:i |we )?(?:went |ate |eating |dined )?out(?: to eat| for (?:food|a meal))?$/.test(p) && /\b(?:ate|eating|dined|dinner|lunch|breakfast|brunch|to eat|food)\b/.test(raw)) { vagueMeal = vagueMeal || (mm ? mm[1] : 'meal') + ' out'; return; }
      if (/^(?:(?:i |we )?(?:ate |had )?(?:way )?too much(?: food)?|no idea(?: how much| what)?)$/.test(p)) { vagueMeal = vagueMeal || (/no idea/.test(p) ? 'meal out' : 'too much ' + (mm ? mm[1] : 'food')); return; }
      if (/^(?:a |the )?(?:(?:big|huge|large|heavy|small|light|quick|nice|little|long|early|late) )*(?:(?:work|catered|catering|hotel|birthday|holiday|office|church|school|diner|cafeteria|conference|business|team|family|restaurant|fancy) )*(?:breakfast|brunch|lunch|dinner|supper|meal|food|potluck|cookout|banquet)(?: out)?$/.test(p) && !/^(?:(?:for|a|my|big|late|early|quick)\s+)*(?:breakfast|brunch|lunch|dinner|supper|snack|food)$/.test(p) || /^big (?:breakfast|brunch|lunch|dinner)$/.test(p)) { vagueMeal = p; return; }
      // "Leftovers", "same as last night": what was logged then, dinner unless another meal is said.
      var part = 1; if (/\bleftovers?$/.test(p)) p = p.replace(/^(half|a third|a quarter|0\.5|1\/2)(?: of)? (?=(?:the |my )?leftovers?$)/, function (m, a) { part = /third/.test(a) ? 1 / 3 : /quarter/.test(a) ? .25 : .5; return ''; });
      var ag = /^(?:the |my |some |more )*(leftovers?|same(?: thing| meal)?(?: again)?(?= (?:as|from|breakfast|lunch|dinner|again)\b|$))(?: (?:from|as|of))?(?: (?:the |my )?(breakfast|lunch|dinner)s?)?(?: (?:as|from))?(?: again)?$/.exec(p);
      if (ag && clock) {
        var from = seenAt[pi] && seenAt[pi].at < clock.day ? LS.dayOf(S, seenAt[pi].at) : shiftDay(clock.day, -1), was = ag[2] || /^left/.test(ag[1]) && 'dinner' || seenAt[pi] && seenAt[pi].part === 'night' && 'dinner' || mm && meal || 'dinner';
        var ate = (S.log || []).filter(function (e) { return e.type === 'food' && !e.del && e.day === from && e.meal === was && !e.slot && !(/^left/.test(ag[1]) && (e.drinks > 0 || BOOZE.test(e.name.toLowerCase()) && !DRY.test(e.name.toLowerCase()) && !EATEN.test(e.name.toLowerCase()) || /^(?:can|bottle|glass|cup|tall|grande)/.test(e.unit || '') && CAFF.some(function (c) { return c[0].test(e.name.toLowerCase()); }))); });
        // Nothing under that meal's name: what was eaten around that time of day.
        if (!ate.length && ag[2]) ate = (S.log || []).filter(function (e) { var h = +String(e.at).slice(11, 13), w = { breakfast: [4, 11], lunch: [11, 15], dinner: [16, 23] }[was]; return e.type === 'food' && !e.del && e.day === from && w && h >= w[0] && h < w[1]; });
        seenAt[pi] = null;
        ate.forEach(function (e) {
          var f = { name: e.name, meal: meal, qty: e.qty, unit: e.unit }; ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium', 'caffeine', 'drinks', 'db'].forEach(function (k) { if (e[k] !== undefined) f[k] = e[k]; });
          if (part < 1) { if (f.qty > 0) f.qty = Math.round(f.qty * part * 100) / 100; ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium'].forEach(function (k) { if (f[k] !== undefined) f[k] = Math.round(f[k] * part); }); }
          var own = clock.day + String(e.at).slice(10, 16); // two Huels at 7 and 9 keep their own times
          put({ type: 'food', own: ate.length > 1 && /^same/.test(ag[1]) && own <= opts.now ? own : '', fields: f, label: e.name, detail: f.unit && f.qty ? foodLine(f, e.db === 'Lumen estimate') : f.kcal !== undefined ? f.kcal + ' kcal' : 'name only', est: e.db === 'Lumen estimate' || undefined });
        });
        if (!ate.length) unknown.push({ phrase: /^same/.test(ag[1]) ? p : 'leftovers', qty: null, pi: pi });
        return;
      }
      if (/^(?:i |we )?(?:went )?(?:out|home|over|there|out to eat|to eat|ate out|back)$/.test(p)) return;
      if (!p || /^(?:(?:i|im|my|not|am|do|dont|didnt)\s+)*(weigh|weighed|weight|feel|feeling|felt|mood)\b/.test(p) || /^(i'?m|im|i am|it was|that'?s|that is|thats|nothing|no)\b/.test(p) && !/\bno (alcohol|drinks?|booze)\b/.test(p)) { if (/^no\b|^nothing (?:for|to)\b/.test(p0) || /^no\b/.test(p)) left.push(p); return; }
      if (/^(?:(?:for|a|my|big|late|early|quick)\s+)*(breakfast|brunch|lunch|dinner|supper|snack)$/.test(p)) return;
      var bp1 = BP.item(p); if (bp1) { put(bp1); return; }
      if (/^(bp|blood pressure)\b|\b\d{2,3}\s*(\/|over)\s*\d{2,3}\b/.test(p)) { left.push(p); return; } // numbers that can't be a reading, and never a food
      if (/\b(didnt|did not|havent|have not) (drink|drank|drunk)( any)?( alcohol| at all)?$/.test(p) || /^(alcohol|booze) (none|zero|0|no)( today)?$/.test(p)) p = 'no alcohol';
      if (NOT.test(p) && !/\bno (alcohol|drinks?|booze)\b/.test(p) && !/\b(no|zero|without) (sugar|added|fat|salt|pulp|bun|cal|calorie|carb|ice)\b/.test(p)) { left.push(p); return; }
      var lq = leadQty(p), q = lq.q, rest = lq.rest, eaten = EATEN.test(p);

      // Water
      p = p.replace(/^(waters?) (\d+)$/, '$2 $1'); if (/^\d/.test(p) && q === null) { lq = leadQty(p); q = lq.q; rest = lq.rest; }
      if (/\bwaters?\b/.test(p) && !/\b(sparkling|coconut|vitamin|tonic|chestnuts?|crackers?|ice|ranch)\b/.test(p)) {
        var um = p.match(/(\d+\/\d+|\d+(?:\.\d+)?|half(?: an?)?)?\s*\b(ml|milliliters?|millilitres?|l|liters?|litres?|oz|ounces?|cups?|glass(?:es)?|bottles?|cans?|mugs?|jugs?|pints?|quarts?|gallons?)\b/) ||
            p.match(/(\d+(?:\.\d+)?)\s*(ml|l|oz)\b/),
          unit = um ? unitName(um[2]) : null,
          wq = um && um[1] ? num(um[1].replace(/^(half).*/, '$1')) : q;
        var ml = waterMl(wq, unit, units), z = sized(p), many = z && leadQty(z.rest).q; // "two 16 oz waters"
        if (many) ml = Math.round(z.ml * many);
        // No amount said: the glass or bottle this person usually logs.
        else if (!um && (q === null || q <= 4)) ml = Math.round((opts.water > 0 ? opts.water : waterMl(null, null, units)) * (q || 1));
        else if (um && unit === 'glass' && /\b(?:big|large|tall|huge) glass/.test(p)) ml = Math.round((wq || 1) * 473);
        if (!(ml >= 1 && ml <= 10000)) { left.push(p); return; }
        put({ type: 'water', fields: { ml: ml }, label: 'Water', detail: (units === 'us' ? Math.round(ml / 29.57) + ' oz' : ml + ' ml') });
        return;
      }
      // Alcohol
      if (/\bno (alcohol|drinks?|booze)\b/.test(p)) { put({ type: 'alcohol', fields: { drinks: 0 }, label: 'Alcohol', detail: 'none today' }); return; }
      if (BOOZE.test(rest) && !DRY.test(rest) && !eaten && !/\b(?:huel|protein|sports?|energy|electrolyte|yogurt|soft|hot|warm|kids?|herbal|hydration|recovery|vitamin|health|diet|sugary|iced|sweet|vegetable|greens?|detox|sleep|nootropic|meal) drinks?\b/.test(rest)) {
        var bz = sized(p), bl = bz ? leadQty(bz.rest) : lq, full = /\bbottles? of (\w+ )*wine\b/.test(rest), // a bottle of wine is about 5 standard drinks
          bn = bl.rest.replace(/\b(glass|glasses|pint|pints|bottle|bottles|can|cans|pack|of)\b/g, '').replace(/\b(?:oz|ounces?|fl|shots?)(?= +[a-z])/g, '').replace(/\s+/g, ' ').trim(), dr = Math.round((bl.q || 1) * (full ? 5 : 1) * 100) / 100;
        if (dr > 50) { left.push(p); return; }
        // Its calories count too: a drink is a food entry with the number of drinks in it, and the alcohol entry follows it.
        // One you saved yourself keeps your numbers; one Lumen saved from an estimate is read afresh, so the second beer counts like the first.
        var bf = FD.find(DRINK.filter(function (o) { return o[0].test(rest); })[0][1]), mine = matchItem(foods, bl.rest);
        if (mine && mine.kcal > 0 && !/^Lumen/.test(mine.db || '') && mine.qty > 0) { bf = { x: Object.assign({}, mine, { drinks: mine.drinks || (bf.x.drinks || 1) * (/oz|ml/i.test(mine.unit || '') ? 1 : mine.qty) }) }; }
        if (bf) {
          var ba = FD.amount(p); if (ba.q === null && !ba.unit) ba.q = 1; ba.few = false;
          if (bz) ba = { q: Math.round(bz.ml / 29.57 * (bl.q || 1) * 10) / 10, unit: 'floz', size: null, k: 1, rest: bn };
          else if (full) ba = { q: bl.q || 1, unit: 'bottle', size: null, k: 1, rest: bn };
          bn = bn.replace(/^(?:(?:a|few|couple|some|the|my|more|another|last) )+/, '');
          var bs = FD.share(bf.x, ba, ba.rest);
          if (bs && bs.f > 0 && bs.f <= 60) {
            if (div > 1) { bs.f /= div; bs.qty = Math.round(bs.qty / div * 100) / 100; }
            drink(bf.x, bs, cap1(/^ipas?$/.test(bn) ? 'IPA' : bn && !/^(?:beers?|drinks?|wines?)$/.test(bn) ? bn : full && /^wines?$/.test(bn) ? 'wine' : bf.x.name.replace(/, any alcohol$/, '')), pi, /^drink/.test(bs.unit) ? '' : ' · ' + (Math.round((bf.x.drinks || 1) * bs.f * 10) / 10) + (Math.round(bs.f * 10) === 10 ? ' drink' : ' drinks')); return;
          }
        }
        put({ type: 'alcohol', fields: { drinks: dr, name: bn }, label: 'Alcohol', detail: full ? 'about ' + dr + ' drinks, ' + rest : dr + ' ' + bn });
        return;
      }
      // Caffeine
      var cm = p.match(/(\d+)\s*mg\b(?:\s+(?:of\s+)?caffeine)?/);
      if (!cm) cm = p.match(/^caffeine (?:pills?|tablets?|gum) (\d{2,3})$/);
      if (!cm && /\bcaffeine\b/.test(p)) cm = p.match(/^(\d{2,3}) caffeine\b|^caffeine (\d{2,3})$/);
      for (var i = 0; i < CAFF.length; i++) if (CAFF[i][0].test(rest) && (cm || !NOCAF.test(rest) && !eaten) || cm && /caffeine/.test(p)) {
        var nm = cm && /caffeine/.test(p) && !CAFF[i][0].test(rest) ? 'Caffeine' : CAFF[i][1], cz = sized(p), cq = (cz ? leadQty(cz.rest).q : q) || 1,
          mg = cm ? +(cm[1] || cm[2]) : Math.round(cq * CAFF[i][2] * (cz && CAFF[i][3] ? cz.ml / 29.57 / CAFF[i][3] : /^(?:Coffee|Tea|Green tea|White tea|Oolong tea|Half-caf coffee|Mushroom coffee)$/.test(CAFF[i][1]) && CUPS[(/\b(small|medium|tall|large|big|grande|venti|xl)\b/.exec(p) || [])[1]] || (/^cold brew$/i.test(CAFF[i][1]) ? /\b(?:small|tall)\b/.test(p) ? .75 : /\b(?:large|big|venti|xl)\b/.test(p) ? 1.5 : 1 : 1)));
        var sf = matchItem(foods, rest);
        if (sf && toks(sf.name).join(' ') === toks(rest).join(' ')) break; // a coffee you saved as a food logs as that food
        if (!(mg >= 1 && mg <= 2000)) { left.push(p); return; }
        // A drink with calories is logged as the drink; its caffeine follows it.
        var cs = !cm && !/\b(?:diet|zero|sugar ?free|unsweet\w*|black|skinny)\b/.test(rest) && SWEET.filter(function (o) { return o[0].test(rest); })[0], cx = cs && FD.find(cs[1]);
        if (cx) {
          var ca = FD.amount(p); if (cz) ca = { q: Math.round(cz.ml / 29.57 * cq * 10) / 10, unit: 'floz', size: null, k: 1, rest: rest };
          var ch = FD.share(cx.x, ca, ca.rest);
          if (ch && ch.f > 0 && ch.f <= 60) {
            if (div > 1) { ch.f /= div; ch.qty = Math.round(ch.qty / div * 100) / 100; }
            var cg = cx.x.caffeine || (FD.cafGuess(cx.x.name) || {}).mg || (/^Sweet tea/.test(cx.x.name) ? CAFF[i][2] : 0);
            if (/\bdecaf/.test(p)) cg = 10; else if (/\bcaffeine[- ]free\b/.test(p)) cg = 0; else if (/\bchai\b/.test(p)) cg = /\bdirty\b/.test(p) ? 158 : 95; else if (/\btea latte|\blondon fog/.test(p) && !/\b(?:green|matcha)\b/.test(p)) cg = 47;
            if (/\bmountain dew\b/.test(p) && cg) cg = 54; // the same can as a cola, and more in it
            if (/\bmatcha\b|\bgreen tea\b/.test(p) && cg) cg = 70 * (ca.q && ca.unit !== 'floz' ? ca.q : 1) / ch.f; // green tea, whatever the size of the cup, not two shots of espresso
            drink(Object.assign({}, cx.x, { caffeine: cg || undefined }), ch, cap1((cz ? leadQty(cz.rest).rest : ca.rest).replace(/^(?:a|an|some|of|oz) /, '')), pi, cg ? ' · ' + Math.round(cg * ch.f) + ' mg caffeine' : ''); return;
          }
        }
        put({ type: 'caffeine', fields: { mg: mg, name: nm }, label: 'Caffeine', detail: mg + ' mg, ' + nm.toLowerCase() + (cm ? '' : ' (typical)'), guess: !cm });
        return;
      }
      // Cardio
      for (var j = 0; j < CARDIO.length; j++) if (CARDIO[j][0].test(p) && /\b(\d|minute|min|hour|hr|mile|km|kilomet)/.test(p) || CARDIO[j][0].test(p) && /^(?:i )?(?:walked|jogged|biked|hiked|swam|rowed|rucked)\b/.test(p0.trim()) || CARDIO[j][0].test(p) && /^(went |a )?(for )?(a )?(run|walk|jog|bike ride|swim|hike)\b/.test(p0.replace(/^(i |i've |i )?(went|did|had)\s+/, '')) || CARDIO[j][0].test(p) && /^(?:i )?(?:(?:went|did|rode|used|had|took) )?(?:(?:for|on) )?(?:(?:a|an|the|my|some) )?(?:ran|run|running|jog|jogging|walk|bike|bike ride|cycling|spin|spin class|swim|hike|row|rowing|rower|elliptical|treadmill|stairs|stair ?master|stair climber)$/.test(p0.trim())) {
        var min = anyNum(p, /(\d+(?:\.\d+)?|[a-z]+)\s*(?:-\s*)?(?:minutes?|mins?)\b/), hrs = anyNum(p, /(\d+(?:\.\d+)?|[a-z]+|half an?)\s*(?:hours?|hrs?)\b/);
        if (/half an hour/.test(p)) hrs = 0.5;
        var mi = anyNum(p, /(\d+(?:\.\d+)?|[a-z]+)\s*(?:miles?|mi)\b/), km = anyNum(p, /(\d+(?:\.\d+)?|\b[a-z]+(?=\s))\s*(?:km|kilomet(?:er|re)s?|k)\b(?! steps)/);
        var f = { activity: CARDIO[j][1] }, mins = (min || 0) + (hrs || 0) * 60;
        // "Walk 30", "elliptical 25": a number alone is the minutes; a small one could be miles.
        var lone = !mins && !mi && !km && /^(?:a |the )?[a-z]+(?: [a-z]+)? (\d{2,3})$/.exec(p); if (lone && +lone[1] >= 10 && +lone[1] <= 300) mins = +lone[1];
        if (mins) f.min = Math.round(mins);
        if (mi) f.km = Math.round(mi * 1.609 * 100) / 100; else if (km) f.km = km;
        put({ type: 'cardio', fields: f, label: 'Cardio', detail: CARDIO[j][1] + (f.min ? ', ' + f.min + ' min' : '') + (mi ? ', ' + mi + ' mi' : km ? ', ' + km + ' km' : ''), needs: f.min ? null : 'min' });
        return;
      }
      // Supplements you saved
      // "Magnesium 400mg", "vitamin d 5000": the amount is no part of the name, unless the name has it.
      var dx = /\bdosex([\d.]+) /.exec(rest), spn = (dx ? rest.replace(dx[0], '') : rest).replace(/\b(pills?|capsules?|tablets?|gummies|gummy|softgels?)\b/g, ''), spb = spn.replace(/\b\d[\d.]*\s*(?:mg|mcg|g|iu|ml)\b|\s\d{2,5}$/g, ' ').trim(), sp = matchItem(sups, spn) || spb && spb !== spn.trim() && !matchItem(foods, rest) && matchItem(sups, spb) || null;
      if (sp && (/\b(took|take|taken)\b/.test(p0) || toks(sp.name).join(' ') === toks(rest).join(' ') || matchItem(foods, rest) === null)) {
        var sfld = { name: sp.name }; if (sp.dose !== undefined) sfld.dose = sp.dose; if (sp.unit) sfld.unit = sp.unit;
        // An amount said out loud is the amount taken: "2 magnesium" is two of them, "magnesium 400 mg" is 400 mg.
        var sm = p.replace(/\bgrams?\b/g, 'g').match(/\b(\d[\d.]*)\s*(mg|mcg|g|iu|ml)\b/), sq = sm ? leadQty(p.replace(/\bgrams?\b/g, 'g').replace(sm[0], ' ').replace(/\s+/g, ' ').trim()).q : q;
        if (/^\d/.test(sp.name) && matchItem([sp], p) && toks(p).join(' ').indexOf(toks(sp.name).join(' ')) === 0) sq = null; // 5-HTP: the number is its name
        if (dx && sp.dose !== undefined) sfld.dose = sp.dose * +dx[1]; // "half a dose" is half of what one dose is
        else if (sm && toks(sp.name).join(' ').indexOf(toks(sm[0]).join(' ')) < 0 && sp.name.replace(/,/g, '').split(/\D+/).indexOf(sm[1]) < 0) { sfld.dose = +sm[1] * (sq || 1); sfld.unit = { iu: 'IU', ml: 'mL' }[sm[2]] || sm[2]; }
        else if (sq > 0 && sq !== 1 && sp.dose === undefined) { sfld.dose = sq; sfld.unit = 'dose'; }
        else if (sq !== null && sp.dose !== undefined) sfld.dose = /^(mg|mcg|g|iu|ml)$/i.test(sp.unit || '') ? sq * sp.dose : sq;
        put({ type: 'supplement', fields: sfld, label: 'Supplement', detail: sp.name + (sfld.dose !== undefined ? ', ' + LS.doseWords(sfld.dose, sfld.unit) : ''), itemId: sp.id });
        return;
      }
      if (dx) p = p.replace(dx[0], dx[1] + ' ').trim();
      var pl = !matchItem(foods, FD.amount(p).rest) && (SD.pill(p) || /\d ?mc?g\b/.test(p) && !known(FD.amount(p).rest.replace(/^(?:i )?(?:just )?(?:took|had) /, '')) && SD.drug(p)); if (pl) { put(pl); return; }
      if (NOTFOOD.test(p) && !matchItem(foods, FD.amount(p).rest)) { left.push(p); other = true; return; }
      // Foods: yours first, then the built-in list when it answers more of the words.
      // "200 g of Huel" is 200 g, not 200 helpings; an amount that can't be turned into the food's unit is left to a search.
      var am = FD.amount(p), it = matchItem(foods, am.rest) || matchItem(foods, p), bi = am.rest ? FD.find(am.rest) : null, vague = false, shop = null;
      if (!it && (!bi || bi.near) && (shop = shopOf(p))) {
        var a2 = FD.amount(shop.rest), b2 = shop.rest && a2.rest ? FD.find(a2.rest + (/^Sub sandwich/.test(shop.usual) && !/sub|sandwich|salad|soup|chips|cookie|wrap/.test(a2.rest) ? ' sub' : '')) : null;
        if (!b2 && /^\d+(?: (?:slices?|pieces?|wings?))?$/.test(a2.rest)) b2 = null;
        food({ x: b2 ? b2.x : FD.find(shop.usual).x, near: true, q: b2 && b2.q }, b2 ? a2 : { q: null, unit: null, size: a2.size, k: a2.size ? a2.k : 1, rest: '' }, pi, div, shop.name + (shop.rest ? ' ' + (a2.rest || shop.rest) : ''));
        return;
      }
      if (it && bi && !bi.near && String(bi.x.name).toLowerCase() !== String(it.name).toLowerCase()) {
        var iw = FD.toks([it.name].concat(it.was || []).join(' ')), rw = FD.toks(am.rest);
        if (rw.some(function (w) { return iw.indexOf(w) < 0; }) && !rw.every(function (w) { return iw.indexOf(w) >= 0 || !/[a-z]{3}/.test(w); })) it = null;
      }
      /* One word of a food of yours names it only when it is what the food is: "cookie" for a chocolate chip cookie, not "chips", and
         never one part of "rice and broccoli". Otherwise a plain food the list has by that name comes first; yours is listed under it. */
      if (it && bi && !bi.near) {
        var tw = FD.toks(am.rest), nw = FD.toks(it.name), mn = String(it.name).toLowerCase().split(/ with |[,(]/)[0].replace(/ (?:mix|powder|edition|bowl|plate|meal)$/, ''), mw1 = FD.toks(mn);
        if (tw.length < nw.length && tw.every(function (w) { return nw.indexOf(w) >= 0; }) && !(it.was || []).some(function (n) { return FD.toks(n).join(' ') === tw.join(' '); }) && (/ (?:and|&) /.test(' ' + it.name + ' ') || mw1.slice(-tw.length).join(' ') !== tw.join(' '))) it = null;
      }
      // "Pizza, 3 slices": how much of the food just named, not another one.
      var prev = out[out.length - 1], bare = num((/^(?:(?:like|about|maybe|around|only|just)\s+)*([a-z]+|\d+(?:\.\d+)?|\d\/\d)(?: of (?:them|it))?$/.exec(p) || [])[1]);
      if (prev && prev.src && bare !== null) am = { q: bare, unit: null, size: null, k: 1, rest: '' };
      if (prev && prev.src && !prev.am.unit && prev.am.q === null && !(seenAt[pi] && seenAt[prev.piece] && seenAt[pi].at !== seenAt[prev.piece].at) && (am.q !== null || am.unit) && (!am.rest || am.rest === am.unit || FD.toks(am.rest).every(function (w) { return prev.src.alt && prev.src.alt[w] || FD.toks(prev.src.unit)[0] === w || w === 'total' || w === 'them'; }))) {
        var pu = am.unit ? am : { q: am.q, unit: /^(?:them|total)?$/.test(FD.toks(am.rest)[0] || '') ? null : FD.toks(am.rest)[0], size: am.size, k: am.k, rest: '' }, ps = FD.share(prev.src, pu, prev.am.rest);
        if (ps && ps.f > 0 && ps.f <= 60) { prev.fields.qty = ps.qty; prev.fields.unit = ps.unit; Object.assign(prev.fields, FD.scaled(Object.assign({}, prev.src, { est: prev.est }), ps.f)); prev.detail = foodLine(prev.fields, prev.est); prev.am = pu; return; }
      }
      // "A sandwich from Jersey Mike's, their club sub" is one sandwich, and from there.
      if (prev && prev.src && /, any sub$/.test(prev.src.name) && /\b(?:sub|sandwich|hoagie)\b/.test(p)) {
        var shop = prev.src.name.replace(/, any sub$/, ''), there = FD.find(shop + ' ' + (am.rest || p));
        if (there && there.x !== prev.src && there.x.name.indexOf(shop) === 0) { bi = there; it = null; }
      }
      if (prev && prev.src && /, any sub$/.test(prev.src.name) && bi && bi.x.name.split(' ')[0] === prev.src.name.split(' ')[0]) { out.pop(); }
      // "A bottle" names no food: the one of yours that comes by the bottle and is had most.
      if (!it && am.unit && (!am.rest || am.rest === am.unit) && am.unit !== 'sip') {
        it = foods.filter(function (x) { return String(x.unit || '').toLowerCase().indexOf(am.unit) === 0; }).sort(function (a, b) { return (b.uses || 0) - (a.uses || 0) || (b.fav ? 1 : 0) - (a.fav ? 1 : 0); })[0] || null;
        if (!it) { unknown.push({ phrase: p, qty: null }); return; }
      }
      var src = it || bi && bi.x;
      if (src) {
        if (it && /^\d/.test(it.name) && FD.toks(p).join(' ').indexOf(FD.toks(it.name).join(' ')) === 0) am = { q: null, unit: null, size: null, k: 1, rest: p }; // the number is its name
        if (it && it.unit && /^(g|gram|grams|ml|oz|ounce|ounces|kg|lb|cup|cups|tbsp|tsp)\b/.test(it.unit) && am.q !== null && !am.unit && !/^pieces?$/.test((FD.share(it, am, am.rest) || {}).unit)) am = { q: null, unit: null, size: am.size, k: am.k * am.q, rest: am.rest };
        if (it && am.unit && /^(g|kg|oz|lb)$/.test(am.unit) && convert(1, am.unit, String(it.unit || '').toLowerCase().replace(/ .*$/, '')) === null && !it.grams && !FD.BASICS.some(function (x) { return x.name === it.name && x.unit === it.unit && x.grams; })) { var wb = FD.find(am.rest); if (wb && !wb.near && FD.share(wb.x, am, am.rest)) it = null; /* Lumen's own list knows what it weighs */ else { unknown.push({ phrase: p, qty: null }); return; } }
        if (!it && bi.q && am.q === null && !am.unit) am.k *= bi.q;
        food(it ? { x: it, it: it } : bi, am, pi, div); return;
      }
      // Something to eat it doesn't know: left for a search, or saved by name only.
      var name = am.rest.replace(/\b(a|an|some|the|my)\b/g, '').replace(/\s+/g, ' ').trim();
      if (name.length >= 2 && !/^(and|then|it|that|this|so|too|people)$/.test(name)) unknown.push({ phrase: name, qty: am.q, at: null, pi: pi });
    }
    // A drink with calories. On its own it is nobody's breakfast: a snack, unless a meal was said or eaten with it.
    function drink(src, sh, name, pi, more) {
      var f = { name: name, meal: mm ? meal : 'snack', qty: sh.qty, unit: sh.unit || 'serving' }, n = FD.scaled(Object.assign({}, src, { est: true }), sh.f);
      Object.keys(n).forEach(function (k) { f[k] = n[k]; }); f.db = 'Lumen estimate';
      put({ type: 'food', fields: f, label: name, detail: foodLine(f, true) + more, est: true, drink: true, more: more });
    }
    // One food as an entry. b: { x, near, q, it } from FD.find or a saved food; div: how many shared it; as: what to call it.
    function food(b, am, pi, div, as) {
        // Only a likeness to some food, in words about a body, a feeling or a mishap: "threw my back out" is no rib.
        if (b.near && !as && /\b(?:threw|throw|rolled my|twisted|sprained|pulled my|hurt|hurts|killing|gained|lost|meant|sober|drinking|said|started|stopped|my (?:back|neck|knees?|ankles?|toes?|foot|feet|legs?|arms?|shoulders?|hips?|wrists?|hands?|head|stomach|chest|ribs?|throat|ears?|eyes?|teeth|tooth|jaw))\b/.test(raw)) { left.push(am.rest || raw); other = true; return; }
        var src = b.x, it = b.it || null, bi = b, vague = false, p = am.rest;
        if (as && b.q && am.q === null && !am.unit) am.k *= b.q;
        if (div > 1 && am.q === null && !am.unit && /\bpizza\b/.test(am.rest)) am = FD.amount('1 pizza');
        var sh = FD.share(src, am, am.rest);
        if (!sh || !(sh.f > 0) || sh.f > 60) { unknown.push({ phrase: am.rest || p, qty: null }); return; }
        if (div > 1) { sh.f /= div; sh.qty = Math.round(sh.qty / div * 100) / 100; }
        vague = div > 1 || !!as || am.many || !it && (bi.near || src.est) || !!it && it.db === 'Lumen estimate';
        var said1 = am.rest.replace(/^(?:and|the|a|an|of|some)\s+/, ''), title = as ? as.charAt(0).toUpperCase() + as.slice(1) : !it && bi.near ? said1.charAt(0).toUpperCase() + said1.slice(1) : src.name;
        var fd = { name: title, meal: mm ? meal : seenAt[pi] ? LS.mealFor(+seenAt[pi].at.slice(11, 13)) : meal, qty: sh.qty, unit: sh.unit || 'serving' };
        var nums = FD.scaled(Object.assign({}, src, { est: vague }), sh.f);
        Object.keys(nums).forEach(function (k) { fd[k] = nums[k]; }); if (DRY.test(p) || EATEN.test(p) || !BOOZE.test(p)) delete fd.drinks; // ginger beer is no beer
        // Decaf is not a coffee, and a frappuccino or a chai has caffeine whichever way it was said.
        var cn = p + ' ' + title.toLowerCase(), cgs = it ? null : FD.cafGuess(title) || FD.cafGuess(src.name);
        if (!it && /\bdecaf/.test(cn)) { if (fd.caffeine > 5) fd.caffeine = Math.round(10 * sh.f); } else if (!it && /\bcaffeine[- ]?free\b/.test(cn)) delete fd.caffeine;
        else if (cgs && cgs.mg > 0 && !(fd.caffeine > 0) && /^(?:Frappuccino|Chai latte|Latte)/.test(src.name) && !/\b(?:cakes?|cookies?|bread|gelato|ice cream|brownies?|bars?|yogurt|muffins?|donuts?)\b/.test(cn)) fd.caffeine = Math.round(cgs.mg * sh.f);
        if (src.barcode) fd.barcode = src.barcode; if (src.db) fd.db = src.db;
        if (vague) fd.db = 'Lumen estimate';
        var X = { type: 'food', fields: fd, label: title, detail: foodLine(fd, vague) };
        if (it) X.itemId = it.id; if (vague) X.est = true; if (!it && bi.near) X.like = src.name;
        X.src = src; X.am = am;
        put(X);
    }
    // "A huel at 7, a coffee at 8 and a salad for lunch": the salad was at lunch, the huel was not.
    var hours = seenAt.filter(function (t) { return t && !t.bare && !t.part; }).length || (Object.keys(mealAt).some(function (a, i, l) { return mealAt[a] !== mealAt[l[0]]; }) ? 1 : 0); // "eggs for breakfast, a salad for lunch" is two times too
    if (clock && hours) Object.keys(mealAt).forEach(function (pi) { if (seenAt[pi]) return; var u = LS.stampFor(S, clock.day, usual[mealAt[pi]]); if (u <= clock.now) seenAt[pi] = { at: u, about: true }; });
    // One time said for several things covers them all. With several times, a thing without one takes the next, else the last.
    // Said in order, they happened in order: "oatmeal at 8 and huel at 10" is 8 in the morning when 10 was.
    for (var si = seenAt.length - 1, nx = null; si >= 0; si--) {
      var sa = seenAt[si]; if (!sa) continue;
      if (nx && sa.open && sa.at > nx) { var e12 = new Date(stampMs(sa.at) - 432e5).toISOString().slice(0, 16); if (e12 < nx && e12.slice(0, 10) === sa.at.slice(0, 10)) sa.at = e12; }
      nx = sa.at;
    }
    var said = seenAt.filter(Boolean);
    // Things said together go together: one with no usual hour takes the first one that has it.
    /* "Huel at 9" typed in the evening: nine in the morning when that is when it is had. An hour said with no am or pm goes by the
       usual times of that very thing, a dose by its time of day, and a nap by daylight. Without any of them it stays the last one. */
    function halfDay(x, at) {
      var alt = new Date(stampMs(at) - 432e5).toISOString().slice(0, 16), h = +at.slice(11, 13); if (stampMs(clock.now) - stampMs(alt) > 864e5 || +alt.slice(11, 13) < 3) return at;
      if (x.type === 'dailyTag' && /^nap$/i.test(x.fields.name)) return h < 8 || h > 20 ? alt : at;
      var it = x.type === 'supplement' && matchItem(sups, x.fields.name), slots = it ? it.doses && it.doses.length ? it.doses : [it.tod || ''] : [];
      if (slots.length === 1 && /^(?:morning|evening|bedtime)$/.test(slots[0])) { var am = slots[0] === 'morning'; return am === h < 12 ? at : am === +alt.slice(11, 13) < 12 ? alt : at; }
      var key = x.fields.activity || x.fields.name || '', near = function (a) { var m = +a.slice(11, 13) * 60 + +a.slice(14, 16); return LS.ofType(S, x.type).filter(function (e) { return (e.activity || e.name || '') === key; }).slice(-30).filter(function (e) { return Math.abs(+e.at.slice(11, 13) * 60 + +e.at.slice(14, 16) - m) <= 60; }).length; }, b = near(alt);
      // Three in the morning is for a headache, not for coffee or a run.
      if (h < 5 && /^(?:food|caffeine|water|supplement|cardio|workout|strength|weight)$/.test(x.type) && +clock.now.slice(11, 13) >= h + 3 && !near(at)) return alt;
      return b >= 3 && b > 2 * near(at) ? alt : at;
    }
    // "Vitamin D with breakfast", "bloated after lunch": about that meal's usual hour, once it is well past.
    var rel = clock && !said.length && clock.day === LS.dayOf(S, clock.now) && raw.match(/\b(?:with|before|after) (?:my )?(?:breakfast|lunch|dinner)\b/g);
    if (rel && rel.length === 1) {
      var rw = rel[0].split(' '), ra = new Date(LS.stampFor(S, clock.day, usual[rw[rw.length - 1]]) + ':00Z'); ra.setUTCMinutes(ra.getUTCMinutes() + { with: 0, before: -30, after: 45 }[rw[0]]); ra = ra.toISOString().slice(0, 16);
      if (stampMs(clock.now) - stampMs(ra) > 36e5) out.forEach(function (x) { if (!x.at && /^(?:supplement|cardio|workout|symptom|bp|weight|metric|breath|glp|stool)$/.test(x.type)) { x.at = ra; x.about = true; } });
    }
    var hour1 = ''; if (said.length) out.forEach(function (x) { hour1 = hour1 || usualHour(x); });
    if (said.length) out.forEach(function (x) {
      var i = x.piece || 0, t = null, j;
      for (j = i; j < seenAt.length && !t; j++) t = seenAt[j];
      for (j = i - 1; j >= 0 && !t; j--) t = seenAt[j];
      if (!t) return;
      // "Slept badly last night" is how this morning feels, not an entry on the evening before.
      if (x.fields.sleepFeel && t.part === 'night') { delete x.at; return; }
      // "Two beers yesterday" says no hour: the hour that drink, dose or food usually has, else the evening for a drink, midday for the rest.
      var u0 = t.bare && !mm && (usualHour(x) || !x.fields.drinks && hour1); x.at = u0 ? LS.stampFor(S, LS.dayOf(S, t.at), u0) : t.bare && x.fields.drinks ? t.at.slice(0, 11) + '20:00' : t.open && !mm && clock ? halfDay(x, t.at) : t.at; if (t.about) x.about = true;
      if (x.type === 'food' && (!mm || hours && Object.keys(mealAt).length && !mealAt[i] && seenAt[i] && (+i > 0 || out.length > 1)) && !x.drink) x.fields.meal = LS.mealFor(+x.at.slice(11, 13));
      if (x.type === 'food' && hours && mealAt[i]) x.fields.meal = mealAt[i];
      // "Sushi last night", "lunch yesterday": the usual hour of that meal.
      if (x.type === 'food' && t.about && (t.part === 'night' || t.part === 'evening' || mm && t.bare)) {
        if (!mm && !x.drink) x.fields.meal = 'dinner';
        if (!x.drink || mm) x.at = LS.stampFor(S, LS.dayOf(S, x.at), usual[x.fields.meal]);
      }
    });
    // A meal named for a day gone by, on that day's page.
    else if (mm && clock && clock.day < LS.dayOf(S, clock.now)) out.forEach(function (x) { if (x.type === 'food') { x.at = LS.stampFor(S, clock.day, usual[meal]); x.about = true; } });
    // "Sushi for dinner", with no hour and no day: now if it is about that time, else that meal's usual hour, last night's when today's is still to come.
    else if (mm && clock && meal !== 'snack' && clock.day === LS.dayOf(S, clock.now)) {
      var u = LS.stampFor(S, clock.day, usual[meal]), gap = (stampMs(clock.now) - stampMs(u)) / 6e4;
      if (gap > 90 || gap < -150) { if (gap < 0) u = LS.stampFor(S, shiftDay(clock.day, -1), usual[meal]); if (gap > 0 || meal === 'dinner') out.forEach(function (x) { if (/^(?:food|alcohol|caffeine|water)$/.test(x.type)) { x.at = u; x.about = true; } }); }
    }
    if (Object.keys(macro).length) { var mf = out.filter(function (x) { return x.type === 'food'; }); if (mf.length === 1) { Object.assign(mf[0].fields, macro); if (macro.protein) mf[0].detail += ' · ' + macro.protein + ' g protein'; } else Object.keys(macro).forEach(function (k) { left.push(macro[k] + ' g ' + k); }); }
    if (grams) out.some(function (x) { if (x.type !== 'food' || !/protein/i.test(x.label)) return false; x.fields.protein = grams; return true; });
    var plate = out.filter(function (x) { return x.type === 'food' && !x.drink; })[0];
    out.forEach(function (x) { if (x.drink && plate && x.at === plate.at) x.fields.meal = plate.fields.meal; delete x.piece; delete x.src; delete x.am; delete x.drink; delete x.typed; delete x.more; });
    out.forEach(function (x) { if (x.own) { x.at = x.own; delete x.about; } delete x.own; });
    unknown.forEach(function (u) { var t = seenAt[u.pi] || said[0]; delete u.pi; if (t) { u.at = t.at; if (t.about) u.about = true; } else if (out[0] && out[0].at) { u.at = out[0].at; u.about = out[0].about; } else delete u.at; });
    return { items: out, unknown: unknown, left: left, other: other, taken: taken, either: either && either[0], meal: meal, named: mm ? meal : '' };
  }

  var api = { parse: parse, spell: spell, pieces: pieces, foodLine: foodLine, matchItem: matchItem, leadQty: leadQty };
  root.LumenVoice = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
