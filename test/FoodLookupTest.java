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
        ok("not found", !FoodLookup.parse("123456", new JSONObject("{\"status\":0}")).getBoolean("found"));
        boolean threw = false; try { FoodLookup.lookup("12ab"); } catch (IllegalArgumentException e) { threw = true; }
        ok("bad code refused before any network", threw);
        System.out.println("FoodLookup: " + n + " passed");
    }
}
