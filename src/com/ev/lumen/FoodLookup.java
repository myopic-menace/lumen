package com.ev.lumen;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/* Looks a scanned barcode up in Open Food Facts, a free, open food database. Only the barcode
   number is sent, and only when the person has turned barcode lookup on in Lumen. */
final class FoodLookup {
    static final String API = "https://world.openfoodfacts.org/api/v2/product/";

    static JSONObject lookup(String code) throws Exception {
        if (!code.matches("\\d{6,14}")) throw new IllegalArgumentException("That doesn't look like a food barcode.");
        HttpURLConnection c = (HttpURLConnection) new URL(API + code + ".json?fields=product_name,brands,serving_size,serving_quantity,nutriments").openConnection();
        try {
            c.setConnectTimeout(10000);
            c.setReadTimeout(15000);
            c.setRequestProperty("User-Agent", "Lumen/1.0 (personal food log)");
            c.setRequestProperty("Accept", "application/json");
            int st = c.getResponseCode();
            if (st == 404) return notFound(code);
            if (st != 200) throw new IOException("The food database answered " + st + ".");
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) {
                byte[] b = new byte[8192]; int n; long total = 0;
                while ((n = in.read(b)) > 0) { total += n; if (total > 2_000_000) throw new IOException("Answer too large"); bo.write(b, 0, n); }
            }
            return parse(code, new JSONObject(new String(bo.toByteArray(), StandardCharsets.UTF_8)));
        } finally { c.disconnect(); }
    }

    static JSONObject notFound(String code) throws Exception {
        JSONObject o = new JSONObject(); o.put("ok", true); o.put("found", false); o.put("code", code); return o;
    }

    /* Per serving when the database has serving values, else per 100 g. Sodium comes in grams. */
    static JSONObject parse(String code, JSONObject r) throws Exception {
        JSONObject p = r.optJSONObject("product");
        if (r.optInt("status", 0) != 1 || p == null) return notFound(code);
        JSONObject n = p.optJSONObject("nutriments");
        if (n == null) n = new JSONObject();
        boolean serving = n.has("energy-kcal_serving") && p.optDouble("serving_quantity", 0) > 0;
        String sfx = serving ? "_serving" : "_100g";
        JSONObject o = new JSONObject();
        o.put("ok", true); o.put("found", true); o.put("code", code);
        String name = p.optString("product_name", "").trim(), brand = p.optString("brands", "").split(",")[0].trim();
        if (name.isEmpty()) name = brand.isEmpty() ? "Food " + code : brand;
        else if (!brand.isEmpty() && !name.toLowerCase().contains(brand.toLowerCase())) name = brand + " " + name;
        o.put("name", name.length() > 80 ? name.substring(0, 80) : name);
        if (serving) { o.put("qty", 1); o.put("unit", "serving"); o.put("serving", p.optString("serving_size", "")); }
        else { o.put("qty", 100); o.put("unit", "g"); }
        put(o, "kcal", n, "energy-kcal" + sfx, 1, 0);
        put(o, "protein", n, "proteins" + sfx, 1, 1);
        put(o, "carbs", n, "carbohydrates" + sfx, 1, 1);
        put(o, "fat", n, "fat" + sfx, 1, 1);
        put(o, "fiber", n, "fiber" + sfx, 1, 1);
        put(o, "sugar", n, "sugars" + sfx, 1, 1);
        put(o, "sodium", n, "sodium" + sfx, 1000, 0);
        return o;
    }

    private static void put(JSONObject o, String k, JSONObject n, String src, double f, int dec) throws Exception {
        if (!n.has(src)) return;
        double v = n.optDouble(src, Double.NaN);
        if (Double.isNaN(v) || v < 0) return;
        double m = Math.pow(10, dec);
        o.put(k, Math.round(v * f * m) / m);
    }
}
