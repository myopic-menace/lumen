package com.ev.lumen;

import org.json.JSONObject;

/* Open Food Facts answers turned into Lumen's food fields: per serving when there is one, per 100 g otherwise. */
public class FoodLookupTest {
    static int n = 0;
    static void ok(String name, boolean c) { if (!c) throw new AssertionError(name); n++; System.out.println("  ok " + name); }
    public static void main(String[] a) throws Exception {
        JSONObject r = new JSONObject("{\"status\":1,\"product\":{\"product_name\":\"Greek Yogurt\",\"brands\":\"Fage, Other\",\"serving_size\":\"170 g\",\"serving_quantity\":170," +
            "\"nutriments\":{\"energy-kcal_serving\":150,\"proteins_serving\":17.04,\"carbohydrates_serving\":6,\"fat_serving\":4,\"sodium_serving\":0.065,\"energy-kcal_100g\":88}}}");
        JSONObject o = FoodLookup.parse("5200435000027", r);
        ok("found", o.getBoolean("found"));
        ok("brand added to name", o.getString("name").equals("Fage Greek Yogurt"));
        ok("per serving", o.getString("unit").equals("serving") && o.getInt("qty") == 1);
        ok("kcal", o.getDouble("kcal") == 150);
        ok("protein rounded", o.getDouble("protein") == 17.0);
        ok("sodium in mg", o.getDouble("sodium") == 65);
        JSONObject h = FoodLookup.parse("123456", new JSONObject("{\"status\":1,\"product\":{\"product_name\":\"Oats\",\"nutriments\":{\"energy-kcal_100g\":379,\"fiber_100g\":10.1}}}"));
        ok("per 100 g", h.getString("unit").equals("g") && h.getInt("qty") == 100 && h.getDouble("kcal") == 379 && h.getDouble("fiber") == 10.1);
        ok("missing values left out", !h.has("fat"));
        JSONObject cf = FoodLookup.parse("611269", new JSONObject("{\"status\":1,\"product\":{\"product_name\":\"Energy\",\"serving_quantity\":473,\"nutriments\":{\"energy-kcal_serving\":10,\"caffeine_serving\":0.2,\"caffeine_100g\":0.042}}}"));
        ok("caffeine in mg", cf.optDouble("caffeine", -1) == 200);
        JSONObject cx = FoodLookup.parse("611270", new JSONObject("{\"status\":1,\"product\":{\"product_name\":\"Odd\",\"nutriments\":{\"energy-kcal_100g\":10,\"caffeine_100g\":32}}}"));
        ok("caffeine typo dropped", !cx.has("caffeine"));
        ok("not found", !FoodLookup.parse("123456", new JSONObject("{\"status\":0}")).getBoolean("found"));
        boolean threw = false; try { FoodLookup.lookup("12ab"); } catch (IllegalArgumentException e) { threw = true; }
        ok("bad code refused before any network", threw);
        // search: a USDA restaurant item with a household measure, a branded food with a label serving, Open Food Facts
        JSONObject fdc = new JSONObject("{\"foods\":[" +
            "{\"fdcId\":170332,\"description\":\"TACO BELL, Original Taco with beef, cheese and lettuce\",\"dataType\":\"SR Legacy\"," +
            "\"foodNutrients\":[{\"nutrientNumber\":\"208\",\"value\":226},{\"nutrientNumber\":\"203\",\"value\":10.3},{\"nutrientNumber\":\"307\",\"value\":397},{\"nutrientNumber\":\"303\",\"value\":1.15}]," +
            "\"foodMeasures\":[{\"disseminationText\":\"Quantity not specified\",\"gramWeight\":10,\"rank\":1},{\"disseminationText\":\"1 taco\",\"gramWeight\":78,\"rank\":2}]}," +
            "{\"fdcId\":2,\"description\":\"Protein Bar\",\"dataType\":\"Branded\",\"brandName\":\"ACME\",\"servingSize\":50,\"servingSizeUnit\":\"GRM\",\"householdServingFullText\":\"1 bar\"," +
            "\"foodNutrients\":[{\"nutrientNumber\":\"208\",\"value\":400},{\"nutrientNumber\":\"203\",\"value\":40}]}," +
            "{\"fdcId\":3,\"description\":\"Water\",\"dataType\":\"Foundation\",\"foodNutrients\":[]}]}");
        org.json.JSONArray fr = FoodLookup.parseFdc(fdc);
        ok("USDA: foods without calories are skipped", fr.length() == 2);
        JSONObject tb = fr.getJSONObject(0);
        ok("USDA: restaurant name tidied", tb.getString("name").equals("Taco Bell, Original Taco with beef, cheese and lettuce"));
        ok("USDA: per taco from the household measure", tb.getString("serving").equals("1 taco, 78 g") && tb.getString("unit").equals("serving") && tb.getDouble("kcal") == 176 && tb.getDouble("sodium") == 310);
        ok("USDA: micros scaled too", tb.getDouble("iron") == 0.9 && tb.getDouble("protein") == 8.0);
        JSONObject bar = fr.getJSONObject(1);
        ok("USDA branded: label serving and brand", bar.getString("name").equals("Acme Protein Bar") && bar.getDouble("kcal") == 200 && bar.getString("serving").equals("1 bar, 50 g"));
        org.json.JSONArray of = FoodLookup.parseOffSearch(new JSONObject("{\"products\":[{\"code\":\"0123456789012\",\"product_name\":\"Taco Sauce\",\"brands\":\"Taco Bell\",\"nutriments\":{\"energy-kcal_100g\":30}},{\"code\":\"1\",\"product_name\":\"No numbers\"}]}"));
        ok("Open Food Facts search: usable results only, with barcode", of.length() == 1 && of.getJSONObject(0).getString("barcode").equals("0123456789012") && of.getJSONObject(0).getString("db").equals("Open Food Facts"));
        org.json.JSONArray rk = FoodLookup.rank("taco bell taco", fr, of);
        ok("ranking: every search word first, USDA first", rk.getJSONObject(0).getString("id").equals("fdc:170332") && rk.getJSONObject(1).getString("id").startsWith("off:"));
        // newer Open Food Facts search: "hits", per-100 g only, brand tags, scans and country
        org.json.JSONArray nh = FoodLookup.parseOffSearch(new JSONObject("{\"hits\":[{\"code\":\"0818290019387\",\"product_name\":\"Flip Key Lime Crumble\",\"brands\":[\"chobani\"],\"serving_size\":\"150 g\",\"serving_quantity\":150," +
            "\"countries_tags\":[\"en:united-states\"],\"unique_scans_n\":412,\"nutriments\":{\"energy-kcal_100g\":120,\"proteins_100g\":8,\"sodium_100g\":0.05}}]}"));
        JSONObject cf2 = nh.getJSONObject(0);
        ok("Open Food Facts hits: brand from tags, per serving from per 100 g", cf2.getString("name").equals("Chobani Flip Key Lime Crumble") && cf2.getString("unit").equals("serving") && cf2.getDouble("kcal") == 180 && cf2.getDouble("protein") == 12 && cf2.getDouble("sodium") == 75);
        ok("Open Food Facts hits: scans, US and brand kept for ranking", cf2.getInt("scans") == 412 && cf2.getBoolean("us") && cf2.getString("brand").equals("Chobani"));
        // FatSecret
        JSONObject fsr = new JSONObject("{\"foods\":{\"food\":[" +
            "{\"food_id\":\"41963\",\"food_name\":\"Cheeseburger\",\"brand_name\":\"McDonald's\",\"food_type\":\"Brand\",\"food_description\":\"Per 1 burger - Calories: 300kcal | Fat: 13.00g | Carbs: 32.00g | Protein: 15.00g\"}," +
            "{\"food_id\":\"33689\",\"food_name\":\"Banana\",\"food_type\":\"Generic\",\"food_description\":\"Per 100g - Calories: 89kcal | Fat: 0.33g | Carbs: 22.84g | Protein: 1.09g\"}," +
            "{\"food_id\":\"9\",\"food_name\":\"Odd\",\"food_description\":\"no numbers\"}]}}");
        org.json.JSONArray fsa = FatSecret.parseSearch(fsr);
        ok("FatSecret: usable foods only", fsa.length() == 2);
        JSONObject mc = fsa.getJSONObject(0);
        ok("FatSecret: brand, serving and macros", mc.getString("name").equals("McDonald's Cheeseburger") && mc.getString("serving").equals("1 burger") && mc.getDouble("kcal") == 300 && mc.getDouble("protein") == 15 && mc.getString("db").equals("FatSecret") && mc.getString("fsId").equals("41963"));
        JSONObject ban = fsa.getJSONObject(1);
        ok("FatSecret: per 100 g foods are in grams", ban.getString("unit").equals("g") && ban.getDouble("qty") == 100 && ban.getDouble("carbs") == 22.8);
        ok("FatSecret: one food comes as an object, not a list", FatSecret.parseSearch(new JSONObject("{\"foods\":{\"food\":{\"food_id\":\"1\",\"food_name\":\"X\",\"food_description\":\"Per 1 cup - Calories: 10kcal | Fat: 0.00g | Carbs: 2.00g | Protein: 0.00g\"}}}")).length() == 1);
        String su = FatSecret.url("abc123", "sec456", FatSecret.searchParams("big mac & fries"), "1700000000", "n0nce");
        ok("FatSecret: OAuth 1.0 signature matches an independent HMAC-SHA1", su.endsWith("&oauth_signature=yVIuw%2B4gC4fdfu6yxQkXHtFPy%2B4%3D") && su.contains("search_expression=big%20mac%20%26%20fries"));
        boolean bad = false; try { FatSecret.check(new JSONObject("{\"error\":{\"code\":5,\"message\":\"Invalid consumer key\"}}")); } catch (Exception e) { bad = e.getMessage().contains("not accepted"); }
        ok("FatSecret: a wrong key says so", bad);
        JSONObject det = new JSONObject("{\"food\":{\"servings\":{\"serving\":[" +
            "{\"serving_description\":\"1 cup\",\"metric_serving_amount\":\"150.000\",\"metric_serving_unit\":\"g\",\"calories\":\"130\",\"fiber\":\"4\",\"sodium\":\"2\"}," +
            "{\"serving_description\":\"1 burger\",\"metric_serving_amount\":\"119.000\",\"metric_serving_unit\":\"g\",\"calories\":\"300\",\"fiber\":\"2.1\",\"sugar\":\"7\",\"sodium\":\"720\",\"saturated_fat\":\"6\",\"cholesterol\":\"40\",\"calcium\":\"20\"}]}}}");
        JSONObject d1 = FatSecret.parseDetail(det, "1 burger");
        ok("FatSecret detail: the serving search showed, real units only", d1.getDouble("fiber") == 2.1 && d1.getDouble("sodium") == 720 && d1.getDouble("chol") == 40 && !d1.has("calcium"));
        JSONObject d2 = FatSecret.parseDetail(det, "100g");
        ok("FatSecret detail: per 100 g scaled from a gram serving", d2.getDouble("kcal") == 87 && d2.getDouble("fiber") == 2.7);
        ok("FatSecret detail: no sure match leaves search values", FatSecret.parseDetail(det, "1 slice").length() == 0);
        // dedup across databases
        org.json.JSONArray da = new org.json.JSONArray().put(new JSONObject().put("name", "Chobani Flip Key Lime").put("kcal", 180).put("db", "FatSecret").put("serving", "1 container"));
        org.json.JSONArray db = new org.json.JSONArray().put(new JSONObject().put("name", "CHOBANI flip key lime").put("kcal", 183).put("db", "USDA").put("serving", "1 cup, 150 g"));
        ok("ranking: the same food from two databases shows once", FoodLookup.rank("chobani flip", da, db).length() == 1);
        boolean t2 = false; try { FoodLookup.search("x", (String) null); } catch (IllegalArgumentException e) { t2 = true; }
        ok("one-letter search refused before any network", t2);
        // one more try after a moment's trouble, none after a plain no (a pretend database on this computer)
        FoodLookup.pauseMs = 1;
        final int[] asked = { 0 };
        com.sun.net.httpserver.HttpServer db0 = com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress(java.net.InetAddress.getLoopbackAddress(), 0), 0);
        db0.createContext("/", new com.sun.net.httpserver.HttpHandler() { public void handle(com.sun.net.httpserver.HttpExchange x) throws java.io.IOException {
            asked[0]++;
            String p = x.getRequestURI().getPath();
            int code = p.equals("/no") ? 404 : p.equals("/down") || asked[0] == 1 ? 503 : 200;
            byte[] b = "{\"a\":1}".getBytes("UTF-8");
            x.sendResponseHeaders(code, b.length); x.getResponseBody().write(b); x.close();
        } });
        db0.start();
        String at = "http://127.0.0.1:" + db0.getAddress().getPort();
        ok("a lookup that fails once is asked again", FoodLookup.http(at + "/once", null, null).getInt("a") == 1 && asked[0] == 2);
        asked[0] = 0; int said = 0; try { FoodLookup.http(at + "/no", null, null); } catch (FoodLookup.Answered e) { said = e.code; }
        ok("a plain no is not", said == 404 && asked[0] == 1);
        asked[0] = 0; said = 0; try { FoodLookup.http(at + "/down", null, null); } catch (FoodLookup.Answered e) { said = e.code; }
        ok("a database that stays down is said to be, after two tries", said == 503 && asked[0] == 2);
        db0.stop(0);
        System.out.println("FoodLookup: " + n + " passed");
    }
}
