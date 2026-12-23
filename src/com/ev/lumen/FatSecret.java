package com.ev.lumen;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/* FatSecret Platform API (free Basic plan, the person's own key): current US restaurant menus and branded foods.
   Requests are signed with OAuth 1.0 (HMAC-SHA1) using the person's Consumer Key and Consumer Secret, so no
   token server and no IP allow-list are needed. Only the search words or a food id are sent. */
final class FatSecret {
    /* Android reads a JSON null as the word "null" (0.130.1): a food without a brand was called "null". */
    static String str(JSONObject o, String k) { return str(o, k, ""); }
    static String str(JSONObject o, String k, String none) { return o.isNull(k) ? none : o.optString(k, none); }

    static final String API = "https://platform.fatsecret.com/rest/server.api";
    private static final SecureRandom RNG = new SecureRandom();

    static Map<String, String> searchParams(String q) {
        Map<String, String> p = new TreeMap<>();
        p.put("method", "foods.search"); p.put("search_expression", q); p.put("max_results", "25"); p.put("format", "json");
        return p;
    }
    static Map<String, String> getParams(String id) {
        Map<String, String> p = new TreeMap<>();
        p.put("method", "food.get.v2"); p.put("food_id", id); p.put("format", "json");
        return p;
    }

    static String url(String key, String secret, Map<String, String> params) throws Exception {
        byte[] nb = new byte[12]; RNG.nextBytes(nb);
        StringBuilder nonce = new StringBuilder(); for (byte b : nb) nonce.append(String.format(Locale.US, "%02x", b));
        return url(key, secret, params, String.valueOf(System.currentTimeMillis() / 1000), nonce.toString());
    }

    /* OAuth 1.0 signature: base string GET&url&sorted-params, key "consumer secret&" (no access token). */
    static String url(String key, String secret, Map<String, String> params, String timestamp, String nonce) throws Exception {
        Map<String, String> p = new TreeMap<>(params);
        p.put("oauth_consumer_key", key); p.put("oauth_signature_method", "HMAC-SHA1");
        p.put("oauth_timestamp", timestamp); p.put("oauth_nonce", nonce); p.put("oauth_version", "1.0");
        List<String> pairs = new ArrayList<>();
        for (Map.Entry<String, String> e : p.entrySet()) pairs.add(enc(e.getKey()) + "=" + enc(e.getValue()));
        Collections.sort(pairs);
        String norm = String.join("&", pairs);
        String base = "GET&" + enc(API) + "&" + enc(norm);
        Mac mac = Mac.getInstance("HmacSHA1");
        mac.init(new SecretKeySpec((enc(secret) + "&").getBytes(StandardCharsets.UTF_8), "HmacSHA1"));
        String sig = Base64.getEncoder().encodeToString(mac.doFinal(base.getBytes(StandardCharsets.UTF_8)));
        return API + "?" + norm + "&oauth_signature=" + enc(sig);
    }

    static String enc(String s) throws Exception {
        return URLEncoder.encode(s, "UTF-8").replace("+", "%20").replace("*", "%2A").replace("%7E", "~");
    }

    /* FatSecret answers errors with HTTP 200 and an "error" object. */
    static void check(JSONObject r) throws Exception {
        JSONObject e = r.optJSONObject("error");
        if (e == null) return;
        int c = e.optInt("code");
        String m = str(e, "message", "error " + c);
        if (c == 2 || c == 3 || c == 4 || c == 5 || c == 8 || c == 9 || c == 13 || c == 14) throw new Exception("the key in Settings was not accepted (" + m + ")");
        if (c == 21) throw new Exception("FatSecret wants this phone's address allowed (" + m + ")");
        if (c == 22 || c == 23) throw new Exception("FatSecret's daily limit is used up for now");
        throw new Exception(m);
    }

    // JSON from FatSecret gives one object instead of an array when there is only one.
    static JSONArray list(Object v) {
        if (v instanceof JSONArray) return (JSONArray) v;
        JSONArray a = new JSONArray(); if (v instanceof JSONObject) a.put(v); return a;
    }

    static final Pattern DESC = Pattern.compile("^Per (.+?) - Calories: ([\\d.]+)kcal \\| Fat: ([\\d.]+)g \\| Carbs: ([\\d.]+)g \\| Protein: ([\\d.]+)g");
    static final Pattern GRAMS = Pattern.compile("^([\\d.]+)\\s*(g|ml)$");

    static JSONArray parseSearch(JSONObject r) throws Exception {
        JSONArray out = new JSONArray();
        JSONObject foods = r.optJSONObject("foods");
        if (foods == null) return out;
        JSONArray fs = list(foods.opt("food"));
        for (int i = 0; i < fs.length(); i++) {
            JSONObject f = fs.optJSONObject(i); if (f == null) continue;
            Matcher m = DESC.matcher(str(f, "food_description", ""));
            if (!m.find()) continue;
            String per = m.group(1).trim();
            JSONObject o = new JSONObject();
            String name = str(f, "food_name", "Food").trim(), brand = str(f, "brand_name", "").trim();
            if (!brand.isEmpty() && !name.toLowerCase(Locale.US).contains(brand.toLowerCase(Locale.US))) name = brand + " " + name;
            o.put("id", "fs:" + str(f, "food_id"));
            o.put("fsId", str(f, "food_id"));
            o.put("name", name.length() > 90 ? name.substring(0, 90) : name);
            o.put("db", "FatSecret");
            o.put("kind", "Brand".equalsIgnoreCase(str(f, "food_type")) ? "Branded" : "Generic");
            if (!brand.isEmpty()) o.put("brand", brand);
            Matcher g = GRAMS.matcher(per);
            if (g.find()) { o.put("qty", Double.parseDouble(g.group(1))); o.put("unit", g.group(2)); }
            else { o.put("qty", 1); o.put("unit", "serving"); o.put("serving", per); }
            o.put("fsServing", per);
            o.put("kcal", Math.round(Double.parseDouble(m.group(2))));
            o.put("fat", r1(m.group(3))); o.put("carbs", r1(m.group(4))); o.put("protein", r1(m.group(5)));
            out.put(o);
        }
        return out;
    }
    private static double r1(String s) { return Math.round(Double.parseDouble(s) * 10) / 10.0; }

    /* food.get.v2: the serving that matches the one search showed ("1 burger", "100g"), else the first. Only the
       values FatSecret gives in real units (v2 gives calcium, iron and vitamin C as % daily value, so those are left out). */
    static JSONObject parseDetail(JSONObject r, String serving) throws Exception {
        JSONObject f = r.optJSONObject("food"), out = new JSONObject();
        if (f == null) return out;
        JSONObject sv = f.optJSONObject("servings");
        JSONArray ss = list(sv == null ? null : sv.opt("serving"));
        JSONObject pick = null; double scale = 1;
        String want = serving == null ? "" : serving.trim();
        Matcher g = GRAMS.matcher(want);
        if (g.find()) {
            // "Per 100g": any serving with a metric amount in that unit, scaled to the amount asked for.
            for (int i = 0; i < ss.length() && pick == null; i++) {
                JSONObject s = ss.optJSONObject(i); if (s == null) continue;
                double amt = s.optDouble("metric_serving_amount", 0);
                if (amt > 0 && str(s, "metric_serving_unit", "").equalsIgnoreCase(g.group(2))) { pick = s; scale = Double.parseDouble(g.group(1)) / amt; }
            }
        } else {
            String w = want.replace(" ", "").toLowerCase(Locale.US);
            for (int i = 0; i < ss.length() && pick == null; i++) {
                JSONObject s = ss.optJSONObject(i); if (s == null) continue;
                if (!w.isEmpty() && str(s, "serving_description", "").replace(" ", "").toLowerCase(Locale.US).equals(w)) pick = s;
            }
            if (pick == null && ss.length() == 1) pick = ss.optJSONObject(0);
        }
        if (pick == null) return out;  // no serving that surely matches: keep what search gave
        String[][] m = { { "fiber", "fiber", "1" }, { "sugar", "sugar", "1" }, { "sodium", "sodium", "0" }, { "satFat", "saturated_fat", "1" },
            { "chol", "cholesterol", "0" }, { "potassium", "potassium", "0" }, { "kcal", "calories", "0" }, { "protein", "protein", "1" },
            { "carbs", "carbohydrate", "1" }, { "fat", "fat", "1" } };
        for (String[] x : m) {
            double v = pick.optDouble(x[1], Double.NaN);
            if (Double.isNaN(v) || v < 0) continue;
            double p = x[2].equals("1") ? 10 : 1;
            out.put(x[0], Math.round(v * scale * p) / p);
        }
        return out;
    }
}
