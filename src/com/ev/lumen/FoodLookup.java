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
   Open Food Facts; a typed search goes to USDA FoodData Central (which includes some restaurant items),
   Open Food Facts and, when the person added their own free FatSecret key, FatSecret (current restaurant
   menus and newer branded foods). Only the barcode number or the search words are sent, with the person's
   own API keys where they added them: no account, no name. */
final class FoodLookup {
    /* Android reads a JSON null as the word "null" (0.130.1): a food without a brand was called "null". */
    static String str(JSONObject o, String k) { return str(o, k, ""); }
    static String str(JSONObject o, String k, String none) { return o.isNull(k) ? none : o.optString(k, none); }

    static final String API = "https://world.openfoodfacts.org/api/v2/product/";

    static JSONObject lookup(String code) throws Exception {
        if (!code.matches("\\d{6,14}")) throw new IllegalArgumentException("That doesn't look like a food barcode.");
        try { return parse(code, http(API + code + ".json?fields=product_name,brands,serving_size,serving_quantity,nutriments", null, null)); }
        catch (Answered e) {
            if (e.code == 404) return notFound(code);
            throw new IOException("The food database answered " + e.code + ".");
        }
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
        String name = str(p, "product_name", "").trim(), brand = str(p, "brands", "").split(",")[0].trim();
        if (name.isEmpty()) name = brand.isEmpty() ? "Food " + code : brand;
        else if (!brand.isEmpty() && !name.toLowerCase().contains(brand.toLowerCase())) name = brand + " " + name;
        o.put("name", name.length() > 80 ? name.substring(0, 80) : name);
        if (serving) { o.put("qty", 1); o.put("unit", "serving"); o.put("serving", str(p, "serving_size", "")); }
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
    // Open Food Facts' newer search service (Elasticsearch): fast, ranked, and it knows how often each product is scanned.
    // The old cgi search is slow and often times out, so it is only the fallback.
    static final String OFF_NEW = "https://search.openfoodfacts.org/search?langs=en&page_size=24"
        + "&fields=code,product_name,brands,serving_size,serving_quantity,nutriments,countries_tags,unique_scans_n&q=";
    static final String OFF_SEARCH = "https://world.openfoodfacts.org/cgi/search.pl?search_simple=1&action=process&json=1&page_size=15"
        + "&fields=code,product_name,brands,serving_size,serving_quantity,nutriments,countries_tags,unique_scans_n&search_terms=";

    /** Keys the person added in Settings. Any may be empty. */
    static final class Keys {
        final String fdc, fsKey, fsSecret;
        Keys(String fdc, String fsKey, String fsSecret) { this.fdc = t(fdc); this.fsKey = t(fsKey); this.fsSecret = t(fsSecret); }
        boolean fatsecret() { return !fsKey.isEmpty() && !fsSecret.isEmpty(); }
        private static String t(String s) { return s == null ? "" : s.trim(); }
    }

    static JSONObject search(String q, String fdcKey) throws Exception { return search(q, new Keys(fdcKey, "", "")); }

    /* All databases are asked at once, so the slowest one sets the wait instead of the sum of them. */
    static JSONObject search(String q0, final Keys keys) throws Exception {
        final String q = q0.trim();
        if (q.length() < 2 || q.length() > 100) throw new IllegalArgumentException("Type two or more letters to search.");
        final JSONArray[] got = { new JSONArray(), new JSONArray(), new JSONArray() };
        final String[] fail = new String[3];
        Thread usda = new Thread(new Runnable() { public void run() {
            String key = keys.fdc.isEmpty() ? "DEMO_KEY" : keys.fdc;
            try {
                JSONObject body = new JSONObject().put("query", q).put("pageSize", 40)
                    .put("dataType", new JSONArray().put("Branded").put("Survey (FNDDS)").put("SR Legacy").put("Foundation"));
                got[0] = parseFdc(http(FDC + URLEncoder.encode(key, "UTF-8"), body.toString(), null));
            } catch (Exception e) {
                String m = String.valueOf(e.getMessage());
                fail[0] = m.contains("429") || m.contains("403") ? (keys.fdc.isEmpty()
                    ? "USDA's shared free limit is used up. Add your own free USDA key in Settings, Food search, and this stops."
                    : "USDA's search limit for your key is used up for now; try again in an hour.") : "USDA search failed: " + m;
            }
        } });
        Thread off = new Thread(new Runnable() { public void run() {
            try { got[1] = parseOffSearch(http(OFF_NEW + URLEncoder.encode(q, "UTF-8"), null, null)); }
            catch (Exception e) { got[1] = new JSONArray(); }
            // The older search is asked when the newer one fails, and when it answers with nothing.
            if (got[1].length() == 0) {
                try { got[1] = parseOffSearch(http(OFF_SEARCH + URLEncoder.encode(q, "UTF-8"), null, null)); }
                catch (Exception e2) { fail[1] = "Open Food Facts search failed: " + e2.getMessage(); }
            }
        } });
        Thread fs = null;
        if (keys.fatsecret()) fs = new Thread(new Runnable() { public void run() {
            try {
                JSONObject r = http(FatSecret.url(keys.fsKey, keys.fsSecret, FatSecret.searchParams(q)), null, null);
                FatSecret.check(r);
                got[2] = FatSecret.parseSearch(r);
            } catch (Exception e) { fail[2] = "FatSecret search failed: " + e.getMessage(); }
        } });
        usda.start(); off.start(); if (fs != null) fs.start();
        long until = System.currentTimeMillis() + 20000;
        for (Thread t : new Thread[] { usda, off, fs }) if (t != null) t.join(Math.max(1, until - System.currentTimeMillis()));
        // One still out is said to be, so a short list doesn't look like all there is.
        String[] who = { "USDA", "Open Food Facts", "FatSecret" };
        Thread[] asked = { usda, off, fs };
        for (int i = 0; i < 3; i++) if (asked[i] != null && asked[i].isAlive() && fail[i] == null && got[i].length() == 0) fail[i] = who[i] + " did not answer in time.";
        JSONArray notes = new JSONArray();
        for (String f : fail) if (f != null) notes.put(f);
        JSONObject o = new JSONObject();
        o.put("ok", true); o.put("results", rank(q, got[2], got[0], got[1])); o.put("notes", notes);
        if (got[2].length() > 0) o.put("fatsecret", true);
        return o;
    }

    /* Fiber, sugar, sodium and the rest for one FatSecret food, whose search answer only gives calories and macros. */
    static JSONObject detail(String id, Keys keys, String serving) throws Exception {
        if (!id.matches("\\d{1,15}")) throw new IllegalArgumentException("Not a FatSecret food.");
        if (!keys.fatsecret()) throw new IllegalStateException("No FatSecret key in Settings.");
        JSONObject r = http(FatSecret.url(keys.fsKey, keys.fsSecret, FatSecret.getParams(id)), null, null);
        FatSecret.check(r);
        JSONObject o = FatSecret.parseDetail(r, serving);
        o.put("ok", true);
        return o;
    }

    /* The database answered, but not with what was asked for. */
    static final class Answered extends IOException {
        final int code;
        Answered(int code) { super("answered " + code); this.code = code; }
    }

    static final long QUICK_MS = 5000;
    static long pauseMs = 700;

    /* One dropped connection or a moment's trouble on their side gets one more try. A slow failure doesn't: someone is waiting. */
    static JSONObject http(String url, String post, String auth) throws Exception {
        long from = System.nanoTime();
        try { return once(url, post, auth); }
        catch (IOException e) {
            if (e instanceof Answered && ((Answered) e).code < 500 || (System.nanoTime() - from) / 1000000 > QUICK_MS) throw e;
        }
        Thread.sleep(pauseMs);
        return once(url, post, auth);
    }

    private static JSONObject once(String url, String post, String auth) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(8000); c.setReadTimeout(15000);
            c.setRequestProperty("User-Agent", "Lumen/1.0 (personal food log)");
            c.setRequestProperty("Accept", "application/json");
            if (auth != null) c.setRequestProperty("Authorization", auth);
            if (post != null) {
                c.setRequestMethod("POST"); c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                c.getOutputStream().write(post.getBytes(StandardCharsets.UTF_8));
            }
            int st = c.getResponseCode();
            if (st != 200) throw new Answered(st);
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
            String type = str(f, "dataType", "");
            double[] v = new double[N.length]; boolean[] has = new boolean[N.length];
            JSONArray fn = f.optJSONArray("foodNutrients");
            for (int k = 0; fn != null && k < fn.length(); k++) {
                JSONObject x = fn.optJSONObject(k); if (x == null) continue;
                String num = str(x, "nutrientNumber", "");
                for (int j = 0; j < N.length; j++) if (N[j][1].equals(num) && !has[j]) {
                    double val = x.optDouble("value", Double.NaN);
                    if (!Double.isNaN(val) && val >= 0) { v[j] = val; has[j] = true; }
                }
            }
            if (!has[0]) continue; // no calories: skip
            double factor = 1; String serving = "", unit = "g"; double qty = 100;
            String su = str(f, "servingSizeUnit", "").toLowerCase(Locale.US);
            double ss = f.optDouble("servingSize", 0);
            if ("Branded".equals(type) && ss > 0 && (su.equals("g") || su.equals("grm") || su.equals("ml") || su.equals("mlt"))) {
                factor = ss / 100; qty = 1; unit = "serving";
                String hh = str(f, "householdServingFullText", "").trim();
                serving = (hh.isEmpty() ? "" : hh + ", ") + fmt(ss) + (su.startsWith("m") ? " ml" : " g");
            } else {
                JSONArray ms = f.optJSONArray("foodMeasures"); JSONObject best = null;
                for (int k = 0; ms != null && k < ms.length(); k++) {
                    JSONObject m = ms.optJSONObject(k); if (m == null || m.optDouble("gramWeight", 0) <= 0) continue;
                    String t = str(m, "disseminationText", "");
                    if (t.isEmpty() || t.toLowerCase(Locale.US).contains("not specified")) continue;
                    if (best == null || m.optInt("rank", 999) < best.optInt("rank", 999)) best = m;
                }
                if (best != null) {
                    double g = best.optDouble("gramWeight");
                    factor = g / 100; qty = 1; unit = "serving"; serving = str(best, "disseminationText") + ", " + fmt(g) + " g";
                }
            }
            JSONObject o = new JSONObject();
            String brand = str(f, "brandName", str(f, "brandOwner", "")).trim();
            String name = nice(str(f, "description", "Food"));
            if ("Branded".equals(type) && !brand.isEmpty() && !name.toLowerCase(Locale.US).contains(brand.toLowerCase(Locale.US))) name = nice(brand) + " " + name;
            o.put("id", "fdc:" + f.optLong("fdcId"));
            o.put("name", name.length() > 90 ? name.substring(0, 90) : name);
            o.put("db", "USDA"); o.put("kind", type);
            if ("Branded".equals(type) && !brand.isEmpty()) o.put("brand", nice(brand));
            // USDA's older restaurant and brand entries: SR Legacy writes the brand in capitals ("McDONALD'S, BIG MAC",
            // "Candies, HERSHEY, KIT KAT"), FNDDS puts the chain in brackets ("Big Mac (McDonalds)").
            String raw = str(f, "description", "");
            if ("SR Legacy".equals(type) && raw.matches(".*\\b[A-Z][A-Z'&.-]{2,}\\b.*") || "Survey (FNDDS)".equals(type) && raw.matches(".*\\([A-Z][^)]*\\)\\s*$")) o.put("named", true);
            String pub = str(f, "publishedDate", str(f, "modifiedDate", ""));
            if (pub.matches("\\d{4}-.*")) o.put("year", Integer.parseInt(pub.substring(0, 4)));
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

    /* Both Open Food Facts search answers: the newer service's "hits" (per-100 g nutrients only, brands and countries
       as tag lists, names maybe per language) and the old cgi "products". */
    static JSONArray parseOffSearch(JSONObject r) throws Exception {
        JSONArray out = new JSONArray(), ps = r.optJSONArray("hits");
        if (ps == null) ps = r.optJSONArray("products");
        for (int i = 0; ps != null && i < ps.length(); i++) {
            JSONObject p = ps.optJSONObject(i); if (p == null) continue;
            JSONObject q = new JSONObject(p.toString());
            q.put("product_name", textOf(p.opt("product_name"), str(p, "product_name_en", "")));
            q.put("brands", tagText(p.opt("brands")));
            JSONObject n = p.optJSONObject("nutriments");
            double sq = p.optDouble("serving_quantity", 0);
            // Per-serving values from per-100 g ones when the label serving is in grams or ml.
            if (n != null && !n.has("energy-kcal_serving") && n.has("energy-kcal_100g") && sq > 0 && sq <= 2000
                && !str(p, "serving_size", "").isEmpty()) {
                JSONObject m = new JSONObject(n.toString());
                java.util.Iterator<String> it = n.keys();
                while (it.hasNext()) { String k = it.next(); if (k.endsWith("_100g") && !Double.isNaN(n.optDouble(k, Double.NaN))) m.put(k.substring(0, k.length() - 5) + "_serving", n.getDouble(k) * sq / 100); }
                q.put("nutriments", m);
            }
            JSONObject o = parse(str(p, "code", "0"), new JSONObject().put("status", 1).put("product", q));
            if (!o.optBoolean("found") || !o.has("kcal")) continue;
            o.remove("found"); o.remove("ok");
            o.put("id", "off:" + str(p, "code", String.valueOf(i)));
            if (str(p, "code", "").matches("\\d{6,14}")) o.put("barcode", str(p, "code"));
            o.remove("code");
            o.put("db", "Open Food Facts");
            String brand = str(q, "brands", "").split(",")[0].trim();
            if (!brand.isEmpty()) o.put("brand", brand);
            int scans = p.optInt("unique_scans_n", 0);
            if (scans > 0) o.put("scans", scans);
            String c = String.valueOf(p.opt("countries_tags")) + String.valueOf(p.opt("countries"));
            if (c.contains("united-states")) o.put("us", true);
            out.put(o);
        }
        return out;
    }

    private static String textOf(Object v, String alt) {
        if (v instanceof String) return (String) v;
        if (v instanceof JSONObject) { JSONObject j = (JSONObject) v; String e = str(j, "en", str(j, "main", "")); if (!e.isEmpty()) return e; java.util.Iterator<String> it = j.keys(); if (it.hasNext()) return str(j, it.next()); }
        return alt;
    }
    // "Ben & Jerry's" stays as it is; ["en:ben-jerry-s", "unilever"] becomes "Ben Jerry S, Unilever".
    private static String tagText(Object v) {
        if (v instanceof String) return (String) v;
        if (!(v instanceof JSONArray)) return "";
        JSONArray a = (JSONArray) v; StringBuilder b = new StringBuilder();
        for (int i = 0; i < a.length(); i++) {
            String t = a.optString(i).replaceFirst("^[a-z]{2}:", "").replace('-', ' ').trim(); if (t.isEmpty()) continue;
            StringBuilder w = new StringBuilder();
            for (String x : t.split(" ")) if (!x.isEmpty()) w.append(w.length() > 0 ? " " : "").append(Character.toUpperCase(x.charAt(0))).append(x.substring(1));
            b.append(b.length() > 0 ? ", " : "").append(w);
        }
        return b.toString();
    }

    /* A first pass only; the web view ranks again with the person's own words (foods.js rankOnline).
       Results whose names hold every search word first, then the rest. Repeats across databases (same name, same
       calories within 5%) are dropped, keeping the first: FatSecret, then USDA, then Open Food Facts. */
    static JSONArray rank(String q, JSONArray... lists) throws Exception {
        String[] words = q.toLowerCase(Locale.US).split("[^a-z0-9]+");
        List<JSONObject> all = new ArrayList<>(), top = new ArrayList<>(), rest = new ArrayList<>(), kept = new ArrayList<>();
        for (JSONArray l : lists) for (int i = 0; l != null && i < l.length(); i++) all.add(l.getJSONObject(i));
        Set<String> seen = new HashSet<>();
        for (JSONObject o : all) {
            String n = str(o, "name").toLowerCase(Locale.US);
            if (!seen.add(n + "|" + str(o, "serving"))) continue;
            String key = n.replaceAll("[^a-z0-9]+", " ").trim();
            boolean dup = false;
            for (JSONObject k : kept) {
                if (!str(k, "name").toLowerCase(Locale.US).replaceAll("[^a-z0-9]+", " ").trim().equals(key)) continue;
                double a = k.optDouble("kcal", -1), b = o.optDouble("kcal", -2);
                if (Math.abs(a - b) <= Math.max(5, 0.05 * Math.max(a, b))) { dup = true; break; }
            }
            if (dup) continue;
            kept.add(o);
            boolean every = true;
            for (String w : words) if (!w.isEmpty() && !n.contains(w)) { every = false; break; }
            (every ? top : rest).add(o);
        }
        JSONArray out = new JSONArray();
        for (JSONObject o : top) if (out.length() < 40) out.put(o);
        for (JSONObject o : rest) if (out.length() < 40) out.put(o);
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
