package com.ev.lumen;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.nio.charset.StandardCharsets;

/* Food lookups, only while the person has online food lookup on in Lumen. A scanned barcode goes to
   Open Food Facts; a typed search goes to USDA FoodData Central (which includes some restaurant items)
   and Open Food Facts. Only the barcode number or the search words are sent: no account, no name. */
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
        // Caffeine is kept in grams like the other nutrients; Lumen counts it in mg. A value past 2 g is a typo on the label.
        put(o, "caffeine", n, "caffeine" + sfx, 1000, 0);
        if (o.optDouble("caffeine", 0) > 2000) o.remove("caffeine");
        return o;
    }

    private static void put(JSONObject o, String k, JSONObject n, String src, double f, int dec) throws Exception {
        if (!n.has(src)) return;
        double v = n.optDouble(src, Double.NaN);
        if (Double.isNaN(v) || v < 0) return;
        double m = Math.pow(10, dec);
        o.put(k, Math.round(v * f * m) / m);
    }

    /* ---------- search by name ---------- */
    static final String FDC = "https://api.nal.usda.gov/fdc/v1/foods/search?api_key=";
    static final String OFF_SEARCH = "https://world.openfoodfacts.org/cgi/search.pl?search_simple=1&action=process&json=1&page_size=15"
        + "&fields=code,product_name,brands,serving_size,serving_quantity,nutriments&search_terms=";

    static JSONObject search(String q, String fdcKey) throws Exception {
        q = q.trim();
        if (q.length() < 2 || q.length() > 100) throw new IllegalArgumentException("Type two or more letters to search.");
        JSONArray usda = new JSONArray(), off = new JSONArray(), notes = new JSONArray();
        String key = fdcKey == null || fdcKey.trim().isEmpty() ? "DEMO_KEY" : fdcKey.trim();
        try {
            JSONObject body = new JSONObject().put("query", q).put("pageSize", 25)
                .put("dataType", new JSONArray().put("SR Legacy").put("Survey (FNDDS)").put("Branded").put("Foundation"));
            usda = parseFdc(http(FDC + URLEncoder.encode(key, "UTF-8"), body.toString()));
        } catch (Exception e) {
            String m = String.valueOf(e.getMessage());
            notes.put(m.contains("429") ? "USDA's free search limit is used up for now; try again in an hour." : "USDA search failed: " + m);
        }
        try { off = parseOffSearch(http(OFF_SEARCH + URLEncoder.encode(q, "UTF-8"), null)); }
        catch (Exception e) { notes.put("Open Food Facts search failed: " + e.getMessage()); }
        JSONObject o = new JSONObject();
        o.put("ok", true); o.put("results", rank(q, usda, off)); o.put("notes", notes);
        return o;
    }

    private static JSONObject http(String url, String post) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(10000); c.setReadTimeout(20000);
            c.setRequestProperty("User-Agent", "Lumen/1.0 (personal food log)");
            c.setRequestProperty("Accept", "application/json");
            if (post != null) {
                c.setRequestMethod("POST"); c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                c.getOutputStream().write(post.getBytes(StandardCharsets.UTF_8));
            }
            int st = c.getResponseCode();
            if (st != 200) throw new IOException("answered " + st);
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) {
                byte[] b = new byte[8192]; int n; long total = 0;
                while ((n = in.read(b)) > 0) { total += n; if (total > 4_000_000) throw new IOException("answer too large"); bo.write(b, 0, n); }
            }
            return new JSONObject(new String(bo.toByteArray(), StandardCharsets.UTF_8));
        } finally { c.disconnect(); }
    }

    /* USDA values are per 100 g. Packaged foods use their label serving; restaurant and generic foods use
       their first household measure (like "1 item"), else 100 g. */
    static JSONArray parseFdc(JSONObject r) throws Exception {
        JSONArray out = new JSONArray(), foods = r.optJSONArray("foods");
        if (foods == null) return out;
        for (int i = 0; i < foods.length(); i++) {
            JSONObject f = foods.optJSONObject(i); if (f == null) continue;
            String type = f.optString("dataType", "");
            double[] v = new double[N.length]; boolean[] has = new boolean[N.length];
            JSONArray fn = f.optJSONArray("foodNutrients");
            for (int k = 0; fn != null && k < fn.length(); k++) {
                JSONObject x = fn.optJSONObject(k); if (x == null) continue;
                String num = x.optString("nutrientNumber", "");
                for (int j = 0; j < N.length; j++) if (N[j][1].equals(num) && !has[j]) {
                    double val = x.optDouble("value", Double.NaN);
                    if (!Double.isNaN(val) && val >= 0) { v[j] = val; has[j] = true; }
                }
            }
            if (!has[0]) continue; // no calories: skip
            double factor = 1; String serving = "", unit = "g"; double qty = 100;
            String su = f.optString("servingSizeUnit", "").toLowerCase(Locale.US);
            double ss = f.optDouble("servingSize", 0);
            if ("Branded".equals(type) && ss > 0 && (su.equals("g") || su.equals("grm") || su.equals("ml") || su.equals("mlt"))) {
                factor = ss / 100; qty = 1; unit = "serving";
                String hh = f.optString("householdServingFullText", "").trim();
                serving = (hh.isEmpty() ? "" : hh + ", ") + fmt(ss) + (su.startsWith("m") ? " ml" : " g");
            } else {
                JSONArray ms = f.optJSONArray("foodMeasures"); JSONObject best = null;
                for (int k = 0; ms != null && k < ms.length(); k++) {
                    JSONObject m = ms.optJSONObject(k); if (m == null || m.optDouble("gramWeight", 0) <= 0) continue;
                    String t = m.optString("disseminationText", "");
                    if (t.isEmpty() || t.toLowerCase(Locale.US).contains("not specified")) continue;
                    if (best == null || m.optInt("rank", 999) < best.optInt("rank", 999)) best = m;
                }
                if (best != null) {
                    double g = best.optDouble("gramWeight");
                    factor = g / 100; qty = 1; unit = "serving"; serving = best.optString("disseminationText") + ", " + fmt(g) + " g";
                }
            }
            JSONObject o = new JSONObject();
            String brand = f.optString("brandName", f.optString("brandOwner", "")).trim();
            String name = nice(f.optString("description", "Food"));
            if ("Branded".equals(type) && !brand.isEmpty() && !name.toLowerCase(Locale.US).contains(brand.toLowerCase(Locale.US))) name = nice(brand) + " " + name;
            o.put("id", "fdc:" + f.optLong("fdcId"));
            o.put("name", name.length() > 90 ? name.substring(0, 90) : name);
            o.put("db", "USDA"); o.put("kind", type);
            o.put("qty", qty); o.put("unit", unit); if (!serving.isEmpty()) o.put("serving", serving);
            for (int j = 0; j < N.length; j++) if (has[j]) {
                double x = v[j] * factor; String k0 = N[j][0]; double m = k0.equals("kcal") || k0.equals("sodium") || k0.equals("chol") || k0.equals("potassium") || k0.equals("calcium") ? 1 : 10;
                o.put(N[j][0], Math.round(x * m) / m);
            }
            out.put(o);
        }
        return out;
    }

    // Lumen field, USDA nutrient number, unit.
    static final String[][] N = { { "kcal", "208", "kcal" }, { "protein", "203", "g" }, { "carbs", "205", "g" }, { "fat", "204", "g" },
        { "fiber", "291", "g" }, { "sugar", "269", "g" }, { "sodium", "307", "mg" }, { "satFat", "606", "g" }, { "chol", "601", "mg" },
        { "potassium", "306", "mg" }, { "calcium", "301", "mg" }, { "iron", "303", "mg" }, { "vitC", "401", "mg" }, { "vitD", "328", "mcg" }, { "caffeine", "262", "mg" } };

    static JSONArray parseOffSearch(JSONObject r) throws Exception {
        JSONArray out = new JSONArray(), ps = r.optJSONArray("products");
        for (int i = 0; ps != null && i < ps.length(); i++) {
            JSONObject p = ps.optJSONObject(i); if (p == null) continue;
            JSONObject o = parse(p.optString("code", "0"), new JSONObject().put("status", 1).put("product", p));
            if (!o.optBoolean("found") || !o.has("kcal")) continue;
            o.remove("found"); o.remove("ok");
            o.put("id", "off:" + p.optString("code", String.valueOf(i)));
            if (p.optString("code", "").matches("\\d{6,14}")) o.put("barcode", p.optString("code"));
            o.remove("code");
            o.put("db", "Open Food Facts");
            out.put(o);
        }
        return out;
    }

    /* Results whose names hold every search word first, USDA before Open Food Facts, no repeats. */
    static JSONArray rank(String q, JSONArray a, JSONArray b) throws Exception {
        String[] words = q.toLowerCase(Locale.US).split("[^a-z0-9]+");
        List<JSONObject> all = new ArrayList<>(), top = new ArrayList<>(), rest = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) all.add(a.getJSONObject(i));
        for (int i = 0; i < b.length(); i++) all.add(b.getJSONObject(i));
        Set<String> seen = new HashSet<>();
        for (JSONObject o : all) {
            String n = o.optString("name").toLowerCase(Locale.US);
            if (!seen.add(n + "|" + o.optString("serving"))) continue;
            boolean every = true;
            for (String w : words) if (!w.isEmpty() && !n.contains(w)) { every = false; break; }
            (every ? top : rest).add(o);
        }
        JSONArray out = new JSONArray();
        for (JSONObject o : top) if (out.length() < 30) out.put(o);
        for (JSONObject o : rest) if (out.length() < 30) out.put(o);
        return out;
    }

    // "TACO BELL, Original Taco" -> "Taco Bell, Original Taco"; all-caps words become title case.
    static String nice(String s) {
        StringBuilder b = new StringBuilder();
        for (String w : s.trim().split(" ")) {
            if (b.length() > 0) b.append(' ');
            boolean caps = w.length() > 1 && w.equals(w.toUpperCase(Locale.US)) && !w.equals(w.toLowerCase(Locale.US));
            if (caps && !w.matches(".*\\d.*")) { String l = w.toLowerCase(Locale.US); int k = 0; while (k < l.length() && !Character.isLetter(l.charAt(k))) k++;
                b.append(l.substring(0, k)).append(k < l.length() ? Character.toUpperCase(l.charAt(k)) + l.substring(k + 1) : ""); }
            else b.append(w);
        }
        return b.toString().replace("Mcdonald's", "McDonald's");
    }
    private static String fmt(double d) { return d == Math.rint(d) ? String.valueOf((long) d) : String.valueOf(Math.round(d * 10) / 10.0); }
}
