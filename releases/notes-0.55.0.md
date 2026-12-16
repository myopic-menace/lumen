# Lumen 0.55.0

Food search finds newer foods, and current restaurant menus once you add a free FatSecret key.

- **FatSecret, for today's menus and new products.** In Settings, Food search, "Your own free keys" takes a FatSecret Consumer Key and Consumer Secret (free Basic plan at platform.fatsecret.com, under Manage API Keys, "REST API OAuth 1.0"). With them, search also looks in FatSecret, which keeps current chain menus and newer packaged foods. Picking a FatSecret food fills in fiber, sugar, sodium, saturated fat, cholesterol and potassium for that serving a moment later.
- **USDA stops running dry.** Without a key Lumen shared one small public USDA limit with everyone, which was often used up. You can now add your own free USDA key (api.data.gov/signup), and the message says so when the shared one is out.
- **Open Food Facts searches its newer, faster service** and knows how often each product is scanned. The old search, which often timed out, is the fallback.
- **All databases are asked at once**, so a search takes as long as the slowest one, not all of them added up.
- **Better order.** Name a brand or chain ("chobani flip", "taco bell crunchwrap") and that brand's items come first. A current menu item comes before USDA's 2019-era restaurant list. Popular US products come before rare or imported ones. A plain search ("banana", "greek yogurt") still starts with the plain food. The same food from two databases shows once.
- **The same search again within 30 minutes** reuses the answer, with no new request.

Only your search words (and your own keys, to their own service) are sent. Keys stay in the phone's settings and are never exported. "Powered by fatsecret" shows under FatSecret results, as its free plan asks.
