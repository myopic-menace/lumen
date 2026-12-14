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
        boolean t2 = false; try { FoodLookup.search("x", null); } catch (IllegalArgumentException e) { t2 = true; }
        ok("one-letter search refused before any network", t2);
        System.out.println("FoodLookup: " + n + " passed");
    }
}
